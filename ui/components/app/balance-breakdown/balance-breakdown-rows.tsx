import React, { useState } from 'react';
import { Box, BoxFlexDirection } from '@metamask/design-system-react';
import {
  BALANCE_SLICE_ORDER,
  hasBalanceSliceValue,
} from '../../../../shared/lib/balance-breakdown/constants';
import type {
  BalanceBreakdown,
  BalanceSlice,
  BalanceSliceKey,
} from '../../../../shared/lib/balance-breakdown/types';
import { useMoneyAnalytics } from '../../../hooks/money/useMoneyAnalytics';
import { useTrackOnce } from '../../../hooks/useTrackOnce';
import {
  MoneyComponentName,
  MoneyScreenName,
} from '../../../pages/money/constants/money-events';
import { BalanceBreakdownRow } from './balance-breakdown-row';
import { useBalanceBreakdownNavigation } from './useBalanceBreakdownNavigation';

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

export const BALANCE_BREAKDOWN_ROWS_TEST_ID = 'balance-breakdown-rows';

export type BalanceBreakdownRowsProps = {
  breakdown: BalanceBreakdown;
};

/**
 * The per-product rows under the wallet overview buttons. Rows follow mobile:
 * Money whenever Money is available, and other products when they hold a
 * non-zero balance or failed to load.
 *
 * @param props - The component props.
 * @param props.breakdown - The homepage balance breakdown.
 * @returns The rows, or `null` when there are none.
 */
export const BalanceBreakdownRows = ({
  breakdown,
}: BalanceBreakdownRowsProps) => {
  const { hero, slices } = breakdown;
  const { openSlice } = useBalanceBreakdownNavigation();
  const { trackComponentViewed } = useMoneyAnalytics({
    screenName: MoneyScreenName.WalletHome,
    componentName: MoneyComponentName.MoneyRowBalanceBreakdown,
  });
  const [sawLoading, setSawLoading] = useState<Set<BalanceSliceKey>>(
    () =>
      new Set(
        BALANCE_SLICE_ORDER.filter((key) => slices[key].status === 'loading'),
      ),
  );

  const newlyLoadingKeys = BALANCE_SLICE_ORDER.filter(
    (key) => slices[key].status === 'loading' && !sawLoading.has(key),
  );
  if (newlyLoadingKeys.length > 0) {
    setSawLoading((prev) => {
      const next = new Set(prev);
      for (const key of newlyLoadingKeys) {
        next.add(key);
      }
      return next;
    });
  }

  const visibleSliceKeys = getVisibleBalanceSliceKeys(slices);
  const visibleSliceSet = new Set(visibleSliceKeys);
  const hasLoadingVisibleSlice = BALANCE_SLICE_ORDER.some(
    (key) => slices[key].isVisible && slices[key].status === 'loading',
  );

  useTrackOnce(visibleSliceKeys.includes('money'), trackComponentViewed);

  if (visibleSliceKeys.length === 0 && !hasLoadingVisibleSlice) {
    return null;
  }

  return (
    <Box
      flexDirection={BoxFlexDirection.Column}
      className="-mx-4 wide-layout:-mx-6"
      data-testid={BALANCE_BREAKDOWN_ROWS_TEST_ID}
    >
      {BALANCE_SLICE_ORDER.map((key) => {
        const isVisible = visibleSliceSet.has(key);

        return (
          <div
            key={key}
            className={`grid motion-safe:transition-[grid-template-rows] motion-safe:duration-300 motion-safe:ease-out ${
              isVisible ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
            }`}
          >
            <div className="overflow-hidden">
              {isVisible ? (
                <BalanceBreakdownRow
                  slice={slices[key]}
                  userCurrency={hero.userCurrency}
                  shouldAnimate={
                    sawLoading.has(key) && slices[key].status !== 'loading'
                  }
                  onClick={() => openSlice(key)}
                />
              ) : null}
            </div>
          </div>
        );
      })}
    </Box>
  );
};

export default BalanceBreakdownRows;
