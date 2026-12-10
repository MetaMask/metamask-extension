import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import BigNumber from 'bignumber.js';
import type {
  BalanceSlice,
  BalanceSliceStatus,
  FiatConverter,
} from '../../../shared/lib/balance-breakdown/types';
import { parsePerpsTotalBalance } from '../perps/perpsBalance';
import { usePerpsLiveAccount } from '../perps/stream/usePerpsLiveAccount';
import { getIsPerpsExperienceAvailable } from '../../selectors/perps/feature-flags';
import { getUseExternalServices } from '../../selectors';
import {
  selectPerpsActiveProvider,
  selectPerpsInitializationState,
  selectPerpsPerpsBalances,
} from '../../selectors/perps-controller';

/**
 * Status of the Perps slice.
 *
 * @param params - The status inputs.
 * @param params.isEnabled - The Perps feature flag is on.
 * @param params.hasAccount - A live Perps account is available.
 * @param params.hasConnectionError - The Perps connection failed.
 * @param params.isInitialLoading - The Perps account is loading for the first
 * time.
 * @param params.hasConvertedValue - The account total converted into the
 * user's currency.
 * @param params.isPartial - The aggregated total is missing at least one venue.
 * @returns The Perps slice status.
 */
export function getPerpsSliceStatus({
  isEnabled,
  hasAccount,
  hasConnectionError,
  isInitialLoading,
  hasConvertedValue,
  isPartial,
}: {
  isEnabled: boolean;
  hasAccount: boolean;
  hasConnectionError: boolean;
  isInitialLoading: boolean;
  hasConvertedValue: boolean;
  isPartial: boolean;
}): BalanceSliceStatus {
  if (!isEnabled) {
    return 'ineligible';
  }
  if (!hasAccount && hasConnectionError) {
    return 'error';
  }
  if (isInitialLoading || !hasAccount) {
    return 'loading';
  }
  if (!hasConvertedValue) {
    return 'error';
  }
  // A partial total (a venue failed to report) is not the complete portfolio
  // value, so it must not be presented as the full balance.
  if (isPartial) {
    return 'partial';
  }
  return 'ready';
}

type PerpsVenueAccount = {
  providerId?: string;
  providerStates?: Record<string, { status: string }>;
};

/**
 * Venues whose 1-day-ago balance belongs in the baseline for `account`'s live
 * total.
 *
 * Aggregated mode: only `available` venues. A `pending` or `unavailable` venue
 * contributes nothing to the live total, so counting its history would compare
 * a one-venue total against a two-venue baseline.
 * Direct mode: the single venue the account belongs to.
 *
 * @param account - The live Perps account state.
 * @param fallbackProviderId - The venue to use when the account has no
 * `providerId`.
 * @returns The venue ids to read the baseline from.
 */
export function getPerpsBaselineVenueIds(
  account: PerpsVenueAccount | null | undefined,
  fallbackProviderId: string,
): string[] {
  if (!account) {
    return [];
  }
  if (account.providerStates) {
    return Object.entries(account.providerStates)
      .filter(([, entry]) => entry.status === 'available')
      .map(([providerId]) => providerId);
  }
  return [account.providerId ?? fallbackProviderId];
}

/**
 * The Perps slice: the live account total from the Perps stream and the
 * 1-day-ago account value from `PerpsController` state, with mobile's status
 * rules.
 *
 * The extension stream does not forward the aggregated-provider summary, so
 * the slice is never `partial` here. An unparsable live total is shown as
 * zero and it does not carry the 1-day-ago baseline.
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

  const parsedTotalUsd = account
    ? parsePerpsTotalBalance(account.totalBalance ?? '')
    : null;
  const convertedValue = toUserCurrency(parsedTotalUsd ?? 0);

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
      value1dAgoFiat:
        status === 'ready' && parsedTotalUsd !== null
          ? totalBalance1dAgoFiat
          : undefined,
    }),
    [convertedValue, isEnabled, parsedTotalUsd, status, totalBalance1dAgoFiat],
  );
}
