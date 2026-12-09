// Mirrors MetaMask Mobile's `app/components/Views/Homepage/BalanceBreakdown`
// (`types.ts`, `constants.ts`, `computePercentages` and `aggregateStatus` in
// `hooks/useBalanceBreakdown.ts`, and `utils/aggregateHero24hDelta.ts`). Keep
// the two in sync so both apps show the same total, 24h change and allocation.
export { computeAggregateHero24hDelta } from './aggregate-hero-24h-delta';
export {
  aggregateBalanceSliceStatus,
  buildBalanceBreakdown,
  computeBalanceSlicePercentages,
} from './build-balance-breakdown';
export { BALANCE_SLICE_ORDER, hasBalanceSliceValue } from './constants';
export type * from './types';
