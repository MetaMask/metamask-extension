import type { BalanceSliceKey, BalanceSliceStatus } from './types';

export const BALANCE_SLICE_ORDER: readonly BalanceSliceKey[] = [
  'money',
  'tokens',
  'perps',
];

export const hasBalanceSliceValue: Record<BalanceSliceStatus, boolean> = {
  ready: true,
  partial: true,
  loading: false,
  error: false,
  ineligible: false,
};
