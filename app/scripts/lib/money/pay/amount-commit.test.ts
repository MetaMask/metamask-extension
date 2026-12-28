import type {
  NestedTransactionMetadata,
  TransactionMeta,
} from '@metamask/transaction-controller';
import {
  generateEIP7702BatchTransaction,
  TransactionStatus,
  TransactionType,
} from '@metamask/transaction-controller';
import type { Hex } from '@metamask/byte-utils';
import { BigNumber } from 'bignumber.js';
import {
  beginAmountCommit,
  clearAmountCommitIfCurrent,
  commitTransactionPayUpdates,
  commitWithdrawBatchCalls,
  parseMusdHumanAmount,
  toMusdAmountHex,
} from './amount-commit';
import {
  createMoneyPayMessengerMock,
  NETWORK_CLIENT_ID_MOCK,
} from './test-mocks';

const TRANSACTION_ID = 'amount-commit-tx';
const APPROVE_DATA = '0xaaa1' as Hex;
const DEPOSIT_DATA = '0xbbb2' as Hex;

function createTransaction(): TransactionMeta {
  return {
    id: TRANSACTION_ID,
    status: TransactionStatus.unapproved,
    txParams: {
      from: '0x4444444444444444444444444444444444444444',
      data: '0x',
    },
    nestedTransactions: [
      { to: '0x1111111111111111111111111111111111111111', value: '0x0' },
      { to: '0x2222222222222222222222222222222222222222', value: '0x0' },
    ],
    requiredAssets: [
      {
        address: '0x3333333333333333333333333333333333333333',
        amount: '0x0',
        standard: 'erc20',
      },
    ],
  } as unknown as TransactionMeta;
}

describe('parseMusdHumanAmount', () => {
  it('converts a whole mUSD amount into 6-decimal base units', () => {
    expect(parseMusdHumanAmount('1')).toBe(1_000_000n);
  });

  it('rounds fractional mUSD up to the next base unit by default', () => {
    expect(parseMusdHumanAmount('1.0000001')).toBe(1_000_001n);
  });

  it('rounds fractional mUSD down when ROUND_DOWN is requested', () => {
    expect(parseMusdHumanAmount('1.0000001', BigNumber.ROUND_DOWN)).toBe(
      1_000_000n,
    );
  });

  it('returns undefined for zero, negative, or non-numeric input', () => {
    expect(parseMusdHumanAmount('0')).toBeUndefined();
    expect(parseMusdHumanAmount('-1')).toBeUndefined();
    expect(parseMusdHumanAmount('not-a-number')).toBeUndefined();
  });
});

describe('toMusdAmountHex', () => {
  it('hex-encodes a base-unit amount', () => {
    expect(toMusdAmountHex(1_000_000n)).toBe('0xf4240');
  });
});

