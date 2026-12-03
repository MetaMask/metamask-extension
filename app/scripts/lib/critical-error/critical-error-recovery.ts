import log from 'loglevel';
import {
  hasVault,
  type Backup,
} from '../../../../shared/lib/stores/persistence-manager';
import { CRITICAL_ERROR_SCREEN_VIEWED } from '../../../../shared/constants/start-up-errors';
import {
  CriticalErrorRepairAction,
  CriticalErrorType,
  isStateCorruptionErrorType,
  METHOD_REPAIR_DATABASE,
} from '../../../../shared/constants/critical-error';
import { MetaMetricsEventName } from '../../../../shared/constants/metametrics';
import { captureException } from '../../../../shared/lib/sentry';
import { isPortDisconnectedError } from '../startup/port-queue';
import { trackVaultCorruptionEvent } from '../state-corruption/track-vault-corruption';
import { trackCriticalErrorEvent } from './track-critical-error';

type Message = Parameters<chrome.runtime.Port['postMessage']>[0];

export type RepairCallbackOptions = {
  repairAction: CriticalErrorRepairAction;
  criticalErrorType: CriticalErrorType;
  backup: Backup | null;
  connectedPorts: Set<chrome.runtime.Port>;
};

export type RepairCallback = (
  options: RepairCallbackOptions,
) => Promise<boolean>;

export type RegisterPortForCriticalErrorConfig = {
  getBackup: () => Promise<Backup | null>;
  port: chrome.runtime.Port;
  repairCallback: RepairCallback;
};

/**
 * Determines the critical error type from message params.
 * @param params
 */
function getCriticalErrorType(
  params: Record<string, unknown>,
): CriticalErrorType {
  const { criticalErrorType } = params;
  return Object.values(CriticalErrorType).includes(
    criticalErrorType as CriticalErrorType,
  )
    ? (criticalErrorType as CriticalErrorType)
    : CriticalErrorType.Other;
}

/**
 * Per-port handler for critical error messages from the UI.
 * Listens for METHOD_REPAIR_DATABASE and CRITICAL_ERROR_SCREEN_VIEWED.
 * Same listener instances are added to every port. On disconnect, the handler
 * calls removeListenersForPort;
 * the caller may also call removeListenersForPort(port) when the UI signals
 * readiness (e.g. on startSendingPatches), which removes message and disconnect
 * listeners.
 */
export class CriticalErrorHandler {
  /**
   * Ports that have critical-error listeners attached. Used to reload all UI
   * windows after a repair. Ports are removed when listeners are removed or
   * the port disconnects.
   */
  connectedPorts = new Set<chrome.runtime.Port>();

  #repairCallback: RepairCallback | null = null;

  #getBackup: (() => Promise<Backup | null>) | null = null;

  /**
   * Backup captured from a PersistenceError at init-failure time. Preferred
   * over a later IndexedDB re-read so Recover can still run if that second
   * read fails.
   */
  #cachedBackup: Backup | null = null;

  #portCleanups = new WeakMap<chrome.runtime.Port, () => void>();

