import TrezorConnect from '@trezor/connect-web';
import { TREZOR_DEVICE_OPERATION_TIMEOUT_MS } from '../../../../shared/constants/hardware-wallets';
import { TrezorMv3Bridge } from './trezor-mv3-bridge';

jest.mock('@trezor/connect-web', () => ({
  // eslint-disable-next-line @typescript-eslint/naming-convention
  __esModule: true,
  default: {
    init: jest.fn(),
    dispose: jest.fn(),
    ethereumGetPublicKey: jest.fn(),
    ethereumSignTransaction: jest.fn(),
    ethereumSignMessage: jest.fn(),
    ethereumSignTypedData: jest.fn(),
    getFeatures: jest.fn(),
  },
}));

const mockTrezorConnect = jest.mocked(TrezorConnect);

const MANIFEST = {
  appName: 'MetaMask',
  email: 'support@metamask.io',
  appUrl: 'https://metamask.io',
};

describe('TrezorMv3Bridge', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  describe('init', () => {
    it('initializes Trezor Connect for the webextension environment', async () => {
      const bridge = new TrezorMv3Bridge();

      await bridge.init({ manifest: MANIFEST });

      expect(mockTrezorConnect.init).toHaveBeenCalledWith({
        manifest: MANIFEST,
        env: 'webextension',
      });
    });

    it('disposes any previous connection before initializing', async () => {
      const bridge = new TrezorMv3Bridge();

      await bridge.init({ manifest: MANIFEST });

      expect(
        mockTrezorConnect.dispose.mock.invocationCallOrder[0],
      ).toBeLessThan(mockTrezorConnect.init.mock.invocationCallOrder[0]);
    });

    it('initializes when there is no previous connection to dispose', async () => {
      mockTrezorConnect.dispose.mockImplementation(() => {
        throw new Error('not initialized');
      });
      const bridge = new TrezorMv3Bridge();

      await bridge.init({ manifest: MANIFEST });

      expect(mockTrezorConnect.init).toHaveBeenCalledTimes(1);
    });

    it('resolves when Trezor Connect fails to initialize', async () => {
      mockTrezorConnect.init.mockRejectedValue(new Error('init failed'));
      const bridge = new TrezorMv3Bridge();

      expect(await bridge.init({ manifest: MANIFEST })).toBeUndefined();
    });
  });

  describe('dispose', () => {
    it('disposes Trezor Connect', async () => {
      const bridge = new TrezorMv3Bridge();

      await bridge.dispose();

      expect(mockTrezorConnect.dispose).toHaveBeenCalledTimes(1);
    });
  });

  describe('ethereumGetPublicKey', () => {
    it('forwards the request to Trezor Connect and returns its response', async () => {
      const response = {
        success: true,
        payload: { publicKey: '0xpublicKey', chainCode: '0xchainCode' },
      };
      mockTrezorConnect.ethereumGetPublicKey.mockResolvedValue(
        response as never,
      );
      const bridge = new TrezorMv3Bridge();

      const result = await bridge.ethereumGetPublicKey({
        path: `m/44'/60'/0'/0`,
      });

      expect(mockTrezorConnect.ethereumGetPublicKey).toHaveBeenCalledWith({
        path: `m/44'/60'/0'/0`,
      });
      expect(result).toStrictEqual(response);
    });

    it('returns unsuccessful responses without throwing', async () => {
      const response = {
        success: false,
        error: { message: 'Popup closed', code: 'Method_Interrupted' },
      };
      mockTrezorConnect.ethereumGetPublicKey.mockResolvedValue(
        response as never,
      );
      const bridge = new TrezorMv3Bridge();

      expect(
        await bridge.ethereumGetPublicKey({ path: `m/44'/60'/0'/0` }),
      ).toStrictEqual(response);
    });

    it('rejects when Trezor Suite does not respond in time', async () => {
      jest.useFakeTimers();
      mockTrezorConnect.ethereumGetPublicKey.mockReturnValue(
        new Promise(() => undefined) as never,
      );
      const bridge = new TrezorMv3Bridge();

      const promise = bridge.ethereumGetPublicKey({ path: `m/44'/60'/0'/0` });
      jest.advanceTimersByTime(TREZOR_DEVICE_OPERATION_TIMEOUT_MS);

      await expect(promise).rejects.toThrow(
        `Operation cancelled by timeout after ${TREZOR_DEVICE_OPERATION_TIMEOUT_MS} ms`,
      );
      jest.useRealTimers();
    });
  });

  describe('ethereumSignTransaction', () => {
    it('forwards the request to Trezor Connect', async () => {
      const params = { path: `m/44'/60'/0'/0/0`, transaction: {} };
      const response = { success: true, payload: { v: '0x1' } };
      mockTrezorConnect.ethereumSignTransaction.mockResolvedValue(
        response as never,
      );
      const bridge = new TrezorMv3Bridge();

      const result = await bridge.ethereumSignTransaction(params as never);

      expect(mockTrezorConnect.ethereumSignTransaction).toHaveBeenCalledWith(
        params,
      );
      expect(result).toStrictEqual(response);
    });
  });

  describe('ethereumSignMessage', () => {
    it('forwards the request to Trezor Connect', async () => {
      const params = { path: `m/44'/60'/0'/0/0`, message: '0x1234', hex: true };
      const response = { success: true, payload: { signature: 'signature' } };
      mockTrezorConnect.ethereumSignMessage.mockResolvedValue(
        response as never,
      );
      const bridge = new TrezorMv3Bridge();

      const result = await bridge.ethereumSignMessage(params);

      expect(mockTrezorConnect.ethereumSignMessage).toHaveBeenCalledWith(
        params,
      );
      expect(result).toStrictEqual(response);
    });
  });

  describe('ethereumSignTypedData', () => {
    it('forwards the request to Trezor Connect', async () => {
      const params = {
        path: `m/44'/60'/0'/0/0`,
        data: { types: {}, primaryType: 'EIP712Domain', domain: {} },
        // eslint-disable-next-line @typescript-eslint/naming-convention
        metamask_v4_compat: true,
      };
      const response = { success: true, payload: { signature: 'signature' } };
      mockTrezorConnect.ethereumSignTypedData.mockResolvedValue(
        response as never,
      );
      const bridge = new TrezorMv3Bridge();

      const result = await bridge.ethereumSignTypedData(params as never);

      expect(mockTrezorConnect.ethereumSignTypedData).toHaveBeenCalledWith(
        params,
      );
      expect(result).toStrictEqual(response);
    });
  });

  describe('getFeatures', () => {
    it('records the device model and minor version', async () => {
      mockTrezorConnect.getFeatures.mockResolvedValue({
        success: true,
        // eslint-disable-next-line @typescript-eslint/naming-convention
        payload: { model: 'T', minor_version: 8 },
      } as never);
      const bridge = new TrezorMv3Bridge();

      await bridge.getFeatures();

      expect(bridge.model).toBe('T');
      expect(bridge.minorVersion).toBe(8);
    });

    it('leaves the device model unset when the request fails', async () => {
      mockTrezorConnect.getFeatures.mockResolvedValue({
        success: false,
        error: {
          message: 'Permissions not granted',
          code: 'Method_PermissionsNotGranted',
        },
      } as never);
      const bridge = new TrezorMv3Bridge();

      await bridge.getFeatures();

      expect(bridge.model).toBeUndefined();
      expect(bridge.minorVersion).toBeUndefined();
    });
  });
});
