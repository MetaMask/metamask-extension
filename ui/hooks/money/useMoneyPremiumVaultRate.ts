import { useEffect } from 'react';
import { useSelector } from 'react-redux';
import { useQuery } from '@metamask/react-data-query';
import type { PositionResponse } from '@metamask/money-account-api-data-service';
import { PRODUCT_TYPES } from '@metamask/subscription-controller';
import { MoneyAccountApiDataServiceQueryKeys } from '../../../shared/lib/money/query-keys';
import {
  findVault,
  parseCurrentApy,
  readVaultAddress,
} from '../../helpers/money/money-vault-state';
import {
  clearReportedMoneyQueryError,
  reportMoneyQueryErrorOnce,
} from '../../helpers/money/report-money-error';
import { selectMoneyVaultApyRemoteConfig } from '../../selectors/money/money-account-feature-flags';
import { getSubscriptionByProduct } from '../../selectors/subscription';
import { useMoneyAccountAvailability } from './use-money-account-availability';

const FIVE_MINUTES_MS = 5 * 60 * 1000;

export type UseMoneyPremiumVaultRateOptions = {
  enabled?: boolean;
  vaultAddress?: string;
  refetchInterval?: number | false;
};

export type UseMoneyPremiumVaultRateResult = {
  apyDecimal: number | undefined;
  isLoading: boolean;
};

/**
 * Resolves the live premium vault APY from `FETCH_POSITIONS` with remote
 * override and post-load fallback controls.
 *
 * @param options - Query and fallback vault controls.
 * @param options.enabled - Whether to fetch positions.
 * @param options.vaultAddress - Fallback premium boringVault address.
 * @param options.refetchInterval - Polling interval, or `false` when the caller polls.
 * @returns The resolved premium APY decimal and loading flag.
 */
export function useMoneyPremiumVaultRate({
  enabled = true,
  vaultAddress: fallbackVaultAddress,
  refetchInterval = FIVE_MINUTES_MS,
}: UseMoneyPremiumVaultRateOptions = {}): UseMoneyPremiumVaultRateResult {
  const plusSubscription = useSelector(
    (state: Parameters<typeof getSubscriptionByProduct>[0]) =>
      getSubscriptionByProduct(state, PRODUCT_TYPES.MONEY_ACCOUNT_PLUS),
  );
  const { premiumVaultApyFallback, premiumVaultApyOverride } = useSelector(
    selectMoneyVaultApyRemoteConfig,
  );
  // Use background availability rather than useMoneyAccountInfo so callers
  // outside a RouteMessengerProvider (FTUE splash, confirmation rows) work.
  const { availability, isLoading: isAvailabilityLoading } =
    useMoneyAccountAvailability({
      enabled: enabled && premiumVaultApyOverride === undefined,
    });
  const normalizedAddress = availability.isAvailable
    ? availability.address.toLowerCase()
    : undefined;

  const vaultAddress =
    readVaultAddress(plusSubscription?.paymentMethod) ?? fallbackVaultAddress;

  const shouldFetch = Boolean(enabled && normalizedAddress);

  const positionsQuery = useQuery<PositionResponse>({
    queryKey: [
      MoneyAccountApiDataServiceQueryKeys.FETCH_POSITIONS,
      normalizedAddress ?? '',
    ],
    enabled: shouldFetch,
    refetchInterval,
  });

  useEffect(() => {
    if (positionsQuery.isError) {
      reportMoneyQueryErrorOnce(
        'fetchPremiumVaultRate',
        '[Money Account] Premium vault APY fetch failed',
        positionsQuery.error,
        { query: 'fetchPositions' },
      );
    } else if (positionsQuery.data !== undefined) {
      clearReportedMoneyQueryError('fetchPremiumVaultRate');
    }
  }, [positionsQuery.isError, positionsQuery.error, positionsQuery.data]);

  if (premiumVaultApyOverride !== undefined) {
    return {
      apyDecimal: premiumVaultApyOverride,
      isLoading: false,
    };
  }

  const isLoading = Boolean(
    enabled &&
    (isAvailabilityLoading || (shouldFetch && positionsQuery.isLoading)),
  );
  const positions = positionsQuery.data?.positions;
  const premiumPosition = findVault(positions, vaultAddress, 'premium');
  const liveApyDecimal = parseCurrentApy(premiumPosition?.current_apy);

  const apyDecimal =
    liveApyDecimal ?? (isLoading ? undefined : premiumVaultApyFallback);

  return {
    apyDecimal,
    isLoading,
  };
}
