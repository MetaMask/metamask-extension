import { useEffect } from 'react';
import { useSelector } from 'react-redux';
import { useQuery } from '@metamask/react-data-query';
import type { VaultsResponse } from '@metamask/money-account-api-data-service';
import { MoneyAccountApiDataServiceQueryKeys } from '../../../shared/lib/money/query-keys';
import {
  findVault,
  formatApyPercent,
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
import { useMoneyPremiumVaultRate } from './useMoneyPremiumVaultRate';

const FIVE_MINUTES_MS = 5 * 60 * 1000;

export type UseMoneyVaultApyOptions = {
  enabled?: boolean;
  positionsRefetchInterval?: number | false;
};

export type UseMoneyVaultApyResult = {
  isApyLoading: boolean;
  apyDecimal: number | undefined;
  apyPercent: number | undefined;
  apyPercentFormatted: string | undefined;
  baseApyDecimal: number | undefined;
  baseApyPercent: number | undefined;
  isBaseApyLoading: boolean;
};

/**
 * Returns the entitlement-aware Money vault APY along with the underlying base
 * vault APY. Entitled users resolve from the premium vault rate and never fall
 * back to base APY while loading.
 *
 * @param options - Query controls.
 * @param options.enabled - Whether to fetch live APY data.
 * @param options.positionsRefetchInterval - Optional polling override for premium positions.
 * @returns Effective and base vault APY values and loading states.
 */
export function useMoneyVaultApy({
  enabled = true,
  positionsRefetchInterval,
}: UseMoneyVaultApyOptions = {}): UseMoneyVaultApyResult {
  const isEntitled = useSelector(getHasMoneyAccountPremiumApyEntitlement);
  const { vaultApyFallback, vaultApyOverride } = useSelector(
    selectMoneyVaultApyRemoteConfig,
  );
  const configuredVaultAddress = useSelector(
    selectMoneyAccountVaultConfig,
  )?.boringVault;
  const premiumVaultAddress = useSelector(
    selectMoneyAccountPremiumVaultConfig,
  )?.boringVault;

  const vaultApyQuery = useQuery<VaultsResponse>({
    queryKey: [MoneyAccountApiDataServiceQueryKeys.FETCH_VAULTS],
    enabled,
    refetchInterval: FIVE_MINUTES_MS,
  });

  useEffect(() => {
    if (vaultApyQuery.isError) {
      reportMoneyQueryErrorOnce(
        'fetchVaults',
        '[Money Account] Vault APY fetch failed',
        vaultApyQuery.error,
        { query: 'fetchVaults' },
      );
    } else if (vaultApyQuery.data !== undefined) {
      clearReportedMoneyQueryError('fetchVaults');
    }
  }, [vaultApyQuery.isError, vaultApyQuery.error, vaultApyQuery.data]);

  const premiumRate = useMoneyPremiumVaultRate({
    enabled: enabled && isEntitled,
    vaultAddress: premiumVaultAddress,
    refetchInterval: positionsRefetchInterval,
  });

  const vault = findVault(
    vaultApyQuery.data?.vaults,
    configuredVaultAddress,
    'standard',
  );
  const serviceApy = parseCurrentApy(vault?.current_apy);

  // Override always wins when set; otherwise use the live vault APY, then the
  // configured fallback so projected earnings remain available on load.
  const baseApyDecimal = vaultApyOverride ?? serviceApy ?? vaultApyFallback;
  const baseApyPercent = toApyPercent(baseApyDecimal);

  const apyDecimal = isEntitled ? premiumRate.apyDecimal : baseApyDecimal;
  const apyPercent = toApyPercent(apyDecimal);
  const apyPercentFormatted = formatApyPercent(apyPercent);

  return {
    isApyLoading: isEntitled ? premiumRate.isLoading : vaultApyQuery.isLoading,
    apyDecimal,
    apyPercent,
    apyPercentFormatted,
    baseApyDecimal,
    baseApyPercent,
    isBaseApyLoading: vaultApyQuery.isLoading,
  };
}
