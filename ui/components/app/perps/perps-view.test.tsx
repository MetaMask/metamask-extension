import React from 'react';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import { trace, endTrace } from '../../../../shared/lib/trace';
import { renderWithProvider } from '../../../../test/lib/render-helpers-navigate';
import configureStore from '../../../store/store';
import mockState from '../../../../test/data/mock-state.json';
import { usePerpsTransactionHistory } from '../../../hooks/perps/usePerpsTransactionHistory';
import * as streamHooks from '../../../hooks/perps/stream';
import {
  MetaMetricsEventCategory,
  MetaMetricsEventName,
} from '../../../../shared/constants/metametrics';
import {
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
} from '../../../../shared/constants/perps-events';
import {
  PERPS_ACTIVITY_ROUTE,
  PERPS_TRANSACTION_DETAILS_ROUTE,
  TX_DETAILS_ROUTE,
} from '../../../helpers/constants/routes';
import * as mocks from './mocks';
import { PerpsView } from './perps-view';
import { usePerpsTabExploreData } from './hooks/usePerpsTabExploreData';
import type { PerpsTransaction } from './types';

jest.mock('../../../../shared/lib/trace', () => ({
  ...jest.requireActual('../../../../shared/lib/trace'),
  trace: jest.fn(),
  endTrace: jest.fn(),
}));

const mockNavigate = jest.fn();

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockNavigate,
}));

let mockExposeCancelAllOrders = false;
jest.mock('./perps-positions-orders', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  const actual = jest.requireActual('./perps-positions-orders');

  return {
    ...actual,
    PerpsPositionsOrders: (
      props: import('./perps-positions-orders').PerpsPositionsOrdersProps,
    ) => (
      <ReactActual.Fragment>
        <actual.PerpsPositionsOrders {...props} />
        {mockExposeCancelAllOrders ? (
          <button
            data-testid="invoke-cancel-all-orders"
            onClick={props.onCancelAllOrders}
            type="button"
          >
            Cancel all
          </button>
        ) : null}
      </ReactActual.Fragment>
    ),
  };
});

const mockAnalyticsTrackEvent = jest.fn();
const mockUsePerpsEntrySource = jest.fn<
  typeof PERPS_EVENT_VALUE.SOURCE.BOTTOM_NAV_BAR | undefined,
  []
>(() => undefined);

jest.mock('../../../hooks/useAnalytics', () => {
  const { createEventBuilder } = jest.requireActual(
    '../../../../shared/lib/analytics/create-event-builder',
  );

  return {
    useAnalytics: () => ({
      trackEvent: mockAnalyticsTrackEvent,
      createEventBuilder,
    }),
  };
});

const mockSubmitRequestToBackground = jest.fn().mockResolvedValue(undefined);
const mockGetPerpsStreamManager = jest.fn();
const mockReplacePerpsToastByKey = jest.fn();

jest.mock('../../../hooks/perps/usePerpsEntrySource', () => ({
  usePerpsEntrySource: () => mockUsePerpsEntrySource(),
}));

jest.mock('../../../hooks/perps/usePerpsTransactionHistory', () => ({
  usePerpsTransactionHistory: jest.fn(() => ({
    transactions: [],
    isLoading: false,
    error: null,
    refetch: jest.fn(),
  })),
}));

jest.mock('../../../store/background-connection', () => ({
  submitRequestToBackground: (method: string, ...args: unknown[]) => {
    if (method === 'perpsGetLifecycleContext') {
      return Promise.resolve('cold_process');
    }
    if (method === 'perpsMarkForegroundSettled') {
      return Promise.resolve(undefined);
    }
    return mockSubmitRequestToBackground(method, ...args);
  },
}));

jest.mock('../../../../shared/lib/sentry', () => ({
  ...jest.requireActual('../../../../shared/lib/sentry'),
  captureException: jest.fn(),
}));

jest.mock('./perps-toast', () => ({
  PerpsToastProvider: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="perps-toast-provider-mock">{children}</div>
  ),
  usePerpsToast: () => ({
    replacePerpsToastByKey: mockReplacePerpsToastByKey,
  }),
  PERPS_TOAST_KEYS: {
    CLOSE_ALL_IN_PROGRESS: 'perpsToastCloseAllInProgress',
    CLOSE_ALL_PARTIAL: 'perpsToastCloseAllPartial',
    CLOSE_ALL_SUCCESS: 'perpsToastCloseAllSuccess',
    CLOSE_ALL_FAILED: 'perpsToastCloseAllFailed',
  },
}));

jest.mock('../../../providers/perps', () => ({
  getPerpsStreamManager: () => mockGetPerpsStreamManager(),
  usePerpsController: () => ({
    messenger: {
      subscribe: jest.fn(() => jest.fn()),
    },
  }),
}));

// Mock the perps stream hooks (jest.fn so individual tests can override return values)
jest.mock('../../../hooks/perps/stream', () => {
  const streamMocks = jest.requireActual<typeof import('./mocks')>('./mocks');
  return {
    usePerpsLivePositions: jest.fn(() => ({
      positions: streamMocks.mockPositions,
      isInitialLoading: false,
    })),
    usePerpsLiveOrders: jest.fn(() => ({
      orders: streamMocks.mockOrders,
      isInitialLoading: false,
    })),
    usePerpsLiveAccount: jest.fn(() => ({
      account: streamMocks.mockAccountState,
      isInitialLoading: false,
    })),
    usePerpsAssetNames: jest.fn(() => ({
      resolveAssetName: (symbol: string) => symbol,
    })),
  };
});

