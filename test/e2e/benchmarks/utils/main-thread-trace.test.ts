import type { Driver } from '../../webdriver/driver';
import {
  finishMainThreadTrace,
  finishStepTrace,
  pickHomeTarget,
  startMainThreadTrace,
  type PageTarget,
} from './main-thread-trace';

const target = (id: string, url: string, type = 'page'): PageTarget => ({
  id,
  type,
  url,
  webSocketDebuggerUrl: `ws://127.0.0.1:9222/devtools/page/${id}`,
});
const HOME = 'chrome-extension://abc/home.html';

describe('pickHomeTarget', () => {
  it('takes the only home.html page', () => {
    const targets = [
      target('1', 'about:blank'),
      target('2', `${HOME}#/`),
      target('3', 'chrome-extension://abc/background.html', 'background_page'),
    ];

    expect(pickHomeTarget(targets, null)?.id).toBe('2');
    expect(pickHomeTarget(targets, 'CDwindow-9')?.id).toBe('2');
  });

  it('takes the one whose id is the current window handle, of several', () => {
    const targets = [target('2', HOME), target('3', `${HOME}#/send`)];

    expect(pickHomeTarget(targets, 'CDwindow-3')?.id).toBe('3');
  });

  it('is null where the choice is ambiguous or there is none', () => {
    const several = [target('2', HOME), target('3', HOME)];

    expect(pickHomeTarget(several, 'CDwindow-9')).toBeNull();
    expect(pickHomeTarget(several, null)).toBeNull();
    expect(pickHomeTarget([target('1', 'about:blank')], null)).toBeNull();
    expect(pickHomeTarget([], null)).toBeNull();
  });

  it('ignores a non-page target at a home.html url', () => {
    expect(
      pickHomeTarget([target('2', HOME, 'service_worker')], 'CDwindow-2'),
    ).toBeNull();
  });
});

