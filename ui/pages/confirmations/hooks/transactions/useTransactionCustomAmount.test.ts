/* eslint-disable @typescript-eslint/naming-convention */
import {
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import {
  PaymentOverride,
  type TransactionPayTotals,
} from '@metamask/transaction-pay-controller';
import { hexToNumber, type Hex } from '@metamask/byte-utils';
import { act } from '@testing-library/react';
import { genUnapprovedContractInteractionConfirmation } from '../../../../../test/data/confirmations/contract-interaction';
import { getMockConfirmStateForTransaction } from '../../../../../test/data/confirmations/helper';
import { renderHookWithConfirmContextProvider } from '../../../../../test/lib/confirmations/render-helpers';
import { useConfirmContext } from '../../context/confirm';
import { upsertTransactionUIMetricsFragment } from '../../../../store/actions';
import * as TransactionPayControllerActions from '../../../../store/controller-actions/transaction-pay-controller';
import * as useTokenFiatRatesModule from '../tokens/useTokenFiatRates';
import * as usePayWithNoFeeTokenModule from '../pay/usePayWithNoFeeToken';
import * as useTransactionPayDataModule from '../pay/useTransactionPayData';
import * as useTransactionPayTokenModule from '../pay/useTransactionPayToken';
import * as usePayTokenAccountBalanceModule from '../pay/usePayTokenAccountBalance';
import { useMoneyAccountWithdrawableFiat } from '../../../../hooks/money/useMoneyAccountWithdrawableFiat';
import { MUSD_TOKEN_ADDRESS } from '../../constants/musd';
import { useAccountTokensLoading } from '../send/useAccountTokensLoading';
import {
  useTransactionCustomAmount,
  MAX_LENGTH,
} from './useTransactionCustomAmount';
import { DepositPrefillStatus, useDepositPrefill } from './useDepositPrefill';
import * as useUpdateTokenAmountModule from './useUpdateTokenAmount';

jest.mock('../../../../store/controller-actions/transaction-pay-controller');
jest.mock('../tokens/useTokenFiatRates');
jest.mock('../pay/usePayWithNoFeeToken');
jest.mock('../pay/useTransactionPayData');
jest.mock('../pay/useTransactionPayToken');
jest.mock('../pay/usePayTokenAccountBalance');
jest.mock('../send/useAccountTokensLoading');
jest.mock('../../../../hooks/money/useMoneyAccountWithdrawableFiat', () => ({
  useMoneyAccountWithdrawableFiat: jest.fn(() => ({
    withdrawableFiatRaw: undefined,
  })),
}));
jest.mock('./useDepositPrefill');
jest.mock('./useUpdateTokenAmount');
jest.mock('../../../../store/actions', () => ({
  upsertTransactionUIMetricsFragment: jest.fn(),
}));

const useDepositPrefillMock = jest.mocked(useDepositPrefill);

/**
 * Builds a `useDepositPrefill` return value. Keeping one default shape
 * here means a new field on the hook only needs updating in one place.
 *
 * @param overrides - Fields to override on the default committed-prefill shape.
 * @returns The mocked deposit prefill result.
 */
function createDepositPrefillMock(
  overrides: Partial<ReturnType<typeof useDepositPrefill>> = {},
): ReturnType<typeof useDepositPrefill> {
  return {
    prefillAmount: undefined,
    percentage: undefined,
    isLimitCapped: false,
    isUncappedMaxPrefill: false,
    status: DepositPrefillStatus.Prefilled,
    ...overrides,
  };
}

const DISABLED_DEPOSIT_PREFILL = createDepositPrefillMock({
  status: DepositPrefillStatus.Disabled,
});

const MOCK_TRANSACTION_META =
  genUnapprovedContractInteractionConfirmation() as TransactionMeta;

function runHook({
  currency,
  disableUpdate = false,
  tokenFiatRate = 1,
  tokenFiatRateMusd,
  payTokenBalanceUsd = 100,
  payTokenBalanceRaw,
  livePayTokenBalanceRaw,
  payTokenDecimals = 6,
  payTokenAddress = '0xpaytoken',
  payTokenChainId = '0x1',
  balanceUsdOverride,
  isNoFeePayToken = true,
  isMaxAmount = false,
  isMaxAvailable = false,
  isQuotesLoading = false,
  requiredTokens = [],
  totals,
  updateTokenAmountMock = jest.fn(),
  prefillMaxOnLoad = false,
  transactionMeta = MOCK_TRANSACTION_META,
  depositPrefill = DISABLED_DEPOSIT_PREFILL,
  isAccountTokensLoading = false,
  paymentOverride,
  moneyAccountWithdrawableFiatRaw,
  remoteFeatureFlags,
}: {
  currency?: string;
  disableUpdate?: boolean;
  tokenFiatRate?: number;
  tokenFiatRateMusd?: number;
  payTokenBalanceUsd?: number;
  payTokenBalanceRaw?: string;
  /** Live funding-account raw; defaults to `payTokenBalanceRaw` when omitted. */
  livePayTokenBalanceRaw?: string;
  payTokenDecimals?: number;
  payTokenAddress?: string;
  payTokenChainId?: Hex;
  balanceUsdOverride?: number;
  isNoFeePayToken?: boolean;
  isMaxAmount?: boolean;
  isMaxAvailable?: boolean;
  isQuotesLoading?: boolean;
  requiredTokens?: { amountUsd?: string; skipIfBalance?: boolean }[];
  totals?: TransactionPayTotals;
  updateTokenAmountMock?: jest.Mock;
  prefillMaxOnLoad?: boolean;
  transactionMeta?: TransactionMeta;
  depositPrefill?: ReturnType<typeof useDepositPrefill>;
  isAccountTokensLoading?: boolean;
  paymentOverride?: PaymentOverride;
  moneyAccountWithdrawableFiatRaw?: string;
  remoteFeatureFlags?: Record<string, unknown>;
} = {}) {
  jest
    .mocked(useTokenFiatRatesModule.useTokenFiatRate)
    .mockImplementation((address) => {
      if (
        tokenFiatRateMusd !== undefined &&
        String(address).toLowerCase() === MUSD_TOKEN_ADDRESS.toLowerCase()
      ) {
        return tokenFiatRateMusd;
      }
      return tokenFiatRate;
    });
  jest
    .mocked(useTransactionPayDataModule.useTransactionPayIsMaxAmount)
    .mockReturnValue(isMaxAmount);
  jest
    .mocked(useTransactionPayDataModule.useIsTransactionPayLoading)
    .mockReturnValue(isQuotesLoading);
  jest
    .mocked(useTransactionPayDataModule.useTransactionPayTotals)
    .mockReturnValue(
      totals as ReturnType<
        typeof useTransactionPayDataModule.useTransactionPayTotals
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
    .mocked(useTransactionPayTokenModule.useTransactionPayToken)
    .mockReturnValue({
      payToken: {
        assetId: `eip155:${hexToNumber(payTokenChainId)}/erc20:${payTokenAddress}`,
        balanceUsd: String(payTokenBalanceUsd),
        balanceRaw: payTokenBalanceRaw,
        decimals: payTokenDecimals,
      } as ReturnType<
        typeof useTransactionPayTokenModule.useTransactionPayToken
      >['payToken'],
      setPayToken: jest.fn(),
      isNative: false,
    });
  jest.mocked(usePayWithNoFeeTokenModule.usePayWithNoFeeToken).mockReturnValue({
    isNoFeeToken: () => isNoFeePayToken,
    renderNoFeeTag: () => null,
  });
  jest
    .mocked(usePayTokenAccountBalanceModule.usePayTokenAccountBalance)
    .mockReturnValue({
      balanceUsd: String(payTokenBalanceUsd),
      balanceRaw: livePayTokenBalanceRaw ?? payTokenBalanceRaw ?? '0',
      isLiveBalance: livePayTokenBalanceRaw !== undefined,
      isBalanceUsdKnown: Number(payTokenBalanceUsd) > 0,
    });
  jest.mocked(useUpdateTokenAmountModule.useUpdateTokenAmount).mockReturnValue({
    updateTokenAmount: updateTokenAmountMock,
    isUpdating: false,
  });
  useDepositPrefillMock.mockReturnValue(depositPrefill);
  jest.mocked(useAccountTokensLoading).mockReturnValue(isAccountTokensLoading);
  jest.mocked(useMoneyAccountWithdrawableFiat).mockReturnValue({
    isLoading: false,
    withdrawableFiatRaw: moneyAccountWithdrawableFiatRaw,
    withdrawableFiatFormatted: undefined,
  });

  return renderHookWithConfirmContextProvider(
    () => {
      const amount = useTransactionCustomAmount({
        balanceUsdOverride,
        currency,
        disableUpdate,
        isMaxAvailable,
        prefillMaxOnLoad,
      });
      const { isAmountPending } = useConfirmContext();
      return { ...amount, isAmountPending };
    },
    getMockConfirmStateForTransaction(transactionMeta, {
      metamask: {
        ...(paymentOverride
          ? {
              transactionData: {
                [transactionMeta.id]: { paymentOverride },
              },
            }
          : {}),
        ...(remoteFeatureFlags ? { remoteFeatureFlags } : {}),
      },
    }),
  );
}

describe('useTransactionCustomAmount', () => {
  const setIsMaxAmountMock = jest.mocked(
    TransactionPayControllerActions.setIsMaxAmount,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    jest.useFakeTimers();
    useDepositPrefillMock.mockReturnValue(DISABLED_DEPOSIT_PREFILL);
    jest
      .mocked(upsertTransactionUIMetricsFragment)
      .mockResolvedValue(undefined);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('amountFiat', () => {
    it('returns "0" initially', () => {
      const { result } = runHook();

      expect(result.current.amountFiat).toBe('0');
    });

    it('returns target amount USD for output-based Max totals', () => {
      const { result } = runHook({
        isMaxAmount: true,
        totals: {
          isInputBased: false,
          targetAmount: { usd: '123.456' },
        } as TransactionPayTotals,
      });

      expect(result.current.amountFiat).toBe('123.46');
    });

    it('does not use target amount USD for money account withdraw Max', () => {
      const { result } = runHook({
        transactionMeta: {
          ...MOCK_TRANSACTION_META,
          type: TransactionType.moneyAccountWithdraw,
        } as TransactionMeta,
        isMaxAmount: true,
        totals: {
          targetAmount: { usd: '123.456' },
        } as TransactionPayTotals,
        requiredTokens: [{ amountUsd: '10', skipIfBalance: false }],
      });

      expect(result.current.amountFiat).toBe('10');
    });

    it('keeps the entered total when an input-based Max quote resolves', () => {
      const { result, rerender } = runHook({
        totals: {
          isInputBased: true,
          sourceAmount: { usd: '0' },
        } as TransactionPayTotals,
      });

      act(() => {
        result.current.updatePendingAmount('100');
      });

      jest
        .mocked(useTransactionPayDataModule.useTransactionPayIsMaxAmount)
        .mockReturnValue(true);
      jest
        .mocked(
          useTransactionPayDataModule.useTransactionPayPrimaryRequiredToken,
        )
        .mockReturnValue({
          amountUsd: '95',
          skipIfBalance: false,
        } as ReturnType<
          typeof useTransactionPayDataModule.useTransactionPayPrimaryRequiredToken
        >);

      rerender();

      expect(result.current.amountFiat).toBe('100');
    });

    it('restores the source total when mounting with input-based totals', () => {
      const { result } = runHook({
        isMaxAmount: true,
        requiredTokens: [{ amountUsd: '95', skipIfBalance: false }],
        totals: {
          isInputBased: true,
          sourceAmount: { usd: '100' },
        } as TransactionPayTotals,
      });

      expect(result.current.amountFiat).toBe('100');
    });

    it('pre-populates from transaction data when totals are missing', () => {
      const { result } = runHook({
        isMaxAmount: false,
        requiredTokens: [{ amountUsd: '123.456', skipIfBalance: false }],
      });

      expect(result.current.amountFiat).toBe('123.46');
    });
  });

  describe('isQuoteDerivedAmountLoading', () => {
    it('reports loading while an output-based Max quote is pending', () => {
      const { result } = runHook({
        isMaxAmount: true,
        isQuotesLoading: true,
        totals: {
          isInputBased: false,
          targetAmount: { usd: '123.456' },
        } as TransactionPayTotals,
      });

      expect(result.current.isQuoteDerivedAmountLoading).toBe(true);
    });

    it('does not report loading while a money account deposit quote is pending', () => {
      const { result } = runHook({
        transactionMeta: {
          ...MOCK_TRANSACTION_META,
          type: TransactionType.moneyAccountDeposit,
        } as TransactionMeta,
        isMaxAmount: true,
        isQuotesLoading: true,
      });

      expect(result.current.isQuoteDerivedAmountLoading).toBe(false);
    });

    it('does not report loading while an input-based Max quote is pending', () => {
      const { result } = runHook({
        isMaxAmount: true,
        isQuotesLoading: true,
        totals: {
          isInputBased: true,
          sourceAmount: { usd: '100' },
        } as TransactionPayTotals,
      });

      expect(result.current.isQuoteDerivedAmountLoading).toBe(false);
    });

    it('does not report loading when Max is not armed', () => {
      const { result } = runHook({ isQuotesLoading: true });

      expect(result.current.isQuoteDerivedAmountLoading).toBe(false);
    });
  });

  describe('amountHuman', () => {
    it('calculates amountHuman by dividing amountFiat by tokenFiatRate', () => {
      const { result } = runHook({
        tokenFiatRate: 2,
        isMaxAmount: true,
        totals: {
          targetAmount: { fiat: '100', usd: '100' },
        } as TransactionPayTotals,
      });

      // amountFiat = 100, tokenFiatRate = 2, so amountHuman = 100 / 2 = 50
      expect(result.current.amountHuman).toBe('50');
    });

    it('converts deposit USD with the mUSD rate instead of the Monad vault rate', () => {
      const { result } = runHook({
        transactionMeta: {
          ...MOCK_TRANSACTION_META,
          type: TransactionType.moneyAccountDeposit,
        } as TransactionMeta,
        tokenFiatRate: 0.04,
        tokenFiatRateMusd: 1,
      });

      act(() => {
        result.current.updatePendingAmount('0.34');
      });

      expect(result.current.amountHuman).toBe('0.34');
    });

    it('returns "0" when amountFiat is "0"', () => {
      const { result } = runHook({
        tokenFiatRate: 2,
      });

      expect(result.current.amountHuman).toBe('0');
    });

    it('uses the fiat amount directly when balanceUsdOverride is provided', () => {
      const { result } = runHook({
        balanceUsdOverride: 7.863083,
        tokenFiatRate: 0.999692,
      });

      act(() => {
        result.current.updatePendingAmount('7.86308329211399939404');
      });

      expect(result.current.amountHuman).toBe('7.86308329211399939404');
    });
  });

  describe('updatePendingAmount', () => {
    it('strips leading zeros from input', () => {
      const { result } = runHook();

      act(() => {
        result.current.updatePendingAmount('0045');
      });

      expect(result.current.amountFiat).toBe('45');
    });

    it('adds leading zero for inputs starting with decimal', () => {
      const { result } = runHook();

      act(() => {
        result.current.updatePendingAmount('.5');
      });

      expect(result.current.amountFiat).toBe('0.5');
    });

    it('normalizes a comma decimal separator to a dot', () => {
      const { result } = runHook();

      act(() => {
        result.current.updatePendingAmount('1,5');
      });

      expect(result.current.amountFiat).toBe('1.5');
      expect(result.current.amountHuman).toBe('1.5');
    });

    it('adds leading zero for inputs starting with comma', () => {
      const { result } = runHook();

      act(() => {
        result.current.updatePendingAmount(',5');
      });

      expect(result.current.amountFiat).toBe('0.5');
    });

    it('keeps the amount parseable when input ends with a comma', () => {
      const { result } = runHook();

      act(() => {
        result.current.updatePendingAmount('0,');
      });

      expect(result.current.amountFiat).toBe('0.');
      expect(result.current.amountHuman).toBe('0');
    });

    it('ignores input exceeding MAX_LENGTH', () => {
      const { result } = runHook();

      const longInput = '1'.repeat(MAX_LENGTH);
      act(() => {
        result.current.updatePendingAmount(longInput);
      });

      // Should remain unchanged because length >= MAX_LENGTH
      expect(result.current.amountFiat).toBe('0');
    });

    it('sets isMaxAmount to false when changing amount while isMaxAmount is true', () => {
      const { result } = runHook({
        isMaxAmount: true,
        requiredTokens: [{ amountUsd: '100', skipIfBalance: false }],
      });

      act(() => {
        result.current.updatePendingAmount('50');
      });

      expect(setIsMaxAmountMock).toHaveBeenCalledWith(
        MOCK_TRANSACTION_META.id,
        false,
        { isMoneyAccountDeposit: false },
      );
    });
  });

  describe('updatePendingAmountPercentage', () => {
    it('calculates amount based on percentage of balance', () => {
      const { result } = runHook({
        payTokenBalanceUsd: 100,
      });

      act(() => {
        result.current.updatePendingAmountPercentage(50);
      });

      // 50% of 100 = 50
      expect(result.current.amountFiat).toBe('50');
    });

    it('sets isMaxAmount to true when percentage is 100', () => {
      const { result } = runHook({
        payTokenBalanceUsd: 100,
      });

      act(() => {
        result.current.updatePendingAmountPercentage(100);
      });

      expect(setIsMaxAmountMock).toHaveBeenCalledWith(
        MOCK_TRANSACTION_META.id,
        true,
        { isMoneyAccountDeposit: false },
      );
    });

    it('sets isMaxAmount to false when percentage is less than 100 and isMaxAmount was true', () => {
      const { result } = runHook({
        payTokenBalanceUsd: 100,
        isMaxAmount: true,
        requiredTokens: [{ amountUsd: '100', skipIfBalance: false }],
      });

      act(() => {
        result.current.updatePendingAmountPercentage(75);
      });

      expect(setIsMaxAmountMock).toHaveBeenCalledWith(
        MOCK_TRANSACTION_META.id,
        false,
        { isMoneyAccountDeposit: false },
      );
    });

    it('does nothing when balanceUsd is falsy', () => {
      const { result } = runHook({
        payTokenBalanceUsd: 0,
      });

      act(() => {
        result.current.updatePendingAmountPercentage(50);
      });

      expect(result.current.amountFiat).toBe('0');
    });

    it('rounds down to 2 decimal places', () => {
      const { result } = runHook({
        payTokenBalanceUsd: 100,
      });

      act(() => {
        result.current.updatePendingAmountPercentage(33);
      });

      // 33% of 100 = 33, rounded down to 2 decimals
      expect(result.current.amountFiat).toBe('33');
    });

    it('sets isMaxAmount for money account withdraw Max', () => {
      const { result } = runHook({
        transactionMeta: {
          ...MOCK_TRANSACTION_META,
          type: TransactionType.moneyAccountWithdraw,
        } as TransactionMeta,
        payTokenBalanceUsd: 100,
      });

      act(() => {
        result.current.updatePendingAmountPercentage(100);
      });

      expect(setIsMaxAmountMock).toHaveBeenCalledWith(
        MOCK_TRANSACTION_META.id,
        true,
        { isMoneyAccountDeposit: false },
      );
    });

    it('does not set isMaxAmount when Max uses an external balance', () => {
      const { result } = runHook({
        balanceUsdOverride: 100,
      });

      act(() => {
        result.current.updatePendingAmountPercentage(100);
      });

      expect(setIsMaxAmountMock).not.toHaveBeenCalled();
    });

    it('re-arms isMaxAmount when money account withdraw Max is already active', () => {
      const { result } = runHook({
        transactionMeta: {
          ...MOCK_TRANSACTION_META,
          type: TransactionType.moneyAccountWithdraw,
        } as TransactionMeta,
        payTokenBalanceUsd: 100,
        isMaxAmount: true,
      });

      act(() => {
        result.current.updatePendingAmountPercentage(100);
      });

      expect(setIsMaxAmountMock).toHaveBeenCalledWith(
        MOCK_TRANSACTION_META.id,
        true,
        { isMoneyAccountDeposit: false },
      );
    });

    it('uses money account withdrawable balance when payment override is MoneyAccount', () => {
      const { result } = runHook({
        paymentOverride: PaymentOverride.MoneyAccount,
        moneyAccountWithdrawableFiatRaw: '12.349',
        payTokenBalanceUsd: 100,
      });

      act(() => {
        result.current.updatePendingAmountPercentage(100);
      });

      expect(result.current.amountFiat).toBe('12.34');
    });

    it('returns 0 for Max when payment override is MoneyAccount but withdrawable balance is missing', () => {
      const { result } = runHook({
        paymentOverride: PaymentOverride.MoneyAccount,
        payTokenBalanceUsd: 100,
      });

      act(() => {
        result.current.updatePendingAmountPercentage(100);
      });

      expect(result.current.amountFiat).toBe('0');
    });

    it('does not inflate max amount with token fiat rate when balanceUsdOverride is provided', () => {
      const updateTokenAmountMock = jest.fn();
      const { result } = runHook({
        balanceUsdOverride: 7.863083,
        tokenFiatRate: 0.999692,
        updateTokenAmountMock,
      });

      act(() => {
        result.current.updatePendingAmountPercentage(100);
      });

      expect(result.current.amountFiat).toBe('7.863083');
      expect(result.current.amountHuman).toBe('7.863083');
      expect(updateTokenAmountMock).toHaveBeenCalledWith('7.863083');
    });
  });

  describe('pay token changes', () => {
    const moneyAccountDepositMeta = {
      ...MOCK_TRANSACTION_META,
      type: TransactionType.moneyAccountDeposit,
    } as TransactionMeta;

    function selectPayToken(address: string) {
      jest
        .mocked(useTransactionPayTokenModule.useTransactionPayToken)
        .mockReturnValue({
          payToken: {
            assetId: `eip155:1/erc20:${address}`,
            balanceUsd: '100',
            balanceRaw: '100000000',
            decimals: 6,
          } as unknown as ReturnType<
            typeof useTransactionPayTokenModule.useTransactionPayToken
          >['payToken'],
          setPayToken: jest.fn(),
          isNative: false,
        });
    }

    it('clears isMaxAmount when the pay token changes', () => {
      const { rerender } = runHook({
        transactionMeta: moneyAccountDepositMeta,
        payTokenAddress: '0xtokena',
        isMaxAmount: true,
      });

      selectPayToken('0xtokenb');

      act(() => {
        rerender();
      });

      // Left armed, the controller would quote the whole balance of token B
      // while the input still shows the amount resolved for token A.
      expect(setIsMaxAmountMock).toHaveBeenCalledWith(
        moneyAccountDepositMeta.id,
        false,
        {
          isAtomicMaxAllowed: false,
          isMoneyAccountDeposit: true,
          sourceAccountAddress: undefined,
          sourceChainId: '0x1',
          sourceTokenAddress: '0xtokenb',
        },
      );
    });

    it('clears a pending amount when the pay token changes', () => {
      const { result, rerender } = runHook({
        transactionMeta: moneyAccountDepositMeta,
        payTokenAddress: '0xtokena',
        requiredTokens: [{ amountUsd: '50' }],
      });

      act(() => {
        result.current.updatePendingAmount('1');
      });

      expect(result.current.isAmountPending).toBe(true);

      selectPayToken('0xtokenb');

      act(() => {
        rerender();
      });

      expect(result.current.isAmountPending).toBe(false);
    });

    it('keeps isMaxAmount armed while the pay token is unchanged', () => {
      const { rerender } = runHook({
        transactionMeta: moneyAccountDepositMeta,
        payTokenAddress: '0xtokena',
        isMaxAmount: true,
      });

      act(() => {
        rerender();
      });

      expect(setIsMaxAmountMock).not.toHaveBeenCalled();
    });
  });

  describe('hasInput and isInputChanged', () => {
    it('has hasInput as false initially', () => {
      const { result } = runHook();

      expect(result.current.hasInput).toBe(false);
    });

    it('has isInputChanged as false initially', () => {
      const { result } = runHook();

      expect(result.current.isInputChanged).toBe(false);
    });

    it('sets hasInput to true after debounce when amount is non-zero', async () => {
      const { result } = runHook();

      act(() => {
        result.current.updatePendingAmount('50');
      });

      // Fast-forward debounce delay (500ms)
      act(() => {
        jest.advanceTimersByTime(500);
      });

      expect(result.current.hasInput).toBe(true);
    });

    it('sets isInputChanged to true after debounce when amount is non-zero', async () => {
      const { result } = runHook();

      act(() => {
        result.current.updatePendingAmount('50');
      });

      // Fast-forward debounce delay (500ms)
      act(() => {
        jest.advanceTimersByTime(500);
      });

      expect(result.current.isInputChanged).toBe(true);
    });
  });

  describe('hasAmount', () => {
    it('has hasAmount as false initially', () => {
      const { result } = runHook();

      expect(result.current.hasAmount).toBe(false);
    });

    it('sets hasAmount to true immediately, without waiting for the debounce', () => {
      const { result } = runHook();

      act(() => {
        result.current.updatePendingAmount('50');
      });

      expect(result.current.hasAmount).toBe(true);
    });

    it('sets hasAmount back to false immediately when the amount is cleared', () => {
      const { result } = runHook();

      act(() => {
        result.current.updatePendingAmount('50');
      });

      act(() => {
        jest.advanceTimersByTime(500);
      });

      act(() => {
        result.current.updatePendingAmount('');
      });

      expect(result.current.hasAmount).toBe(false);
    });

    it('treats an explicit zero amount as no amount', () => {
      const { result } = runHook();

      act(() => {
        result.current.updatePendingAmount('0');
      });

      expect(result.current.hasAmount).toBe(false);
    });

    it('treats a zero-valued decimal amount as no amount', () => {
      const { result } = runHook();

      act(() => {
        result.current.updatePendingAmount('0.00');
      });

      expect(result.current.hasAmount).toBe(false);
    });
  });

  describe('primary required token selection', () => {
    it('uses the first required token without skipIfBalance flag', () => {
      const { result } = runHook({
        isMaxAmount: true,
        requiredTokens: [
          { amountUsd: '50', skipIfBalance: true },
          { amountUsd: '100', skipIfBalance: false },
          { amountUsd: '150', skipIfBalance: false },
        ],
      });

      // Should use the second token (first without skipIfBalance)
      expect(result.current.amountFiat).toBe('100');
    });
  });

  describe('disableUpdate', () => {
    it('does not call updateTokenAmount when disableUpdate is true and amount changes via debounce', () => {
      const updateTokenAmountMock = jest.fn();
      const { result } = runHook({
        disableUpdate: true,
        updateTokenAmountMock,
      });

      act(() => {
        result.current.updatePendingAmount('50');
      });

      act(() => {
        jest.advanceTimersByTime(500);
      });

      expect(updateTokenAmountMock).not.toHaveBeenCalled();
    });

    it('calls updateTokenAmount when disableUpdate is false and amount changes via debounce', () => {
      const updateTokenAmountMock = jest.fn();
      const { result } = runHook({
        disableUpdate: false,
        updateTokenAmountMock,
      });

      act(() => {
        result.current.updatePendingAmount('50');
      });

      act(() => {
        jest.advanceTimersByTime(500);
      });

      expect(updateTokenAmountMock).toHaveBeenCalledWith('50');
    });

    it('commits a typed amount when updateTokenAmount is replaced during the debounce', () => {
      const firstUpdate = jest.fn();
      const { result, rerender } = runHook({
        disableUpdate: false,
        updateTokenAmountMock: firstUpdate,
      });

      act(() => {
        result.current.updatePendingAmount('50');
      });

      const secondUpdate = jest.fn();
      jest
        .mocked(useUpdateTokenAmountModule.useUpdateTokenAmount)
        .mockReturnValue({
          updateTokenAmount: secondUpdate,
          isUpdating: false,
        });

      act(() => {
        rerender();
      });

      act(() => {
        jest.advanceTimersByTime(500);
      });

      expect(firstUpdate).not.toHaveBeenCalled();
      expect(secondUpdate).toHaveBeenCalledWith('50');
    });

    it('does not call updateTokenAmount for a zero amount after debounce', () => {
      const updateTokenAmountMock = jest.fn();
      runHook({
        disableUpdate: false,
        updateTokenAmountMock,
      });

      act(() => {
        jest.advanceTimersByTime(500);
      });

      expect(updateTokenAmountMock).not.toHaveBeenCalled();
    });

    it('does not call updateTokenAmount when the amount is cleared to zero', () => {
      const updateTokenAmountMock = jest.fn();
      const { result } = runHook({
        disableUpdate: false,
        updateTokenAmountMock,
      });

      act(() => {
        result.current.updatePendingAmount('50');
      });
      act(() => {
        jest.advanceTimersByTime(500);
      });
      updateTokenAmountMock.mockClear();

      act(() => {
        result.current.updatePendingAmount('0');
      });
      act(() => {
        jest.advanceTimersByTime(500);
      });

      expect(updateTokenAmountMock).not.toHaveBeenCalled();
    });

    it('does not call updateTokenAmount when disableUpdate is true and percentage button is clicked', () => {
      const updateTokenAmountMock = jest.fn();
      const { result } = runHook({
        disableUpdate: true,
        payTokenBalanceUsd: 100,
        updateTokenAmountMock,
      });

      act(() => {
        result.current.updatePendingAmountPercentage(50);
      });

      expect(updateTokenAmountMock).not.toHaveBeenCalled();
      expect(result.current.isQuoteRequested).toBe(false);
      expect(upsertTransactionUIMetricsFragment).not.toHaveBeenCalled();
    });

    it('calls updateTokenAmount when disableUpdate is false and percentage button is clicked', () => {
      const updateTokenAmountMock = jest.fn();
      const { result } = runHook({
        disableUpdate: false,
        payTokenBalanceUsd: 100,
        updateTokenAmountMock,
      });

      act(() => {
        result.current.updatePendingAmountPercentage(50);
      });

      expect(updateTokenAmountMock).toHaveBeenCalledWith('50');
    });

    it('still updates local state when disableUpdate is true', () => {
      const { result } = runHook({
        disableUpdate: true,
        payTokenBalanceUsd: 100,
      });

      act(() => {
        result.current.updatePendingAmountPercentage(50);
      });

      expect(result.current.amountFiat).toBe('50');
    });
  });

  describe('snap typed amount to Max', () => {
    function typeAndSettle(
      result: { current: ReturnType<typeof useTransactionCustomAmount> },
      value: string,
    ) {
      act(() => {
        result.current.updatePendingAmount(value);
      });
      act(() => {
        jest.advanceTimersByTime(500);
      });
    }

    it('commits a typed amount equal to the displayed balance as Max', () => {
      const updateTokenAmountMock = jest.fn();
      const { result } = runHook({
        isMaxAvailable: true,
        payTokenBalanceUsd: 2.2834,
        updateTokenAmountMock,
      });

      typeAndSettle(result, '2.28');

      expect(setIsMaxAmountMock).toHaveBeenLastCalledWith(
        MOCK_TRANSACTION_META.id,
        true,
        { isMoneyAccountDeposit: false },
      );
      expect(updateTokenAmountMock).toHaveBeenCalledTimes(1);
      expect(upsertTransactionUIMetricsFragment).toHaveBeenCalledWith(
        MOCK_TRANSACTION_META.id,
        {
          properties: expect.objectContaining({
            mm_pay_amount_input_type: 'manual_snapped_max',
          }),
        },
      );
    });

    it('commits the typed amount when it is below the displayed balance', () => {
      const updateTokenAmountMock = jest.fn();
      const { result } = runHook({
        isMaxAvailable: true,
        payTokenBalanceUsd: 2.2834,
        updateTokenAmountMock,
      });

      typeAndSettle(result, '2.27');

      expect(setIsMaxAmountMock).not.toHaveBeenCalledWith(
        expect.anything(),
        true,
        expect.anything(),
      );
      expect(updateTokenAmountMock).toHaveBeenCalledWith('2.27');
    });

    it('does not snap when Max is not available', () => {
      const updateTokenAmountMock = jest.fn();
      const { result } = runHook({
        payTokenBalanceUsd: 2.2834,
        updateTokenAmountMock,
      });

      typeAndSettle(result, '2.28');

      expect(setIsMaxAmountMock).not.toHaveBeenCalledWith(
        expect.anything(),
        true,
        expect.anything(),
      );
      expect(updateTokenAmountMock).toHaveBeenCalledWith('2.28');
    });

    it('does not snap a percentage amount', () => {
      const { result } = runHook({
        isMaxAvailable: true,
        payTokenBalanceUsd: 4.56,
      });

      act(() => {
        result.current.updatePendingAmountPercentage(50);
      });
      act(() => {
        jest.advanceTimersByTime(500);
      });

      expect(setIsMaxAmountMock).not.toHaveBeenCalledWith(
        expect.anything(),
        true,
        expect.anything(),
      );
    });

    it('resolves a snapping amount to the full-precision balance', () => {
      const { result } = runHook({
        isMaxAvailable: true,
        payTokenBalanceUsd: 2.2834,
      });

      expect(result.current.resolveAmountFiat('2.28')).toBe('2.2834');
      expect(result.current.resolveAmountFiat('2.27')).toBe('2.27');
    });
  });

  describe('mm_pay_amount_input_type tracking', () => {
    it('dispatches mm_pay_amount_input_type as manual without mm_pay_quote_requested when updatePendingAmount is called', () => {
      const { result } = runHook();

      act(() => {
        result.current.updatePendingAmount('50');
      });

      expect(upsertTransactionUIMetricsFragment).toHaveBeenCalledWith(
        MOCK_TRANSACTION_META.id,
        {
          properties: {
            mm_pay_amount_input_type: 'manual',
          },
        },
      );
    });

    it('dispatches mm_pay_quote_requested as true after debounce when manual input triggers a quote refresh', () => {
      const { result } = runHook();

      act(() => result.current.updatePendingAmount('5'));
      act(() => jest.advanceTimersByTime(300));
      act(() => {
        result.current.updatePendingAmount('50');
      });

      jest.mocked(upsertTransactionUIMetricsFragment).mockClear();

      act(() => {
        jest.advanceTimersByTime(500);
      });

      expect(upsertTransactionUIMetricsFragment).toHaveBeenCalledWith(
        MOCK_TRANSACTION_META.id,
        {
          properties: {
            mm_pay_quote_requested: true,
            mm_pay_time_to_request_quote_ms: 500,
          },
        },
      );
      expect(result.current).toMatchObject({
        amountInputType: 'manual',
        isQuoteRequested: true,
      });
    });

    it('does not dispatch mm_pay_quote_requested after debounce for a zero amount', () => {
      runHook();

      jest.mocked(upsertTransactionUIMetricsFragment).mockClear();

      act(() => {
        jest.advanceTimersByTime(500);
      });

      expect(upsertTransactionUIMetricsFragment).not.toHaveBeenCalledWith(
        MOCK_TRANSACTION_META.id,
        expect.objectContaining({
          properties: expect.objectContaining({
            mm_pay_quote_requested: expect.anything(),
          }),
        }),
      );
    });

    it('does not dispatch mm_pay_quote_requested after debounce when disableUpdate is true', () => {
      const { result } = runHook({ disableUpdate: true });

      act(() => {
        result.current.updatePendingAmount('50');
      });

      jest.mocked(upsertTransactionUIMetricsFragment).mockClear();

      act(() => {
        jest.advanceTimersByTime(500);
      });

      expect(upsertTransactionUIMetricsFragment).not.toHaveBeenCalledWith(
        MOCK_TRANSACTION_META.id,
        expect.objectContaining({
          properties: expect.objectContaining({
            mm_pay_quote_requested: expect.anything(),
          }),
        }),
      );
    });

    it('does not mark quote requested when percentage amount rounds to zero', () => {
      const { result } = runHook({ payTokenBalanceUsd: 0.01 });
      act(() => result.current.updatePendingAmountPercentage(25));
      expect(result.current.isQuoteRequested).toBe(false);
      expect(upsertTransactionUIMetricsFragment).not.toHaveBeenCalled();
    });

    it('dispatches mm_pay_amount_input_type as percentage when updatePendingAmountPercentage is called', () => {
      const { result } = runHook({
        payTokenBalanceUsd: 100,
      });

      act(() => {
        result.current.updatePendingAmountPercentage(50);
      });

      expect(upsertTransactionUIMetricsFragment).toHaveBeenCalledWith(
        MOCK_TRANSACTION_META.id,
        {
          properties: expect.objectContaining({
            mm_pay_amount_input_type: '50%',
          }),
        },
      );
    });

    it('dispatches mm_pay_quote_requested when updatePendingAmountPercentage is called', () => {
      const { result } = runHook({
        payTokenBalanceUsd: 100,
      });

      act(() => {
        result.current.updatePendingAmountPercentage(25);
      });

      expect(upsertTransactionUIMetricsFragment).toHaveBeenCalledWith(
        MOCK_TRANSACTION_META.id,
        {
          properties: expect.objectContaining({
            mm_pay_quote_requested: true,
            mm_pay_time_to_request_quote_ms: 0,
          }),
        },
      );
    });
  });

  describe('prefillMaxOnLoad', () => {
    it('pre-fills the max amount on mount when enabled and balance is known', () => {
      const { result } = runHook({
        prefillMaxOnLoad: true,
        payTokenBalanceUsd: 100,
      });

      expect(result.current.amountFiat).toBe('100');
    });

    it('enables max amount mode when pre-filling', () => {
      runHook({ prefillMaxOnLoad: true, payTokenBalanceUsd: 100 });

      expect(setIsMaxAmountMock).toHaveBeenCalledWith(
        MOCK_TRANSACTION_META.id,
        true,
        { isMoneyAccountDeposit: false },
      );
    });

    it('tags mm_pay_amount_input_type as prefilled_max when pre-filling', () => {
      runHook({ prefillMaxOnLoad: true, payTokenBalanceUsd: 100 });

      expect(upsertTransactionUIMetricsFragment).toHaveBeenCalledWith(
        MOCK_TRANSACTION_META.id,
        {
          properties: expect.objectContaining({
            mm_pay_amount_input_type: 'prefilled_max',
          }),
        },
      );
    });

    it('does not pre-fill when disabled', () => {
      const { result } = runHook({
        prefillMaxOnLoad: false,
        payTokenBalanceUsd: 100,
      });

      expect(result.current.amountFiat).toBe('0');
    });

    it('does not pre-fill when the balance is zero', () => {
      const { result } = runHook({
        prefillMaxOnLoad: true,
        payTokenBalanceUsd: 0,
      });

      expect(result.current.amountFiat).toBe('0');
    });
  });

  describe('atomic max for money account deposits', () => {
    const PAY_TOKEN_ADDRESS = '0x1234567890123456789012345678901234567890';
    const TARGET_TOKEN_ADDRESS = '0x8888888888888888888888888888888888888888';

    const VAULT_ADDRESS = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
    const TELLER_ADDRESS = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

    // Real deposit batches target the vault in the parent `to` and keep the
    // approve (to mUSD) + deposit (to the teller) calls nested, with mUSD in
    // `requiredAssets`. The destination token must resolve via the required
    // asset, not the parent `to`.
    const depositMeta = {
      ...MOCK_TRANSACTION_META,
      type: TransactionType.moneyAccountDeposit,
      chainId: '0x1',
      txParams: {
        ...MOCK_TRANSACTION_META.txParams,
        to: VAULT_ADDRESS,
        data: undefined,
      },
      nestedTransactions: [
        { to: TARGET_TOKEN_ADDRESS },
        { to: TELLER_ADDRESS },
      ],
      requiredAssets: [{ address: TARGET_TOKEN_ADDRESS }],
    } as unknown as TransactionMeta;

    const fixedSpreadFlag = {
      confirmations_relay_fixed_spread: {
        chains: { eth: '0x1' },
        tokens: {
          sourceToken: PAY_TOKEN_ADDRESS,
          targetToken: TARGET_TOKEN_ADDRESS,
        },
        routes: [['eth', 'sourceToken', 'eth', 'targetToken']],
      },
    };

    const atomicMaxFlag = (atomicMaxEnabled: unknown) => ({
      confirmations_pay_extended: {
        payStrategies: { relay: { atomicMaxEnabled } },
      },
    });

    const setTransactionPayAtomicMock = jest.mocked(
      TransactionPayControllerActions.setTransactionPayAtomic,
    );

    function pressMax(remoteFeatureFlags?: Record<string, unknown>) {
      const { result } = runHook({
        transactionMeta: depositMeta,
        payTokenAddress: PAY_TOKEN_ADDRESS,
        payTokenChainId: '0x1',
        payTokenBalanceUsd: 100,
        payTokenBalanceRaw: '100000000',
        remoteFeatureFlags,
      });

      act(() => {
        result.current.updatePendingAmountPercentage(100);
      });

      return setIsMaxAmountMock.mock.calls.at(-1);
    }

    // @ts-expect-error This function is missing from the Mocha type definitions
    it.each([
      { label: 'default', gate: { default: true } },
      {
        label: 'transaction type',
        gate: { transactionTypes: { moneyAccountDeposit: true } },
      },
    ])(
      'allows atomic max on a fixed-spread route enabled by $label',
      ({ gate }: { gate: unknown }) => {
        const call = pressMax({ ...fixedSpreadFlag, ...atomicMaxFlag(gate) });

        expect(call?.[2]).toMatchObject({ isAtomicMaxAllowed: true });
      },
    );

    // @ts-expect-error This function is missing from the Mocha type definitions
    it.each([
      { label: 'an absent gate', gate: undefined },
      { label: 'a disabled default', gate: { default: false } },
      {
        label: 'a disabled transaction type',
        gate: {
          default: true,
          transactionTypes: { moneyAccountDeposit: false },
        },
      },
    ])(
      'keeps a fixed-spread max non-atomic with $label',
      ({ gate }: { gate: unknown }) => {
        const call = pressMax({ ...fixedSpreadFlag, ...atomicMaxFlag(gate) });

        expect(call?.[2]).toMatchObject({ isAtomicMaxAllowed: false });
      },
    );

    it('keeps max non-atomic when the route is not fixed-spread', () => {
      const call = pressMax(atomicMaxFlag({ default: true }));

      expect(call?.[2]).toMatchObject({ isAtomicMaxAllowed: false });
    });

    it('does not treat a fixed-spread source with another destination as atomic', () => {
      const { result } = runHook({
        transactionMeta: {
          ...depositMeta,
          requiredAssets: [
            { address: '0x9999999999999999999999999999999999999999' },
          ],
        } as unknown as TransactionMeta,
        payTokenAddress: PAY_TOKEN_ADDRESS,
        payTokenChainId: '0x1',
        payTokenBalanceUsd: 100,
        remoteFeatureFlags: {
          ...fixedSpreadFlag,
          ...atomicMaxFlag({ default: true }),
        },
      });

      act(() => {
        result.current.updatePendingAmountPercentage(100);
      });

      expect(setIsMaxAmountMock.mock.calls.at(-1)?.[2]).toMatchObject({
        isAtomicMaxAllowed: false,
      });
    });

    it('refreshes an already-armed max when the gate is enabled', () => {
      runHook({
        transactionMeta: depositMeta,
        payTokenAddress: PAY_TOKEN_ADDRESS,
        payTokenChainId: '0x1',
        isMaxAmount: true,
        remoteFeatureFlags: {
          ...fixedSpreadFlag,
          ...atomicMaxFlag({ default: true }),
        },
      });

      expect(setTransactionPayAtomicMock).toHaveBeenCalledWith(
        depositMeta.id,
        true,
      );
    });

    it('refreshes an already-armed max as non-atomic when the gate is off', () => {
      runHook({
        transactionMeta: depositMeta,
        payTokenAddress: PAY_TOKEN_ADDRESS,
        payTokenChainId: '0x1',
        isMaxAmount: true,
        remoteFeatureFlags: fixedSpreadFlag,
      });

      expect(setTransactionPayAtomicMock).toHaveBeenCalledWith(
        depositMeta.id,
        false,
      );
    });

    it('does not refresh the hint when max is not armed', () => {
      runHook({
        transactionMeta: depositMeta,
        payTokenAddress: PAY_TOKEN_ADDRESS,
        payTokenChainId: '0x1',
        isMaxAmount: false,
        remoteFeatureFlags: {
          ...fixedSpreadFlag,
          ...atomicMaxFlag({ default: true }),
        },
      });

      expect(setTransactionPayAtomicMock).not.toHaveBeenCalled();
    });

    it('does not refresh the hint for non-deposit transactions', () => {
      runHook({
        transactionMeta: MOCK_TRANSACTION_META,
        isMaxAmount: true,
        remoteFeatureFlags: {
          ...fixedSpreadFlag,
          ...atomicMaxFlag({ default: true }),
        },
      });

      expect(setTransactionPayAtomicMock).not.toHaveBeenCalled();
    });
  });

  describe('deposit prefill', () => {
    const moneyAccountDepositMeta = {
      ...MOCK_TRANSACTION_META,
      type: TransactionType.moneyAccountDeposit,
    } as TransactionMeta;

    it('applies the deposit prefill amount for money account deposits', () => {
      const { result } = runHook({
        transactionMeta: moneyAccountDepositMeta,
        payTokenBalanceUsd: 1000,
        depositPrefill: createDepositPrefillMock({
          isUncappedMaxPrefill: false,
          percentage: 100,
          isLimitCapped: true,
          prefillAmount: '500',
          status: DepositPrefillStatus.Prefilled,
        }),
      });

      expect(result.current.amountFiat).toBe('500');
      expect(result.current.isDepositPrefillEnabled).toBe(true);
      expect(result.current.isDepositPrefilled).toBe(true);
    });

    it('keeps the amount skeleton up while a prefilled Max waits for the funding account tokens', () => {
      const updateTokenAmountMock = jest.fn();
      const { result, rerender } = runHook({
        transactionMeta: moneyAccountDepositMeta,
        payTokenBalanceUsd: 55.709,
        payTokenBalanceRaw: '55709000',
        livePayTokenBalanceRaw: '55709000',
        isAccountTokensLoading: true,
        updateTokenAmountMock,
        depositPrefill: createDepositPrefillMock({
          isUncappedMaxPrefill: true,
          percentage: 100,
          prefillAmount: '55.70',
          status: DepositPrefillStatus.Prefilled,
        }),
      });

      // The held Max has not written the amount yet, so the field must stay
      // behind the skeleton instead of showing $0.
      expect(result.current.amountFiat).toBe('0');
      expect(result.current.isDepositPrefillLoading).toBe(true);
      expect(updateTokenAmountMock).not.toHaveBeenCalled();

      jest.mocked(useAccountTokensLoading).mockReturnValue(false);
      act(() => {
        rerender();
      });

      expect(result.current.amountFiat).toBe('55.7');
      expect(result.current.isDepositPrefillLoading).toBe(false);
      expect(updateTokenAmountMock).toHaveBeenCalledWith('55.709');
    });

    it('applies a held prefill as a prefill, not a manual edit', () => {
      const { result, rerender } = runHook({
        transactionMeta: moneyAccountDepositMeta,
        payTokenBalanceUsd: 55.709,
        payTokenBalanceRaw: '55709000',
        livePayTokenBalanceRaw: '55709000',
        isAccountTokensLoading: true,
        depositPrefill: createDepositPrefillMock({
          isUncappedMaxPrefill: true,
          percentage: 100,
          prefillAmount: '55.70',
          status: DepositPrefillStatus.Prefilled,
        }),
      });

      jest.advanceTimersByTime(500);
      jest.mocked(useAccountTokensLoading).mockReturnValue(false);
      act(() => {
        rerender();
      });

      expect(result.current.amountFiat).toBe('55.7');
      expect(upsertTransactionUIMetricsFragment).toHaveBeenCalledWith(
        moneyAccountDepositMeta.id,
        {
          properties: {
            mm_pay_amount_input_type: 'prefilled_max',
            mm_pay_prefilled_amount: 55.7,
            mm_pay_quote_requested: true,
          },
        },
      );
    });

    it('does not set max amount mode for capped or partial deposit prefill', () => {
      runHook({
        transactionMeta: moneyAccountDepositMeta,
        payTokenBalanceUsd: 1000,
        depositPrefill: createDepositPrefillMock({
          isUncappedMaxPrefill: false,
          prefillAmount: '500',
          status: DepositPrefillStatus.Prefilled,
        }),
      });

      expect(setIsMaxAmountMock).not.toHaveBeenCalledWith(
        moneyAccountDepositMeta.id,
        true,
      );
      expect(upsertTransactionUIMetricsFragment).toHaveBeenCalledWith(
        moneyAccountDepositMeta.id,
        expect.objectContaining({
          properties: expect.objectContaining({
            mm_pay_prefilled_amount: 500,
          }),
        }),
      );
    });

    it('uses exact balanceRaw for uncapped 100% deposit prefill and sets isMaxAmount', () => {
      const updateTokenAmountMock = jest.fn();
      const { result } = runHook({
        transactionMeta: moneyAccountDepositMeta,
        payTokenBalanceUsd: 55.709,
        payTokenBalanceRaw: '55709000',
        payTokenDecimals: 6,
        tokenFiatRate: 1,
        updateTokenAmountMock,
        isMaxAmount: false,
        depositPrefill: createDepositPrefillMock({
          isUncappedMaxPrefill: true,
          percentage: 100,
          prefillAmount: '55.70',
          status: DepositPrefillStatus.Prefilled,
        }),
        totals: {
          isInputBased: false,
          targetAmount: { usd: '54.12' },
        } as TransactionPayTotals,
      });

      // Same amount as Max button: exact balanceRaw human, not fiat roundtrip.
      expect(updateTokenAmountMock).toHaveBeenCalledWith('55.709');
      expect(result.current.amountFiat).toBe('55.7');
      expect(setIsMaxAmountMock).toHaveBeenCalledWith(
        moneyAccountDepositMeta.id,
        true,
        {
          isAtomicMaxAllowed: false,
          isMoneyAccountDeposit: true,
          sourceAccountAddress: undefined,
          sourceBalanceRaw: '55709000',
          sourceChainId: '0x1',
          sourceTokenAddress: '0xpaytoken',
        },
      );
    });

    it('applies a snapshot 100% deposit prefill as a fiat amount without arming isMaxAmount', () => {
      const updateTokenAmountMock = jest.fn();
      const { result } = runHook({
        transactionMeta: moneyAccountDepositMeta,
        payTokenBalanceUsd: 55.709,
        payTokenBalanceRaw: '55709000',
        payTokenDecimals: 6,
        tokenFiatRate: 1,
        updateTokenAmountMock,
        isMaxAmount: false,
        depositPrefill: createDepositPrefillMock({
          isUncappedMaxPrefill: false,
          percentage: 100,
          prefillAmount: '55.70',
          status: DepositPrefillStatus.Prefilled,
        }),
      });

      expect(result.current.amountFiat).toBe('55.70');
      expect(updateTokenAmountMock).toHaveBeenCalledWith('55.7');
      expect(setIsMaxAmountMock).not.toHaveBeenCalledWith(
        moneyAccountDepositMeta.id,
        true,
        expect.anything(),
      );
    });

    it('records prefilled amount metrics for deposit prefill', () => {
      runHook({
        transactionMeta: moneyAccountDepositMeta,
        payTokenBalanceUsd: 1000,
        depositPrefill: createDepositPrefillMock({
          isUncappedMaxPrefill: false,
          prefillAmount: '500',
          status: DepositPrefillStatus.Prefilled,
        }),
      });

      expect(upsertTransactionUIMetricsFragment).toHaveBeenCalledWith(
        moneyAccountDepositMeta.id,
        {
          properties: {
            mm_pay_amount_input_type: 'prefilled_max',
            mm_pay_prefilled_amount: 500,
            mm_pay_quote_requested: true,
          },
        },
      );
    });

    it('shows 0.0 when the pay token has no balance', () => {
      const updateTokenAmountMock = jest.fn();
      const { result } = runHook({
        transactionMeta: moneyAccountDepositMeta,
        payTokenBalanceUsd: 0,
        updateTokenAmountMock,
        depositPrefill: createDepositPrefillMock({
          isUncappedMaxPrefill: false,
          prefillAmount: '0.0',
          status: DepositPrefillStatus.Prefilled,
        }),
      });

      expect(result.current.amountFiat).toBe('0.0');
      expect(updateTokenAmountMock).not.toHaveBeenCalled();
    });

    it('does not request a quote for a zero deposit prefill', () => {
      const updateTokenAmountMock = jest.fn();
      runHook({
        transactionMeta: moneyAccountDepositMeta,
        payTokenBalanceUsd: 1000,
        updateTokenAmountMock,
        depositPrefill: createDepositPrefillMock({
          isUncappedMaxPrefill: false,
          prefillAmount: '0.0',
          status: DepositPrefillStatus.Prefilled,
        }),
      });

      expect(updateTokenAmountMock).not.toHaveBeenCalled();
      expect(upsertTransactionUIMetricsFragment).not.toHaveBeenCalledWith(
        moneyAccountDepositMeta.id,
        expect.objectContaining({
          properties: expect.objectContaining({
            mm_pay_quote_requested: expect.anything(),
          }),
        }),
      );
    });

    it('applies a 50% deposit prefill for perps deposits enabled by the flag', () => {
      const perpsDepositMeta = {
        ...MOCK_TRANSACTION_META,
        type: TransactionType.perpsDeposit,
      } as TransactionMeta;

      const { result } = runHook({
        transactionMeta: perpsDepositMeta,
        payTokenBalanceUsd: 1000,
        depositPrefill: createDepositPrefillMock({
          percentage: 50,
          prefillAmount: '500',
          status: DepositPrefillStatus.Prefilled,
        }),
      });

      expect(result.current.amountFiat).toBe('500');
      expect(result.current.isDepositPrefilled).toBe(true);
      expect(result.current.amountInputType).toBe('prefilled_50');
      expect(upsertTransactionUIMetricsFragment).toHaveBeenCalledWith(
        perpsDepositMeta.id,
        {
          properties: {
            mm_pay_amount_input_type: 'prefilled_50',
            mm_pay_prefilled_amount: 500,
            mm_pay_quote_requested: true,
          },
        },
      );
    });

    it('does not apply deposit prefill when the flag disables it', () => {
      const { result } = runHook({
        payTokenBalanceUsd: 1000,
        depositPrefill: createDepositPrefillMock({
          isUncappedMaxPrefill: false,
          prefillAmount: '500',
          status: DepositPrefillStatus.Disabled,
        }),
      });

      expect(result.current.amountFiat).toBe('0');
      expect(result.current.isDepositPrefillEnabled).toBe(false);
    });

    it('reports prefill loading while the amount recomputes', () => {
      const { result } = runHook({
        transactionMeta: moneyAccountDepositMeta,
        payTokenBalanceUsd: 1000,
        depositPrefill: createDepositPrefillMock({
          isUncappedMaxPrefill: false,
          prefillAmount: undefined,
          status: DepositPrefillStatus.Loading,
        }),
      });

      expect(result.current.isDepositPrefillLoading).toBe(true);
    });

    it('stops reporting prefill loading once the committed amount is in the field', () => {
      const { result } = runHook({
        transactionMeta: moneyAccountDepositMeta,
        payTokenBalanceUsd: 1000,
        depositPrefill: createDepositPrefillMock({
          isUncappedMaxPrefill: false,
          prefillAmount: '500',
          status: DepositPrefillStatus.Prefilled,
        }),
      });

      expect(result.current.amountFiat).toBe('500');
      expect(result.current.isDepositPrefillLoading).toBe(false);
    });

    it('does not report prefill loading when nothing can be prefilled', () => {
      const { result } = runHook({
        transactionMeta: moneyAccountDepositMeta,
        payTokenBalanceUsd: 0,
        depositPrefill: createDepositPrefillMock({
          isUncappedMaxPrefill: false,
          prefillAmount: undefined,
          status: DepositPrefillStatus.Skipped,
        }),
      });

      expect(result.current.isDepositPrefillLoading).toBe(false);
    });

    it('reports a skipped prefill so the amount settles at $0 instead of loading', () => {
      const { result } = runHook({
        transactionMeta: moneyAccountDepositMeta,
        payTokenBalanceUsd: 0,
        depositPrefill: createDepositPrefillMock({
          prefillAmount: undefined,
          status: DepositPrefillStatus.Skipped,
        }),
      });

      expect(result.current.isDepositPrefillSkipped).toBe(true);
      expect(result.current.isDepositPrefillLoading).toBe(false);
      expect(result.current.isDepositPrefilled).toBe(false);
      expect(result.current.amountFiat).toBe('0');
    });

    it('does not report a skipped prefill when the flag disables it', () => {
      const { result } = runHook({
        payTokenBalanceUsd: 0,
        depositPrefill: createDepositPrefillMock({
          prefillAmount: undefined,
          status: DepositPrefillStatus.Disabled,
        }),
      });

      expect(result.current.isDepositPrefillSkipped).toBe(false);
    });

    it('does not report prefill loading after a manual edit', () => {
      const { result, rerender } = runHook({
        transactionMeta: moneyAccountDepositMeta,
        payTokenBalanceUsd: 1000,
        depositPrefill: createDepositPrefillMock({
          isUncappedMaxPrefill: false,
          prefillAmount: '500',
          status: DepositPrefillStatus.Prefilled,
        }),
      });

      act(() => {
        result.current.updatePendingAmount('123');
      });

      // Transient hasPrefilled flicker on the same token must not swap the
      // typed amount for a skeleton.
      useDepositPrefillMock.mockReturnValue(
        createDepositPrefillMock({
          isUncappedMaxPrefill: false,
          prefillAmount: undefined,
          status: DepositPrefillStatus.Loading,
        }),
      );

      act(() => {
        rerender();
      });

      expect(result.current.isDepositPrefillLoading).toBe(false);
      expect(result.current.amountFiat).toBe('123');
    });

    it('applies the new token prefill after a pay token change', () => {
      const { result, rerender } = runHook({
        transactionMeta: moneyAccountDepositMeta,
        payTokenAddress: '0xtokena',
        payTokenBalanceUsd: 1000,
        depositPrefill: createDepositPrefillMock({
          isUncappedMaxPrefill: false,
          prefillAmount: '500',
          status: DepositPrefillStatus.Prefilled,
        }),
      });

      act(() => {
        result.current.updatePendingAmount('123');
      });

      jest
        .mocked(useTransactionPayTokenModule.useTransactionPayToken)
        .mockReturnValue({
          payToken: {
            assetId: 'eip155:1/erc20:0xtokenb',
            balanceUsd: '2000',
          } as unknown as ReturnType<
            typeof useTransactionPayTokenModule.useTransactionPayToken
          >['payToken'],
          setPayToken: jest.fn(),
          isNative: false,
        });

      // Token switch releases the previous prefill, then commits the new
      // token's 50%/100% amount — overwriting any typed value.
      useDepositPrefillMock.mockReturnValue(
        createDepositPrefillMock({
          isUncappedMaxPrefill: false,
          prefillAmount: undefined,
          status: DepositPrefillStatus.Loading,
        }),
      );

      act(() => {
        rerender();
      });

      expect(result.current.isDepositPrefillLoading).toBe(true);

      useDepositPrefillMock.mockReturnValue(
        createDepositPrefillMock({
          isUncappedMaxPrefill: false,
          prefillAmount: '1000',
          status: DepositPrefillStatus.Prefilled,
        }),
      );

      act(() => {
        rerender();
      });

      expect(result.current.amountFiat).toBe('1000');
    });

    it('skips prefillMaxOnLoad when deposit prefill is enabled', () => {
      const { result } = runHook({
        transactionMeta: moneyAccountDepositMeta,
        prefillMaxOnLoad: true,
        payTokenBalanceUsd: 1000,
        depositPrefill: createDepositPrefillMock({
          isUncappedMaxPrefill: false,
          prefillAmount: '500',
          status: DepositPrefillStatus.Prefilled,
        }),
      });

      expect(result.current.amountFiat).toBe('500');
      expect(setIsMaxAmountMock).not.toHaveBeenCalledWith(
        moneyAccountDepositMeta.id,
        true,
      );
    });
  });

  describe('money account deposit max precision', () => {
    const moneyAccountDepositMeta = {
      ...MOCK_TRANSACTION_META,
      type: TransactionType.moneyAccountDeposit,
    } as TransactionMeta;

    const depositMaxPayToken = {
      payTokenBalanceUsd: 2.246912,
      payTokenBalanceRaw: '1123456',
      payTokenDecimals: 6,
      tokenFiatRate: 2,
      transactionMeta: moneyAccountDepositMeta,
    };

    it('submits exact balanceRaw for Max deposits and sets isMaxAmount', () => {
      const updateTokenAmountMock = jest.fn();
      const { result } = runHook({
        ...depositMaxPayToken,
        updateTokenAmountMock,
      });

      act(() => {
        result.current.updatePendingAmountPercentage(100);
      });

      // 1123456 × 10^-6 = 1.123456, not the fiat roundtrip 2.24 ÷ 2 = 1.12
      expect(updateTokenAmountMock).toHaveBeenCalledWith('1.123456');
      expect(result.current.amountFiat).toBe('2.24');
      expect(setIsMaxAmountMock).toHaveBeenCalledWith(
        moneyAccountDepositMeta.id,
        true,
        {
          isAtomicMaxAllowed: false,
          isMoneyAccountDeposit: true,
          sourceAccountAddress: undefined,
          sourceBalanceRaw: '1123456',
          sourceChainId: '0x1',
          sourceTokenAddress: '0xpaytoken',
        },
      );
    });

    it('keeps the amount pending while Max is still the committed token', () => {
      const updateTokenAmountMock = jest.fn();
      const { result, rerender } = runHook({
        ...depositMaxPayToken,
        isMaxAmount: true,
        requiredTokens: [{ amountUsd: '2.25' }],
        updateTokenAmountMock,
      });

      updateTokenAmountMock.mockClear();

      act(() => {
        result.current.updatePendingAmount('1');
      });

      // The field updates immediately. Confirm stays pending until Pay commits
      // that amount, including while Max has not cleared yet.
      expect(result.current.amountFiat).toBe('1');
      expect(result.current.isAmountPending).toBe(true);

      act(() => {
        jest.advanceTimersByTime(500);
      });

      expect(updateTokenAmountMock).not.toHaveBeenCalled();
      expect(result.current.isAmountPending).toBe(true);

      jest
        .mocked(
          useTransactionPayDataModule.useTransactionPayPrimaryRequiredToken,
        )
        .mockReturnValue({
          amountUsd: '1',
          skipIfBalance: false,
        } as ReturnType<
          typeof useTransactionPayDataModule.useTransactionPayPrimaryRequiredToken
        >);

      rerender();

      expect(result.current.isAmountPending).toBe(false);
    });

    it('keeps a typed amount pending while Max still displays the previous quote', () => {
      const { result, rerender } = runHook({
        isMaxAmount: true,
        requiredTokens: [{ amountUsd: '50' }],
        totals: {
          isInputBased: false,
          targetAmount: { usd: '50' },
        } as TransactionPayTotals,
      });

      act(() => {
        result.current.updatePendingAmount('1');
      });

      // The field still shows the quote target until isMaxAmount clears.
      expect(result.current.amountFiat).toBe('50');
      expect(result.current.isAmountPending).toBe(true);

      jest
        .mocked(useTransactionPayDataModule.useTransactionPayIsMaxAmount)
        .mockReturnValue(false);

      rerender();

      expect(result.current.amountFiat).toBe('1');
      expect(result.current.isAmountPending).toBe(true);
    });

    it('prefers live funding-account balanceRaw over a stale payToken snapshot', () => {
      const updateTokenAmountMock = jest.fn();
      const { result } = runHook({
        payTokenBalanceUsd: 2.246912,
        // Stale/empty controller snapshot — prefill historically hit this.
        payTokenBalanceRaw: undefined,
        livePayTokenBalanceRaw: '1123456',
        payTokenDecimals: 6,
        tokenFiatRate: 2,
        transactionMeta: moneyAccountDepositMeta,
        updateTokenAmountMock,
      });

      act(() => {
        result.current.updatePendingAmountPercentage(100);
      });

      expect(updateTokenAmountMock).toHaveBeenCalledWith('1.123456');
      expect(updateTokenAmountMock).not.toHaveBeenCalledWith('1.12');
    });

    it('uses the lesser of live and snapshot raw so Max never exceeds either', () => {
      const updateTokenAmountMock = jest.fn();
      const { result } = runHook({
        payTokenBalanceUsd: 2.246912,
        // Snapshot lower than live — never submit more than either balance.
        payTokenBalanceRaw: '1000000',
        livePayTokenBalanceRaw: '1123456',
        payTokenDecimals: 6,
        tokenFiatRate: 2,
        transactionMeta: moneyAccountDepositMeta,
        updateTokenAmountMock,
      });

      act(() => {
        result.current.updatePendingAmountPercentage(100);
      });

      expect(updateTokenAmountMock).toHaveBeenCalledWith('1');
      expect(updateTokenAmountMock).not.toHaveBeenCalledWith('1.123456');
    });

    it('does not overwrite the raw Max amount with the fiat-derived value after debounce', () => {
      const updateTokenAmountMock = jest.fn();
      const { result } = runHook({
        ...depositMaxPayToken,
        updateTokenAmountMock,
      });

      act(() => {
        result.current.updatePendingAmountPercentage(100);
      });
      updateTokenAmountMock.mockClear();

      act(() => {
        jest.advanceTimersByTime(500);
      });

      expect(updateTokenAmountMock).toHaveBeenCalledWith('1.123456');
      expect(updateTokenAmountMock).not.toHaveBeenCalledWith('1.12');
    });

    it('uses the raw balance percentage for a sub-100% no-fee deposit', () => {
      const updateTokenAmountMock = jest.fn();
      const { result } = runHook({
        ...depositMaxPayToken,
        updateTokenAmountMock,
      });

      act(() => {
        result.current.updatePendingAmountPercentage(50);
      });

      // 50% of 1123456 raw, ROUND_DOWN = 561728 → 0.561728
      // (not the fiat roundtrip 1.12 ÷ 2 = 0.56)
      expect(updateTokenAmountMock).toHaveBeenCalledWith('0.561728');
      expect(setIsMaxAmountMock).not.toHaveBeenCalled();
    });

    it('does not overwrite the raw percentage amount with the fiat-derived value after debounce', () => {
      const updateTokenAmountMock = jest.fn();
      const { result } = runHook({
        ...depositMaxPayToken,
        updateTokenAmountMock,
      });

      act(() => {
        result.current.updatePendingAmountPercentage(50);
      });
      updateTokenAmountMock.mockClear();

      act(() => {
        jest.advanceTimersByTime(500);
      });

      expect(updateTokenAmountMock).toHaveBeenCalledWith('0.561728');
      expect(updateTokenAmountMock).not.toHaveBeenCalledWith('0.56');
    });

    it('uses the fiat-derived amount for a sub-100% deposit when the pay token is not no-fee', () => {
      const updateTokenAmountMock = jest.fn();
      const { result } = runHook({
        ...depositMaxPayToken,
        isNoFeePayToken: false,
        updateTokenAmountMock,
      });

      act(() => {
        result.current.updatePendingAmountPercentage(50);
      });

      // 50% of 2.246912 rounded down = 1.12, ÷ 2 = 0.56
      expect(updateTokenAmountMock).toHaveBeenCalledWith('0.56');
    });

    it('clears the raw Max override after manual input', () => {
      const updateTokenAmountMock = jest.fn();
      const { result } = runHook({
        ...depositMaxPayToken,
        updateTokenAmountMock,
      });

      act(() => {
        result.current.updatePendingAmountPercentage(100);
      });
      act(() => {
        result.current.updatePendingAmount('7');
      });
      act(() => {
        jest.advanceTimersByTime(500);
      });

      // amountFiat = 7, amountHuman = 7 ÷ 2 = 3.5
      expect(updateTokenAmountMock).toHaveBeenCalledWith('3.5');
    });

    it('does not use the raw balance for Max on non-deposit transactions', () => {
      const updateTokenAmountMock = jest.fn();
      const { result } = runHook({
        payTokenBalanceUsd: 2.246912,
        payTokenBalanceRaw: '1123456',
        payTokenDecimals: 6,
        tokenFiatRate: 2,
        updateTokenAmountMock,
      });

      act(() => {
        result.current.updatePendingAmountPercentage(100);
      });

      // 100% of 2.246912 rounded down = 2.24, ÷ 2 = 1.12
      expect(updateTokenAmountMock).toHaveBeenCalledWith('1.12');
      expect(setIsMaxAmountMock).toHaveBeenCalledWith(
        MOCK_TRANSACTION_META.id,
        true,
        { isMoneyAccountDeposit: false, sourceBalanceRaw: '1123456' },
      );
    });

    it('defaults to 6 decimals when payToken.decimals is missing', () => {
      const updateTokenAmountMock = jest.fn();
      const { result } = runHook({
        ...depositMaxPayToken,
        payTokenDecimals: undefined,
        updateTokenAmountMock,
      });

      act(() => {
        result.current.updatePendingAmountPercentage(100);
      });

      expect(updateTokenAmountMock).toHaveBeenCalledWith('1.123456');
    });

    it('uses the fiat-derived amount for Max when the pay token is not a no-fee token', () => {
      const updateTokenAmountMock = jest.fn();
      const { result } = runHook({
        ...depositMaxPayToken,
        isNoFeePayToken: false,
        updateTokenAmountMock,
      });

      act(() => {
        result.current.updatePendingAmountPercentage(100);
      });

      // The raw balance is denominated in the pay token, not mUSD, so a
      // non-1:1 token must go through the fiat conversion:
      // 100% of 2.246912 rounded down = 2.24, ÷ 2 = 1.12
      expect(updateTokenAmountMock).toHaveBeenCalledWith('1.12');
      expect(updateTokenAmountMock).not.toHaveBeenCalledWith('1.123456');
    });

    it('holds Max until override assets finish loading', () => {
      const updateTokenAmountMock = jest.fn();
      const { result, rerender } = runHook({
        ...depositMaxPayToken,
        isAccountTokensLoading: true,
        updateTokenAmountMock,
      });

      act(() => {
        result.current.updatePendingAmountPercentage(100);
      });

      expect(updateTokenAmountMock).not.toHaveBeenCalled();
      expect(setIsMaxAmountMock).not.toHaveBeenCalled();

      jest.advanceTimersByTime(300);
      jest.mocked(useAccountTokensLoading).mockReturnValue(false);
      act(() => {
        rerender();
      });

      expect(updateTokenAmountMock).toHaveBeenCalledWith('1.123456');
      expect(upsertTransactionUIMetricsFragment).toHaveBeenCalledWith(
        moneyAccountDepositMeta.id,
        {
          properties: expect.objectContaining({
            mm_pay_time_to_request_quote_ms: 300,
          }),
        },
      );
      expect(setIsMaxAmountMock).toHaveBeenCalledWith(
        moneyAccountDepositMeta.id,
        true,
        {
          isAtomicMaxAllowed: false,
          isMoneyAccountDeposit: true,
          sourceAccountAddress: undefined,
          sourceBalanceRaw: '1123456',
          sourceChainId: '0x1',
          sourceTokenAddress: '0xpaytoken',
        },
      );
    });

    it('holds Max until override assets finish loading for a non-no-fee token', () => {
      const updateTokenAmountMock = jest.fn();
      const { result, rerender } = runHook({
        ...depositMaxPayToken,
        isNoFeePayToken: false,
        isAccountTokensLoading: true,
        updateTokenAmountMock,
      });

      act(() => {
        result.current.updatePendingAmountPercentage(100);
      });

      // Max is offered for every non-native deposit token, so the stale-raw
      // hold must cover them too: `setIsMax` records the source balance
      // regardless of whether the amount comes from the raw or fiat path.
      expect(updateTokenAmountMock).not.toHaveBeenCalled();
      expect(setIsMaxAmountMock).not.toHaveBeenCalled();

      jest.mocked(useAccountTokensLoading).mockReturnValue(false);
      act(() => {
        rerender();
      });

      // Non-no-fee tokens are not 1:1 with mUSD, so the amount still comes
      // from the fiat conversion: 2.24 ÷ 2 = 1.12.
      expect(updateTokenAmountMock).toHaveBeenCalledWith('1.12');
      expect(setIsMaxAmountMock).toHaveBeenCalledWith(
        moneyAccountDepositMeta.id,
        true,
        {
          isAtomicMaxAllowed: false,
          isMoneyAccountDeposit: true,
          sourceAccountAddress: undefined,
          sourceBalanceRaw: '1123456',
          sourceChainId: '0x1',
          sourceTokenAddress: '0xpaytoken',
        },
      );
    });

    it('does not apply a held Max after the user types an amount', () => {
      const updateTokenAmountMock = jest.fn();
      const { result, rerender } = runHook({
        ...depositMaxPayToken,
        isAccountTokensLoading: true,
        updateTokenAmountMock,
      });

      act(() => {
        result.current.updatePendingAmountPercentage(100);
      });
      act(() => {
        result.current.updatePendingAmount('7');
      });

      jest.mocked(useAccountTokensLoading).mockReturnValue(false);
      updateTokenAmountMock.mockClear();
      setIsMaxAmountMock.mockClear();
      act(() => {
        rerender();
      });

      expect(updateTokenAmountMock).not.toHaveBeenCalledWith('1.123456');
      expect(setIsMaxAmountMock).not.toHaveBeenCalled();
    });

    it('falls back to the fiat-derived amount when balanceRaw is missing', () => {
      const updateTokenAmountMock = jest.fn();
      const { result } = runHook({
        payTokenBalanceUsd: 2.246912,
        tokenFiatRate: 2,
        transactionMeta: moneyAccountDepositMeta,
        updateTokenAmountMock,
      });

      act(() => {
        result.current.updatePendingAmountPercentage(100);
      });

      expect(updateTokenAmountMock).toHaveBeenCalledWith('1.12');
      expect(setIsMaxAmountMock).toHaveBeenCalledWith(
        moneyAccountDepositMeta.id,
        true,
        {
          isAtomicMaxAllowed: false,
          isMoneyAccountDeposit: true,
          sourceAccountAddress: undefined,
          sourceChainId: '0x1',
          sourceTokenAddress: '0xpaytoken',
        },
      );
    });
  });

  describe('infinite loop prevention', () => {
    it('does not trigger infinite updates when updateTokenAmount callback is recreated', () => {
      const updateTokenAmountMock = jest.fn();
      const { result, rerender } = runHook({
        disableUpdate: false,
        updateTokenAmountMock,
      });

      // User types amount
      act(() => {
        result.current.updatePendingAmount('50');
      });

      // Fast-forward through debounce
      act(() => {
        jest.advanceTimersByTime(500);
      });

      // Should have been called once
      expect(updateTokenAmountMock).toHaveBeenCalledTimes(1);
      expect(updateTokenAmountMock).toHaveBeenCalledWith('50');

      // Clear the mock to track new calls
      updateTokenAmountMock.mockClear();

      // Simulate callback recreation (as would happen from Redux updates)
      // by creating a new mock and rerendering
      const newUpdateTokenAmountMock = jest.fn();
      jest
        .mocked(useUpdateTokenAmountModule.useUpdateTokenAmount)
        .mockReturnValue({
          updateTokenAmount: newUpdateTokenAmountMock,
          isUpdating: false,
        });

      // Rerender to trigger the effect that recreates the debounced function
      rerender();

      // Fast-forward to ensure no debounced calls are pending
      act(() => {
        jest.advanceTimersByTime(1000);
      });

      // The new callback should NOT have been called automatically
      // (this was the bug - callback recreation was triggering the effect)
      expect(newUpdateTokenAmountMock).not.toHaveBeenCalled();
    });

    it('only calls updateTokenAmount when amountHuman actually changes, not when callback recreates', () => {
      const updateTokenAmountMock = jest.fn();
      const { result, rerender } = runHook({
        disableUpdate: false,
        tokenFiatRate: 2,
        isMaxAmount: true,
        requiredTokens: [{ amountUsd: '100', skipIfBalance: false }],
        updateTokenAmountMock,
      });

      // Initial render - amountHuman is 50 (100 / 2)
      // Fast-forward to clear any initial debounce calls
      act(() => {
        jest.advanceTimersByTime(500);
      });

      const initialCallCount = updateTokenAmountMock.mock.calls.length;

      // Simulate multiple callback recreations without amountHuman changing
      for (let i = 0; i < 5; i++) {
        const newMock = jest.fn();
        jest
          .mocked(useUpdateTokenAmountModule.useUpdateTokenAmount)
          .mockReturnValue({
            updateTokenAmount: newMock,
            isUpdating: false,
          });

        rerender();

        act(() => {
          jest.advanceTimersByTime(500);
        });

        // Should not have triggered additional calls
        expect(newMock).not.toHaveBeenCalled();
      }

      // Verify no additional calls were made
      expect(updateTokenAmountMock).toHaveBeenCalledTimes(initialCallCount);
    });

    it('does not call updateTokenAmount when amountUsd changes while isMaxAmount is true', () => {
      const updateTokenAmountMock = jest.fn();
      const { rerender } = runHook({
        disableUpdate: false,
        isMaxAmount: true,
        tokenFiatRate: 2,
        requiredTokens: [{ amountUsd: '100', skipIfBalance: false }],
        updateTokenAmountMock,
      });

      // Clear any initial calls from mount
      act(() => {
        jest.advanceTimersByTime(500);
      });
      updateTokenAmountMock.mockClear();

      // Simulate QuoteRefresher updating amountUsd (price movement)
      jest
        .mocked(
          useTransactionPayDataModule.useTransactionPayPrimaryRequiredToken,
        )
        .mockReturnValue({
          amountUsd: '100.01',
          skipIfBalance: false,
        } as unknown as ReturnType<
          typeof useTransactionPayDataModule.useTransactionPayPrimaryRequiredToken
        >);

      rerender();
      act(() => {
        jest.advanceTimersByTime(500);
      });

      // Must NOT call updateTokenAmount — doing so restarts the quote cycle
      expect(updateTokenAmountMock).not.toHaveBeenCalled();
    });
  });

  describe('money-account withdraw balance recovery', () => {
    function setupWithdrawRecovery(rejectedAmount: string) {
      const updateTokenAmountMock = jest.fn();
      jest
        .mocked(
          TransactionPayControllerActions.getRejectedMoneyAccountWithdrawAmount,
        )
        .mockReturnValue(rejectedAmount);

      const transactionMeta = {
        ...MOCK_TRANSACTION_META,
        type: TransactionType.moneyAccountWithdraw,
      } as TransactionMeta;
      jest
        .mocked(useUpdateTokenAmountModule.useUpdateTokenAmount)
        .mockReturnValue({
          updateTokenAmount: updateTokenAmountMock,
          isUpdating: false,
        });
      jest
        .mocked(useTransactionPayTokenModule.useTransactionPayToken)
        .mockReturnValue({
          payToken: undefined,
          setPayToken: jest.fn(),
          isNative: false,
        });
      jest
        .mocked(usePayWithNoFeeTokenModule.usePayWithNoFeeToken)
        .mockReturnValue({
          isNoFeeToken: () => false,
          renderNoFeeTag: () => null,
        });
      jest
        .mocked(usePayTokenAccountBalanceModule.usePayTokenAccountBalance)
        .mockReturnValue({
          balanceUsd: '0',
          balanceRaw: '0',
          isLiveBalance: false,
          isBalanceUsdKnown: false,
        });
      jest
        .mocked(useTransactionPayDataModule.useTransactionPayRequiredTokens)
        .mockReturnValue([]);
      jest
        .mocked(
          useTransactionPayDataModule.useTransactionPayPrimaryRequiredToken,
        )
        .mockReturnValue(undefined);
      jest
        .mocked(useTransactionPayDataModule.useTransactionPayTotals)
        .mockReturnValue(
          {} as ReturnType<
            typeof useTransactionPayDataModule.useTransactionPayTotals
          >,
        );
      jest
        .mocked(useTransactionPayDataModule.useTransactionPayIsMaxAmount)
        .mockReturnValue(false);
      jest
        .mocked(useTransactionPayDataModule.useIsTransactionPayLoading)
        .mockReturnValue(false);
      jest.mocked(useTokenFiatRatesModule.useTokenFiatRate).mockReturnValue(1);
      useDepositPrefillMock.mockReturnValue(DISABLED_DEPOSIT_PREFILL);
      jest.mocked(useAccountTokensLoading).mockReturnValue(false);
      jest.mocked(useMoneyAccountWithdrawableFiat).mockReturnValue({
        isLoading: false,
        withdrawableFiatRaw: undefined,
        withdrawableFiatFormatted: undefined,
      });

      return { transactionMeta, updateTokenAmountMock };
    }

    it('re-encodes a refused withdraw amount once balanceUsdOverride covers it', () => {
      const { transactionMeta, updateTokenAmountMock } =
        setupWithdrawRecovery('600');

      let currentBalance = 500;
      const { result, rerender } = renderHookWithConfirmContextProvider(
        () =>
          useTransactionCustomAmount({
            balanceUsdOverride: currentBalance,
            currency: 'usd',
            disableUpdate: false,
          }),
        getMockConfirmStateForTransaction(transactionMeta),
      );

      act(() => {
        result.current.updatePendingAmount('600');
      });
      act(() => {
        jest.advanceTimersByTime(500);
      });
      updateTokenAmountMock.mockClear();

      // Still below the refused 600: do not retry yet.
      currentBalance = 550;
      rerender();
      expect(updateTokenAmountMock).not.toHaveBeenCalled();

      // Now covers 600: re-encode the refused amount.
      currentBalance = 700;
      rerender();
      expect(updateTokenAmountMock).toHaveBeenCalledTimes(1);
      expect(updateTokenAmountMock).toHaveBeenCalledWith('600');
    });

    it('does not re-encode an old refused amount when a newer amount is typed', () => {
      const { transactionMeta, updateTokenAmountMock } =
        setupWithdrawRecovery('600');

      let currentBalance = 500;
      const { result, rerender } = renderHookWithConfirmContextProvider(
        () =>
          useTransactionCustomAmount({
            balanceUsdOverride: currentBalance,
            currency: 'usd',
            disableUpdate: false,
          }),
        getMockConfirmStateForTransaction(transactionMeta),
      );

      act(() => {
        result.current.updatePendingAmount('600');
      });
      act(() => {
        jest.advanceTimersByTime(500);
      });
      updateTokenAmountMock.mockClear();

      // User types a newer amount (debounced, not yet flushed) while balance rises.
      act(() => {
        result.current.updatePendingAmount('650');
      });
      currentBalance = 700;
      rerender();
      expect(updateTokenAmountMock).not.toHaveBeenCalled();
    });
  });
});
