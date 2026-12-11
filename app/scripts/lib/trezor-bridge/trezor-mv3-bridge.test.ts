import TrezorConnect from '@trezor/connect-web';
import {
  TREZOR_DEVICE_OPERATION_TIMEOUT_MS,
  TREZOR_SUITE_REQUEST_GAP_MS,
} from '../../../../shared/constants/hardware-wallets';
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
  // The request queue is shared by every bridge, so each test starts long
  // enough after the previous one for no gap to be left over.
  let now = Date.now();

  beforeEach(() => {
    jest.resetAllMocks();
    now += 10 * TREZOR_DEVICE_OPERATION_TIMEOUT_MS;
    jest.useFakeTimers({ now });
  });

  afterEach(() => {
    jest.useRealTimers();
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
      mockTrezorConnect.ethereumGetPublicKey.mockReturnValue(
        new Promise(() => undefined) as never,
      );
      const bridge = new TrezorMv3Bridge();

      const promise = bridge.ethereumGetPublicKey({ path: `m/44'/60'/0'/0` });
      const result = expect(promise).rejects.toThrow(
        `Operation cancelled by timeout after ${TREZOR_DEVICE_OPERATION_TIMEOUT_MS} ms`,
      );
      await jest.advanceTimersByTimeAsync(TREZOR_DEVICE_OPERATION_TIMEOUT_MS);

      await result;
    });
  });

  describe('consecutive requests', () => {
    const params = { path: `m/44'/60'/0'/0/0`, transaction: {} } as never;
    const response = { success: true, payload: { v: '0x1' } } as never;

    it('sends the first request without waiting', async () => {
      mockTrezorConnect.ethereumSignTransaction.mockResolvedValue(response);
      const bridge = new TrezorMv3Bridge();

      await bridge.ethereumSignTransaction(params);

      expect(mockTrezorConnect.ethereumSignTransaction).toHaveBeenCalledTimes(
        1,
      );
    });

    it('waits before sending a request that follows another one', async () => {
      mockTrezorConnect.ethereumSignTransaction.mockResolvedValue(response);
      const bridge = new TrezorMv3Bridge();
      await bridge.ethereumSignTransaction(params);

      const second = bridge.ethereumSignTransaction(params);
      await jest.advanceTimersByTimeAsync(TREZOR_SUITE_REQUEST_GAP_MS - 1);

      expect(mockTrezorConnect.ethereumSignTransaction).toHaveBeenCalledTimes(
        1,
      );

      await jest.advanceTimersByTimeAsync(1);

      expect(mockTrezorConnect.ethereumSignTransaction).toHaveBeenCalledTimes(
        2,
      );
      expect(await second).toStrictEqual(response);
    });

    it('does not wait when the previous request settled long enough ago', async () => {
      mockTrezorConnect.ethereumSignTransaction.mockResolvedValue(response);
      const bridge = new TrezorMv3Bridge();
      await bridge.ethereumSignTransaction(params);
      await jest.advanceTimersByTimeAsync(TREZOR_SUITE_REQUEST_GAP_MS);

      await bridge.ethereumSignTransaction(params);

      expect(mockTrezorConnect.ethereumSignTransaction).toHaveBeenCalledTimes(
        2,
      );
    });

    it('sends requests made at the same time one after the other', async () => {
      let resolveFirst: (value: never) => void = () => undefined;
      mockTrezorConnect.ethereumSignTransaction
        .mockReturnValueOnce(
          new Promise((resolve) => {
            resolveFirst = resolve;
          }) as never,
        )
        .mockResolvedValue(response);
      const bridge = new TrezorMv3Bridge();

      const first = bridge.ethereumSignTransaction(params);
      const second = bridge.ethereumSignTransaction(params);
      await jest.advanceTimersByTimeAsync(TREZOR_SUITE_REQUEST_GAP_MS);

      expect(mockTrezorConnect.ethereumSignTransaction).toHaveBeenCalledTimes(
        1,
      );

      resolveFirst(response);
      await first;
      await jest.advanceTimersByTimeAsync(TREZOR_SUITE_REQUEST_GAP_MS);

      expect(mockTrezorConnect.ethereumSignTransaction).toHaveBeenCalledTimes(
        2,
      );
      expect(await second).toStrictEqual(response);
    });

    it('waits before sending a request made through another bridge', async () => {
      mockTrezorConnect.ethereumSignTransaction.mockResolvedValue(response);
      await new TrezorMv3Bridge().ethereumSignTransaction(params);

      const second = new TrezorMv3Bridge().ethereumSignTransaction(params);
      await jest.advanceTimersByTimeAsync(TREZOR_SUITE_REQUEST_GAP_MS - 1);

      expect(mockTrezorConnect.ethereumSignTransaction).toHaveBeenCalledTimes(
        1,
      );

      await jest.advanceTimersByTimeAsync(1);

      expect(await second).toStrictEqual(response);
    });

    it('sends the next request after one that never settled', async () => {
      mockTrezorConnect.ethereumSignTransaction
        .mockReturnValueOnce(new Promise(() => undefined) as never)
        .mockResolvedValue(response);
      const bridge = new TrezorMv3Bridge();
      const first = bridge.ethereumSignTransaction(params);
      const firstResult = expect(first).rejects.toThrow(
        'Operation cancelled by timeout',
      );
      await jest.advanceTimersByTimeAsync(TREZOR_DEVICE_OPERATION_TIMEOUT_MS);
      await firstResult;

      const second = bridge.ethereumSignTransaction(params);
      await jest.advanceTimersByTimeAsync(TREZOR_SUITE_REQUEST_GAP_MS);

      expect(await second).toStrictEqual(response);
    });

    it('sends the next request after one that failed because the connection was lost', async () => {
      const connectionLost = {
        success: false,
        error: { message: 'Popup closed', code: 'Method_Interrupted' },
      } as never;
      mockTrezorConnect.ethereumSignTransaction
        .mockResolvedValueOnce(connectionLost)
        .mockResolvedValue(response);
      const bridge = new TrezorMv3Bridge();

      expect(await bridge.ethereumSignTransaction(params)).toStrictEqual(
        connectionLost,
      );

      const second = bridge.ethereumSignTransaction(params);
      await jest.advanceTimersByTimeAsync(TREZOR_SUITE_REQUEST_GAP_MS);

      expect(await second).toStrictEqual(response);
    });

    it('sends a waiting request once the one before it times out, with a full timeout of its own', async () => {
      mockTrezorConnect.ethereumSignTransaction.mockReturnValue(
        new Promise(() => undefined) as never,
      );
      const bridge = new TrezorMv3Bridge();
      const first = bridge.ethereumSignTransaction(params);
      const second = bridge.ethereumSignTransaction(params);
      const firstResult = expect(first).rejects.toThrow(
        'Operation cancelled by timeout',
      );
      let secondSettled = false;
      second.catch(() => {
        secondSettled = true;
      });

      await jest.advanceTimersByTimeAsync(TREZOR_DEVICE_OPERATION_TIMEOUT_MS);
      await firstResult;
      await jest.advanceTimersByTimeAsync(TREZOR_SUITE_REQUEST_GAP_MS);

      expect(mockTrezorConnect.ethereumSignTransaction).toHaveBeenCalledTimes(
        2,
      );

      await jest.advanceTimersByTimeAsync(
        TREZOR_DEVICE_OPERATION_TIMEOUT_MS - 1,
      );

      expect(secondSettled).toBe(false);

      await jest.advanceTimersByTimeAsync(1);

      await expect(second).rejects.toThrow('Operation cancelled by timeout');
    });

    it('sends the next request after one that rejected', async () => {
      mockTrezorConnect.ethereumSignTransaction
        .mockRejectedValueOnce(new Error('failed'))
        .mockResolvedValue(response);
      const bridge = new TrezorMv3Bridge();
      await expect(bridge.ethereumSignTransaction(params)).rejects.toThrow(
        'failed',
      );

      const second = bridge.ethereumSignTransaction(params);
      await jest.advanceTimersByTimeAsync(TREZOR_SUITE_REQUEST_GAP_MS);

      expect(await second).toStrictEqual(response);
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
