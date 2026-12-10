import React from 'react';
import { fireEvent, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import configureMockStore from 'redux-mock-store';
import mockState from '../../../../test/data/mock-state.json';
import { renderWithProvider } from '../../../../test/lib/render-helpers-navigate';
import { tEn } from '../../../../test/lib/i18n-helpers';
import { buildBalanceBreakdown } from '../../../../shared/lib/balance-breakdown/build-balance-breakdown';
import type {
  BalanceSlice,
  BalanceSliceKey,
  BalanceSliceStatus,
} from '../../../../shared/lib/balance-breakdown/types';
import {
  MetaMetricsEventCategory,
  MetaMetricsEventName,
} from '../../../../shared/constants/metametrics';
import {
  MONEY_HOME_ROUTE,
  PERPS_HOME_PAGE_ROUTE,
} from '../../../helpers/constants/routes';
import { useMoneyAccountDeposit } from '../../../hooks/money/useMoneyAccountDeposit';
import { useMoneyAnalytics } from '../../../hooks/money/useMoneyAnalytics';
import { createMoneyAnalyticsMock } from '../../../hooks/money/useMoneyAnalytics.mock';
import {
  MoneyButtonIntent,
  MoneyButtonType,
  MoneyComponentName,
  MoneyScreenName,
} from '../../../pages/money/constants/money-events';
import {
  BALANCE_BREAKDOWN_APY_SKELETON_TEST_ID,
  BALANCE_BREAKDOWN_APY_TEST_ID,
  BALANCE_BREAKDOWN_ERROR_MODAL_TEST_ID,
  BALANCE_BREAKDOWN_ERROR_TEST_ID,
  BALANCE_BREAKDOWN_MONEY_ADD_TEST_ID,
  BALANCE_BREAKDOWN_PERCENTAGE_TEST_ID,
  BALANCE_BREAKDOWN_ROW_BUTTON_TEST_ID,
  BALANCE_BREAKDOWN_ROW_TEST_ID,
  BALANCE_BREAKDOWN_SKELETON_TEST_ID,
  BALANCE_BREAKDOWN_VALUE_TEST_ID,
} from './balance-breakdown-row';
import {
  BALANCE_BREAKDOWN_ROWS_TEST_ID,
  BalanceBreakdownRows,
  getVisibleBalanceSliceKeys,
} from './balance-breakdown-rows';

const createIneligibleBalanceSlice = (key: BalanceSliceKey): BalanceSlice => ({
  key,
  isVisible: false,
  valueFiat: 0,
  status: 'ineligible',
});

const mockTrackEvent = jest.fn();
const mockNavigate = jest.fn();
let mockActiveTab: string | undefined;
const mockSetActiveTab = jest.fn();
const mockInitiateDeposit = jest.fn();
const mockMoneyAnalytics = createMoneyAnalyticsMock();

jest.mock('../../../hooks/useAnalytics', () => {
  const { createEventBuilder } = jest.requireActual(
    '../../../../shared/lib/analytics/create-event-builder',
  );
  return {
    useAnalytics: () => ({ trackEvent: mockTrackEvent, createEventBuilder }),
  };
});
jest.mock('../../../hooks/useTabState', () => ({
  useTabState: () => [mockActiveTab, mockSetActiveTab],
}));
jest.mock('../../../hooks/money/useMoneyAccountDeposit', () => ({
  useMoneyAccountDeposit: jest.fn(),
}));
jest.mock('../../../hooks/money/useMoneyAnalytics', () => ({
  useMoneyAnalytics: jest.fn(),
}));
jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockNavigate,
}));

const createSlices = (
  overrides: Partial<Record<'money' | 'tokens' | 'perps', BalanceSlice>> = {},
): Record<'money' | 'tokens' | 'perps', BalanceSlice> => ({
  money: {
    key: 'money',
    isVisible: true,
    valueFiat: 250,
    status: 'ready',
    apyPercent: 4.5,
    apyLoading: false,
  },
  tokens: { key: 'tokens', isVisible: true, valueFiat: 750, status: 'ready' },
  perps: { key: 'perps', isVisible: true, valueFiat: 0, status: 'ready' },
  ...overrides,
});

