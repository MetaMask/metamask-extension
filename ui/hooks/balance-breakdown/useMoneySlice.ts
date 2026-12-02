import { useMemo } from 'react';
import type {
  BalanceSlice,
  BalanceSliceStatus,
  FiatConverter,
} from '../../../shared/lib/balance-breakdown';
import { useMoneyAccountBalance } from '../money/useMoneyAccountBalance';
import { useMoneyAccountInfo } from '../money/useMoneyAccountInfo';

/**
 * Whether the Money slice is exposed. A user who cannot open a new Money
 * account (for example a geo-blocked user) still sees an existing non-zero
 * balance.
 *
 * @param params - The visibility inputs.
 * @param params.isMoneyAccountAvailable - The Money feature flag is on and the
 * user is eligible for Money.
 * @param params.isMoneyAccountFeatureEnabled - The Money feature flag is on.
 * @param params.hasMoneyAccount - The user has a Money account.
 * @param params.hasNonZeroBalance - The Money account balance is known and
 * non-zero.
 * @returns Whether the Money slice is visible.
 */
export function getIsMoneySliceVisible({
  isMoneyAccountAvailable,
  isMoneyAccountFeatureEnabled,
  hasMoneyAccount,
  hasNonZeroBalance,
}: {
  isMoneyAccountAvailable: boolean;
  isMoneyAccountFeatureEnabled: boolean;
  hasMoneyAccount: boolean;
  hasNonZeroBalance: boolean;
}): boolean {
  return (
    isMoneyAccountAvailable ||
    (isMoneyAccountFeatureEnabled && hasMoneyAccount && hasNonZeroBalance)
  );
}

/**
 * Status of the Money slice before currency conversion.
 *
 * @param params - The status inputs.
 * @param params.isMoneyAccountVisible - Result of {@link getIsMoneySliceVisible}.
 * @param params.hasMoneyAccount - The user has a Money account.
 * @param params.isBalanceLoading - The Money balance is loading.
 * @param params.isBalanceFetchError - The Money balance failed to load.
 * @param params.hasTokenTotal - The Money balance is known.
 * @returns The Money slice status.
 */
export function getMoneySliceStatus({
  isMoneyAccountVisible,
  hasMoneyAccount,
  isBalanceLoading,
  isBalanceFetchError,
  hasTokenTotal,
}: {
  isMoneyAccountVisible: boolean;
  hasMoneyAccount: boolean;
  isBalanceLoading: boolean;
  isBalanceFetchError: boolean;
  hasTokenTotal: boolean;
}): BalanceSliceStatus {
  if (!isMoneyAccountVisible || !hasMoneyAccount) {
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