describe('commitTransactionPayUpdates', () => {
  it('writes nested calldata and requiredAssets onto the transaction', () => {
    const transaction = createTransaction();
    const updateTransactionMetadata = jest.fn();
    const { messenger } = createMoneyPayMessengerMock({
      handlers: {
        'TransactionController:getState': () => ({
          transactions: [transaction],
        }),
        'TransactionController:updateTransactionMetadata':
          updateTransactionMetadata,
      },
    });

    commitTransactionPayUpdates(
      messenger,
      TRANSACTION_ID,
      [
        { nestedTransactionIndex: 0, data: APPROVE_DATA },
        { nestedTransactionIndex: 1, data: DEPOSIT_DATA },
      ],
      '0xf4240',
    );

    expect(updateTransactionMetadata).toHaveBeenCalledWith({
      transactionId: TRANSACTION_ID,
      skipResimulate: true,
      callback: expect.any(Function),
    });
    const nextTransaction = createTransaction();
    const [{ callback }] = updateTransactionMetadata.mock.calls[0];
    callback(nextTransaction);
    expect(nextTransaction.nestedTransactions?.[0].data).toBe(APPROVE_DATA);
    expect(nextTransaction.nestedTransactions?.[1].data).toBe(DEPOSIT_DATA);
    expect(nextTransaction.txParams.data).not.toBe('0x');
    expect(nextTransaction.requiredAssets?.[0].amount).toBe('0xf4240');
    expect(transaction.requiredAssets?.[0]?.amount).toBe('0x0');
  });

  it('preserves the gas limit while clearing amount-derived metadata', () => {
    const transaction = createTransaction();
    transaction.txParams.gas = '0x5208';
    transaction.gasLimitNoBuffer = '0x6000';
    transaction.gasUsed = '0x5100';
    transaction.securityAlertResponse = {
      reason: 'stale',
      // eslint-disable-next-line @typescript-eslint/naming-convention
      result_type: 'Malicious',
    };
    transaction.simulationData = { tokenBalanceChanges: [] };
    transaction.simulationFails = { debug: {}, reason: 'stale' };
    transaction.revert = {
      gas: {} as never,
      simulation: {} as never,
    };
    const updateTransactionMetadata = jest.fn();
    const { messenger } = createMoneyPayMessengerMock({
      handlers: {
        'TransactionController:updateTransactionMetadata':
          updateTransactionMetadata,
      },
    });

    commitTransactionPayUpdates(messenger, TRANSACTION_ID, [
      { nestedTransactionIndex: 0, data: APPROVE_DATA },
    ]);

    const [{ callback }] = updateTransactionMetadata.mock.calls[0];
    callback(transaction);

    // Clearing the gas limit would make the next simulation run with Monad's
    // 150M default, which masks a pre-funding revert as a reserve balance
    // violation. Nothing re-estimates gas after this commit.
    expect(transaction.txParams.gas).toBe('0x5208');
    expect(transaction.gasLimitNoBuffer).toBe('0x6000');
    expect(transaction.gasUsed).toBeUndefined();
    expect(transaction.securityAlertResponse).toBeUndefined();
    expect(transaction.simulationData).toBeUndefined();
    expect(transaction.simulationFails).toBeUndefined();
    expect(transaction.revert).toBeUndefined();
  });

  it('preserves a receipt-backed revert while clearing stale data', () => {
    const transaction = createTransaction();
    transaction.revert = {
      gas: {} as never,
      simulation: {} as never,
      receipt: { status: '0x0' } as never,
    };
    const updateTransactionMetadata = jest.fn();
    const { messenger } = createMoneyPayMessengerMock({
      handlers: {
        'TransactionController:updateTransactionMetadata':
          updateTransactionMetadata,
      },
    });

    commitTransactionPayUpdates(messenger, TRANSACTION_ID, [
      { nestedTransactionIndex: 0, data: APPROVE_DATA },
    ]);

    const [{ callback }] = updateTransactionMetadata.mock.calls[0];
    callback(transaction);

    expect(transaction.revert).toStrictEqual({
      receipt: { status: '0x0' },
    });
  });
});

