import React from 'react';
import {
  Box,
  BoxFlexDirection,
  SectionDivider,
} from '@metamask/design-system-react';
import {
  BALANCE_SLICE_ORDER,
  getVisibleBalanceSliceKeys,
  type BalanceBreakdown,
} from '../../../../shared/lib/balance-breakdown';
import { useMoneyAnalytics } from '../../../hooks/money/useMoneyAnalytics';
import { useTrackOnce } from '../../../hooks/useTrackOnce';
import {
  MoneyComponentName,
  MoneyScreenName,
} from '../../../pages/money/constants/money-events';
import { BalanceBreakdownRow } from './balance-breakdown-row';
import { useBalanceBreakdownNavigation } from './useBalanceBreakdownNavigation';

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
  const visibleSliceKeys = getVisibleBalanceSliceKeys(slices);

  useTrackOnce(visibleSliceKeys.includes('money'), trackComponentViewed);

  if (visibleSliceKeys.length === 0) {
    return null;
  }

  return (
    <Box
      flexDirection={BoxFlexDirection.Column}
      className="w-full"
      data-testid={BALANCE_BREAKDOWN_ROWS_TEST_ID}
    >
      <SectionDivider />
      {visibleSliceKeys.map((key) => (
        <BalanceBreakdownRow
          key={key}
          slice={slices[key]}
          userCurrency={hero.userCurrency}
          onClick={() => openSlice(key, BALANCE_SLICE_ORDER.indexOf(key))}
        />
      ))}
    </Box>
  );
};

export default BalanceBreakdownRows;
