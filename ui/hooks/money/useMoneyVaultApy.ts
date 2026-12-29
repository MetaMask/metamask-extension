import { useEffect } from 'react';
import { useSelector } from 'react-redux';
import { useQuery } from '@metamask/react-data-query';
import type { VaultsResponse } from '@metamask/money-account-api-data-service';
import { MoneyAccountApiDataServiceQueryKeys } from '../../../shared/lib/money/query-keys';
import {
  findVault,
  formatApyPercent,
  MoneyVaultKind,
  parseCurrentApy,
  toApyPercent,
} from '../../helpers/money/money-vault-state';
import {
  clearReportedMoneyQueryError,
  reportMoneyQueryErrorOnce,
} from '../../helpers/money/report-money-error';
import {
  selectMoneyAccountPremiumVaultConfig,
  selectMoneyAccountVaultConfig,
  selectMoneyVaultApyRemoteConfig,
} from '../../selectors/money/money-account-feature-flags';
import { getHasMoneyAccountPremiumApyEntitlement } from '../../selectors/subscription';

const FIVE_MINUTES_MS = 5 * 60 * 1000;

export type UseMoneyVaultApyOptions = {
  enabled?: boolean;
  vault?: MoneyVaultKind;
};

export type UseMoneyVaultApyResult = {
  isApyLoading: boolean;
  apyDecimal: number | undefined;
  apyPercent: number | undefined;
  apyPercentFormatted: string | undefined;
  baseApyDecimal: number | undefined;
  premiumApyDecimal: number | undefined;
  baseApyPercent: number | undefined;
  isBaseApyLoading: boolean;
};

/**
 * Reads both vault rates from the public catalog, independent of account funding.
 * Defaults to the advertised rate for the user's entitlement; pass `vault` to
 * select the rate for a specific vault (e.g. the vault holding the funds).
 *
 * @param options - Query controls.
 * @param options.enabled - Whether to fetch live APY data.
 * @param options.vault - Optional vault to select instead of entitlement.
 * @returns The selected APY and the underlying vault rates.
 */
export function useMoneyVaultApy({
  enabled = true,
  vault,
}: UseMoneyVaultApyOptions = {}): UseMoneyVaultApyResult {
  const isEntitled = useSelector(getHasMoneyAccountPremiumApyEntitlement);
  const {
    vaultApyFallback,
    vaultApyOverride,
    premiumVaultApyFallback,
    premiumVaultApyOverride,
  } = useSelector(selectMoneyVaultApyRemoteConfig);
  const baseVaultAddress = useSelector(
    selectMoneyAccountVaultConfig,
  )?.boringVault;
  const premiumVaultAddress = useSelector(
    selectMoneyAccountPremiumVaultConfig,
  )?.boringVault;

  const { data, isLoading, isError, isSuccess, error } =
    useQuery<VaultsResponse>({
      queryKey: [MoneyAccountApiDataServiceQueryKeys.FETCH_VAULTS],
      enabled,
      refetchInterval: FIVE_MINUTES_MS,
    });

  useEffect(() => {
    if (!enabled) {
      return;
    }
    if (isError) {
      reportMoneyQueryErrorOnce(
        'fetchVaults',
        '[Money Account] Vault APY fetch failed',
        error,
        { query: 'fetchVaults' },
      );
    } else if (isSuccess) {
      clearReportedMoneyQueryError('fetchVaults');
    }
  }, [enabled, isError, isSuccess, error]);

  const baseVault = findVault(data?.vaults, baseVaultAddress, 'standard');
  const baseApyDecimal =
    vaultApyOverride ??
    parseCurrentApy(baseVault?.current_apy) ??
    vaultApyFallback;
  const premiumVault = findVault(data?.vaults, premiumVaultAddress, 'premium');
  const livePremiumApy = parseCurrentApy(premiumVault?.current_apy);
  // A catalog premium rate that displays as 0% is unavailable, unlike an explicit override.
  const usableLivePremiumApy =
    (toApyPercent(livePremiumApy) ?? 0) > 0 ? livePremiumApy : undefined;
  const premiumFallback =
    (!enabled || isSuccess || isError) &&
    (toApyPercent(premiumVaultApyFallback) ?? 0) > 0
      ? premiumVaultApyFallback
      : undefined;
  const premiumApyDecimal =
    premiumVaultApyOverride ?? usableLivePremiumApy ?? premiumFallback;
  const usePremium =
    vault === undefined ? isEntitled : vault === MoneyVaultKind.Premium;
  const apyDecimal = usePremium ? premiumApyDecimal : baseApyDecimal;
  const apyPercent = toApyPercent(apyDecimal);

  return {
    isApyLoading: isLoading && (!usePremium || premiumApyDecimal === undefined),
    apyDecimal,
    apyPercent,
    apyPercentFormatted: formatApyPercent(apyPercent),
    baseApyDecimal,
    premiumApyDecimal,
    baseApyPercent: toApyPercent(baseApyDecimal),
    isBaseApyLoading: isLoading,
  };
}
