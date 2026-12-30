import { EventEmitter } from 'events';
import { jest } from '@jest/globals';
import {
  destroyStreams,
  initStreams,
  setupExtensionStreams,
} from './provider-stream';

type MessageListener = (msg: unknown, port: unknown) => void;

const mockPortMessageListeners: MessageListener[] = [];

jest.mock('webextension-polyfill', () => ({
  // eslint-disable-next-line @typescript-eslint/naming-convention
  __esModule: true,
  default: {
    runtime: {
      id: 'test-extension',
      get lastError() {
        return undefined;
      },
      connect: () => ({
        postMessage: jest.fn(),
        disconnect: jest.fn(),
        onMessage: {
          addListener: (listener: MessageListener) => {
            mockPortMessageListeners.push(listener);
          },
          removeListener: jest.fn(),
        },
        onDisconnect: { addListener: jest.fn(), removeListener: jest.fn() },
      }),
      onMessage: { addListener: jest.fn() },
    },
  },
}));

describe('provider-stream real stream setup', () => {
  beforeEach(() => {
    mockPortMessageListeners.length = 0;
  });

  afterEach(() => {
    destroyStreams();
    jest.restoreAllMocks();
  });

  it('does not exceed EventEmitter maxListeners on init or reconnect', () => {
    const exceeded: string[] = [];
    const originalAddListener = EventEmitter.prototype.addListener;
    const track = function (
      this: EventEmitter,
      event: string | symbol,
      listener: (...args: unknown[]) => void,
    ) {
      const result = originalAddListener.call(this, event, listener);
      const max = this.getMaxListeners();
      if (max > 0 && this.listenerCount(event) > max) {
        exceeded.push(
          `${this.constructor.name}:${String(event)}=${this.listenerCount(event)}>${max}`,
        );
      }
      return result;
    };
    jest.spyOn(EventEmitter.prototype, 'addListener').mockImplementation(track);
    jest.spyOn(EventEmitter.prototype, 'on').mockImplementation(track);

    initStreams();
    expect(exceeded).toStrictEqual([]);

    destroyStreams();
    setupExtensionStreams();
    expect(exceeded).toStrictEqual([]);
  });

  it('ignores background-liveness messages without orphaned stream warnings', async () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(jest.fn());
    initStreams();

    for (const listener of mockPortMessageListeners) {
      listener({ name: 'background-liveness', data: { method: 'ALIVE' } }, {});
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 0));

    expect(warnSpy).not.toHaveBeenCalledWith(
      expect.stringContaining('orphaned data for stream "background-liveness"'),
    );
  });
});
