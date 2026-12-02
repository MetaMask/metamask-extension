import type { BalanceSliceStatus } from './types';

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
 * Status of the Perps slice. Trading eligibility must not hide funds, because
 * geo-blocked users can still view and withdraw their Perps balance, so only
 * the feature flag makes the slice ineligible.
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
