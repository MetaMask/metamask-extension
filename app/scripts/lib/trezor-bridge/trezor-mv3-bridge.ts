import TrezorConnect from '@trezor/connect-web';
import { TREZOR_SUITE_REQUEST_GAP_MS } from '../../../../shared/constants/hardware-wallets';
import {
  TrezorSuiteBridge,
  type TrezorInitSettings,
  type TrezorSuiteMethod,
} from './trezor-suite-bridge';
import { withTrezorDeviceTimeout } from './with-trezor-device-timeout';

/**
 * Trezor bridge for MV3 (Chromium) builds.
 *
 * Trezor Connect runs directly in the service worker, as Trezor recommends for
 * browser extensions. It reaches Trezor Suite Desktop over a local WebSocket
 * when it is running, and otherwise opens Trezor Suite Web in a tab. The Suite
 * Web flow needs `chrome.tabs`, `chrome.windows` and
 * `chrome.runtime.onMessageExternal` (with `https://suite.trezor.io/*` covered
 * by `externally_connectable` and `host_permissions` in the manifest), none of
 * which are available in the offscreen document.
 */
export class TrezorMv3Bridge extends TrezorSuiteBridge {
  async init(settings: TrezorInitSettings): Promise<void> {
    // Trezor Connect is a singleton that outlives the keyring it serves. When
    // the keyring is recreated `init` runs again, so any previous connection
    // is torn down first.
    try {
      await TrezorConnect.dispose();
    } catch {
      // Nothing to tear down.
    }

    try {
      await TrezorConnect.init({ ...settings, env: 'webextension' });
    } catch {
      // The keyring is initialized while the wallet is being set up, so this
      // must not throw. The next request surfaces the real error to the UI.
    }
  }

  async dispose(): Promise<void> {
    await TrezorConnect.dispose();
  }

  // Why requests are queued and spaced out
  // --------------------------------------
  // Trezor Suite Web opens a new tab for every request and closes it once the
  // request is answered. Each tab sets up its own session with the device. If
  // a request is sent right after the previous one was answered, the new tab
  // starts while the device is still cleaning up the previous session, and
  // the device answers `Failure_ActionCancelled` without showing anything to
  // the user. It then rejects every request until it is reconnected.
  //
  // This breaks any flow that signs twice in a row, for example a send that
  // pays the network fee with a token (the transfer, then the fee payment).
  // Trezor Suite Desktop is not affected because it keeps one session open,
  // but Trezor Connect does not tell us which of the two handled a request,
  // so the gap applies to both.
  //
  // Trezor's view is that the cause is on their side (Suite Web session
  // handling, the firmware, or both) and is still being investigated. Until
  // it is fixed there, the workaround is:
  //
  // 1. Requests are sent one at a time, in the order they were made.
  // 2. A request is only sent once `TREZOR_SUITE_REQUEST_GAP_MS` has passed
  //    since the previous one settled. A request made after a longer pause
  //    is sent immediately.
  //
  // How the queue is kept accurate
  // ------------------------------
  // There is no list of requests to maintain. `#queue` is a promise that
  // settles when the most recent request has settled, and each new request
  // is chained onto it. A request therefore leaves the queue by settling,
  // which always happens:
  //
  // - Trezor Suite answers, successfully or with an error such as a lost
  //   connection or a rejection by the user (Connect resolves in both cases).
  // - The call throws.
  // - Trezor Suite never answers: `withTrezorDeviceTimeout` rejects after
  //   `TREZOR_DEVICE_OPERATION_TIMEOUT_MS`.
  //
  // The timeout starts when the request is sent, not when it is queued, so a
  // request waiting behind a slow one is never sent after its caller has
  // already been told it timed out.
  //
  // Cancelling from MetaMask (tried and removed)
  // -------------------------------------------
  // Pressing Cancel in MetaMask does not tell Trezor Suite or the device, the
  // same as on `main`: the request stays in the queue until the user rejects
  // it on the device, closes the Trezor Suite tab, or it times out. Forwarding
  // the cancel with `TrezorConnect.cancel()` was tried in QA and removed: the
  // next request was answered "Canceled" by itself, and in a later run the
  // cancel stopped working. The cause was not confirmed. Trezor Suite Web
  // answers a cancel and closes its tab without waiting for the device, which
  // may leave the device mid-cancel. Also note that a cancel must not go
  // through the keyring, which is locked by the signature being cancelled.
  //
  // Both fields are static because Trezor Connect is a single object shared
  // by every bridge instance, and a new bridge is created whenever a keyring
  // is (Trezor, OneKey, and again on each unlock).

  /**
   * Settles when the most recent request has settled.
   */
  static #queue: Promise<unknown> = Promise.resolve();

  /**
   * When the most recent request settled, as a `Date.now()` timestamp.
   */
  static #lastCallSettledAt = 0;

  /**
   * Forward a request to Trezor Connect, after the requests made before it
   * and no sooner than `TREZOR_SUITE_REQUEST_GAP_MS` after the previous one
   * settled. See the comment above for why.
   *
   * @param method - The Trezor Connect method to call.
   * @param params - The parameters of the method.
   * @returns The Trezor Connect response.
   */
  protected callSuite(
    method: TrezorSuiteMethod,
    params?: object,
  ): Promise<unknown> {
    const callMethod = TrezorConnect[method] as (
      methodParams?: object,
    ) => Promise<unknown>;

    const run = async () => {
      // Runs when the previous request has settled. Wait out what is left of
      // the gap, if anything.
      const wait =
        TrezorMv3Bridge.#lastCallSettledAt +
        TREZOR_SUITE_REQUEST_GAP_MS -
        Date.now();
      if (wait > 0) {
        await new Promise((resolve) => setTimeout(resolve, wait));
      }
      try {
        // The timeout guarantees this settles, which is what frees the queue
        // for the next request.
        return await withTrezorDeviceTimeout(callMethod(params));
      } finally {
        TrezorMv3Bridge.#lastCallSettledAt = Date.now();
      }
    };

    // `#queue` never rejects (see the `catch` below), so `run` always gets its
    // turn. The caller receives `result`, including any rejection.
    const result = TrezorMv3Bridge.#queue.then(run);
    TrezorMv3Bridge.#queue = result.catch(() => undefined);
    return result;
  }
}
