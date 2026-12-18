import type { TransactionMeta } from '@metamask/transaction-controller';
import { act } from '@testing-library/react';
import { genUnapprovedContractInteractionConfirmation } from '../../../../../test/data/confirmations/contract-interaction';
import { getMockConfirmStateForTransaction } from '../../../../../test/data/confirmations/helper';
import { renderHookWithConfirmContextProvider } from '../../../../../test/lib/confirmations/render-helpers';
import { updateEditableParams } from '../../../../store/actions';
import { updateAtomicBatchData } from '../../../../store/controller-actions/transaction-controller';
import {
  updateMoneyAccountDepositAmount,
  updateMoneyAccountWithdrawAmount,
} from '../../../../store/controller-actions/transaction-pay-controller';
import * as useTransactionPayDataModule from '../pay/useTransactionPayData';
import * as useGetTokenStandardAndDetailsModule from '../useGetTokenStandardAndDetails';
import * as transactionPayUtils from '../../utils/transaction-pay';
import { useTransactionAccountOverride } from './useTransactionAccountOverride';
import { useUpdateTokenAmount } from './useUpdateTokenAmount';

jest.mock('../../../../store/actions', () => ({
  ...jest.requireActual('../../../../store/actions'),
  updateEditableParams: jest.fn(() => () => Promise.resolve()),
}));

jest.mock(
  '../../../../store/controller-actions/transaction-controller',
  () => ({
    ...jest.requireActual(
      '../../../../store/controller-actions/transaction-controller',
    ),
    updateAtomicBatchData: jest.fn(),
  }),
);

jest.mock(
  '../../../../store/controller-actions/transaction-pay-controller',
  () => ({
    ...jest.requireActual(
      '../../../../store/controller-actions/transaction-pay-controller',
    ),
    updateMoneyAccountDepositAmount: jest.fn(),
    updateMoneyAccountWithdrawAmount: jest.fn(),
  }),
);

jest.mock('../pay/useTransactionPayData');
jest.mock('../useGetTokenStandardAndDetails');
jest.mock('../../utils/transaction-pay');
jest.mock('./useTransactionAccountOverride');

const MOCK_RECIPIENT = '0x1234567890123456789012345678901234567890';
const MOCK_TOKEN_ADDRESS = '0xabcdef0123456789abcdef0123456789abcdef01';
const MOCK_DECIMALS = 18;

const MOCK_TRANSFER_DATA = `0xa9059cbb000000000000000000000000${MOCK_RECIPIENT.slice(2)}0000000000000000000000000000000000000000000000000de0b6b3a7640000`;

function createMockTransactionMeta(
  overrides: Partial<TransactionMeta> = {},
): TransactionMeta {
  return {
    ...genUnapprovedContractInteractionConfirmation(),
    txParams: {
      ...(genUnapprovedContractInteractionConfirmation() as TransactionMeta)
        .txParams,
      to: MOCK_TOKEN_ADDRESS,
      data: MOCK_TRANSFER_DATA,
    },
    ...overrides,
  } as TransactionMeta;
}

function runHook({
  transactionMeta = createMockTransactionMeta(),
  tokenTransferData = {
    data: MOCK_TRANSFER_DATA,
    to: MOCK_TOKEN_ADDRESS,
    index: undefined as number | undefined,
  },
  requiredTokens = [{ decimals: MOCK_DECIMALS, skipIfBalance: false }],
  tokenDetailsDecimals,
  disablePay = false,
}: {
  transactionMeta?: TransactionMeta;
  tokenTransferData?: {
    data: string | undefined;
    to: string | undefined;
    index: number | undefined;
  };
  requiredTokens?: { decimals: number; skipIfBalance?: boolean }[];
  tokenDetailsDecimals?: number;
  disablePay?: boolean;
} = {}) {
  jest
    .mocked(transactionPayUtils.getTokenTransferData)
    .mockReturnValue(
      tokenTransferData as ReturnType<
        typeof transactionPayUtils.getTokenTransferData
      >,
    );
  jest
    .mocked(useTransactionPayDataModule.useTransactionPayRequiredTokens)
    .mockReturnValue(
      requiredTokens as ReturnType<
        typeof useTransactionPayDataModule.useTransactionPayRequiredTokens
      >,
    );
  jest
    .mocked(useTransactionPayDataModule.useTransactionPayPrimaryRequiredToken)
    .mockReturnValue(
      requiredTokens.find((t) => !t.skipIfBalance) as unknown as ReturnType<
        typeof useTransactionPayDataModule.useTransactionPayPrimaryRequiredToken
      >,
    );
  jest
    .mocked(useGetTokenStandardAndDetailsModule.useGetTokenStandardAndDetails)
    .mockReturnValue({
      decimalsNumber: tokenDetailsDecimals,
    } as ReturnType<
      typeof useGetTokenStandardAndDetailsModule.useGetTokenStandardAndDetails
    >);

  const state = getMockConfirmStateForTransaction(transactionMeta);

  return renderHookWithConfirmContextProvider(
    () => useUpdateTokenAmount({ disablePay }),
    state,
  );
}

