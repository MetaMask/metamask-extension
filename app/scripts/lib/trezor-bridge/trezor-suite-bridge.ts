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
import { withTrezorDeviceTimeout } from './with-trezor-device-timeout';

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
   * @param method - The Trezor Connect method to call.
   * @param params - The parameters of the method.
   * @returns The Trezor Connect response. Must resolve (not reject) with
   * `{ success: false, error }` when the request fails.
   */
  protected abstract callSuite(
    method: TrezorSuiteMethod,
    params?: object,
  ): Promise<unknown>;

  /**
   * Forward a request to Trezor Suite, rejecting if it does not settle within
   * `TREZOR_DEVICE_OPERATION_TIMEOUT_MS`.
   *
   * @param method - The Trezor Connect method to call.
   * @param params - The parameters of the method.
   * @returns The Trezor Connect response.
   */
  #call<PayloadType>(
    method: TrezorSuiteMethod,
    params?: object,
  ): TrezorResponse<PayloadType> {
    return withTrezorDeviceTimeout(
      this.callSuite(method, params),
    ) as TrezorResponse<PayloadType>;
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