const render = (
  slices = createSlices(),
  { privacyMode = false }: { privacyMode?: boolean } = {},
) =>
  renderWithProvider(
    <BalanceBreakdownRows
      breakdown={buildBalanceBreakdown({ slices, userCurrency: 'usd' })}
    />,
    configureMockStore()({
      ...mockState,
      metamask: {
        ...mockState.metamask,
        preferences: { ...mockState.metamask.preferences, privacyMode },
      },
    }),
  );

describe('BalanceBreakdownRows', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockTrackEvent.mockResolvedValue(undefined);
    jest.mocked(useMoneyAnalytics).mockReturnValue(mockMoneyAnalytics);
    jest.mocked(useMoneyAccountDeposit).mockReturnValue({
      initiateDeposit: mockInitiateDeposit,
      isDisabled: false,
      isLifecycleLoading: false,
      isLoading: false,
    } as unknown as ReturnType<typeof useMoneyAccountDeposit>);
  });

  it('renders Money and non-zero product rows with their share and balance', () => {
    render();

    expect(
      screen.getByTestId(BALANCE_BREAKDOWN_ROW_TEST_ID('money')),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId(BALANCE_BREAKDOWN_ROW_TEST_ID('tokens')),
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId(BALANCE_BREAKDOWN_ROW_TEST_ID('perps')),
    ).toBeNull();
    expect(
      screen.getByTestId(BALANCE_BREAKDOWN_PERCENTAGE_TEST_ID('money')),
    ).toHaveTextContent('25%');
    expect(
      screen.getByTestId(BALANCE_BREAKDOWN_PERCENTAGE_TEST_ID('tokens')),
    ).toHaveTextContent('75%');
    expect(
      screen.getByTestId(BALANCE_BREAKDOWN_VALUE_TEST_ID('tokens')),
    ).toHaveTextContent('$750.00');
  });

  it('renders the Money row with a zero balance', () => {
    render(
      createSlices({
        money: { key: 'money', isVisible: true, valueFiat: 0, status: 'ready' },
      }),
    );

    expect(
      screen.getByTestId(BALANCE_BREAKDOWN_VALUE_TEST_ID('money')),
    ).toHaveTextContent('$0.00');
  });

  it('renders nothing when no row is visible', () => {
    render(
      createSlices({
        money: {
          key: 'money',
          isVisible: false,
          valueFiat: 0,
          status: 'ineligible',
        },
        tokens: {
          key: 'tokens',
          isVisible: true,
          valueFiat: 0,
          status: 'ready',
        },
      }),
    );

    expect(screen.queryByTestId(BALANCE_BREAKDOWN_ROWS_TEST_ID)).toBeNull();
  });

  it('shows the APY as a tag on the Money row', () => {
    render();

    expect(screen.getByTestId(BALANCE_BREAKDOWN_APY_TEST_ID)).toHaveTextContent(
      tEn('moneyApy', ['4.5%']) as string,
    );
  });

  it('shows an APY skeleton while the APY loads', () => {
    render(
      createSlices({
        money: {
          key: 'money',
          isVisible: true,
          valueFiat: 250,
          status: 'ready',
          apyLoading: true,
        },
      }),
    );

    expect(
      screen.getByTestId(BALANCE_BREAKDOWN_APY_SKELETON_TEST_ID),
    ).toBeInTheDocument();
    expect(screen.queryByTestId(BALANCE_BREAKDOWN_APY_TEST_ID)).toBeNull();
  });

  it('shows a skeleton and no share for a loading row', () => {
    render(
      createSlices({
        money: {
          key: 'money',
          isVisible: true,
          valueFiat: 0,
          status: 'loading',
        },
      }),
    );

    expect(
      screen.getByTestId(BALANCE_BREAKDOWN_SKELETON_TEST_ID('money')),
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId(BALANCE_BREAKDOWN_PERCENTAGE_TEST_ID('money')),
    ).toBeNull();
  });

  it('shows a dash and an explanation for a row that failed to load', () => {
    render(
      createSlices({
        perps: { key: 'perps', isVisible: true, valueFiat: 0, status: 'error' },
      }),
    );

    expect(
      screen.getByTestId(BALANCE_BREAKDOWN_VALUE_TEST_ID('perps')),
    ).toHaveTextContent('—');

    fireEvent.click(
      screen.getByTestId(BALANCE_BREAKDOWN_ERROR_TEST_ID('perps')),
    );

    expect(
      screen.getByTestId(BALANCE_BREAKDOWN_ERROR_MODAL_TEST_ID('perps')),
    ).toBeInTheDocument();
    expect(
      screen.getByText(tEn('balanceBreakdownErrorTitle') as string),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        tEn('balanceBreakdownErrorDescription', [tEn('perps')]) as string,
      ),
    ).toBeInTheDocument();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('shows a threshold for balances that round to zero', () => {
    render(
      createSlices({
        perps: {
          key: 'perps',
          isVisible: true,
          valueFiat: 0.001,
          status: 'ready',
        },
      }),
    );

    expect(
      screen.getByTestId(BALANCE_BREAKDOWN_VALUE_TEST_ID('perps')),
    ).toHaveTextContent('<$0.00');
    expect(
      screen.getByTestId(BALANCE_BREAKDOWN_PERCENTAGE_TEST_ID('perps')),
    ).toHaveTextContent('<1%');
  });

  it('hides balances and shares in privacy mode', () => {
    render(createSlices(), { privacyMode: true });

    expect(
      screen.getByTestId(BALANCE_BREAKDOWN_VALUE_TEST_ID('tokens')),
    ).not.toHaveTextContent('$750.00');
    expect(
      screen.getByTestId(BALANCE_BREAKDOWN_PERCENTAGE_TEST_ID('tokens')),
    ).not.toHaveTextContent('75%');
  });

  it('opens Money Home and records the tap when the Money row is clicked', () => {
    render();

    fireEvent.click(
      screen.getByTestId(BALANCE_BREAKDOWN_ROW_BUTTON_TEST_ID('money')),
    );

    expect(mockNavigate).toHaveBeenCalledWith(MONEY_HOME_ROUTE);
    expect(mockMoneyAnalytics.trackSurfaceClicked).toHaveBeenCalledWith({
      redirectTarget: MoneyScreenName.MoneyHome,
    });
    expect(mockTrackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: MetaMetricsEventName.HomeViewed,
        properties: {
          category: MetaMetricsEventCategory.Home,
          // eslint-disable-next-line @typescript-eslint/naming-convention
          interaction_type: 'balance_breakdown_row_tapped',
          location: 'home',
          // eslint-disable-next-line @typescript-eslint/naming-convention
          section_name: 'money',
          position: 0,
        },
      }),
    );
  });

  it('selects the Tokens tab and scrolls it into view when the Tokens row is clicked', () => {
    mockActiveTab = undefined;
    const scrollIntoView = jest.fn();
    const tokensTab = document.createElement('div');
    tokensTab.setAttribute('data-testid', 'account-overview__asset-tab');
    tokensTab.scrollIntoView = scrollIntoView;
    document.body.appendChild(tokensTab);

    const rafSpy = jest
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((cb: FrameRequestCallback) => {
        cb(0);
        return 0;
      });

    try {
      render();

      fireEvent.click(
        screen.getByTestId(BALANCE_BREAKDOWN_ROW_BUTTON_TEST_ID('tokens')),
      );

      expect(mockSetActiveTab).toHaveBeenCalledWith('tokens');
      expect(scrollIntoView).toHaveBeenCalledWith({
        behavior: 'smooth',
        block: 'start',
      });
      expect(mockNavigate).not.toHaveBeenCalled();
    } finally {
      rafSpy.mockRestore();
      tokensTab.remove();
    }
  });

  it('scrolls the Tokens tab into view without re-selecting it when already active', () => {
    mockActiveTab = 'tokens';
    const scrollIntoView = jest.fn();
    const tokensTab = document.createElement('div');
    tokensTab.setAttribute('data-testid', 'account-overview__asset-tab');
    tokensTab.scrollIntoView = scrollIntoView;
    document.body.appendChild(tokensTab);

    const rafSpy = jest
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((cb: FrameRequestCallback) => {
        cb(0);
        return 0;
      });

    try {
      render();

      fireEvent.click(
        screen.getByTestId(BALANCE_BREAKDOWN_ROW_BUTTON_TEST_ID('tokens')),
      );

      expect(mockSetActiveTab).not.toHaveBeenCalled();
      expect(scrollIntoView).toHaveBeenCalledWith({
        behavior: 'smooth',
        block: 'start',
      });
    } finally {
      mockActiveTab = undefined;
      rafSpy.mockRestore();
      tokensTab.remove();
    }
  });

  it('opens Perps home when the Perps row is activated from the keyboard', async () => {
    render(
      createSlices({
        perps: {
          key: 'perps',
          isVisible: true,
          valueFiat: 10,
          status: 'ready',
        },
      }),
    );

    const user = userEvent.setup();
    const rowButton = screen.getByTestId(
      BALANCE_BREAKDOWN_ROW_BUTTON_TEST_ID('perps'),
    );
    rowButton.focus();
    await user.keyboard('{Enter}');

    expect(mockNavigate).toHaveBeenCalledWith(PERPS_HOME_PAGE_ROUTE);
    expect(mockTrackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        properties: expect.objectContaining({
          // eslint-disable-next-line @typescript-eslint/naming-convention
          section_name: 'perpetuals',
          position: 2,
        }),
      }),
    );
  });

  it('starts a deposit from the Money row Add button without opening Money Home', () => {
    render();

    fireEvent.click(screen.getByTestId(BALANCE_BREAKDOWN_MONEY_ADD_TEST_ID));

    expect(mockMoneyAnalytics.trackButtonClicked).toHaveBeenCalledWith({
      buttonType: MoneyButtonType.Text,
      buttonIntent: MoneyButtonIntent.AddMoney,
      labelKey: 'moneyAdd',
      redirectTarget: MoneyScreenName.MoneyDeposit,
    });
    expect(mockInitiateDeposit).toHaveBeenCalledWith({
      ftueOrigin: {
        kind: 'surface',
        screenName: MoneyScreenName.WalletHome,
        componentName: MoneyComponentName.MoneyRowBalanceBreakdown,
      },
    });
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('records the Money row as viewed once', () => {
    render();

    expect(mockMoneyAnalytics.trackComponentViewed).toHaveBeenCalledTimes(1);
  });
});

