import {
  generateEIP7702BatchTransaction,
  TransactionMeta,
  TransactionType,
} from '@metamask/transaction-controller';
import type { CaipAssetType } from '@metamask/utils';
import type { Hex } from '@metamask/byte-utils';
import { renderHook } from '@testing-library/react';

import { submitRequestToBackground } from '../../../../store/background-connection';
import {
  clearLastMoneyAccountWithdrawAmount,
  getLastMoneyAccountWithdrawAmount,
  updateMoneyAccountWithdrawAmount,
} from '../../../../store/controller-actions/transaction-pay-controller';
import { useDispatch } from '../../../../store/hooks';
import { createMockInternalAccounts } from '../../../../../test/data/mock-accounts';
import { useMoneyAccountWithdrawConfirm } from './useMoneyAccountWithdrawConfirm';

jest.mock('../../../../store/background-connection', () => ({
  submitRequestToBackground: jest.fn(() => Promise.resolve()),
}));
jest.mock(
  '../../../../store/controller-actions/transaction-pay-controller',
  () => ({
    clearLastMoneyAccountWithdrawAmount: jest.fn(),
    getLastMoneyAccountWithdrawAmount: jest.fn(),
    updateMoneyAccountWithdrawAmount: jest.fn(),
  }),
);
jest.mock('../../../../store/hooks', () => ({ useDispatch: jest.fn() }));

const FROM = '0x0dcd5d886577d5081b0c52e242ef29e70be3e7bc' as Hex;
const CHAIN_ID = '0x8f' as Hex;
const TELLER_ADDRESS = '0x1111111111111111111111111111111111111111' as Hex;
const PREMIUM_TELLER_ADDRESS =
  '0x5555555555555555555555555555555555555555' as Hex;
const TRANSFER_TARGET = '0x2222222222222222222222222222222222222222' as Hex;
const MUSD_ADDRESS = '0x3333333333333333333333333333333333333333' as Hex;
const OVERRIDE_ADDRESS = '0x4444444444444444444444444444444444444444' as Hex;
const WITHDRAW_DATA = '0x1234567890abcdef1234567890abcdef12345678' as Hex;
const PREMIUM_WITHDRAW_DATA =
  '0xabcdef1234567890abcdef1234567890abcdef12' as Hex;
const PLACEHOLDER_DATA = '0xemptyexecute';
const FUNDED_TRANSFER_DATA =
  '0xa9059cbb0000000000000000000000002222222222222222222222222222222222222222000000000000000000000000000000000000000000000000000000000000c350' as Hex;
const OVERRIDE_TRANSFER_DATA =
  '0xa9059cbb0000000000000000000000004444444444444444444444444444444444444444000000000000000000000000000000000000000000000000000000000000c350' as Hex;
const MONEY_ACCOUNT_TRANSFER_DATA =
  '0xa9059cbb0000000000000000000000000dcd5d886577d5081b0c52e242ef29e70be3e7bc000000000000000000000000000000000000000000000000000000000000c350' as Hex;
const ZERO_TRANSFER_DATA =
  '0xa9059cbb00000000000000000000000022222222222222222222222222222222222222220000000000000000000000000000000000000000000000000000000000000000' as Hex;
const TRANSACTION_ID = 'tx-1';
const TRANSFER_TARGET_ACCOUNT_ID = 'transfer-target-account';
const OVERRIDE_ACCOUNT_ID = 'override-account';

const ACCOUNTS_MOCK = createMockInternalAccounts([
  { id: TRANSFER_TARGET_ACCOUNT_ID, address: TRANSFER_TARGET },
  { id: OVERRIDE_ACCOUNT_ID, address: OVERRIDE_ADDRESS },
]);

const PLACEHOLDER_NESTED = [
  { to: TELLER_ADDRESS, data: '0x' as Hex },
  { to: MUSD_ADDRESS, data: '0x' as Hex },
] as TransactionMeta['nestedTransactions'];

