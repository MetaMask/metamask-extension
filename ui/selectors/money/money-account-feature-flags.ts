import { createSelector } from 'reselect';
import { isObject } from '@metamask/type-utils';
import { getRemoteFeatureFlags } from '../../../shared/lib/selectors/remote-feature-flags';
import { getBooleanFeatureFlag } from '../../../shared/lib/remote-feature-flag-utils';
import {
  getMoneyDepositCtaTokenAddresses,
  isMoneyAccountEnabled,
  isMoneyActivityDetailsEnabled,
  isMoneyActivityMockDataEnabled,
  isMoneyEarningSectionEnabled,
  isMoneyHistoricalVaultShareValuationsEnabled,
  isMoneyHomeScreenCardEnabled,
  isMoneyTokenListItemCtaEnabled,
  isMoneyEarnBannerEnabled,
  isMoneyAssetOverviewBalanceCtaEnabled,
  isProSubscriptionEnabled,
} from '../../../shared/lib/money/feature-flags';
import {
  getMoneyAccountPremiumVaultConfig,
  getMoneyAccountVaultConfig,
} from '../../../shared/lib/money/vault-config';

/**
 * The APY controls from the `earnMoneyVaultApyControl` remote feature flag.
 */
export type MoneyVaultApyRemoteConfig = {
  /** Used when the live APY is unavailable (third-party outage). */
  vaultApyFallback: number | undefined;
  /** When configured, always shown instead of the live APY. */
  vaultApyOverride: number | undefined;
  /** Used when the live premium APY is unavailable (outage or pre-position). */
  premiumVaultApyFallback: number | undefined;
  /** When configured, always shown instead of the live premium APY. */
  premiumVaultApyOverride: number | undefined;
};

export const FALLBACK_MONEY_DEPOSIT_MIN_BALANCE = 0.01;

/**
 * Parses a raw flag value into a non-negative finite number.
 *
 * @param raw - The raw value, a number or a numeric string.
 * @returns The number, or `undefined` if it is not a non-negative finite
 * number.
 */
const parseNonNegativeFinite = (raw: unknown): number | undefined => {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 ? raw : undefined;
  }
  if (typeof raw === 'string') {
    const parsed = Number.parseFloat(raw);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
  }
  return undefined;
};

/**
 * Selects whether the `moneyEnableMoneyAccount` flag is on.
 *
 * Deliberately the same parser the background's availability gate calls
 * (`isMoneyAccountEnabled`) over the same `RemoteFeatureFlagController` state,
 * read here through its Redux mirror. One flag, one version-gate
 * interpretation, so the UI cannot disagree with the gate about whether the
 * feature is on.
 *
 * On its own this is **not** enough to show anything: an enabled flag with no
 * upgraded money account still shows nothing. Use `useMoneyAccountInfo`.
 *
 * @param state - The MetaMask state object.
 * @returns Whether the Money Account feature flag is enabled.
 */
export const selectMoneyAccountFeatureEnabled = createSelector(
  getRemoteFeatureFlags,
  isMoneyAccountEnabled,
);

/**
 * Selects whether the `moneyHomeScreenCardEnabled` flag is on.
 *
 * This flag controls whether the money balance is shown on the extension home.
 * If the money account is disabled generally, having this flag turned on will
 * still not show the balance
 *
 * @param state - The MetaMask state object.
 * @returns Whether the home screen Money card is enabled.
 */
export const selectMoneyHomeScreenCardEnabled = createSelector(
  getRemoteFeatureFlags,
  isMoneyHomeScreenCardEnabled,
);

/**
 * Selects whether the `subscriptionMoneyAccountOrangeEnabled` flag is on.
 *
 * @param state - The MetaMask state object.
 * @returns Whether the Pro subscription flag is enabled.
 */
export const selectProSubscriptionEnabled = createSelector(
  getRemoteFeatureFlags,
  isProSubscriptionEnabled,
);

/**
 * Selects whether the realized Earnings section on Money Home is enabled.
 *
 * @param state - The MetaMask state object.
 * @returns Whether the Earnings section is enabled.
 */
export const selectMoneyEarningSectionEnabled = createSelector(
  getRemoteFeatureFlags,
  isMoneyEarningSectionEnabled,
);

/**
 * Selects the Money Account vault config, or `undefined` when the flag is
 * unserved or malformed.
 *
 * @param state - The MetaMask state object.
 * @returns The parsed vault config, or `undefined`.
 */
export const selectMoneyAccountVaultConfig = createSelector(
  getRemoteFeatureFlags,
  getMoneyAccountVaultConfig,
);

/**
 * Selects the Money Account premium vault config, or `undefined` when the
 * flag is unserved or malformed.
 *
 * @param state - The MetaMask state object.
 * @returns The parsed premium vault config, or `undefined`.
 */
export const selectMoneyAccountPremiumVaultConfig = createSelector(
  getRemoteFeatureFlags,
  getMoneyAccountPremiumVaultConfig,
);

/**
 * Selects the Money vault APY fallback and override.
 *
 * @param state - The MetaMask state object.
 * @returns The APY fallback and override, each `undefined` when unconfigured.
 */
