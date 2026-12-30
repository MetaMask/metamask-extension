import { useLocation } from 'react-router-dom';
import { PERPS_EVENT_VALUE } from '../../../shared/constants/perps-events';
import { PERPS_HOME_PAGE_ROUTE } from '../../helpers/constants/routes';

/**
 * Returns the analytics `source` for how the user entered the Perps home screen.
 * Returns `undefined` on other routes so callers can apply their default.
 */
export function usePerpsEntrySource(): string | undefined {
  const { pathname, state } = useLocation();

  if (pathname !== PERPS_HOME_PAGE_ROUTE) {
    return undefined;
  }

  if (
    (state as { source?: string } | null)?.source ===
    PERPS_EVENT_VALUE.SOURCE.HOMEPAGE_BALANCE_BREAKDOWN
  ) {
    return PERPS_EVENT_VALUE.SOURCE.HOMEPAGE_BALANCE_BREAKDOWN;
  }

  return PERPS_EVENT_VALUE.SOURCE.BOTTOM_NAV_BAR;
}
