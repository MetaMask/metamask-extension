import { Common, Mainnet } from '@ethereumjs/common';
import { createTx } from '@ethereumjs/tx';
import {
  LatticeKeyringCompat,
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

const FROM = '0x5cfe73b6021e818b776b421b1c4db2474086a7e1';

const BASE_PARAMS = {
  nonce: '0x0',
  to: '0x0c54fccd2e384b4bb6f2e405bf5cbc15a017aafb',
  value: '0x1',
  gasLimit: '0x5208',
  data: '0x',
};

const TX_PARAMS = {
  legacy: { ...BASE_PARAMS, type: '0x0', gasPrice: '0x3b9aca00' },
  accessList: {
    ...BASE_PARAMS,
    type: '0x1',
    gasPrice: '0x3b9aca00',
    accessList: [],
  },
  feeMarket: {
    ...BASE_PARAMS,
    type: '0x2',
    maxFeePerGas: '0x3b9aca00',
    maxPriorityFeePerGas: '0x3b9aca00',
  },
};

function buildTransaction(params: Record<string, unknown>) {
  return createTx(params, { common: new Common({ chain: Mainnet }) });
}

/**
 * Builds a Lattice keyring with a stubbed device session, so that signing
 * runs the real keyring code without a device.
 *
 * @param signatureV - The `v` value the stubbed device returns.
 * @returns The keyring and the payload captured from the device request.
 */
function buildKeyring(signatureV: string) {
  const captured: { payload?: string } = {};
  const keyring = Object.create(LatticeKeyringCompat.prototype);

  /* eslint-disable @typescript-eslint/naming-convention -- these are the keyring's own member names */
  Object.assign(keyring, {
    accountIndices: [0],
    accountOpts: [{ hdPath: "m/44'/60'/0'/0/x" }],
    _findSignerIdx: async () => 0,
    _accountIdxInCurrentWallet: async () => 0,
    _getHDPathIndices: () => [0x8000002c, 0x8000003c, 0x80000000, 0, 0],
    /* eslint-enable @typescript-eslint/naming-convention */
    sdkSession: {
      getFwVersion: () => ({ major: 0, minor: 17, fix: 0 }),
      sign: async ({ data }: { data: { payload: Uint8Array } }) => {
        captured.payload = Buffer.from(data.payload).toString('hex');
        return {
          sig: {
            r: Buffer.from('01', 'hex'),
            s: Buffer.from('01', 'hex'),
            v: Buffer.from(signatureV, 'hex'),
          },
        };
      },
    },
  });

  return { keyring: keyring as LatticeKeyringCompat, captured };
}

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
      ['EIP-1559', TX_PARAMS.feeMarket, '00', 2],
      ['EIP-2930', TX_PARAMS.accessList, '00', 1],
    ])(
      'sends the unsigned %s payload to the device and returns a typed transaction',
      async (
        _name: string,
        params: Record<string, unknown>,
        signatureV: string,
        expectedType: number,
      ) => {
        const tx = buildTransaction(params);
        const { keyring, captured } = buildKeyring(signatureV);

        const signed = await keyring.signTransaction(FROM, tx);

        expect(captured.payload).toBe(
          Buffer.from(tx.getMessageToSign() as Uint8Array).toString('hex'),
        );
        expect((signed as { type: number }).type).toBe(expectedType);
      },
    );

    it('still signs legacy transactions', async () => {
      const tx = buildTransaction(TX_PARAMS.legacy);
      const { keyring } = buildKeyring('25');

      const signed = await keyring.signTransaction(FROM, tx);

      expect((signed as { type: number }).type).toBe(0);
    });
  });
});
