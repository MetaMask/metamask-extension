import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import type { BalanceSliceKey } from '../../../../shared/lib/balance-breakdown/types';
import { AccountOverviewTabKey } from '../../../../shared/constants/app-state';
import {
  MetaMetricsEventCategory,
  MetaMetricsEventName,
} from '../../../../shared/constants/metametrics';
import {
  MONEY_HOME_ROUTE,
  PERPS_HOME_PAGE_ROUTE,
} from '../../../helpers/constants/routes';
import { useAnalytics } from '../../../hooks/useAnalytics';
import { useMoneyAnalytics } from '../../../hooks/money/useMoneyAnalytics';
import { useTabState } from '../../../hooks/useTabState';
import {
  MoneyComponentName,
  MoneyScreenName,
} from '../../../pages/money/constants/money-events';
import { transitionForward } from '../../ui/transition';

export const BALANCE_BREAKDOWN_SECTION_NAMES: Record<BalanceSliceKey, string> =
  {
    money: 'money',
    tokens: 'tokens',
    perps: 'perpetuals',
  };

const TOKENS_TAB_SELECTOR = '[data-testid="account-overview__asset-tab"]';

/**
 * @returns `openSlice`, which records the row tap and opens the product the
 * row summarises.
 */
export function useBalanceBreakdownNavigation() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useTabState();
  const { trackEvent, createEventBuilder } = useAnalytics();
  const { trackSurfaceClicked } = useMoneyAnalytics({
    screenName: MoneyScreenName.WalletHome,
    componentName: MoneyComponentName.MoneyRowBalanceBreakdown,
  });

  const openSlice = useCallback(
    (key: BalanceSliceKey, position: number) => {
      trackEvent(
        createEventBuilder(MetaMetricsEventName.HomeViewed)
          .addCategory(MetaMetricsEventCategory.Home)
          .addProperties({
            // eslint-disable-next-line @typescript-eslint/naming-convention
            interaction_type: 'balance_breakdown_row_tapped',
            location: 'home',
            // eslint-disable-next-line @typescript-eslint/naming-convention
            section_name: BALANCE_BREAKDOWN_SECTION_NAMES[key],
            position,
          })
          .build(),
      );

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
              .querySelector(TOKENS_TAB_SELECTOR)
              ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          });
          break;
        case 'perps':
          transitionForward(() => navigate(PERPS_HOME_PAGE_ROUTE));
          break;
        default:
          break;
      }
    },
    [
      activeTab,
      createEventBuilder,
      navigate,
      setActiveTab,
      trackEvent,
      trackSurfaceClicked,
    ],
  );

  return { openSlice };
}
