import TrezorConnect from '@trezor/connect-web';
import {
  TREZOR_CONNECT_INIT_TIMEOUT_MS,
  TREZOR_SUITE_REQUEST_GAP_MS,
} from '../../../../shared/constants/hardware-wallets';
import type {
  TrezorInitSettings,
  TrezorSuiteMethod,
} from './trezor-suite-bridge';

/**
 * The part of Trezor Connect the session uses.
 */
export type TrezorConnectClient = {
  init: (
    settings: TrezorInitSettings & { env: 'webextension' },
  ) => Promise<unknown>;
  dispose: () => unknown;
} & Record<TrezorSuiteMethod, (params?: object) => Promise<unknown>>;

/**
 * The single owner of Trezor Connect in MV3 builds.
 *
 * Why this exists
 * ---------------
 * Trezor Connect is one object for the whole service worker, but a new
 * `TrezorMv3Bridge` is created for every Trezor (and OneKey) keyring, and
 * again whenever the keyrings are rebuilt (unlock, failed transactions). When
 * each bridge drove Connect itself, three things went wrong:
 *
 * 1. Each new bridge's `init` ran `TrezorConnect.dispose()` then `init()`,
 * which cut off a request another bridge had in flight. Each bridge's
 * `dispose` shut Connect down for the others.
 * 2. That `init` runs inside `KeyringController` while it holds its lock
 * (`addNewKeyring` -> `keyring.init()` -> `bridge.init()`), with no time limit.
 * 3. Trezor Connect 10.0.1 can hang forever in `init()` after `dispose()`:
 * `WebsocketClient.dispose()` (`@trezor/websocket-client`) starts closing the
 * open Trezor Suite Desktop WebSocket and removes the listener that reports
 * the close, so the next `connect()` waits for a `disconnected` event that
 * never fires.
 *
 * Together, connecting a Trezor while another Trezor keyring had a request
 * open (Suite Desktop connected) hung `init`, kept the `KeyringController`
 * lock forever and froze the wallet until the service worker restarted. The
 * extra keyring was created by a `hasKeyring` bug in
 * `LegacyBackgroundApiService#withKeyringForDevice`, fixed separately.
 *
 * How it works
 * ------------
 * - Bridges register and unregister. Neither does any Connect work, so a
 * keyring can be created or destroyed instantly, whatever Connect is doing.
 * - Connect is initialized lazily, by the first request that needs it, inside
 * the request queue, so never under the `KeyringController` lock and never
 * while another request is in flight. Initializing has a time limit
 * (`TREZOR_CONNECT_INIT_TIMEOUT_MS`); if it fails, that request fails and the
 * next one tries again.
 * - Connect is disposed only when the last bridge unregisters, and only once
 * the requests queued before that have settled.
 * - Every request goes through one queue (see "Request queue" below).
 *
 * Request queue
 * -------------
 * Requests are sent one at a time, in the order they were made, and a request
 * only leaves the queue when Trezor Connect settles it. There is deliberately
 * no timeout. Trezor Suite owns the request: it shows it in its tab (or in
 * Suite Desktop) and on the device until the user approves it, rejects it,
 * closes the Suite tab (Connect answers `Method_Interrupted`) or quits Suite
 * Desktop (Connect fails pending requests when the WebSocket closes).
 *
 * A timeout used to free the queue after 2 minutes (#44626). QA showed that
 * only MetaMask gave up: the Suite tab and the device kept the old request
 * open, and Connect sent the next request into that same busy tab, where Suite
 * dropped it. The next request then failed with `Method_Interrupted` once the
 * user dealt with the stale one, and a signature approved on the device went
 * to a request MetaMask had already abandoned. Waiting for Connect keeps
 * MetaMask and Suite in step: a new request waits until the user finishes or
 * closes the one Suite is showing.
 *
 * Known gap: if Trezor Suite Desktop never answers a request (for example,
 * #37557 reported it staying silent after its dialog was closed), the queue
 * waits until Suite Desktop is quit. This needs confirming in QA and, if it
 * happens, reporting to Trezor.
 *
 * Spacing between requests
 * ------------------------
 * A request is only sent once `TREZOR_SUITE_REQUEST_GAP_MS` has passed since
 * the previous one settled. Trezor Suite Web opens a tab per request; a
 * request sent while the device is still cleaning up the previous tab's
 * session is answered `Failure_ActionCancelled`, and the device then rejects
 * everything until it is reconnected. This breaks flows that sign twice in a
 * row, such as a send that pays the network fee with a token. Trezor Suite
 * Desktop is not affected, but Connect does not say which one handled a
 * request, so the gap applies to both. Trezor (SatoshiLabs) agreed the delay
 * is a reasonable workaround while they investigate.
 *
 * Cancelling from MetaMask (tried and removed)
 * --------------------------------------------
 * Pressing Cancel in MetaMask does not tell Trezor Suite. Forwarding it with
 * `TrezorConnect.cancel()` was tried in QA and removed: the next request was
 * answered "Canceled" by itself, and in a later run the cancel stopped
 * working. With the queue above, an abandoned request simply holds the queue
 * until the user finishes or closes it in Suite.
 *
 * SPLIT NOTE: this module, and `TrezorMv3Bridge` delegating to it, replaces
 * the per-bridge `init`/`dispose` and the static queue. Lifecycle (register,
 * lazy init, dispose on last unregister) belongs with the dependency upgrade
 * PR; the queue and gap with the "request queue" PR.
 */
