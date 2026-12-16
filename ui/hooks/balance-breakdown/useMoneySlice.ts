import { useMemo } from 'react';
import type {
  BalanceSlice,
  BalanceSliceStatus,
  FiatConverter,
} from '../../../shared/lib/balance-breakdown/types';
import { useMoneyAccountBalance } from '../money/useMoneyAccountBalance';
import { useMoneyAccountInfo } from '../money/useMoneyAccountInfo';
import { useMoneyVaultApy } from '../money/useMoneyVaultApy';

/**
 * Status of the Money slice.
 *
 * @param params - The status inputs.
 * @param params.hasMoneyAccount - The user has a Money account.
 * @param params.isBalanceLoading - The Money balance is loading.
 * @param params.isBalanceFetchError - The Money balance failed to load.
 * @param params.hasTokenTotal - The Money balance is known.
 * @returns The Money slice status.
 */
export function getMoneySliceStatus({
  hasMoneyAccount,
  isBalanceLoading,
  isBalanceFetchError,
  hasTokenTotal,
}: {
  hasMoneyAccount: boolean;
  isBalanceLoading: boolean;
  isBalanceFetchError: boolean;
  hasTokenTotal: boolean;
}): BalanceSliceStatus {
  if (!hasMoneyAccount) {
    return 'ineligible';
  }
  if (isBalanceFetchError) {
    return 'error';
  }
  if (isBalanceLoading || !hasTokenTotal) {
    return 'loading';
  }
  return 'ready';
}

/**
 * The Money slice, with mobile's status rules.
 *
 * @param toUserCurrency - Converts the USD-pegged Money balance into the
 * user's currency.
 * @returns The Money slice.
 */
export function useMoneySlice(toUserCurrency: FiatConverter): BalanceSlice {
  const { isMoneyAccountFeatureEnabled, hasMoneyAccount } =
    useMoneyAccountInfo();
  const { tokenTotal, isBalanceLoading, isBalanceFetchError } =
    useMoneyAccountBalance({ enabled: isMoneyAccountFeatureEnabled });
  const { apyPercent, isApyLoading } = useMoneyVaultApy({
    enabled: isMoneyAccountFeatureEnabled && hasMoneyAccount,
  });

  const moneyStatus = getMoneySliceStatus({
    hasMoneyAccount,
    isBalanceLoading,
    isBalanceFetchError,
    hasTokenTotal: tokenTotal !== undefined,
  });

  const convertedValue =
    moneyStatus === 'ready' && tokenTotal !== undefined
      ? toUserCurrency(tokenTotal.toNumber())
      : undefined;
  const status =
    moneyStatus === 'ready' && convertedValue === undefined
      ? 'error'
      : moneyStatus;
  const valueFiat =
    status === 'ready' && convertedValue !== undefined ? convertedValue : 0;
  const apyLoading = hasMoneyAccount && isApyLoading;
  const visibleApyPercent =
    hasMoneyAccount && !apyLoading && apyPercent !== undefined
      ? apyPercent
      : undefined;

  return useMemo(
    () => ({
      key: 'money' as const,
      isVisible: hasMoneyAccount,
      valueFiat,
      status,
      apyPercent: visibleApyPercent,
      apyLoading,
    }),
    [apyLoading, hasMoneyAccount, status, valueFiat, visibleApyPercent],
  );
}
