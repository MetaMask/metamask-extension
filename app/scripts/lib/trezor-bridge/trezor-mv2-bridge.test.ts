// The `exports` map of these packages only resolves paths with an extension.
// eslint-disable-next-line import-x/extensions
import { VERSION } from '@trezor/connect-common/lib/data/version.js';
import {
  TREZOR_DESKTOP_CONNECTION_MISSING_CODE,
  TREZOR_DEVICE_OPERATION_TIMEOUT_MS,
} from '../../../../shared/constants/hardware-wallets';
import { TrezorMv2Bridge } from './trezor-mv2-bridge';

const mockSuiteDesktop = {
  init: jest.fn(),
  dispose: jest.fn(),
  call: jest.fn(),
};

jest.mock('@trezor/connect-web/lib/impl/core-in-suite-desktop.js', () => ({
  CoreInSuiteDesktop: class {
    init = (...args: unknown[]) => mockSuiteDesktop.init(...args);

    dispose = (...args: unknown[]) => mockSuiteDesktop.dispose(...args);

    call = (...args: unknown[]) => mockSuiteDesktop.call(...args);
  },
}));

const MANIFEST = {
  appName: 'MetaMask',
  email: 'support@metamask.io',
  appUrl: 'https://metamask.io',
};

const DESKTOP_MISSING_RESPONSE = {
  success: false,
  error: {
    message: 'websocket_timeout',
    code: TREZOR_DESKTOP_CONNECTION_MISSING_CODE,
  },
};

