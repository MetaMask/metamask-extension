import { it } from '@jest/globals';
import type {
  AccountState,
  CandleData,
  CandlePeriod,
  Order,
  OrderBookData,
  PriceUpdate,
  MarketInfo,
  Position,
  PerpsMarketData,
} from '@metamask/perps-controller';
import {
  screen,
  fireEvent,
  act,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import configureMockStore from 'redux-mock-store';
import thunk from 'redux-thunk';

import mockState from '../../../test/data/mock-state.json';
import { enLocale as messages, tEn } from '../../../test/lib/i18n-helpers';
import {
  PERPS_MIN_MARKET_ORDER_USD,
  PERPS_UNFUNDED_BALANCE_THRESHOLD_USDC,
} from '../../components/app/perps/constants';
import {
  confirmUnfundedDepositFunnel,
  markUnfundedDepositFunnel,
} from '../../components/app/perps/utils/unfunded-deposit-funnel';
import { bpsToPercent } from '../../components/app/perps/constants/slippageConfig';
import { renderWithProvider } from '../../../test/lib/render-helpers-navigate';
import {
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
} from '../../../shared/constants/perps-events';
import {
  MetaMetricsEventCategory,
  MetaMetricsEventName,
} from '../../../shared/constants/metametrics';
import {
  mockPositions,
  mockAccountState,
  mockCryptoMarkets,
  mockHip3Markets,
} from '../../components/app/perps/mocks';
import type { UsePerpsMaxSlippageReturn } from '../../hooks/perps/usePerpsMaxSlippage';
import PerpsOrderEntryPage, {
  shouldShowPerpsOrderSubmissionToasts,
  TRANSACTION_CONSIDERED_DEBOUNCE_MS,
} from './perps-order-entry-page';

// Long enough for a pending considered event to fire: a check that sees none
// after this wait proves the page held it back, not that the debounce was slow.
const PAST_CONSIDERED_DEBOUNCE_MS = TRANSACTION_CONSIDERED_DEBOUNCE_MS + 500;

/** The account `test/data/mock-state.json` has selected. */
const MOCK_SELECTED_ADDRESS = '0x0dcd5d886577d5081b0c52e242ef29e70be3e7bc';

const mockAnalyticsTrackEvent = jest.fn();

jest.mock('../../hooks/useAnalytics', () => {
  const { createEventBuilder } = jest.requireActual(
    '../../../shared/lib/analytics/create-event-builder',
  );

  return {
    useAnalytics: () => ({
      trackEvent: mockAnalyticsTrackEvent,
      createEventBuilder,
    }),
  };
});

// Mobile test convention: mock the Compliance barrel so the gate hook never runs
// (and never reaches the now-strict AccessRestrictedProvider context throw). The
// default gate is a passthrough; the blocked case is simulated per-test below.
const mockComplianceGate = jest.fn(async (action: () => unknown) => action());
jest.mock('../../components/app/compliance', () => ({
  useComplianceGate: () => ({
    gate: mockComplianceGate,
    isComplianceEnabled: false,
    isBlocked: false,
    checkCompliance: jest.fn(),
  }),
  useSelectedAccountComplianceGate: () => ({
    gate: mockComplianceGate,
    isComplianceEnabled: false,
    isBlocked: false,
    checkCompliance: jest.fn(),
  }),
}));

const mockMarketInfo: MarketInfo = {
  name: 'ETH',
  szDecimals: 4,
  maxLeverage: 50,
  marginTableId: 0,
};

const mockRetryMarketInfo = jest.fn();
const mockUsePerpsMarketInfo = jest.fn(
  (): {
    market: MarketInfo | undefined;
    isLoading: boolean;
    retry: () => void;
  } => ({
    market: mockMarketInfo,
    isLoading: false,
    retry: mockRetryMarketInfo,
  }),
);

jest.mock('../../hooks/perps/usePerpsAttribution', () => ({
  usePerpsAttribution: () => ({
    buildTrackingData: (input: Record<string, unknown>) => input,
    buildTpslTrackingData: (input: Record<string, unknown>) => input,
    setFlowAttribution: jest.fn(),
  }),
}));

const enterAmount = (value: string) => {
  const amountContainer = screen.getByTestId('amount-input-field');
  const amountInput = amountContainer.querySelector(
    'input',
  ) as HTMLInputElement;
  fireEvent.change(amountInput, { target: { value } });
};

const enterLimitPrice = (value: string) => {
  const limitContainer = screen.getByTestId('limit-price-input');
  const limitInput = limitContainer.querySelector('input') as HTMLInputElement;
  fireEvent.change(limitInput, { target: { value } });
};

jest.mock('@metamask/perps-controller', () => ({
  ...jest.requireActual('@metamask/perps-controller'),
  PERPS_ERROR_CODES: {
    CLIENT_NOT_INITIALIZED: 'CLIENT_NOT_INITIALIZED',
    CLIENT_REINITIALIZING: 'CLIENT_REINITIALIZING',
    PROVIDER_NOT_AVAILABLE: 'PROVIDER_NOT_AVAILABLE',
    TOKEN_NOT_SUPPORTED: 'TOKEN_NOT_SUPPORTED',
    BRIDGE_CONTRACT_NOT_FOUND: 'BRIDGE_CONTRACT_NOT_FOUND',
    WITHDRAW_FAILED: 'WITHDRAW_FAILED',
    POSITIONS_FAILED: 'POSITIONS_FAILED',
    POSITION_NOT_FOUND: 'POSITION_NOT_FOUND',
    ACCOUNT_STATE_FAILED: 'ACCOUNT_STATE_FAILED',
    MARKETS_FAILED: 'MARKETS_FAILED',
    UNKNOWN_ERROR: 'UNKNOWN_ERROR',
    ORDER_LEVERAGE_REDUCTION_FAILED: 'ORDER_LEVERAGE_REDUCTION_FAILED',
    IOC_CANCEL: 'IOC_CANCEL',
    CONNECTION_TIMEOUT: 'CONNECTION_TIMEOUT',
    WITHDRAW_ASSET_ID_REQUIRED: 'WITHDRAW_ASSET_ID_REQUIRED',
    WITHDRAW_AMOUNT_REQUIRED: 'WITHDRAW_AMOUNT_REQUIRED',
    WITHDRAW_AMOUNT_POSITIVE: 'WITHDRAW_AMOUNT_POSITIVE',
    WITHDRAW_INVALID_DESTINATION: 'WITHDRAW_INVALID_DESTINATION',
    WITHDRAW_ASSET_NOT_SUPPORTED: 'WITHDRAW_ASSET_NOT_SUPPORTED',
    WITHDRAW_INSUFFICIENT_BALANCE: 'WITHDRAW_INSUFFICIENT_BALANCE',
    DEPOSIT_ASSET_ID_REQUIRED: 'DEPOSIT_ASSET_ID_REQUIRED',
    DEPOSIT_AMOUNT_REQUIRED: 'DEPOSIT_AMOUNT_REQUIRED',
    DEPOSIT_AMOUNT_POSITIVE: 'DEPOSIT_AMOUNT_POSITIVE',
    DEPOSIT_MINIMUM_AMOUNT: 'DEPOSIT_MINIMUM_AMOUNT',
    ORDER_COIN_REQUIRED: 'ORDER_COIN_REQUIRED',
    ORDER_LIMIT_PRICE_REQUIRED: 'ORDER_LIMIT_PRICE_REQUIRED',
    ORDER_PRICE_POSITIVE: 'ORDER_PRICE_POSITIVE',
    ORDER_UNKNOWN_COIN: 'ORDER_UNKNOWN_COIN',
    ORDER_SIZE_POSITIVE: 'ORDER_SIZE_POSITIVE',
    ORDER_PRICE_REQUIRED: 'ORDER_PRICE_REQUIRED',
    ORDER_SIZE_MIN: 'ORDER_SIZE_MIN',
    ORDER_LEVERAGE_INVALID: 'ORDER_LEVERAGE_INVALID',
    ORDER_LEVERAGE_BELOW_POSITION: 'ORDER_LEVERAGE_BELOW_POSITION',
    ORDER_MAX_VALUE_EXCEEDED: 'ORDER_MAX_VALUE_EXCEEDED',
    EXCHANGE_CLIENT_NOT_AVAILABLE: 'EXCHANGE_CLIENT_NOT_AVAILABLE',
    INFO_CLIENT_NOT_AVAILABLE: 'INFO_CLIENT_NOT_AVAILABLE',
    SUBSCRIPTION_CLIENT_NOT_AVAILABLE: 'SUBSCRIPTION_CLIENT_NOT_AVAILABLE',
    NO_ACCOUNT_SELECTED: 'NO_ACCOUNT_SELECTED',
    KEYRING_LOCKED: 'KEYRING_LOCKED',
    INVALID_ADDRESS_FORMAT: 'INVALID_ADDRESS_FORMAT',
    TRANSFER_FAILED: 'TRANSFER_FAILED',
    SWAP_FAILED: 'SWAP_FAILED',
    SPOT_PAIR_NOT_FOUND: 'SPOT_PAIR_NOT_FOUND',
    PRICE_UNAVAILABLE: 'PRICE_UNAVAILABLE',
    BATCH_CANCEL_FAILED: 'BATCH_CANCEL_FAILED',
    BATCH_CLOSE_FAILED: 'BATCH_CLOSE_FAILED',
    INSUFFICIENT_MARGIN: 'INSUFFICIENT_MARGIN',
    INSUFFICIENT_BALANCE: 'INSUFFICIENT_BALANCE',
    REDUCE_ONLY_VIOLATION: 'REDUCE_ONLY_VIOLATION',
    POSITION_WOULD_FLIP: 'POSITION_WOULD_FLIP',
    MARGIN_ADJUSTMENT_FAILED: 'MARGIN_ADJUSTMENT_FAILED',
    TPSL_UPDATE_FAILED: 'TPSL_UPDATE_FAILED',
    ORDER_REJECTED: 'ORDER_REJECTED',
    SLIPPAGE_EXCEEDED: 'SLIPPAGE_EXCEEDED',
    PRICE_MOVED: 'PRICE_MOVED',
    RATE_LIMIT_EXCEEDED: 'RATE_LIMIT_EXCEEDED',
    SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
    NETWORK_ERROR: 'NETWORK_ERROR',
  },
}));

const mockUsePerpsEligibility = jest.fn(() => ({ isEligible: true }));
jest.mock('../../hooks/perps/usePerpsEligibility', () => ({
  usePerpsEligibility: () => mockUsePerpsEligibility(),
}));

jest.mock('../../hooks/perps/usePerpsMarketInfo', () => ({
  usePerpsMarketInfo: () => mockUsePerpsMarketInfo(),
}));

const mockUsePerpsOrderFees = jest.fn();
jest.mock('../../hooks/perps/usePerpsOrderFees', () => ({
  ...jest.requireActual('../../hooks/perps/usePerpsOrderFees'),
  usePerpsOrderFees: (options: Record<string, unknown>) => {
    mockUsePerpsOrderFees(options);
    return {
      // combined = protocol + discounted builder; hl_fee_rate must report only
      // the protocol part.
      feeRate: 0.00145,
      protocolFeeRate: 0.00045,
      isLoading: false,
    };
  },
}));

const mockUsePerpsEstimatedSlippage = jest.fn(() => ({
  estimatedSlippageBps: 50 as number | null,
  isReady: true,
}));
const mockUsePerpsMaxSlippage = jest.fn(
  (): UsePerpsMaxSlippageReturn => ({
    maxSlippageBps: 300,
    maxSlippageSource: 'default',
    setMaxSlippage: jest.fn(),
    isLoading: false,
  }),
);

jest.mock('../../hooks/perps/usePerpsEstimatedSlippage', () => ({
  usePerpsEstimatedSlippage: () => mockUsePerpsEstimatedSlippage(),
}));

jest.mock('../../hooks/perps/usePerpsMaxSlippage', () => ({
  usePerpsMaxSlippage: () => mockUsePerpsMaxSlippage(),
}));

const mockSubscribeToPrices = jest.fn(
  (_callback: (updates: PriceUpdate[]) => void) => jest.fn(),
);
const mockStreamManagerBase = {
  positions: {
    getCachedData: () => [],
    pushData: jest.fn(),
    subscribe: jest.fn(() => jest.fn()),
  },
  orders: { getCachedData: () => [], pushData: jest.fn() },
  account: { getCachedData: () => null, pushData: jest.fn() },
  markets: { getCachedData: () => [], pushData: jest.fn() },
  prices: { subscribe: mockSubscribeToPrices, getCachedData: () => [] },
  orderBook: {
    subscribe: jest.fn(() => jest.fn()),
    getCachedData: () => null,
    clearCache: jest.fn(),
  },
  orderBookAggregated: {
    subscribe: jest.fn(() => jest.fn()),
    getCachedData: () => null,
    clearCache: jest.fn(),
  },
  orderBookAggregatedStatus: {
    subscribe: jest.fn(() => jest.fn()),
    getCachedData: () => 'connecting',
    clearCache: jest.fn(),
  },
  setOptimisticTPSL: jest.fn(),
  clearOptimisticTPSL: jest.fn(),
  pushPositionsWithOverrides: jest.fn(),
  refreshPositions: jest.fn().mockResolvedValue(undefined),
  prewarm: jest.fn(),
  cleanupPrewarm: jest.fn(),
  isInitialized: () => true,
  init: jest.fn(),
};
const mockGetPerpsStreamManager = jest.fn(() => mockStreamManagerBase);

const mockSubmitRequestToBackground = jest.fn().mockResolvedValue(undefined);
jest.mock('../../store/background-connection', () => ({
  submitRequestToBackground: (...args: unknown[]) =>
    mockSubmitRequestToBackground(...args),
}));

const mockCaptureException = jest.fn();
jest.mock('../../../shared/lib/sentry', () => ({
  ...jest.requireActual('../../../shared/lib/sentry'),
  captureException: (...args: unknown[]) => mockCaptureException(...args),
}));

const mockReplacePerpsToastByKey = jest.fn();
const mockHidePerpsToast = jest.fn();
const mockSetPendingOrder = jest.fn();
const mockTriggerDeposit = jest.fn().mockResolvedValue({
  transactionId: 'perps-deposit-tx',
});
jest.mock('../../components/app/perps/perps-toast', () => {
  const { PERPS_TOAST_KEYS } = jest.requireActual(
    '../../components/app/perps/perps-toast/perps-toast-provider',
  );

  return {
    PERPS_TOAST_KEYS,
    usePerpsToast: () => ({
      replacePerpsToastByKey: mockReplacePerpsToastByKey,
      hidePerpsToast: mockHidePerpsToast,
      setPendingOrder: mockSetPendingOrder,
      pendingOrder: null,
    }),
  };
});
jest.mock('../../providers/perps', () => {
  return {
    getPerpsStreamManager: () => mockGetPerpsStreamManager(),
  };
});
jest.mock(
  '../../components/app/perps/hooks/usePerpsDepositConfirmation',
  () => ({
    usePerpsDepositConfirmation: () => ({
      trigger: mockTriggerDeposit,
      isLoading: false,
    }),
  }),
);

const mockLivePositions = jest.fn<
  { positions: Position[]; isInitialLoading: boolean; isSeeded?: boolean },
  []
>(() => ({
  positions: [],
  isInitialLoading: false,
}));
const mockLiveAccount = jest.fn<
  { account: AccountState | null; isInitialLoading: boolean },
  []
>(() => ({
  account: mockAccountState,
  isInitialLoading: false,
}));
const mockLiveMarketData = jest.fn<
  { markets: PerpsMarketData[]; isInitialLoading: boolean },
  []
>(() => ({
  markets: [...mockCryptoMarkets, ...mockHip3Markets],
  isInitialLoading: false,
}));

const mockUsePerpsLiveOrderBook = jest.fn(() => ({
  orderBook: null as OrderBookData | null,
  isInitialLoading: false,
  connectionStatus: 'connected' as const,
  reconnect: jest.fn(),
}));

const mockLiveCandles = jest.fn(() => ({
  candleData: {
    symbol: 'ETH',
    interval: '5m',
    candles: [],
  } as CandleData | null,
  isInitialLoading: false,
  isLoadingMore: false,
  hasHistoricalData: false,
  error: null as Error | null,
  fetchMoreHistory: jest.fn(),
}));
const mockLiveOrders = jest.fn(() => ({
  orders: [] as Order[],
  isInitialLoading: false,
}));

jest.mock('../../hooks/perps/stream', () => ({
  usePerpsLivePositions: () => mockLivePositions(),
  usePerpsLiveOrders: () => mockLiveOrders(),
  usePerpsLiveAccount: () => mockLiveAccount(),
  usePerpsLiveMarketData: () => mockLiveMarketData(),
  usePerpsLiveCandles: () => mockLiveCandles(),
  usePerpsLiveOrderBook: () => mockUsePerpsLiveOrderBook(),
}));

jest.mock('../../components/app/perps/perps-candlestick-chart', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mockReact = require('react');
  return {
    PerpsCandlestickChart: mockReact.forwardRef(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (props: any, _ref: any) =>
        mockReact.createElement('div', {
          'data-testid': 'perps-candlestick-chart',
          'data-price-lines': JSON.stringify(props.priceLines ?? []),
          'data-visible-candle-count': props.initialVisibleCandleCount,
          onClick: () => props.onVisibleCandleCountChange?.(75),
        }),
    ),
  };
});

jest.mock('../../hooks/perps/useUserHistory', () => ({
  useUserHistory: () => ({
    userHistory: [],
    isLoading: false,
    error: null,
    refetch: jest.fn(),
  }),
}));

jest.mock('../../hooks/perps/usePerpsTransactionHistory', () => ({
  usePerpsTransactionHistory: () => ({
    transactions: [],
    isLoading: false,
    error: null,
    refetch: jest.fn(),
  }),
}));

const mockUseParams = jest.fn().mockReturnValue({ symbol: 'ETH' });
const mockUseNavigate = jest.fn();
const mockNavigateComponent = jest.fn();
const mockSearchParams = new URLSearchParams();
jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockUseNavigate,
  useParams: () => mockUseParams(),
  useSearchParams: () => [mockSearchParams],
  Navigate: (props: { to: string; replace?: boolean }) => {
    mockNavigateComponent(props);
    return null;
  },
}));

