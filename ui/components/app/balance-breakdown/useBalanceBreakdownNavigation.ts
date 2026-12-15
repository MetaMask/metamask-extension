import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import type { BalanceSliceKey } from '../../../../shared/lib/balance-breakdown/types';
import { AccountOverviewTabKey } from '../../../../shared/constants/app-state';
import { PERPS_EVENT_VALUE } from '../../../../shared/constants/perps-events';
import {
  MONEY_HOME_ROUTE,
  PERPS_HOME_PAGE_ROUTE,
} from '../../../helpers/constants/routes';
import { useMoneyAnalytics } from '../../../hooks/money/useMoneyAnalytics';
import { useTabState } from '../../../hooks/useTabState';
import {
  MoneyComponentName,
  MoneyScreenName,
} from '../../../pages/money/constants/money-events';
import { ACCOUNT_OVERVIEW_TOKENS_TAB_ID } from '../../multichain/account-overview/account-overview-tabs';
import { transitionForward } from '../../ui/transition';

/**
 * @returns `openSlice`, which opens the product the row summarises.
 */
export function useBalanceBreakdownNavigation() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useTabState();
  const { trackSurfaceClicked } = useMoneyAnalytics({
    screenName: MoneyScreenName.WalletHome,
    componentName: MoneyComponentName.MoneyRowBalanceBreakdown,
  });

  const openSlice = useCallback(
    (key: BalanceSliceKey) => {
      switch (key) {
        case 'money':
          trackSurfaceClicked({ redirectTarget: MoneyScreenName.MoneyHome });
          transitionForward(() => navigate(MONEY_HOME_ROUTE));
          break;
        case 'tokens':
          if (activeTab !== AccountOverviewTabKey.Tokens) {
            setActiveTab(AccountOverviewTabKey.Tokens);
          }
          requestAnimationFrame(() => {
            document
              .getElementById(ACCOUNT_OVERVIEW_TOKENS_TAB_ID)
              ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          });
          break;
        case 'perps':
          transitionForward(() =>
            navigate(PERPS_HOME_PAGE_ROUTE, {
              state: {
                source: PERPS_EVENT_VALUE.SOURCE.HOMEPAGE_BALANCE_BREAKDOWN,
              },
            }),
          );
          break;
        default:
          break;
      }
    },
    [activeTab, navigate, setActiveTab, trackSurfaceClicked],
  );

  return { openSlice };
}
