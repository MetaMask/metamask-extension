import type browser from 'webextension-polyfill';
import {
  APP_INIT_LIVENESS_METHOD,
  BACKGROUND_INITIALIZED_METHOD,
  BACKGROUND_LIVENESS_METHOD,
} from '../../../shared/constants/ui-initialization';
import {
  DISPLAY_GENERAL_STARTUP_ERROR,
  RELOAD_WINDOW,
} from '../../../shared/constants/start-up-errors';
import {
  CriticalErrorRepairAction,
  CriticalErrorType,
  METHOD_DISPLAY_STATE_CORRUPTION_ERROR,
} from '../../../shared/constants/critical-error';
import { INACCESSIBLE_DATABASE_ERROR } from '../../../shared/constants/errors';
import { CriticalStartupErrorHandler } from './critical-startup-error-handler';

const mockDisplayCriticalErrorMessage = jest.fn();

jest.mock('./display-critical-error', () => ({
  displayCriticalErrorMessage: (...args: unknown[]) =>
    mockDisplayCriticalErrorMessage(...args),
  CriticalErrorTranslationKey: {
    TroubleStarting: 'troubleStarting',
    SomethingIsWrong: 'somethingIsWrong',
  },
}));

type MessageListener = (message: unknown) => void;

function createMockPort(): browser.Runtime.Port & {
  simulateMessage: (message: unknown) => void;
} {
  const messageListeners: MessageListener[] = [];

  return {
    name: 'popup',
    onMessage: {
      addListener: jest.fn((listener: MessageListener) => {
        messageListeners.push(listener);
      }),
      removeListener: jest.fn((listener: MessageListener) => {
        const index = messageListeners.indexOf(listener);
        if (index > -1) {
          messageListeners.splice(index, 1);
        }
      }),
      hasListener: jest.fn(),
      hasListeners: jest.fn(),
    },
    onDisconnect: {
      addListener: jest.fn(),
      removeListener: jest.fn(),
      hasListener: jest.fn(),
      hasListeners: jest.fn(),
    },
    postMessage: jest.fn(),
    disconnect: jest.fn(),
    simulateMessage(message: unknown) {
      for (const listener of [...messageListeners]) {
        listener(message);
      }
    },
  } as unknown as browser.Runtime.Port & {
    simulateMessage: (message: unknown) => void;
  };
}

/**
 * Advance timers by the given amount and flush all pending microtasks.
 * Uses jest.advanceTimersByTimeAsync when available for proper timer+promise interleaving.
 *
 * @param ms - Milliseconds to advance timers by.
 */
async function advanceTimersAndFlush(ms: number): Promise<void> {
  await jest.advanceTimersByTimeAsync(ms);
}

/**
 * Flush all pending microtasks without advancing timers.
 */
async function flushMicrotasks(): Promise<void> {
  await jest.advanceTimersByTimeAsync(0);
}