describe('startMainThreadTrace', () => {
  it('is null without reading the browser where BENCHMARK_MAIN_THREAD_TRACE is false', async () => {
    const previous = process.env.BENCHMARK_MAIN_THREAD_TRACE;
    process.env.BENCHMARK_MAIN_THREAD_TRACE = 'false';
    const getCapabilities = jest.fn();
    try {
      expect(
        await startMainThreadTrace({
          driver: { getCapabilities },
        } as unknown as Parameters<typeof startMainThreadTrace>[0]),
      ).toBeNull();
      expect(getCapabilities).not.toHaveBeenCalled();
    } finally {
      if (previous === undefined) {
        delete process.env.BENCHMARK_MAIN_THREAD_TRACE;
      } else {
        process.env.BENCHMARK_MAIN_THREAD_TRACE = previous;
      }
    }
  });

  beforeEach(() => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('is null, and does not throw, where the browser has no debugger address', async () => {
    const driver = {
      driver: {
        getCapabilities: async () => ({ get: () => undefined }),
        getWindowHandle: async () => 'CDwindow-1',
      },
    } as unknown as Driver;

    await expect(startMainThreadTrace(driver)).resolves.toBeNull();
  });

  it('is null, and does not throw, where the capabilities cannot be read', async () => {
    const driver = {
      driver: {
        getCapabilities: async () => {
          throw new Error('session gone');
        },
      },
    } as unknown as Driver;

    await expect(startMainThreadTrace(driver)).resolves.toBeNull();
  });
});

type Sent = { id: number; method: string; params: Record<string, unknown> };

/**
 * A page target's WebSocket that answers the commands the trace uses, handing
 * back `traceText` as the stream `Tracing.end` completes into.
 */
function installFakeWebSocket(
  traceText: string,
  { failStart = false }: { failStart?: boolean } = {},
): { sent: Sent[]; closed: () => boolean } {
  const sent: Sent[] = [];
  let isClosed = false;
  class FakeWebSocket {
    private readonly listeners: Record<string, ((event: unknown) => void)[]> =
      {};

    constructor() {
      setTimeout(() => this.emit('open', {}), 0);
    }

    addEventListener(type: string, listener: (event: unknown) => void): void {
      (this.listeners[type] ??= []).push(listener);
    }

    private emit(type: string, event: unknown): void {
      for (const listener of this.listeners[type] ?? []) {
        listener(event);
      }
    }

    private reply(message: object): void {
      setTimeout(
        () => this.emit('message', { data: JSON.stringify(message) }),
        0,
      );
    }

    send(data: string): void {
      const request = JSON.parse(data) as Sent;
      sent.push(request);
      if (request.method === 'Tracing.start' && failStart) {
        this.reply({ id: request.id, error: { message: 'no tracing' } });
        return;
      }
      if (request.method === 'IO.read') {
        this.reply({
          id: request.id,
          result: { data: traceText, base64Encoded: false, eof: true },
        });
        return;
      }
      this.reply({ id: request.id, result: {} });
      if (request.method === 'Tracing.end') {
        this.reply({
          method: 'Tracing.tracingComplete',
          params: { stream: 'stream-1' },
        });
      }
    }

    close(): void {
      isClosed = true;
    }
  }
  Object.assign(globalThis, { WebSocket: FakeWebSocket });
  return { sent, closed: () => isClosed };
}

const driverOnHomePage = {
  driver: {
    getCapabilities: async () => ({
      get: () => ({ debuggerAddress: '127.0.0.1:9222' }),
    }),
    getWindowHandle: async () => 'CDwindow-2',
  },
} as unknown as Driver;

describe('a trace through a page target', () => {
  const realWebSocket = globalThis.WebSocket;
  const realFetch = globalThis.fetch;
  const events = [
    {
      ph: 'M',
      name: 'thread_name',
      pid: 1,
      tid: 1,
      ts: 0,
      args: { name: 'CrRendererMain' },
    },
    { ph: 'R', name: 'bench:step:trigger', pid: 1, tid: 1, ts: 100_000 },
    { ph: 'R', name: 'bench:step:destination', pid: 1, tid: 1, ts: 200_000 },
    { ph: 'X', name: 'RunTask', pid: 1, tid: 1, ts: 100_000, dur: 66_000 },
  ];

  beforeEach(() => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    globalThis.fetch = jest.fn(async () => ({
      json: async () => [target('2', HOME)],
    })) as unknown as typeof fetch;
  });

  afterEach(() => {
    globalThis.WebSocket = realWebSocket;
    globalThis.fetch = realFetch;
    jest.restoreAllMocks();
  });

  it('starts tracing before the step and reads its main-thread time after it', async () => {
    const socket = installFakeWebSocket(
      JSON.stringify({ traceEvents: events }),
    );

    const trace = await startMainThreadTrace(driverOnHomePage);
    const value = await finishMainThreadTrace(trace, 'step');

    expect(value).toBe(66);
    expect(socket.sent.map(({ method }) => method)).toStrictEqual([
      'Tracing.start',
      'Tracing.end',
      'IO.read',
      'IO.close',
    ]);
    expect(socket.sent[0].params).toMatchObject({
      transferMode: 'ReturnAsStream',
    });
    expect(socket.closed()).toBe(true);
  });

  it('keeps the value where the step also has its in-page timer, and drops it where it does not', async () => {
    installFakeWebSocket(JSON.stringify({ traceEvents: events }));
    const timers = [{ id: 'step', value: 5, unit: 'ms' as const }];

    await expect(
      finishStepTrace(
        await startMainThreadTrace(driverOnHomePage),
        'step',
        timers,
      ),
    ).resolves.toBe(66);
    await expect(
      finishStepTrace(await startMainThreadTrace(driverOnHomePage), 'step', []),
    ).resolves.toBeNull();
  });

  it('is unmeasured, not zero, for a trace without the step marks', async () => {
    installFakeWebSocket(JSON.stringify({ traceEvents: events.slice(0, 1) }));

    const trace = await startMainThreadTrace(driverOnHomePage);

    await expect(finishMainThreadTrace(trace, 'step')).resolves.toBeNull();
  });

  it('is unmeasured where the stream is not a trace, and still closes the socket', async () => {
    const socket = installFakeWebSocket('not json');

    const trace = await startMainThreadTrace(driverOnHomePage);

    await expect(finishMainThreadTrace(trace, 'step')).resolves.toBeNull();
    expect(socket.closed()).toBe(true);
  });

  it('does not start where tracing is refused, and does not throw', async () => {
    const socket = installFakeWebSocket('{}', { failStart: true });

    await expect(startMainThreadTrace(driverOnHomePage)).resolves.toBeNull();
    expect(socket.closed()).toBe(true);
  });
});

describe('finishMainThreadTrace and finishStepTrace', () => {
  beforeEach(() => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('is null for a trace that was not started', async () => {
    await expect(finishMainThreadTrace(null, 'step')).resolves.toBeNull();
    await expect(finishStepTrace(null, 'step', [])).resolves.toBeNull();
  });
});