jest.mock('./hooks/usePerpsTabExploreData', () => ({
  usePerpsTabExploreData: jest.fn(() => ({
    allMarkets: [...mocks.mockCryptoMarkets, ...mocks.mockHip3Markets],
    exploreMarkets: [
      ...mocks.mockCryptoMarkets,
      ...mocks.mockHip3Markets,
    ].slice(0, 5),
    watchlistMarkets: mocks.mockCryptoMarkets.filter((market) =>
      ['BTC', 'ETH'].includes(market.symbol),
    ),
    watchlistCount: 2,
    isInitialLoading: false,
  })),
}));

const mockUsePerpsEligibility = jest.fn(() => ({ isEligible: true }));
jest.mock('../../../hooks/perps/usePerpsEligibility', () => ({
  usePerpsEligibility: () => mockUsePerpsEligibility(),
}));

// By default the compliance gate is a passthrough (wallet not blocked): it runs
// the wrapped action. Individual tests can override it to simulate a block.
const mockComplianceGate = jest.fn(async (action: () => unknown) => action());
jest.mock('../compliance', () => ({
  useSelectedAccountComplianceGate: () => ({ gate: mockComplianceGate }),
}));

jest.mock('./perps-tutorial-modal', () => ({
  PerpsTutorialModal: () => null,
}));

jest.mock('./close-position/close-all-positions-modal', () => ({
  CloseAllPositionsModal: ({
    isOpen,
    onClose,
    onConfirm,
    positions,
    isSubmitting,
  }: {
    isOpen: boolean;
    onClose: () => void;
    onConfirm: () => void;
    positions: unknown[];
    isSubmitting: boolean;
  }) =>
    isOpen ? (
      <div data-testid="perps-close-all-positions-modal">
        <span data-testid="close-all-position-count">{positions.length}</span>
        <button
          data-testid="perps-close-all-positions-modal-submit"
          onClick={onConfirm}
          disabled={isSubmitting}
          type="button"
        >
          Close all
        </button>
        <button
          data-testid="perps-close-all-positions-modal-cancel"
          onClick={onClose}
          type="button"
        >
          Keep positions
        </button>
      </div>
    ) : null,
}));

jest.mock('../../../../shared/lib/perps-formatters', () => ({
  PRICE_RANGES_UNIVERSAL: [],
  formatPerpsFiat: (value: number | string) => `$${Number(value).toFixed(2)}`,
  formatPnl: (value: number | string) => {
    const amount = Number(value);
    return amount >= 0
      ? `+$${Math.abs(amount).toFixed(2)}`
      : `-$${Math.abs(amount).toFixed(2)}`;
  },
}));

const mockStore = configureStore({
  metamask: {
    ...mockState.metamask,
    isTestnet: false,
    isFirstTimeUser: { testnet: false, mainnet: false },
    watchlistMarkets: {
      testnet: [],
      mainnet: ['BTC', 'ETH'],
    },
  },
});