export class TrezorConnectSession {
  readonly #connect: TrezorConnectClient;

  /**
   * The bridges currently using Trezor Connect.
   */
  readonly #holders = new Set<object>();

  /**
   * The settings to initialize Trezor Connect with, from the most recent
   * bridge to register.
   */
  #settings: TrezorInitSettings | undefined;

  #initialized = false;

  /**
   * Settles when the most recent queued task has settled. Never rejects.
   */
  #queue: Promise<unknown> = Promise.resolve();

  /**
   * When the most recent request settled, as a `Date.now()` timestamp.
   */
  #lastRequestSettledAt = 0;

  constructor(connect: TrezorConnectClient) {
    this.#connect = connect;
  }

  /**
   * Record that a bridge uses Trezor Connect. Does not touch Trezor Connect,
   * so it is safe to call while `KeyringController` holds its lock.
   *
   * @param holder - The bridge.
   * @param settings - The settings to initialize Trezor Connect with.
   */
  register(holder: object, settings: TrezorInitSettings): void {
    this.#holders.add(holder);
    this.#settings = settings;
  }

  /**
   * Record that a bridge no longer uses Trezor Connect. When it was the last
   * one, Trezor Connect is disposed once the requests queued before have
   * settled. Returns straight away: the caller (`KeyringController`, while
   * holding its lock) must not wait for a request the user may never finish.
   *
   * @param holder - The bridge.
   */
  unregister(holder: object): void {
    if (!this.#holders.delete(holder) || this.#holders.size > 0) {
      return;
    }

    this.#enqueue(async () => {
      // A bridge may have registered while this waited its turn.
      if (this.#holders.size > 0 || !this.#initialized) {
        return;
      }
      this.#initialized = false;
      try {
        await this.#connect.dispose();
      } catch {
        // Nothing left to tear down.
      }
    }).catch(() => undefined);
  }

  /**
   * Send a request to Trezor Connect, after the requests made before it and
   * no sooner than `TREZOR_SUITE_REQUEST_GAP_MS` after the previous one
   * settled. Initializes Trezor Connect first if needed.
   *
   * @param method - The Trezor Connect method to call.
   * @param params - The parameters of the method.
   * @returns The Trezor Connect response.
   */
  call(method: TrezorSuiteMethod, params?: object): Promise<unknown> {
    return this.#enqueue(async () => {
      const wait =
        this.#lastRequestSettledAt + TREZOR_SUITE_REQUEST_GAP_MS - Date.now();
      if (wait > 0) {
        await new Promise((resolve) => setTimeout(resolve, wait));
      }

      try {
        await this.#ensureInitialized();
        // No timeout: the queue waits for Trezor Connect (see above).
        return await this.#connect[method](params);
      } finally {
        this.#lastRequestSettledAt = Date.now();
      }
    });
  }

  /**
   * Initialize Trezor Connect unless it already is. Must run inside the
   * queue.
   */
  async #ensureInitialized(): Promise<void> {
    if (this.#initialized) {
      return;
    }

    if (!this.#settings) {
      throw new Error(
        'Trezor Connect cannot be initialized: no Trezor keyring is registered',
      );
    }

    const initialization = Promise.resolve(
      this.#connect.init({ ...this.#settings, env: 'webextension' }),
    );
    // If the time limit wins, a later rejection must not go unhandled.
    initialization.catch(() => undefined);

    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timeoutId = setTimeout(
        () =>
          reject(
            new Error(
              `Trezor Connect did not initialize within ${TREZOR_CONNECT_INIT_TIMEOUT_MS} ms`,
            ),
          ),
        TREZOR_CONNECT_INIT_TIMEOUT_MS,
      );
    });

    try {
      await Promise.race([initialization, timeout]);
      this.#initialized = true;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  /**
   * Run a task after every task queued before it has settled.
   *
   * @param task - The task to run.
   * @returns The task's result, including any rejection.
   */
  #enqueue<Result>(task: () => Promise<Result>): Promise<Result> {
    const result = this.#queue.then(task);
    this.#queue = result.catch(() => undefined);
    return result;
  }
}

/**
 * The session shared by every `TrezorMv3Bridge`.
 */
export const trezorConnectSession = new TrezorConnectSession(
  TrezorConnect as unknown as TrezorConnectClient,
);
