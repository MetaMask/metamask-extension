import type { BalanceSliceDelta } from './types';

const PREV_TOTAL_EPS = 1e-9;

/**
 * Combined hero line for Total Balance: tokens (assets controller 24h) + perps.
 * Perps uses account value − 24h snapshot only when the baseline is
 * trustworthy. Predict / DeFi / Money are included in total value but treated
 * as flat because they do not expose comparable 24h history.
 *
 * @param params - The aggregation inputs.
 * @param params.totalFiat - The hero total in the user's currency.
 * @param params.tokensDelta - The tokens 24h change, when known.
 * @param params.perpsFiatContribution - Display-currency Perps NAV change over 24h.
 * @param params.includePerpsContribution - True when the user has an active
 * perps account included in the breakdown.
 * @returns The aggregate delta, or `undefined` when no slice reports a change.
 */
export function computeAggregateHero24hDelta(params: {
  totalFiat: number;
  tokensDelta?: BalanceSliceDelta;
  perpsFiatContribution: number;
  includePerpsContribution: boolean;
}): BalanceSliceDelta | undefined {
  const tokenAmount = params.tokensDelta?.amount ?? 0;
  const perpsAmount =
    params.includePerpsContribution &&
    Number.isFinite(params.perpsFiatContribution)
      ? params.perpsFiatContribution
      : 0;

  const amount = tokenAmount + perpsAmount;

  const tokenSignal = params.tokensDelta !== undefined;
  const perpsSignal = params.includePerpsContribution;

  if (!tokenSignal && !perpsSignal) {
    return undefined;
  }

  const prevTotal = params.totalFiat - amount;
  let percent: number | undefined;
  if (prevTotal > PREV_TOTAL_EPS) {
    percent = amount / prevTotal;
  }

  return {
    amount,
    percent,
  };
}
