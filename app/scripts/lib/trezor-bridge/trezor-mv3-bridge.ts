import {
  TrezorSuiteBridge,
  type TrezorInitSettings,
  type TrezorSuiteMethod,
} from './trezor-suite-bridge';
import { trezorConnectSession } from './trezor-connect-session';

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
 *
 * Trezor Connect is shared by every bridge, so this class only registers with
 * {@link trezorConnectSession}, which owns Connect's lifecycle and the request
 * queue. `init` and `dispose` are called by `KeyringController` while it holds
 * its lock, so neither touches Trezor Connect or waits on a request.
 */
export class TrezorMv3Bridge extends TrezorSuiteBridge {
  async init(settings: TrezorInitSettings): Promise<void> {
    trezorConnectSession.register(this, settings);
  }

  async dispose(): Promise<void> {
    trezorConnectSession.unregister(this);
  }

  protected callSuite(
    method: TrezorSuiteMethod,
    params?: object,
  ): Promise<unknown> {
    return trezorConnectSession.call(method, params);
  }
}
