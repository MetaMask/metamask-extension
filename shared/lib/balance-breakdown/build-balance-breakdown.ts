import { computeAggregateHero24hDelta } from './aggregate-hero-24h-delta';
import { BALANCE_SLICE_ORDER, hasBalanceSliceValue } from './constants';
import type {
  BalanceBreakdown,
  BalanceBreakdownHero,
  BalanceSlice,
  BalanceSliceData,
  BalanceSliceKey,
} from './types';

/** A missing Perps baseline must not turn session PnL into a “Today” value. */
const PERPS_24H_BASELINE_EPS = 1e-6;

/**
 * Sums displayable slices into the hero total and computes each slice's share
 * of the positive holdings.
 *
 * @param slices - The raw slices keyed by slice key.
 * @returns The slices with `percentOfTotal` and the hero total.
 */
export function computeBalanceSlicePercentages(
  slices: Record<BalanceSliceKey, BalanceSlice>,
): {
  slices: Record<BalanceSliceKey, BalanceSliceData>;
  totalFiat: number;
} {
  // A `partial` slice still contributes real money to the total; only its
  // completeness claim is degraded.
  const ready = BALANCE_SLICE_ORDER.filter(
    (key) => hasBalanceSliceValue[slices[key].status],
  );
  // Money vault accounts are not part of account groups, so the Money and
  // Tokens slice sources are disjoint and can be summed directly.
  const totalFiat = ready.reduce((sum, key) => sum + slices[key].valueFiat, 0);
  // Allocation represents positive holdings. Debt still reduces the hero's net
  // total, but cannot be used as the denominator for a proportional asset bar.
  const allocationTotalFiat = ready.reduce(
    (sum, key) => sum + Math.max(slices[key].valueFiat, 0),
    0,
  );

  const updated = {} as Record<BalanceSliceKey, BalanceSliceData>;
  for (const key of BALANCE_SLICE_ORDER) {
    updated[key] = {
      ...slices[key],
      percentOfTotal:
        allocationTotalFiat > 0 &&
        hasBalanceSliceValue[slices[key].status] &&
        slices[key].valueFiat > 0
          ? slices[key].valueFiat / allocationTotalFiat
          : 0,
    };
  }
  return { slices: updated, totalFiat };
}

/**
 * Derives the hero status from the slice statuses.
 *
 * @param slices - The slices keyed by slice key.
 * @param totalFiat - The hero total.
 * @returns The aggregate status.
 */
export function aggregateBalanceSliceStatus(
  slices: Record<BalanceSliceKey, BalanceSlice>,
  totalFiat: number,
): BalanceBreakdownHero['status'] {
  const eligibleSlices = BALANCE_SLICE_ORDER.filter(
    (key) => slices[key].status !== 'ineligible',
  );
  const hasReadySlice = eligibleSlices.some(
    (key) => hasBalanceSliceValue[slices[key].status],
  );
  const hasLoadingSlice = eligibleSlices.some(
    (key) => slices[key].status === 'loading',
  );

  // A zero-valued ready slice is not enough to conclude the portfolio is empty
  // while another eligible balance is still loading.
  if (hasReadySlice && (totalFiat !== 0 || !hasLoadingSlice)) {
    return eligibleSlices.some((key) => slices[key].status === 'partial')
      ? 'partial'
      : 'ready';
  }

  if (hasLoadingSlice) {
    return 'loading';
  }

  if (eligibleSlices.some((key) => slices[key].status === 'error')) {
    return 'error';
  }

  return 'ineligible';
}

/**
 * Composes per-product slices into the hero total, hero 24h change, hero
 * status and per-slice allocation used by the homepage balance breakdown.
 *
 * @param params - The breakdown inputs.
 * @param params.slices - The raw slices keyed by slice key, all valued in the
 * user's currency.
 * @param params.userCurrency - The user's display currency.
 * @returns The hero data and the slices with their allocation percentage.
 */
export function buildBalanceBreakdown({
  slices: slicesRaw,
  userCurrency,
}: {
  slices: Record<BalanceSliceKey, BalanceSlice>;
  userCurrency: string;
}): BalanceBreakdown {
  const { slices, totalFiat } = computeBalanceSlicePercentages(slicesRaw);
  const status = aggregateBalanceSliceStatus(slices, totalFiat);
  const isPartiallyLoaded =
    hasBalanceSliceValue[status] &&
    BALANCE_SLICE_ORDER.some((key) => slices[key].status === 'loading');
  const hasErroredSlice =
    hasBalanceSliceValue[status] &&
    BALANCE_SLICE_ORDER.some((key) => slices[key].status === 'error');

  const perpsSlice = slicesRaw.perps;
  const perps1dAgoFiat = perpsSlice.value1dAgoFiat;
  const hasTrustworthyPerps24hBaseline =
    perpsSlice.valueFiat <= PERPS_24H_BASELINE_EPS ||
    (perps1dAgoFiat ?? 0) > PERPS_24H_BASELINE_EPS;

  const includePerpsContribution =
    perpsSlice.status === 'ready' &&
    perps1dAgoFiat !== undefined &&
    hasTrustworthyPerps24hBaseline;

  const perpsFiatContribution = includePerpsContribution
    ? perpsSlice.valueFiat - perps1dAgoFiat
    : 0;

  return {
    hero: {
      totalFiat,
      userCurrency,
      delta: computeAggregateHero24hDelta({
        totalFiat,
        tokensDelta: slicesRaw.tokens.delta,
        perpsFiatContribution,
        includePerpsContribution,
      }),
      status,
      isPartiallyLoaded,
      hasErroredSlice,
    },
    slices,
  };
}

/**
 * Returns the slice keys that get a row under the hero, in display order. A
 * row is shown when its slice is visible and it either has a non-zero value
 * or failed to load. The Money row is always shown when Money is visible.
 *
 * @param slices - The slices keyed by slice key.
 * @returns The visible slice keys in display order.
 */
export function getVisibleBalanceSliceKeys(
  slices: Record<BalanceSliceKey, BalanceSlice>,
): BalanceSliceKey[] {
  return BALANCE_SLICE_ORDER.filter((key) => {
    const slice = slices[key];
    const hasBalance =
      hasBalanceSliceValue[slice.status] && slice.valueFiat !== 0;

    return (
      slice.isVisible &&
      (key === 'money' || hasBalance || slice.status === 'error')
    );
  });
}

/**
 * Builds a slice that never contributes to the breakdown, for products a
 * client does not support.
 *
 * @param key - The slice key.
 * @returns An ineligible, hidden slice.
 */
export function createIneligibleBalanceSlice(
  key: BalanceSliceKey,
): BalanceSlice {
  return { key, isVisible: false, valueFiat: 0, status: 'ineligible' };
}