function makeSlice(
  key: BalanceSliceKey,
  valueFiat: number,
  status: BalanceSliceStatus = 'ready',
  overrides: Partial<BalanceSlice> = {},
): BalanceSlice {
  return { key, isVisible: true, valueFiat, status, ...overrides };
}

function makeSlices(
  overrides: Partial<Record<BalanceSliceKey, BalanceSlice>> = {},
): Record<BalanceSliceKey, BalanceSlice> {
  return {
    tokens: makeSlice('tokens', 50_000),
    money: makeSlice('money', 0),
    perps: makeSlice('perps', 30_000),
    ...overrides,
  };
}

describe('getVisibleBalanceSliceKeys', () => {
  it('returns visible slices with a value or an error, in display order', () => {
    const keys = getVisibleBalanceSliceKeys(
      makeSlices({
        money: makeSlice('money', 0),
        tokens: makeSlice('tokens', 10),
        perps: makeSlice('perps', 0, 'error'),
      }),
    );

    expect(keys).toStrictEqual(['money', 'tokens', 'perps']);
  });

  it('hides slices that are not visible, including Money', () => {
    const keys = getVisibleBalanceSliceKeys(
      makeSlices({
        money: createIneligibleBalanceSlice('money'),
        tokens: makeSlice('tokens', 10, 'ready', { isVisible: false }),
        perps: createIneligibleBalanceSlice('perps'),
      }),
    );

    expect(keys).toStrictEqual([]);
  });

  it('shows a partial slice with a value', () => {
    const keys = getVisibleBalanceSliceKeys(
      makeSlices({
        money: createIneligibleBalanceSlice('money'),
        tokens: makeSlice('tokens', 0),
        perps: makeSlice('perps', 25, 'partial'),
      }),
    );

    expect(keys).toStrictEqual(['perps']);
  });
});
