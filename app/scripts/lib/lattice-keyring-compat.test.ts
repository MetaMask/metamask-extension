import { Common, Mainnet } from '@ethereumjs/common';
import { createTx } from '@ethereumjs/tx';
import {
  LatticeKeyringCompat,
  buildSignedTransaction,
  withLegacyTxType,
} from './lattice-keyring-compat';

// The keyring looks up a calldata decoder over the network before signing.
jest.mock('gridplus-sdk', () => {
  const actual = jest.requireActual('gridplus-sdk');
  return {
    ...actual,
    Utils: {
      ...actual.Utils,
      fetchCalldataDecoder: jest.fn().mockResolvedValue({ def: null }),
    },
  };
});

// Throwaway test keys, never used with real funds.
const PRIVATE_KEY = new Uint8Array(32).fill(1);
const OTHER_PRIVATE_KEY = new Uint8Array(32).fill(2);

const RECIPIENT = '0x0c54fccd2e384b4bb6f2e405bf5cbc15a017aafb';

const BASE_PARAMS = {
  nonce: '0x0',
  value: '0x1',
  gasLimit: '0x5208',
  data: '0x',
};

const FEE_MARKET_PARAMS = {
  type: '0x2',
  maxFeePerGas: '0x3b9aca00',
  maxPriorityFeePerGas: '0x3b9aca00',
};

const TX_PARAMS = {
  legacy: {
    ...BASE_PARAMS,
    to: RECIPIENT,
    type: '0x0',
    gasPrice: '0x3b9aca00',
  },
  accessList: {
    ...BASE_PARAMS,
    to: RECIPIENT,
    type: '0x1',
    gasPrice: '0x3b9aca00',
    accessList: [],
  },
  feeMarket: { ...BASE_PARAMS, to: RECIPIENT, ...FEE_MARKET_PARAMS },
};

// Contract deployments have no `to`.
const DEPLOY_PARAMS = {
  legacy: {
    ...BASE_PARAMS,
    type: '0x0',
    gasPrice: '0x3b9aca00',
    gasLimit: '0x30d40',
    data: '0x6080604052',
  },
  feeMarket: {
    ...BASE_PARAMS,
    ...FEE_MARKET_PARAMS,
    gasLimit: '0x30d40',
    data: '0x6080604052',
  },
};

function buildTransaction(params: Record<string, unknown>) {
  return createTx(params, { common: new Common({ chain: Mainnet }) });
}

function toBytes(value: bigint): Uint8Array {
  const hex = value.toString(16);
  const padded = hex.length % 2 ? `0${hex}` : hex;
  return Uint8Array.from(padded.match(/../gu) ?? ['00'], (byte) =>
    parseInt(byte, 16),
  );
}

type DeviceOptions = {
  privateKey?: Uint8Array;
  omitV?: boolean;
};

/**
 * Builds a Lattice keyring with a stubbed device session. The stubbed device
 * signs the unsigned transaction with a real key, so signing runs the real
 * keyring code without a device.
 *
 * @param tx - The unsigned transaction the device will be asked to sign.
 * @param options - Stub options.
 * @param options.privateKey - The key the stubbed device signs with.
 * @param options.omitV - Whether the device leaves out `v`.
 * @returns The keyring, the payload sent to the device and the address.
 */
function buildKeyring(
  tx: ReturnType<typeof buildTransaction>,
  { privateKey = PRIVATE_KEY, omitV = false }: DeviceOptions = {},
) {
  const reference = tx.sign(privateKey);
  const address = tx.sign(PRIVATE_KEY).getSenderAddress().toString();
  const captured: { payload?: string; signCalls: number } = { signCalls: 0 };
  const keyring = Object.create(LatticeKeyringCompat.prototype);

  /* eslint-disable @typescript-eslint/naming-convention -- these are the keyring's own member names */
  Object.assign(keyring, {
    accountIndices: [0],
    accountOpts: [{ hdPath: "m/44'/60'/0'/0/x" }],
    _findSignerIdx: async () => 0,
    _accountIdxInCurrentWallet: jest.fn().mockResolvedValue(0),
    _getHDPathIndices: () => [0x8000002c, 0x8000003c, 0x80000000, 0, 0],
    sdkSession: {
      getFwVersion: () => ({ major: 0, minor: 17, fix: 0 }),
      sign: async ({ data }: { data: { payload: Uint8Array } }) => {
        captured.signCalls += 1;
        captured.payload = Buffer.from(data.payload).toString('hex');
        return {
          sig: {
            r: toBytes(reference.r as bigint),
            s: toBytes(reference.s as bigint),
            v: omitV ? undefined : toBytes(reference.v as bigint),
          },
        };
      },
    },
  });
  /* eslint-enable @typescript-eslint/naming-convention */

  return {
    keyring: keyring as LatticeKeyringCompat,
    captured,
    address,
    reference,
  };
}

type SignedResult = ReturnType<typeof buildTransaction>;

