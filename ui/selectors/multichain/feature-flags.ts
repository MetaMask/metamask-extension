// TODO: remove dead code in this file and related files now that code fences are gone

import { createSelector } from 'reselect';
import { isMultichainFeatureEnabled } from '../../../shared/lib/multichain-feature-flags';
import { getBooleanFeatureFlag } from '../../../shared/lib/remote-feature-flag-utils';
import { EXTENSION_TRUST_AND_SECURITY_TDP_FLAG } from '../../../shared/lib/assets/security-trust-feature-flags';
import {
  TOKEN_DETAILS_ADVANCED_CHARTS_FLAG,
  TOKEN_DETAILS_ADVANCED_CHARTS_THEMING_FLAG,
} from '../../../shared/lib/assets/advanced-charts-feature-flags';
import { getRemoteFeatureFlags } from '../../../shared/lib/selectors/remote-feature-flags';

export {
  BFT_CHILD_PREFERENCES,
  getIsBasicFunctionalityConsolidationEnabled,
  getIsBasicFunctionalityToggleEnabled,
  getShouldShowBasicFunctionalityMigrationModal,
  getShouldShowBasicFunctionalityMigrationToast,
} from './basic-functionality';

/**
 * Get the state of the `bitcoinAccounts` feature flag with version check.
 *
 * @param _state - The MetaMask state object
 * @returns The state of the `bitcoinAccounts` feature flag.
 */
export const getIsBitcoinSupportEnabled = createSelector(
  getRemoteFeatureFlags,
  ({ bitcoinAccounts }) => {
    // When bitcoin is not enabled, always return false
    let enabled = false;
    enabled = isMultichainFeatureEnabled(bitcoinAccounts);
    return enabled;
  },
);

/**
 * Get the state of the `solanaAccounts` feature flag with version check.
 *
 * @param _state - The MetaMask state object
 * @returns The state of the `solanaAccounts` feature flag.
 */
export const getIsSolanaSupportEnabled = createSelector(
  getRemoteFeatureFlags,
  ({ solanaAccounts }) => isMultichainFeatureEnabled(solanaAccounts),
);

/**
 * Get the state of the `tronSupportEnabled` remote feature flag.
 *
 * @param _state - The MetaMask state object
 * @returns The state of the `tronSupportEnabled` remote feature flag.
 */
export const getIsTronSupportEnabled = createSelector(
  getRemoteFeatureFlags,
  ({ tronAccounts }) => {
    let enabled = false;
    enabled = isMultichainFeatureEnabled(tronAccounts);
    return enabled;
  },
);

/**
 * Get the state of the `stellarAccounts` remote feature flag.
 *
 * @param _state - The MetaMask state object
 * @returns The state of the `stellarAccounts` remote feature flag.
 */
export const getIsStellarSupportEnabled = createSelector(
  getRemoteFeatureFlags,
  ({ stellarAccounts }) => {
    let enabled = false;
    enabled = isMultichainFeatureEnabled(stellarAccounts);
    return enabled;
  },
);

/**
 * Get the state of the `solanaTestnetsEnabled` remote feature flag.
 *
 * @param _state - The MetaMask state object
 * @returns The state of the `solanaTestnetsEnabled` remote feature flag.
 */
export const getIsSolanaTestnetSupportEnabled = createSelector(
  getRemoteFeatureFlags,
  ({ solanaTestnetsEnabled }) => Boolean(solanaTestnetsEnabled),
);

/**
 * Get the state of the `bitcoinTestnetsEnabled` remote feature flag.
 *
 * @param _state - The MetaMask state object
 * @returns The state of the `bitcoinTestnetsEnabled` remote feature flag.
 */
export const getIsBitcoinTestnetSupportEnabled = createSelector(
  getRemoteFeatureFlags,
  ({ bitcoinTestnetsEnabled }) => Boolean(bitcoinTestnetsEnabled),
);

/**
 * Get the state of the `tronTestnetsEnabled` remote feature flag.
 *
 * @param _state - The MetaMask state object
 * @returns The state of the `tronTestnetsEnabled` remote feature flag.
 */
export const getIsTronTestnetSupportEnabled = createSelector(
  getRemoteFeatureFlags,
  ({ tronTestnetsEnabled }) => Boolean(tronTestnetsEnabled),
);

export const getIsTransactionLabelsEnabled = createSelector(
  getRemoteFeatureFlags,
  ({ extensionTransactionLabels }) => Boolean(extensionTransactionLabels),
);

/**
 * Get the state of the `extensionUxTokenManagementFilter` remote feature flag.
 * When enabled, the asset list import-tokens entry point opens a full-screen
 * Token Management page where users can toggle tokens on/off, replacing the
 * legacy import-tokens modal.
 *
 * @param _state - The MetaMask state object
 * @returns boolean - True if the feature is enabled, false otherwise.
 */