  #restoreListener = (message: Message): void => {
    this.#restoreVaultListener(message);
  };

  #handleMessageListener = (message: Message): void => {
    this.#handleScreenViewedMessageListener(message);
  };

  /**
   * Registers the port for critical-error handling: adds it to connectedPorts,
   * attaches the same shared listeners used for all ports (so we can
   * unregister from all UI windows in one go when one triggers repair), and
   * removes listeners when the port disconnects.
   *
   * @param config - Configuration for this port.
   * @param config.getBackup - Reads the backup in the background process.
   * @param config.port
   * @param config.repairCallback
   * @returns A disposer for use once the UI starts syncing state.
   */
  registerPortForCriticalError({
    getBackup,
    port,
    repairCallback,
  }: RegisterPortForCriticalErrorConfig): () => void {
    this.#getBackup = getBackup;
    this.#repairCallback = repairCallback;

    const { onMessage, onDisconnect } = port;
    const dispose = () => this.removeListenersForPort(port);
    this.#portCleanups.set(port, () => {
      onMessage.removeListener(this.#restoreListener);
      onMessage.removeListener(this.#handleMessageListener);
      onDisconnect.removeListener(dispose);
    });
    this.connectedPorts.add(port);
    try {
      onMessage.addListener(this.#restoreListener);
      onMessage.addListener(this.#handleMessageListener);
      onDisconnect.addListener(dispose);
    } catch (error) {
      dispose();
      throw error;
    }
    return dispose;
  }

  /**
   * Removes critical-error listeners for the port and removes the port from
   * connectedPorts. Idempotent; safe to call on disconnect or when the UI
   * signals readiness (e.g. startSendingPatches).
   *
   * @param port - The port to detach.
   */
  removeListenersForPort(port: chrome.runtime.Port): void {
    const cleanup = this.#portCleanups.get(port);
    this.#portCleanups.delete(port);
    this.connectedPorts.delete(port);
    try {
      cleanup?.();
    } catch (error) {
      if (!isPortDisconnectedError(error)) {
        captureException(error);
      }
    }
  }

  /**
   * Stores the backup captured when a PersistenceError is thrown so repair can
   * reuse it without sending vault data over the UI port.
   *
   * @param backup - Error-time backup snapshot, or `null` to clear.
   */
  cacheBackup(backup: Backup | null): void {
    this.#cachedBackup = backup;
  }

  /**
   * Returns the error-time backup when present, otherwise re-reads via
   * `getBackup`.
   */
  async #resolveBackup(): Promise<Backup | null> {
    if (this.#cachedBackup !== null) {
      return this.#cachedBackup;
    }
    return (await this.#getBackup?.()) ?? null;
  }

  /**
   * Handles a message from the UI to restore/reset after a critical error.
   *
   * @param message
   */
  async #restoreVaultListener(message: Message): Promise<void> {
    if (message?.data?.method !== METHOD_REPAIR_DATABASE) {
      return;
    }
    const params = message?.data?.params ?? {};
    const repairAction = Object.values(CriticalErrorRepairAction).includes(
      params.repairAction as CriticalErrorRepairAction,
    )
      ? (params.repairAction as CriticalErrorRepairAction)
      : CriticalErrorRepairAction.None;
    if (
      !this.#repairCallback ||
      !this.#getBackup ||
      repairAction === CriticalErrorRepairAction.None
    ) {
      return;
    }

    const backup = await this.#resolveBackup();
    const backupHasVault = hasVault(backup);
    if (
      !(
        (repairAction === CriticalErrorRepairAction.Recover &&
          backupHasVault) ||
        (repairAction === CriticalErrorRepairAction.Reset && !backupHasVault)
      )
    ) {
      log.warn(
        'critical-error-repair: ignoring unexpected repairAction',
        repairAction,
        { backupHasVault },
      );
      return;
    }
    const criticalErrorType = getCriticalErrorType(params);
    const connectedPorts = new Set(this.connectedPorts);

    // only allow the restore process once, unregister
    // listeners from all UI windows
    for (const connectedPort of connectedPorts) {
      this.removeListenersForPort(connectedPort);
    }

    try {
      if (isStateCorruptionErrorType(criticalErrorType)) {
        // Legacy transition event. We keep sending it for backward compatibility
        // until it is fully replaced by trackCriticalErrorEvent, which carries
        // the same information.
        trackVaultCorruptionEvent(
          backup,
          MetaMetricsEventName.VaultCorruptionRestoreWalletButtonPressed,
          criticalErrorType,
        );
      }

      // Track that the user clicked the repair button.
      trackCriticalErrorEvent(
        backup,
        MetaMetricsEventName.CriticalErrorRestoreWalletButtonPressed,
        criticalErrorType,
        {
          // eslint-disable-next-line @typescript-eslint/naming-convention
          repair_action: repairAction,
        },
      );

      await this.#repairCallback({
        repairAction,
        criticalErrorType,
        backup,
        connectedPorts,
      });
    } catch (repairError) {
      captureException(repairError);
    } finally {
      this.#cachedBackup = null;
    }
  }

  async #handleScreenViewedMessageListener(message: Message): Promise<void> {
    if (message?.data?.method !== CRITICAL_ERROR_SCREEN_VIEWED) {
      return;
    }
    const params = message?.data?.params ?? {};
    const repairAction = Object.values(CriticalErrorRepairAction).includes(
      params.repairAction as CriticalErrorRepairAction,
    )
      ? (params.repairAction as CriticalErrorRepairAction)
      : CriticalErrorRepairAction.None;
    const backup = await this.#resolveBackup();
    const criticalErrorType = getCriticalErrorType(params);

    if (isStateCorruptionErrorType(criticalErrorType)) {
      // Legacy transition event. We keep sending it for backward compatibility
      // until it is fully replaced by trackCriticalErrorEvent, which carries
      // the same information.
      trackVaultCorruptionEvent(
        backup,
        MetaMetricsEventName.VaultCorruptionRestoreWalletScreenViewed,
        criticalErrorType,
      );
    }

    // Track that the user viewed the critical error screen.
    trackCriticalErrorEvent(
      backup,
      MetaMetricsEventName.CriticalErrorScreenViewed,
      criticalErrorType,
      {
        // eslint-disable-next-line @typescript-eslint/naming-convention
        repair_action: repairAction,
      },
    );
  }
}