function buildFundedNested(
  transferData: Hex,
): NonNullable<TransactionMeta['nestedTransactions']> {
  return [
    {
      to: TELLER_ADDRESS,
      data: WITHDRAW_DATA,
      value: '0x0' as Hex,
      type: TransactionType.moneyAccountWithdraw,
    },
    {
      to: MUSD_ADDRESS,
      data: transferData,
      value: '0x0' as Hex,
      type: TransactionType.tokenMethodTransfer,
    },
  ];
}

const FUNDED_NESTED = buildFundedNested(FUNDED_TRANSFER_DATA);
const OVERRIDE_FUNDED_NESTED = buildFundedNested(OVERRIDE_TRANSFER_DATA);
const MONEY_ACCOUNT_FUNDED_NESTED = buildFundedNested(
  MONEY_ACCOUNT_TRANSFER_DATA,
);
const SPLIT_FUNDED_NESTED: NonNullable<TransactionMeta['nestedTransactions']> =
  [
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
  ];

type PayData = Record<
  string,
  { accountOverride?: string; paymentToken?: { assetId: CaipAssetType } }
>;

const QUOTED_PAYMENT_TOKEN = {
  assetId:
    'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48' as CaipAssetType,
};

const DIRECT_PAYMENT_TOKEN = {
  assetId: `eip155:143/erc20:${MUSD_ADDRESS}` as CaipAssetType,
};

function buildPayData(data: PayData[string]): PayData {
  return { [TRANSACTION_ID]: data };
}

const FUNDED_UPDATE = {
  calls: FUNDED_NESTED,
};

function buildTransaction(
  nestedTransactions?: TransactionMeta['nestedTransactions'],
): TransactionMeta {
  return {
    id: TRANSACTION_ID,
    type: TransactionType.batch,
    chainId: CHAIN_ID,
    txParams: { from: FROM, to: FROM, data: PLACEHOLDER_DATA },
    nestedTransactions,
  } as unknown as TransactionMeta;
}

const mockUseDispatch = jest.mocked(useDispatch);
const mockGetLastMoneyAccountWithdrawAmount = jest.mocked(
  getLastMoneyAccountWithdrawAmount,
);
const mockUpdateMoneyAccountWithdrawAmount = jest.mocked(
  updateMoneyAccountWithdrawAmount,
);
const mockSubmitRequestToBackground = jest.mocked(submitRequestToBackground);

/**
 * Builds a dispatch that resolves thunks against a fake transaction
 * controller state.
 *
 * @param storeTransactions - Transactions the store should hold, in order.
 * Each call to the thunk reads the next entry, so later reads can observe a
 * background write.
 * @param transactionData - Pay controller data keyed by transaction id.
 * @returns A jest mock behaving like `useDispatch()`'s return value.
 */
function buildDispatch(
  storeTransactions: (TransactionMeta | undefined)[],
  transactionData: Record<string, unknown> = {},
) {
  let callIndex = 0;
  return jest.fn((thunk: unknown) => {
    if (typeof thunk !== 'function') {
      return thunk;
    }
    const transactions = [
      storeTransactions[Math.min(callIndex, storeTransactions.length - 1)],
    ].filter(Boolean);
    callIndex += 1;
    return (thunk as (dispatch: unknown, getState: () => unknown) => unknown)(
      jest.fn(),
      () => ({
        metamask: {
          transactions,
          transactionData,
          internalAccounts: { accounts: ACCOUNTS_MOCK },
        },
      }),
    );
  });
}

function runHook() {
  const { result } = renderHook(() => useMoneyAccountWithdrawConfirm());
  return result.current;
}

