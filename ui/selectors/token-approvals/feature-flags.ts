import { createSelector } from 'reselect';
import { getRemoteFeatureFlags } from '../../../shared/lib/selectors/remote-feature-flags';

/**
 * Shape of the resolved `tokenApprovalsDashboard` remote feature flag.
 */
export type TokenApprovalsDashboardFeatureFlag = {
  enabled?: boolean;
};

/**
 * Returns whether the Token Approvals dashboard is shown in Permissions.
 *
 * @param state - The MetaMask Redux state.
 * @returns `true` when the `tokenApprovalsDashboard` flag has `enabled: true`.
 */
export const getIsTokenApprovalsDashboardEnabled = createSelector(
  getRemoteFeatureFlags,
  (remoteFeatureFlags) =>
    Boolean(
      (
        remoteFeatureFlags.tokenApprovalsDashboard as
          | TokenApprovalsDashboardFeatureFlag
          | undefined
      )?.enabled,
    ),
);
