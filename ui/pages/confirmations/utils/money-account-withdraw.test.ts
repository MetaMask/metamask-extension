import {
  generateEIP7702BatchTransaction,
  TransactionMeta,
  TransactionType,
} from '@metamask/transaction-controller';
import type { Hex } from '@metamask/byte-utils';

import {
  applyWithdrawCalldata,
  asFundedWithdrawUpdate,
  asWithdrawTransactionToApprove,
  doesWithdrawCalldataMatchAmount,
  getTransferAmountRawFromData,
  hasFundedWithdrawCalldata,
  isEncodedCalldata,
  withFundedBatchCalldata,
} from './money-account-withdraw';

const FROM = '0x0dcd5d886577d5081b0c52e242ef29e70be3e7bc' as Hex;
const TELLER_ADDRESS = '0x1111111111111111111111111111111111111111' as Hex;
const PREMIUM_TELLER_ADDRESS =
  '0x4444444444444444444444444444444444444444' as Hex;
const MUSD_ADDRESS = '0x3333333333333333333333333333333333333333' as Hex;
const WITHDRAW_DATA = '0x1234567890abcdef1234567890abcdef12345678' as Hex;
const PREMIUM_WITHDRAW_DATA =
  '0xabcdef1234567890abcdef1234567890abcdef12' as Hex;
const PLACEHOLDER_DATA = '0xemptyexecute';
const FUNDED_TRANSFER_DATA =
  '0xa9059cbb0000000000000000000000002222222222222222222222222222222222222222000000000000000000000000000000000000000000000000000000000000c350' as Hex;
const ZERO_TRANSFER_DATA =
  '0xa9059cbb00000000000000000000000022222222222222222222222222222222222222220000000000000000000000000000000000000000000000000000000000000000' as Hex;

const PLACEHOLDER_NESTED = [
  { to: TELLER_ADDRESS, data: '0x' as Hex },
  { to: MUSD_ADDRESS, data: '0x' as Hex },
] as TransactionMeta['nestedTransactions'];

const FUNDED_NESTED = [
  {
    to: TELLER_ADDRESS,
    data: WITHDRAW_DATA,
    value: '0x0' as Hex,
    type: TransactionType.moneyAccountWithdraw,
  },
  {
    to: MUSD_ADDRESS,
    data: FUNDED_TRANSFER_DATA,
    value: '0x0' as Hex,
    type: TransactionType.tokenMethodTransfer,
  },
] as TransactionMeta['nestedTransactions'];

const SPLIT_FUNDED_NESTED = [
  {
    to: TELLER_ADDRESS,
    data: WITHDRAW_DATA,
    value: '0x0' as Hex,
    type: TransactionType.moneyAccountWithdraw,
  },
  {
    to: PREMIUM_TELLER_ADDRESS,
    data: PREMIUM_WITHDRAW_DATA,
    value: '0x0' as Hex,
    type: TransactionType.moneyAccountWithdraw,
  },
  {
    to: MUSD_ADDRESS,
    data: FUNDED_TRANSFER_DATA,
    value: '0x0' as Hex,
    type: TransactionType.tokenMethodTransfer,
  },
] as TransactionMeta['nestedTransactions'];

function buildTransaction(
  nestedTransactions?: TransactionMeta['nestedTransactions'],
): TransactionMeta {
  return {
    id: 'tx-1',
    type: TransactionType.batch,
    txParams: { from: FROM, to: FROM, data: PLACEHOLDER_DATA },
    nestedTransactions,
  } as unknown as TransactionMeta;
}

