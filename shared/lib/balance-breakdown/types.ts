export type BalanceSliceKey = 'tokens' | 'money' | 'perps';

export type BalanceSliceStatus =
  | 'loading'
  | 'ready'
  // The slice reports a value, but an underlying source is missing (for
  // example an aggregated Perps total where at least one venue failed to
  // report), so the figure is a subtotal rather than the complete balance.
  | 'partial'
  | 'error'
  | 'ineligible';

export type FiatConverter = (usdAmount: number) => number | undefined;

export type BalanceSliceDelta = {
  amount: number;
  /** Fractional change (e.g. 0.0124 → 1.24%). */
  percent?: number;
};

export type BalanceSlice = {
  key: BalanceSliceKey;
  // Whether the product should be shown on the homepage
  isVisible: boolean;
  valueFiat: number;
  delta?: BalanceSliceDelta;
  status: BalanceSliceStatus;
  apyPercent?: number;
  apyLoading?: boolean;
  value1dAgoFiat?: number;
  // Currently only used for Money to show non-zero balances even when geo-blocked
  isGeoIneligible?: boolean;
};

export type BalanceSliceData = BalanceSlice & {
  percentOfTotal: number;
};

export type BalanceBreakdownHero = {
  totalFiat: number;
  userCurrency: string;
  delta?: BalanceSliceDelta;
  status: BalanceSliceStatus;
  isPartiallyLoaded?: boolean;
  hasErroredSlice?: boolean;
};

export type BalanceBreakdown = {
  hero: BalanceBreakdownHero;
  slices: Record<BalanceSliceKey, BalanceSliceData>;
};
