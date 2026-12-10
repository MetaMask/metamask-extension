import { createSelector } from 'reselect';
import { getBooleanFeatureFlag } from '../../shared/lib/remote-feature-flag-utils';
import { getRemoteFeatureFlags } from '../../shared/lib/selectors/remote-feature-flags';

export const CORE_UX_BALANCE_BREAKDOWN_FLAG_NAME = 'coreUxBalanceBreakdown';

/**
 * Selects whether the homepage balance breakdown is enabled: the hero total
 * and 24h change across products, the per-product rows under the coin
 * buttons, and the removal of the standalone Money card.
 *
 * @param state - The MetaMask state object.
 * @returns Whether the homepage balance breakdown is enabled.
 */
export const selectCoreUxBalanceBreakdownEnabled = createSelector(
  getRemoteFeatureFlags,
  (remoteFeatureFlags) =>
    getBooleanFeatureFlag(
      remoteFeatureFlags?.[CORE_UX_BALANCE_BREAKDOWN_FLAG_NAME],
      false,
    ),
);
