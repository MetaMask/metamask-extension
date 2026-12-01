import { createSelector } from 'reselect';
import { getBooleanFeatureFlag } from '../../shared/lib/remote-feature-flag-utils';
import { getRemoteFeatureFlags } from '../../shared/lib/selectors/remote-feature-flags';

export const HOMEPAGE_BALANCE_BREAKDOWN_FLAG_NAME =
  'homepageBalanceBreakdownEnabled';

/**
 * Selects whether the homepage balance breakdown is enabled: the hero total
 * and 24h change across products, the per-product rows under the coin
 * buttons, and the removal of the standalone Money card.
 *
 * @param state - The MetaMask state object.
 * @returns Whether the homepage balance breakdown is enabled.
 */
export const selectHomepageBalanceBreakdownEnabled = createSelector(
  getRemoteFeatureFlags,
  (remoteFeatureFlags) =>
    getBooleanFeatureFlag(
      remoteFeatureFlags?.[HOMEPAGE_BALANCE_BREAKDOWN_FLAG_NAME],
      false,
    ),
);