describe('money-account-withdraw', () => {
  describe('isEncodedCalldata', () => {
    // @ts-expect-error This is missing from the Mocha type definitions
    it.each([
      [undefined, false],
      ['', false],
      ['0x', false],
      ['0x00', false],
      ['0xa9059cbb', false],
      [WITHDRAW_DATA, true],
    ])('returns %s -> %s', (data: string | undefined, expected: boolean) => {
      expect(isEncodedCalldata(data)).toBe(expected);
    });
  });

  describe('getTransferAmountRawFromData', () => {
    it('decodes the amount argument of a transfer', () => {
      expect(getTransferAmountRawFromData(FUNDED_TRANSFER_DATA)).toBe('50000');
    });

    it('decodes a zero amount', () => {
      expect(getTransferAmountRawFromData(ZERO_TRANSFER_DATA)).toBe('0');
    });

    it('returns undefined for missing data', () => {
      expect(getTransferAmountRawFromData(undefined)).toBeUndefined();
    });

    it('returns undefined when the selector is not a transfer', () => {
      expect(
        getTransferAmountRawFromData(`0xdeadbeef${'0'.repeat(128)}`),
      ).toBeUndefined();
    });

    it('returns undefined when the calldata is too short', () => {
      expect(getTransferAmountRawFromData('0xa9059cbb00')).toBeUndefined();
    });

    it('returns undefined when the amount word is not hex', () => {
      expect(
        getTransferAmountRawFromData(`0xa9059cbb${'z'.repeat(128)}`),
      ).toBeUndefined();
    });
  });

  describe('doesWithdrawCalldataMatchAmount', () => {
    it('returns true when the nested transfer encodes the human amount', () => {
      expect(
        doesWithdrawCalldataMatchAmount(
          buildTransaction(FUNDED_NESTED),
          '0.05',
        ),
      ).toBe(true);
    });

    it('returns false when the typed amount differs from the encoded amount', () => {
      expect(
        doesWithdrawCalldataMatchAmount(
          buildTransaction(FUNDED_NESTED),
          '0.10',
        ),
      ).toBe(false);
    });

    it('returns true when the nested transfer encodes the human amount for a 3-call split batch', () => {
      expect(
        doesWithdrawCalldataMatchAmount(
          buildTransaction(SPLIT_FUNDED_NESTED),
          '0.05',
        ),
      ).toBe(true);
    });

    it('returns false when the amount is missing', () => {
      expect(
        doesWithdrawCalldataMatchAmount(
          buildTransaction(FUNDED_NESTED),
          undefined,
        ),
      ).toBe(false);
    });
  });

  describe('hasFundedWithdrawCalldata', () => {
    it('returns true when both nested calls encode a non-zero amount', () => {
      expect(hasFundedWithdrawCalldata(buildTransaction(FUNDED_NESTED))).toBe(
        true,
      );
    });

    it('returns true for a 3-call split withdrawal with encoded withdraw calls and a non-zero transfer last', () => {
      expect(
        hasFundedWithdrawCalldata(buildTransaction(SPLIT_FUNDED_NESTED)),
      ).toBe(true);
    });

    it('returns false for a 3-call split withdrawal when any withdraw call is unencoded', () => {
      expect(
        hasFundedWithdrawCalldata(
          buildTransaction([
            { to: TELLER_ADDRESS, data: WITHDRAW_DATA },
            { to: PREMIUM_TELLER_ADDRESS, data: '0x' as Hex },
            { to: MUSD_ADDRESS, data: FUNDED_TRANSFER_DATA },
          ] as TransactionMeta['nestedTransactions']),
        ),
      ).toBe(false);
    });

    it('returns false for the unencoded placeholder', () => {
      expect(
        hasFundedWithdrawCalldata(buildTransaction(PLACEHOLDER_NESTED)),
      ).toBe(false);
    });

    it('returns false when the transfer amount is zero', () => {
      expect(
        hasFundedWithdrawCalldata(
          buildTransaction([
            { to: TELLER_ADDRESS, data: WITHDRAW_DATA },
            { to: MUSD_ADDRESS, data: ZERO_TRANSFER_DATA },
          ] as TransactionMeta['nestedTransactions']),
        ),
      ).toBe(false);
    });

    it('returns false when there is no transaction', () => {
      expect(hasFundedWithdrawCalldata(undefined)).toBe(false);
    });
  });

  describe('asFundedWithdrawUpdate', () => {
    it('returns the update when it is funded', () => {
      expect(
        asFundedWithdrawUpdate({
          calls: FUNDED_NESTED,
          transactionData: PLACEHOLDER_DATA,
        }),
      ).toStrictEqual({
        calls: FUNDED_NESTED,
        transactionData: PLACEHOLDER_DATA,
      });
    });

    it('returns the update for a 3-call split withdrawal', () => {
      expect(
        asFundedWithdrawUpdate({
          calls: SPLIT_FUNDED_NESTED,
        }),
      ).toStrictEqual({
        calls: SPLIT_FUNDED_NESTED,
        transactionData: undefined,
      });
    });

    it('defaults transactionData to undefined when absent', () => {
      expect(
        asFundedWithdrawUpdate({
          calls: FUNDED_NESTED,
        }),
      ).toStrictEqual({
        calls: FUNDED_NESTED,
        transactionData: undefined,
      });
    });

    // @ts-expect-error This is missing from the Mocha type definitions
    it.each([
      ['false', false],
      ['null', null],
      ['a string', 'nope'],
      [
        'a partial object',
        { calls: [{ to: TELLER_ADDRESS, data: WITHDRAW_DATA }] },
      ],
      ['empty calls', { calls: [] }],
      [
        'unencoded withdraw data',
        {
          calls: [
            { to: TELLER_ADDRESS, data: '0x' },
            { to: MUSD_ADDRESS, data: FUNDED_TRANSFER_DATA },
          ],
        },
      ],
      [
        'a 3-call batch with an unencoded second withdraw',
        {
          calls: [
            { to: TELLER_ADDRESS, data: WITHDRAW_DATA },
            { to: PREMIUM_TELLER_ADDRESS, data: '0x' },
            { to: MUSD_ADDRESS, data: FUNDED_TRANSFER_DATA },
          ],
        },
      ],
      [
        'a zero transfer',
        {
          calls: [
            { to: TELLER_ADDRESS, data: WITHDRAW_DATA },
            { to: MUSD_ADDRESS, data: ZERO_TRANSFER_DATA },
          ],
        },
      ],
      [
        'an undecodable transfer',
        {
          calls: [
            { to: TELLER_ADDRESS, data: WITHDRAW_DATA },
            { to: MUSD_ADDRESS, data: '0x' },
          ],
        },
      ],
    ])('returns undefined for %s', (_label: string, value: unknown) => {
      expect(asFundedWithdrawUpdate(value)).toBeUndefined();
    });
  });

  describe('asWithdrawTransactionToApprove', () => {
    it('clones the transaction and retypes it as a withdraw', () => {
      const transaction = buildTransaction(FUNDED_NESTED);

      const result = asWithdrawTransactionToApprove(transaction);

      expect(result).not.toBe(transaction);
      expect(result.type).toBe(TransactionType.moneyAccountWithdraw);
      expect(transaction.type).toBe(TransactionType.batch);
    });
  });

  describe('withFundedBatchCalldata', () => {
    it('rebuilds the parent execute calldata from the nested calls', () => {
      const result = withFundedBatchCalldata(buildTransaction(FUNDED_NESTED));

      const expected = generateEIP7702BatchTransaction(
        FROM,
        FUNDED_NESTED ?? [],
      );
      expect(result?.txParams.to).toBe(expected.to ?? FROM);
      expect(result?.txParams.data).toBe(expected.data);
      expect(result?.txParams.data).not.toBe(PLACEHOLDER_DATA);
      expect(result?.type).toBe(TransactionType.moneyAccountWithdraw);
    });

    it('returns null when the nested calls are not funded', () => {
      expect(
        withFundedBatchCalldata(buildTransaction(PLACEHOLDER_NESTED)),
      ).toBeNull();
    });

    it('returns null when there is no transaction', () => {
      expect(withFundedBatchCalldata(undefined)).toBeNull();
    });
  });

  describe('applyWithdrawCalldata', () => {
    const update = {
      calls: FUNDED_NESTED ?? [],
    };

    it('replaces nested calls and rebuilds the parent execute', () => {
      const result = applyWithdrawCalldata(
        buildTransaction(PLACEHOLDER_NESTED),
        update,
      );

      expect(result?.nestedTransactions).toStrictEqual(FUNDED_NESTED);
      expect(result?.txParams.data).not.toBe(PLACEHOLDER_DATA);
    });

    it('replaces a 2-call placeholder with a 3-call split withdrawal', () => {
      const result = applyWithdrawCalldata(
        buildTransaction(PLACEHOLDER_NESTED),
        { calls: SPLIT_FUNDED_NESTED ?? [] },
      );

      const expected = generateEIP7702BatchTransaction(
        FROM,
        SPLIT_FUNDED_NESTED ?? [],
      );
      expect(result?.nestedTransactions).toStrictEqual(SPLIT_FUNDED_NESTED);
      expect(result?.txParams.data).toBe(expected.data);
    });

    it('applies the gas limit of the encode over the older one', () => {
      const transaction = buildTransaction(
        PLACEHOLDER_NESTED,
      ) as TransactionMeta;
      transaction.txParams.gas = '0x5208';
      transaction.gasLimitNoBuffer = '0x5208';

      const result = applyWithdrawCalldata(transaction, {
        calls: SPLIT_FUNDED_NESTED ?? [],
        gas: '0x7a120',
      });

      expect(result?.txParams.gas).toBe('0x7a120');
      expect(result?.gasLimitNoBuffer).toBeUndefined();
    });

    it('does not mutate the source transaction', () => {
      const transaction = buildTransaction(PLACEHOLDER_NESTED);

      applyWithdrawCalldata(transaction, update);

      expect(transaction.nestedTransactions?.[0].data).toBe('0x');
    });

    it('returns null when there is no transaction', () => {
      expect(applyWithdrawCalldata(undefined, update)).toBeNull();
    });

    it('returns null when the update has fewer than two calls', () => {
      expect(
        applyWithdrawCalldata(buildTransaction(PLACEHOLDER_NESTED), {
          calls: [],
        }),
      ).toBeNull();
    });

    it('returns null when the update is not funded', () => {
      expect(
        applyWithdrawCalldata(buildTransaction(PLACEHOLDER_NESTED), {
          calls: [
            { to: TELLER_ADDRESS, data: WITHDRAW_DATA },
            { to: MUSD_ADDRESS, data: ZERO_TRANSFER_DATA },
          ],
        }),
      ).toBeNull();
    });
  });
});