describe('TrezorMv2Bridge', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  describe('init', () => {
    it('connects to Trezor Suite Desktop with the manifest and Connect version', async () => {
      const bridge = new TrezorMv2Bridge();

      await bridge.init({ manifest: MANIFEST });

      expect(mockSuiteDesktop.init).toHaveBeenCalledWith({
        manifest: MANIFEST,
        version: VERSION,
      });
    });

    it('connects only once', async () => {
      const bridge = new TrezorMv2Bridge();

      await bridge.init({ manifest: MANIFEST });
      await bridge.init({ manifest: MANIFEST });

      expect(mockSuiteDesktop.init).toHaveBeenCalledTimes(1);
    });

    it('throws an error tagged with the Trezor code when Trezor Suite Desktop is unreachable', async () => {
      mockSuiteDesktop.init.mockRejectedValue({
        code: TREZOR_DESKTOP_CONNECTION_MISSING_CODE,
        message: 'websocket_timeout',
      });
      const bridge = new TrezorMv2Bridge();

      await expect(bridge.init({ manifest: MANIFEST })).rejects.toMatchObject({
        message: TREZOR_DESKTOP_CONNECTION_MISSING_CODE,
        code: TREZOR_DESKTOP_CONNECTION_MISSING_CODE,
      });
    });

    it('retries the connection after a failed attempt', async () => {
      mockSuiteDesktop.init.mockRejectedValueOnce({
        code: TREZOR_DESKTOP_CONNECTION_MISSING_CODE,
      });
      const bridge = new TrezorMv2Bridge();

      await expect(bridge.init({ manifest: MANIFEST })).rejects.toThrow(
        TREZOR_DESKTOP_CONNECTION_MISSING_CODE,
      );
      await bridge.init({ manifest: MANIFEST });

      expect(mockSuiteDesktop.init).toHaveBeenCalledTimes(2);
    });

    it('rethrows other errors', async () => {
      const error = new Error('Manifest is missing');
      mockSuiteDesktop.init.mockRejectedValue(error);
      const bridge = new TrezorMv2Bridge();

      await expect(bridge.init({ manifest: MANIFEST })).rejects.toBe(error);
    });

    it('wraps non-error rejections in an error', async () => {
      mockSuiteDesktop.init.mockRejectedValue('failed');
      const bridge = new TrezorMv2Bridge();

      await expect(bridge.init({ manifest: MANIFEST })).rejects.toThrow(
        'failed',
      );
    });
  });

  describe('dispose', () => {
    it('closes the connection and allows a new one to be opened', async () => {
      const bridge = new TrezorMv2Bridge();
      await bridge.init({ manifest: MANIFEST });

      await bridge.dispose();
      await bridge.init({ manifest: MANIFEST });

      expect(mockSuiteDesktop.dispose).toHaveBeenCalledTimes(1);
      expect(mockSuiteDesktop.init).toHaveBeenCalledTimes(2);
    });
  });

  describe('ethereumGetPublicKey', () => {
    it('calls the Trezor Suite Desktop method and returns its response', async () => {
      const response = {
        success: true,
        payload: { publicKey: '0xpublicKey', chainCode: '0xchainCode' },
      };
      mockSuiteDesktop.call.mockResolvedValue(response);
      const bridge = new TrezorMv2Bridge();

      const result = await bridge.ethereumGetPublicKey({
        path: `m/44'/60'/0'/0`,
      });

      expect(mockSuiteDesktop.call).toHaveBeenCalledWith({
        method: 'ethereumGetPublicKey',
        path: `m/44'/60'/0'/0`,
      });
      expect(result).toStrictEqual(response);
    });

    it('uses the Trezor code as the error message when Trezor Suite Desktop is unreachable', async () => {
      mockSuiteDesktop.call.mockResolvedValue(DESKTOP_MISSING_RESPONSE);
      const bridge = new TrezorMv2Bridge();

      const result = await bridge.ethereumGetPublicKey({
        path: `m/44'/60'/0'/0`,
      });

      expect(result).toStrictEqual({
        success: false,
        error: {
          message: TREZOR_DESKTOP_CONNECTION_MISSING_CODE,
          code: TREZOR_DESKTOP_CONNECTION_MISSING_CODE,
        },
      });
    });

    it('rejects when Trezor Suite Desktop does not respond in time', async () => {
      jest.useFakeTimers();
      mockSuiteDesktop.call.mockReturnValue(new Promise(() => undefined));
      const bridge = new TrezorMv2Bridge();

      const promise = bridge.ethereumGetPublicKey({ path: `m/44'/60'/0'/0` });
      const result = expect(promise).rejects.toThrow(
        `Operation cancelled by timeout after ${TREZOR_DEVICE_OPERATION_TIMEOUT_MS} ms`,
      );
      await jest.advanceTimersByTimeAsync(TREZOR_DEVICE_OPERATION_TIMEOUT_MS);

      await result;
      jest.useRealTimers();
    });

    it('returns other unsuccessful responses unchanged', async () => {
      const response = {
        success: false,
        error: { message: 'Canceled', code: 'Method_Cancel' },
      };
      mockSuiteDesktop.call.mockResolvedValue(response);
      const bridge = new TrezorMv2Bridge();

      expect(
        await bridge.ethereumGetPublicKey({ path: `m/44'/60'/0'/0` }),
      ).toStrictEqual(response);
    });
  });

  describe('ethereumSignTransaction', () => {
    it('calls the Trezor Suite Desktop method', async () => {
      const params = { path: `m/44'/60'/0'/0/0`, transaction: {} };
      mockSuiteDesktop.call.mockResolvedValue({ success: true, payload: {} });
      const bridge = new TrezorMv2Bridge();

      await bridge.ethereumSignTransaction(params as never);

      expect(mockSuiteDesktop.call).toHaveBeenCalledWith({
        ...params,
        method: 'ethereumSignTransaction',
      });
    });
  });

  describe('ethereumSignMessage', () => {
    it('calls the Trezor Suite Desktop method', async () => {
      const params = { path: `m/44'/60'/0'/0/0`, message: '0x1234', hex: true };
      mockSuiteDesktop.call.mockResolvedValue({ success: true, payload: {} });
      const bridge = new TrezorMv2Bridge();

      await bridge.ethereumSignMessage(params);

      expect(mockSuiteDesktop.call).toHaveBeenCalledWith({
        ...params,
        method: 'ethereumSignMessage',
      });
    });
  });

  describe('ethereumSignTypedData', () => {
    it('calls the Trezor Suite Desktop method', async () => {
      const params = {
        path: `m/44'/60'/0'/0/0`,
        data: { types: {}, primaryType: 'EIP712Domain', domain: {} },
        // eslint-disable-next-line @typescript-eslint/naming-convention
        metamask_v4_compat: true,
      };
      mockSuiteDesktop.call.mockResolvedValue({ success: true, payload: {} });
      const bridge = new TrezorMv2Bridge();

      await bridge.ethereumSignTypedData(params as never);

      expect(mockSuiteDesktop.call).toHaveBeenCalledWith({
        ...params,
        method: 'ethereumSignTypedData',
      });
    });
  });

  describe('getFeatures', () => {
    it('calls the Trezor Suite Desktop method and records the device model', async () => {
      mockSuiteDesktop.call.mockResolvedValue({
        success: true,
        // eslint-disable-next-line @typescript-eslint/naming-convention
        payload: { model: '1', minor_version: 12 },
      });
      const bridge = new TrezorMv2Bridge();

      await bridge.getFeatures();

      expect(mockSuiteDesktop.call).toHaveBeenCalledWith({
        method: 'getFeatures',
      });
      expect(bridge.model).toBe('1');
      expect(bridge.minorVersion).toBe(12);
    });
  });
});
