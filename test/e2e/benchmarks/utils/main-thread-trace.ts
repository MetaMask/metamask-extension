import type { Driver } from '../../webdriver/driver';
import {
  mainThreadMsInWindow,
  parseTraceEvents,
  stepMarkNames,
} from './main-thread-time';
import type { TimerResult } from './types';

/**
 * Traces the home page around one step and reads its main-thread time. Never
 * throws: a failure leaves the step unmeasured for that iteration.
 */

const CATEGORIES = [
  'toplevel',
  'devtools.timeline',
  'disabled-by-default-devtools.timeline',
  'blink.user_timing',
];

/** The size asked for in each `IO.read`. */
const READ_CHUNK_BYTES = 1_048_576;

/** Bound on each CDP command, so a hung trace cannot hang the flow. */
const CDP_TIMEOUT_MS = 60_000;

type Pending = {
  resolve: (value: unknown) => void;
  reject: (e: Error) => void;
};
type CdpMessage = {
  id?: number;
  method?: string;
  params?: unknown;
  result?: unknown;
  error?: unknown;
};

/** A minimal CDP client over a page target's WebSocket. */
class Cdp {
  private readonly ws: WebSocket;

  private nextId = 1;

  private readonly pending = new Map<number, Pending>();

  private readonly listeners = new Map<string, ((params: unknown) => void)[]>();

  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.addEventListener('message', (event: MessageEvent) => {
      const message = JSON.parse(String(event.data)) as CdpMessage;
      if (message.id !== undefined) {
        const pending = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) {
          pending?.reject(new Error(JSON.stringify(message.error)));
        } else {
          pending?.resolve(message.result);
        }
      } else if (message.method) {
        for (const listener of this.listeners.get(message.method) ?? []) {
          listener(message.params);
        }
      }
    });
  }

  static async open(url: string): Promise<Cdp> {
    const ws = new WebSocket(url);
    await new Promise<void>((resolve, reject) => {
      ws.addEventListener('open', () => resolve());
      ws.addEventListener('error', () =>
        reject(new Error('the page target WebSocket failed to open')),
      );
    });
    return new Cdp(ws);
  }

  send<Result = unknown>(method: string, params: object = {}): Promise<Result> {
    const id = this.nextId;
    this.nextId += 1;
    return withTimeout(
      new Promise<Result>((resolve, reject) => {
        this.pending.set(id, {
          resolve: resolve as (value: unknown) => void,
          reject,
        });
        this.ws.send(JSON.stringify({ id, method, params }));
      }),
      `CDP ${method}`,
    );
  }

  /** Resolves with the params of the next `method` event. Call before the command that causes it. */
  once<Params = unknown>(method: string): Promise<Params> {
    return withTimeout(
      new Promise<Params>((resolve) => {
        const listeners = this.listeners.get(method) ?? [];
        listeners.push(resolve as (params: unknown) => void);
        this.listeners.set(method, listeners);
      }),
      `CDP ${method} event`,
    );
  }

  close(): void {
    this.ws.close();
  }
}

function withTimeout<Value>(
  promise: Promise<Value>,
  what: string,
): Promise<Value> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new Error(`${what} timed out after ${CDP_TIMEOUT_MS} ms`)),
      CDP_TIMEOUT_MS,
    );
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export type PageTarget = {
  id: string;
  type: string;
  url: string;
  webSocketDebuggerUrl: string;
};

/**
 * The `home.html` page target, matched to the driver's window handle when there
 * are several; null when absent or ambiguous.
 */
export function pickHomeTarget(
  targets: readonly PageTarget[],
  windowHandle: string | null,
): PageTarget | null {
  const pages = targets.filter(
    (target) => target.type === 'page' && target.url.includes('/home.html'),
  );
  const current = pages.find(
    (page) => windowHandle !== null && windowHandle === `CDwindow-${page.id}`,
  );
  if (current) {
    return current;
  }
  return pages.length === 1 ? pages[0] : null;
}

