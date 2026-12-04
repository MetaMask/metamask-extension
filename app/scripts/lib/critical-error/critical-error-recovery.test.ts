import 'navigator.locks';
import { CRITICAL_ERROR_SCREEN_VIEWED } from '../../../../shared/constants/start-up-errors';
import {
  CriticalErrorRepairAction,
  CriticalErrorType,
  METHOD_REPAIR_DATABASE,
} from '../../../../shared/constants/critical-error';
import { MetaMetricsEventName } from '../../../../shared/constants/metametrics';
import type { Backup } from '../../../../shared/lib/stores/persistence-manager';
import { captureException } from '../../../../shared/lib/sentry';
import { flushPromises } from '../../../../test/lib/timer-helpers';
import { createPortSessions } from '../startup/port-sessions';
import { trackVaultCorruptionEvent } from '../state-corruption/track-vault-corruption';
import {
  CriticalErrorHandler,
  RegisterPortForCriticalErrorConfig,
} from './critical-error-recovery';
import { trackCriticalErrorEvent } from './track-critical-error';

jest.mock('./track-critical-error', () => ({
  trackCriticalErrorEvent: jest.fn(),
}));

jest.mock('../state-corruption/track-vault-corruption', () => ({
  trackVaultCorruptionEvent: jest.fn(),
}));

jest.mock('../../../../shared/lib/sentry', () => ({
  captureException: jest.fn(),
}));

// persistence-manager pulls app-state -> trace, which crashes this isolated suite.
jest.mock('../../../../shared/lib/stores/persistence-manager', () => ({
  hasVault: (state?: Record<string, { vault?: unknown }> | null) =>
    Boolean(state?.KeyringController?.vault),
}));

type MockPort = chrome.runtime.Port & {
  emitTestMessage: (message: unknown) => void;
};

function createMockPort(): MockPort {
  const messageListeners: ((message: unknown) => void)[] = [];
  return {
    name: 'test-port',
    onMessage: {
      addListener(listener: (message: unknown) => void) {
        messageListeners.push(listener);
      },
      removeListener(listener: (message: unknown) => void) {
        const i = messageListeners.indexOf(listener);
        if (i !== -1) {
          messageListeners.splice(i, 1);
        }
      },
    },
    onDisconnect: {
      addListener: jest.fn(),
      removeListener: jest.fn(),
    },
    postMessage: jest.fn(),
    disconnect: jest.fn(),
    sender: undefined,
    // Test helper: simulate message from UI
    emitTestMessage(message: unknown) {
      messageListeners.forEach((fn) => fn(message));
    },
  } as unknown as MockPort;
}

let registry: ReturnType<typeof createPortSessions>;

function createConfig(
  overrides: Partial<RegisterPortForCriticalErrorConfig> = {},
): RegisterPortForCriticalErrorConfig & { port: MockPort } {
  const port = createMockPort();
  const getBackup = jest.fn().mockResolvedValue(null);
  const repairCallback = jest.fn().mockResolvedValue(true);
  const session = registry.accept(port);
  if (!session) {
    throw new Error('Expected a live session');
  }
  return { getBackup, port, session, repairCallback, ...overrides };
}

function createRepairMessage({
  criticalErrorType = CriticalErrorType.BackgroundInitTimeout,
  repairAction = CriticalErrorRepairAction.Recover,
}: {
  criticalErrorType?: CriticalErrorType;
  repairAction?: CriticalErrorRepairAction;
} = {}) {
  return {
    data: {
      method: METHOD_REPAIR_DATABASE,
      params: {
        repairAction,
        criticalErrorType,
      },
    },
  };
}

function createScreenViewedMessage({
  criticalErrorType = CriticalErrorType.BackgroundStateSyncTimeout,
  repairAction = CriticalErrorRepairAction.Recover,
}: {
  criticalErrorType?: CriticalErrorType;
  repairAction?: CriticalErrorRepairAction;
} = {}) {
  return {
    data: {
      method: CRITICAL_ERROR_SCREEN_VIEWED,
      params: {
        repairAction,
        criticalErrorType,
      },
    },
  };
}

