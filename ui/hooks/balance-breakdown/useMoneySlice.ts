import { useMemo } from 'react';
import {
  getIsMoneySliceVisible,
  getMoneySliceStatus,
  type BalanceSlice,
  type FiatConverter,
} from '../../../shared/lib/balance-breakdown';
import { useMoneyAccountBalance } from '../money/useMoneyAccountBalance';
import { useMoneyAccountInfo } from '../money/useMoneyAccountInfo';

/**
 * The Money slice, with mobile's visibility and status rules.
 *
 * The extension's availability gate folds the geo check into
 * `hasMoneyAccount` and returns no address for a blocked user, so an existing
 * balance cannot be shown to a geo-blocked user the way mobile does.
 *
 * @param toUserCurrency - Converts the USD-pegged Money balance into the
 * user's currency.
 * @returns The Money slice.
 */
export function useMoneySlice(toUserCurrency: FiatConverter): BalanceSlice {
  const { isMoneyAccountFeatureEnabled, hasMoneyAccount } =
    useMoneyAccountInfo();
  const {
    tokenTotal,
    isBalanceLoading,
    isBalanceFetchError,
    apyPercent,
    isApyLoading,
  } = useMoneyAccountBalance({ enabled: isMoneyAccountFeatureEnabled });

  const isMoneyAccountVisible = getIsMoneySliceVisible({
    isMoneyAccountAvailable: hasMoneyAccount,
    isMoneyAccountFeatureEnabled,
    hasMoneyAccount,
    hasNonZeroBalance: tokenTotal?.isZero() === false,
  });
  const moneyStatus = getMoneySliceStatus({
    isMoneyAccountVisible,
    hasMoneyAccount,
    isBalanceLoading,
    isBalanceFetchError,
    hasTokenTotal: tokenTotal !== undefined,
  });

  const convertedValue =
    moneyStatus === 'ready'
      ? toUserCurrency(tokenTotal?.toNumber() ?? 0)
      : undefined;
  const status =
    moneyStatus === 'ready' && convertedValue === undefined
      ? 'error'
      : moneyStatus;
  const valueFiat = status === 'ready' ? (convertedValue ?? 0) : 0;
  const apyLoading = isMoneyAccountVisible && isApyLoading;
  const visibleApyPercent =
    isMoneyAccountVisible && !apyLoading && apyPercent !== undefined
      ? apyPercent
      : undefined;

  return useMemo(
    () => ({
      key: 'money' as const,
      isVisible: isMoneyAccountVisible,
      valueFiat,
      status,
      apyPercent: visibleApyPercent,
      apyLoading,
    }),
    [apyLoading, isMoneyAccountVisible, status, valueFiat, visibleApyPercent],
  );
}