/** An open trace: the CDP client it was started on. */
export type MainThreadTrace = { cdp: Cdp };

/**
 * Start tracing the home page, before the step's probe is installed and after
 * any wait that should run untraced. Null when tracing could not start.
 */
export async function startMainThreadTrace(
  driver: Driver,
): Promise<MainThreadTrace | null> {
  // `false` turns tracing off, for a run that measures what tracing costs the other series.
  if (process.env.BENCHMARK_MAIN_THREAD_TRACE === 'false') {
    return null;
  }
  let cdp: Cdp | null = null;
  try {
    const caps = await driver.driver.getCapabilities();
    const address = (
      caps.get('goog:chromeOptions') as { debuggerAddress?: string } | undefined
    )?.debuggerAddress;
    if (!address) {
      throw new Error('the browser has no debuggerAddress');
    }
    const targets = (await (
      await fetch(`http://${address}/json/list`)
    ).json()) as PageTarget[];
    const target = pickHomeTarget(
      targets,
      await driver.driver.getWindowHandle(),
    );
    if (!target) {
      throw new Error('no single home.html page target for the current tab');
    }
    cdp = await Cdp.open(target.webSocketDebuggerUrl);
    await cdp.send('Tracing.start', {
      transferMode: 'ReturnAsStream',
      streamFormat: 'json',
      traceConfig: {
        includedCategories: CATEGORIES,
        excludedCategories: ['*'],
      },
    });
    return { cdp };
  } catch (error) {
    console.log(
      `[benchmark] main-thread trace not started: ${(error as Error).message}`,
    );
    cdp?.close();
    return null;
  }
}

async function readStream(cdp: Cdp, handle: string): Promise<string> {
  const parts: string[] = [];
  for (;;) {
    const chunk = await cdp.send<{
      data: string;
      base64Encoded?: boolean;
      eof?: boolean;
    }>('IO.read', { handle, size: READ_CHUNK_BYTES });
    parts.push(
      chunk.base64Encoded
        ? Buffer.from(chunk.data, 'base64').toString('utf8')
        : chunk.data,
    );
    if (chunk.eof) {
      break;
    }
  }
  await cdp.send('IO.close', { handle });
  return parts.join('');
}

/** End the trace and return the step's main-thread ms, or null when unmeasured. */
export async function finishMainThreadTrace(
  trace: MainThreadTrace | null,
  stepId: string,
): Promise<number | null> {
  if (trace === null) {
    return null;
  }
  const { cdp } = trace;
  try {
    const complete = cdp.once<{ stream?: string }>('Tracing.tracingComplete');
    await cdp.send('Tracing.end');
    const { stream } = await complete;
    if (!stream) {
      throw new Error('the trace was not returned as a stream');
    }
    const events = parseTraceEvents(await readStream(cdp, stream));
    const value = mainThreadMsInWindow(events, stepMarkNames(stepId));
    console.log(
      value === null
        ? `[benchmark] ${stepId} mainThreadMs absent: no marks, no CrRendererMain thread or no task events in the trace (${events.length} events)`
        : `[benchmark] ${stepId} mainThreadMs: ${value.toFixed(1)} ms`,
    );
    return value;
  } catch (error) {
    console.log(
      `[benchmark] ${stepId} mainThreadMs absent: ${(error as Error).message}`,
    );
    return null;
  } finally {
    cdp.close();
  }
}

/**
 * {@link finishMainThreadTrace} that keeps the value only when the step's
 * in-page timer reported, since both come from the same probe and trigger.
 */
export async function finishStepTrace(
  trace: MainThreadTrace | null,
  stepId: string,
  inPageTimers: readonly TimerResult[],
): Promise<number | null> {
  const value = await finishMainThreadTrace(trace, stepId);
  if (value !== null && inPageTimers.length === 0) {
    console.log(
      `[benchmark] ${stepId} mainThreadMs absent: the step's in-page timer was absent`,
    );
    return null;
  }
  return value;
}
