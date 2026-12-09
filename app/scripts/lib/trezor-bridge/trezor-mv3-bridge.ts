import TrezorConnect from '@trezor/connect-web';
import {
  TrezorSuiteBridge,
  type TrezorInitSettings,
  type TrezorSuiteMethod,
} from './trezor-suite-bridge';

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

  protected callSuite(
    method: TrezorSuiteMethod,
    params?: object,
  ): Promise<unknown> {
    const callMethod = TrezorConnect[method] as (
      methodParams?: object,
    ) => Promise<unknown>;

    return callMethod(params);
  }
}
