import path from 'path';
import { promises as fs } from 'fs';
import type { BrowserContext, CDPSession, Page } from '@playwright/test';
import {
  IMPORT_SRP_ROUTE,
  MANAGE_WALLET_RECOVERY_ROUTE,
  MULTICHAIN_ACCOUNT_PRIVATE_KEY_LIST_PAGE_ROUTE,
  ONBOARDING_ROUTE,
  RESTORE_VAULT_ROUTE,
  REVEAL_SEED_ROUTE,
} from '../../../../../ui/helpers/constants/routes';

const INTERVAL_MS = 250;
const QUALITY = 60;
const CAPTURE = { format: 'jpeg', quality: QUALITY } as const;
/** A capture that does not settle in this time wedges its CDP session. */
const CAPTURE_TIMEOUT_MS = 5_000;
/** Upper bound on the final flush, so `stop()` cannot deadlock cleanup. */
const STOP_FLUSH_TIMEOUT_MS = 2_000;
/** Upper bound on waiting for in-flight captures before an explicit screenshot. */
const PAUSE_SETTLE_TIMEOUT_MS = 500;

/** Routes that can show or take the recovery phrase, private keys or password. */
const SENSITIVE_ROUTES = [
  ONBOARDING_ROUTE,
  REVEAL_SEED_ROUTE,
  MANAGE_WALLET_RECOVERY_ROUTE,
  MULTICHAIN_ACCOUNT_PRIVATE_KEY_LIST_PAGE_ROUTE,
  IMPORT_SRP_ROUTE,
  RESTORE_VAULT_ROUTE,
];

type PageEntry = {
  page: Page;
  index: number;
  session: CDPSession;
  lastBuffer?: Buffer;
  lastTs: number;
  capturing: boolean;
  /** A crashed tab fails every tick; only the first failure is logged. */
  failing: boolean;
  /** On a sensitive route; logged once until the page leaves it. */
  sensitive: boolean;
  closed: boolean;
  onClose: () => void;
};

type ScreencastEventType =
  | 'start'
  | 'page-attach'
  | 'page-close'
  | 'skip-sensitive'
  | 'error'
  | 'stop';

export type ScreencastRecorderOptions = {
  /** Directory that receives `frames/`, `frames.jsonl` and `events.jsonl`. */
  dir: string;
  context: BrowserContext;
  /** The main extension page. It is never closed as an onboarding leftover. */
  extensionPage?: Page;
  /** Per-capture timeout. A timed-out CDP session is detached and re-attached. */
  captureTimeoutMs?: number;
  /** Upper bound on the final flush in `stop()`. */
  stopFlushTimeoutMs?: number;
};

class CaptureTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`Page.captureScreenshot timed out after ${timeoutMs}ms`);
    this.name = 'CaptureTimeoutError';
  }
}

/** The launch option wins over the `MM_SCREENCAST_DIR` environment variable. */
export function resolveScreencastDir(
  optionDir: string | undefined,
  env: Record<string, string | undefined>,
): string | undefined {
  const dir = optionDir ?? env.MM_SCREENCAST_DIR;
  return dir?.trim() ? dir : undefined;
}

/** Onboarding screens may show the recovery phrase and password. */
export function isOnboardingUrl(url: string): boolean {
  return url.includes(ONBOARDING_ROUTE);
}

/**
 * Screens that can show or take wallet secrets are never recorded. Extension
 * routes live in the URL hash, for example `home.html#/seed/<keyringId>`.
 *
 * @param url - Page URL.
 * @returns True when the page must not be captured.
 */
export function isSensitiveUrl(url: string): boolean {
  const route = url.split('#')[1]?.split('?')[0] ?? '';
  return (
    isOnboardingUrl(url) ||
    SENSITIVE_ROUTES.some(
      (prefix) => route === prefix || route.startsWith(`${prefix}/`),
    )
  );
}