const mockIsNearLiquidationPrice = jest.fn();
jest.mock('../../components/app/perps/order-entry/limit-price-warnings', () => {
  const actual = jest.requireActual(
    '../../components/app/perps/order-entry/limit-price-warnings',
  );
  return {
    ...actual,
    isNearLiquidationPrice: (...args: unknown[]) =>
      mockIsNearLiquidationPrice(...args),
  };
});
describe('PerpsOrderEntryPage', () => {
  const middlewares = [thunk];
  const mockStore = configureMockStore(middlewares);

  const createMockState = (perpsEnabled = true) => ({
    ...mockState,
    metamask: {
      ...mockState.metamask,
      proLayoutPreferences: { chartExpanded: false },
      remoteFeatureFlags: {
        ...mockState.metamask.remoteFeatureFlags,
        perpsEnabledVersion: perpsEnabled
          ? { enabled: true, minimumVersion: '0.0.0' }
          : { enabled: false, minimumVersion: '99.99.99' },
        perpsSlippageConfig2: { enabled: true, minimumVersion: '0.0.0' },
        perpsOrderBookEnabled: { enabled: true, minimumVersion: '0.0.0' },
      },
    },
  });

  const createExpandedChartState = () => {
    const state = createMockState();
    return {
      ...state,
      metamask: {
        ...state.metamask,
        proLayoutPreferences: { chartExpanded: true },
      },
    };
  };

  const createMockStateWithOrderBookPosition = (
    orderBookPosition: 'left' | 'right',
  ) => {
    const state = createMockState();
    return {
      ...state,
      metamask: {
        ...state.metamask,
        proLayoutPreferences: { orderBookPosition },
      },
    };
  };

  const createMockStateWithLocale = (
    locale: string,
    perpsEnabled = true,
  ): ReturnType<typeof createMockState> => ({
    ...createMockState(perpsEnabled),
    localeMessages: {
      ...(createMockState(perpsEnabled).localeMessages ?? {}),
      currentLocale: locale,
    },
  });

  afterEach(async () => {
    // The abandon emit is deferred one macrotask (StrictMode probe guard). RTL
    // has already unmounted by now, so drain it here — otherwise it fires
    // inside the NEXT test, after its beforeEach cleared the mocks.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  });

  beforeEach(() => {
    jest.clearAllMocks();
    sessionStorage.clear();
    mockUsePerpsEligibility.mockReturnValue({ isEligible: true });
    const { isNearLiquidationPrice: realIsNearLiquidation } =
      jest.requireActual(
        '../../components/app/perps/order-entry/limit-price-warnings',
      );
    mockIsNearLiquidationPrice.mockImplementation(realIsNearLiquidation);
    mockReplacePerpsToastByKey.mockReset();
    mockHidePerpsToast.mockReset();
    mockTriggerDeposit.mockClear();
    mockSubmitRequestToBackground.mockResolvedValue(undefined);
    mockUseParams.mockReturnValue({ symbol: 'ETH' });
    mockSearchParams.delete('direction');
    mockSearchParams.delete('mode');
    mockSearchParams.delete('orderType');
    mockLivePositions.mockReturnValue({
      positions: [],
      isInitialLoading: false,
    });
    mockLiveOrders.mockReturnValue({
      orders: [],
      isInitialLoading: false,
    });
    mockUsePerpsMarketInfo.mockReturnValue({
      market: mockMarketInfo,
      isLoading: false,
      retry: mockRetryMarketInfo,
    });
    mockLiveAccount.mockReturnValue({
      account: mockAccountState,
      isInitialLoading: false,
    });
    mockLiveMarketData.mockReturnValue({
      markets: [...mockCryptoMarkets, ...mockHip3Markets],
      isInitialLoading: false,
    });
    mockUsePerpsLiveOrderBook.mockReturnValue({
      orderBook: null,
      isInitialLoading: false,
      connectionStatus: 'connected',
      reconnect: jest.fn(),
    });
    mockLiveCandles.mockReturnValue({
      candleData: {
        symbol: 'ETH',
        interval: '5m' as CandlePeriod,
        candles: [],
      },
      isInitialLoading: false,
      isLoadingMore: false,
      hasHistoricalData: false,
      error: null,
      fetchMoreHistory: jest.fn(),
    });
    mockUsePerpsEstimatedSlippage.mockReturnValue({
      estimatedSlippageBps: 50,
      isReady: true,
    });
    mockUsePerpsMaxSlippage.mockReturnValue({
      maxSlippageBps: 300,
      maxSlippageSource: 'default',
      setMaxSlippage: jest.fn(),
      isLoading: false,
    });
  });

  it('passes the edited USD notional to the page fee quote', () => {
    renderWithProvider(<PerpsOrderEntryPage />, mockStore(createMockState()));
    const input = screen
      .getByTestId('amount-input-field')
      .querySelector('input') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '100' } });
    expect(mockUsePerpsOrderFees).toHaveBeenCalledWith({
      symbol: 'ETH',
      orderType: 'market',
      amount: '100',
    });
    mockUsePerpsOrderFees.mockClear();
    fireEvent.change(input, { target: { value: '1000' } });
    expect(mockUsePerpsOrderFees).toHaveBeenCalledWith({
      symbol: 'ETH',
      orderType: 'market',
      amount: '1000',
    });
  });

  describe('shouldShowPerpsOrderSubmissionToasts', () => {
    it('returns true when there is no active pending perps deposit', () => {
      expect(shouldShowPerpsOrderSubmissionToasts(false)).toBe(true);
    });

    it('returns false when a pending perps deposit already owns the flow', () => {
      expect(shouldShowPerpsOrderSubmissionToasts(true)).toBe(false);
    });
  });

  describe('order book layout position', () => {
    // The panes are reordered in the DOM, so document order is also the
    // keyboard and screen-reader order. Asserting index within the body keeps
    // these tests on the accessible outcome rather than on a CSS property.
    const readPaneOrder = () => {
      const body = screen.getByTestId('perps-order-body');
      const children = Array.from(body.children);
      const indexOf = (el: Element | null) =>
        children.findIndex((child) => child === el || child.contains(el));

      return {
        form: indexOf(screen.getByTestId('submit-order-button')),
        divider: indexOf(screen.getByTestId('perps-order-book-resize-handle')),
        orderBook: indexOf(screen.getByTestId('perps-order-book')),
      };
    };

    it('places the order book before the divider and form in the DOM when orderBookPosition is left', () => {
      const store = mockStore(createMockStateWithOrderBookPosition('left'));
      renderWithProvider(<PerpsOrderEntryPage />, store);
      fireEvent.click(screen.getByTestId('perps-order-book-toggle'));

      const { form, divider, orderBook } = readPaneOrder();
      expect(orderBook).toBeLessThan(divider);
      expect(divider).toBeLessThan(form);
    });

    it('places the form before the divider and order book in the DOM when orderBookPosition is right', () => {
      const store = mockStore(createMockStateWithOrderBookPosition('right'));
      renderWithProvider(<PerpsOrderEntryPage />, store);
      fireEvent.click(screen.getByTestId('perps-order-book-toggle'));

      const { form, divider, orderBook } = readPaneOrder();
      expect(form).toBeLessThan(divider);
      expect(divider).toBeLessThan(orderBook);
    });

    it('defaults to the left position when no preference is persisted', () => {
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);
      fireEvent.click(screen.getByTestId('perps-order-book-toggle'));

      const { form, orderBook } = readPaneOrder();
      expect(orderBook).toBeLessThan(form);
    });

    it('moves the panes without remounting them when the preference changes', () => {
      let orderBookPosition: 'left' | 'right' = 'right';
      const base = createMockState();
      const store = mockStore(() => ({
        ...base,
        metamask: {
          ...base.metamask,
          proLayoutPreferences: { orderBookPosition },
        },
      }));

      renderWithProvider(<PerpsOrderEntryPage />, store);
      fireEvent.click(screen.getByTestId('perps-order-book-toggle'));

      const before = readPaneOrder();
      expect(before.form).toBeLessThan(before.orderBook);
      const orderBookNode = screen.getByTestId('perps-order-book');

      orderBookPosition = 'left';
      act(() => {
        store.dispatch({ type: 'test/layout-preference-changed' });
      });

      // The panes swapped...
      const after = readPaneOrder();
      expect(after.orderBook).toBeLessThan(after.form);
      // ...but it is the same DOM node, so React moved it rather than
      // unmounting it. A remount here would discard a part-filled order form.
      expect(screen.getByTestId('perps-order-book')).toBe(orderBookNode);
    });

    it('does not reorder with CSS, so overflow stays on the scrollable side', () => {
      const store = mockStore(createMockStateWithOrderBookPosition('left'));
      renderWithProvider(<PerpsOrderEntryPage />, store);
      fireEvent.click(screen.getByTestId('perps-order-book-toggle'));

      const body = screen.getByTestId('perps-order-body');
      expect(body.className).not.toContain('flex-row-reverse');
      Array.from(body.children).forEach((child) =>
        expect((child as HTMLElement).style.order).toBe(''),
      );
    });
  });

  describe('persisted order state', () => {
    it('restores a compatible unexpired draft for the same market', () => {
      const state = createMockState();
      (state.metamask as Record<string, unknown>).selectedOrderType = 'market';
      (state.metamask as Record<string, unknown>).tradeConfigurations = {
        mainnet: {
          hyperliquid: {
            ETH: {
              leverage: 3,
              pendingConfig: {
                amount: '25',
                leverage: 5,
                orderType: 'limit',
                limitPrice: '3000',
                takeProfitPrice: '3500',
                stopLossPrice: '2500',
                direction: 'long',
                timestamp: Date.now(),
              },
            },
          },
        },
        testnet: {},
      };

      renderWithProvider(<PerpsOrderEntryPage />, mockStore(state));

      expect(
        screen.getByTestId('amount-input-field').querySelector('input'),
      ).toHaveValue('25');
      expect(screen.getByTestId('order-type-limit')).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(
        screen.getByTestId('limit-price-input').querySelector('input'),
      ).toHaveValue('3000');
      expect(
        screen.getByTestId('tp-price-input').querySelector('input'),
      ).toHaveValue('3500');
      expect(
        screen.getByTestId('sl-price-input').querySelector('input'),
      ).toHaveValue('2500');
    });

    it('does not restore an expired same-market draft', () => {
      const state = createMockState();
      (state.metamask as Record<string, unknown>).tradeConfigurations = {
        mainnet: {
          hyperliquid: {
            ETH: {
              leverage: 3,
              pendingConfig: {
                amount: '25',
                leverage: 5,
                orderType: 'limit',
                limitPrice: '3000',
                direction: 'long',
                timestamp: Date.now() - 30_001,
              },
            },
          },
        },
        testnet: {},
      };

      renderWithProvider(<PerpsOrderEntryPage />, mockStore(state));

      expect(screen.getByTestId('order-type-market')).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(screen.queryByTestId('limit-price-input')).not.toBeInTheDocument();
      expect(
        screen.getByTestId('amount-input-field').querySelector('input'),
      ).not.toHaveValue('25');
    });

    it('does not reset the live form when the restored draft expires', () => {
      const initialTime = 1_000_000;
      const dateNowSpy = jest.spyOn(Date, 'now').mockReturnValue(initialTime);
      const state = createMockState();
      (state.metamask as Record<string, unknown>).tradeConfigurations = {
        mainnet: {
          hyperliquid: {
            ETH: {
              pendingConfig: {
                amount: '25',
                leverage: 5,
                orderType: 'limit',
                limitPrice: '3000',
                direction: 'long',
                timestamp: initialTime,
              },
            },
          },
        },
        testnet: {},
      };
      const store = mockStore(state);

      try {
        renderWithProvider(<PerpsOrderEntryPage />, store);
        enterAmount('30');

        dateNowSpy.mockReturnValue(initialTime + 30_001);
        act(() => {
          store.dispatch({ type: 'test/draft-expired' });
        });

        expect(
          screen.getByTestId('amount-input-field').querySelector('input'),
        ).toHaveValue('30');
        expect(
          screen.getByTestId('limit-price-input').querySelector('input'),
        ).toHaveValue('3000');
      } finally {
        dateNowSpy.mockRestore();
      }
    });

    // Controller state reaches the UI after the first render, so the order type
    // toggle has to pick up a draft that arrives late.
    const createLateHydratingStore = () => {
      const base = createMockState();
      // Built once per mutation, not per getState, so selectors reading the
      // slice by reference stay stable between dispatches.
      const buildState = (pendingConfig?: Record<string, unknown>) => ({
        ...base,
        metamask: {
          ...base.metamask,
          selectedOrderType: 'market',
          tradeConfigurations: {
            mainnet: {
              hyperliquid: { ETH: pendingConfig ? { pendingConfig } : {} },
            },
            testnet: {},
          },
        },
      });
      let state = buildState();
      const store = mockStore(() => state);
      const hydrate = (orderType: 'market' | 'limit') => {
        state = buildState({
          amount: '25',
          leverage: 5,
          orderType,
          limitPrice: '3000',
          direction: 'long',
          timestamp: Date.now(),
        });
        act(() => {
          store.dispatch({ type: 'test/perps-state-hydrated' });
        });
      };
      return { store, hydrate };
    };

    it('adopts a limit draft that hydrates after the first render', () => {
      const { store, hydrate } = createLateHydratingStore();
      renderWithProvider(<PerpsOrderEntryPage />, store);

      expect(screen.getByTestId('order-type-market')).toHaveAttribute(
        'aria-pressed',
        'true',
      );

      hydrate('limit');

      expect(screen.getByTestId('order-type-limit')).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(
        screen.getByTestId('limit-price-input').querySelector('input'),
      ).toHaveValue('3000');
    });

    it('keeps the order type the trader picked when a draft hydrates later', () => {
      const { store, hydrate } = createLateHydratingStore();
      renderWithProvider(<PerpsOrderEntryPage />, store);

      fireEvent.click(screen.getByTestId('order-type-limit'));
      hydrate('market');

      expect(screen.getByTestId('order-type-limit')).toHaveAttribute(
        'aria-pressed',
        'true',
      );
    });

    it('prefers an explicit route order type over the restored draft', () => {
      mockSearchParams.set('orderType', 'market');
      const state = createMockState();
      (state.metamask as Record<string, unknown>).tradeConfigurations = {
        mainnet: {
          hyperliquid: {
            ETH: {
              pendingConfig: {
                amount: '25',
                leverage: 5,
                orderType: 'limit',
                limitPrice: '3000',
                direction: 'long',
                timestamp: Date.now(),
              },
            },
          },
        },
        testnet: {},
      };

      renderWithProvider(<PerpsOrderEntryPage />, mockStore(state));

      expect(screen.getByTestId('order-type-market')).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(screen.queryByTestId('limit-price-input')).not.toBeInTheDocument();
    });

    it('saves the latest draft only when leaving the route', () => {
      const { unmount } = renderWithProvider(
        <PerpsOrderEntryPage />,
        mockStore(createMockState()),
      );
      enterAmount('25');

      expect(mockSubmitRequestToBackground).not.toHaveBeenCalledWith(
        'PerpsController:savePendingTradeConfiguration',
        expect.anything(),
      );

      unmount();

      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'PerpsController:savePendingTradeConfiguration',
        [
          'ETH',
          expect.objectContaining({
            amount: '25',
            direction: 'long',
            orderType: 'market',
          }),
        ],
      );
    });

    it('omits disabled Auto-close prices from the saved draft', () => {
      const { unmount } = renderWithProvider(
        <PerpsOrderEntryPage />,
        mockStore(createMockState()),
      );

      fireEvent.click(screen.getByTestId('auto-close-toggle'));
      fireEvent.change(
        screen
          .getByTestId('tp-price-input')
          .querySelector('input') as HTMLInputElement,
        { target: { value: '3500' } },
      );
      fireEvent.change(
        screen
          .getByTestId('sl-price-input')
          .querySelector('input') as HTMLInputElement,
        { target: { value: '2500' } },
      );
      fireEvent.click(screen.getByTestId('auto-close-toggle'));
      expect(screen.queryByTestId('tp-price-input')).not.toBeInTheDocument();

      unmount();

      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'PerpsController:savePendingTradeConfiguration',
        [
          'ETH',
          expect.objectContaining({
            takeProfitPrice: undefined,
            stopLossPrice: undefined,
          }),
        ],
      );
    });

    it('does not re-enable Auto-close from a draft without exit prices', () => {
      const state = createMockState();
      (state.metamask as Record<string, unknown>).tradeConfigurations = {
        mainnet: {
          hyperliquid: {
            ETH: {
              pendingConfig: {
                amount: '25',
                leverage: 5,
                orderType: 'market',
                takeProfitPrice: undefined,
                stopLossPrice: undefined,
                direction: 'long',
                timestamp: Date.now(),
              },
            },
          },
        },
        testnet: {},
      };

      renderWithProvider(<PerpsOrderEntryPage />, mockStore(state));

      expect(screen.queryByTestId('tp-price-input')).not.toBeInTheDocument();
      expect(screen.queryByTestId('sl-price-input')).not.toBeInTheDocument();
    });

    it('clears the draft on direction change and persists durable choices', () => {
      renderWithProvider(<PerpsOrderEntryPage />, mockStore(createMockState()));

      fireEvent.click(screen.getByTestId('order-type-limit'));
      const leverageInput = screen
        .getByTestId('leverage-input')
        .querySelector('input') as HTMLInputElement;
      fireEvent.change(leverageInput, { target: { value: '5' } });
      fireEvent.blur(leverageInput);
      fireEvent.click(screen.getByTestId('direction-tab-short'));

      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'PerpsController:setSelectedOrderType',
        ['limit'],
      );
      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'PerpsController:saveTradeConfiguration',
        ['ETH', 5],
      );
      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'PerpsController:clearPendingTradeConfiguration',
        ['ETH'],
      );
    });

    it('clears the draft and suppresses unmount re-save after execution', async () => {
      mockSubmitRequestToBackground.mockImplementation((method: string) =>
        Promise.resolve(
          method === 'perpsPlaceOrder' ? { success: true } : undefined,
        ),
      );
      const { unmount } = renderWithProvider(
        <PerpsOrderEntryPage />,
        mockStore(createMockState()),
      );
      enterAmount('100');

      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-order-button'));
      });

      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'PerpsController:clearPendingTradeConfiguration',
        ['ETH'],
      );
      mockSubmitRequestToBackground.mockClear();
      unmount();
      expect(mockSubmitRequestToBackground).not.toHaveBeenCalledWith(
        'PerpsController:savePendingTradeConfiguration',
        expect.anything(),
      );
    });

    it('restores and updates the visible candle count', () => {
      const state = createExpandedChartState();
      (state.metamask as Record<string, unknown>).visibleCandleCount = 60;
      renderWithProvider(<PerpsOrderEntryPage />, mockStore(state));

      const chart = screen.getByTestId('perps-candlestick-chart');
      expect(chart).toHaveAttribute('data-visible-candle-count', '60');
      fireEvent.click(chart);

      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'PerpsController:setVisibleCandleCount',
        [75],
      );
    });
  });

  describe('rendering', () => {
    it('renders the page with order entry form', () => {
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      expect(
        screen.getByTestId('parent-selector-perps-order-entry'),
      ).toHaveClass('overflow-hidden');
      expect(screen.getByTestId('perps-order-body')).toHaveClass(
        'flex-1',
        'min-h-0',
      );
      expect(screen.getByTestId('perps-order-form-content')).toHaveClass(
        'overflow-y-auto',
      );
      expect(screen.getByTestId('order-entry')).toBeInTheDocument();
    });

    it('renders the back button', () => {
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      expect(
        screen.getByTestId('perps-order-entry-back-button'),
      ).toBeInTheDocument();
    });

    it('renders the submit button with Open Long text by default', () => {
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);
      enterAmount('100');

      expect(screen.getByTestId('submit-order-button')).toHaveTextContent(
        'Open long ETH',
      );
    });

    it('renders the direction tabs', () => {
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      expect(screen.getByText(messages.perpsLong.message)).toBeInTheDocument();
      expect(screen.getByText(messages.perpsShort.message)).toBeInTheDocument();
    });

    it('does not render direction tabs in modify mode', () => {
      mockSearchParams.set('mode', 'modify');
      mockLivePositions.mockReturnValue({
        positions: mockPositions,
        isInitialLoading: false,
      });
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      expect(screen.queryByTestId('direction-tabs')).not.toBeInTheDocument();
    });

    it('does not render direction tabs in close mode', () => {
      mockSearchParams.set('mode', 'close');
      mockLivePositions.mockReturnValue({
        positions: mockPositions,
        isInitialLoading: false,
      });
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      expect(screen.queryByTestId('direction-tabs')).not.toBeInTheDocument();
    });

    it('hides the auto-close section in modify mode', () => {
      mockSearchParams.set('mode', 'modify');
      mockLivePositions.mockReturnValue({
        positions: mockPositions,
        isInitialLoading: false,
      });
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      expect(screen.queryByTestId('auto-close-toggle')).not.toBeInTheDocument();
    });

    it('renders the order-size input with the default 0.00 placeholder (no "min $10")', () => {
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      const amountContainer = screen.getByTestId('amount-input-field');
      const amountInput = amountContainer.querySelector('input');
      expect(amountInput?.placeholder).toBe('0.00');
      expect(amountInput?.placeholder).not.toMatch(/min\s*\$/iu);
    });

    it('prefills the default testnet market order amount on new market orders', () => {
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      const submitButton = screen.getByTestId('submit-order-button');
      const amountContainer = screen.getByTestId('amount-input-field');
      const amountInput = amountContainer.querySelector('input');

      expect(amountInput?.value).toBe('10');
      expect(submitButton).not.toBeDisabled();
    });

    describe('when market info has no size precision', () => {
      const withoutMarketInfo = (isLoading: boolean) =>
        mockUsePerpsMarketInfo.mockReturnValue({
          market: undefined,
          isLoading,
          retry: mockRetryMarketInfo,
        });

      it('disables order placement while market info is loading', () => {
        withoutMarketInfo(true);
        renderWithProvider(
          <PerpsOrderEntryPage />,
          mockStore(createMockState()),
        );

        enterAmount('100');

        expect(screen.getByTestId('submit-order-button')).toBeDisabled();
      });

      it('offers a retry instead of placing once the lookup settles without the market', async () => {
        const user = userEvent.setup();
        withoutMarketInfo(false);
        mockSubmitRequestToBackground.mockResolvedValue({ success: true });
        renderWithProvider(
          <PerpsOrderEntryPage />,
          mockStore(createMockState()),
        );

        enterAmount('100');
        const submitButton = screen.getByTestId('submit-order-button');
        expect(submitButton).toHaveTextContent(messages.tryAgain.message);

        await act(async () => {
          await user.click(submitButton);
        });

        expect(mockRetryMarketInfo).toHaveBeenCalledTimes(1);
        expect(mockSubmitRequestToBackground).not.toHaveBeenCalledWith(
          'perpsPlaceOrder',
          expect.anything(),
        );
      });

      it('keeps Add Funds available', () => {
        withoutMarketInfo(true);
        mockLiveAccount.mockReturnValue({
          account: {
            ...mockAccountState,
            spendableBalance: '0',
            withdrawableBalance: '0',
            totalBalance: '0',
          },
          isInitialLoading: false,
        });
        renderWithProvider(
          <PerpsOrderEntryPage />,
          mockStore(createMockState()),
        );

        const submitButton = screen.getByTestId('submit-order-button');
        expect(submitButton).not.toBeDisabled();
        expect(submitButton).toHaveTextContent(
          messages.perpsAddFundsToTrade.message,
        );
      });

      it('keeps a TP/SL-only modify available', () => {
        withoutMarketInfo(true);
        mockSearchParams.set('mode', 'modify');
        mockSearchParams.set('orderType', 'limit');
        mockLivePositions.mockReturnValue({
          positions: mockPositions,
          isInitialLoading: false,
        });
        renderWithProvider(
          <PerpsOrderEntryPage />,
          mockStore(createMockState()),
        );

        enterLimitPrice('1000');
        enterAmount('');

        const submitButton = screen.getByTestId('submit-order-button');
        expect(submitButton).not.toBeDisabled();
        expect(submitButton).toHaveTextContent(
          messages.perpsModifyPosition.message,
        );
      });
    });

    it('disables submit when the user enters an amount below the $10 minimum', () => {
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      enterAmount('5');

      const submitButton = screen.getByTestId('submit-order-button');
      expect(submitButton).toBeDisabled();
      expect(submitButton).toHaveTextContent(
        tEn('perpsMinOrderSize', [`$${PERPS_MIN_MARKET_ORDER_USD}`]),
      );
    });

    it('disables submit when a limit order amount is below the $10 minimum', () => {
      mockSearchParams.set('orderType', 'limit');
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      enterLimitPrice('1000');
      enterAmount('5');

      const submitButton = screen.getByTestId('submit-order-button');
      expect(submitButton).toBeDisabled();
      expect(submitButton).toHaveTextContent(
        tEn('perpsMinOrderSize', [`$${PERPS_MIN_MARKET_ORDER_USD}`]),
      );
    });

    it('disables submit when a limit order has no amount', () => {
      mockSearchParams.set('orderType', 'limit');
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      enterLimitPrice('1000');
      enterAmount('');

      const submitButton = screen.getByTestId('submit-order-button');
      expect(submitButton).toBeDisabled();
      expect(submitButton).toHaveTextContent(
        tEn('perpsMinOrderSize', [`$${PERPS_MIN_MARKET_ORDER_USD}`]),
      );
    });

    it('enables submit when a limit order amount meets the $10 minimum', () => {
      mockSearchParams.set('orderType', 'limit');
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      enterLimitPrice('1000');
      enterAmount(`${PERPS_MIN_MARKET_ORDER_USD}`);

      const submitButton = screen.getByTestId('submit-order-button');
      expect(submitButton).not.toBeDisabled();
      expect(submitButton).toHaveTextContent(tEn('perpsOpenLong', ['ETH']));
    });

    it('disables submit when a modify limit order amount is below the $10 minimum', () => {
      mockSearchParams.set('mode', 'modify');
      mockSearchParams.set('orderType', 'limit');
      mockLivePositions.mockReturnValue({
        positions: mockPositions,
        isInitialLoading: false,
      });
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      enterLimitPrice('1000');
      enterAmount('5');

      const submitButton = screen.getByTestId('submit-order-button');
      expect(submitButton).toBeDisabled();
      expect(submitButton).toHaveTextContent(
        tEn('perpsMinOrderSize', [`$${PERPS_MIN_MARKET_ORDER_USD}`]),
      );
    });

    it('keeps submit enabled for a modify limit order with no amount (TP/SL-only update)', () => {
      mockSearchParams.set('mode', 'modify');
      mockSearchParams.set('orderType', 'limit');
      mockLivePositions.mockReturnValue({
        positions: mockPositions,
        isInitialLoading: false,
      });
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      enterLimitPrice('1000');
      enterAmount('');

      const submitButton = screen.getByTestId('submit-order-button');
      expect(submitButton).not.toBeDisabled();
      expect(submitButton).toHaveTextContent(
        messages.perpsModifyPosition.message,
      );
    });
  });

  describe('order book toggle', () => {
    it('does not render the order book toggle when the feature flag is off', () => {
      const state = createMockState();
      state.metamask.remoteFeatureFlags.perpsOrderBookEnabled = {
        enabled: false,
        minimumVersion: '99.99.99',
      };
      const store = mockStore(state);
      renderWithProvider(<PerpsOrderEntryPage />, store);

      expect(
        screen.queryByTestId('perps-order-book-toggle'),
      ).not.toBeInTheDocument();
    });

    it('mounts the order book and resize divider only after the toggle is pressed', () => {
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      const toggle = screen.getByTestId('perps-order-book-toggle');
      expect(toggle).toHaveAttribute('aria-pressed', 'false');
      expect(screen.queryByTestId('perps-order-book')).not.toBeInTheDocument();
      expect(
        screen.queryByTestId('perps-order-book-resize-handle'),
      ).not.toBeInTheDocument();

      fireEvent.click(toggle);

      expect(toggle).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByTestId('perps-order-book')).toBeInTheDocument();

      const divider = screen.getByTestId('perps-order-book-resize-handle');
      expect(divider).toHaveAttribute('role', 'separator');
      expect(divider).toHaveAttribute('aria-valuemin', '22');
      expect(divider).toHaveAttribute('aria-valuemax', '60');
      expect(divider).toHaveAttribute('aria-valuenow', '33');
    });

    it('mounts the order book already open when the persisted preference is expanded', () => {
      const state = createMockState();
      const store = mockStore({
        ...state,
        metamask: {
          ...state.metamask,
          proLayoutPreferences: { orderBookExpanded: true },
        },
      });
      renderWithProvider(<PerpsOrderEntryPage />, store);

      expect(screen.getByTestId('perps-order-book-toggle')).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(screen.getByTestId('perps-order-book')).toBeInTheDocument();
    });

    it('persists the open state when the order book is toggled', () => {
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      const toggle = screen.getByTestId('perps-order-book-toggle');

      fireEvent.click(toggle);
      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'PerpsController:setProLayoutPreferences',
        [{ orderBookExpanded: true }],
      );

      fireEvent.click(toggle);
      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'PerpsController:setProLayoutPreferences',
        [{ orderBookExpanded: false }],
      );
    });

    it('resizes the split within bounds using the keyboard', () => {
      const store = mockStore(createMockStateWithOrderBookPosition('right'));
      renderWithProvider(<PerpsOrderEntryPage />, store);

      fireEvent.click(screen.getByTestId('perps-order-book-toggle'));
      const divider = screen.getByTestId('perps-order-book-resize-handle');

      // Order book on the right: it grows leftward, so ArrowLeft widens it.
      fireEvent.keyDown(divider, { key: 'ArrowLeft' });
      expect(divider).toHaveAttribute('aria-valuenow', '35');

      fireEvent.keyDown(divider, { key: 'Home' });
      expect(divider).toHaveAttribute('aria-valuenow', '60');

      fireEvent.keyDown(divider, { key: 'End' });
      expect(divider).toHaveAttribute('aria-valuenow', '22');
    });

    it('flips the arrow keys when the order book is on the left', () => {
      const store = mockStore(createMockStateWithOrderBookPosition('left'));
      renderWithProvider(<PerpsOrderEntryPage />, store);

      fireEvent.click(screen.getByTestId('perps-order-book-toggle'));
      const divider = screen.getByTestId('perps-order-book-resize-handle');

      // The pane grows rightward now, so the arrows swap roles.
      fireEvent.keyDown(divider, { key: 'ArrowRight' });
      expect(divider).toHaveAttribute('aria-valuenow', '35');

      fireEvent.keyDown(divider, { key: 'ArrowLeft' });
      expect(divider).toHaveAttribute('aria-valuenow', '33');

      // Home/End remain position-independent (widest / narrowest).
      fireEvent.keyDown(divider, { key: 'Home' });
      expect(divider).toHaveAttribute('aria-valuenow', '60');

      fireEvent.keyDown(divider, { key: 'End' });
      expect(divider).toHaveAttribute('aria-valuenow', '22');
    });

    it('focuses the divider on mousedown so arrow keys can fine-tune the drag', () => {
      // Regression (a11y): preventDefault on mousedown also suppresses the
      // browser's default focus, leaving keyboard nudges unreachable after a drag.
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      fireEvent.click(screen.getByTestId('perps-order-book-toggle'));
      const divider = screen.getByTestId('perps-order-book-resize-handle');
      expect(divider).not.toHaveFocus();

      fireEvent.mouseDown(divider);

      expect(divider).toHaveFocus();
    });

    it('resizes the split within bounds by dragging the divider with the mouse', () => {
      // JSDOM reports a zero-sized rect by default; stub a real body geometry so
      // the pointer math produces a meaningful width percentage.
      const rectSpy = jest
        .spyOn(Element.prototype, 'getBoundingClientRect')
        .mockReturnValue({
          right: 1000,
          width: 1000,
          left: 0,
          top: 0,
          bottom: 0,
          height: 0,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        } as DOMRect);

      try {
        const store = mockStore(createMockStateWithOrderBookPosition('right'));
        renderWithProvider(<PerpsOrderEntryPage />, store);

        fireEvent.click(screen.getByTestId('perps-order-book-toggle'));
        const divider = screen.getByTestId('perps-order-book-resize-handle');
        expect(divider).toHaveAttribute('aria-valuenow', '33');

        fireEvent.mouseDown(divider);
        // Pointer at body midpoint: (1000 - 500) / 1000 = 50%.
        fireEvent.mouseMove(window, { clientX: 500 });
        expect(divider).toHaveAttribute('aria-valuenow', '50');

        // Dragging past the max clamps to the upper bound.
        fireEvent.mouseMove(window, { clientX: 100 });
        expect(divider).toHaveAttribute('aria-valuenow', '60');

        // After releasing, further movement no longer resizes the split.
        fireEvent.mouseUp(window);
        fireEvent.mouseMove(window, { clientX: 900 });
        expect(divider).toHaveAttribute('aria-valuenow', '60');
      } finally {
        rectSpy.mockRestore();
      }
    });

    it('measures the drag from the left edge when the order book is on the left', () => {
      const rectSpy = jest
        .spyOn(Element.prototype, 'getBoundingClientRect')
        .mockReturnValue({
          right: 1000,
          width: 1000,
          left: 0,
          top: 0,
          bottom: 0,
          height: 0,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        } as DOMRect);

      try {
        const store = mockStore(createMockStateWithOrderBookPosition('left'));
        renderWithProvider(<PerpsOrderEntryPage />, store);

        fireEvent.click(screen.getByTestId('perps-order-book-toggle'));
        const divider = screen.getByTestId('perps-order-book-resize-handle');

        fireEvent.mouseDown(divider);
        // Mirrored math: (500 - 0) / 1000 = 50%.
        fireEvent.mouseMove(window, { clientX: 500 });
        expect(divider).toHaveAttribute('aria-valuenow', '50');

        // Dragging toward the right edge (not the left) is what clamps now.
        fireEvent.mouseMove(window, { clientX: 900 });
        expect(divider).toHaveAttribute('aria-valuenow', '60');

        fireEvent.mouseMove(window, { clientX: 100 });
        expect(divider).toHaveAttribute('aria-valuenow', '22');
      } finally {
        rectSpy.mockRestore();
      }
    });

    it('caps the order book width on a narrow body so it cannot overflow off-screen', () => {
      // Regression: dragging the divider far left on a narrow popup previously
      // let the order book reach 60%, which (with the form's 224px pixel floor)
      // pushed the panel past the viewport. The width is now capped so the form
      // keeps its floor: (400 - 224 form - 2 divider) / 400 = 43.5% (rounds to
      // 44 for the aria value).
      const rectSpy = jest
        .spyOn(Element.prototype, 'getBoundingClientRect')
        .mockReturnValue({
          right: 400,
          width: 400,
          left: 0,
          top: 0,
          bottom: 0,
          height: 0,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        } as DOMRect);

      try {
        const store = mockStore(createMockStateWithOrderBookPosition('right'));
        renderWithProvider(<PerpsOrderEntryPage />, store);

        fireEvent.click(screen.getByTestId('perps-order-book-toggle'));
        const divider = screen.getByTestId('perps-order-book-resize-handle');

        fireEvent.mouseDown(divider);
        // Drag all the way to the left edge (would be 100% without the cap).
        fireEvent.mouseMove(window, { clientX: 0 });
        expect(divider).toHaveAttribute('aria-valuenow', '44');
        // Assistive tech must announce the same pixel-aware ceiling used by the
        // clamp (~43.5%), not the constant 60% percentage max.
        expect(divider).toHaveAttribute('aria-valuemax', '44');
      } finally {
        rectSpy.mockRestore();
      }
    });

    it('exposes the pixel-aware width ceiling on aria-valuemax for a 360px popup', () => {
      // Regression (a11y): at 360px the reachable max is ~(360-224-2)/360 ≈ 37%,
      // but aria-valuemax previously always announced the constant 60%.
      const rectSpy = jest
        .spyOn(Element.prototype, 'getBoundingClientRect')
        .mockReturnValue({
          right: 360,
          width: 360,
          left: 0,
          top: 0,
          bottom: 0,
          height: 0,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        } as DOMRect);

      const OriginalResizeObserver = window.ResizeObserver;
      window.ResizeObserver = class {
        #callback: ResizeObserverCallback;

        constructor(callback: ResizeObserverCallback) {
          this.#callback = callback;
        }

        observe(target: Element) {
          this.#callback(
            [
              {
                target,
                contentRect: target.getBoundingClientRect(),
                borderBoxSize: [],
                contentBoxSize: [],
                devicePixelContentBoxSize: [],
              },
            ],
            this,
          );
        }

        unobserve() {
          // no-op
        }

        disconnect() {
          // no-op
        }
      } as typeof ResizeObserver;

      try {
        const store = mockStore(createMockState());
        renderWithProvider(<PerpsOrderEntryPage />, store);

        fireEvent.click(screen.getByTestId('perps-order-book-toggle'));
        const divider = screen.getByTestId('perps-order-book-resize-handle');

        expect(divider).toHaveAttribute('aria-valuemax', '37');
        fireEvent.keyDown(divider, { key: 'Home' });
        expect(divider).toHaveAttribute('aria-valuenow', '37');
      } finally {
        window.ResizeObserver = OriginalResizeObserver;
        rectSpy.mockRestore();
      }
    });

    it('attaches the body ResizeObserver after markets finish loading (cold-load path)', () => {
      // Regression: useEffect([], []) ran while marketsLoading showed the
      // skeleton (bodyRef null) and never retried once the real body mounted.
      // Callback-ref setup must observe after loading completes.
      const rectSpy = jest
        .spyOn(Element.prototype, 'getBoundingClientRect')
        .mockReturnValue({
          right: 360,
          width: 360,
          left: 0,
          top: 0,
          bottom: 0,
          height: 0,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        } as DOMRect);

      const OriginalResizeObserver = window.ResizeObserver;
      window.ResizeObserver = class {
        #callback: ResizeObserverCallback;

        constructor(callback: ResizeObserverCallback) {
          this.#callback = callback;
        }

        observe(target: Element) {
          this.#callback(
            [
              {
                target,
                contentRect: target.getBoundingClientRect(),
                borderBoxSize: [],
                contentBoxSize: [],
                devicePixelContentBoxSize: [],
              },
            ],
            this,
          );
        }

        unobserve() {
          // no-op
        }

        disconnect() {
          // no-op
        }
      } as typeof ResizeObserver;

      try {
        mockLiveMarketData.mockReturnValue({
          markets: [],
          isInitialLoading: true,
        });
        const store = mockStore(createMockState());
        const { rerender } = renderWithProvider(<PerpsOrderEntryPage />, store);

        expect(
          screen.queryByTestId('perps-order-book-toggle'),
        ).not.toBeInTheDocument();

        mockLiveMarketData.mockReturnValue({
          markets: [...mockCryptoMarkets, ...mockHip3Markets],
          isInitialLoading: false,
        });
        rerender(<PerpsOrderEntryPage />);

        fireEvent.click(screen.getByTestId('perps-order-book-toggle'));
        expect(
          screen.getByTestId('perps-order-book-resize-handle'),
        ).toHaveAttribute('aria-valuemax', '37');
      } finally {
        window.ResizeObserver = OriginalResizeObserver;
        rectSpy.mockRestore();
      }
    });

    it('clears the shared order book cache when the market symbol changes', () => {
      mockStreamManagerBase.orderBook.clearCache.mockClear();

      mockUseParams.mockReturnValue({ symbol: 'BTC' });
      const store = mockStore(createMockState());
      const { rerender } = renderWithProvider(<PerpsOrderEntryPage />, store);

      expect(mockStreamManagerBase.orderBook.clearCache).toHaveBeenCalledTimes(
        1,
      );

      mockUseParams.mockReturnValue({ symbol: 'ETH' });
      rerender(<PerpsOrderEntryPage />);

      // Switching markets must drop the previous symbol's cached book so the
      // panel and top-of-book never replay a stale ladder before ETH streams in.
      expect(mockStreamManagerBase.orderBook.clearCache).toHaveBeenCalledTimes(
        2,
      );
    });

    it('tracks order_book_opened and order_book_closed interactions', () => {
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);
      mockAnalyticsTrackEvent.mockClear();

      fireEvent.click(screen.getByTestId('perps-order-book-toggle'));

      expect(mockAnalyticsTrackEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          name: MetaMetricsEventName.PerpsUiInteraction,
          properties: expect.objectContaining({
            category: MetaMetricsEventCategory.Perps,
            [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
              PERPS_EVENT_VALUE.INTERACTION_TYPE.ORDER_BOOK_OPENED,
            [PERPS_EVENT_PROPERTY.ASSET]: 'ETH',
          }),
        }),
      );

      mockAnalyticsTrackEvent.mockClear();
      fireEvent.click(screen.getByTestId('perps-order-book-toggle'));

      expect(mockAnalyticsTrackEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          name: MetaMetricsEventName.PerpsUiInteraction,
          properties: expect.objectContaining({
            category: MetaMetricsEventCategory.Perps,
            [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
              PERPS_EVENT_VALUE.INTERACTION_TYPE.ORDER_BOOK_CLOSED,
            [PERPS_EVENT_PROPERTY.ASSET]: 'ETH',
          }),
        }),
      );
    });

    it('switches to a limit order prefilled with the tapped ask price', () => {
      // Coverage for the market→limit type switch landing in the same commit as
      // the limit-price prefill (most existing form tests mount already on limit).
      const orderBook = {
        bids: [
          {
            price: '3499',
            size: '1',
            total: '1',
            notional: '3499',
            totalNotional: '3499',
          },
        ],
        asks: [
          {
            price: '3501',
            size: '1',
            total: '1',
            notional: '3501',
            totalNotional: '3501',
          },
        ],
        spread: '2',
        spreadPercentage: '0.057',
        midPrice: '3500',
        lastUpdated: 1,
        maxTotal: '1',
      };
      mockUsePerpsLiveOrderBook.mockReturnValue({
        orderBook,
        isInitialLoading: false,
        connectionStatus: 'connected',
        reconnect: jest.fn(),
      });

      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      expect(screen.getByTestId('order-type-market')).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(screen.queryByTestId('limit-price-input')).not.toBeInTheDocument();

      fireEvent.click(screen.getByTestId('perps-order-book-toggle'));
      fireEvent.click(screen.getByTestId('perps-order-book-ask-row-0'));

      expect(screen.getByTestId('order-type-limit')).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      const limitInput = screen
        .getByTestId('limit-price-input')
        .querySelector('input');
      expect(limitInput).toHaveValue('3501');
    });
  });

  describe('chart toggle', () => {
    it('mounts the chart already open when the persisted preference is expanded', () => {
      const store = mockStore(createExpandedChartState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      expect(
        screen.getByTestId('perps-order-entry-chart-toggle'),
      ).toHaveAttribute('aria-expanded', 'true');
      expect(
        screen.getByTestId('parent-selector-perps-order-entry'),
      ).toHaveClass('overflow-y-auto');
      expect(screen.getByTestId('perps-order-body')).toHaveClass('min-h-full');
    });

    for (const [isInitialLoading, error, testId] of [
      [true, null, 'perps-order-entry-chart-loading'],
      [
        false,
        new Error('Candle request failed'),
        'perps-order-entry-chart-error',
      ],
    ] as const) {
      it(`renders ${testId}`, () => {
        mockLiveCandles.mockReturnValue({
          ...mockLiveCandles(),
          candleData: null,
          isInitialLoading,
          error,
        });
        renderWithProvider(
          <PerpsOrderEntryPage />,
          mockStore(createExpandedChartState()),
        );
        expect(screen.getByTestId(testId)).toBeInTheDocument();
      });
    }

    it('persists the open state when the chart is toggled', () => {
      const OriginalResizeObserver = window.ResizeObserver;
      window.ResizeObserver = class {
        observe = jest.fn();

        unobserve = jest.fn();

        disconnect = jest.fn();
      } as unknown as typeof ResizeObserver;
      const rectSpy = jest
        .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
        .mockReturnValue({ left: 24, width: 320 } as DOMRect);
      try {
        const store = mockStore(createMockState());
        renderWithProvider(<PerpsOrderEntryPage />, store);
        const toggle = screen.getByTestId('perps-order-entry-chart-toggle');

        fireEvent.click(toggle);
        expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
          'PerpsController:setProLayoutPreferences',
          [{ chartExpanded: true }],
        );
        const cta = screen.getByTestId('submit-order-button').parentElement;
        expect(cta?.style.left).toBe('24px');
        expect(cta?.style.width).toBe('320px');

        fireEvent.click(toggle);
        expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
          'PerpsController:setProLayoutPreferences',
          [{ chartExpanded: false }],
        );
        expect(cta?.style.left).toBe('');
        expect(cta?.style.width).toBe('');
      } finally {
        window.ResizeObserver = OriginalResizeObserver;
        rectSpy.mockRestore();
      }
    });

    it('persists a shared candle period from the selector', async () => {
      const store = mockStore(createExpandedChartState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      enterAmount('1000');

      await act(async () => {
        fireEvent.click(screen.getByTestId('perps-candle-period-15m'));
      });

      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'PreferencesController:setPreference',
        ['perpsSelectedCandlePeriod', '15m'],
      );
      expect(mockSubmitRequestToBackground).not.toHaveBeenCalledWith(
        'perpsPlaceOrder',
        expect.anything(),
      );
    });

    it('falls back to market data before candle or stream prices arrive', () => {
      renderWithProvider(
        <PerpsOrderEntryPage />,
        mockStore(createExpandedChartState()),
      );
      expect(screen.getByTestId('perps-order-entry-price')).toHaveTextContent(
        '3,025.5',
      );
    });

    it('uses price precedence for display, submission, and TP/SL overlays', async () => {
      mockLivePositions.mockReturnValue({
        positions: [
          {
            ...mockPositions[0],
            takeProfitPrice: undefined,
            stopLossPrice: undefined,
          },
        ],
        isInitialLoading: false,
      });
      mockLiveOrders.mockReturnValue({
        orders: [
          {
            symbol: 'ETH',
            side: 'sell',
            size: '2.5',
            originalSize: '2.5',
            reduceOnly: true,
            isTrigger: true,
            triggerPrice: '3300',
            detailedOrderType: 'Take Profit Market',
          },
          {
            symbol: 'ETH',
            side: 'sell',
            size: '2.5',
            originalSize: '2.5',
            reduceOnly: true,
            isTrigger: true,
            triggerPrice: '2500',
            detailedOrderType: 'Stop Market',
          },
        ] as Order[],
        isInitialLoading: false,
      });
      mockLiveCandles.mockReturnValue({
        candleData: {
          symbol: 'ETH',
          interval: '5m' as CandlePeriod,
          candles: [
            {
              time: 1768188300000,
              open: '2880',
              high: '2920',
              low: '2870',
              close: '2900',
              volume: '100',
            },
          ],
        },
        isInitialLoading: false,
        isLoadingMore: false,
        hasHistoricalData: true,
        error: null,
        fetchMoreHistory: jest.fn(),
      });
      const store = mockStore(createExpandedChartState());
      renderWithProvider(<PerpsOrderEntryPage />, store);
      expect(screen.getByTestId('perps-order-entry-price')).toHaveTextContent(
        '2,900',
      );

      act(() => {
        mockSubscribeToPrices.mock.calls[0][0]([
          {
            symbol: 'ETH',
            price: '3100',
            timestamp: Date.now(),
            isTradable: true,
          },
        ]);
      });

      expect(screen.getByTestId('perps-order-entry-price')).toHaveTextContent(
        '3,100',
      );
      const priceLines = JSON.parse(
        screen
          .getByTestId('perps-candlestick-chart')
          .getAttribute('data-price-lines') ?? '[]',
      ) as { label: string; price: number }[];
      expect(priceLines).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ label: '', price: 3100 }),
          expect.objectContaining({ label: 'TP', price: 3300 }),
          expect.objectContaining({ label: 'SL', price: 2500 }),
        ]),
      );
      enterAmount('1000');
      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-order-button'));
      });
      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'perpsPlaceOrder',
        [
          expect.objectContaining({
            priceAtCalculation: 3100,
            // $1,000 / $3,100, rounded to ETH's 4 size decimals.
            size: '0.3226',
          }),
        ],
      );
    });
  });

  describe('redirects', () => {
    it('redirects to home when perps is disabled', () => {
      const store = mockStore(createMockState(false));
      renderWithProvider(<PerpsOrderEntryPage />, store);

      expect(mockNavigateComponent).toHaveBeenCalledWith(
        expect.objectContaining({ to: '/', replace: true }),
      );
    });

    it('redirects to home when symbol is undefined', () => {
      mockUseParams.mockReturnValue({ symbol: undefined });
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      expect(mockNavigateComponent).toHaveBeenCalledWith(
        expect.objectContaining({ to: '/', replace: true }),
      );
    });

    it('shows skeleton when markets are loading', () => {
      mockLiveMarketData.mockReturnValue({
        markets: [],
        isInitialLoading: true,
      });
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      expect(
        screen.queryByTestId('parent-selector-perps-order-entry'),
      ).not.toBeInTheDocument();
    });

    it('keeps showing the skeleton when loading finishes with an empty catalog', () => {
      mockLiveMarketData.mockReturnValue({
        markets: [],
        isInitialLoading: false,
      });
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      expect(
        screen.queryByText(messages.perpsMarketNotFound.message),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByTestId('parent-selector-perps-order-entry'),
      ).not.toBeInTheDocument();
    });

    it('replaces a mis-cased symbol with the market symbol so submits use it', () => {
      mockUseParams.mockReturnValue({ symbol: 'eth' });
      mockSearchParams.set('mode', 'close');
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      expect(mockNavigateComponent).toHaveBeenCalledWith(
        expect.objectContaining({
          to: { pathname: '/perps/trade/ETH', search: 'mode=close' },
          replace: true,
        }),
      );
      expect(
        screen.queryByTestId('submit-order-button'),
      ).not.toBeInTheDocument();
    });

    it('replaces a mis-cased HIP-3 symbol with the encoded market symbol', () => {
      mockUseParams.mockReturnValue({ symbol: 'XYZ%3Atsla' });
      mockSearchParams.set('mode', 'modify');
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      expect(mockNavigateComponent).toHaveBeenCalledWith(
        expect.objectContaining({
          to: { pathname: '/perps/trade/xyz%3ATSLA', search: 'mode=modify' },
          replace: true,
        }),
      );
    });

    it('does not redirect when the symbol already matches the market', () => {
      mockSearchParams.set('mode', 'close');
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      expect(mockNavigateComponent).not.toHaveBeenCalled();
      expect(screen.getByTestId('submit-order-button')).toBeInTheDocument();
    });

    it('shows market not found when symbol does not match any market', () => {
      mockUseParams.mockReturnValue({ symbol: 'NONEXISTENT' });
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      expect(
        screen.getByText(messages.perpsMarketNotFound.message),
      ).toBeInTheDocument();
    });
  });

  describe('search params', () => {
    it('defaults to long direction', () => {
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);
      enterAmount('100');

      expect(screen.getByTestId('submit-order-button')).toHaveTextContent(
        'Open long',
      );
    });

    it('respects direction=short search param', () => {
      mockSearchParams.set('direction', 'short');
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);
      enterAmount('100');

      expect(screen.getByTestId('submit-order-button')).toHaveTextContent(
        'Open short',
      );
    });

    it('shows modify button text when mode=modify', () => {
      mockSearchParams.set('mode', 'modify');
      mockLivePositions.mockReturnValue({
        positions: mockPositions,
        isInitialLoading: false,
      });
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      expect(screen.getByTestId('submit-order-button')).toHaveTextContent(
        'Modify Position',
      );
    });

    it('shows close button text when mode=close', () => {
      mockSearchParams.set('mode', 'close');
      mockLivePositions.mockReturnValue({
        positions: mockPositions,
        isInitialLoading: false,
      });
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      expect(screen.getByTestId('submit-order-button')).toHaveTextContent(
        'Close position',
      );
    });

    it('shows limit price input when orderType=limit', () => {
      mockSearchParams.set('orderType', 'limit');
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      expect(screen.getByTestId('limit-price-input')).toBeInTheDocument();
    });
  });

  describe('navigation', () => {
    it('navigates back in history when back button is clicked', () => {
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      fireEvent.click(screen.getByTestId('perps-order-entry-back-button'));
      expect(mockUseNavigate).toHaveBeenCalledWith('/perps/market/ETH', {
        replace: true,
      });
    });

    it('navigates back in history for encoded symbol markets', () => {
      mockUseParams.mockReturnValue({ symbol: 'xyz%3ATSLA' });
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      fireEvent.click(screen.getByTestId('perps-order-entry-back-button'));
      expect(mockUseNavigate).toHaveBeenCalledWith('/perps/market/xyz%3ATSLA', {
        replace: true,
      });
    });
  });

  describe('submit button disabled states', () => {
    it('disables submit when limit order has no price', () => {
      mockSearchParams.set('orderType', 'limit');
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      expect(screen.getByTestId('submit-order-button')).toBeDisabled();
    });

    it('enables submit button and shows add funds to trade when balance is zero', async () => {
      mockLiveAccount.mockReturnValue({
        account: {
          ...mockAccountState,
          spendableBalance: '0',
          withdrawableBalance: '0',
          totalBalance: '0',
        },
        isInitialLoading: false,
      });
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);
      mockAnalyticsTrackEvent.mockClear();

      const submitButton = screen.getByTestId('submit-order-button');

      expect(submitButton).not.toBeDisabled();
      expect(submitButton).toHaveTextContent(
        messages.perpsAddFundsToTrade.message,
      );
      expect(
        screen.getByTestId('perps-unfunded-add-funds-hint'),
      ).toHaveTextContent(
        tEn('perpsAddFundsHint', [`$${PERPS_MIN_MARKET_ORDER_USD}`]),
      );

      await act(async () => {
        fireEvent.click(submitButton);
      });

      expect(mockTriggerDeposit).toHaveBeenCalledTimes(1);
      expect(mockAnalyticsTrackEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          name: MetaMetricsEventName.PerpsUiInteraction,
          properties: expect.objectContaining({
            category: MetaMetricsEventCategory.Perps,
            [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
              PERPS_EVENT_VALUE.INTERACTION_TYPE.BUTTON_CLICKED,
            [PERPS_EVENT_PROPERTY.BUTTON_CLICKED]:
              PERPS_EVENT_VALUE.BUTTON_CLICKED.DEPOSIT,
            [PERPS_EVENT_PROPERTY.BUTTON_LOCATION]:
              PERPS_EVENT_VALUE.BUTTON_LOCATION.ORDER_FORM_FOOTER,
            [PERPS_EVENT_PROPERTY.HAS_PERP_BALANCE]: false,
            [PERPS_EVENT_PROPERTY.DEPOSIT_CLICK_OUTCOME]:
              PERPS_EVENT_VALUE.DEPOSIT_CLICK_OUTCOME.DEPOSIT,
          }),
        }),
      );
      const depositClick = mockAnalyticsTrackEvent.mock.calls.find(
        ([event]) => event.name === MetaMetricsEventName.PerpsUiInteraction,
      );
      expect(depositClick?.[0].properties).not.toHaveProperty('button_type');
    });

    it('enables add funds to trade when tradeable balance is dust below the unfunded threshold', async () => {
      expect(PERPS_UNFUNDED_BALANCE_THRESHOLD_USDC).toBeGreaterThan(0.009);
      mockLiveAccount.mockReturnValue({
        account: {
          ...mockAccountState,
          spendableBalance: '0.009',
          withdrawableBalance: '0.009',
          totalBalance: '0.009',
        },
        isInitialLoading: false,
      });
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      const submitButton = screen.getByTestId('submit-order-button');

      expect(submitButton).not.toBeDisabled();
      expect(submitButton).toHaveTextContent(
        messages.perpsAddFundsToTrade.message,
      );
      expect(
        screen.getByTestId('perps-unfunded-add-funds-hint'),
      ).toHaveTextContent(
        tEn('perpsAddFundsHint', [`$${PERPS_MIN_MARKET_ORDER_USD}`]),
      );

      await act(async () => {
        fireEvent.click(submitButton);
      });

      expect(mockTriggerDeposit).toHaveBeenCalledTimes(1);
    });

    it('opens geo-block modal when user is not eligible and balance is zero', async () => {
      mockUsePerpsEligibility.mockReturnValue({ isEligible: false });
      mockLiveAccount.mockReturnValue({
        account: {
          ...mockAccountState,
          spendableBalance: '0',
          withdrawableBalance: '0',
          totalBalance: '0',
        },
        isInitialLoading: false,
      });
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      const submitButton = screen.getByTestId('submit-order-button');
      expect(submitButton).not.toBeDisabled();

      await act(async () => {
        fireEvent.click(submitButton);
      });

      expect(mockTriggerDeposit).not.toHaveBeenCalled();
      expect(screen.getByTestId('perps-geo-block-modal')).toBeInTheDocument();
      // The geo-blocked click is itself a funnel drop-off, so it must be
      // tracked rather than returning before any event is emitted.
      expect(mockAnalyticsTrackEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          name: MetaMetricsEventName.PerpsUiInteraction,
          properties: expect.objectContaining({
            [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
              PERPS_EVENT_VALUE.INTERACTION_TYPE.BUTTON_CLICKED,
            [PERPS_EVENT_PROPERTY.BUTTON_LOCATION]:
              PERPS_EVENT_VALUE.BUTTON_LOCATION.ORDER_FORM_FOOTER,
            [PERPS_EVENT_PROPERTY.HAS_PERP_BALANCE]: false,
            [PERPS_EVENT_PROPERTY.DEPOSIT_CLICK_OUTCOME]:
              PERPS_EVENT_VALUE.DEPOSIT_CLICK_OUTCOME.GEO_BLOCK_MODAL,
          }),
        }),
      );
    });

    it('does not treat an unparseable balance as unfunded', async () => {
      // An unreadable balance is an unknown balance, not a zero one. Prompting
      // a funded trader to deposit collateral they already hold is worse than
      // falling through to normal trade validation.
      mockLiveAccount.mockReturnValue({
        account: {
          ...mockAccountState,
          spendableBalance: 'not-a-number',
          withdrawableBalance: 'not-a-number',
          totalBalance: '0',
        },
        isInitialLoading: false,
      });
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      expect(screen.getByTestId('submit-order-button')).not.toHaveTextContent(
        messages.perpsAddFundsToTrade.message,
      );
      expect(
        screen.queryByTestId('perps-unfunded-add-funds-hint'),
      ).not.toBeInTheDocument();
    });

    it('gates the amount input add funds action when compliance blocks the selected wallet', async () => {
      // Simulate a blocked wallet: the gate short-circuits and never runs the
      // wrapped add-funds action. Real compliance check + access-restricted modal
      // are covered in useComplianceGate.test.tsx and
      // access-restricted-context.test.tsx.
      mockComplianceGate.mockImplementationOnce(async () => undefined);
      const store = mockStore(createMockState());

      renderWithProvider(<PerpsOrderEntryPage />, store);

      await act(async () => {
        fireEvent.click(screen.getByTestId('amount-input-add-funds'));
      });

      await waitFor(() => expect(mockComplianceGate).toHaveBeenCalled());
      expect(mockTriggerDeposit).not.toHaveBeenCalled();
    });

    (
      [
        ['unfunded', '0', false],
        ['funded', mockAccountState.withdrawableBalance, true],
      ] as const
    ).forEach(([label, balance, hasPerpBalance]) => {
      it(`tracks the ${label} amount-input add funds click`, async () => {
        mockLiveAccount.mockReturnValue({
          account: {
            ...mockAccountState,
            spendableBalance: balance,
            withdrawableBalance: balance,
          },
          isInitialLoading: false,
        });
        const store = mockStore(createMockState());
        renderWithProvider(<PerpsOrderEntryPage />, store);
        mockAnalyticsTrackEvent.mockClear();

        await act(async () => {
          fireEvent.click(screen.getByTestId('amount-input-add-funds'));
        });

        expect(mockTriggerDeposit).toHaveBeenCalledTimes(1);
        expect(mockAnalyticsTrackEvent).toHaveBeenCalledWith(
          expect.objectContaining({
            name: MetaMetricsEventName.PerpsUiInteraction,
            properties: expect.objectContaining({
              [PERPS_EVENT_PROPERTY.BUTTON_LOCATION]:
                PERPS_EVENT_VALUE.BUTTON_LOCATION.AMOUNT_INPUT,
              [PERPS_EVENT_PROPERTY.HAS_PERP_BALANCE]: hasPerpBalance,
            }),
          }),
        );
      });
    });

    it('shows geo-block modal instead of placing order when user is not eligible and has balance', async () => {
      mockUsePerpsEligibility.mockReturnValue({ isEligible: false });
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      const amountContainer = screen.getByTestId('amount-input-field');
      const input = amountContainer.querySelector('input');
      fireEvent.change(input as HTMLInputElement, {
        target: { value: '100' },
      });

      const submitButton = screen.getByTestId('submit-order-button');
      expect(submitButton).not.toBeDisabled();

      await act(async () => {
        fireEvent.click(submitButton);
      });

      expect(mockSubmitRequestToBackground).not.toHaveBeenCalledWith(
        'perpsPlaceOrder',
        expect.anything(),
      );
      expect(screen.getByTestId('perps-geo-block-modal')).toBeInTheDocument();
    });

    it('does not show the labeled row Add funds control while account state is still loading at zero balance', async () => {
      mockLiveAccount.mockReturnValue({
        account: {
          ...mockAccountState,
          spendableBalance: '0',
          withdrawableBalance: '0',
          totalBalance: '0',
        },
        isInitialLoading: true,
      });
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      const addFunds = screen.getByTestId('amount-input-add-funds');
      expect(addFunds).toHaveAttribute('aria-label', messages.addFunds.message);
      expect(addFunds).not.toHaveTextContent(messages.addFunds.message);

      await act(async () => {
        fireEvent.click(addFunds);
      });

      expect(mockTriggerDeposit).not.toHaveBeenCalled();
    });

    it('does not show add funds to trade while account state is still loading at zero balance', () => {
      mockLiveAccount.mockReturnValue({
        account: {
          ...mockAccountState,
          spendableBalance: '0',
          withdrawableBalance: '0',
          totalBalance: '0',
        },
        isInitialLoading: true,
      });
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      const submitButton = screen.getByTestId('submit-order-button');
      expect(submitButton).toBeDisabled();
      expect(submitButton).not.toHaveTextContent(
        messages.perpsAddFundsToTrade.message,
      );
      expect(
        screen.queryByTestId('perps-unfunded-add-funds-hint'),
      ).not.toBeInTheDocument();
    });

    (
      [
        ['close', 'Close position'],
        ['modify', 'Modify Position'],
      ] as const
    ).forEach(([mode, label]) => {
      it(`keeps ${mode} submit enabled while the account stream is still loading`, () => {
        mockSearchParams.set('mode', mode);
        mockLivePositions.mockReturnValue({
          positions: mockPositions,
          isInitialLoading: false,
        });
        mockLiveAccount.mockReturnValue({
          account: null,
          isInitialLoading: true,
        });
        const store = mockStore(createMockState());
        renderWithProvider(<PerpsOrderEntryPage />, store);

        const submitButton = screen.getByTestId('submit-order-button');
        expect(submitButton).not.toBeDisabled();
        expect(submitButton).toHaveTextContent(label);
      });
    });

    it('disables submit when selected account address is missing', async () => {
      const state = createMockState();
      state.metamask.internalAccounts = {
        ...state.metamask.internalAccounts,
        selectedAccount: 'missing-account-id',
      };
      const store = mockStore(state);
      renderWithProvider(<PerpsOrderEntryPage />, store);

      const submitButton = screen.getByTestId('submit-order-button');
      expect(submitButton).toBeDisabled();

      await act(async () => {
        fireEvent.click(submitButton);
      });

      expect(mockSubmitRequestToBackground).not.toHaveBeenCalledWith(
        'perpsPlaceOrder',
        expect.anything(),
      );
      expect(mockSubmitRequestToBackground).not.toHaveBeenCalledWith(
        'perpsClosePosition',
        expect.anything(),
      );
    });

    it('warns but still allows submit when long limit price is above current price', () => {
      mockSearchParams.set('orderType', 'limit');
      mockSearchParams.set('direction', 'long');
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      // Near-liquidation stays blocking and an extreme limit price trips it, so
      // it is held off to isolate the unfavorable-price guard under test.
      mockIsNearLiquidationPrice.mockReturnValue(false);

      // An amount is required so the assertion isolates the unfavorable-price
      // guard rather than tripping the minimum-order-size one.
      const amountContainer = screen.getByTestId('amount-input-field');
      const amountInput = amountContainer.querySelector('input');
      fireEvent.change(amountInput as HTMLInputElement, {
        target: { value: '100' },
      });

      const limitContainer = screen.getByTestId('limit-price-input');
      const limitInput = limitContainer.querySelector('input');
      fireEvent.change(limitInput as HTMLInputElement, {
        target: { value: '99999' },
      });

      expect(screen.getByTestId('limit-price-warning')).toBeInTheDocument();
      expect(screen.getByTestId('submit-order-button')).not.toBeDisabled();
    });

    it('warns but still allows submit when short limit price is below current price', () => {
      mockSearchParams.set('orderType', 'limit');
      mockSearchParams.set('direction', 'short');
      mockIsNearLiquidationPrice.mockReturnValue(false);
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      const amountContainer = screen.getByTestId('amount-input-field');
      const amountInput = amountContainer.querySelector('input');
      fireEvent.change(amountInput as HTMLInputElement, {
        target: { value: '100' },
      });

      const limitContainer = screen.getByTestId('limit-price-input');
      const limitInput = limitContainer.querySelector('input');
      fireEvent.change(limitInput as HTMLInputElement, {
        target: { value: '1' },
      });

      expect(screen.getByTestId('limit-price-warning')).toBeInTheDocument();
      expect(screen.getByTestId('submit-order-button')).not.toBeDisabled();
    });

    it('does not disable submit for favorable long limit price', () => {
      mockSearchParams.set('orderType', 'limit');
      mockSearchParams.set('direction', 'long');
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      const amountContainer = screen.getByTestId('amount-input-field');
      const amountInput = amountContainer.querySelector('input');
      fireEvent.change(amountInput as HTMLInputElement, {
        target: { value: '100' },
      });

      const limitContainer = screen.getByTestId('limit-price-input');
      const limitInput = limitContainer.querySelector('input');
      fireEvent.change(limitInput as HTMLInputElement, {
        target: { value: '1000' },
      });

      expect(screen.getByTestId('submit-order-button')).not.toBeDisabled();
    });

    it('does not disable submit for favorable short limit price', () => {
      mockSearchParams.set('orderType', 'limit');
      mockSearchParams.set('direction', 'short');
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      const amountContainer = screen.getByTestId('amount-input-field');
      const amountInput = amountContainer.querySelector('input');
      fireEvent.change(amountInput as HTMLInputElement, {
        target: { value: '100' },
      });

      const limitContainer = screen.getByTestId('limit-price-input');
      const limitInput = limitContainer.querySelector('input');
      fireEvent.change(limitInput as HTMLInputElement, {
        target: { value: '99999' },
      });

      expect(screen.getByTestId('submit-order-button')).not.toBeDisabled();
    });

    it('disables submit when limit order would be near liquidation', async () => {
      mockIsNearLiquidationPrice.mockReturnValue(true);

      mockSearchParams.set('orderType', 'limit');
      mockSearchParams.set('direction', 'long');
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      const amountContainer = screen.getByTestId('amount-input-field');
      const amountInput = amountContainer.querySelector('input');
      fireEvent.change(amountInput as HTMLInputElement, {
        target: { value: '1000' },
      });

      // Favorable limit price (below currentPrice ~$3,025.50) so the
      // button is NOT disabled by the unfavorable-price guard.
      const limitContainer = screen.getByTestId('limit-price-input');
      const limitInput = limitContainer.querySelector('input');
      fireEvent.change(limitInput as HTMLInputElement, {
        target: { value: '3000' },
      });

      await waitFor(() => {
        expect(screen.getByTestId('submit-order-button')).toBeDisabled();
      });
      expect(
        screen.queryByTestId('limit-price-warning'),
      ).not.toBeInTheDocument();
      expect(
        screen.getByTestId('limit-price-liquidation-warning'),
      ).toBeInTheDocument();
    });

    it('disables submit and shows Insufficient funds when order exceeds available balance', () => {
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      const amountContainer = screen.getByTestId('amount-input-field');
      const amountInput = amountContainer.querySelector('input');
      // spendableBalance is 10125, default leverage is 3, so max amount = 30375
      // Enter 50000 which requires margin of 50000/3 ≈ 16666 > 10125
      fireEvent.change(amountInput as HTMLInputElement, {
        target: { value: '50000' },
      });

      expect(screen.getByTestId('submit-order-button')).toBeDisabled();
      expect(screen.getByTestId('submit-order-button')).toHaveTextContent(
        messages.insufficientFundsSend.message,
      );
    });

    it('does not disable submit when order is within available balance', () => {
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      const amountContainer = screen.getByTestId('amount-input-field');
      const amountInput = amountContainer.querySelector('input');
      // Enter 100 which requires margin of 100/3 ≈ 33 < 10125
      fireEvent.change(amountInput as HTMLInputElement, {
        target: { value: '100' },
      });

      expect(screen.getByTestId('submit-order-button')).not.toBeDisabled();
      expect(screen.getByTestId('submit-order-button')).not.toHaveTextContent(
        messages.insufficientFundsSend.message,
      );
    });

    it('disables submit while max slippage preference is loading', async () => {
      mockUsePerpsEstimatedSlippage.mockReturnValue({
        estimatedSlippageBps: 50,
        isReady: true,
      });
      mockUsePerpsMaxSlippage.mockReturnValue({
        maxSlippageBps: 300,
        maxSlippageSource: 'default',
        setMaxSlippage: jest.fn(),
        isLoading: true,
      });

      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      enterAmount('100');

      await waitFor(() => {
        expect(screen.getByTestId('submit-order-button')).toBeDisabled();
      });
      expect(
        screen.queryByTestId('perps-order-slippage-exceeds-indicator'),
      ).not.toBeInTheDocument();
    });

    it('does not open slippage config modal while max slippage preference is loading', async () => {
      const setMaxSlippage = jest.fn().mockResolvedValue(undefined);
      mockUsePerpsEstimatedSlippage.mockReturnValue({
        estimatedSlippageBps: 50,
        isReady: true,
      });
      mockUsePerpsMaxSlippage.mockReturnValue({
        maxSlippageBps: 300,
        maxSlippageSource: 'default',
        setMaxSlippage,
        isLoading: true,
      });

      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      enterAmount('100');

      await waitFor(() => {
        expect(
          screen.getByTestId('perps-order-summary-slippage-row'),
        ).toBeDisabled();
      });

      fireEvent.click(screen.getByTestId('perps-order-summary-slippage-row'));

      expect(
        screen.queryByTestId('perps-slippage-config-modal'),
      ).not.toBeInTheDocument();
      expect(setMaxSlippage).not.toHaveBeenCalled();
    });

    it('disables submit while slippage estimate is still loading', async () => {
      mockUsePerpsEstimatedSlippage.mockReturnValue({
        estimatedSlippageBps: null,
        isReady: false,
      });
      mockUsePerpsMaxSlippage.mockReturnValue({
        maxSlippageBps: 300,
        maxSlippageSource: 'default',
        setMaxSlippage: jest.fn(),
        isLoading: false,
      });

      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      enterAmount('100');

      await waitFor(() => {
        expect(screen.getByTestId('submit-order-button')).toBeDisabled();
      });
    });

    it('shows resolved max slippage while estimate is still loading', async () => {
      mockUsePerpsEstimatedSlippage.mockReturnValue({
        estimatedSlippageBps: null,
        isReady: false,
      });
      mockUsePerpsMaxSlippage.mockReturnValue({
        maxSlippageBps: 300,
        maxSlippageSource: 'default',
        setMaxSlippage: jest.fn(),
        isLoading: false,
      });

      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      enterAmount('100');

      await waitFor(() => {
        expect(
          screen.getByTestId('perps-order-summary-slippage-value'),
        ).toHaveTextContent(
          tEn('perpsSlippageRowFormatPending', [`${bpsToPercent(300)}`]),
        );
      });
    });

    it('blocks submit and shows slippage error when estimated slippage exceeds max', async () => {
      const estimatedSlippageBps = 50;
      const maxSlippageBps = 10;
      mockUsePerpsEstimatedSlippage.mockReturnValue({
        estimatedSlippageBps,
        isReady: true,
      });
      mockUsePerpsMaxSlippage.mockReturnValue({
        maxSlippageBps,
        maxSlippageSource: 'user_configured',
        setMaxSlippage: jest.fn(),
        isLoading: false,
      });

      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      enterAmount('100');

      await waitFor(() => {
        expect(
          screen.getByTestId('perps-order-slippage-exceeds-indicator'),
        ).toBeInTheDocument();
      });

      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-order-button'));
      });

      expect(mockSubmitRequestToBackground).not.toHaveBeenCalledWith(
        'perpsPlaceOrder',
        expect.anything(),
      );
      expect(screen.getByTestId('perps-order-submit-error')).toHaveTextContent(
        tEn('perpsSlippageExceedsMax', [
          bpsToPercent(estimatedSlippageBps).toFixed(2),
          bpsToPercent(maxSlippageBps).toFixed(2),
        ]),
      );
    });

    it('clears slippage submit error after max slippage is saved from config modal', async () => {
      const estimatedSlippageBps = 50;
      const maxSlippageBps = 10;
      const setMaxSlippage = jest.fn().mockResolvedValue(undefined);
      mockUsePerpsEstimatedSlippage.mockReturnValue({
        estimatedSlippageBps,
        isReady: true,
      });
      mockUsePerpsMaxSlippage.mockReturnValue({
        maxSlippageBps,
        maxSlippageSource: 'user_configured',
        setMaxSlippage,
        isLoading: false,
      });

      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      enterAmount('100');

      await waitFor(() => {
        expect(
          screen.getByTestId('perps-order-slippage-exceeds-indicator'),
        ).toBeInTheDocument();
      });

      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-order-button'));
      });

      expect(
        screen.getByTestId('perps-order-submit-error'),
      ).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('perps-order-summary-slippage-row'));

      await waitFor(() => {
        expect(
          screen.getByTestId('perps-slippage-config-set'),
        ).toBeInTheDocument();
      });

      fireEvent.click(screen.getByTestId('perps-slippage-config-preset-3'));
      await act(async () => {
        fireEvent.click(screen.getByTestId('perps-slippage-config-set'));
      });

      expect(setMaxSlippage).toHaveBeenCalledWith(300);
      expect(
        screen.queryByTestId('perps-order-submit-error'),
      ).not.toBeInTheDocument();
    });

    it('disables submit when auto-close take profit is invalid', async () => {
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      const amountContainer = screen.getByTestId('amount-input-field');
      const amountInput = amountContainer.querySelector('input');
      fireEvent.change(amountInput as HTMLInputElement, {
        target: { value: '100' },
      });

      fireEvent.click(screen.getByTestId('auto-close-toggle'));

      const tpContainer = screen.getByTestId('tp-price-input');
      const tpInput = tpContainer.querySelector('input');
      fireEvent.change(tpInput as HTMLInputElement, {
        target: { value: '1000' },
      });

      await waitFor(() => {
        expect(screen.getByTestId('submit-order-button')).toBeDisabled();
      });
    });

    it('disables submit when long auto-close stop loss is below liquidation price', async () => {
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      const amountContainer = screen.getByTestId('amount-input-field');
      const amountInput = amountContainer.querySelector('input');
      fireEvent.change(amountInput as HTMLInputElement, {
        target: { value: '100' },
      });

      fireEvent.click(screen.getByTestId('auto-close-toggle'));

      const slContainer = screen.getByTestId('sl-price-input');
      const slInput = slContainer.querySelector('input');
      fireEvent.change(slInput as HTMLInputElement, {
        target: { value: '1' },
      });

      await waitFor(() => {
        expect(screen.getByTestId('submit-order-button')).toBeDisabled();
      });
      expect(screen.getByTestId('sl-validation-error')).toHaveTextContent(
        /above.*liquidation/iu,
      );
    });

    it('disables submit when short auto-close stop loss is above liquidation price', async () => {
      mockSearchParams.set('direction', 'short');
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      const amountContainer = screen.getByTestId('amount-input-field');
      const amountInput = amountContainer.querySelector('input');
      fireEvent.change(amountInput as HTMLInputElement, {
        target: { value: '100' },
      });

      fireEvent.click(screen.getByTestId('auto-close-toggle'));

      const slContainer = screen.getByTestId('sl-price-input');
      const slInput = slContainer.querySelector('input');
      fireEvent.change(slInput as HTMLInputElement, {
        target: { value: '99999' },
      });

      await waitFor(() => {
        expect(screen.getByTestId('submit-order-button')).toBeDisabled();
      });
      expect(screen.getByTestId('sl-validation-error')).toHaveTextContent(
        /below.*liquidation/iu,
      );
    });
  });

  describe('analytics tracking', () => {
    const renderWithTracking = () => {
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      const screenViewedCalls = mockAnalyticsTrackEvent.mock.calls.filter(
        ([arg]) => arg?.name === MetaMetricsEventName.PerpsScreenViewed,
      );

      expect(screenViewedCalls).toHaveLength(1);
      expect(screenViewedCalls[0][0]).toEqual(
        expect.objectContaining({
          name: MetaMetricsEventName.PerpsScreenViewed,
          properties: expect.objectContaining({
            category: MetaMetricsEventCategory.Perps,
            [PERPS_EVENT_PROPERTY.SCREEN_TYPE]:
              PERPS_EVENT_VALUE.SCREEN_TYPE.TRADING,
            [PERPS_EVENT_PROPERTY.SOURCE]:
              PERPS_EVENT_VALUE.SOURCE.ASSET_DETAILS,
          }),
        }),
      );

      return screenViewedCalls[0][0].properties[
        PERPS_EVENT_PROPERTY.HAS_PERP_BALANCE
      ];
    };

    it('tracks the trading screen view once across a mis-cased symbol redirect', () => {
      mockUseParams.mockReturnValue({ symbol: 'eth' });
      const store = mockStore(createMockState());
      const { rerender } = renderWithProvider(<PerpsOrderEntryPage />, store);

      mockUseParams.mockReturnValue({ symbol: 'ETH' });
      rerender(<PerpsOrderEntryPage />);

      const tradingScreenViews = mockAnalyticsTrackEvent.mock.calls.filter(
        ([arg]) =>
          arg?.name === MetaMetricsEventName.PerpsScreenViewed &&
          arg?.properties?.[PERPS_EVENT_PROPERTY.SCREEN_TYPE] ===
            PERPS_EVENT_VALUE.SCREEN_TYPE.TRADING,
      );
      expect(tradingScreenViews).toHaveLength(1);
      expect(
        tradingScreenViews[0][0].properties[PERPS_EVENT_PROPERTY.ASSET],
      ).toBe('ETH');
    });

    it('includes saved-order defaults on the trading screen view', () => {
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      const screenViewedCall = mockAnalyticsTrackEvent.mock.calls.find(
        ([arg]) => arg?.name === MetaMetricsEventName.PerpsScreenViewed,
      );

      expect(screenViewedCall?.[0].properties).toEqual(
        expect.objectContaining({
          [PERPS_EVENT_PROPERTY.SAVED_ORDER]: false,
          [PERPS_EVENT_PROPERTY.DEFAULT_LEVERAGE]: expect.any(Number),
          [PERPS_EVENT_PROPERTY.DEFAULT_AUTO_CLOSE]: false,
        }),
      );
    });

    const consideredCalls = () =>
      mockAnalyticsTrackEvent.mock.calls.filter(
        ([arg]) =>
          arg?.name === MetaMetricsEventName.PerpsTransactionConsidered,
      );

    it('emits PERPS_TRANSACTION_CONSIDERED after a debounced user fill', async () => {
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      enterAmount('100');

      await waitFor(() => expect(consideredCalls()).toHaveLength(1), {
        timeout: 2000,
      });

      expect(consideredCalls()[0][0].properties).toEqual(
        expect.objectContaining({
          [PERPS_EVENT_PROPERTY.ORDER_CONTEXT]: 'trade',
          [PERPS_EVENT_PROPERTY.ACTION]:
            PERPS_EVENT_VALUE.ACTION.CREATE_POSITION,
          [PERPS_EVENT_PROPERTY.ORDER_SIZE]: 100,
          [PERPS_EVENT_PROPERTY.ORDER_TYPE]: 'market',
          [PERPS_EVENT_PROPERTY.INPUT_METHOD]: 'keypad',
          [PERPS_EVENT_PROPERTY.TRADE_WITH_TOKEN]: false,
          [PERPS_EVENT_PROPERTY.LEVERAGE]: expect.any(Number),
        }),
      );
    });

    it('does not emit CONSIDERED on the seeded/default fill', async () => {
      jest.useFakeTimers();
      try {
        await act(async () => {
          renderWithProvider(
            <PerpsOrderEntryPage />,
            mockStore(createMockState()),
          );
        });
        // No user interaction — only the default amount was populated.
        await act(async () => {
          jest.advanceTimersByTime(1500);
        });
        expect(consideredCalls()).toHaveLength(0);
      } finally {
        await act(async () => {
          jest.runOnlyPendingTimers();
        });
        jest.useRealTimers();
      }
    });

    it('resets the debounce when the fill changes before 1s', async () => {
      jest.useFakeTimers();
      try {
        await act(async () => {
          renderWithProvider(
            <PerpsOrderEntryPage />,
            mockStore(createMockState()),
          );
        });
        await act(async () => enterAmount('100'));
        await act(async () => {
          jest.advanceTimersByTime(500);
        });
        await act(async () => enterAmount('200'));
        await act(async () => {
          jest.advanceTimersByTime(500);
        });
        expect(consideredCalls()).toHaveLength(0);
        await act(async () => {
          jest.advanceTimersByTime(600);
        });
        expect(consideredCalls()).toHaveLength(1);
        expect(consideredCalls()[0][0].properties).toEqual(
          expect.objectContaining({ [PERPS_EVENT_PROPERTY.ORDER_SIZE]: 200 }),
        );
      } finally {
        await act(async () => {
          jest.runOnlyPendingTimers();
        });
        jest.useRealTimers();
      }
    });

    it('does not emit CONSIDERED in close mode', async () => {
      jest.useFakeTimers();
      mockSearchParams.set('mode', 'close');
      try {
        await act(async () => {
          renderWithProvider(
            <PerpsOrderEntryPage />,
            mockStore(createMockState()),
          );
        });
        await act(async () => {
          jest.advanceTimersByTime(1500);
        });
        expect(consideredCalls()).toHaveLength(0);
      } finally {
        await act(async () => {
          jest.runOnlyPendingTimers();
        });
        jest.useRealTimers();
      }
    });

    it('clamps default_leverage to the market max on the trading screen view', () => {
      const ethMarket = mockCryptoMarkets.find((m) => m.symbol === 'ETH');
      if (!ethMarket) {
        throw new Error('ETH market fixture missing');
      }
      mockLiveMarketData.mockReturnValue({
        markets: [{ ...ethMarket, maxLeverage: '25x' }],
        isInitialLoading: false,
      });
      const state = createMockState();
      // Saved leverage well above the market max — the UI seeds the clamped
      // value, so the analytics default must be clamped too.
      (state.metamask as Record<string, unknown>).tradeConfigurations = {
        mainnet: { hyperliquid: { ETH: { leverage: 999 } } },
        testnet: { hyperliquid: { ETH: { leverage: 999 } } },
      };
      renderWithProvider(<PerpsOrderEntryPage />, mockStore(state));

      const screenViewed = mockAnalyticsTrackEvent.mock.calls.find(
        ([arg]) => arg?.name === MetaMetricsEventName.PerpsScreenViewed,
      );
      expect(
        screenViewed?.[0].properties[PERPS_EVENT_PROPERTY.DEFAULT_LEVERAGE],
      ).toBe(25);
    });

    it('reschedules the considered debounce on a non-size change', async () => {
      jest.useFakeTimers();
      try {
        await act(async () => {
          renderWithProvider(
            <PerpsOrderEntryPage />,
            mockStore(createMockState()),
          );
        });
        await act(async () => enterAmount('100'));
        await act(async () => {
          jest.advanceTimersByTime(900);
        });
        // A non-size change (toggle auto-close) must reschedule the pending
        // event, not cancel it.
        await act(async () => {
          fireEvent.click(screen.getByTestId('auto-close-toggle'));
        });
        await act(async () => {
          jest.advanceTimersByTime(600);
        });
        expect(consideredCalls()).toHaveLength(0);
        await act(async () => {
          jest.advanceTimersByTime(500);
        });
        expect(consideredCalls()).toHaveLength(1);
      } finally {
        await act(async () => {
          jest.runOnlyPendingTimers();
        });
        jest.useRealTimers();
      }
    });

    it('resets considered gating on symbol change so the next market default does not fire', async () => {
      jest.useFakeTimers();
      try {
        let view!: ReturnType<typeof renderWithProvider>;
        await act(async () => {
          view = renderWithProvider(
            <PerpsOrderEntryPage />,
            mockStore(createMockState()),
          );
        });
        await act(async () => enterAmount('100'));
        await act(async () => {
          jest.advanceTimersByTime(1500);
        });
        expect(consideredCalls()).toHaveLength(1);

        // Navigate to a different market; the prior edit must not carry over.
        mockUseParams.mockReturnValue({ symbol: 'BTC' });
        await act(async () => {
          view.rerender(<PerpsOrderEntryPage />);
        });
        await act(async () => {
          jest.advanceTimersByTime(1500);
        });
        expect(consideredCalls()).toHaveLength(1);
      } finally {
        await act(async () => {
          jest.runOnlyPendingTimers();
        });
        jest.useRealTimers();
      }
    });

    it('resets considered gating on direction switch so the reseeded amount does not fire', async () => {
      jest.useFakeTimers();
      try {
        await act(async () => {
          renderWithProvider(
            <PerpsOrderEntryPage />,
            mockStore(createMockState()),
          );
        });

        // User edits the size, then switches Long/Short before the debounce
        // elapses. Switching reseeds usePerpsOrderForm to its default amount;
        // the seeded default must NOT emit CONSIDERED without a fresh edit.
        await act(async () => enterAmount('100'));
        await act(async () => {
          fireEvent.click(screen.getByTestId('direction-tab-short'));
        });
        await act(async () => {
          jest.advanceTimersByTime(1500);
        });
        expect(consideredCalls()).toHaveLength(0);

        // A new size interaction after the switch re-arms the event.
        await act(async () => enterAmount('250'));
        await act(async () => {
          jest.advanceTimersByTime(1500);
        });
        expect(consideredCalls()).toHaveLength(1);
        expect(consideredCalls()[0][0].properties).toEqual(
          expect.objectContaining({ [PERPS_EVENT_PROPERTY.ORDER_SIZE]: 250 }),
        );
      } finally {
        await act(async () => {
          jest.runOnlyPendingTimers();
        });
        jest.useRealTimers();
      }
    });

    it('emits the error screen view when the order submit fails', async () => {
      mockSearchParams.set('orderType', 'limit');
      mockSearchParams.set('direction', 'long');
      mockSubmitRequestToBackground.mockImplementation((method: string) => {
        if (method === 'perpsPlaceOrder') {
          return Promise.resolve({ success: false, error: 'Order failed' });
        }
        return Promise.resolve(undefined);
      });
      renderWithProvider(<PerpsOrderEntryPage />, mockStore(createMockState()));

      const amountContainer = screen.getByTestId('amount-input-field');
      fireEvent.change(
        amountContainer.querySelector('input') as HTMLInputElement,
        { target: { value: '100' } },
      );
      const limitContainer = screen.getByTestId('limit-price-input');
      fireEvent.change(
        limitContainer.querySelector('input') as HTMLInputElement,
        { target: { value: '1000' } },
      );

      const submitButton = screen.getByTestId('submit-order-button');
      await waitFor(() => expect(submitButton).not.toBeDisabled());
      await act(async () => {
        fireEvent.click(submitButton);
      });

      await waitFor(() => {
        const errorScreens = mockAnalyticsTrackEvent.mock.calls.filter(
          ([arg]) =>
            arg?.name === MetaMetricsEventName.PerpsScreenViewed &&
            arg?.properties?.[PERPS_EVENT_PROPERTY.SCREEN_TYPE] ===
              PERPS_EVENT_VALUE.SCREEN_TYPE.ERROR,
        );
        expect(errorScreens.length).toBeGreaterThanOrEqual(1);
        expect(
          errorScreens[0][0].properties[PERPS_EVENT_PROPERTY.SCREEN_NAME],
        ).toBe('perps_order');
      });
    });

    it('does not reset the considered debounce on live position stream churn', async () => {
      jest.useFakeTimers();
      mockLivePositions.mockReturnValue({
        positions: mockPositions,
        isInitialLoading: false,
      });
      try {
        let view!: ReturnType<typeof renderWithProvider>;
        await act(async () => {
          view = renderWithProvider(
            <PerpsOrderEntryPage />,
            mockStore(createMockState()),
          );
        });
        await act(async () => enterAmount('100'));
        await act(async () => {
          jest.advanceTimersByTime(900);
        });
        // Position stream churns (new object refs, same ETH position) mid-
        // debounce. With the old live-`position` dep this reset the timer and
        // could drop the event; gating on the stable `positionDirection`
        // primitive must leave the pending debounce intact.
        mockLivePositions.mockReturnValue({
          positions: mockPositions.map((p) => ({ ...p })),
          isInitialLoading: false,
        });
        await act(async () => {
          view.rerender(<PerpsOrderEntryPage />);
        });
        await act(async () => {
          jest.advanceTimersByTime(200);
        });
        expect(consideredCalls()).toHaveLength(1);
        expect(consideredCalls()[0][0].properties).toEqual(
          expect.objectContaining({
            [PERPS_EVENT_PROPERTY.ACTION]:
              PERPS_EVENT_VALUE.ACTION.INCREASE_EXPOSURE,
          }),
        );
      } finally {
        await act(async () => {
          jest.runOnlyPendingTimers();
        });
        jest.useRealTimers();
      }
    });

    it('carries the slippage configuration on the considered event', async () => {
      renderWithProvider(<PerpsOrderEntryPage />, mockStore(createMockState()));

      enterAmount('100');

      await waitFor(() => expect(consideredCalls()).toHaveLength(1), {
        timeout: 2000,
      });
      // Exact values, not shapes: the mocks fix maxSlippageBps at 300 and
      // estimatedSlippageBps at 50, so a regression in the bps->pct conversion
      // or the source mapping fails here.
      expect(consideredCalls()[0][0].properties).toEqual(
        expect.objectContaining({
          [PERPS_EVENT_PROPERTY.MAX_SLIPPAGE_PCT]: 3,
          [PERPS_EVENT_PROPERTY.MAX_SLIPPAGE_SOURCE]:
            PERPS_EVENT_VALUE.MAX_SLIPPAGE_SOURCE.DEFAULT,
          [PERPS_EVENT_PROPERTY.ESTIMATED_SLIPPAGE_PCT]: 0.5,
        }),
      );
    });

    it('omits the action when an opposite-side order only reduces the position', async () => {
      // $100 against 2.5 ETH is ~0.03 ETH — a reduction. Comparing the USD
      // amount to the asset-unit position used to call this a flip, and to
      // disagree with the executed event, which sizes in asset units.
      mockLivePositions.mockReturnValue({
        positions: mockPositions,
        isInitialLoading: false,
      });
      mockSearchParams.set('direction', 'short');
      renderWithProvider(<PerpsOrderEntryPage />, mockStore(createMockState()));

      enterAmount('100');

      await waitFor(() => expect(consideredCalls()).toHaveLength(1), {
        timeout: 2000,
      });
      expect(consideredCalls()[0][0].properties).not.toHaveProperty(
        PERPS_EVENT_PROPERTY.ACTION,
      );
    });

    it('waits for the order size before classifying an opposite-side order', async () => {
      // ETH long 2.5; a $100 short is a reduction. Without size precision the
      // direction alone would read as a flip, so nothing fires until it lands.
      jest.useFakeTimers();
      try {
        mockLivePositions.mockReturnValue({
          positions: mockPositions,
          isInitialLoading: false,
        });
        mockSearchParams.set('direction', 'short');
        mockUsePerpsMarketInfo.mockReturnValue({
          market: undefined,
          isLoading: true,
          retry: mockRetryMarketInfo,
        });
        const store = mockStore(createMockState());
        const view = renderWithProvider(<PerpsOrderEntryPage />, store);

        enterAmount('100');
        await act(async () => {
          jest.advanceTimersByTime(PAST_CONSIDERED_DEBOUNCE_MS);
        });
        expect(consideredCalls()).toHaveLength(0);

        mockUsePerpsMarketInfo.mockReturnValue({
          market: mockMarketInfo,
          isLoading: false,
          retry: mockRetryMarketInfo,
        });
        view.rerender(<PerpsOrderEntryPage />);
        await act(async () => {
          jest.advanceTimersByTime(PAST_CONSIDERED_DEBOUNCE_MS);
        });

        expect(consideredCalls()).toHaveLength(1);
        expect(consideredCalls()[0][0].properties).not.toHaveProperty(
          PERPS_EVENT_PROPERTY.ACTION,
        );
      } finally {
        await act(async () => {
          jest.runOnlyPendingTimers();
        });
        jest.useRealTimers();
      }
    });

    it('does not re-emit a same-side order when size precision arrives', async () => {
      // Precision does not change a same-side classification, so its late
      // arrival must not schedule a second event for the same edit.
      jest.useFakeTimers();
      try {
        mockLivePositions.mockReturnValue({
          positions: mockPositions,
          isInitialLoading: false,
        });
        mockSearchParams.set('direction', 'long');
        mockUsePerpsMarketInfo.mockReturnValue({
          market: undefined,
          isLoading: true,
          retry: mockRetryMarketInfo,
        });
        const store = mockStore(createMockState());
        const view = renderWithProvider(<PerpsOrderEntryPage />, store);

        enterAmount('100');
        await act(async () => {
          jest.advanceTimersByTime(PAST_CONSIDERED_DEBOUNCE_MS);
        });
        expect(consideredCalls()).toHaveLength(1);

        mockUsePerpsMarketInfo.mockReturnValue({
          market: mockMarketInfo,
          isLoading: false,
          retry: mockRetryMarketInfo,
        });
        view.rerender(<PerpsOrderEntryPage />);
        await act(async () => {
          jest.advanceTimersByTime(PAST_CONSIDERED_DEBOUNCE_MS);
        });

        expect(consideredCalls()).toHaveLength(1);
        expect(consideredCalls()[0][0].properties).toHaveProperty(
          PERPS_EVENT_PROPERTY.ACTION,
          PERPS_EVENT_VALUE.ACTION.INCREASE_EXPOSURE,
        );
      } finally {
        await act(async () => {
          jest.runOnlyPendingTimers();
        });
        jest.useRealTimers();
      }
    });

    it('emits CONSIDERED with flip_long_to_short for a short order on a long position', async () => {
      // ETH position is long (size 2.5) at ~3025; a $15,000 notional is
      // ~4.96 ETH, which overshoots it — a real flip.
      mockLivePositions.mockReturnValue({
        positions: mockPositions,
        isInitialLoading: false,
      });
      mockSearchParams.set('direction', 'short');
      renderWithProvider(<PerpsOrderEntryPage />, mockStore(createMockState()));

      enterAmount('15000');

      await waitFor(() => expect(consideredCalls()).toHaveLength(1), {
        timeout: 2000,
      });
      expect(consideredCalls()[0][0].properties).toEqual(
        expect.objectContaining({
          [PERPS_EVENT_PROPERTY.ACTION]:
            PERPS_EVENT_VALUE.ACTION.FLIP_LONG_TO_SHORT,
        }),
      );
    });

    it('emits CONSIDERED with flip_short_to_long for a long order on a short position', async () => {
      // BTC position is short (size -0.5); the order must overshoot it in
      // ASSET units to be a flip.
      mockUseParams.mockReturnValue({ symbol: 'BTC' });
      mockLivePositions.mockReturnValue({
        positions: mockPositions,
        isInitialLoading: false,
      });
      mockSearchParams.set('direction', 'long');
      renderWithProvider(<PerpsOrderEntryPage />, mockStore(createMockState()));

      enterAmount('25000');

      await waitFor(() => expect(consideredCalls()).toHaveLength(1), {
        timeout: 2000,
      });
      expect(consideredCalls()[0][0].properties).toEqual(
        expect.objectContaining({
          [PERPS_EVENT_PROPERTY.ACTION]:
            PERPS_EVENT_VALUE.ACTION.FLIP_SHORT_TO_LONG,
        }),
      );
    });

    it('emits the error screen view when the market is not found', () => {
      mockLiveMarketData.mockReturnValue({
        markets: [...mockCryptoMarkets, ...mockHip3Markets],
        isInitialLoading: false,
      });
      mockUseParams.mockReturnValue({ symbol: 'DOESNOTEXIST' });
      renderWithProvider(<PerpsOrderEntryPage />, mockStore(createMockState()));

      const errorCall = mockAnalyticsTrackEvent.mock.calls.find(
        ([arg]) =>
          arg?.name === MetaMetricsEventName.PerpsScreenViewed &&
          arg?.properties?.screen_type === 'error',
      );
      expect(errorCall).toBeDefined();
      expect(errorCall?.[0].properties).toEqual(
        expect.objectContaining({
          [PERPS_EVENT_PROPERTY.ERROR_TYPE]: 'market_not_found',
          [PERPS_EVENT_PROPERTY.SCREEN_NAME]: 'perps_order',
        }),
      );
    });

    it('does not emit an error screen view while the market catalog is empty', () => {
      mockLiveMarketData.mockReturnValue({
        markets: [],
        isInitialLoading: false,
      });
      renderWithProvider(<PerpsOrderEntryPage />, mockStore(createMockState()));

      expect(
        mockAnalyticsTrackEvent.mock.calls.some(
          ([arg]) =>
            arg?.name === MetaMetricsEventName.PerpsScreenViewed &&
            arg?.properties?.screen_type === 'error',
        ),
      ).toBe(false);
    });

    it('does not report abandonment when leaving a market-not-found screen', async () => {
      // No order form was ever shown, so there is nothing to abandon.
      mockLiveMarketData.mockReturnValue({
        markets: [...mockCryptoMarkets, ...mockHip3Markets],
        isInitialLoading: false,
      });
      mockUseParams.mockReturnValue({ symbol: 'DOESNOTEXIST' });

      const { unmount } = renderWithProvider(
        <PerpsOrderEntryPage />,
        mockStore(createMockState()),
      );
      unmount();
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      expect(
        mockAnalyticsTrackEvent.mock.calls.some(
          ([arg]) => arg?.properties?.action === 'abandon_order',
        ),
      ).toBe(false);
    });

    it('does not report abandonment when leaving while the markets are still loading', async () => {
      mockLiveMarketData.mockReturnValue({
        markets: [],
        isInitialLoading: true,
      });

      const { unmount } = renderWithProvider(
        <PerpsOrderEntryPage />,
        mockStore(createMockState()),
      );
      unmount();
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      expect(
        mockAnalyticsTrackEvent.mock.calls.some(
          ([arg]) => arg?.properties?.action === 'abandon_order',
        ),
      ).toBe(false);
    });

    it('does not report abandonment when a mis-cased symbol redirects', async () => {
      // The redirect render never shows the order form.
      mockUseParams.mockReturnValue({ symbol: 'eth' });

      const { unmount } = renderWithProvider(
        <PerpsOrderEntryPage />,
        mockStore(createMockState()),
      );
      expect(mockNavigateComponent).toHaveBeenCalled();
      unmount();
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      expect(
        mockAnalyticsTrackEvent.mock.calls.some(
          ([arg]) => arg?.properties?.action === 'abandon_order',
        ),
      ).toBe(false);
    });

    it('emits abandon_order with the form snapshot when the page is left uncommitted', async () => {
      const { unmount } = renderWithProvider(
        <PerpsOrderEntryPage />,
        mockStore(createMockState()),
      );

      enterAmount('100');
      unmount();
      // The abandon emit is deferred one macrotask so a StrictMode probe can
      // cancel it.
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      const abandonCall = mockAnalyticsTrackEvent.mock.calls.find(
        ([arg]) =>
          arg?.name === MetaMetricsEventName.PerpsUiInteraction &&
          arg?.properties?.action === 'abandon_order' &&
          arg?.properties?.asset === 'ETH',
      );
      expect(abandonCall).toBeDefined();
      expect(abandonCall?.[0].properties).toEqual(
        expect.objectContaining({
          [PERPS_EVENT_PROPERTY.ASSET]: 'ETH',
          [PERPS_EVENT_PROPERTY.ORDER_SIZE]: 100,
        }),
      );
      expect(
        abandonCall?.[0].properties[PERPS_EVENT_PROPERTY.TIME_ON_SCREEN_MS],
      ).toBeGreaterThanOrEqual(0);
    });

    it('still reports abandonment after a failed submit leaves the user on the form', async () => {
      mockSubmitRequestToBackground.mockImplementation((method: string) => {
        if (method === 'perpsPlaceOrder') {
          return Promise.resolve({ success: false, error: 'Order failed' });
        }
        return Promise.resolve(undefined);
      });
      const { unmount } = renderWithProvider(
        <PerpsOrderEntryPage />,
        mockStore(createMockState()),
      );

      enterAmount('100');
      const submitButton = screen.getByTestId('submit-order-button');
      await waitFor(() => expect(submitButton).not.toBeDisabled());
      await act(async () => {
        fireEvent.click(submitButton);
      });
      // Precondition: the submit really ran and failed, so the commit flag was
      // set and then re-armed. Without this the assertion below would pass even
      // if the click never reached the controller.
      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'perpsPlaceOrder',
        expect.anything(),
      );
      // The failure re-arms the commit flag, so leaving now is a real
      // abandonment rather than the tail of a committed order.
      unmount();
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      const abandonCall = mockAnalyticsTrackEvent.mock.calls.find(
        ([arg]) =>
          arg?.name === MetaMetricsEventName.PerpsUiInteraction &&
          arg?.properties?.action === 'abandon_order',
      );
      expect(abandonCall?.[0].properties).toEqual(
        expect.objectContaining({
          [PERPS_EVENT_PROPERTY.ASSET]: 'ETH',
          [PERPS_EVENT_PROPERTY.ORDER_SIZE]: 100,
        }),
      );
      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'PerpsController:savePendingTradeConfiguration',
        [
          'ETH',
          expect.objectContaining({
            amount: '100',
            direction: 'long',
          }),
        ],
      );
    });

    it('emits exactly one error screen view and no trading view when the market is not found', () => {
      mockLiveMarketData.mockReturnValue({
        markets: [...mockCryptoMarkets, ...mockHip3Markets],
        isInitialLoading: false,
      });
      mockUseParams.mockReturnValue({ symbol: 'DOESNOTEXIST' });
      renderWithProvider(<PerpsOrderEntryPage />, mockStore(createMockState()));

      const screenViews = mockAnalyticsTrackEvent.mock.calls.filter(
        ([arg]) => arg?.name === MetaMetricsEventName.PerpsScreenViewed,
      );

      // One rendered error screen => one screen-view event: the trading view is
      // gated on the market existing so it must not also fire.
      expect(
        screenViews.filter(([arg]) => arg?.properties?.screen_type === 'error'),
      ).toHaveLength(1);
      expect(
        screenViews.filter(
          ([arg]) => arg?.properties?.screen_type === 'trading',
        ),
      ).toHaveLength(0);
    });

    it('re-arms the error screen view for a second unknown symbol', () => {
      mockLiveMarketData.mockReturnValue({
        markets: [...mockCryptoMarkets, ...mockHip3Markets],
        isInitialLoading: false,
      });
      mockUseParams.mockReturnValue({ symbol: 'BADONE' });
      const { rerender } = renderWithProvider(
        <PerpsOrderEntryPage />,
        mockStore(createMockState()),
      );

      mockUseParams.mockReturnValue({ symbol: 'BADTWO' });
      rerender(<PerpsOrderEntryPage />);

      const errorCalls = mockAnalyticsTrackEvent.mock.calls.filter(
        ([arg]) =>
          arg?.name === MetaMetricsEventName.PerpsScreenViewed &&
          arg?.properties?.screen_type === 'error',
      );

      // resetKey keyed on the symbol lets consecutive invalid symbols each track.
      expect(errorCalls).toHaveLength(2);
    });

    it('tracks has_perp_balance as true when unified funds are tradeable but not withdrawable', () => {
      mockLiveAccount.mockReturnValue({
        account: {
          ...mockAccountState,
          spendableBalance: '0',
          withdrawableBalance: '100',
        },
        isInitialLoading: false,
      });

      const hasPerpBalance = renderWithTracking();

      expect(hasPerpBalance).toBe(true);
    });

    it('uses withdrawableBalance when both balances are set', () => {
      mockLiveAccount.mockReturnValue({
        account: {
          ...mockAccountState,
          spendableBalance: '100',
          withdrawableBalance: '100',
        },
        isInitialLoading: false,
      });

      const hasPerpBalance = renderWithTracking();

      expect(hasPerpBalance).toBe(true);
    });

    it('tracks has_perp_balance as false when both withdrawable and tradeable balances are zero', () => {
      mockLiveAccount.mockReturnValue({
        account: {
          ...mockAccountState,
          spendableBalance: '0',
          withdrawableBalance: '0',
          totalBalance: '0',
        },
        isInitialLoading: false,
      });

      const hasPerpBalance = renderWithTracking();

      expect(hasPerpBalance).toBe(false);
    });
  });

  describe('order submission', () => {
    beforeEach(() => {
      mockSubmitRequestToBackground.mockResolvedValue({ success: true });
    });

    it('calls placeOrder on submit for new market order', async () => {
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      const amountContainer = screen.getByTestId('amount-input-field');
      const input = amountContainer.querySelector('input');
      fireEvent.change(input as HTMLInputElement, {
        target: { value: '1000' },
      });

      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-order-button'));
      });

      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'perpsPlaceOrder',
        [
          expect.objectContaining({
            symbol: 'ETH',
            isBuy: true,
            orderType: 'market',
            trackingData: expect.objectContaining({
              hlFeeRate: 0.00045,
              maxSlippageBps: 300,
              maxSlippageSource: PERPS_EVENT_VALUE.MAX_SLIPPAGE_SOURCE.DEFAULT,
              estimatedSlippageBps: 50,
              // No existing position -> create_position; the controller only
              // emits the tx `action` when trackingData.tradeAction is set.
              tradeAction: PERPS_EVENT_VALUE.ACTION.CREATE_POSITION,
            }),
          }),
        ],
      );
      expect(mockUseNavigate).toHaveBeenCalledWith('/perps/market/ETH', {
        replace: true,
      });
      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'perpsToastSubmitInProgress',
          description: expect.stringMatching(/^Long [^ ]+ ETH$/u),
        }),
      );
      expect(mockSetPendingOrder).toHaveBeenCalledWith({
        symbol: 'ETH',
        filledDescription: expect.stringMatching(/^Long [^ ]+ ETH$/u),
      });
      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'perpsToastOrderSubmitted',
          autoHideTime: 3000,
        }),
      );
    });

    it('tracks trade_submitted_after_deposit after a successful order when the unfunded funnel is active', async () => {
      markUnfundedDepositFunnel(MOCK_SELECTED_ADDRESS);
      confirmUnfundedDepositFunnel(MOCK_SELECTED_ADDRESS);
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      enterAmount('1000');

      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-order-button'));
      });

      expect(mockAnalyticsTrackEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          name: MetaMetricsEventName.PerpsUiInteraction,
          properties: expect.objectContaining({
            [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
              PERPS_EVENT_VALUE.INTERACTION_TYPE.TRADE_SUBMITTED_AFTER_DEPOSIT,
            [PERPS_EVENT_PROPERTY.HAS_PERP_BALANCE]: true,
            [PERPS_EVENT_PROPERTY.ASSET]: 'ETH',
          }),
        }),
      );
    });

    it('does not duplicate symbol in toast description for HIP3 markets (TAT-3053)', async () => {
      // HIP3 market symbol is "xyz:TSLA" but positionSize uses the display name "TSLA".
      // The strip logic must match against the display name, not the raw symbol,
      // otherwise the toast reads "Long 0.5 TSLA TSLA" instead of "Long 0.5 TSLA".
      mockUseParams.mockReturnValue({ symbol: 'xyz%3ATSLA' });
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      const amountContainer = screen.getByTestId('amount-input-field');
      const input = amountContainer.querySelector('input');
      fireEvent.change(input as HTMLInputElement, {
        target: { value: '1000' },
      });

      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-order-button'));
      });

      expect(mockUseNavigate).toHaveBeenCalledWith('/perps/market/xyz%3ATSLA', {
        replace: true,
      });
      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'perpsToastSubmitInProgress',
          description: expect.stringMatching(/^Long [^ ]+ TSLA$/u),
        }),
      );
    });

    it('shows order failure toast when order fails', async () => {
      mockSubmitRequestToBackground.mockImplementation((method: string) => {
        if (method === 'perpsPlaceOrder') {
          return Promise.resolve({
            success: false,
            error: 'Insufficient margin',
          });
        }
        return Promise.resolve({ success: true });
      });

      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      const amountContainer = screen.getByTestId('amount-input-field');
      const input = amountContainer.querySelector('input');
      fireEvent.change(input as HTMLInputElement, {
        target: { value: '1000' },
      });

      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-order-button'));
      });

      expect(mockHidePerpsToast).toHaveBeenCalledTimes(1);
      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
        key: 'perpsToastOrderFailed',
        description: 'Insufficient margin to place this order.',
      });
    });

    it('uses the structured error code when the order price moved', async () => {
      mockSubmitRequestToBackground.mockImplementation((method: string) => {
        if (method === 'perpsPlaceOrder') {
          return Promise.resolve({
            success: false,
            error: 'Price moved too much',
            errorCode: 'PRICE_MOVED',
            errorDetails: {
              code: 'PRICE_MOVED',
              priceDeltaBps: 336,
              maxSlippageBps: 300,
              expectedPrice: 788.71,
              currentPrice: 815.22,
            },
          });
        }
        return Promise.resolve({ success: true });
      });

      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      enterAmount('1000');

      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-order-button'));
      });

      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
        key: 'perpsToastOrderFailed',
        description: tEn('perpsPriceMoved', ['3.36', '3']),
      });
    });

    it('explains IOC cancellation using the submitted tolerance', async () => {
      mockSubmitRequestToBackground.mockImplementation((method: string) => {
        if (method === 'perpsPlaceOrder') {
          return Promise.resolve({
            success: false,
            error: 'IOC_CANCEL',
            errorCode: 'IOC_CANCEL',
          });
        }
        return Promise.resolve({ success: true });
      });

      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      enterAmount('1000');

      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-order-button'));
      });

      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
        key: 'perpsToastOrderFailed',
        description: tEn('perpsIocCancel', ['3']),
      });
    });

    it('uses the default tolerance when slippage configuration is disabled', async () => {
      mockUsePerpsMaxSlippage.mockReturnValue({
        maxSlippageBps: 500,
        maxSlippageSource: 'user_configured',
        setMaxSlippage: jest.fn(),
        isLoading: false,
      });
      mockSubmitRequestToBackground.mockImplementation((method: string) => {
        if (method === 'perpsPlaceOrder') {
          return Promise.resolve({
            success: false,
            error: 'IOC_CANCEL',
            errorCode: 'IOC_CANCEL',
          });
        }
        return Promise.resolve({ success: true });
      });
      const state = createMockState();
      state.metamask.remoteFeatureFlags.perpsSlippageConfig2 = {
        enabled: false,
        minimumVersion: '99.99.99',
      };
      renderWithProvider(<PerpsOrderEntryPage />, mockStore(state));

      enterAmount('1000');
      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-order-button'));
      });

      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'perpsPlaceOrder',
        [
          expect.objectContaining({
            maxSlippageBps: 300,
            trackingData: expect.objectContaining({
              maxSlippageBps: 300,
              maxSlippageSource: 'default',
            }),
          }),
        ],
      );
      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
        key: 'perpsToastOrderFailed',
        description: tEn('perpsIocCancel', ['3']),
      });
    });

    it('explains a thrown IOC cancellation using the submitted tolerance', async () => {
      mockUsePerpsMaxSlippage.mockReturnValue({
        maxSlippageBps: 500,
        maxSlippageSource: 'user_configured',
        setMaxSlippage: jest.fn(),
        isLoading: false,
      });
      mockSubmitRequestToBackground.mockImplementation((method: string) => {
        if (method === 'perpsPlaceOrder') {
          return Promise.reject(
            Object.assign(new Error('IOC_CANCEL'), { code: 'IOC_CANCEL' }),
          );
        }
        return Promise.resolve({ success: true });
      });
      renderWithProvider(<PerpsOrderEntryPage />, mockStore(createMockState()));

      enterAmount('1000');
      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-order-button'));
      });

      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
        key: 'perpsToastOrderFailed',
        description: tEn('perpsIocCancel', ['5']),
      });
    });

    it('shows order failure toast when controller throws', async () => {
      mockSubmitRequestToBackground.mockImplementation((method: string) => {
        if (method === 'perpsPlaceOrder') {
          return Promise.reject(new Error('Network error'));
        }
        return Promise.resolve({ success: true });
      });

      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      const amountContainer = screen.getByTestId('amount-input-field');
      const input = amountContainer.querySelector('input');
      fireEvent.change(input as HTMLInputElement, {
        target: { value: '1000' },
      });

      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-order-button'));
      });

      expect(mockHidePerpsToast).toHaveBeenCalledTimes(1);
      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
        key: 'perpsToastOrderFailed',
        description: 'A network error occurred. Please try again.',
      });
    });

    it.each(['', '   ', '.', '2 ETH', 'Infinity'])(
      'renders close mode with malformed live size %p and restores submission after recovery',
      async (size) => {
        mockSearchParams.set('mode', 'close');
        mockLivePositions.mockReturnValue({
          positions: [{ ...mockPositions[0], size }],
          isInitialLoading: false,
        });
        const store = mockStore(createMockState());
        const { rerender } = renderWithProvider(<PerpsOrderEntryPage />, store);

        const submit = screen.getByTestId('submit-order-button');
        expect(submit).toBeDisabled();
        expect(mockUsePerpsOrderFees).toHaveBeenCalledWith({
          symbol: 'ETH',
          orderType: 'market',
          amount: undefined,
        });
        await act(async () => fireEvent.click(submit));
        expect(mockSubmitRequestToBackground).not.toHaveBeenCalledWith(
          'perpsClosePosition',
          expect.anything(),
        );

        mockUsePerpsOrderFees.mockClear();
        mockLivePositions.mockReturnValue({
          positions: mockPositions,
          isInitialLoading: false,
        });
        rerender(<PerpsOrderEntryPage />);

        expect(submit).toBeEnabled();
        expect(mockUsePerpsOrderFees).toHaveBeenCalledWith({
          symbol: 'ETH',
          orderType: 'market',
          amount: String(Math.abs(Number(mockPositions[0].size)) * 3025.5),
        });
      },
    );

    it('calls closePosition when in close mode', async () => {
      mockSearchParams.set('mode', 'close');
      mockLivePositions.mockReturnValue({
        positions: mockPositions,
        isInitialLoading: false,
      });

      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-order-button'));
      });

      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'perpsClosePosition',
        [
          expect.objectContaining({
            symbol: 'ETH',
            orderType: 'market',
            currentPrice: 3025.5,
            trackingData: expect.objectContaining({
              totalFee: expect.any(Number),
              marketPrice: 3025.5,
              hlFeeRate: 0.00045,
            }),
          }),
        ],
      );
      expect(mockUseNavigate).toHaveBeenCalledWith('/perps/market/ETH', {
        replace: true,
      });
      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'perpsToastCloseInProgress',
          description: expect.stringMatching(/^Long [^ ]+ ETH$/u),
        }),
      );
      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
        key: 'perpsToastTradeSuccess',
        description: expect.stringMatching(/^Your PnL is -?\d+\.\d{2}%$/u),
      });
    });

    it('calls closePosition with size for partial close mode', async () => {
      mockSearchParams.set('mode', 'close');
      mockLivePositions.mockReturnValue({
        positions: mockPositions,
        isInitialLoading: false,
      });

      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      const slider = within(
        screen.getByTestId('close-amount-slider-pct-100'),
      ).getByRole('slider');
      fireEvent.change(slider, { target: { value: '99' } });

      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-order-button'));
      });

      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'perpsClosePosition',
        [
          expect.objectContaining({
            symbol: 'ETH',
            orderType: 'market',
            currentPrice: 3025.5,
            size: expect.any(String),
          }),
        ],
      );
      expect(mockUseNavigate).toHaveBeenCalledWith('/perps/market/ETH', {
        replace: true,
      });
      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'perpsToastPartialCloseInProgress',
          description: expect.stringMatching(/^Long [^ ]+ ETH$/u),
        }),
      );
      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'perpsToastPartialCloseSuccess',
        }),
      );
    });

    it('falls back to close subtitle when close PnL cannot be calculated', async () => {
      mockSearchParams.set('mode', 'close');
      mockLivePositions.mockReturnValue({
        positions: [
          {
            ...mockPositions[0],
            marginUsed: '0',
            unrealizedPnl: 'not-a-number',
            returnOnEquity: 'not-a-number',
          },
        ],
        isInitialLoading: false,
      });

      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-order-button'));
      });

      expect(mockUseNavigate).toHaveBeenCalledWith('/perps/market/ETH', {
        replace: true,
      });
      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'perpsToastCloseInProgress',
          description: expect.stringMatching(/^Long [^ ]+ ETH$/u),
        }),
      );
      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
        key: 'perpsToastTradeSuccess',
        description: expect.stringMatching(/^Long [^ ]+ ETH$/u),
      });
    });

    it('uses the actual short position direction for full close toasts', async () => {
      mockSearchParams.set('mode', 'close');
      mockLivePositions.mockReturnValue({
        positions: [
          {
            ...mockPositions[0],
            size: '-4.95',
            marginUsed: '0',
            unrealizedPnl: 'not-a-number',
            returnOnEquity: 'not-a-number',
          },
        ],
        isInitialLoading: false,
      });

      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-order-button'));
      });

      expect(mockUseNavigate).toHaveBeenCalledWith('/perps/market/ETH', {
        replace: true,
      });
      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'perpsToastCloseInProgress',
          description: expect.stringMatching(/^Short [^ ]+ ETH$/u),
        }),
      );
      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
        key: 'perpsToastTradeSuccess',
        description: expect.stringMatching(/^Short [^ ]+ ETH$/u),
      });
    });

    it('uses ROE ratio for close subtitle fallback', async () => {
      mockSearchParams.set('mode', 'close');
      mockLivePositions.mockReturnValue({
        positions: [
          {
            ...mockPositions[0],
            marginUsed: '0',
            unrealizedPnl: 'not-a-number',
            returnOnEquity: '0.008',
          },
        ],
        isInitialLoading: false,
      });

      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-order-button'));
      });

      expect(mockUseNavigate).toHaveBeenCalledWith('/perps/market/ETH', {
        replace: true,
      });
      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'perpsToastCloseInProgress',
        }),
      );
      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
        key: 'perpsToastTradeSuccess',
        description: 'Your PnL is 0.80%',
      });
    });

    it('calls updatePositionTPSL when in modify mode', async () => {
      mockSearchParams.set('mode', 'modify');
      mockLivePositions.mockReturnValue({
        positions: mockPositions,
        isInitialLoading: false,
      });

      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-order-button'));
      });

      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'perpsUpdatePositionTPSL',
        [
          expect.objectContaining({
            symbol: 'ETH',
          }),
        ],
      );
      expect(mockUseNavigate).toHaveBeenCalledWith('/perps/market/ETH', {
        replace: true,
      });
      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'perpsToastUpdateInProgress',
        }),
      );
      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
        key: 'perpsToastUpdateSuccess',
      });
    });

    it('navigates back after successful modify add-to-position market order', async () => {
      mockSearchParams.set('mode', 'modify');
      mockLivePositions.mockReturnValue({
        positions: mockPositions,
        isInitialLoading: false,
      });

      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      const amountContainer = screen.getByTestId('amount-input-field');
      const input = amountContainer.querySelector('input');
      fireEvent.change(input as HTMLInputElement, {
        target: { value: '500' },
      });

      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-order-button'));
      });

      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'perpsPlaceOrder',
        expect.arrayContaining([
          expect.objectContaining({
            symbol: 'ETH',
            orderType: 'market',
            trackingData: expect.objectContaining({
              hlFeeRate: 0.00045,
            }),
          }),
        ]),
      );
      expect(mockUseNavigate).toHaveBeenCalledWith('/perps/market/ETH', {
        replace: true,
      });
      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'perpsToastSubmitInProgress',
        }),
      );
      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'perpsToastOrderPlaced',
        }),
      );
    });

    it('surfaces failure toast when modify add-to-position place order fails', async () => {
      mockSearchParams.set('mode', 'modify');
      mockLivePositions.mockReturnValue({
        positions: mockPositions,
        isInitialLoading: false,
      });
      mockSubmitRequestToBackground.mockImplementation((method: string) => {
        if (method === 'perpsPlaceOrder') {
          return Promise.resolve({
            success: false,
            error: 'Add to position failed',
          });
        }
        return Promise.resolve({ success: true });
      });

      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      const amountContainer = screen.getByTestId('amount-input-field');
      const input = amountContainer.querySelector('input');
      fireEvent.change(input as HTMLInputElement, {
        target: { value: '500' },
      });

      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-order-button'));
      });

      expect(mockUseNavigate).not.toHaveBeenCalled();
      // Modify mode has no shared inProgress toast key — hide is not called.
      expect(mockHidePerpsToast).not.toHaveBeenCalled();
      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'perpsToastSubmitInProgress',
        }),
      );
      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
        key: 'perpsToastUpdateFailed',
        description: messages.somethingWentWrong.message,
      });
    });

    it('submits existing position TP/SL values unchanged in modify mode', async () => {
      mockSearchParams.set('mode', 'modify');
      mockLivePositions.mockReturnValue({
        positions: mockPositions,
        isInitialLoading: false,
      });

      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      // Auto-close section is hidden in modify mode; TP/SL inputs are not accessible
      expect(screen.queryByTestId('tp-price-input')).not.toBeInTheDocument();
      expect(screen.queryByTestId('sl-price-input')).not.toBeInTheDocument();

      // Submitting with no additional amount calls perpsUpdatePositionTPSL
      // with the pre-loaded TP/SL values from the existing position
      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-order-button'));
      });

      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'perpsUpdatePositionTPSL',
        [
          expect.objectContaining({
            symbol: 'ETH',
            takeProfitPrice: mockPositions[0].takeProfitPrice,
            stopLossPrice: mockPositions[0].stopLossPrice,
          }),
        ],
      );
    });

    it('does not disable submit in modify mode when pre-loaded TP has crossed market price', async () => {
      mockSearchParams.set('mode', 'modify');
      // Market has run above the existing TP ($3,200) — stale TP is now on the wrong
      // side of the current price for a long, which previously silently blocked submit.
      mockLiveMarketData.mockReturnValue({
        markets: mockCryptoMarkets.map((m) =>
          m.symbol === 'ETH' ? { ...m, price: '$3,500.00' } : m,
        ),
        isInitialLoading: false,
      });
      mockLivePositions.mockReturnValue({
        positions: mockPositions,
        isInitialLoading: false,
      });

      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      const submitButton = screen.getByTestId('submit-order-button');
      expect(submitButton).not.toBeDisabled();
    });

    it('does not submit when currentPrice is 0', async () => {
      mockLiveMarketData.mockReturnValue({
        markets: mockCryptoMarkets.map((m) => ({
          ...m,
          price: '$0',
        })),
        isInitialLoading: false,
      });

      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-order-button'));
      });

      expect(mockSubmitRequestToBackground).not.toHaveBeenCalledWith(
        'perpsPlaceOrder',
        expect.anything(),
      );
    });

    it('routes market order with TP/SL on new position through two-step placeOrder + updatePositionTPSL', async () => {
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      enterAmount('100');
      fireEvent.click(screen.getByTestId('auto-close-toggle'));

      const tpContainer = screen.getByTestId('tp-price-input');
      fireEvent.change(tpContainer.querySelector('input') as HTMLInputElement, {
        target: { value: '3300' },
      });
      const slContainer = screen.getByTestId('sl-price-input');
      fireEvent.change(slContainer.querySelector('input') as HTMLInputElement, {
        target: { value: '2800' },
      });

      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-order-button'));
      });

      const placeOrderCall = mockSubmitRequestToBackground.mock.calls.find(
        ([method]) => method === 'perpsPlaceOrder',
      );
      expect(placeOrderCall).toBeTruthy();
      expect(placeOrderCall?.[1][0]).not.toHaveProperty('takeProfitPrice');
      expect(placeOrderCall?.[1][0]).not.toHaveProperty('stopLossPrice');

      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'perpsUpdatePositionTPSL',
        [
          expect.objectContaining({
            symbol: 'ETH',
            takeProfitPrice: '3300',
            stopLossPrice: '2800',
            trackingData: expect.objectContaining({
              direction: 'long',
              source: 'trade_screen',
              isEditingExistingPosition: false,
            }),
          }),
        ],
      );
    });

    it('reports the NET position size to TP/SL tracking after a flip', async () => {
      // ETH position is long 2.5 at ~3025. A $15,000 notional is ~4.958 ETH, so
      // the flip leaves ~2.458 ETH open — not the full 4.958 the order requested.
      mockLivePositions.mockReturnValue({
        positions: mockPositions,
        isInitialLoading: false,
      });
      mockSearchParams.set('direction', 'short');
      mockSubmitRequestToBackground.mockImplementation((method: string) => {
        if (method === 'perpsPlaceOrder') {
          return Promise.resolve({ success: true });
        }
        if (method === 'perpsUpdatePositionTPSL') {
          return Promise.resolve({ success: true });
        }
        return Promise.resolve(undefined);
      });

      renderWithProvider(<PerpsOrderEntryPage />, mockStore(createMockState()));

      enterAmount('15000');
      fireEvent.click(screen.getByTestId('auto-close-toggle'));
      const tpContainer = screen.getByTestId('tp-price-input');
      fireEvent.change(tpContainer.querySelector('input') as HTMLInputElement, {
        target: { value: '2000' },
      });

      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-order-button'));
      });

      const tpslCall = mockSubmitRequestToBackground.mock.calls.find(
        ([method]) => method === 'perpsUpdatePositionTPSL',
      );
      const orderCall = mockSubmitRequestToBackground.mock.calls.find(
        ([method]) => method === 'perpsPlaceOrder',
      );
      const requestedSize = Math.abs(
        Number.parseFloat(orderCall?.[1][0].size ?? '0'),
      );
      const reportedSize = tpslCall?.[1][0].trackingData.positionSize;

      // The controller publishes this as the risk event's position_size.
      expect(reportedSize).toBeCloseTo(requestedSize - 2.5, 5);
      expect(reportedSize).toBeLessThan(requestedSize);
    });

    it('reports TP/SL attach failure when the follow-up updatePositionTPSL call fails', async () => {
      mockSubmitRequestToBackground.mockImplementation((method: string) => {
        if (method === 'perpsUpdatePositionTPSL') {
          return Promise.resolve({
            success: false,
            error: 'TPSL attach failed',
          });
        }
        return Promise.resolve({ success: true });
      });

      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      enterAmount('100');
      fireEvent.click(screen.getByTestId('auto-close-toggle'));

      const tpContainer = screen.getByTestId('tp-price-input');
      fireEvent.change(tpContainer.querySelector('input') as HTMLInputElement, {
        target: { value: '3300' },
      });
      const slContainer = screen.getByTestId('sl-price-input');
      fireEvent.change(slContainer.querySelector('input') as HTMLInputElement, {
        target: { value: '2800' },
      });

      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-order-button'));
      });

      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'perpsUpdatePositionTPSL',
        expect.anything(),
      );
      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'perpsToastUpdateFailed',
        }),
      );
      expect(mockUseNavigate).toHaveBeenCalledWith('/perps/market/ETH', {
        replace: true,
      });
    });
  });

  describe('order sizing on submit', () => {
    const placeOrderParams = () =>
      mockSubmitRequestToBackground.mock.calls.find(
        ([method]) => method === 'perpsPlaceOrder',
      )?.[1][0];

    const restoreDraft = (pendingConfig: Record<string, unknown>) => {
      const state = createMockState();
      (state.metamask as Record<string, unknown>).tradeConfigurations = {
        mainnet: {
          hyperliquid: {
            ETH: { pendingConfig: { ...pendingConfig, timestamp: Date.now() } },
          },
        },
        testnet: {},
      };
      return state;
    };

    beforeEach(() => {
      mockSubmitRequestToBackground.mockResolvedValue({ success: true });
    });

    // user-event dispatches through a newer @testing-library/dom than RTL's,
    // so its focus/blur updates need an explicit act here.
    const submit = async (user: ReturnType<typeof userEvent.setup>) => {
      await act(async () => {
        await user.click(screen.getByTestId('submit-order-button'));
      });
    };

    it('sends a comma-grouped amount as the full USD notional on the size grid', async () => {
      const user = userEvent.setup();
      renderWithProvider(
        <PerpsOrderEntryPage />,
        mockStore(
          restoreDraft({
            amount: '1,000',
            leverage: 3,
            orderType: 'market',
            direction: 'long',
          }),
        ),
      );

      await submit(user);

      // $1,000 / $3,025.50 = 0.33052 ETH, rounded up to 4 decimals.
      expect(placeOrderParams()).toEqual(
        expect.objectContaining({ usdAmount: '1000', size: '0.3306' }),
      );
    });

    it('sizes a limit order from the limit price', async () => {
      const user = userEvent.setup();
      mockSearchParams.set('orderType', 'limit');
      renderWithProvider(
        <PerpsOrderEntryPage />,
        mockStore(
          restoreDraft({
            amount: '100',
            leverage: 3,
            orderType: 'limit',
            limitPrice: '3000',
            direction: 'long',
          }),
        ),
      );

      await submit(user);

      // $100 / $3,000 limit = 0.03333 ETH, rounded up to 4 decimals.
      expect(placeOrderParams()).toEqual(
        expect.objectContaining({ price: '3000', size: '0.0334' }),
      );
    });

    it('sizes 100% Max for a resting Short limit above market on the limit price basis and submits perpsPlaceOrder', async () => {
      const user = userEvent.setup();
      mockLiveAccount.mockReturnValue({
        account: {
          ...mockAccountState,
          spendableBalance: '12',
          withdrawableBalance: '12',
        },
        isInitialLoading: false,
      });
      mockLiveMarketData.mockReturnValue({
        markets: mockCryptoMarkets.map((market) =>
          market.symbol === 'ETH'
            ? { ...market, price: '3000', markPrice: '3000' }
            : market,
        ),
        isInitialLoading: false,
      });
      mockSearchParams.set('orderType', 'limit');
      mockSearchParams.set('direction', 'short');

      renderWithProvider(
        <PerpsOrderEntryPage />,
        mockStore(
          restoreDraft({
            leverage: 1,
            orderType: 'limit',
            limitPrice: '3600',
            direction: 'short',
          }),
        ),
      );

      const percentInput = screen
        .getByTestId('balance-percent-input')
        .querySelector('input') as HTMLInputElement;
      await act(async () => {
        await user.clear(percentInput);
        await user.type(percentInput, '100');
      });

      expect(screen.getByTestId('submit-order-button')).toBeEnabled();
      await submit(user);

      // 12 USDC at $3,600 limit (1x, szDecimals 4) yields $10 buffered Max
      // instead of double-discounting by 3600/3000 below the $10 minimum.
      // $10 / $3,600 = 0.002777... ETH -> 0.0028 ETH ($10.08 notional <= 12 USDC).
      expect(placeOrderParams()).toEqual(
        expect.objectContaining({
          orderType: 'limit',
          isBuy: false,
          price: '3600',
          usdAmount: '10.00',
          size: '0.0028',
        }),
      );
    });

    it('does not classify an opposite-side order that only reduces the position as a flip', async () => {
      // ETH position is long 2.5. A $5,000 short is ~1.65 ETH: a reduction.
      // Applying leverage on top of the notional used to size it past 2.5.
      const user = userEvent.setup();
      mockLivePositions.mockReturnValue({
        positions: mockPositions,
        isInitialLoading: false,
      });
      mockSearchParams.set('direction', 'short');
      renderWithProvider(<PerpsOrderEntryPage />, mockStore(createMockState()));

      enterAmount('5000');
      await submit(user);

      // $5,000 / $3,025.50 = 1.65262 ETH, rounded up to 4 decimals.
      expect(placeOrderParams()).toEqual(
        expect.objectContaining({
          isBuy: false,
          size: '1.6527',
          trackingData: expect.objectContaining({ tradeAction: undefined }),
        }),
      );
    });
  });

  describe('formStateToOrderParams', () => {
    it('sets reduceOnly and isFullClose for close mode', async () => {
      mockSearchParams.set('mode', 'close');
      mockLivePositions.mockReturnValue({
        positions: mockPositions,
        isInitialLoading: false,
      });
      mockSubmitRequestToBackground.mockResolvedValue({ success: true });

      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-order-button'));
      });

      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'perpsClosePosition',
        expect.any(Array),
      );
    });
  });

  describe('market not found state', () => {
    it('renders back button on market not found', () => {
      mockUseParams.mockReturnValue({ symbol: 'UNKNOWN' });
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      expect(
        screen.getByTestId('perps-order-entry-back-button'),
      ).toBeInTheDocument();
    });

    it('navigates back when back button is clicked on market not found', () => {
      mockUseParams.mockReturnValue({ symbol: 'UNKNOWN' });
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      fireEvent.click(screen.getByTestId('perps-order-entry-back-button'));
      expect(mockUseNavigate).toHaveBeenCalledWith('/perps/market/UNKNOWN', {
        replace: true,
      });
    });
  });

  describe('available balance', () => {
    it('renders when account is null', () => {
      mockLiveAccount.mockReturnValue({
        account: null,
        isInitialLoading: false,
      });
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      expect(
        screen.getByTestId('parent-selector-perps-order-entry'),
      ).toBeInTheDocument();
    });
  });

  describe('price subscriptions', () => {
    let priceCallback: (updates: unknown[]) => void;
    let orderBookCallback: (book: unknown) => void;

    beforeEach(() => {
      mockGetPerpsStreamManager.mockReturnValue({
        ...mockStreamManagerBase,
        prices: {
          subscribe: jest.fn((cb: (updates: unknown[]) => void) => {
            priceCallback = cb;
            return jest.fn();
          }) as jest.Mock,
          getCachedData: () => [],
        },
        orderBook: {
          subscribe: jest.fn((cb: (book: unknown) => void) => {
            orderBookCallback = cb;
            return jest.fn();
          }) as jest.Mock,
          getCachedData: () => null,
          clearCache: jest.fn(),
        },
      });
    });

    afterEach(() => {
      mockGetPerpsStreamManager.mockReturnValue(mockStreamManagerBase);
    });

    it('processes price updates from subscribeToPrices callback', async () => {
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'perpsActivatePriceStream',
        [{ symbols: ['ETH'], includeMarketData: true }],
      );

      await waitFor(() => {
        expect(typeof priceCallback).toBe('function');
      });

      act(() => {
        priceCallback([
          {
            symbol: 'ETH',
            price: '3200.50',
            timestamp: 1000,
            markPrice: '3201.00',
          },
        ]);
      });

      expect(
        screen.getByTestId('parent-selector-perps-order-entry'),
      ).toBeInTheDocument();
    });

    it('preserves missing markPrice when absent from the stream update', async () => {
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      await waitFor(() => {
        expect(typeof priceCallback).toBe('function');
      });

      act(() => {
        priceCallback([
          {
            symbol: 'ETH',
            price: '3100.00',
          },
        ]);
      });

      expect(
        screen.getByTestId('parent-selector-perps-order-entry'),
      ).toBeInTheDocument();
    });

    it('ignores price updates for other symbols', async () => {
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      await waitFor(() => {
        expect(typeof priceCallback).toBe('function');
      });

      act(() => {
        priceCallback([
          { symbol: 'BTC', price: '50000.00', markPrice: '50001.00' },
        ]);
      });

      expect(
        screen.getByTestId('parent-selector-perps-order-entry'),
      ).toBeInTheDocument();
    });

    it('processes order book updates from subscribeToOrderBook callback', async () => {
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      await waitFor(() => {
        expect(typeof orderBookCallback).toBe('function');
      });

      act(() => {
        orderBookCallback({
          bids: [{ price: '3199', size: '10' }],
          asks: [{ price: '3201', size: '10' }],
          midPrice: '3200.00',
        });
      });

      expect(
        screen.getByTestId('parent-selector-perps-order-entry'),
      ).toBeInTheDocument();
    });

    it('ignores empty order book updates', async () => {
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      await waitFor(() => {
        expect(typeof orderBookCallback).toBe('function');
      });

      act(() => {
        orderBookCallback({
          bids: [],
          asks: [],
          midPrice: null,
        });
      });

      expect(
        screen.getByTestId('parent-selector-perps-order-entry'),
      ).toBeInTheDocument();
    });
  });

  describe('order submission error paths', () => {
    beforeEach(() => {
      mockSubmitRequestToBackground.mockResolvedValue({ success: true });
    });

    it.each(['modify', 'close'])(
      'reports an already-closed position instead of placing an order in %s mode',
      async (mode) => {
        mockSearchParams.set('mode', mode);

        const store = mockStore(createMockState());
        renderWithProvider(<PerpsOrderEntryPage />, store);

        await act(async () => {
          fireEvent.click(screen.getByTestId('submit-order-button'));
        });

        expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
          key: 'perpsToastPositionAlreadyClosed',
        });
        expect(mockUseNavigate).toHaveBeenCalledWith('/perps/market/ETH', {
          replace: true,
        });
        expect(mockSubmitRequestToBackground).not.toHaveBeenCalledWith(
          'perpsPlaceOrder',
          expect.anything(),
        );
      },
    );

    it('reports a failed refresh after an already-closed position', async () => {
      const refreshError = new Error('positions unavailable');
      mockStreamManagerBase.refreshPositions.mockRejectedValueOnce(
        refreshError,
      );
      mockSearchParams.set('mode', 'close');

      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-order-button'));
      });

      expect(mockCaptureException).toHaveBeenCalledWith(refreshError);
      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
        key: 'perpsToastPositionAlreadyClosed',
      });
      expect(mockUseNavigate).toHaveBeenCalledWith('/perps/market/ETH', {
        replace: true,
      });
    });

    it.each([
      ['close', 'perpsClosePosition'],
      ['modify', 'perpsUpdatePositionTPSL'],
    ])(
      'reports an already-closed position when %s is rejected with POSITION_NOT_FOUND',
      async (mode, method) => {
        mockSearchParams.set('mode', mode);
        mockLivePositions.mockReturnValue({
          positions: mockPositions,
          isInitialLoading: false,
        });
        mockSubmitRequestToBackground.mockImplementation((name: string) =>
          Promise.resolve(
            name === method
              ? { success: false, error: 'POSITION_NOT_FOUND' }
              : { success: true },
          ),
        );

        const store = mockStore(createMockState());
        renderWithProvider(<PerpsOrderEntryPage />, store);

        await act(async () => {
          fireEvent.click(screen.getByTestId('submit-order-button'));
        });

        expect(mockReplacePerpsToastByKey).toHaveBeenLastCalledWith({
          key: 'perpsToastPositionAlreadyClosed',
        });
        expect(mockStreamManagerBase.refreshPositions).toHaveBeenCalledTimes(1);
        expect(mockUseNavigate).toHaveBeenCalledWith('/perps/market/ETH', {
          replace: true,
        });
      },
    );

    it.each(['modify', 'close'])(
      'disables submit in %s mode until live positions replace a seeded snapshot',
      (mode) => {
        mockSearchParams.set('mode', mode);
        mockLivePositions.mockReturnValue({
          positions: mockPositions,
          isInitialLoading: false,
          isSeeded: true,
        });

        const store = mockStore(createMockState());
        renderWithProvider(<PerpsOrderEntryPage />, store);

        expect(screen.getByTestId('submit-order-button')).toBeDisabled();
      },
    );

    it('shows close failure toast when closePosition fails', async () => {
      mockSearchParams.set('mode', 'close');
      mockLivePositions.mockReturnValue({
        positions: mockPositions,
        isInitialLoading: false,
      });
      mockSubmitRequestToBackground.mockImplementation((method: string) => {
        if (method === 'perpsClosePosition') {
          return Promise.resolve({ success: false, error: 'Close failed' });
        }
        return Promise.resolve({ success: true });
      });

      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-order-button'));
      });

      expect(mockHidePerpsToast).toHaveBeenCalledTimes(1);
      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
        key: 'perpsToastCloseFailed',
        description: "We couldn't load this page.",
      });
    });

    it('shows partial close failure toast when partial closePosition fails', async () => {
      mockSearchParams.set('mode', 'close');
      mockLivePositions.mockReturnValue({
        positions: mockPositions,
        isInitialLoading: false,
      });
      mockSubmitRequestToBackground.mockImplementation((method: string) => {
        if (method === 'perpsClosePosition') {
          return Promise.resolve({ success: false, error: 'Close failed' });
        }
        return Promise.resolve({ success: true });
      });

      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      const slider = within(
        screen.getByTestId('close-amount-slider-pct-100'),
      ).getByRole('slider');
      fireEvent.change(slider, { target: { value: '99' } });

      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-order-button'));
      });

      expect(mockHidePerpsToast).toHaveBeenCalledTimes(1);
      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
        key: 'perpsToastPartialCloseFailed',
        description: 'Your position is still active',
      });
      expect(screen.getByTestId('perps-order-submit-error')).toHaveTextContent(
        "We couldn't load this page.",
      );
    });

    it('shows update failure toast when updatePositionTPSL fails', async () => {
      mockSearchParams.set('mode', 'modify');
      mockLivePositions.mockReturnValue({
        positions: mockPositions,
        isInitialLoading: false,
      });
      mockSubmitRequestToBackground.mockImplementation((method: string) => {
        if (method === 'perpsUpdatePositionTPSL') {
          return Promise.resolve({
            success: false,
            error: 'TPSL update failed',
          });
        }
        return Promise.resolve({ success: true });
      });

      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-order-button'));
      });

      expect(mockHidePerpsToast).not.toHaveBeenCalled();
      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
        key: 'perpsToastUpdateFailed',
        description: "We couldn't load this page.",
      });
    });

    it('shows fallback order failure toast for non-Error throws', async () => {
      mockSubmitRequestToBackground.mockImplementation((method: string) => {
        if (method === 'perpsPlaceOrder') {
          return Promise.reject('string error');
        }
        return Promise.resolve({ success: true });
      });

      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      const amountContainer = screen.getByTestId('amount-input-field');
      const input = amountContainer.querySelector('input');
      fireEvent.change(input as HTMLInputElement, {
        target: { value: '1000' },
      });

      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-order-button'));
      });

      expect(
        screen.queryByText('An unknown error occurred'),
      ).not.toBeInTheDocument();
      expect(mockHidePerpsToast).toHaveBeenCalledTimes(1);
      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
        key: 'perpsToastOrderFailed',
        description: 'Your funds have been returned to you',
      });
    });

    it('navigates back after successful limit order', async () => {
      mockSearchParams.set('orderType', 'limit');

      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      const amountContainer = screen.getByTestId('amount-input-field');
      const amountInput = amountContainer.querySelector('input');
      fireEvent.change(amountInput as HTMLInputElement, {
        target: { value: '500' },
      });

      const limitContainer = screen.getByTestId('limit-price-input');
      const limitInput = limitContainer.querySelector('input');
      fireEvent.change(limitInput as HTMLInputElement, {
        target: { value: '3000' },
      });

      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-order-button'));
      });

      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'perpsPlaceOrder',
        [
          expect.objectContaining({
            orderType: 'limit',
            price: '3000',
          }),
        ],
      );
      expect(mockUseNavigate).toHaveBeenCalledWith('/perps/market/ETH', {
        replace: true,
      });
      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'perpsToastSubmitInProgress',
        }),
      );
      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'perpsToastOrderPlaced',
          autoHideTime: 3000,
        }),
      );
    });

    it('does not submit a limit order when locale-formatted limit price is entered', async () => {
      mockSearchParams.set('orderType', 'limit');

      const store = mockStore(createMockStateWithLocale('de'));
      renderWithProvider(<PerpsOrderEntryPage />, store);

      const amountContainer = screen.getByTestId('amount-input-field');
      const amountInput = amountContainer.querySelector('input');
      fireEvent.change(amountInput as HTMLInputElement, {
        target: { value: '500' },
      });

      const limitContainer = screen.getByTestId('limit-price-input');
      const limitInput = limitContainer.querySelector('input');
      fireEvent.focus(limitInput as HTMLInputElement);
      fireEvent.change(limitInput as HTMLInputElement, {
        target: { value: '45.050,00' },
      });
      fireEvent.blur(limitInput as HTMLInputElement);

      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-order-button'));
      });

      const placeOrderCalls = mockSubmitRequestToBackground.mock.calls.filter(
        ([method]) => method === 'perpsPlaceOrder',
      );
      expect(placeOrderCalls).toHaveLength(0);
    });
  });

  describe('pending order effects', () => {
    beforeEach(() => {
      jest.useFakeTimers();
      mockSubmitRequestToBackground.mockResolvedValue({ success: true });
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('navigates immediately to market detail with pendingOrderSymbol for market order', async () => {
      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      const amountContainer = screen.getByTestId('amount-input-field');
      const input = amountContainer.querySelector('input');
      fireEvent.change(input as HTMLInputElement, {
        target: { value: '1000' },
      });

      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-order-button'));
      });

      expect(mockUseNavigate).toHaveBeenCalledWith('/perps/market/ETH', {
        replace: true,
      });
      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'perpsToastSubmitInProgress',
          description: expect.stringMatching(/^Long [^ ]+ ETH$/u),
        }),
      );
      expect(mockSetPendingOrder).toHaveBeenCalledWith({
        symbol: 'ETH',
        filledDescription: expect.stringMatching(/^Long [^ ]+ ETH$/u),
      });
    });
  });

  describe('per-market spendable balance (perps-controller 31.0.0)', () => {
    it('scopes available balance to main DEX on Standard accounts with per-DEX breakdown', () => {
      mockLiveAccount.mockReturnValue({
        account: {
          ...mockAccountState,
          accountMode: 'disabled',
          spendableBalance: '1000',
          withdrawableBalance: '1000',
          subAccountBreakdown: {
            main: {
              totalBalance: '250',
              spendableBalance: '250',
              withdrawableBalance: '250',
            },
            xyz: {
              totalBalance: '750',
              spendableBalance: '750',
              withdrawableBalance: '750',
            },
          },
        },
        isInitialLoading: false,
      });

      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      expect(screen.getByText(/250\.00 USDC/u)).toBeInTheDocument();
      expect(screen.queryByText(/1,000\.00 USDC/u)).not.toBeInTheDocument();
    });

    it('keeps market availability unknown and disables Max when Standard account lacks per-DEX breakdown', () => {
      mockLiveAccount.mockReturnValue({
        account: {
          ...mockAccountState,
          accountMode: 'disabled',
          spendableBalance: '500',
          withdrawableBalance: '500',
          subAccountBreakdown: undefined,
        },
        isInitialLoading: false,
      });

      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      const availableRow = screen.getByTestId(
        'amount-input-available-to-trade-row',
      );
      expect(availableRow).toHaveTextContent('--');
      expect(availableRow).not.toHaveTextContent('500.00 USDC');

      const percentInput = screen
        .getByTestId('balance-percent-input')
        .querySelector('input') as HTMLInputElement;
      expect(percentInput).toBeDisabled();

      // Unknown availability must not flip the trade button into a Deposit CTA.
      expect(screen.getByTestId('submit-order-button')).toBeInTheDocument();
      expect(
        screen.queryByTestId('perps-order-entry-deposit-button'),
      ).not.toBeInTheDocument();
    });

    it('keeps market availability unknown and disables Max when a funded Standard HIP-3 account already has an open position', () => {
      mockUseParams.mockReturnValue({ symbol: 'xyz:TSLA' });
      mockLivePositions.mockReturnValue({
        positions: [
          {
            ...mockPositions[0],
            symbol: 'xyz:TSLA',
          },
        ],
        isInitialLoading: false,
      });
      mockLiveAccount.mockReturnValue({
        account: {
          ...mockAccountState,
          accountMode: 'disabled',
          spendableBalance: '1000',
          withdrawableBalance: '1000',
          subAccountBreakdown: {
            main: {
              totalBalance: '600',
              spendableBalance: '600',
              withdrawableBalance: '600',
            },
            xyz: {
              totalBalance: '400',
              spendableBalance: '400',
              withdrawableBalance: '400',
            },
          },
        },
        isInitialLoading: false,
      });

      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      const availableRow = screen.getByTestId(
        'amount-input-available-to-trade-row',
      );
      expect(availableRow).toHaveTextContent('--');
      expect(availableRow).not.toHaveTextContent('1,000.00 USDC');

      const percentInput = screen
        .getByTestId('balance-percent-input')
        .querySelector('input') as HTMLInputElement;
      expect(percentInput).toBeDisabled();

      // Distinct from a known zero balance: still shows primary trade action.
      expect(screen.getByTestId('submit-order-button')).toBeInTheDocument();
    });

    it('distinguishes a known zero target-DEX balance on Standard mode from unknown availability', () => {
      mockLiveAccount.mockReturnValue({
        account: {
          ...mockAccountState,
          accountMode: 'disabled',
          spendableBalance: '750',
          withdrawableBalance: '750',
          subAccountBreakdown: {
            main: {
              totalBalance: '0',
              spendableBalance: '0',
              withdrawableBalance: '0',
            },
            xyz: {
              totalBalance: '750',
              spendableBalance: '750',
              withdrawableBalance: '750',
            },
          },
        },
        isInitialLoading: false,
      });

      const store = mockStore(createMockState());
      renderWithProvider(<PerpsOrderEntryPage />, store);

      const availableRow = screen.getByTestId(
        'amount-input-available-to-trade-row',
      );
      expect(availableRow).toHaveTextContent('0.00 USDC');
    });
  });
});