export const selectMoneyVaultApyRemoteConfig = createSelector(
  getRemoteFeatureFlags,
  (flags): MoneyVaultApyRemoteConfig => {
    const raw = flags?.earnMoneyVaultApyControl;
    const control = isObject(raw) ? raw : undefined;

    return {
      vaultApyFallback: parseNonNegativeFinite(control?.vaultApyFallback),
      vaultApyOverride: parseNonNegativeFinite(control?.vaultApyOverride),
      premiumVaultApyFallback: parseNonNegativeFinite(
        control?.premiumVaultApyFallback,
      ),
      premiumVaultApyOverride: parseNonNegativeFinite(
        control?.premiumVaultApyOverride,
      ),
    };
  },
);

/**
 * Selects the minimum wallet-asset balance required for Money deposits.
 *
 * @param state - The MetaMask state object.
 * @returns The minimum fiat balance, defaulting to one cent.
 */
export const selectMoneyDepositMinBalance = createSelector(
  getRemoteFeatureFlags,
  (flags): number =>
    parseNonNegativeFinite(flags?.earnMoneyDepositMinAssetBalance) ??
    FALLBACK_MONEY_DEPOSIT_MIN_BALANCE,
);

/**
 * Selects whether the optimized Money Account deposit quote pipeline is
 * enabled. Supports a plain boolean as well as the version-gated and
 * progressive-rollout flag shapes.
 *
 * @param state - The MetaMask state object.
 * @returns Whether the deposit quote pipeline is enabled.
 */
export const selectMoneyAccountDepositQuotePipelineEnabled = createSelector(
  getRemoteFeatureFlags,
  (flags) =>
    getBooleanFeatureFlag(flags?.moneyAccountDepositQuotePipeline, false),
);

/**
 * Selects whether Money Home should render curated mock activity rows.
 *
 * Remote `moneyActivityMockDataEnabled` (plain boolean) wins; otherwise the
 * `MM_MONEY_ACTIVITY_MOCK_DATA_ENABLED` env var is used. Defaults off.
 *
 * @param state - The MetaMask state object.
 * @returns Whether mock activity data is enabled.
 */
export const selectMoneyActivityMockDataEnabled = createSelector(
  getRemoteFeatureFlags,
  isMoneyActivityMockDataEnabled,
);

/**
 * Selects whether tapping a Money activity row should open transaction
 * details.
 *
 * Remote `moneyEnableActivityDetails` (plain boolean) wins; otherwise the
 * `MM_MONEY_ENABLE_ACTIVITY_DETAILS` env var is used. Defaults off.
 *
 * @param state - The MetaMask state object.
 * @returns Whether activity details navigation is enabled.
 */
export const selectMoneyActivityDetailsEnabled = createSelector(
  getRemoteFeatureFlags,
  isMoneyActivityDetailsEnabled,
);

/**
 * Selects whether card spend and cashback rows use historical vault-share
 * valuations.
 *
 * @param state - The MetaMask state object.
 * @returns Whether historical vault-share valuations are enabled.
 */
export const selectMoneyEnableHistoricalVaultShareValuations = createSelector(
  getRemoteFeatureFlags,
  isMoneyHistoricalVaultShareValuationsEnabled,
);

/**
 * Selects whether the token list row Money deposit CTA is enabled.
 *
 * @param state - The MetaMask state object.
 * @returns Whether the token list row CTA is enabled.
 */
export const selectMoneyTokenListItemCtaEnabled = createSelector(
  getRemoteFeatureFlags,
  isMoneyTokenListItemCtaEnabled,
);

/**
 * Selects whether the token details Money earn banner is enabled.
 *
 * @param state - The MetaMask state object.
 * @returns Whether the earn banner is enabled.
 */
export const selectMoneyEarnBannerEnabled = createSelector(
  getRemoteFeatureFlags,
  isMoneyEarnBannerEnabled,
);

/**
 * Selects whether the token details "Your balance" Money earn CTA is enabled.
 *
 * @param state - The MetaMask state object.
 * @returns Whether the balance CTA is enabled.
 */
export const selectMoneyAssetOverviewBalanceCtaEnabled = createSelector(
  getRemoteFeatureFlags,
  isMoneyAssetOverviewBalanceCtaEnabled,
);

/**
 * @param chainId - Hex chain ID.
 * @param address - ERC-20 address.
 * @returns The lookup key used by {@link selectMoneyDepositCtaTokenKeys}.
 */
export const getMoneyTokenKey = (chainId: string, address: string) =>
  `${chainId.toLowerCase()}:${address.toLowerCase()}`;

/**
 * Selects the tokens that get Money deposit CTAs as `chainId:address` keys,
 * both lowercased, for constant-time row lookups.
 *
 * @param state - The MetaMask state object.
 * @returns The set of eligible token keys.
 */
export const selectMoneyDepositCtaTokenKeys = createSelector(
  getRemoteFeatureFlags,
  (flags): Set<string> =>
    new Set(
      Object.entries(getMoneyDepositCtaTokenAddresses(flags)).flatMap(
        ([chainId, addresses]) =>
          addresses.map((address) => getMoneyTokenKey(chainId, address)),
      ),
    ),
);
