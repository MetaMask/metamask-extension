import type { TrezorBridge } from '@metamask/eth-trezor-keyring';
import type {
  ConnectDynamicSettings,
  EthereumSignedTx,
  EthereumSignMessage,
  EthereumSignTransaction,
  EthereumSignTypedData,
  EthereumSignTypedDataTypes,
  Features,
  Manifest,
  Params,
  PROTO,
  Response as TrezorResponse,
} from '@trezor/connect-web';

export type TrezorInitSettings = {
  manifest: Manifest;
} & ConnectDynamicSettings;

/**
 * The Trezor Connect methods the extension uses.
 */
export type TrezorSuiteMethod =
  | 'ethereumGetPublicKey'
  | 'ethereumSignTransaction'
  | 'ethereumSignMessage'
  | 'ethereumSignTypedData'
  | 'getFeatures';

// NOTES FOR SPLITTING THIS PROOF-OF-CONCEPT BRANCH
// ------------------------------------------------
// The Trezor Connect 9 -> 10 work was developed on one branch and is meant to
// be split into smaller pull requests. The pieces, in dependency order:
//
// 0. `hasKeyring` fix in `LegacyBackgroundApiService#withKeyringForDevice`
//    (`app/scripts/services/legacy-background-api-service.ts` and its test).
//    Independent of Trezor Connect 10: it fixes a bug on `main` where every
//    hardware wallet connect attempt added another keyring. Land it first.
// 1. Dependency upgrade and bridges. `package.json`, LavaMoat policies, build
//    config, the removal of the offscreen Trezor handler, and this folder
//    (`trezor-suite-bridge.ts`, `trezor-mv2-bridge.ts`, `trezor-mv3-bridge.ts`,
//    `with-trezor-device-timeout.ts`), plus `wallet-init/keyrings.ts`.
//    Include the lifecycle half of `trezor-connect-session.ts` (register,
//    lazy initialization with `TREZOR_CONNECT_INIT_TIMEOUT_MS`, dispose on
//    the last unregister): without it, a new keyring's bridge restarts
//    Trezor Connect under the `KeyringController` lock and can freeze the
//    wallet. A plain one-request-at-a-time queue can come with it.
// 2. UI changes for "Trezor Suite owns the device". No WebUSB preflight or
//    device events for Trezor: `ui/contexts/hardware-wallets/*`
//    (`TrezorAdapter`, `useHardwareFooter`, `useHardwareWalletAutoConnect`,
//    `webConnectionUtils`), `select-hardware.tsx`, `bridge-cta-button.tsx`.
// 3. Request queue behaviour (workaround for back-to-back signatures failing
//    on Trezor Suite Web, and no MV3 timeout). In `trezor-connect-session.ts`:
//    the gap (`TREZOR_SUITE_REQUEST_GAP_MS`) and holding the queue until
//    Trezor Connect settles instead of timing out.
// 4. Dead-code cleanup, not started: WebUSB helpers no longer used for
//    Trezor, legacy Trezor assets and copy, OneKey-over-Trezor wiring.
//
// Piece 3 depends on 1 only.
//
// Follow-ups found in QA, not done on this branch:
// - Timeouts are reported as user cancellations: the MV2 timeout error reads
//   "Operation cancelled by timeout", and `@metamask/hw-wallet-sdk` treats
//   any message containing "cancelled" as `UserCancelled`. Reword it and use
//   `ErrorCode.ConnectionTimeout`.
// - `Method_Interrupted` ("Popup closed") shows "Connect your Trezor /
//   Reconnect and try again", which does not describe a closed Suite tab.
// - Report to Trezor: `WebsocketClient.dispose()` leaves Connect unable to
//   reconnect (see `trezor-connect-session.ts`), and Connect sends a request
//   into a Suite Web tab that is still busy, where Suite drops it.
//
// Forwarding MetaMask's Cancel to Trezor Suite was tried and removed, see the
// comment in `trezor-connect-session.ts`.

/**
 * Base class for the bridges handed to the Trezor (and OneKey) keyring.
 *
 * Since Trezor Connect 10 the extension no longer talks to the device. Every
 * request is forwarded to Trezor Suite, which owns the device transport and
 * renders the device selection, PIN, passphrase, permission and confirmation
 * UI. Subclasses only decide how Trezor Suite is reached.
 */
export abstract class TrezorSuiteBridge implements TrezorBridge {
  /**
   * The model of the device, as last reported by {@link getFeatures}.
   *
   * Connect 10 does not emit device events, so this stays `undefined` until
   * the device features have been read.
   */
  model: string | undefined;

  minorVersion: number | undefined;

  abstract init(settings: TrezorInitSettings): Promise<void>;

  abstract dispose(): Promise<void>;

  /**
   * Forward a request to Trezor Suite.
   *
   * The MV2 bridge bounds requests with `withTrezorDeviceTimeout`. The MV3
   * bridge does not: its requests settle when Trezor Suite settles them (see
   * `trezor-connect-session.ts`).
   *
   * @param method - The Trezor Connect method to call.
   * @param params - The parameters of the method.
   * @returns The Trezor Connect response. Must resolve (not reject) with
   * `{ success: false, error }` when Trezor Suite reports a failure.
   */
  protected abstract callSuite(
    method: TrezorSuiteMethod,
    params?: object,
  ): Promise<unknown>;

  #call<PayloadType>(
    method: TrezorSuiteMethod,
    params?: object,
  ): TrezorResponse<PayloadType> {
    return this.callSuite(method, params) as TrezorResponse<PayloadType>;
  }

  ethereumGetPublicKey(params: { path: string }) {
    return this.#call<{ publicKey: string; chainCode: string }>(
      'ethereumGetPublicKey',
      params,
    );
  }

  ethereumSignTransaction(params: Params<EthereumSignTransaction>) {
    return this.#call<EthereumSignedTx>('ethereumSignTransaction', params);
  }

  ethereumSignMessage(params: Params<EthereumSignMessage>) {
    return this.#call<PROTO.MessageSignature>('ethereumSignMessage', params);
  }

  ethereumSignTypedData<TypedDataTypes extends EthereumSignTypedDataTypes>(
    params: Params<EthereumSignTypedData<TypedDataTypes>>,
  ) {
    return this.#call<PROTO.EthereumTypedDataSignature>(
      'ethereumSignTypedData',
      params,
    );
  }

  async getFeatures(): TrezorResponse<Features> {
    const response = await this.#call<Features>('getFeatures');

    if (response.success) {
      this.model = response.payload.model;
      this.minorVersion = response.payload.minor_version;
    }

    return response;
  }
}
