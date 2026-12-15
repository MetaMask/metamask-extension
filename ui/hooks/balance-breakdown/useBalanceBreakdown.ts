import { useMemo } from 'react';
import { buildBalanceBreakdown } from '../../../shared/lib/balance-breakdown/build-balance-breakdown';
import type { BalanceBreakdown } from '../../../shared/lib/balance-breakdown/types';
import { useMoneySlice } from './useMoneySlice';
import { usePerpsSlice } from './usePerpsSlice';
import { useTokensSlice } from './useTokensSlice';
import { useUsdToUserCurrency } from './useUsdToUserCurrency';

/**
 * Composes the per-product slices into the homepage balance breakdown: the
 * hero total, the hero 24h change and the per-product rows.
 *
 * @returns The hero data and the slices keyed by product.
 */
export function useBalanceBreakdown(): BalanceBreakdown {
  const { userCurrency, toUserCurrency } = useUsdToUserCurrency();
  const tokens = useTokensSlice();
  const money = useMoneySlice(toUserCurrency);
  const perps = usePerpsSlice(toUserCurrency);

  return useMemo(
    () =>
      buildBalanceBreakdown({
        slices: { money, tokens, perps },
        userCurrency,
      }),
    [money, tokens, perps, userCurrency],
  );
}