/**
 * Records every page of a Playwright browser context by taking a CDP
 * screenshot of its emulated viewport every 250 ms. Output: `frames/`,
 * `frames.jsonl` and `events.jsonl`; runtime errors are logged and never
 * thrown.
 *
 * A timer polls each page, so pages without changes still get a capture but
 * byte-identical frames are not written. A page with a capture in flight is
 * skipped until it finishes, so a slow capture cannot build a queue.
 */
export class ScreencastRecorder {
  private readonly options: ScreencastRecorderOptions;

  private readonly entries = new Map<Page, PageEntry>();

  private readonly attaching = new Set<Page>();

  private readonly pending = new Set<Promise<void>>();

  private readonly captureTimers = new Set<ReturnType<typeof setTimeout>>();

  private nextIndex = 0;

  private timer?: ReturnType<typeof setInterval>;

  private started = false;

  private stopped = false;

  /** Non-zero while explicit screenshots run; new ticks are suppressed. */
  private pauseDepth = 0;

  constructor(options: ScreencastRecorderOptions) {
    this.options = options;
  }

  private readonly onPage = (page: Page): void => {
    this.attach(page).catch(() => undefined);
  };

  /**
   * Starts recording. Only call this after onboarding, so secrets are never
   * captured. Throws only when the output directory cannot be created.
   */
  async start(): Promise<void> {
    if (this.started) {
      return;
    }
    this.started = true;

    await fs.mkdir(path.join(this.options.dir, 'frames'), { recursive: true });
    await this.closeCompletionTabs();
    await this.logEvent('start', {
      intervalMs: INTERVAL_MS,
      quality: QUALITY,
      pages: this.options.context.pages().map((page) => page.url()),
    });

    this.options.context.on('page', this.onPage);
    await Promise.all(
      this.options.context.pages().map((page) => this.attach(page)),
    );
    if (!this.stopped) {
      this.timer = setInterval(() => {
        this.captureAll().catch(() => undefined);
      }, INTERVAL_MS);
    }
  }

  /** Stops the timer, waits for in-flight captures and writes, then logs `stop`. */
  async stop(): Promise<void> {
    if (!this.started || this.stopped) {
      return;
    }
    this.stopped = true;
    this.options.context.off('page', this.onPage);
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
    for (const entry of this.entries.values()) {
      entry.page.off('close', entry.onClose);
    }

    // Detach before flushing: a detached session rejects a hung
    // `Page.captureScreenshot` immediately instead of waiting for the
    // per-capture timeout. Bound both detach and flush together so a wedged
    // CDP session cannot hang `stop()`.
    const stopTimeoutMs =
      this.options.stopFlushTimeoutMs ?? STOP_FLUSH_TIMEOUT_MS;
    await settleWithin(
      (async () => {
        await Promise.all(
          [...this.entries.values()].map((entry) =>
            entry.session.detach().catch(() => undefined),
          ),
        );
        await this.flush();
      })(),
      stopTimeoutMs,
    );
    for (const timer of this.captureTimers) {
      clearTimeout(timer);
    }
    this.captureTimers.clear();
    this.entries.clear();
    await this.logEvent('stop');
  }

  /**
   * Runs `fn` while no new screencast captures start and in-flight captures
   * settle (bounded). Wrap explicit Playwright screenshots with this: both
   * take CDP screenshots, and `fullPage` screenshots resize the shared view.
   *
   * @param fn - Work to run while recording is paused.
   * @returns Whatever `fn` resolves to.
   */
  async withPaused<TResult>(fn: () => Promise<TResult>): Promise<TResult> {
    this.pauseDepth += 1;
    try {
      await settleWithin(this.flush(), PAUSE_SETTLE_TIMEOUT_MS);
      return await fn();
    } finally {
      this.pauseDepth -= 1;
    }
  }

  /** Closes the leftover onboarding-completion tab, which animates forever. */
  private async closeCompletionTabs(): Promise<void> {
    for (const page of this.options.context.pages()) {
      const url = page.url();
      if (
        page === this.options.extensionPage ||
        page.isClosed() ||
        !url.startsWith('chrome-extension://') ||
        !isOnboardingUrl(url)
      ) {
        continue;
      }
      await page
        .close()
        .catch((error) =>
          this.logError(
            `Failed to close onboarding tab: ${errorMessage(error)}`,
          ),
        );
    }
  }

