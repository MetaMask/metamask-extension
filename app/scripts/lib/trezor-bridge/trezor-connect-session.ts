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
 * Trezor Connect is one object for the whole service worker, but a
 * `TrezorMv3Bridge` is created for every Trezor (and OneKey) keyring, and
 * again whenever the keyrings are rebuilt. Bridges therefore only register and
 * unregister here, and this session decides when Connect is initialized and
 * disposed:
 *
 * - Registering and unregistering never touch Connect. Bridges do this from
 * `init` and `dispose`, which `KeyringController` calls while holding its
 * lock, so they must return immediately.
 * - Connect is initialized lazily by the first request, inside the request
 * queue, and bounded by `TREZOR_CONNECT_INIT_TIMEOUT_MS`. If it fails, that
 * request fails and the next one tries again. Restarting Connect while a
 * Trezor Suite Desktop WebSocket is open can leave `init()` pending forever
 * (Connect 10.0.1), so it is never restarted while in use.
 * - Connect is disposed once the last bridge unregisters, after the requests
 * queued before that have settled.
 *
 * Requests are sent one at a time, in order. A request leaves the queue only
 * when Trezor Connect settles it: the user approves or rejects it, closes the
 * Trezor Suite tab, or quits Trezor Suite Desktop. There is deliberately no
 * timeout. Trezor Suite keeps showing a request after MetaMask stops waiting
 * for it, and Connect would send the next request into that busy Suite tab,
 * where it is dropped.
 *
 * Each request also waits until `TREZOR_SUITE_REQUEST_GAP_MS` has passed since
 * the previous one settled (see that constant).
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
