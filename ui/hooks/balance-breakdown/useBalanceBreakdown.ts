import { useMemo } from 'react';
import {
  buildBalanceBreakdown,
  createIneligibleBalanceSlice,
  type BalanceBreakdown,
} from '../../../shared/lib/balance-breakdown';
import { useMoneySlice } from './useMoneySlice';
import { usePerpsSlice } from './usePerpsSlice';
import { useTokensSlice } from './useTokensSlice';
import { useUsdToUserCurrency } from './useUsdToUserCurrency';

// Predict is not available on the extension, and DeFi is held back on mobile
// too until positions can be counted without double counting tokens.
const PREDICT_SLICE = createIneligibleBalanceSlice('predict');
const DEFI_SLICE = createIneligibleBalanceSlice('defi');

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
        slices: {
          money,
          tokens,
          perps,
          predict: PREDICT_SLICE,
          defi: DEFI_SLICE,
        },
        userCurrency,
      }),
    [money, tokens, perps, userCurrency],
  );
}