describe('CriticalErrorHandler', () => {
  let handler: CriticalErrorHandler;

  beforeEach(() => {
    jest.clearAllMocks();
    registry = createPortSessions(jest.fn());
    handler = new CriticalErrorHandler(registry.sessions);
  });

  it('ignores repair requests from a port after it starts syncing state', async () => {
    const repairCallback = jest.fn();
    const config = createConfig({
      getBackup: jest.fn().mockResolvedValue({
        KeyringController: { vault: 'encrypted-vault' },
      }),
      repairCallback,
    });
    handler.registerPortForCriticalError(config);

    config.session.stopRecovery();
    config.port.emitTestMessage(createRepairMessage());
    await flushPromises();

    expect(repairCallback).not.toHaveBeenCalled();
  });

  describe('when port receives METHOD_REPAIR_DATABASE', () => {
    it('handles recover repair click through the shared repair callback', async () => {
      const backup: Backup = {
        KeyringController: { vault: 'encrypted-vault' },
      };
      const repairCallback = jest.fn().mockResolvedValue(true);
      const getBackup = jest.fn().mockResolvedValue(backup);
      const config = createConfig({ getBackup, repairCallback });

      handler.registerPortForCriticalError(config);

      config.port.emitTestMessage(createRepairMessage());

      await flushPromises();

      expect(repairCallback).toHaveBeenCalledWith({
        repairAction: CriticalErrorRepairAction.Recover,
        criticalErrorType: CriticalErrorType.BackgroundInitTimeout,
        backup,
        connectedPorts: expect.any(Set),
      });
      expect(jest.mocked(trackCriticalErrorEvent)).toHaveBeenCalledWith(
        backup,
        MetaMetricsEventName.CriticalErrorRestoreWalletButtonPressed,
        CriticalErrorType.BackgroundInitTimeout,
        {
          // eslint-disable-next-line @typescript-eslint/naming-convention
          repair_action: CriticalErrorRepairAction.Recover,
        },
      );
    });

    it('returns without restoring when the background backup has no vault', async () => {
      const repairCallback = jest.fn().mockResolvedValue(true);
      const config = createConfig({
        getBackup: jest.fn().mockResolvedValue({ KeyringController: {} }),
        repairCallback,
      });
      handler.registerPortForCriticalError(config);

      config.port.emitTestMessage(createRepairMessage());

      await flushPromises();

      expect(repairCallback).not.toHaveBeenCalled();
      expect(jest.mocked(captureException)).not.toHaveBeenCalled();
    });

    it('recovers from a cached error-time backup when the IndexedDB re-read has no vault', async () => {
      const cachedBackup: Backup = {
        KeyringController: { vault: 'encrypted-vault' },
      };
      const getBackup = jest.fn().mockResolvedValue({ KeyringController: {} });
      const repairCallback = jest.fn().mockResolvedValue(true);
      const config = createConfig({ getBackup, repairCallback });

      handler.cacheBackup(cachedBackup);
      handler.registerPortForCriticalError(config);

      config.port.emitTestMessage(createRepairMessage());

      await flushPromises();

      expect(getBackup).not.toHaveBeenCalled();
      expect(repairCallback).toHaveBeenCalledWith({
        repairAction: CriticalErrorRepairAction.Recover,
        criticalErrorType: CriticalErrorType.BackgroundInitTimeout,
        backup: cachedBackup,
        connectedPorts: expect.any(Set),
      });
    });

    it('clears the cached backup after repair so a later recover re-reads IndexedDB', async () => {
      const cachedBackup: Backup = {
        KeyringController: { vault: 'cached-vault' },
      };
      const indexedDbBackup: Backup = {
        KeyringController: { vault: 'indexeddb-vault' },
      };
      const getBackup = jest.fn().mockResolvedValue(indexedDbBackup);
      const repairCallback = jest.fn().mockResolvedValue(true);
      const firstConfig = createConfig({ getBackup, repairCallback });

      handler.cacheBackup(cachedBackup);
      handler.registerPortForCriticalError(firstConfig);

      firstConfig.port.emitTestMessage(createRepairMessage());
      await flushPromises();

      expect(getBackup).not.toHaveBeenCalled();
      expect(repairCallback).toHaveBeenCalledTimes(1);
      expect(repairCallback).toHaveBeenLastCalledWith(
        expect.objectContaining({ backup: cachedBackup }),
      );

      const secondConfig = createConfig({ getBackup, repairCallback });
      handler.registerPortForCriticalError(secondConfig);
      secondConfig.port.emitTestMessage(createRepairMessage());
      await flushPromises();

      expect(getBackup).toHaveBeenCalledTimes(1);
      expect(repairCallback).toHaveBeenCalledTimes(2);
      expect(repairCallback).toHaveBeenLastCalledWith(
        expect.objectContaining({ backup: indexedDbBackup }),
      );
    });

    it('reloads the recovery windows and ignores another repair while restoring', async () => {
      const backup: Backup = {
        KeyringController: { vault: 'encrypted-vault' },
      };
      const sharedRestore = jest.fn().mockResolvedValue(true);
      const getBackup = jest.fn().mockResolvedValue(backup);
      const first = createConfig({ getBackup, repairCallback: sharedRestore });
      const second = createConfig({ getBackup, repairCallback: sharedRestore });
      handler.registerPortForCriticalError(first);
      handler.registerPortForCriticalError(second);
      sharedRestore.mockImplementationOnce(async () => {
        second.port.emitTestMessage(createRepairMessage());
        return true;
      });

      first.port.emitTestMessage(createRepairMessage());
      await flushPromises();

      expect(sharedRestore).toHaveBeenCalledTimes(1);
      expect(sharedRestore).toHaveBeenCalledWith(
        expect.objectContaining({
          connectedPorts: new Set([first.port, second.port]),
        }),
      );
    });

    it('handles state corruption reset repair click through the shared repair callback', async () => {
      const repairCallback = jest.fn().mockResolvedValue(true);
      const config = createConfig({ repairCallback });
      handler.registerPortForCriticalError(config);

      config.port.emitTestMessage(
        createRepairMessage({
          repairAction: CriticalErrorRepairAction.Reset,
          criticalErrorType: CriticalErrorType.MissingVaultInDatabase,
        }),
      );

      await flushPromises();

      expect(repairCallback).toHaveBeenCalledWith({
        repairAction: CriticalErrorRepairAction.Reset,
        criticalErrorType: CriticalErrorType.MissingVaultInDatabase,
        backup: null,
        connectedPorts: expect.any(Set),
      });
      expect(jest.mocked(trackVaultCorruptionEvent)).toHaveBeenCalledWith(
        null,
        MetaMetricsEventName.VaultCorruptionRestoreWalletButtonPressed,
        CriticalErrorType.MissingVaultInDatabase,
      );
      expect(jest.mocked(trackCriticalErrorEvent)).toHaveBeenCalledWith(
        null,
        MetaMetricsEventName.CriticalErrorRestoreWalletButtonPressed,
        CriticalErrorType.MissingVaultInDatabase,
        {
          // eslint-disable-next-line @typescript-eslint/naming-convention
          repair_action: CriticalErrorRepairAction.Reset,
        },
      );
    });

    it('does not reset when a recoverable vault is still present', async () => {
      const backup: Backup = {
        KeyringController: { vault: 'encrypted-vault' },
      };
      const repairCallback = jest.fn().mockResolvedValue(true);
      const config = createConfig({
        getBackup: jest.fn().mockResolvedValue(backup),
        repairCallback,
      });
      handler.registerPortForCriticalError(config);

      config.port.emitTestMessage(
        createRepairMessage({
          repairAction: CriticalErrorRepairAction.Reset,
          criticalErrorType: CriticalErrorType.MissingVaultInDatabase,
        }),
      );

      await flushPromises();

      expect(repairCallback).not.toHaveBeenCalled();

      config.port.emitTestMessage(createRepairMessage());
      await flushPromises();

      expect(repairCallback).toHaveBeenCalledWith(
        expect.objectContaining({
          repairAction: CriticalErrorRepairAction.Recover,
        }),
      );
    });
  });

  describe('when port receives CRITICAL_ERROR_SCREEN_VIEWED', () => {
    it('tracks critical error screen view event with backup and criticalErrorType', async () => {
      const backup: Backup = { KeyringController: {} };
      const config = createConfig({
        getBackup: jest.fn().mockResolvedValue(backup),
      });

      handler.registerPortForCriticalError(config);

      config.port.emitTestMessage(createScreenViewedMessage());

      await flushPromises();

      expect(jest.mocked(trackCriticalErrorEvent)).toHaveBeenCalledWith(
        backup,
        MetaMetricsEventName.CriticalErrorScreenViewed,
        CriticalErrorType.BackgroundStateSyncTimeout,
        {
          // eslint-disable-next-line @typescript-eslint/naming-convention
          repair_action: CriticalErrorRepairAction.Recover,
        },
      );
    });

    it('uses a cached error-time backup for screen view tracking without re-reading IndexedDB', async () => {
      const cachedBackup: Backup = { KeyringController: { vault: 'vault' } };
      const getBackup = jest.fn().mockResolvedValue(null);
      const config = createConfig({ getBackup });

      handler.cacheBackup(cachedBackup);
      handler.registerPortForCriticalError(config);

      config.port.emitTestMessage(
        createScreenViewedMessage({
          repairAction: CriticalErrorRepairAction.Recover,
          criticalErrorType: CriticalErrorType.MissingVaultInDatabase,
        }),
      );

      await flushPromises();

      expect(getBackup).not.toHaveBeenCalled();
      expect(jest.mocked(trackCriticalErrorEvent)).toHaveBeenCalledWith(
        cachedBackup,
        MetaMetricsEventName.CriticalErrorScreenViewed,
        CriticalErrorType.MissingVaultInDatabase,
        {
          // eslint-disable-next-line @typescript-eslint/naming-convention
          repair_action: CriticalErrorRepairAction.Recover,
        },
      );
    });

    it('tracks state corruption screen view events with backup and criticalErrorType', async () => {
      const backup: Backup = { KeyringController: { vault: 'vault' } };
      const config = createConfig({
        getBackup: jest.fn().mockResolvedValue(backup),
      });

      handler.registerPortForCriticalError(config);

      config.port.emitTestMessage(
        createScreenViewedMessage({
          repairAction: CriticalErrorRepairAction.Reset,
          criticalErrorType: CriticalErrorType.InaccessibleDatabase,
        }),
      );

      await flushPromises();

      expect(jest.mocked(trackVaultCorruptionEvent)).toHaveBeenCalledWith(
        backup,
        MetaMetricsEventName.VaultCorruptionRestoreWalletScreenViewed,
        CriticalErrorType.InaccessibleDatabase,
      );
      expect(jest.mocked(trackCriticalErrorEvent)).toHaveBeenCalledWith(
        backup,
        MetaMetricsEventName.CriticalErrorScreenViewed,
        CriticalErrorType.InaccessibleDatabase,
        {
          // eslint-disable-next-line @typescript-eslint/naming-convention
          repair_action: CriticalErrorRepairAction.Reset,
        },
      );
    });
  });
});