describe('useMoneyAccountWithdrawConfirm', () => {
  let consoleErrorSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.resetAllMocks();
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {
      // Suppress the expected refusal logs.
    });
    mockUseDispatch.mockReturnValue(buildDispatch([undefined]) as never);
    mockGetLastMoneyAccountWithdrawAmount.mockReturnValue(undefined);
    mockUpdateMoneyAccountWithdrawAmount.mockResolvedValue(false);
    mockSubmitRequestToBackground.mockResolvedValue(undefined);
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it('rebuilds the parent execute from funded nested calls without re-encoding when the amount matches', async () => {
    // FUNDED_TRANSFER_DATA encodes 50000 raw = 0.05 mUSD.
    mockGetLastMoneyAccountWithdrawAmount.mockReturnValue('0.05');
    const transaction = buildTransaction(FUNDED_NESTED);
    const { prepareWithdrawTransaction } = runHook();

    const result = await prepareWithdrawTransaction(transaction);

    const expected = generateEIP7702BatchTransaction(FROM, FUNDED_NESTED ?? []);
    expect(result?.type).toBe(TransactionType.moneyAccountWithdraw);
    expect(result?.txParams.data).toBe(expected.data);
    expect(result?.txParams.to).toBe(expected.to ?? FROM);
    expect(mockUpdateMoneyAccountWithdrawAmount).not.toHaveBeenCalled();
  });

  it('persists the rebuilt transaction before approve', async () => {
    mockGetLastMoneyAccountWithdrawAmount.mockReturnValue('0.05');
    const { prepareWithdrawTransaction } = runHook();

    await prepareWithdrawTransaction(buildTransaction(FUNDED_NESTED));

    expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
      'TransactionController:updateTransaction',
      [
        expect.objectContaining({ id: TRANSACTION_ID }),
        'Prepared Money Account withdrawal for approval',
      ],
    );
  });

  it('prefers the funded transaction held in the store when the amount matches', async () => {
    mockGetLastMoneyAccountWithdrawAmount.mockReturnValue('0.05');
    mockUseDispatch.mockReturnValue(
      buildDispatch([buildTransaction(FUNDED_NESTED)]) as never,
    );
    const { prepareWithdrawTransaction } = runHook();

    const result = await prepareWithdrawTransaction(
      buildTransaction(PLACEHOLDER_NESTED),
    );

    expect(result?.nestedTransactions?.[1].data).toBe(FUNDED_TRANSFER_DATA);
    expect(mockUpdateMoneyAccountWithdrawAmount).not.toHaveBeenCalled();
  });

  it('re-encodes when funded nested calldata does not match the typed amount', async () => {
    // Store still holds 0.05 while the footer enabled Send for 0.10.
    mockGetLastMoneyAccountWithdrawAmount.mockReturnValue('0.10');
    mockUpdateMoneyAccountWithdrawAmount.mockResolvedValue(FUNDED_UPDATE);
    const { prepareWithdrawTransaction } = runHook();

    const result = await prepareWithdrawTransaction(
      buildTransaction(FUNDED_NESTED),
    );

    expect(mockUpdateMoneyAccountWithdrawAmount).toHaveBeenCalledWith(
      TRANSACTION_ID,
      '0.10',
      undefined,
    );
    expect(result?.nestedTransactions?.[1].data).toBe(FUNDED_TRANSFER_DATA);
  });

  it('re-encodes when the funded transfer does not pay the current recipient', async () => {
    // The batch pays TRANSFER_TARGET while the user switched the recipient.
    mockUseDispatch.mockReturnValue(
      buildDispatch(
        [buildTransaction(FUNDED_NESTED)],
        buildPayData({ accountOverride: OVERRIDE_ACCOUNT_ID }),
      ) as never,
    );
    mockGetLastMoneyAccountWithdrawAmount.mockReturnValue('0.05');
    mockUpdateMoneyAccountWithdrawAmount.mockResolvedValue({
      calls: OVERRIDE_FUNDED_NESTED,
    });
    const { prepareWithdrawTransaction } = runHook();

    const result = await prepareWithdrawTransaction(
      buildTransaction(FUNDED_NESTED),
    );

    expect(mockUpdateMoneyAccountWithdrawAmount).toHaveBeenCalledWith(
      TRANSACTION_ID,
      '0.05',
      OVERRIDE_ADDRESS,
    );
    expect(result?.nestedTransactions?.[1].data).toBe(OVERRIDE_TRANSFER_DATA);
  });

  it('reuses funded calldata that already pays the current recipient', async () => {
    mockUseDispatch.mockReturnValue(
      buildDispatch(
        [undefined],
        buildPayData({ accountOverride: TRANSFER_TARGET_ACCOUNT_ID }),
      ) as never,
    );
    mockGetLastMoneyAccountWithdrawAmount.mockReturnValue('0.05');
    const { prepareWithdrawTransaction } = runHook();

    const result = await prepareWithdrawTransaction(
      buildTransaction(FUNDED_NESTED),
    );

    expect(result?.nestedTransactions?.[1].data).toBe(FUNDED_TRANSFER_DATA);
    expect(mockUpdateMoneyAccountWithdrawAmount).not.toHaveBeenCalled();
  });

  it('reuses a direct mUSD withdrawal that pays the recipient', async () => {
    mockUseDispatch.mockReturnValue(
      buildDispatch(
        [undefined],
        buildPayData({
          accountOverride: TRANSFER_TARGET_ACCOUNT_ID,
          paymentToken: DIRECT_PAYMENT_TOKEN,
        }),
      ) as never,
    );
    mockGetLastMoneyAccountWithdrawAmount.mockReturnValue('0.05');
    const { prepareWithdrawTransaction } = runHook();

    const result = await prepareWithdrawTransaction(
      buildTransaction(FUNDED_NESTED),
    );

    expect(result?.nestedTransactions?.[1].data).toBe(FUNDED_TRANSFER_DATA);
    expect(mockUpdateMoneyAccountWithdrawAmount).not.toHaveBeenCalled();
  });

  it('reuses a quoted withdrawal whose transfer keeps the mUSD on the money account', async () => {
    mockUseDispatch.mockReturnValue(
      buildDispatch(
        [undefined],
        buildPayData({
          accountOverride: OVERRIDE_ACCOUNT_ID,
          paymentToken: QUOTED_PAYMENT_TOKEN,
        }),
      ) as never,
    );
    mockGetLastMoneyAccountWithdrawAmount.mockReturnValue('0.05');
    const { prepareWithdrawTransaction } = runHook();

    const result = await prepareWithdrawTransaction(
      buildTransaction(MONEY_ACCOUNT_FUNDED_NESTED),
    );

    expect(result?.nestedTransactions?.[1].data).toBe(
      MONEY_ACCOUNT_TRANSFER_DATA,
    );
    expect(mockUpdateMoneyAccountWithdrawAmount).not.toHaveBeenCalled();
  });

  it('re-encodes a quoted withdrawal whose transfer still pays the recipient', async () => {
    mockUseDispatch.mockReturnValue(
      buildDispatch(
        [buildTransaction(FUNDED_NESTED)],
        buildPayData({
          accountOverride: TRANSFER_TARGET_ACCOUNT_ID,
          paymentToken: QUOTED_PAYMENT_TOKEN,
        }),
      ) as never,
    );
    mockGetLastMoneyAccountWithdrawAmount.mockReturnValue('0.05');
    mockUpdateMoneyAccountWithdrawAmount.mockResolvedValue({
      calls: MONEY_ACCOUNT_FUNDED_NESTED,
    });
    const { prepareWithdrawTransaction } = runHook();

    const result = await prepareWithdrawTransaction(
      buildTransaction(FUNDED_NESTED),
    );

    expect(mockUpdateMoneyAccountWithdrawAmount).toHaveBeenCalledWith(
      TRANSACTION_ID,
      '0.05',
      TRANSFER_TARGET,
    );
    expect(result?.nestedTransactions?.[1].data).toBe(
      MONEY_ACCOUNT_TRANSFER_DATA,
    );
  });

  it('checks the recipient picked after the hook rendered', async () => {
    const payData = buildPayData({
      accountOverride: TRANSFER_TARGET_ACCOUNT_ID,
    });
    mockUseDispatch.mockReturnValue(
      buildDispatch(
        [buildTransaction(OVERRIDE_FUNDED_NESTED)],
        payData,
      ) as never,
    );
    mockGetLastMoneyAccountWithdrawAmount.mockReturnValue('0.05');
    const { prepareWithdrawTransaction } = runHook();
    payData[TRANSACTION_ID].accountOverride = OVERRIDE_ACCOUNT_ID;

    const result = await prepareWithdrawTransaction(
      buildTransaction(OVERRIDE_FUNDED_NESTED),
    );

    expect(result?.nestedTransactions?.[1].data).toBe(OVERRIDE_TRANSFER_DATA);
    expect(mockUpdateMoneyAccountWithdrawAmount).not.toHaveBeenCalled();
  });

  it('re-encodes a quoted withdrawal that pays out before any recipient is set', async () => {
    mockUseDispatch.mockReturnValue(
      buildDispatch(
        [buildTransaction(FUNDED_NESTED)],
        buildPayData({ paymentToken: QUOTED_PAYMENT_TOKEN }),
      ) as never,
    );
    mockGetLastMoneyAccountWithdrawAmount.mockReturnValue('0.05');
    mockUpdateMoneyAccountWithdrawAmount.mockResolvedValue({
      calls: MONEY_ACCOUNT_FUNDED_NESTED,
    });
    const { prepareWithdrawTransaction } = runHook();

    const result = await prepareWithdrawTransaction(
      buildTransaction(FUNDED_NESTED),
    );

    expect(mockUpdateMoneyAccountWithdrawAmount).toHaveBeenCalledWith(
      TRANSACTION_ID,
      '0.05',
      undefined,
    );
    expect(result?.nestedTransactions?.[1].data).toBe(
      MONEY_ACCOUNT_TRANSFER_DATA,
    );
  });

  it('does not approve a quoted store batch that pays the recipient when the encode did not commit', async () => {
    mockUseDispatch.mockReturnValue(
      buildDispatch(
        [buildTransaction(FUNDED_NESTED)],
        buildPayData({
          accountOverride: TRANSFER_TARGET_ACCOUNT_ID,
          paymentToken: QUOTED_PAYMENT_TOKEN,
        }),
      ) as never,
    );
    mockGetLastMoneyAccountWithdrawAmount.mockReturnValue('0.05');
    mockUpdateMoneyAccountWithdrawAmount.mockResolvedValue(false);
    const { prepareWithdrawTransaction } = runHook();

    const result = await prepareWithdrawTransaction(buildTransaction());

    expect(result).toBeNull();
    expect(mockSubmitRequestToBackground).not.toHaveBeenCalled();
  });

  it('does not approve a stale funded store batch after a mismatched encode', async () => {
    mockUseDispatch.mockReturnValue(
      buildDispatch([undefined, buildTransaction(FUNDED_NESTED)]) as never,
    );
    mockGetLastMoneyAccountWithdrawAmount.mockReturnValue('0.10');
    mockUpdateMoneyAccountWithdrawAmount.mockResolvedValue(false);
    const { prepareWithdrawTransaction } = runHook();

    const result = await prepareWithdrawTransaction(buildTransaction());

    expect(result).toBeNull();
    expect(mockSubmitRequestToBackground).not.toHaveBeenCalled();
  });

  it('encodes the committed amount and patches the nested calldata', async () => {
    mockGetLastMoneyAccountWithdrawAmount.mockReturnValue('0.05');
    mockUpdateMoneyAccountWithdrawAmount.mockResolvedValue(FUNDED_UPDATE);
    const { prepareWithdrawTransaction } = runHook();

    const result = await prepareWithdrawTransaction(
      buildTransaction(PLACEHOLDER_NESTED),
    );

    expect(mockUpdateMoneyAccountWithdrawAmount).toHaveBeenCalledWith(
      TRANSACTION_ID,
      '0.05',
      undefined,
    );
    expect(result?.nestedTransactions?.[0].data).toBe(WITHDRAW_DATA);
    expect(result?.nestedTransactions?.[1].data).toBe(FUNDED_TRANSFER_DATA);
    expect(result?.txParams.data).not.toBe(PLACEHOLDER_DATA);
  });

  it('applies a 3-call split withdrawal returned by the encoder onto a 2-call placeholder', async () => {
    mockGetLastMoneyAccountWithdrawAmount.mockReturnValue('0.05');
    mockUpdateMoneyAccountWithdrawAmount.mockResolvedValue({
      calls: SPLIT_FUNDED_NESTED,
    });
    const { prepareWithdrawTransaction } = runHook();

    const result = await prepareWithdrawTransaction(
      buildTransaction(PLACEHOLDER_NESTED),
    );

    const expected = generateEIP7702BatchTransaction(FROM, SPLIT_FUNDED_NESTED);
    expect(result?.nestedTransactions).toStrictEqual(SPLIT_FUNDED_NESTED);
    expect(result?.txParams.data).toBe(expected.data);
  });

  it('reuses a 3-call split withdrawal when the last transfer matches the typed amount and target', async () => {
    mockGetLastMoneyAccountWithdrawAmount.mockReturnValue('0.05');
    const { prepareWithdrawTransaction } = runHook();

    const result = await prepareWithdrawTransaction(
      buildTransaction(SPLIT_FUNDED_NESTED),
    );

    expect(result?.nestedTransactions).toStrictEqual(SPLIT_FUNDED_NESTED);
    expect(mockUpdateMoneyAccountWithdrawAmount).not.toHaveBeenCalled();
  });

  it('passes the account override as the withdraw recipient', async () => {
    mockUseDispatch.mockReturnValue(
      buildDispatch(
        [undefined],
        buildPayData({ accountOverride: OVERRIDE_ACCOUNT_ID }),
      ) as never,
    );
    mockGetLastMoneyAccountWithdrawAmount.mockReturnValue('0.05');
    mockUpdateMoneyAccountWithdrawAmount.mockResolvedValue(FUNDED_UPDATE);
    const { prepareWithdrawTransaction } = runHook();

    await prepareWithdrawTransaction(buildTransaction(PLACEHOLDER_NESTED));

    expect(mockUpdateMoneyAccountWithdrawAmount).toHaveBeenCalledWith(
      TRANSACTION_ID,
      '0.05',
      OVERRIDE_ADDRESS,
    );
  });

  it('falls back to the store when the encoder result cannot be patched but amounts match', async () => {
    mockUseDispatch.mockReturnValue(
      buildDispatch([undefined, buildTransaction(FUNDED_NESTED)]) as never,
    );
    mockGetLastMoneyAccountWithdrawAmount.mockReturnValue('0.05');
    mockUpdateMoneyAccountWithdrawAmount.mockResolvedValue(false);
    const { prepareWithdrawTransaction } = runHook();

    const result = await prepareWithdrawTransaction(buildTransaction());

    expect(result?.nestedTransactions?.[1].data).toBe(FUNDED_TRANSFER_DATA);
  });

  it('returns null when no amount has been committed', async () => {
    const { prepareWithdrawTransaction } = runHook();

    const result = await prepareWithdrawTransaction(buildTransaction());

    expect(result).toBeNull();
    expect(mockUpdateMoneyAccountWithdrawAmount).not.toHaveBeenCalled();
  });

  it('returns null when the committed amount is zero', async () => {
    mockGetLastMoneyAccountWithdrawAmount.mockReturnValue('0');
    const { prepareWithdrawTransaction } = runHook();

    const result = await prepareWithdrawTransaction(buildTransaction());

    expect(result).toBeNull();
    expect(mockUpdateMoneyAccountWithdrawAmount).not.toHaveBeenCalled();
  });

  it('encodes again when a debounced typing update supersedes the first encode', async () => {
    mockGetLastMoneyAccountWithdrawAmount.mockReturnValue('0.05');
    mockUpdateMoneyAccountWithdrawAmount
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(FUNDED_UPDATE);
    const { prepareWithdrawTransaction } = runHook();

    const result = await prepareWithdrawTransaction(
      buildTransaction(PLACEHOLDER_NESTED),
    );

    expect(result?.nestedTransactions?.[1].data).toBe(FUNDED_TRANSFER_DATA);
  });

  it('does not retry or approve when the user changed the amount during encode', async () => {
    mockGetLastMoneyAccountWithdrawAmount
      .mockReturnValueOnce('0.05')
      .mockReturnValue('0.10');
    mockUpdateMoneyAccountWithdrawAmount.mockResolvedValue(false);
    const { prepareWithdrawTransaction } = runHook();

    const result = await prepareWithdrawTransaction(
      buildTransaction(PLACEHOLDER_NESTED),
    );

    expect(result).toBeNull();
    expect(mockUpdateMoneyAccountWithdrawAmount).toHaveBeenCalledTimes(1);
    expect(mockSubmitRequestToBackground).not.toHaveBeenCalled();
  });

  it('approves with the gas limit the encoder returned', async () => {
    mockGetLastMoneyAccountWithdrawAmount.mockReturnValue('0.05');
    mockUpdateMoneyAccountWithdrawAmount.mockResolvedValue({
      ...FUNDED_UPDATE,
      gas: '0x7a120',
    });
    const transaction = buildTransaction(PLACEHOLDER_NESTED);
    transaction.txParams.gas = '0x5208';
    transaction.gasLimitNoBuffer = '0x5000';
    const { prepareWithdrawTransaction } = runHook();

    const result = await prepareWithdrawTransaction(transaction);

    expect(result?.txParams.gas).toBe('0x7a120');
    expect(result?.gasLimitNoBuffer).toBeUndefined();
  });

  it('returns null when the encoder does not commit', async () => {
    mockGetLastMoneyAccountWithdrawAmount.mockReturnValue('0.05');
    mockUpdateMoneyAccountWithdrawAmount.mockResolvedValue(false);
    const { prepareWithdrawTransaction } = runHook();

    const result = await prepareWithdrawTransaction(buildTransaction());

    expect(result).toBeNull();
    expect(mockSubmitRequestToBackground).not.toHaveBeenCalled();
  });

  it('returns null for a zero-amount transfer even when the calldata is encoded', async () => {
    mockGetLastMoneyAccountWithdrawAmount.mockReturnValue('0.05');
    mockUpdateMoneyAccountWithdrawAmount.mockResolvedValue({
      calls: buildFundedNested(ZERO_TRANSFER_DATA),
    });
    const { prepareWithdrawTransaction } = runHook();

    const result = await prepareWithdrawTransaction(
      buildTransaction([
        { to: TELLER_ADDRESS, data: WITHDRAW_DATA },
        { to: MUSD_ADDRESS, data: ZERO_TRANSFER_DATA },
      ] as TransactionMeta['nestedTransactions']),
    );

    expect(result).toBeNull();
    expect(mockUpdateMoneyAccountWithdrawAmount).toHaveBeenCalledTimes(1);
  });

  it('returns null when the encoder returns unencoded nested calldata', async () => {
    mockGetLastMoneyAccountWithdrawAmount.mockReturnValue('0.05');
    mockUpdateMoneyAccountWithdrawAmount.mockResolvedValue({
      calls: [
        { to: TELLER_ADDRESS, data: '0x' },
        { to: MUSD_ADDRESS, data: '0x' },
      ],
    });
    const { prepareWithdrawTransaction } = runHook();

    const result = await prepareWithdrawTransaction(
      buildTransaction(PLACEHOLDER_NESTED),
    );

    expect(result).toBeNull();
  });

  it('rethrows when the encoder fails', async () => {
    mockGetLastMoneyAccountWithdrawAmount.mockReturnValue('0.05');
    mockUpdateMoneyAccountWithdrawAmount.mockRejectedValue(
      new Error('Update Amount: Money Account Withdrawal: missing vault'),
    );
    const { prepareWithdrawTransaction } = runHook();

    await expect(
      prepareWithdrawTransaction(buildTransaction(PLACEHOLDER_NESTED)),
    ).rejects.toThrow('Update Amount: Money Account Withdrawal: missing vault');
  });
});
