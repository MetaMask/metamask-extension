import { jest } from '@jest/globals';
import browser from 'webextension-polyfill';
import {
  destroyStreams,
  initStreams,
  setupExtensionStreams,
} from './provider-stream';

// Set env before any imports or mocks
process.env.PHISHING_WARNING_PAGE_URL = 'https://example.com/phishing';

// Capture pipeline callbacks via global to satisfy Jest module factory rules
// eslint-disable-next-line @typescript-eslint/no-explicit-any
(global as any).mockPipeline = jest.fn();
// eslint-disable-next-line @typescript-eslint/no-explicit-any
(global as any).mockOnMessageListeners = [] as ((
  message: unknown,
) => unknown)[];

jest.mock('readable-stream', () => {
  const { Transform: RealTransform } = jest.requireActual(
    'readable-stream',
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ) as any;
  return {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    pipeline: (...args: unknown[]) => (global as any).mockPipeline(...args),
    Transform: RealTransform,
  };
});

// Mock phishing-stream to avoid URL parsing issue at module load
jest.mock('./phishing-stream', () => ({
  connectPhishingChannelToWarningSystem: () => {
    // empty on purpose
  },
}));

jest.mock('@metamask/object-multiplex', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return function mockObjectMultiplex(this: any) {
    return {
      destroyed: false,
      writableEnded: false,
      setMaxListeners: () => {
        // empty on purpose
      },
      ignoreStream: () => {
        // empty on purpose
      },
      createStream() {
        return { removeAllListeners: jest.fn(), destroy: jest.fn() };
      },
      removeAllListeners: jest.fn(),
      destroy: jest.fn(),
      end() {
        this.writableEnded = true;
      },
    };
  };
});

jest.mock('@metamask/post-message-stream', () => ({
  WindowPostMessageStream: class {
    once(_event: string, _fn: () => void) {
      // empty on purpose
    }
  },
}));

jest.mock('extension-port-stream', () => ({
  ExtensionPortStream: class {
    setMaxListeners(_n: number) {
      // empty on purpose
    }

    once(_event: string, _fn: () => void) {
      // empty on purpose
    }

    on(_event: string, _fn: (data: unknown) => void) {
      // empty on purpose
    }
  },
}));

jest.mock('webextension-polyfill', () => ({
  /* eslint-disable-next-line @typescript-eslint/naming-convention */
  __esModule: true,
  default: {
    runtime: {
      id: 'test-extension',
      get lastError() {
        return undefined;
      },
      connect: () => ({
        disconnect: jest.fn(),
        onDisconnect: {
          addListener: jest.fn(),
          removeListener: jest.fn(),
        },
      }),
      onMessage: {
        addListener: (listener: (message: unknown) => unknown) => {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (global as any).mockOnMessageListeners.push(listener);
        },
      },
    },
  },
}));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
(global as any).mockLogCalls = [] as unknown[];
jest.mock('./stream-utils', () => ({
  logStreamDisconnectWarning: (...args: unknown[]) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (global as any).mockLogCalls.push(args);
  },
}));

afterEach(() => {
  destroyStreams();
});

describe('provider-stream logging filter', () => {
  beforeEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (global as any).mockPipeline.mockClear();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (global as any).mockLogCalls = [];
  });

  it('initStreams (page mux): logs unconditionally on both completion and error', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const callsBefore = (global as any).mockPipeline.mock.calls.length;
    initStreams();
    // The page mux pipeline is the first pipeline call in initStreams
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const pageMuxCall = (global as any).mockPipeline.mock.calls[callsBefore];
    const cb = pageMuxCall[pageMuxCall.length - 1] as (err?: Error) => void;

    // Clean completion (no error) - still logs
    cb(undefined);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((global as any).mockLogCalls.length).toBe(1);

    // Error case - logs again
    cb(new Error('boom'));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((global as any).mockLogCalls.length).toBe(2);
  });

  it('setupExtensionStreams: logs unconditionally on both completion and error', () => {
    initStreams();
    destroyStreams();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const before = (global as any).mockPipeline.mock.calls.length;
    setupExtensionStreams();
    // The extension mux pipeline is the first new call after invoking setupExtensionStreams
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const firstNewCall = (global as any).mockPipeline.mock.calls[before];
    const cb = firstNewCall[firstNewCall.length - 1] as (err?: Error) => void;

    // Clean completion (no error) - still logs
    cb(undefined);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((global as any).mockLogCalls.length).toBe(1);

    // Error case - logs again
    cb(new Error('boom'));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((global as any).mockLogCalls.length).toBe(2);
  });
});

describe('provider port disconnect', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  function disconnect(message?: string) {
    jest.useFakeTimers();
    const warn = jest.spyOn(console, 'warn').mockImplementation(jest.fn());
    const lastError = jest.spyOn(browser.runtime, 'lastError', 'get');
    if (message) {
      lastError.mockReturnValue({ message });
    }
    const connect = jest.spyOn(browser.runtime, 'connect');
    initStreams();
    const port = connect.mock.results[0].value as browser.Runtime.Port;
    const [listener] = jest.mocked(port.onDisconnect.addListener).mock.calls[0];

    listener(port);

    expect(lastError).toHaveBeenCalled();
    expect(port.disconnect).toHaveBeenCalledTimes(1);
    return { connect, warn };
  }

  it('leaves BFCache reconnection to pageshow', () => {
    const { connect, warn } = disconnect(
      'The page keeping the extension port is moved into back/forward cache, so the message channel is closed.',
    );
    jest.advanceTimersByTime(1000);
    expect(connect).toHaveBeenCalledTimes(1);
    expect(warn).not.toHaveBeenCalled();
    setupExtensionStreams();
    expect(connect).toHaveBeenCalledTimes(2);
  });

  it('silently retries after one second when the port disconnects without an error', () => {
    const { connect, warn } = disconnect();
    jest.advanceTimersByTime(999);
    expect(connect).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1);
    expect(connect).toHaveBeenCalledTimes(2);
    expect(warn).not.toHaveBeenCalled();
  });

  it('skips a pending retry when an extension reload invalidates the context', () => {
    const { connect } = disconnect();
    jest.replaceProperty<{ id?: string }, 'id'>(
      browser.runtime,
      'id',
      undefined,
    );

    jest.advanceTimersByTime(1000);

    expect(connect).toHaveBeenCalledTimes(1);
  });

  it('retries an unexpected connection failure', () => {
    const { connect } = disconnect('Could not establish connection.');
    jest.advanceTimersByTime(1000);
    expect(connect).toHaveBeenCalledTimes(2);
  });

  it('does not open another port when recovery beats the pending retry', () => {
    const { connect } = disconnect('Could not establish connection.');
    setupExtensionStreams();
    jest.advanceTimersByTime(1000);
    expect(connect).toHaveBeenCalledTimes(2);
  });
});

describe('provider-stream runtime message listener', () => {
  it('does not claim a response for unrelated messages', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const listeners = (global as any).mockOnMessageListeners as ((
      message: unknown,
    ) => unknown)[];
    const listenerCountBefore = listeners.length;
    initStreams();
    const listener = listeners[listenerCountBefore];

    const result = listener({ type: 'unrelated' });

    expect(result).toBeUndefined();
  });
});
