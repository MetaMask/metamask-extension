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
import { asChromeRuntimePort } from '../../../../shared/lib/browser-runtime.utils';
import type { PortSession } from '../startup/port-sessions';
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
  session: PortSession;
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

/** Handles critical-error messages from UI sessions that are still starting. */
export class CriticalErrorHandler {
  readonly #sessions: ReadonlySet<PortSession>;

  constructor(sessions: ReadonlySet<PortSession>) {
    this.#sessions = sessions;
  }

  #repairCallback: RepairCallback | null = null;

  #getBackup: (() => Promise<Backup | null>) | null = null;

  /**
   * Backup captured from a PersistenceError at init-failure time. Preferred
   * over a later IndexedDB re-read so Recover can still run if that second
   * read fails.
   */
  #cachedBackup: Backup | null = null;

  #onMessage = (message: Message): Promise<void> =>
    message?.data?.method === METHOD_REPAIR_DATABASE
      ? this.#restoreVaultListener(message)
      : this.#handleScreenViewedMessageListener(message);

  /**
   * Enables UI recovery until state sync starts or the session closes.
   *
   * @param config - Recovery callbacks and the session to register.
   * @param config.getBackup - Reads the current backup.
   * @param config.session - Session that receives recovery messages.
   * @param config.repairCallback - Repairs startup state.
   */
  registerPortForCriticalError({
    getBackup,
    session,
    repairCallback,
  }: RegisterPortForCriticalErrorConfig): void {
    const { onMessage } = session.port;
    onMessage.addListener(this.#onMessage);
    session.recovery = () => onMessage.removeListener(this.#onMessage);
    this.#getBackup = getBackup;
    this.#repairCallback = repairCallback;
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
    // Save the windows to reload and disable their recovery listeners before repair starts.
    const connectedPorts = new Set<chrome.runtime.Port>();
    for (const session of this.#sessions) {
      if (session.recovery) {
        connectedPorts.add(asChromeRuntimePort(session.port));
        session.stopRecovery();
      }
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