describe('PerpsView', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    mockExposeCancelAllOrders = false;
    mockUsePerpsEntrySource.mockReturnValue(undefined);
    mockUsePerpsEligibility.mockReturnValue({ isEligible: true });
    mockComplianceGate.mockImplementation(async (action: () => unknown) =>
      action(),
    );
    mockSubmitRequestToBackground.mockResolvedValue(undefined);
    jest.mocked(streamHooks.usePerpsLivePositions).mockReturnValue({
      positions: mocks.mockPositions,
      isInitialLoading: false,
      isSeeded: false,
    });
    jest.mocked(streamHooks.usePerpsLiveOrders).mockReturnValue({
      orders: mocks.mockOrders,
      isInitialLoading: false,
    });
    jest.mocked(streamHooks.usePerpsLiveAccount).mockReturnValue({
      account: mocks.mockAccountState,
      isInitialLoading: false,
    });
    jest.mocked(usePerpsTabExploreData).mockReturnValue({
      isLive: true,
      allMarkets: [...mocks.mockCryptoMarkets, ...mocks.mockHip3Markets],
      exploreMarkets: [...mocks.mockCryptoMarkets, ...mocks.mockHip3Markets],
      watchlistMarkets: mocks.mockCryptoMarkets.filter((market) =>
        ['BTC', 'ETH'].includes(market.symbol),
      ),
      watchlistCount: 2,
      isInitialLoading: false,
    });
    mockGetPerpsStreamManager.mockReturnValue({
      init: jest.fn().mockResolvedValue(undefined),
      prewarm: jest.fn(),
      cleanupPrewarm: jest.fn(),
      clearAllOptimisticTPSL: jest.fn(),
      pushPositionsWithOverrides: jest.fn(),
      orders: { pushData: jest.fn() },
    });
  });

  describe('with default mock data (positions and orders)', () => {
    it('waits for pending orders before completing the Mobile Home trace', async () => {
      jest
        .mocked(streamHooks.usePerpsLiveOrders)
        .mockReturnValue({ orders: [], isInitialLoading: true });
      const store = configureStore(mockState);
      const { rerender } = renderWithProvider(<PerpsView />, store);
      expect(endTrace).not.toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Perps Entry To Live Market List',
          data: expect.objectContaining({ success: true }),
        }),
      );

      jest
        .mocked(streamHooks.usePerpsLiveOrders)
        .mockReturnValue({ orders: mocks.mockOrders, isInitialLoading: false });
      rerender(<PerpsView />);

      await waitFor(() => {
        expect(trace).toHaveBeenCalledWith(
          expect.objectContaining({
            name: 'Perps Entry To Live Market List',
            op: 'perps.operation',
          }),
        );
        expect(endTrace).toHaveBeenCalledWith(
          expect.objectContaining({
            name: 'Perps Entry To Live Market List',
            data: { success: true, variant: 'order' },
          }),
        );
      });
    });

    it('renders the perps tab view', () => {
      renderWithProvider(<PerpsView />, mockStore);

      expect(
        screen.getByTestId('parent-selector-perps-tab'),
      ).toBeInTheDocument();
    });

    it('renders the balance actions header', () => {
      renderWithProvider(<PerpsView />, mockStore);

      expect(screen.getByTestId('perps-balance-actions')).toBeInTheDocument();
    });

    it('renders the Perps title above the balance actions', () => {
      renderWithProvider(<PerpsView />, mockStore);

      expect(screen.getByTestId('perps-view-title')).toBeInTheDocument();
    });

    it('shows positions section when mock positions exist', () => {
      // Default mocks have positions
      expect(mocks.mockPositions.length).toBeGreaterThan(0);

      renderWithProvider(<PerpsView />, mockStore);

      expect(screen.getByTestId('perps-positions-section')).toBeInTheDocument();
    });

    it('shows orders section when mock orders exist', () => {
      // Default mocks have orders
      expect(mocks.mockOrders.length).toBeGreaterThan(0);

      renderWithProvider(<PerpsView />, mockStore);

      expect(screen.getByTestId('perps-orders-section')).toBeInTheDocument();
    });

    it('shows explore markets section', () => {
      renderWithProvider(<PerpsView />, mockStore);

      expect(
        screen.getByTestId('perps-explore-markets-row'),
      ).toBeInTheDocument();
    });

    it('shows the top movers section', () => {
      renderWithProvider(<PerpsView />, mockStore);

      expect(screen.getByTestId('perps-top-movers')).toBeInTheDocument();
    });

    it('renders position cards for each position', () => {
      renderWithProvider(<PerpsView />, mockStore);

      // Check that at least the first position is rendered
      expect(screen.getByTestId('position-card-ETH')).toBeInTheDocument();
    });

    it('renders the aggregate Unrealized P&L subtitle under the Your positions header', () => {
      renderWithProvider(<PerpsView />, mockStore);

      expect(screen.getByTestId('perps-positions-pnl')).toBeInTheDocument();
      expect(screen.getByTestId('perps-positions-pnl').textContent).toContain(
        'Unrealized P&L',
      );
    });

    it('renders single-position summary RoE from the same position value as the card, under the Your positions header', () => {
      jest.mocked(streamHooks.usePerpsLivePositions).mockReturnValue({
        positions: [
          {
            ...mocks.mockPositions[0],
            unrealizedPnl: '4.20',
            returnOnEquity: '0.42',
          },
        ],
        isInitialLoading: false,
        isSeeded: false,
      });
      jest.mocked(streamHooks.usePerpsLiveAccount).mockReturnValue({
        account: {
          ...mocks.mockAccountState,
          unrealizedPnl: '1.00',
          returnOnEquity: '1',
        },
        isInitialLoading: false,
      });

      renderWithProvider(<PerpsView />, mockStore);

      expect(screen.getByTestId('perps-positions-roe-value')).toHaveTextContent(
        '42.00%',
      );
      expect(screen.getByTestId('position-card-roe-ETH')).toHaveTextContent(
        '42.00%',
      );
    });

    it('keeps multi-position summary RoE on the account aggregate, under the Your positions header', () => {
      jest.mocked(streamHooks.usePerpsLivePositions).mockReturnValue({
        positions: [
          {
            ...mocks.mockPositions[0],
            returnOnEquity: '0.42',
          },
          {
            ...mocks.mockPositions[1],
            returnOnEquity: '0.24',
          },
        ],
        isInitialLoading: false,
        isSeeded: false,
      });
      jest.mocked(streamHooks.usePerpsLiveAccount).mockReturnValue({
        account: {
          ...mocks.mockAccountState,
          returnOnEquity: '1',
        },
        isInitialLoading: false,
      });

      renderWithProvider(<PerpsView />, mockStore);

      expect(screen.getByTestId('perps-positions-roe-value')).toHaveTextContent(
        '1.00%',
      );
    });

    it('renders order cards for each order', () => {
      renderWithProvider(<PerpsView />, mockStore);

      // Check that at least the first order is rendered
      expect(screen.getByTestId('order-card-order-001')).toBeInTheDocument();
    });

    it('filters TP/SL trigger orders from Open orders on the Perps tab', () => {
      renderWithProvider(<PerpsView />, mockStore);

      expect(screen.getByTestId('order-card-order-001')).toBeInTheDocument();
      expect(
        screen.queryByTestId('order-card-order-004'),
      ).not.toBeInTheDocument();
    });

    it('displays position section header', () => {
      renderWithProvider(<PerpsView />, mockStore);

      expect(screen.getByText(/positions/iu)).toBeInTheDocument();
    });

    it('displays orders section header', () => {
      renderWithProvider(<PerpsView />, mockStore);

      expect(screen.getByText(/open orders/iu)).toBeInTheDocument();
    });

    it('displays close all button in positions section', () => {
      renderWithProvider(<PerpsView />, mockStore);

      expect(
        screen.getByTestId('perps-close-all-positions'),
      ).toBeInTheDocument();
    });

    it('shows Support & Learn section with Learn basics', () => {
      renderWithProvider(<PerpsView />, mockStore);

      expect(screen.getByTestId('perps-learn-basics')).toBeInTheDocument();
    });

    it('shows Recent Activity section', () => {
      renderWithProvider(<PerpsView />, mockStore);

      expect(
        screen.getByTestId('perps-recent-activity-empty'),
      ).toBeInTheDocument();
    });

    it('shows Recent Activity list when transaction history has items', () => {
      jest.mocked(usePerpsTransactionHistory).mockReturnValueOnce({
        transactions: mocks.mockTransactions,
        isLoading: false,
        error: null,
        refetch: jest.fn(),
      });

      renderWithProvider(<PerpsView />, mockStore);

      expect(screen.getByTestId('perps-recent-activity')).toBeInTheDocument();
      expect(
        screen.getByTestId('perps-recent-activity-see-all'),
      ).toBeInTheDocument();
    });

    it('filters out order and funding transactions from Recent Activity', () => {
      // mockTransactions contains trades (tx-001, tx-002, tx-002b),
      // a funding entry (tx-003), orders (tx-004 to tx-004d), and a deposit (tx-005)
      jest.mocked(usePerpsTransactionHistory).mockReturnValueOnce({
        transactions: mocks.mockTransactions,
        isLoading: false,
        error: null,
        refetch: jest.fn(),
      });

      renderWithProvider(<PerpsView />, mockStore);

      // Trade and deposit cards should be shown
      expect(screen.getByTestId('transaction-card-tx-001')).toBeInTheDocument();
      expect(screen.getByTestId('transaction-card-tx-005')).toBeInTheDocument();

      // Funding and order cards must not appear in Recent Activity
      expect(
        screen.queryByTestId('transaction-card-tx-003'),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByTestId('transaction-card-tx-004'),
      ).not.toBeInTheDocument();
    });

    it('navigates to the Perps transaction details page when a Recent Activity trade row is clicked', () => {
      jest.mocked(usePerpsTransactionHistory).mockReturnValueOnce({
        transactions: mocks.mockTransactions,
        isLoading: false,
        error: null,
        refetch: jest.fn(),
      });

      renderWithProvider(<PerpsView />, mockStore);

      fireEvent.click(screen.getByTestId('transaction-card-tx-001'));

      const tradeTransaction = mocks.mockTransactions.find(
        (transaction) => transaction.id === 'tx-001',
      );
      expect(mockNavigate).toHaveBeenCalledWith(
        PERPS_TRANSACTION_DETAILS_ROUTE,
        { state: { transaction: tradeTransaction } },
      );
    });

    it('navigates to the generic tx details route when a Recent Activity deposit row is clicked', () => {
      jest.mocked(usePerpsTransactionHistory).mockReturnValueOnce({
        transactions: mocks.mockTransactions,
        isLoading: false,
        error: null,
        refetch: jest.fn(),
      });

      renderWithProvider(<PerpsView />, mockStore);

      fireEvent.click(screen.getByTestId('transaction-card-tx-005'));

      const depositTransaction = mocks.mockTransactions.find(
        (transaction) => transaction.id === 'tx-005',
      );
      expect(mockNavigate).toHaveBeenCalledWith(
        `${TX_DETAILS_ROUTE}/eip155:42161/${depositTransaction?.depositWithdrawal?.txHash}`,
        { state: undefined },
      );
    });

    it('falls back to the activity list when a Recent Activity row has no destination', () => {
      const baseDeposit = mocks.mockTransactions.find(
        (transaction) => transaction.id === 'tx-005',
      );
      if (!baseDeposit) {
        throw new Error('tx-005 fixture not found in mockTransactions');
      }
      const depositWithoutTxHash: PerpsTransaction = {
        ...baseDeposit,
        depositWithdrawal: undefined,
      };
      jest.mocked(usePerpsTransactionHistory).mockReturnValueOnce({
        transactions: [depositWithoutTxHash],
        isLoading: false,
        error: null,
        refetch: jest.fn(),
      });

      renderWithProvider(<PerpsView />, mockStore);

      fireEvent.click(screen.getByTestId('transaction-card-tx-005'));

      expect(mockNavigate).toHaveBeenCalledWith(PERPS_ACTIVITY_ROUTE);
    });

    it('shows watchlist when mock watchlist symbols match market data', () => {
      renderWithProvider(<PerpsView />, mockStore);

      expect(screen.getByTestId('perps-watchlist')).toBeInTheDocument();
    });
  });

  describe('component structure', () => {
    it('does not own a PerpsToastProvider wrapper', () => {
      renderWithProvider(<PerpsView />, mockStore);

      expect(
        screen.queryByTestId('perps-toast-provider-mock'),
      ).not.toBeInTheDocument();
    });

    it('renders positions before orders', () => {
      renderWithProvider(<PerpsView />, mockStore);

      const positionsSection = screen.getByTestId('perps-positions-section');
      const ordersSection = screen.getByTestId('perps-orders-section');

      // Both should exist
      expect(positionsSection).toBeInTheDocument();
      expect(ordersSection).toBeInTheDocument();

      // Positions should come before orders in the DOM
      const view = screen.getByTestId('parent-selector-perps-tab');
      const children = view.querySelectorAll('[data-testid]');
      const childTestIds = Array.from(children).map((child) =>
        child.getAttribute('data-testid'),
      );

      const positionsIndex = childTestIds.indexOf('perps-positions-section');
      const ordersIndex = childTestIds.indexOf('perps-orders-section');

      expect(positionsIndex).toBeLessThan(ordersIndex);
    });
  });

  describe('close all and cancel all', () => {
    it('opens confirmation modal when close all button is clicked', () => {
      renderWithProvider(<PerpsView />, mockStore);

      fireEvent.click(screen.getByTestId('perps-close-all-positions'));

      expect(
        screen.getByTestId('perps-close-all-positions-modal'),
      ).toBeInTheDocument();
    });

    it('does not open the confirmation modal when the compliance gate blocks', async () => {
      // Simulate a blocked wallet: the gate short-circuits and never runs the
      // wrapped action that opens the confirmation modal.
      mockComplianceGate.mockImplementationOnce(async () => undefined);
      renderWithProvider(<PerpsView />, mockStore);

      fireEvent.click(screen.getByTestId('perps-close-all-positions'));

      await waitFor(() => expect(mockComplianceGate).toHaveBeenCalled());
      expect(
        screen.queryByTestId('perps-close-all-positions-modal'),
      ).not.toBeInTheDocument();
      expect(mockSubmitRequestToBackground).not.toHaveBeenCalledWith(
        'perpsClosePositions',
        expect.anything(),
      );
    });

    it('calls batch close after confirmation and applies a single positions snapshot', async () => {
      const clearAll = jest.fn();
      const pushPositions = jest.fn();
      mockGetPerpsStreamManager.mockReturnValue({
        init: jest.fn().mockResolvedValue(undefined),
        prewarm: jest.fn(),
        cleanupPrewarm: jest.fn(),
        clearAllOptimisticTPSL: clearAll,
        pushPositionsWithOverrides: pushPositions,
        orders: { pushData: jest.fn() },
      });
      mockSubmitRequestToBackground.mockImplementation((method: string) => {
        if (method === 'perpsClosePositions') {
          return Promise.resolve({ success: true });
        }
        if (method === 'perpsGetPositions') {
          return Promise.resolve([]);
        }
        return Promise.resolve(undefined);
      });

      renderWithProvider(<PerpsView />, mockStore);

      fireEvent.click(screen.getByTestId('perps-close-all-positions'));
      fireEvent.click(
        screen.getByTestId('perps-close-all-positions-modal-submit'),
      );

      await waitFor(() => {
        expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
          'perpsClosePositions',
          [{ closeAll: true }],
        );
      });
      await waitFor(() => {
        expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
          'perpsGetPositions',
          [],
        );
      });
      expect(clearAll).toHaveBeenCalledTimes(1);
      expect(pushPositions).toHaveBeenCalledTimes(1);
      expect(pushPositions).toHaveBeenCalledWith([]);
    });

    it('does not execute close all when confirmation is cancelled', () => {
      renderWithProvider(<PerpsView />, mockStore);

      fireEvent.click(screen.getByTestId('perps-close-all-positions'));
      expect(
        screen.getByTestId('perps-close-all-positions-modal'),
      ).toBeInTheDocument();

      fireEvent.click(
        screen.getByTestId('perps-close-all-positions-modal-cancel'),
      );

      expect(mockSubmitRequestToBackground).not.toHaveBeenCalledWith(
        'perpsClosePositions',
        expect.anything(),
      );
    });

    it('does not show cancel all when only TP/SL trigger orders are open', () => {
      jest.mocked(streamHooks.usePerpsLiveOrders).mockReturnValue({
        orders: [
          {
            orderId: 'tp-only-1',
            symbol: 'ARB',
            side: 'sell',
            orderType: 'limit',
            size: '500.0',
            originalSize: '500.0',
            price: '1.15',
            filledSize: '0',
            remainingSize: '500.0',
            status: 'open',
            timestamp: Date.now(),
            isTrigger: true,
            triggerPrice: '1.15',
            detailedOrderType: 'Take Profit Limit',
          },
        ],
        isInitialLoading: false,
      });

      renderWithProvider(<PerpsView />, mockStore);

      expect(
        screen.queryByTestId('perps-cancel-all-orders'),
      ).not.toBeInTheDocument();
      expect(mockSubmitRequestToBackground).not.toHaveBeenCalledWith(
        'perpsCancelOrders',
        [{ cancelAll: true }],
      );
    });

    it('reports the displayed error screen when cancel all returns success: false', async () => {
      mockExposeCancelAllOrders = true;
      mockSubmitRequestToBackground.mockResolvedValue({ success: false });

      renderWithProvider(<PerpsView />, mockStore);

      fireEvent.click(screen.getByTestId('invoke-cancel-all-orders'));

      await waitFor(() => {
        expect(screen.getByText("We couldn't load this page.")).toBeVisible();
      });
      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'perpsCancelOrders',
        [{ cancelAll: true }],
      );
      expect(mockSubmitRequestToBackground).not.toHaveBeenCalledWith(
        'perpsGetOpenOrders',
        [],
      );
      expect(mockAnalyticsTrackEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          name: MetaMetricsEventName.PerpsScreenViewed,
          properties: expect.objectContaining({
            [PERPS_EVENT_PROPERTY.SCREEN_TYPE]:
              PERPS_EVENT_VALUE.SCREEN_TYPE.ERROR,
            [PERPS_EVENT_PROPERTY.SCREEN_NAME]:
              PERPS_EVENT_VALUE.SCREEN_NAME.PERPS_HOME,
          }),
        }),
      );
      expect(mockAnalyticsTrackEvent).not.toHaveBeenCalledWith(
        expect.objectContaining({ name: MetaMetricsEventName.PerpsError }),
      );
      expect(mockAnalyticsTrackEvent).not.toHaveBeenCalledWith(
        expect.objectContaining({
          name: MetaMetricsEventName.PerpsOrderCancelTransaction,
        }),
      );
    });

    it('reports the displayed error when cancel all throws', async () => {
      mockExposeCancelAllOrders = true;
      mockSubmitRequestToBackground.mockRejectedValueOnce(
        new Error('Cancel transport failed'),
      );

      renderWithProvider(<PerpsView />, mockStore);

      fireEvent.click(screen.getByTestId('invoke-cancel-all-orders'));

      await waitFor(() => {
        expect(screen.getByText("We couldn't load this page.")).toBeVisible();
      });
      expect(mockAnalyticsTrackEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          name: MetaMetricsEventName.PerpsError,
          properties: expect.objectContaining({
            [PERPS_EVENT_PROPERTY.ERROR_TYPE]:
              PERPS_EVENT_VALUE.ERROR_TYPE.BACKEND,
            [PERPS_EVENT_PROPERTY.ERROR_MESSAGE]: 'Cancel transport failed',
          }),
        }),
      );
      expect(mockAnalyticsTrackEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          name: MetaMetricsEventName.PerpsScreenViewed,
          properties: expect.objectContaining({
            [PERPS_EVENT_PROPERTY.SCREEN_TYPE]:
              PERPS_EVENT_VALUE.SCREEN_TYPE.ERROR,
            [PERPS_EVENT_PROPERTY.SCREEN_NAME]:
              PERPS_EVENT_VALUE.SCREEN_NAME.PERPS_HOME,
          }),
        }),
      );
    });

    it('shows partial toast and reports EXECUTED with the count when some positions fail to close', async () => {
      mockSubmitRequestToBackground.mockImplementation((method: string) => {
        if (method === 'perpsClosePositions') {
          // Shape the controller actually produces: it sets
          // `success = successCount > 0`, so a partial batch is success: true.
          return Promise.resolve({
            success: true,
            successCount: 1,
            failureCount: 1,
          });
        }
        return Promise.resolve(undefined);
      });

      renderWithProvider(<PerpsView />, mockStore);

      fireEvent.click(screen.getByTestId('perps-close-all-positions'));
      fireEvent.click(
        screen.getByTestId('perps-close-all-positions-modal-submit'),
      );

      await waitFor(() => {
        expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
          key: 'perpsToastCloseAllPartial',
          messageParams: [1, mocks.mockPositions.length],
        });
      });

      // 9.2.1's batch close event carries status/duration/bulk_action_id but not
      // number_positions_closed, so the client stays the only source of the
      // count. The status must match the controller's, which reports EXECUTED
      // for any batch with successCount > 0 — a client FAILED here would
      // contradict the controller's event for the same action.
      const closeTxCalls = mockAnalyticsTrackEvent.mock.calls.filter(
        ([arg]) =>
          arg?.name === MetaMetricsEventName.PerpsPositionCloseTransaction,
      );
      expect(closeTxCalls).toHaveLength(1);
      expect(closeTxCalls[0][0].properties).toEqual(
        expect.objectContaining({
          [PERPS_EVENT_PROPERTY.STATUS]: PERPS_EVENT_VALUE.STATUS.EXECUTED,
          [PERPS_EVENT_PROPERTY.NUMBER_POSITIONS_CLOSED]: 1,
        }),
      );
    });

    it('reports EXECUTED with the full count when every position closes', async () => {
      mockSubmitRequestToBackground.mockImplementation((method: string) => {
        if (method === 'perpsClosePositions') {
          return Promise.resolve({
            success: true,
            successCount: mocks.mockPositions.length,
            failureCount: 0,
          });
        }
        return Promise.resolve([]);
      });

      renderWithProvider(<PerpsView />, mockStore);

      fireEvent.click(screen.getByTestId('perps-close-all-positions'));
      fireEvent.click(
        screen.getByTestId('perps-close-all-positions-modal-submit'),
      );

      await waitFor(() => {
        expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
          key: 'perpsToastCloseAllSuccess',
        });
      });

      const closeTxCalls = mockAnalyticsTrackEvent.mock.calls.filter(
        ([arg]) =>
          arg?.name === MetaMetricsEventName.PerpsPositionCloseTransaction,
      );
      expect(closeTxCalls).toHaveLength(1);
      expect(closeTxCalls[0][0].properties).toEqual(
        expect.objectContaining({
          [PERPS_EVENT_PROPERTY.STATUS]: PERPS_EVENT_VALUE.STATUS.EXECUTED,
          [PERPS_EVENT_PROPERTY.NUMBER_POSITIONS_CLOSED]:
            mocks.mockPositions.length,
        }),
      );
    });

    it('shows failed toast when all positions fail to close and still reports the count', async () => {
      mockSubmitRequestToBackground.mockImplementation((method: string) => {
        if (method === 'perpsClosePositions') {
          return Promise.resolve({
            success: false,
            successCount: 0,
            failureCount: 2,
          });
        }
        return Promise.resolve(undefined);
      });

      renderWithProvider(<PerpsView />, mockStore);

      fireEvent.click(screen.getByTestId('perps-close-all-positions'));
      fireEvent.click(
        screen.getByTestId('perps-close-all-positions-modal-submit'),
      );

      await waitFor(() => {
        expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
          key: 'perpsToastCloseAllFailed',
        });
      });

      const closeTxCalls = mockAnalyticsTrackEvent.mock.calls.filter(
        ([arg]) =>
          arg?.name === MetaMetricsEventName.PerpsPositionCloseTransaction,
      );
      expect(closeTxCalls).toHaveLength(1);
      expect(closeTxCalls[0][0].properties).toEqual(
        expect.objectContaining({
          [PERPS_EVENT_PROPERTY.STATUS]: PERPS_EVENT_VALUE.STATUS.FAILED,
          [PERPS_EVENT_PROPERTY.NUMBER_POSITIONS_CLOSED]: 0,
        }),
      );
    });

    it('reports the displayed error when close all throws', async () => {
      mockSubmitRequestToBackground.mockRejectedValueOnce(
        new Error('Close transport failed'),
      );

      renderWithProvider(<PerpsView />, mockStore);

      fireEvent.click(screen.getByTestId('perps-close-all-positions'));
      fireEvent.click(
        screen.getByTestId('perps-close-all-positions-modal-submit'),
      );

      await waitFor(() => {
        expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
          key: 'perpsToastCloseAllFailed',
        });
      });
      expect(mockAnalyticsTrackEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          name: MetaMetricsEventName.PerpsError,
          properties: expect.objectContaining({
            [PERPS_EVENT_PROPERTY.ERROR_TYPE]:
              PERPS_EVENT_VALUE.ERROR_TYPE.BACKEND,
            [PERPS_EVENT_PROPERTY.ERROR_MESSAGE]: 'Close transport failed',
          }),
        }),
      );
      expect(mockAnalyticsTrackEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          name: MetaMetricsEventName.PerpsScreenViewed,
          properties: expect.objectContaining({
            [PERPS_EVENT_PROPERTY.SCREEN_TYPE]:
              PERPS_EVENT_VALUE.SCREEN_TYPE.ERROR,
            [PERPS_EVENT_PROPERTY.SCREEN_NAME]:
              PERPS_EVENT_VALUE.SCREEN_NAME.PERPS_HOME,
          }),
        }),
      );
    });
  });

  describe('geo-blocking', () => {
    it('renders the geo-block modal element (closed by default)', () => {
      mockUsePerpsEligibility.mockReturnValue({ isEligible: false });
      renderWithProvider(<PerpsView />, mockStore);

      expect(
        screen.getByTestId('parent-selector-perps-tab'),
      ).toBeInTheDocument();
    });
  });

  describe('loading tree', () => {
    const mockLoading = (watchlistCount: number) => {
      jest.mocked(usePerpsTabExploreData).mockReturnValue({
        allMarkets: [],
        exploreMarkets: [],
        watchlistMarkets: [],
        watchlistCount,
        isInitialLoading: true,
        isLive: true,
      });
    };

    it('reserves a row per starred market so Products does not jump', () => {
      mockLoading(2);

      renderWithProvider(<PerpsView />, mockStore);

      // Positions, orders, the watchlist reservation and recent activity: the
      // watchlist slot is what keeps Products where it lands once loaded.
      expect(screen.getAllByTestId('perps-section-skeleton')).toHaveLength(4);
      expect(
        screen.getByTestId('perps-products-categories-skeleton'),
      ).toBeInTheDocument();
    });

    it('reserves nothing for a user with an empty watchlist', () => {
      mockLoading(0);

      renderWithProvider(<PerpsView />, mockStore);

      // No watchlist section will appear on load, so reserving a slot for it
      // would itself be the layout jump.
      expect(screen.getAllByTestId('perps-section-skeleton')).toHaveLength(3);
    });
  });

  it('passes tab explore and watchlist markets from the tab hook', () => {
    jest.mocked(usePerpsTabExploreData).mockReturnValue({
      isLive: true,
      allMarkets: [...mocks.mockCryptoMarkets, ...mocks.mockHip3Markets],
      exploreMarkets: [mocks.mockCryptoMarkets[0]],
      watchlistMarkets: [mocks.mockCryptoMarkets[1]],
      watchlistCount: 1,
      isInitialLoading: false,
    });

    renderWithProvider(<PerpsView />, mockStore);

    expect(screen.getByTestId('explore-markets-BTC')).toBeInTheDocument();
    expect(screen.queryByTestId('explore-markets-ETH')).not.toBeInTheDocument();
    expect(screen.getByTestId('perps-watchlist-ETH')).toBeInTheDocument();
    expect(screen.queryByTestId('perps-watchlist-BTC')).not.toBeInTheDocument();
  });

  describe('analytics tracking', () => {
    it('fires Perp Screen Viewed with wallet_home_perps_tab screen_type once loading completes', () => {
      renderWithProvider(<PerpsView />, mockStore);

      const screenViewedCalls = mockAnalyticsTrackEvent.mock.calls.filter(
        ([arg]) => arg?.name === MetaMetricsEventName.PerpsScreenViewed,
      );

      expect(screenViewedCalls).toHaveLength(1);
      expect(screenViewedCalls[0][0]).toEqual(
        expect.objectContaining({
          name: MetaMetricsEventName.PerpsScreenViewed,
          properties: expect.objectContaining({
            category: MetaMetricsEventCategory.Perps,
            [PERPS_EVENT_PROPERTY.SCREEN_TYPE]: 'wallet_home_perps_tab',
            [PERPS_EVENT_PROPERTY.OPEN_POSITION]: expect.any(Number),
            [PERPS_EVENT_PROPERTY.OPEN_ORDER]: expect.any(Number),
            [PERPS_EVENT_PROPERTY.SOURCE]: 'homescreen_tab',
            [PERPS_EVENT_PROPERTY.HAS_PERP_BALANCE]: true,
          }),
        }),
      );
    });

    it('fires Perp Screen Viewed with bottom_nav_bar source when opened from bottom nav', () => {
      mockUsePerpsEntrySource.mockReturnValue(
        PERPS_EVENT_VALUE.SOURCE.BOTTOM_NAV_BAR,
      );

      renderWithProvider(<PerpsView />, mockStore);

      expect(mockAnalyticsTrackEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          name: MetaMetricsEventName.PerpsScreenViewed,
          properties: expect.objectContaining({
            [PERPS_EVENT_PROPERTY.SOURCE]:
              PERPS_EVENT_VALUE.SOURCE.BOTTOM_NAV_BAR,
          }),
        }),
      );
    });

    it('does not fire Perp Screen Viewed while loading', () => {
      jest.mocked(streamHooks.usePerpsLivePositions).mockReturnValue({
        positions: mocks.mockPositions,
        isInitialLoading: true,
        isSeeded: false,
      });

      renderWithProvider(<PerpsView />, mockStore);

      expect(mockAnalyticsTrackEvent).not.toHaveBeenCalledWith(
        expect.objectContaining({
          name: MetaMetricsEventName.PerpsScreenViewed,
        }),
      );
    });

    it('does not fire Perp Screen Viewed while account data is still loading', () => {
      // positions/orders/markets are ready but account hasn't arrived yet
      jest.mocked(streamHooks.usePerpsLiveAccount).mockReturnValue({
        account: null,
        isInitialLoading: true,
      });

      renderWithProvider(<PerpsView />, mockStore);

      expect(mockAnalyticsTrackEvent).not.toHaveBeenCalledWith(
        expect.objectContaining({
          name: MetaMetricsEventName.PerpsScreenViewed,
        }),
      );
    });

    it('tracks has_perp_balance when unified account funds are tradeable but not withdrawable', () => {
      jest.mocked(streamHooks.usePerpsLiveAccount).mockReturnValue({
        account: {
          ...mocks.mockAccountState,
          spendableBalance: '0',
          withdrawableBalance: '100',
        },
        isInitialLoading: false,
      });

      renderWithProvider(<PerpsView />, mockStore);

      expect(mockAnalyticsTrackEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          name: MetaMetricsEventName.PerpsScreenViewed,
          properties: expect.objectContaining({
            [PERPS_EVENT_PROPERTY.HAS_PERP_BALANCE]: true,
          }),
        }),
      );
    });

    it('reports no perp balance when withdrawableBalance is zero even if spendableBalance is positive', () => {
      jest.mocked(streamHooks.usePerpsLiveAccount).mockReturnValue({
        account: {
          ...mocks.mockAccountState,
          spendableBalance: '100',
          withdrawableBalance: '0',
        },
        isInitialLoading: false,
      });

      renderWithProvider(<PerpsView />, mockStore);

      expect(mockAnalyticsTrackEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          name: MetaMetricsEventName.PerpsScreenViewed,
          properties: expect.objectContaining({
            [PERPS_EVENT_PROPERTY.HAS_PERP_BALANCE]: false,
          }),
        }),
      );
    });
  });

  describe('aggregated multi-venue batch routing (perps-controller 28.0.0)', () => {
    it('passes venue-qualified targets to perpsClosePositions when all positions carry providerId', async () => {
      jest.mocked(streamHooks.usePerpsLivePositions).mockReturnValue({
        positions: [
          { ...mocks.mockPositions[0], symbol: 'ETH', providerId: 'lighter' },
          {
            ...mocks.mockPositions[1],
            symbol: 'BTC',
            providerId: 'hyperliquid',
          },
        ],
        isInitialLoading: false,
        isSeeded: true,
      });
      mockSubmitRequestToBackground.mockImplementation((method: string) => {
        if (method === 'perpsClosePositions') {
          return Promise.resolve({ success: true });
        }
        if (method === 'perpsGetPositions') {
          return Promise.resolve([]);
        }
        return Promise.resolve(undefined);
      });

      const aggregatedStore = configureStore({
        ...mockState,
        metamask: {
          ...mockState.metamask,
          activeProvider: 'aggregated',
          defaultProvider: 'hyperliquid',
        },
      });

      renderWithProvider(<PerpsView />, aggregatedStore);

      fireEvent.click(screen.getByTestId('perps-close-all-positions'));
      fireEvent.click(
        screen.getByTestId('perps-close-all-positions-modal-submit'),
      );

      await waitFor(() => {
        expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
          'perpsClosePositions',
          [
            {
              targets: [
                { symbol: 'ETH', providerId: 'lighter' },
                { symbol: 'BTC', providerId: 'hyperliquid' },
              ],
            },
          ],
        );
      });
    });

    it('falls back to explicit defaultProvider on closeAll when a position omits providerId in aggregated mode', async () => {
      jest.mocked(streamHooks.usePerpsLivePositions).mockReturnValue({
        positions: [
          { ...mocks.mockPositions[0], symbol: 'ETH', providerId: 'lighter' },
          { ...mocks.mockPositions[1], symbol: 'BTC', providerId: undefined },
        ],
        isInitialLoading: false,
        isSeeded: true,
      });
      mockSubmitRequestToBackground.mockImplementation((method: string) => {
        if (method === 'perpsClosePositions') {
          return Promise.resolve({ success: true });
        }
        if (method === 'perpsGetPositions') {
          return Promise.resolve([]);
        }
        return Promise.resolve(undefined);
      });

      const aggregatedStore = configureStore({
        ...mockState,
        metamask: {
          ...mockState.metamask,
          activeProvider: 'aggregated',
          defaultProvider: 'hyperliquid',
        },
      });

      renderWithProvider(<PerpsView />, aggregatedStore);

      fireEvent.click(screen.getByTestId('perps-close-all-positions'));
      fireEvent.click(
        screen.getByTestId('perps-close-all-positions-modal-submit'),
      );

      await waitFor(() => {
        expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
          'perpsClosePositions',
          [{ closeAll: true, providerId: 'hyperliquid' }],
        );
      });
    });

    it('passes venue-qualified orders to perpsCancelOrders when all orders carry providerId', async () => {
      mockExposeCancelAllOrders = true;
      jest.mocked(streamHooks.usePerpsLiveOrders).mockReturnValue({
        orders: [
          {
            orderId: 'ord-1',
            symbol: 'ETH',
            side: 'buy',
            orderType: 'limit',
            size: '1',
            originalSize: '1',
            price: '3000',
            filledSize: '0',
            remainingSize: '1',
            status: 'open',
            timestamp: Date.now(),
            providerId: 'lighter',
          },
          {
            orderId: 'ord-2',
            symbol: 'BTC',
            side: 'sell',
            orderType: 'limit',
            size: '0.1',
            originalSize: '0.1',
            price: '50000',
            filledSize: '0',
            remainingSize: '0.1',
            status: 'open',
            timestamp: Date.now(),
            providerId: 'hyperliquid',
          },
        ],
        isInitialLoading: false,
      });
      mockSubmitRequestToBackground.mockImplementation((method: string) => {
        if (method === 'perpsCancelOrders') {
          return Promise.resolve({ success: true });
        }
        if (method === 'perpsGetOpenOrders') {
          return Promise.resolve([]);
        }
        return Promise.resolve(undefined);
      });

      const aggregatedStore = configureStore({
        ...mockState,
        metamask: {
          ...mockState.metamask,
          activeProvider: 'aggregated',
          defaultProvider: 'hyperliquid',
        },
      });

      renderWithProvider(<PerpsView />, aggregatedStore);

      fireEvent.click(screen.getByTestId('invoke-cancel-all-orders'));

      await waitFor(() => {
        expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
          'perpsCancelOrders',
          [
            {
              orders: [
                {
                  orderId: 'ord-1',
                  providerId: 'lighter',
                  orderType: 'limit',
                },
                {
                  orderId: 'ord-2',
                  providerId: 'hyperliquid',
                  orderType: 'limit',
                },
              ],
            },
          ],
        );
      });
    });
  });
});