  private async attach(page: Page): Promise<void> {
    if (
      this.stopped ||
      this.entries.has(page) ||
      this.attaching.has(page) ||
      page.isClosed()
    ) {
      return;
    }
    this.attaching.add(page);
    const index = this.nextIndex;
    this.nextIndex += 1;
    let session: CDPSession | undefined;
    try {
      session = await this.options.context.newCDPSession(page);
      if (this.stopped) {
        await session.detach().catch(() => undefined);
        return;
      }
      const entry: PageEntry = {
        page,
        index,
        session,
        lastTs: 0,
        capturing: false,
        failing: false,
        sensitive: false,
        closed: false,
        onClose: () => {
          entry.closed = true;
          if (!this.stopped) {
            this.entries.delete(page);
            this.logEvent('page-close', { page: index });
          }
        },
      };
      this.entries.set(page, entry);
      page.on('close', entry.onClose);
      this.logEvent('page-attach', { page: index, url: page.url() });
    } catch (error) {
      if (session) {
        this.entries.delete(page);
        await session.detach().catch(() => undefined);
      }
      await this.logError(errorMessage(error), index);
    } finally {
      this.attaching.delete(page);
    }
  }

  private async captureAll(): Promise<void> {
    if (this.stopped || this.pauseDepth > 0) {
      return;
    }
    const captures: Promise<void>[] = [];
    for (const entry of this.entries.values()) {
      if (!entry.closed && !entry.capturing) {
        const capture = this.capture(entry);
        this.track(capture);
        captures.push(capture);
      }
    }
    await Promise.all(captures);
  }

