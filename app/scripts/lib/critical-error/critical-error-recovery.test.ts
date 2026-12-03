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

function createMockPort(): chrome.runtime.Port {
  const messageListeners: ((message: unknown) => void)[] = [];
  const disconnectListeners: (() => void)[] = [];
  return {
    name: 'test-port',
    onMessage: {
      addListener: jest.fn((listener: (message: unknown) => void) => {
        messageListeners.push(listener);
      }),
      removeListener: jest.fn((listener: (message: unknown) => void) => {
        const i = messageListeners.indexOf(listener);
        if (i !== -1) {
          messageListeners.splice(i, 1);
        }
      }),
    },
    onDisconnect: {
      addListener: jest.fn((listener: () => void) => {
        disconnectListeners.push(listener);
      }),
      removeListener: jest.fn((listener: () => void) => {
        const i = disconnectListeners.indexOf(listener);
        if (i !== -1) {
          disconnectListeners.splice(i, 1);
        }
      }),
    },
    postMessage: jest.fn(),
    disconnect: jest.fn(),
    sender: undefined,
    // Test helper: simulate message from UI
    emitTestMessage(message: unknown) {
      messageListeners.forEach((fn) => fn(message));
    },
    emitTestDisconnect() {
      disconnectListeners.forEach((fn) => fn());
    },
  } as unknown as chrome.runtime.Port;
}

