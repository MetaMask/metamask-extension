import { trezorConnectSession } from './trezor-connect-session';
import { TrezorMv3Bridge } from './trezor-mv3-bridge';

jest.mock('./trezor-connect-session', () => ({
  trezorConnectSession: {
    register: jest.fn(),
    unregister: jest.fn(),
    call: jest.fn(),
  },
}));

const mockSession = jest.mocked(trezorConnectSession);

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
    it('registers with the Trezor Connect session', async () => {
      const bridge = new TrezorMv3Bridge();

      await bridge.init({ manifest: MANIFEST });

      expect(mockSession.register).toHaveBeenCalledWith(bridge, {
        manifest: MANIFEST,
      });
    });
  });

  describe('dispose', () => {
    it('unregisters from the Trezor Connect session', async () => {
      const bridge = new TrezorMv3Bridge();

      await bridge.dispose();

      expect(mockSession.unregister).toHaveBeenCalledWith(bridge);
    });
  });

  describe('ethereumGetPublicKey', () => {
    it('sends the request through the session and returns its response', async () => {
      const response = {
        success: true,
        payload: { publicKey: '0xpublicKey', chainCode: '0xchainCode' },
      };
      mockSession.call.mockResolvedValue(response);
      const bridge = new TrezorMv3Bridge();

      const result = await bridge.ethereumGetPublicKey({
        path: `m/44'/60'/0'/0`,
      });

      expect(mockSession.call).toHaveBeenCalledWith('ethereumGetPublicKey', {
        path: `m/44'/60'/0'/0`,
      });
      expect(result).toStrictEqual(response);
    });

    it('rejects when the session rejects', async () => {
      mockSession.call.mockRejectedValue(new Error('failed'));
      const bridge = new TrezorMv3Bridge();

      await expect(
        bridge.ethereumGetPublicKey({ path: `m/44'/60'/0'/0` }),
      ).rejects.toThrow('failed');
    });
  });

  describe('ethereumSignTransaction', () => {
    it('sends the request through the session', async () => {
      const params = { path: `m/44'/60'/0'/0/0`, transaction: {} };
      const response = { success: true, payload: { v: '0x1' } };
      mockSession.call.mockResolvedValue(response);
      const bridge = new TrezorMv3Bridge();

      const result = await bridge.ethereumSignTransaction(params as never);

      expect(mockSession.call).toHaveBeenCalledWith(
        'ethereumSignTransaction',
        params,
      );
      expect(result).toStrictEqual(response);
    });
  });

  describe('ethereumSignMessage', () => {
    it('sends the request through the session', async () => {
      const params = { path: `m/44'/60'/0'/0/0`, message: '0x1234', hex: true };
      const response = { success: true, payload: { signature: 'signature' } };
      mockSession.call.mockResolvedValue(response);
      const bridge = new TrezorMv3Bridge();

      const result = await bridge.ethereumSignMessage(params);

      expect(mockSession.call).toHaveBeenCalledWith(
        'ethereumSignMessage',
        params,
      );
      expect(result).toStrictEqual(response);
    });
  });

  describe('ethereumSignTypedData', () => {
    it('sends the request through the session', async () => {
      const params = {
        path: `m/44'/60'/0'/0/0`,
        data: { types: {}, primaryType: 'EIP712Domain', domain: {} },
        // eslint-disable-next-line @typescript-eslint/naming-convention
        metamask_v4_compat: true,
      };
      const response = { success: true, payload: { signature: 'signature' } };
      mockSession.call.mockResolvedValue(response);
      const bridge = new TrezorMv3Bridge();

      const result = await bridge.ethereumSignTypedData(params as never);

      expect(mockSession.call).toHaveBeenCalledWith(
        'ethereumSignTypedData',
        params,
      );
      expect(result).toStrictEqual(response);
    });
  });

  describe('getFeatures', () => {
    it('records the device model and minor version', async () => {
      mockSession.call.mockResolvedValue({
        success: true,
        // eslint-disable-next-line @typescript-eslint/naming-convention
        payload: { model: 'T', minor_version: 8 },
      });
      const bridge = new TrezorMv3Bridge();

      await bridge.getFeatures();

      expect(mockSession.call).toHaveBeenCalledWith('getFeatures', undefined);
      expect(bridge.model).toBe('T');
      expect(bridge.minorVersion).toBe(8);
    });

    it('leaves the device model unset when the request fails', async () => {
      mockSession.call.mockResolvedValue({
        success: false,
        error: {
          message: 'Permissions not granted',
          code: 'Method_PermissionsNotGranted',
        },
      });
      const bridge = new TrezorMv3Bridge();

      await bridge.getFeatures();

      expect(bridge.model).toBeUndefined();
      expect(bridge.minorVersion).toBeUndefined();
    });
  });
});
