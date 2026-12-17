// The `exports` map of these packages only resolves paths with an extension.
// eslint-disable-next-line import-x/extensions
import { VERSION } from '@trezor/connect-common/lib/data/version.js';
// eslint-disable-next-line import-x/extensions
import { CoreInSuiteDesktop } from '@trezor/connect-web/lib/impl/core-in-suite-desktop.js';
import { TREZOR_DESKTOP_CONNECTION_MISSING_CODE } from '../../../../shared/constants/hardware-wallets';
import {
  TrezorSuiteBridge,
  type TrezorInitSettings,
  type TrezorSuiteMethod,
} from './trezor-suite-bridge';
import { withTrezorDeviceTimeout } from './with-trezor-device-timeout';

type SuiteDesktopCallPayload = Parameters<CoreInSuiteDesktop['call']>[0];

/**
 * Re-map `Desktop_ConnectionMissing` so that the code is also the message.
 *
 * The keyring converts unsuccessful responses into hardware wallet errors and
 * only keeps the response message as context, which is what the UI inspects to
 * show the "open Trezor Suite" copy.
 *
 * @param response - The response from Trezor Suite Desktop.
 * @returns The original response, or a normalized error when Trezor Suite
 * Desktop is unreachable.
 */
function mapSuiteDesktopMissing(response: unknown): unknown {
  const { success, error } = response as {
    success?: boolean;
    error?: { code?: string };
  };

  if (
    success === false &&
    error?.code === TREZOR_DESKTOP_CONNECTION_MISSING_CODE
  ) {
    return {
      success: false,
      error: {
        message: TREZOR_DESKTOP_CONNECTION_MISSING_CODE,
        code: TREZOR_DESKTOP_CONNECTION_MISSING_CODE,
      },
    };
  }

  return response;
}

/**
 * Trezor bridge for MV2 (Firefox) builds.
 *
 * Firefox only supports Trezor Suite Desktop. Trezor Suite Web replies to an
 * extension through `externally_connectable`, which Firefox does not support
 * for web pages, so the default Trezor Connect export cannot be used: it falls
 * back to Trezor Suite Web whenever Trezor Suite Desktop is unreachable, even
 * with `coreMode: 'suite-desktop'`, and that request would never settle.
 *
 * This bridge talks to the Trezor Suite Desktop implementation directly. When
 * Trezor Suite Desktop is not running, requests resolve with a
 * `Desktop_ConnectionMissing` error.
 */
export class TrezorMv2Bridge extends TrezorSuiteBridge {
  readonly #suiteDesktop = new CoreInSuiteDesktop();

  #initiated = false;

  async init(settings: TrezorInitSettings): Promise<void> {
    if (this.#initiated) {
      return;
    }

    try {
      // Opens a WebSocket to Trezor Suite Desktop, and throws
      // `Desktop_ConnectionMissing` if the connection cannot be made.
      await this.#suiteDesktop.init({
        manifest: settings.manifest,
        version: VERSION,
      });
      this.#initiated = true;
    } catch (error: unknown) {
      // `#initiated` stays false so that a retry after the user opens Trezor
      // Suite Desktop attempts the connection again.
      if (
        typeof error === 'object' &&
        error !== null &&
        (error as { code?: unknown }).code ===
          TREZOR_DESKTOP_CONNECTION_MISSING_CODE
      ) {
        throw Object.assign(new Error(TREZOR_DESKTOP_CONNECTION_MISSING_CODE), {
          code: TREZOR_DESKTOP_CONNECTION_MISSING_CODE,
        });
      }
      if (error instanceof Error) {
        throw error;
      }
      throw new Error(String(error));
    }
  }

  async dispose(): Promise<void> {
    this.#initiated = false;
    await this.#suiteDesktop.dispose();
  }

  protected async callSuite(
    method: TrezorSuiteMethod,
    params?: object,
  ): Promise<unknown> {
    const response = await withTrezorDeviceTimeout(
      this.#suiteDesktop.call({
        ...params,
        method,
      } as SuiteDesktopCallPayload),
    );

    return mapSuiteDesktopMissing(response);
  }
}
