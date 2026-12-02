import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import BigNumber from 'bignumber.js';
import {
  getPerpsBaselineVenueIds,
  getPerpsSliceStatus,
  type BalanceSlice,
  type FiatConverter,
} from '../../../shared/lib/balance-breakdown';
import { usePerpsLiveAccount } from '../perps/stream/usePerpsLiveAccount';
import { getIsPerpsExperienceAvailable } from '../../selectors/perps/feature-flags';
import { getUseExternalServices } from '../../selectors';
import {
  selectPerpsActiveProvider,
  selectPerpsInitializationState,
  selectPerpsPerpsBalances,
} from '../../selectors/perps-controller';

/**
 * The Perps slice: the live account total from the Perps stream and the
 * 1-day-ago account value from `PerpsController` state, with mobile's status
 * rules.
 *
 * The extension stream does not forward the aggregated-provider summary, so
 * the slice is never `partial` here.
 *
 * @param toUserCurrency - Converts the USD Perps balance into the user's
 * currency.
 * @returns The Perps slice.
 */
export function usePerpsSlice(toUserCurrency: FiatConverter): BalanceSlice {
  const isPerpsAvailable = useSelector(getIsPerpsExperienceAvailable);
  const useExternalServices = useSelector(getUseExternalServices);
  const isEnabled = Boolean(isPerpsAvailable && useExternalServices);
  const perpsBalances = useSelector(selectPerpsPerpsBalances);
  const activeProvider = useSelector(selectPerpsActiveProvider);
  const initializationState = useSelector(selectPerpsInitializationState);
  const { account, isInitialLoading } = usePerpsLiveAccount();

  const totalBalanceUsd = parseFloat(account?.totalBalance ?? '0') || 0;
  const convertedValue = toUserCurrency(totalBalanceUsd);

  const totalBalance1dAgoFiat = useMemo(() => {
    const venueIds = getPerpsBaselineVenueIds(account, activeProvider);
    if (venueIds.length === 0) {
      return undefined;
    }
    let totalUsd = 0;
    for (const providerId of venueIds) {
      const row = perpsBalances[providerId];
      const value1dAgo =
        row?.accountValue1dAgo === undefined
          ? undefined
          : new BigNumber(row.accountValue1dAgo);
      if (!value1dAgo?.isFinite()) {
        return undefined;
      }
      totalUsd += value1dAgo.toNumber();
    }
    return toUserCurrency(totalUsd);
  }, [account, perpsBalances, activeProvider, toUserCurrency]);

  const status = getPerpsSliceStatus({
    isEnabled,
    hasAccount: Boolean(account),
    hasConnectionError: initializationState === 'failed',
    isInitialLoading,
    hasConvertedValue: convertedValue !== undefined,
    isPartial: false,
  });

  return useMemo<BalanceSlice>(
    () => ({
      key: 'perps',
      isVisible: isEnabled,
      valueFiat:
        status === 'ready' || status === 'partial' ? (convertedValue ?? 0) : 0,
      status,
      value1dAgoFiat: status === 'ready' ? totalBalance1dAgoFiat : undefined,
    }),
    [convertedValue, isEnabled, status, totalBalance1dAgoFiat],
  );
}
