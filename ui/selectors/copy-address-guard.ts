import { createSelector } from 'reselect';
import { TOKEN_CONTRACT_ADDRESS_COPY_GUARD_FLAG } from '../../shared/lib/copy-address-guard';
import { getBooleanFeatureFlag } from '../../shared/lib/remote-feature-flag-utils';
import { getRemoteFeatureFlags } from '../../shared/lib/selectors/remote-feature-flags';

/**
 * Gets whether the token contract address copy guard is enabled.
 *
 * @param state - The MetaMask state object
 * @returns True if copying a token contract address shows the warning toast
 */
export const getIsTokenContractAddressCopyGuardEnabled = createSelector(
  getRemoteFeatureFlags,
  (remoteFeatureFlags) =>
    getBooleanFeatureFlag(
      remoteFeatureFlags[TOKEN_CONTRACT_ADDRESS_COPY_GUARD_FLAG],
      false,
    ),
);