describe('useUpdateTokenAmount', () => {
  const updateEditableParamsMock = jest.mocked(updateEditableParams);
  const updateAtomicBatchDataMock = jest.mocked(updateAtomicBatchData);
  const useTransactionAccountOverrideMock = jest.mocked(
    useTransactionAccountOverride,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    updateAtomicBatchDataMock.mockResolvedValue('0x1');
    updateEditableParamsMock.mockReturnValue((() =>
      Promise.resolve()) as never);
    useTransactionAccountOverrideMock.mockReturnValue(undefined);
  });

  describe('updateTokenAmount', () => {
    it('dispatches the money deposit commit path for a money account deposit batch', async () => {
      const updateMoneyAmountMock = jest
        .mocked(updateMoneyAccountDepositAmount)
        .mockResolvedValue(true);

      const transactionMeta = createMockTransactionMeta({
        nestedTransactions: [
          { to: MOCK_TOKEN_ADDRESS, type: 'tokenMethodApprove' },
          { to: MOCK_RECIPIENT, type: 'moneyAccountDeposit' },
        ],
      } as unknown as Partial<TransactionMeta>);

      const { result } = runHook({
        transactionMeta,
        // The placeholder batch has no transfer calldata to parse.
        tokenTransferData: {
          data: undefined,
          to: undefined,
          index: undefined,
        },
      });

      await act(async () => {
        result.current.updateTokenAmount('1.5');
      });

      expect(updateMoneyAmountMock).toHaveBeenCalledWith(
        transactionMeta.id,
        '1.5',
      );
      expect(updateAtomicBatchDataMock).not.toHaveBeenCalled();
      expect(updateEditableParamsMock).not.toHaveBeenCalled();
    });

    it('dispatches the withdrawal commit path for a money account withdrawal batch', async () => {
      const updateWithdrawAmountMock = jest
        .mocked(updateMoneyAccountWithdrawAmount)
        .mockResolvedValue(false);

      const transactionMeta = createMockTransactionMeta({
        nestedTransactions: [
          { to: MOCK_TOKEN_ADDRESS, type: 'moneyAccountWithdraw' },
          { to: MOCK_RECIPIENT, type: 'transfer' },
        ],
      } as unknown as Partial<TransactionMeta>);

      const { result } = runHook({
        transactionMeta,
        tokenTransferData: {
          data: undefined,
          to: undefined,
          index: undefined,
        },
      });

      await act(async () => {
        result.current.updateTokenAmount('2');
      });

      expect(updateWithdrawAmountMock).toHaveBeenCalledWith(
        transactionMeta.id,
        '2',
        undefined,
      );
      expect(updateAtomicBatchDataMock).not.toHaveBeenCalled();
      expect(updateEditableParamsMock).not.toHaveBeenCalled();
    });

    it('passes the account override as the withdraw recipient', async () => {
      const accountOverride =
        '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as const;
      useTransactionAccountOverrideMock.mockReturnValue(accountOverride);

      const updateWithdrawAmountMock = jest
        .mocked(updateMoneyAccountWithdrawAmount)
        .mockResolvedValue(false);

      const transactionMeta = createMockTransactionMeta({
        nestedTransactions: [
          { to: MOCK_TOKEN_ADDRESS, type: 'moneyAccountWithdraw' },
          { to: MOCK_RECIPIENT, type: 'transfer' },
        ],
      } as unknown as Partial<TransactionMeta>);

      const { result } = runHook({
        transactionMeta,
        tokenTransferData: {
          data: undefined,
          to: undefined,
          index: undefined,
        },
      });

      // The commit promise settles in a microtask, and its `finally` clears the
      // pending flag, so the state update must be flushed inside `act`.
      await act(async () => {
        result.current.updateTokenAmount('2');
      });

      expect(updateWithdrawAmountMock).toHaveBeenCalledWith(
        transactionMeta.id,
        '2',
        accountOverride,
      );
    });

    it('does nothing when data is undefined', () => {
      const { result } = runHook({
        tokenTransferData: {
          data: undefined,
          to: MOCK_TOKEN_ADDRESS,
          index: undefined,
        },
      });

      act(() => {
        result.current.updateTokenAmount('100');
      });

      expect(updateEditableParamsMock).not.toHaveBeenCalled();
      expect(updateAtomicBatchDataMock).not.toHaveBeenCalled();
    });

    it('does nothing when to is undefined', () => {
      const { result } = runHook({
        tokenTransferData: {
          data: MOCK_TRANSFER_DATA,
          to: undefined,
          index: undefined,
        },
      });

      act(() => {
        result.current.updateTokenAmount('100');
      });

      expect(updateEditableParamsMock).not.toHaveBeenCalled();
      expect(updateAtomicBatchDataMock).not.toHaveBeenCalled();
    });

    it('does nothing when new amount equals current amount', () => {
      const { result } = runHook();

      act(() => {
        result.current.updateTokenAmount('1');
      });

      expect(updateEditableParamsMock).not.toHaveBeenCalled();
      expect(updateAtomicBatchDataMock).not.toHaveBeenCalled();
    });

    it('dispatches updateEditableParams for standard transactions', () => {
      const transactionMeta = createMockTransactionMeta();
      const { result } = runHook({ transactionMeta });

      act(() => {
        result.current.updateTokenAmount('2');
      });

      expect(updateEditableParamsMock).toHaveBeenCalledTimes(1);
      expect(updateEditableParamsMock).toHaveBeenCalledWith(
        transactionMeta.id,
        expect.objectContaining({
          data: expect.stringMatching(/^0xa9059cbb/u),
        }),
      );
    });

    it('calls updateAtomicBatchData for nested transactions', () => {
      const transactionMeta = createMockTransactionMeta();
      const nestedCallIndex = 0;

      const { result } = runHook({
        transactionMeta,
        tokenTransferData: {
          data: MOCK_TRANSFER_DATA,
          to: MOCK_TOKEN_ADDRESS,
          index: nestedCallIndex,
        },
      });

      act(() => {
        result.current.updateTokenAmount('2');
      });

      expect(updateAtomicBatchDataMock).toHaveBeenCalledTimes(1);
      expect(updateAtomicBatchDataMock).toHaveBeenCalledWith({
        transactionId: transactionMeta.id,
        transactionIndex: nestedCallIndex,
        transactionData: expect.stringMatching(/^0xa9059cbb/u),
      });
      expect(updateEditableParamsMock).not.toHaveBeenCalled();
    });

    it('encodes the new amount correctly with 18 decimals', () => {
      const transactionMeta = createMockTransactionMeta();
      const { result } = runHook({
        transactionMeta,
        requiredTokens: [{ decimals: 18, skipIfBalance: false }],
      });

      act(() => {
        result.current.updateTokenAmount('2');
      });

      const calledData = updateEditableParamsMock.mock.calls[0][1]
        .data as string;
      expect(calledData).toContain('1bc16d674ec80000');
    });

    it('does nothing when no primary required token resolves decimals', () => {
      const transactionMeta = createMockTransactionMeta();
      const { result } = runHook({
        transactionMeta,
        requiredTokens: [],
      });

      act(() => {
        result.current.updateTokenAmount('2');
      });

      expect(updateEditableParamsMock).not.toHaveBeenCalled();
      expect(updateAtomicBatchDataMock).not.toHaveBeenCalled();
    });

    it('does nothing when only skipIfBalance required tokens are present and token details do not resolve decimals', () => {
      const transactionMeta = createMockTransactionMeta();
      const { result } = runHook({
        transactionMeta,
        requiredTokens: [{ decimals: MOCK_DECIMALS, skipIfBalance: true }],
      });

      act(() => {
        result.current.updateTokenAmount('2');
      });

      expect(updateEditableParamsMock).not.toHaveBeenCalled();
      expect(updateAtomicBatchDataMock).not.toHaveBeenCalled();
    });

    it('falls back to token details decimals by transaction to and chainId when disablePay is true and primary required token is absent', () => {
      const transactionMeta = createMockTransactionMeta({ chainId: '0x66eee' });
      const { result } = runHook({
        transactionMeta,
        requiredTokens: [],
        tokenDetailsDecimals: 6,
        disablePay: true,
      });

      expect(
        useGetTokenStandardAndDetailsModule.useGetTokenStandardAndDetails,
      ).toHaveBeenCalledWith(MOCK_TOKEN_ADDRESS, '0x66eee');

      act(() => {
        result.current.updateTokenAmount('10');
      });

      expect(updateEditableParamsMock).toHaveBeenCalledTimes(1);
      const calledData = updateEditableParamsMock.mock.calls[0][1]
        .data as string;
      // 10 * 10^6 = 10_000_000 = 0x989680
      expect(calledData).toContain('989680');
    });

    it('applies a deferred amount update once fallback token decimals resolve when disablePay is true', () => {
      const transactionMeta = createMockTransactionMeta({ chainId: '0x66eee' });
      const { result, rerender } = runHook({
        transactionMeta,
        requiredTokens: [],
        tokenDetailsDecimals: undefined,
        disablePay: true,
      });

      act(() => {
        result.current.updateTokenAmount('10');
      });

      expect(updateEditableParamsMock).not.toHaveBeenCalled();

      jest
        .mocked(
          useGetTokenStandardAndDetailsModule.useGetTokenStandardAndDetails,
        )
        .mockReturnValue({
          decimalsNumber: 6,
        } as ReturnType<
          typeof useGetTokenStandardAndDetailsModule.useGetTokenStandardAndDetails
        >);

      act(() => {
        rerender();
      });

      expect(updateEditableParamsMock).toHaveBeenCalledTimes(1);
      const calledData = updateEditableParamsMock.mock.calls[0][1]
        .data as string;
      expect(calledData).toContain('989680');
    });

    it('skips fallback token details lookup and deferred replay when disablePay is false', () => {
      const transactionMeta = createMockTransactionMeta({ chainId: '0x66eee' });
      const { result, rerender } = runHook({
        transactionMeta,
        requiredTokens: [],
        tokenDetailsDecimals: undefined,
        disablePay: false,
      });

      expect(
        useGetTokenStandardAndDetailsModule.useGetTokenStandardAndDetails,
      ).toHaveBeenCalledWith(undefined, undefined);

      act(() => {
        result.current.updateTokenAmount('10');
      });

      jest
        .mocked(
          useTransactionPayDataModule.useTransactionPayPrimaryRequiredToken,
        )
        .mockReturnValue({
          address: MOCK_TOKEN_ADDRESS,
          allowUnderMinimum: false,
          amountFiat: '10',
          amountHuman: '10',
          amountRaw: '10000000',
          amountUsd: '10',
          balanceFiat: '100',
          balanceHuman: '100',
          balanceRaw: '100000000',
          balanceUsd: '100',
          chainId: '0x66eee',
          decimals: 6,
          skipIfBalance: false,
          symbol: 'USDC',
        });

      act(() => {
        rerender();
      });

      expect(updateEditableParamsMock).not.toHaveBeenCalled();
    });
  });

  describe('isUpdating', () => {
    it('returns false initially', () => {
      const { result } = runHook();

      expect(result.current.isUpdating).toBe(false);
    });
  });
});