export const getIsTokenManagementFilterEnabled = createSelector(
  getRemoteFeatureFlags,
  ({ extensionUxTokenManagementFilter }) =>
    getBooleanFeatureFlag(extensionUxTokenManagementFilter, false),
);

/**
 * Get the state of the `extensionUxNetworkManagement` remote feature flag.
 *
 * @param _state - The MetaMask state object
 * @returns boolean - True if the feature is enabled, false otherwise.
 */
export const getIsNetworkManagementEnabled = createSelector(
  getRemoteFeatureFlags,
  ({ extensionUxNetworkManagement }) =>
    getBooleanFeatureFlag(extensionUxNetworkManagement, false),
);

/**
 * Get the state of the `extensionUxChainlist` remote feature flag.
 *
 * @param _state - The MetaMask state object
 * @returns boolean - True if the feature is enabled, false otherwise.
 */
export const getIsChainlistEnabled = createSelector(
  getRemoteFeatureFlags,
  ({ extensionUxChainlist }) =>
    getBooleanFeatureFlag(extensionUxChainlist, false),
);

/**
 * Get the state of the `extensionUxChainlistV2` remote feature flag.
 * LaunchDarkly key: `extension-ux-chainlist-v-2`.
 *
 * When enabled, the add-network name field suggests Chainlist networks.
 * When disabled, Add from Chainlist stays the button behind
 * `extensionUxChainlist`.
 *
 * @param _state - The MetaMask state object
 * @returns boolean - True if the feature is enabled, false otherwise.
 */
export const getIsChainlistV2Enabled = createSelector(
  getRemoteFeatureFlags,
  (remoteFeatureFlags) =>
    getBooleanFeatureFlag(remoteFeatureFlags.extensionUxChainlistV2, false),
);

/**
 * Get the state of the `extensionTrustAndSecurityTdp` remote feature flag.
 * LD key: `extension-trust-and-security-tdp` (camelCased in extension state).
 *
 * @param _state - The MetaMask state object
 * @returns boolean - True when Security & Trust TDP surfaces should be shown.
 */
export const getIsSecurityTrustTdpEnabled = createSelector(
  getRemoteFeatureFlags,
  (remoteFeatureFlags) =>
    getBooleanFeatureFlag(
      remoteFeatureFlags[EXTENSION_TRUST_AND_SECURITY_TDP_FLAG],
      false,
    ),
);

/**
 * Get the state of the `extensionUXSearch` remote feature flag.
 *
 * @param _state - The MetaMask state object
 * @returns boolean - True if the feature is enabled, false otherwise.
 */
export const getIsDiscoverSearchEnabled = createSelector(
  getRemoteFeatureFlags,
  ({ extensionUXSearch }) => getBooleanFeatureFlag(extensionUXSearch, false),
);

/**
 * Whether Discover search promotes the Stocks section above Crypto when the
 * query exactly matches an RWA `rwaData.ticker` or company name.
 *
 * Remote flag key: `exploreSearchPromoteStocksExactTicker`. Defaults to false
 * when the flag is missing or invalid.
 *
 * @param _state - The MetaMask state object
 * @returns boolean - True if Stocks exact-match promotion is enabled.
 */
export const getIsDiscoverSearchPromoteStocksExactTickerEnabled =
  createSelector(
    getRemoteFeatureFlags,
    ({ exploreSearchPromoteStocksExactTicker }) =>
      getBooleanFeatureFlag(exploreSearchPromoteStocksExactTicker, false),
  );

/**
 * Selector that returns whether the TradingView advanced charts integration
 * should be shown on the Token Details Page.
 *
 * When enabled, the Token Details Page renders the TradingView advanced chart
 * iframe instead of the legacy Chart.js line chart.
 *
 * @param _state - The MetaMask state object
 * @returns boolean - True when the advanced chart integration should be shown.
 */
export const getIsAdvancedChartsEnabled = createSelector(
  getRemoteFeatureFlags,
  (remoteFeatureFlags) => {
    const rawFlagValue = remoteFeatureFlags[TOKEN_DETAILS_ADVANCED_CHARTS_FLAG];
    return getBooleanFeatureFlag(rawFlagValue, false);
  },
);

/**
 * Selector that returns whether the Token Details Page line chart should be
 * coloured by its range direction (green when the range is up, red when it is
 * down) rather than always green.
 *
 * Reuses the existing `--color-success-default` / `--color-error-default`
 * tokens; it introduces no new colours and does not affect candle mode, which
 * already draws green/red candles.
 *
 * @param _state - The MetaMask state object
 * @returns boolean - True when directional line-chart colouring should apply.
 */
export const getIsAdvancedChartsThemingEnabled = createSelector(
  getRemoteFeatureFlags,
  (remoteFeatureFlags) => {
    const rawFlagValue =
      remoteFeatureFlags[TOKEN_DETAILS_ADVANCED_CHARTS_THEMING_FLAG];
    return getBooleanFeatureFlag(rawFlagValue, false);
  },
);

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