  /**
   * Captures the current viewport. Never passes `clip`: Chromium resizes the
   * shared `RenderWidgetHostView` for a clip, which races Playwright's own
   * screenshotter and clobbers its `Emulation.setDeviceMetricsOverride`.
   */
  private async captureScreenshot(entry: PageEntry): Promise<{ data: string }> {
    const timeoutMs = this.options.captureTimeoutMs ?? CAPTURE_TIMEOUT_MS;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        if (timer !== undefined) {
          this.captureTimers.delete(timer);
        }
        reject(new CaptureTimeoutError(timeoutMs));
      }, timeoutMs);
      unrefTimer(timer);
      this.captureTimers.add(timer);
    });
    try {
      return await Promise.race([
        entry.session.send('Page.captureScreenshot', { ...CAPTURE }),
        timeout,
      ]);
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer);
        this.captureTimers.delete(timer);
      }
    }
  }

  private async capture(entry: PageEntry): Promise<void> {
    entry.capturing = true;
    try {
      if (await this.skipSensitive(entry)) {
        return;
      }
      const viewport = entry.page.viewportSize() ?? { width: 0, height: 0 };
      const { data } = await this.captureScreenshot(entry);
      entry.failing = false;
      // The page may have navigated to a sensitive screen during the capture.
      if (await this.skipSensitive(entry)) {
        return;
      }
      // Read the URL before writing: the page can navigate while the write is
      // pending, and the frame must describe the screen that was captured.
      const url = entry.page.isClosed() ? null : entry.page.url();
      const buffer = Buffer.from(data, 'base64');
      if (entry.lastBuffer?.equals(buffer)) {
        return;
      }
      entry.lastBuffer = buffer;

      // Response time, closest to what is on screen. Monotonic for unique names.
      const ts = Math.max(Date.now(), entry.lastTs + 1);
      entry.lastTs = ts;
      const file = `frames/${entry.index}-${ts}.jpg`;

      try {
        await fs.writeFile(path.join(this.options.dir, file), buffer);
        await fs.appendFile(
          path.join(this.options.dir, 'frames.jsonl'),
          `${JSON.stringify({
            page: entry.index,
            url,
            ts,
            deviceWidth: viewport.width,
            deviceHeight: viewport.height,
            file,
            bytes: buffer.length,
          })}\n`,
        );
      } catch (error) {
        await this.logError(
          `Failed to write frame ${file}: ${errorMessage(error)}`,
          entry.index,
        );
      }
    } catch (error) {
      if (error instanceof CaptureTimeoutError) {
        await this.recoverFromCaptureTimeout(entry, error);
        return;
      }
      // `stop()` detaches sessions, so an in-flight capture rejects. That is
      // expected during cleanup and is not an error.
      if (!this.stopped && !entry.failing) {
        entry.failing = true;
        await this.logError(
          `Failed to capture frame: ${errorMessage(error)}`,
          entry.index,
        );
      }
    } finally {
      entry.capturing = false;
    }
  }

  /**
   * A stalled capture leaves its CDP session wedged. Drop it and attach a new
   * one, so recording recovers after a mid-navigation stall.
   *
   * @param entry - Recorded page whose capture timed out.
   * @param error - The timeout error.
   */
  private async recoverFromCaptureTimeout(
    entry: PageEntry,
    error: CaptureTimeoutError,
  ): Promise<void> {
    if (this.stopped) {
      return;
    }
    const canReattach = !entry.closed && !entry.page.isClosed();
    if (!entry.failing) {
      entry.failing = true;
      const suffix = canReattach ? '; re-attaching page' : '';
      await this.logError(
        `Failed to capture frame: ${errorMessage(error)}${suffix}`,
        entry.index,
      );
    }
    if (this.stopped) {
      return;
    }
    entry.page.off('close', entry.onClose);
    this.entries.delete(entry.page);
    await entry.session.detach().catch(() => undefined);
    if (!this.stopped && !entry.closed && !entry.page.isClosed()) {
      await this.attach(entry.page);
    }
  }

  /**
   * Reports whether the page is on a sensitive route, and logs a
   * `skip-sensitive` event when it enters one.
   *
   * @param entry - Recorded page.
   * @returns True when this capture must be skipped.
   */
  private async skipSensitive(entry: PageEntry): Promise<boolean> {
    const url = entry.page.isClosed() ? '' : entry.page.url();
    const sensitive = isSensitiveUrl(url);
    if (sensitive && !entry.sensitive) {
      await this.logEvent('skip-sensitive', { page: entry.index });
    }
    entry.sensitive = sensitive;
    return sensitive;
  }

  /** Appends one `events.jsonl` line. Never rejects. */
  private logEvent(
    type: ScreencastEventType,
    extra: Record<string, unknown> = {},
  ): Promise<void> {
    const write = fs
      .appendFile(
        path.join(this.options.dir, 'events.jsonl'),
        `${JSON.stringify({ type, ts: Date.now(), ...extra })}\n`,
      )
      .catch(() => undefined);
    this.track(write);
    return write;
  }

  private logError(message: string, page?: number): Promise<void> {
    return this.logEvent('error', {
      ...(page === undefined ? {} : { page }),
      message,
    });
  }

  /** Tracks a write so `stop()` can flush it. */
  private track(promise: Promise<void>): void {
    const tracked = promise.catch(() => undefined);
    this.pending.add(tracked);
    tracked.then(() => this.pending.delete(tracked));
  }

  private async flush(): Promise<void> {
    while (this.pending.size > 0) {
      await Promise.all([...this.pending]);
    }
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function unrefTimer(timer: unknown): void {
  if (
    typeof timer === 'object' &&
    timer !== null &&
    'unref' in timer &&
    typeof timer.unref === 'function'
  ) {
    timer.unref();
  }
}

/**
 * Waits for `promise` to settle, but not longer than `timeoutMs`. Used so a
 * hung CDP capture or recorder stop cannot block cleanup or a screenshot.
 *
 * @param promise - Promise to wait for.
 * @param timeoutMs - Maximum time to wait.
 */
export async function settleWithin(
  promise: Promise<unknown>,
  timeoutMs: number,
): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, timeoutMs);
    unrefTimer(timer);
  });
  try {
    await Promise.race([promise.catch(() => undefined), timeout]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}
