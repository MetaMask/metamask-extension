import { renderHook } from '@testing-library/react';
import { PERPS_EVENT_VALUE } from '../../../shared/constants/perps-events';
import {
  DEFAULT_ROUTE,
  PERPS_HOME_PAGE_ROUTE,
} from '../../helpers/constants/routes';
import { usePerpsEntrySource } from './usePerpsEntrySource';

let mockPathname = DEFAULT_ROUTE;
let mockState: Record<string, unknown> | null = null;

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useLocation: () => ({ pathname: mockPathname, state: mockState }),
}));

describe('usePerpsEntrySource', () => {
  beforeEach(() => {
    mockPathname = DEFAULT_ROUTE;
    mockState = null;
  });

  it('returns undefined on the wallet home route', () => {
    const { result } = renderHook(() => usePerpsEntrySource());

    expect(result.current).toBeUndefined();
  });

  it('returns bottom_nav_bar on the perps home route', () => {
    mockPathname = PERPS_HOME_PAGE_ROUTE;

    const { result } = renderHook(() => usePerpsEntrySource());

    expect(result.current).toBe(PERPS_EVENT_VALUE.SOURCE.BOTTOM_NAV_BAR);
  });

  it('returns homepage_balance_breakdown when navigated from balance breakdown', () => {
    mockPathname = PERPS_HOME_PAGE_ROUTE;
    mockState = { source: PERPS_EVENT_VALUE.SOURCE.HOMEPAGE_BALANCE_BREAKDOWN };

    const { result } = renderHook(() => usePerpsEntrySource());

    expect(result.current).toBe(
      PERPS_EVENT_VALUE.SOURCE.HOMEPAGE_BALANCE_BREAKDOWN,
    );
  });
});
