import type { BalanceSliceKey, BalanceSliceStatus } from './types';

/** Ordered sequence for homepage aggregation and display. */
export const BALANCE_SLICE_ORDER: readonly BalanceSliceKey[] = [
  'money',
  'tokens',
  'perps',
  'predict',
  'defi',
];

/**
 * Whether a slice in the given status has a displayable value. Exhaustive so
 * every new status must decide whether its value is displayable.
 */
export const hasBalanceSliceValue: Record<BalanceSliceStatus, boolean> = {
  ready: true,
  partial: true,
  loading: false,
  error: false,
  ineligible: false,
};
