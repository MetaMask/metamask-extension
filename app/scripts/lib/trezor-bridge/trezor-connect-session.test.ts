import {
  TREZOR_CONNECT_INIT_TIMEOUT_MS,
  TREZOR_SUITE_REQUEST_GAP_MS,
} from '../../../../shared/constants/hardware-wallets';
import {
  TrezorConnectSession,
  type TrezorConnectClient,
} from './trezor-connect-session';

const MANIFEST = {
  appName: 'MetaMask',
  email: 'support@metamask.io',
  appUrl: 'https://metamask.io',
};

const SETTINGS = { manifest: MANIFEST };

const PARAMS = { path: `m/44'/60'/0'/0/0`, transaction: {} };

const RESPONSE = { success: true, payload: { v: '0x1' } };

/**
 * A promise with its `resolve` and `reject` exposed.
 *
 * @returns The promise and its settle functions.
 */
function deferred<Value = unknown>() {
  let resolve: (value: Value) => void = () => undefined;
  let reject: (error: unknown) => void = () => undefined;
  const promise = new Promise<Value>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/**
 * Build a fake Trezor Connect client whose methods resolve straight away.
 *
 * @returns The fake client.
 */
function buildConnect() {
  return {
    init: jest.fn().mockResolvedValue(undefined),
    dispose: jest.fn().mockResolvedValue(undefined),
    ethereumGetPublicKey: jest.fn().mockResolvedValue(RESPONSE),
    ethereumSignTransaction: jest.fn().mockResolvedValue(RESPONSE),
    ethereumSignMessage: jest.fn().mockResolvedValue(RESPONSE),
    ethereumSignTypedData: jest.fn().mockResolvedValue(RESPONSE),
    getFeatures: jest.fn().mockResolvedValue(RESPONSE),
  } satisfies TrezorConnectClient;
}

/**
 * Build a session with one registered holder.
 *
 * @returns The session, its fake client and the holder.
 */
function setup() {
  const connect = buildConnect();
  const session = new TrezorConnectSession(connect);
  const holder = {};
  session.register(holder, SETTINGS);
  return { connect, session, holder };
}

describe('TrezorConnectSession', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: 10 * TREZOR_SUITE_REQUEST_GAP_MS });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('register', () => {
    it('does not touch Trezor Connect', () => {
      const { connect } = setup();

      expect(connect.init).not.toHaveBeenCalled();
      expect(connect.dispose).not.toHaveBeenCalled();
    });
  });

  describe('call', () => {
    it('initializes Trezor Connect for the webextension environment before the first request', async () => {
      const { connect, session } = setup();

      const result = await session.call('ethereumSignTransaction', PARAMS);

      expect(connect.init).toHaveBeenCalledWith({
        manifest: MANIFEST,
        env: 'webextension',
      });
      expect(connect.init.mock.invocationCallOrder[0]).toBeLessThan(
        connect.ethereumSignTransaction.mock.invocationCallOrder[0],
      );
      expect(connect.ethereumSignTransaction).toHaveBeenCalledWith(PARAMS);
      expect(result).toStrictEqual(RESPONSE);
    });

    it('initializes Trezor Connect only once', async () => {
      const { connect, session } = setup();

      await session.call('ethereumSignTransaction', PARAMS);
      const second = session.call('ethereumSignTransaction', PARAMS);
      await jest.advanceTimersByTimeAsync(TREZOR_SUITE_REQUEST_GAP_MS);
      await second;

      expect(connect.init).toHaveBeenCalledTimes(1);
    });

    it('rejects when no bridge has registered', async () => {
      const session = new TrezorConnectSession(buildConnect());

      await expect(
        session.call('ethereumSignTransaction', PARAMS),
      ).rejects.toThrow('no Trezor keyring is registered');
    });

    it('returns unsuccessful responses without throwing', async () => {
      const { connect, session } = setup();
      const interrupted = {
        success: false,
        error: { message: 'Popup closed', code: 'Method_Interrupted' },
      };
      connect.ethereumSignTransaction.mockResolvedValue(interrupted);

      expect(
        await session.call('ethereumSignTransaction', PARAMS),
      ).toStrictEqual(interrupted);
    });

    describe('when Trezor Connect fails to initialize', () => {
      it('rejects the request and initializes again on the next one', async () => {
        const { connect, session } = setup();
        connect.init
          .mockRejectedValueOnce(new Error('Init_ManifestMissing'))
          .mockResolvedValue(undefined);

        await expect(
          session.call('ethereumSignTransaction', PARAMS),
        ).rejects.toThrow('Init_ManifestMissing');
        expect(connect.ethereumSignTransaction).not.toHaveBeenCalled();

        const second = session.call('ethereumSignTransaction', PARAMS);
        await jest.advanceTimersByTimeAsync(TREZOR_SUITE_REQUEST_GAP_MS);

        expect(await second).toStrictEqual(RESPONSE);
        expect(connect.init).toHaveBeenCalledTimes(2);
      });

      it('rejects the request when initializing never settles, and initializes again on the next one', async () => {
        const { connect, session } = setup();
        connect.init
          .mockReturnValueOnce(new Promise(() => undefined))
          .mockResolvedValue(undefined);

        const first = session.call('ethereumSignTransaction', PARAMS);
        const firstResult = expect(first).rejects.toThrow(
          `Trezor Connect did not initialize within ${TREZOR_CONNECT_INIT_TIMEOUT_MS} ms`,
        );
        await jest.advanceTimersByTimeAsync(TREZOR_CONNECT_INIT_TIMEOUT_MS);
        await firstResult;
        expect(connect.ethereumSignTransaction).not.toHaveBeenCalled();

        const second = session.call('ethereumSignTransaction', PARAMS);
        await jest.advanceTimersByTimeAsync(TREZOR_SUITE_REQUEST_GAP_MS);

        expect(await second).toStrictEqual(RESPONSE);
        expect(connect.init).toHaveBeenCalledTimes(2);
      });
    });
  });

  describe('request queue', () => {
    it('sends the first request without waiting', async () => {
      const { connect, session } = setup();

      await session.call('ethereumSignTransaction', PARAMS);

      expect(connect.ethereumSignTransaction).toHaveBeenCalledTimes(1);
    });

    it('waits before sending a request that follows another one', async () => {
      const { connect, session } = setup();
      await session.call('ethereumSignTransaction', PARAMS);

      const second = session.call('ethereumSignTransaction', PARAMS);
      await jest.advanceTimersByTimeAsync(TREZOR_SUITE_REQUEST_GAP_MS - 1);

      expect(connect.ethereumSignTransaction).toHaveBeenCalledTimes(1);

      await jest.advanceTimersByTimeAsync(1);

      expect(connect.ethereumSignTransaction).toHaveBeenCalledTimes(2);
      expect(await second).toStrictEqual(RESPONSE);
    });

    it('does not wait when the previous request settled long enough ago', async () => {
      const { connect, session } = setup();
      await session.call('ethereumSignTransaction', PARAMS);
      await jest.advanceTimersByTimeAsync(TREZOR_SUITE_REQUEST_GAP_MS);

      await session.call('ethereumSignTransaction', PARAMS);

      expect(connect.ethereumSignTransaction).toHaveBeenCalledTimes(2);
    });

    it('sends requests made at the same time one after the other', async () => {
      const { connect, session } = setup();
      const first = deferred();
      connect.ethereumSignTransaction.mockReturnValueOnce(first.promise);

      const firstCall = session.call('ethereumSignTransaction', PARAMS);
      const secondCall = session.call('ethereumSignTransaction', PARAMS);
      await jest.advanceTimersByTimeAsync(TREZOR_SUITE_REQUEST_GAP_MS);

      expect(connect.ethereumSignTransaction).toHaveBeenCalledTimes(1);

      first.resolve(RESPONSE);
      await firstCall;
      await jest.advanceTimersByTimeAsync(TREZOR_SUITE_REQUEST_GAP_MS);

      expect(connect.ethereumSignTransaction).toHaveBeenCalledTimes(2);
      expect(await secondCall).toStrictEqual(RESPONSE);
    });

    it('holds the next request for as long as Trezor Suite keeps the previous one open', async () => {
      const { connect, session } = setup();
      const first = deferred();
      connect.ethereumSignMessage.mockReturnValueOnce(first.promise);

      const firstCall = session.call('ethereumSignMessage', PARAMS);
      const secondCall = session.call('ethereumSignTypedData', PARAMS);
      // Well past the 2-minute timeout the queue used to have.
      await jest.advanceTimersByTimeAsync(10 * 60 * 1000);

      expect(connect.ethereumSignTypedData).not.toHaveBeenCalled();

      // The user closes the Trezor Suite tab.
      const interrupted = {
        success: false,
        error: { message: 'Popup closed', code: 'Method_Interrupted' },
      };
      first.resolve(interrupted);
      expect(await firstCall).toStrictEqual(interrupted);
      await jest.advanceTimersByTimeAsync(TREZOR_SUITE_REQUEST_GAP_MS);

      expect(connect.ethereumSignTypedData).toHaveBeenCalledTimes(1);
      expect(await secondCall).toStrictEqual(RESPONSE);
    });

    it('sends the next request after one that rejected', async () => {
      const { connect, session } = setup();
      connect.ethereumSignTransaction.mockRejectedValueOnce(
        new Error('failed'),
      );

      await expect(
        session.call('ethereumSignTransaction', PARAMS),
      ).rejects.toThrow('failed');

      const second = session.call('ethereumSignTransaction', PARAMS);
      await jest.advanceTimersByTimeAsync(TREZOR_SUITE_REQUEST_GAP_MS);

      expect(await second).toStrictEqual(RESPONSE);
    });

    it('queues requests from every holder together', async () => {
      const { connect, session } = setup();
      session.register({}, SETTINGS);
      const first = deferred();
      connect.ethereumSignTransaction.mockReturnValueOnce(first.promise);

      const firstCall = session.call('ethereumSignTransaction', PARAMS);
      const secondCall = session.call('ethereumGetPublicKey', {
        path: `m/44'/60'/0'/0`,
      });
      await jest.advanceTimersByTimeAsync(TREZOR_SUITE_REQUEST_GAP_MS);

      expect(connect.ethereumGetPublicKey).not.toHaveBeenCalled();

      first.resolve(RESPONSE);
      await firstCall;
      await jest.advanceTimersByTimeAsync(TREZOR_SUITE_REQUEST_GAP_MS);

      expect(await secondCall).toStrictEqual(RESPONSE);
    });
  });

  describe('unregister', () => {
    it('returns straight away, even while a request is open', async () => {
      const { connect, session, holder } = setup();
      connect.ethereumSignTransaction.mockReturnValueOnce(
        new Promise(() => undefined),
      );
      session.call('ethereumSignTransaction', PARAMS).catch(() => undefined);
      await jest.advanceTimersByTimeAsync(0);

      expect(session.unregister(holder)).toBeUndefined();
    });

    it('disposes Trezor Connect once the last holder unregisters', async () => {
      const { connect, session, holder } = setup();
      await session.call('ethereumSignTransaction', PARAMS);

      session.unregister(holder);
      await jest.advanceTimersByTimeAsync(0);

      expect(connect.dispose).toHaveBeenCalledTimes(1);
    });

    it('keeps Trezor Connect for the holders that remain', async () => {
      const { connect, session, holder } = setup();
      session.register({}, SETTINGS);
      await session.call('ethereumSignTransaction', PARAMS);

      session.unregister(holder);
      await jest.advanceTimersByTimeAsync(0);

      expect(connect.dispose).not.toHaveBeenCalled();

      const second = session.call('ethereumSignTransaction', PARAMS);
      await jest.advanceTimersByTimeAsync(TREZOR_SUITE_REQUEST_GAP_MS);

      expect(await second).toStrictEqual(RESPONSE);
      expect(connect.init).toHaveBeenCalledTimes(1);
    });

    it('does not dispose Trezor Connect while a request is open', async () => {
      const { connect, session, holder } = setup();
      const first = deferred();
      connect.ethereumSignTransaction.mockReturnValueOnce(first.promise);
      const firstCall = session.call('ethereumSignTransaction', PARAMS);
      await jest.advanceTimersByTimeAsync(0);

      session.unregister(holder);
      await jest.advanceTimersByTimeAsync(0);

      expect(connect.dispose).not.toHaveBeenCalled();

      first.resolve(RESPONSE);
      await firstCall;
      await jest.advanceTimersByTimeAsync(0);

      expect(connect.dispose).toHaveBeenCalledTimes(1);
    });

    it('does not dispose Trezor Connect when a holder registered while the dispose waited', async () => {
      const { connect, session, holder } = setup();
      const first = deferred();
      connect.ethereumSignTransaction.mockReturnValueOnce(first.promise);
      const firstCall = session.call('ethereumSignTransaction', PARAMS);
      await jest.advanceTimersByTimeAsync(0);

      session.unregister(holder);
      session.register({}, SETTINGS);
      first.resolve(RESPONSE);
      await firstCall;
      await jest.advanceTimersByTimeAsync(0);

      expect(connect.dispose).not.toHaveBeenCalled();
    });

    it('does not dispose Trezor Connect when it was never initialized', async () => {
      const { connect, session, holder } = setup();

      session.unregister(holder);
      await jest.advanceTimersByTimeAsync(0);

      expect(connect.dispose).not.toHaveBeenCalled();
    });

    it('ignores a holder that is not registered', async () => {
      const { connect, session } = setup();
      await session.call('ethereumSignTransaction', PARAMS);

      session.unregister({});
      await jest.advanceTimersByTimeAsync(0);

      expect(connect.dispose).not.toHaveBeenCalled();
    });

    it('initializes Trezor Connect again for a request made after it was disposed', async () => {
      const { connect, session, holder } = setup();
      await session.call('ethereumSignTransaction', PARAMS);
      session.unregister(holder);
      await jest.advanceTimersByTimeAsync(0);

      session.register({}, SETTINGS);
      const second = session.call('ethereumSignTransaction', PARAMS);
      await jest.advanceTimersByTimeAsync(TREZOR_SUITE_REQUEST_GAP_MS);

      expect(await second).toStrictEqual(RESPONSE);
      expect(connect.init).toHaveBeenCalledTimes(2);
    });

    it('does not fail when disposing Trezor Connect throws', async () => {
      const { connect, session, holder } = setup();
      connect.dispose.mockRejectedValueOnce(new Error('already disposed'));
      await session.call('ethereumSignTransaction', PARAMS);

      session.unregister(holder);
      await jest.advanceTimersByTimeAsync(0);

      session.register({}, SETTINGS);
      const second = session.call('ethereumSignTransaction', PARAMS);
      await jest.advanceTimersByTimeAsync(TREZOR_SUITE_REQUEST_GAP_MS);

      expect(await second).toStrictEqual(RESPONSE);
    });
  });
});