describe('commitWithdrawBatchCalls', () => {
  const WITHDRAW_CALL_BASE: NestedTransactionMetadata = {
    to: '0x1111111111111111111111111111111111111111',
    data: APPROVE_DATA,
    value: '0x0',
    type: TransactionType.moneyAccountWithdraw,
  };
  const WITHDRAW_CALL_PREMIUM: NestedTransactionMetadata = {
    to: '0x9999999999999999999999999999999999999999',
    data: '0xccc3',
    value: '0x0',
    type: TransactionType.moneyAccountWithdraw,
  };
  const TRANSFER_CALL: NestedTransactionMetadata = {
    to: '0x2222222222222222222222222222222222222222',
    data: DEPOSIT_DATA,
    value: '0x0',
    type: TransactionType.tokenMethodTransfer,
  };

  const SPLIT_CALLS = [
    WITHDRAW_CALL_BASE,
    WITHDRAW_CALL_PREMIUM,
    TRANSFER_CALL,
  ];

  function setup(
    estimateGas = jest.fn().mockResolvedValue({
      gas: '0x7a120',
      simulationFails: undefined,
    }),
  ) {
    const transaction = createTransaction();
    transaction.networkClientId = NETWORK_CLIENT_ID_MOCK;
    transaction.txParams.gas = '0x5208';
    transaction.gasLimitNoBuffer = '0x6000';
    const updateTransactionMetadata = jest.fn((options: unknown) => {
      const { callback } = options as {
        callback: (tx: TransactionMeta) => void;
      };
      callback(transaction);
    });
    const { messenger } = createMoneyPayMessengerMock({
      handlers: {
        'TransactionController:getState': () => ({
          transactions: [transaction],
        }),
        'TransactionController:estimateGasBuffered': estimateGas,
        'TransactionController:updateTransactionMetadata':
          updateTransactionMetadata,
      },
    });
    return {
      messenger,
      transaction,
      estimateGas,
      updateTransactionMetadata,
    };
  }

  it('replaces nested calls and regenerates parent data', async () => {
    const { messenger, transaction } = setup();

    const committed = await commitWithdrawBatchCalls(
      messenger,
      TRANSACTION_ID,
      SPLIT_CALLS,
      () => true,
    );

    const from = transaction.txParams.from as Hex;
    expect(committed).toBe(true);
    expect(transaction.nestedTransactions).toStrictEqual(SPLIT_CALLS);
    expect(transaction.txParams.data).toBe(
      generateEIP7702BatchTransaction(from, SPLIT_CALLS).data,
    );
  });

  it('stores the buffered estimate even when the call count is unchanged', async () => {
    const { messenger, transaction, estimateGas } = setup();

    await commitWithdrawBatchCalls(
      messenger,
      TRANSACTION_ID,
      [WITHDRAW_CALL_PREMIUM, TRANSFER_CALL],
      () => true,
    );

    const from = transaction.txParams.from as Hex;
    expect(estimateGas).toHaveBeenCalledWith(
      expect.objectContaining({
        from,
        to: from,
        data: generateEIP7702BatchTransaction(from, [
          WITHDRAW_CALL_PREMIUM,
          TRANSFER_CALL,
        ]).data,
      }),
      undefined,
      NETWORK_CLIENT_ID_MOCK,
    );
    expect(estimateGas.mock.calls[0][0].gas).toBeUndefined();
    expect(transaction.txParams.gas).toBe('0x7a120');
    expect(transaction.gasLimitNoBuffer).toBeUndefined();
  });

  it('keeps the gas limit and records simulationFails when the estimate reports a failure', async () => {
    const simulationFails = { reason: 'revert', debug: {} };
    const { messenger, transaction } = setup(
      jest.fn().mockResolvedValue({ gas: '0x4b1ee00', simulationFails }),
    );

    await commitWithdrawBatchCalls(
      messenger,
      TRANSACTION_ID,
      SPLIT_CALLS,
      () => true,
    );

    expect(transaction.txParams.gas).toBe('0x5208');
    expect(transaction.gasLimitNoBuffer).toBe('0x6000');
    expect(transaction.simulationFails).toStrictEqual(simulationFails);
  });

  it('commits the calls and keeps the gas limit when the estimate rejects', async () => {
    const { messenger, transaction } = setup(
      jest.fn().mockRejectedValue(new Error('RPC error')),
    );

    const committed = await commitWithdrawBatchCalls(
      messenger,
      TRANSACTION_ID,
      SPLIT_CALLS,
      () => true,
    );

    expect(committed).toBe(true);
    expect(transaction.nestedTransactions).toStrictEqual(SPLIT_CALLS);
    expect(transaction.txParams.gas).toBe('0x5208');
    expect(transaction.gasLimitNoBuffer).toBe('0x6000');
  });

  it('skips committing when superseded while the estimate is in flight', async () => {
    const { messenger, estimateGas, updateTransactionMetadata } = setup();
    let isCurrent = true;
    estimateGas.mockImplementation(async () => {
      isCurrent = false;
      return { gas: '0x7a120' };
    });

    const committed = await commitWithdrawBatchCalls(
      messenger,
      TRANSACTION_ID,
      SPLIT_CALLS,
      () => isCurrent,
    );

    expect(committed).toBe(false);
    expect(updateTransactionMetadata).not.toHaveBeenCalled();
  });

  it('skips committing when approved while the estimate is in flight', async () => {
    const { messenger, transaction, estimateGas, updateTransactionMetadata } =
      setup();
    estimateGas.mockImplementation(async () => {
      transaction.status = TransactionStatus.approved;
      return { gas: '0x7a120' };
    });

    const committed = await commitWithdrawBatchCalls(
      messenger,
      TRANSACTION_ID,
      SPLIT_CALLS,
      () => true,
    );

    expect(committed).toBe(false);
    expect(updateTransactionMetadata).not.toHaveBeenCalled();
  });
});

describe('beginAmountCommit', () => {
  it('keeps a superseded intent stale after the newer intent is cleared', () => {
    const first = beginAmountCommit(TRANSACTION_ID);
    const second = beginAmountCommit(TRANSACTION_ID);
    clearAmountCommitIfCurrent(TRANSACTION_ID, second);
    const third = beginAmountCommit(TRANSACTION_ID);

    expect(first()).toBe(false);
    expect(third()).toBe(true);
  });
});