function createConfig(
  overrides: Partial<RegisterPortForCriticalErrorConfig> = {},
): RegisterPortForCriticalErrorConfig {
  const port = createMockPort();
  const getBackup = jest.fn().mockResolvedValue(null);
  const repairCallback = jest.fn().mockResolvedValue(true);
  return { getBackup, port, repairCallback, ...overrides };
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
    handler = new CriticalErrorHandler();
  });

  describe('registerPortForCriticalError', () => {
    it('adds port to connectedPorts and attaches message and disconnect listeners', () => {
      const config = createConfig();

      handler.registerPortForCriticalError(config);

      expect(handler.connectedPorts.has(config.port)).toBe(true);
      expect(handler.connectedPorts.size).toBe(1);
      expect(config.port.onMessage.addListener).toHaveBeenCalledTimes(2);
      expect(config.port.onDisconnect.addListener).toHaveBeenCalledTimes(1);
    });

    it('rolls back an incomplete listener registration', () => {
      const config = createConfig();
      jest
        .mocked(config.port.onDisconnect.addListener)
        .mockImplementationOnce(() => {
          throw new Error('Extension context invalidated.');
        });

      expect(() => handler.registerPortForCriticalError(config)).toThrow(
        'Extension context invalidated.',
      );

      expect(handler.connectedPorts.size).toBe(0);
      expect(config.port.onMessage.removeListener).toHaveBeenCalledTimes(2);
    });
  });

  describe('removeListenersForPort', () => {
    it('removes message listeners and deletes port from connectedPorts', () => {
      const config = createConfig();
      handler.registerPortForCriticalError(config);

      handler.removeListenersForPort(config.port);

      expect(handler.connectedPorts.has(config.port)).toBe(false);
      expect(config.port.onMessage.removeListener).toHaveBeenCalledTimes(2);
      expect(config.port.onDisconnect.removeListener).toHaveBeenCalledTimes(1);
    });

    it('disposes once when the port disconnects before state sync', () => {
      const config = createConfig();
      const dispose = handler.registerPortForCriticalError(config);
      const disconnect = jest.mocked(config.port.onDisconnect.addListener).mock
        .calls[0][0];

      disconnect(config.port);
      dispose();

      expect(handler.connectedPorts.size).toBe(0);
      expect(config.port.onMessage.removeListener).toHaveBeenCalledTimes(2);
      expect(config.port.onDisconnect.removeListener).toHaveBeenCalledTimes(1);
    });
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

      const portWithEmit = config.port as chrome.runtime.Port & {
        emitTestMessage: (message: unknown) => void;
      };
      portWithEmit.emitTestMessage(createRepairMessage());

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
      expect(handler.connectedPorts.size).toBe(0);
    });

    it('returns without restoring when the background backup has no vault', async () => {
      const repairCallback = jest.fn().mockResolvedValue(true);
      const config = createConfig({
        getBackup: jest.fn().mockResolvedValue({ KeyringController: {} }),
        repairCallback,
      });
      handler.registerPortForCriticalError(config);

      const portWithEmit = config.port as chrome.runtime.Port & {
        emitTestMessage: (message: unknown) => void;
      };
      portWithEmit.emitTestMessage(createRepairMessage());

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

      const portWithEmit = config.port as chrome.runtime.Port & {
        emitTestMessage: (message: unknown) => void;
      };
      portWithEmit.emitTestMessage(createRepairMessage());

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

      const firstPort = firstConfig.port as chrome.runtime.Port & {
        emitTestMessage: (message: unknown) => void;
      };
      firstPort.emitTestMessage(createRepairMessage());
      await flushPromises();

      expect(getBackup).not.toHaveBeenCalled();
      expect(repairCallback).toHaveBeenCalledTimes(1);
      expect(repairCallback).toHaveBeenLastCalledWith(
        expect.objectContaining({ backup: cachedBackup }),
      );

      const secondConfig = createConfig({ getBackup, repairCallback });
      handler.registerPortForCriticalError(secondConfig);
      const secondPort = secondConfig.port as chrome.runtime.Port & {
        emitTestMessage: (message: unknown) => void;
      };
      secondPort.emitTestMessage(createRepairMessage());
      await flushPromises();

      expect(getBackup).toHaveBeenCalledTimes(1);
      expect(repairCallback).toHaveBeenCalledTimes(2);
      expect(repairCallback).toHaveBeenLastCalledWith(
        expect.objectContaining({ backup: indexedDbBackup }),
      );
    });

    it('removes listeners from all connected ports before restore', async () => {
      const backup: Backup = {
        KeyringController: { vault: 'encrypted-vault' },
      };
      const sharedRestore = jest.fn().mockResolvedValue(true);
      const getBackup = jest.fn().mockResolvedValue(backup);
      const config1 = createConfig({
        getBackup,
        repairCallback: sharedRestore,
      });
      const config2 = createConfig({
        getBackup,
        repairCallback: sharedRestore,
      });
      handler.registerPortForCriticalError(config1);
      handler.registerPortForCriticalError(config2);

      const portWithEmit = config1.port as chrome.runtime.Port & {
        emitTestMessage: (message: unknown) => void;
      };
      portWithEmit.emitTestMessage(createRepairMessage());

      await flushPromises();

      expect(config1.port.onMessage.removeListener).toHaveBeenCalled();
      expect(config2.port.onMessage.removeListener).toHaveBeenCalled();
      const restoreCall = sharedRestore.mock.calls[0][0];
      expect(restoreCall.connectedPorts.has(config1.port)).toBe(true);
      expect(restoreCall.connectedPorts.has(config2.port)).toBe(true);
      expect(sharedRestore).toHaveBeenCalledTimes(1);
      expect(handler.connectedPorts.size).toBe(0);
    });

    it('handles state corruption reset repair click through the shared repair callback', async () => {
      const repairCallback = jest.fn().mockResolvedValue(true);
      const config = createConfig({ repairCallback });
      handler.registerPortForCriticalError(config);

      const portWithEmit = config.port as chrome.runtime.Port & {
        emitTestMessage: (message: unknown) => void;
      };
      portWithEmit.emitTestMessage(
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

      const portWithEmit = config.port as chrome.runtime.Port & {
        emitTestMessage: (message: unknown) => void;
      };
      portWithEmit.emitTestMessage(
        createRepairMessage({
          repairAction: CriticalErrorRepairAction.Reset,
          criticalErrorType: CriticalErrorType.MissingVaultInDatabase,
        }),
      );

      await flushPromises();

      expect(repairCallback).not.toHaveBeenCalled();
      expect(handler.connectedPorts.has(config.port)).toBe(true);
    });
  });

  describe('when port receives CRITICAL_ERROR_SCREEN_VIEWED', () => {
    it('tracks critical error screen view event with backup and criticalErrorType', async () => {
      const backup: Backup = { KeyringController: {} };
      const config = createConfig({
        getBackup: jest.fn().mockResolvedValue(backup),
      });

      handler.registerPortForCriticalError(config);

      const portWithEmit = config.port as chrome.runtime.Port & {
        emitTestMessage: (message: unknown) => void;
      };
      portWithEmit.emitTestMessage(createScreenViewedMessage());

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

      const portWithEmit = config.port as chrome.runtime.Port & {
        emitTestMessage: (message: unknown) => void;
      };
      portWithEmit.emitTestMessage(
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

      const portWithEmit = config.port as chrome.runtime.Port & {
        emitTestMessage: (message: unknown) => void;
      };
      portWithEmit.emitTestMessage(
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