describe('CriticalStartupErrorHandler', () => {
  let port: ReturnType<typeof createMockPort>;
  let container: HTMLElement;

  beforeEach(() => {
    jest.useFakeTimers();
    port = createMockPort();
    container = document.createElement('div');
    const rootContainer = document.createElement('div');
    rootContainer.appendChild(container);

    // Mock displayCriticalErrorMessage to resolve.
    // The real function returns Promise<never> (always throws), but in tests
    // we just need to verify it was called with the right arguments.
    mockDisplayCriticalErrorMessage.mockResolvedValue(undefined);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  describe('Phase 1: Liveness check', () => {
    it('displays error when ALIVE message is not received within 15 seconds', async () => {
      const handler = new CriticalStartupErrorHandler(port, container);
      handler.install();

      await advanceTimersAndFlush(15_000);

      expect(mockDisplayCriticalErrorMessage).toHaveBeenCalledWith(
        container,
        'troubleStarting',
        expect.objectContaining({
          message: 'Background connection unresponsive',
        }),
        {
          port,
          criticalErrorType: CriticalErrorType.BackgroundConnectionTimeout,
        },
      );
    });
  });

  describe('Phase 2: Initialization check', () => {
    it('displays error when BACKGROUND_INITIALIZED_METHOD is not received within 16 seconds after ALIVE', async () => {
      const handler = new CriticalStartupErrorHandler(port, container);
      handler.install();

      port.simulateMessage({
        data: { method: BACKGROUND_LIVENESS_METHOD },
      });
      await flushMicrotasks();

      await advanceTimersAndFlush(16_000);

      expect(mockDisplayCriticalErrorMessage).toHaveBeenCalledWith(
        container,
        'troubleStarting',
        expect.objectContaining({
          message: 'Background initialization timeout',
        }),
        {
          port,
          criticalErrorType: CriticalErrorType.BackgroundInitTimeout,
        },
      );
    });
  });

  describe('Phase 3: State sync check', () => {
    it('displays error when START_UI_SYNC is not received within 16 seconds after INITIALIZED', async () => {
      const handler = new CriticalStartupErrorHandler(port, container);
      handler.install();

      port.simulateMessage({
        data: { method: BACKGROUND_LIVENESS_METHOD },
      });
      await flushMicrotasks();

      port.simulateMessage({
        data: { method: BACKGROUND_INITIALIZED_METHOD },
      });
      await flushMicrotasks();

      await advanceTimersAndFlush(16_000);

      expect(mockDisplayCriticalErrorMessage).toHaveBeenCalledWith(
        container,
        'troubleStarting',
        expect.objectContaining({
          message: 'Background state sync timeout',
        }),
        {
          port,
          criticalErrorType: CriticalErrorType.BackgroundStateSyncTimeout,
        },
      );
    });
  });

  describe('Startup milestones', () => {
    it('keeps the current deadline when a later milestone arrives early', async () => {
      const handler = new CriticalStartupErrorHandler(port, container);
      handler.install();
      await advanceTimersAndFlush(14_000);

      port.simulateMessage({ data: { method: BACKGROUND_INITIALIZED_METHOD } });
      await advanceTimersAndFlush(1_000);

      expect(mockDisplayCriticalErrorMessage).toHaveBeenCalledWith(
        container,
        'troubleStarting',
        expect.objectContaining({
          message: 'Background connection unresponsive',
        }),
        {
          port,
          criticalErrorType: CriticalErrorType.BackgroundConnectionTimeout,
        },
      );
    });

    it('does not restart the initialization timer when liveness repeats', async () => {
      const handler = new CriticalStartupErrorHandler(port, container);
      handler.install();
      port.simulateMessage({ data: { method: BACKGROUND_LIVENESS_METHOD } });
      await advanceTimersAndFlush(15_000);

      port.simulateMessage({ data: { method: BACKGROUND_LIVENESS_METHOD } });
      await advanceTimersAndFlush(1_000);

      expect(mockDisplayCriticalErrorMessage).toHaveBeenCalledWith(
        container,
        'troubleStarting',
        expect.objectContaining({
          message: 'Background initialization timeout',
        }),
        { port, criticalErrorType: CriticalErrorType.BackgroundInitTimeout },
      );
    });

    it('accepts early initialization and cancels the final deadline on sync', async () => {
      const handler = new CriticalStartupErrorHandler(port, container);
      handler.install();
      port.simulateMessage({ data: { method: BACKGROUND_INITIALIZED_METHOD } });
      await advanceTimersAndFlush(14_000);

      port.simulateMessage({ data: { method: BACKGROUND_LIVENESS_METHOD } });
      await advanceTimersAndFlush(15_000);
      handler.startUiSyncReceived();
      await advanceTimersAndFlush(50_000);

      expect(mockDisplayCriticalErrorMessage).not.toHaveBeenCalled();
    });
  });

  describe('uninstall', () => {
    it('ignores late startup errors and deadlines after uninstall', async () => {
      const handler = new CriticalStartupErrorHandler(port, container);
      handler.install();
      handler.uninstall();

      port.simulateMessage({
        data: {
          method: DISPLAY_GENERAL_STARTUP_ERROR,
          params: { error: { message: 'Late startup error' } },
        },
      });
      await advanceTimersAndFlush(50_000);

      expect(mockDisplayCriticalErrorMessage).not.toHaveBeenCalled();
    });
  });

  describe('message handling', () => {
    it('handles RELOAD_WINDOW by reloading the page', () => {
      const reloadMock = jest.fn();
      Object.defineProperty(window, 'location', {
        value: { ...window.location, reload: reloadMock },
        writable: true,
      });

      const handler = new CriticalStartupErrorHandler(port, container);
      handler.install();

      port.simulateMessage({
        data: { method: RELOAD_WINDOW },
      });

      expect(reloadMock).toHaveBeenCalled();

      handler.uninstall();
    });

    it('handles METHOD_DISPLAY_STATE_CORRUPTION_ERROR with the critical error screen', async () => {
      const handler = new CriticalStartupErrorHandler(port, container);
      handler.install();
      const error = {
        message: INACCESSIBLE_DATABASE_ERROR,
        name: 'PersistenceError',
        stack: '',
        cause: {
          message: 'Error: An unexpected error occurred',
          name: 'Error',
        },
      };
      port.simulateMessage({
        data: {
          method: METHOD_DISPLAY_STATE_CORRUPTION_ERROR,
          params: {
            analyticsConsent: true,
            error,
            criticalErrorType: CriticalErrorType.InaccessibleDatabase,
            currentLocale: 'en',
            theme: 'light',
            repairAction: CriticalErrorRepairAction.Recover,
          },
        },
      });
      await flushMicrotasks();

      expect(mockDisplayCriticalErrorMessage).toHaveBeenCalledWith(
        container,
        'troubleStarting',
        error,
        {
          currentLocale: 'en',
          theme: 'light',
          port,
          criticalErrorType: CriticalErrorType.InaccessibleDatabase,
          repairActionFromBackground: CriticalErrorRepairAction.Recover,
          analyticsConsentFromBackground: true,
          backgroundCaptureAttempted: true,
        },
      );

      handler.uninstall();
    });

    it('handles DISPLAY_GENERAL_STARTUP_ERROR with port', async () => {
      const handler = new CriticalStartupErrorHandler(port, container);
      handler.install();

      port.simulateMessage({
        data: {
          method: DISPLAY_GENERAL_STARTUP_ERROR,
          params: {
            error: { message: 'startup error', name: 'Error', stack: '' },
            currentLocale: 'en',
            theme: 'dark',
          },
        },
      });
      await flushMicrotasks();

      expect(mockDisplayCriticalErrorMessage).toHaveBeenCalledWith(
        container,
        'troubleStarting',
        { message: 'startup error', name: 'Error', stack: '' },
        {
          currentLocale: 'en',
          theme: 'dark',
          port,
          criticalErrorType: CriticalErrorType.GeneralStartupError,
          backgroundCaptureAttempted: true,
        },
      );

      handler.uninstall();
    });

    it('ignores messages without data property', async () => {
      const handler = new CriticalStartupErrorHandler(port, container);
      handler.install();

      port.simulateMessage({ something: 'else' });
      await flushMicrotasks();

      handler.uninstall();

      expect(mockDisplayCriticalErrorMessage).not.toHaveBeenCalled();
    });

    it('ignores messages without method property', async () => {
      const handler = new CriticalStartupErrorHandler(port, container);
      handler.install();

      port.simulateMessage({ data: { notMethod: 'something' } });
      await flushMicrotasks();

      handler.uninstall();

      expect(mockDisplayCriticalErrorMessage).not.toHaveBeenCalled();
    });

    it('does not call displayCriticalErrorMessage when DISPLAY_GENERAL_STARTUP_ERROR has no valid params', async () => {
      const handler = new CriticalStartupErrorHandler(port, container);
      handler.install();

      port.simulateMessage({
        data: { method: DISPLAY_GENERAL_STARTUP_ERROR },
      });
      await flushMicrotasks();

      expect(mockDisplayCriticalErrorMessage).not.toHaveBeenCalled();
      handler.uninstall();
    });

    it('does not call displayCriticalErrorMessage when METHOD_DISPLAY_STATE_CORRUPTION_ERROR has no valid params', async () => {
      const handler = new CriticalStartupErrorHandler(port, container);
      handler.install();

      port.simulateMessage({
        data: { method: METHOD_DISPLAY_STATE_CORRUPTION_ERROR },
      });
      await flushMicrotasks();

      expect(mockDisplayCriticalErrorMessage).not.toHaveBeenCalled();
      handler.uninstall();
    });

    it('ignores a corruption error message that carries no valid criticalErrorType', async () => {
      const handler = new CriticalStartupErrorHandler(port, container);
      handler.install();

      port.simulateMessage({
        data: {
          method: METHOD_DISPLAY_STATE_CORRUPTION_ERROR,
          params: {
            error: {
              message: INACCESSIBLE_DATABASE_ERROR,
              name: 'PersistenceError',
              stack: '',
            },
            currentLocale: 'en',
          },
        },
      });
      await flushMicrotasks();

      expect(mockDisplayCriticalErrorMessage).not.toHaveBeenCalled();
      handler.uninstall();
    });

    it('sets receivedAppInitPing when APP_INIT_LIVENESS_METHOD is received', async () => {
      const handler = new CriticalStartupErrorHandler(port, container);
      handler.install();

      port.simulateMessage({
        data: { method: APP_INIT_LIVENESS_METHOD },
      });
      await flushMicrotasks();

      // Advance past liveness timeout so Phase 1 would fire; error should include
      // sentryTags from #attachAppInitPingSentryTag (receivedAppInitPing true).
      await advanceTimersAndFlush(15_000);

      expect(mockDisplayCriticalErrorMessage).toHaveBeenCalledWith(
        container,
        'troubleStarting',
        expect.objectContaining({
          message: 'Background connection unresponsive',
        }),
        {
          port,
          criticalErrorType: CriticalErrorType.BackgroundConnectionTimeout,
        },
      );
      const capturedError = mockDisplayCriticalErrorMessage.mock.calls[0][2];
      expect(
        (capturedError as { sentryTags?: Record<string, string> }).sentryTags,
      ).toStrictEqual({ 'uiStartup.receivedAppInitPing': 'true' });
      handler.uninstall();
    });
  });
});