describe('lattice-keyring-compat', () => {
  describe('withLegacyTxType', () => {
    // @ts-expect-error This function is missing from the Mocha type definitions
    it.each([
      ['legacy', TX_PARAMS.legacy, 0],
      ['EIP-2930', TX_PARAMS.accessList, 1],
      ['EIP-1559', TX_PARAMS.feeMarket, 2],
    ])(
      'exposes _type for a %s transaction',
      (
        _name: string,
        params: Record<string, unknown>,
        expectedType: number,
      ) => {
        const tx = buildTransaction(params);

        expect((tx as unknown as { _type?: number })._type).toBeUndefined();
        expect(
          (withLegacyTxType(tx) as unknown as { _type?: number })._type,
        ).toBe(expectedType);
      },
    );

    it('keeps the transaction methods and fields working', () => {
      const tx = buildTransaction(TX_PARAMS.feeMarket);
      const wrapped = withLegacyTxType(tx);

      expect(wrapped.type).toBe(tx.type);
      expect(wrapped.getMessageToSign()).toStrictEqual(tx.getMessageToSign());
    });

    it('returns objects that already have _type unchanged', () => {
      // eslint-disable-next-line @typescript-eslint/naming-convention -- the legacy field name
      const tx = { type: 2, _type: 2 };

      expect(withLegacyTxType(tx)).toBe(tx);
    });
  });

  describe('signTransaction', () => {
    // @ts-expect-error This function is missing from the Mocha type definitions
    it.each([
      ['legacy', TX_PARAMS.legacy],
      ['EIP-2930', TX_PARAMS.accessList],
      ['EIP-1559', TX_PARAMS.feeMarket],
      ['legacy contract deployment', DEPLOY_PARAMS.legacy],
      ['EIP-1559 contract deployment', DEPLOY_PARAMS.feeMarket],
    ])(
      'returns the signed %s transaction as a tx 10 transaction',
      async (_name: string, params: Record<string, unknown>) => {
        const tx = buildTransaction(params);
        const { keyring, address, reference } = buildKeyring(tx);

        const signed = (await keyring.signTransaction(
          address,
          tx,
        )) as SignedResult;

        // Same transaction a tx 10 keyring would return.
        expect(signed.serialize()).toStrictEqual(reference.serialize());
        expect(signed.getSenderAddress().toString()).toBe(address);
        expect(signed.constructor).toBe(reference.constructor);
      },
    );

    // @ts-expect-error This function is missing from the Mocha type definitions
    it.each([
      ['legacy', TX_PARAMS.legacy],
      ['EIP-2930', TX_PARAMS.accessList],
      ['EIP-1559', TX_PARAMS.feeMarket],
      ['EIP-1559 contract deployment', DEPLOY_PARAMS.feeMarket],
    ])(
      'returns a %s result the transaction controller can serialize',
      async (_name: string, params: Record<string, unknown>) => {
        const tx = buildTransaction(params);
        const { keyring, address } = buildKeyring(tx);

        const signed = (await keyring.signTransaction(
          address,
          tx,
        )) as SignedResult;

        // `TransactionController` passes the result to `createTx`
        // (`serializeTransaction`), which rejects tx 4 objects.
        expect(() =>
          createTx(signed as never, { freeze: false }),
        ).not.toThrow();
      },
    );

    // @ts-expect-error This function is missing from the Mocha type definitions
    it.each([
      ['EIP-2930', TX_PARAMS.accessList, 1],
      ['EIP-1559', TX_PARAMS.feeMarket, 2],
    ])(
      'sends the unsigned %s payload to the device',
      async (
        _name: string,
        params: Record<string, unknown>,
        _expectedType: number,
      ) => {
        const tx = buildTransaction(params);
        const { keyring, captured, address } = buildKeyring(tx);

        await keyring.signTransaction(address, tx);

        expect(captured.payload).toBe(
          Buffer.from(tx.getMessageToSign() as Uint8Array).toString('hex'),
        );
        expect(captured.signCalls).toBe(1);
      },
    );

    it('finds the recovery value when the device does not return v', async () => {
      const tx = buildTransaction(TX_PARAMS.feeMarket);
      const { keyring, address, reference } = buildKeyring(tx, {
        omitV: true,
      });

      const signed = (await keyring.signTransaction(
        address,
        tx,
      )) as SignedResult;

      expect(signed.serialize()).toStrictEqual(reference.serialize());
    });

    it('rejects a signature that does not belong to the account', async () => {
      const tx = buildTransaction(TX_PARAMS.feeMarket);
      const { keyring, address } = buildKeyring(tx, {
        privateKey: OTHER_PRIVATE_KEY,
      });

      await expect(keyring.signTransaction(address, tx)).rejects.toThrow(
        'does not match the selected account',
      );
    });

    it('rejects when the account is not in the active wallet', async () => {
      const tx = buildTransaction(TX_PARAMS.feeMarket);
      const { keyring, address } = buildKeyring(tx);
      (
        keyring as unknown as {
          _accountIdxInCurrentWallet: jest.Mock;
        }
      )._accountIdxInCurrentWallet.mockResolvedValue(null);

      await expect(keyring.signTransaction(address, tx)).rejects.toThrow(
        'Wrong account',
      );
    });

    it('passes device errors through unchanged', async () => {
      const tx = buildTransaction(TX_PARAMS.feeMarket);
      const { keyring, address } = buildKeyring(tx);
      const deviceError = new Error('User rejected the request');
      (
        keyring as unknown as { sdkSession: { sign: () => Promise<never> } }
      ).sdkSession.sign = async () => {
        throw deviceError;
      };

      await expect(keyring.signTransaction(address, tx)).rejects.toBe(
        deviceError,
      );
    });

    it('restores the device session after signing', async () => {
      const tx = buildTransaction(TX_PARAMS.feeMarket);
      const { keyring, address } = buildKeyring(tx);
      const { sdkSession } = keyring as unknown as { sdkSession: object };

      await keyring.signTransaction(address, tx);

      expect(
        Object.getOwnPropertyDescriptor(keyring, 'sdkSession'),
      ).toMatchObject({ value: sdkSession, writable: true });
    });
  });

  describe('buildSignedTransaction', () => {
    it('throws when the signature is missing', () => {
      const tx = buildTransaction(TX_PARAMS.feeMarket);

      expect(() =>
        buildSignedTransaction(tx as never, '0x1', { r: undefined }),
      ).toThrow('No signature returned.');
    });
  });
});
