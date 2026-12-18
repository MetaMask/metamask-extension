/* eslint-disable @typescript-eslint/naming-convention -- MetaMetrics event properties use snake_case */
import React from 'react';
import configureMockStore from 'redux-mock-store';
import thunk from 'redux-thunk';
import { screen, fireEvent, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProvider } from '../../../test/lib/render-helpers-navigate';
import mockState from '../../../test/data/mock-state.json';
import { enLocale as messages } from '../../../test/lib/i18n-helpers';
import {
  mockPositions,
  mockOrders,
  mockAccountState,
  mockCryptoMarkets,
  mockHip3Markets,
  mockTransactions,
} from '../../components/app/perps/mocks';
import { PERPS_LIQUIDATION_PRICE_FALLBACK } from '../../components/app/perps/utils/formatPerpsDisplayPrice';
import { MetaMetricsEventName } from '../../../shared/constants/metametrics';
import {
  PERPS_ACTIVITY_ROUTE,
  PERPS_HOME_PAGE_ROUTE,
  PERPS_MARKET_LIST_ROUTE,
  PREVIOUS_ROUTE,
} from '../../helpers/constants/routes';

// Mobile test convention: mock the Compliance barrel so the gate hook never runs
// (and never reaches the now-strict AccessRestrictedProvider context throw). The
// gate is a passthrough here; real gating behavior is covered in
// useComplianceGate.test.tsx.
jest.mock('../../components/app/compliance', () => {
  // Stable references so components that put `gate` in effect/callback deps
  // don't re-run on every render.
  const gate = async (action: () => unknown) => action();
  const value = {
    gate,
    isComplianceEnabled: false,
    isBlocked: false,
    checkCompliance: jest.fn(),
  };
  return {
    useComplianceGate: () => value,
    useSelectedAccountComplianceGate: () => value,
  };
});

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
    RATE_LIMIT_EXCEEDED: 'RATE_LIMIT_EXCEEDED',
    SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
    NETWORK_ERROR: 'NETWORK_ERROR',
  },
  MARKET_CATEGORIES: [
    'crypto',
    'memecoin',
    'stock',
    'pre-ipo',
    'index',
    'etf',
    'commodity',
    'forex',
  ],
}));

// Mock lightweight-charts to prevent DOM rendering issues in tests
const mockPriceLine = { options: jest.fn() };
jest.mock('lightweight-charts', () => ({
  createChart: () => ({
    addSeries: () => ({
      setData: jest.fn(),
      update: jest.fn(),
      createPriceLine: jest.fn().mockReturnValue(mockPriceLine),
      removePriceLine: jest.fn(),
      priceScale: jest.fn().mockReturnValue({ applyOptions: jest.fn() }),
      applyOptions: jest.fn(),
    }),
    applyOptions: jest.fn(),
    timeScale: jest.fn().mockReturnValue({
      fitContent: jest.fn(),
      scrollToPosition: jest.fn(),
      scrollToRealTime: jest.fn(),
      getVisibleLogicalRange: jest.fn(),
      setVisibleLogicalRange: jest.fn(),
      subscribeVisibleLogicalRangeChange: jest.fn(),
      unsubscribeVisibleLogicalRangeChange: jest.fn(),
      applyOptions: jest.fn(),
    }),
    panes: jest.fn().mockReturnValue([]),
    priceScale: jest.fn().mockReturnValue({ applyOptions: jest.fn() }),
    resize: jest.fn(),
    remove: jest.fn(),
    subscribeCrosshairMove: jest.fn(),
    unsubscribeCrosshairMove: jest.fn(),
  }),
  CandlestickSeries: 'CandlestickSeries',
  HistogramSeries: 'HistogramSeries',
  ColorType: { Solid: 'Solid' },
  CrosshairMode: { Normal: 0 },
  LineStyle: { Dashed: 2, Solid: 0 },
  PriceScaleMode: { Normal: 0 },
}));

// Mock semver to control version comparison in tests
jest.mock('semver', () => ({
  gte: jest.fn(() => true),
}));

// Mock loglevel to prevent console noise
jest.mock('loglevel', () => ({
  default: {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
    trace: jest.fn(),
    setLevel: jest.fn(),
    setDefaultLevel: jest.fn(),
  },
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
  trace: jest.fn(),
  setLevel: jest.fn(),
  setDefaultLevel: jest.fn(),
}));

const mockSubmitRequestToBackground = jest
  .fn()
  .mockResolvedValue({ success: true });
let latestPriceSubscriber:
  | ((
      updates: {
        symbol: string;
        price?: string;
        timestamp?: number;
        markPrice?: string;
        oraclePrice?: string;
        percentChange24h?: string;
      }[],
    ) => void)
  | undefined;
const mockPriceSubscribe = jest.fn((callback) => {
  latestPriceSubscriber = callback;
  return jest.fn();
});

jest.mock('../../store/background-connection', () => ({
  submitRequestToBackground: (...args: unknown[]) =>
    mockSubmitRequestToBackground(...args),
}));

jest.mock('../../hooks/perps/usePerpsOrderFees', () => ({
  usePerpsOrderFees: () => ({
    feeRate: 0.0001,
    isLoading: false,
    hasError: false,
  }),
}));

jest.mock('../../selectors/accounts', () => ({
  ...jest.requireActual('../../selectors/accounts'),
  getSelectedInternalAccount: () => ({ address: '0x123' }),
}));

jest.mock('../../providers/perps', () => ({
  getPerpsStreamManager: () => ({
    positions: {
      getCachedData: () => [],
      pushData: jest.fn(),
      subscribe: jest.fn(() => jest.fn()),
    },
    orders: { getCachedData: () => [], pushData: jest.fn() },
    account: { getCachedData: () => null, pushData: jest.fn() },
    markets: { getCachedData: () => [], pushData: jest.fn() },
    prices: {
      subscribe: (...args: [Parameters<typeof mockPriceSubscribe>[0]]) =>
        mockPriceSubscribe(...args),
      getCachedData: () => [],
    },
    setOptimisticTPSL: jest.fn(),
    clearOptimisticTPSL: jest.fn(),
    pushPositionsWithOverrides: jest.fn(),
    prewarm: jest.fn(),
    cleanupPrewarm: jest.fn(),
    isInitialized: () => true,
    init: jest.fn(),
  }),
}));

const mockReplacePerpsToastByKey = jest.fn();
const mockSetPendingOrder = jest.fn();
jest.mock('../../components/app/perps/perps-toast', () => {
  const { PERPS_TOAST_KEYS } = jest.requireActual(
    '../../components/app/perps/perps-toast/perps-toast-provider',
  );

  return {
    PERPS_TOAST_KEYS,
    usePerpsToast: () => ({
      replacePerpsToastByKey: mockReplacePerpsToastByKey,
      setPendingOrder: mockSetPendingOrder,
      pendingOrder: null,
    }),
  };
});

const mockUsePerpsMarketFills = jest
  .fn()
  .mockReturnValue({ fills: [], isInitialLoading: false });
const mockTriggerDeposit = jest.fn().mockResolvedValue({
  transactionId: 'perps-deposit-tx',
});
const mockLiveAccount = jest.fn(() => ({
  account: mockAccountState,
  isInitialLoading: false,
}));

const mockUsePerpsEligibility = jest.fn(() => ({ isEligible: true }));
const mockPerpsTrack = jest.fn();
const mockAboutRef = jest.fn();
const mockUsePerpsMarketAboutTracking = jest.fn(
  ({ description }: { description?: string; isPageRendered?: boolean }) => ({
    hasDescription: Boolean(description?.trim()),
    aboutRef: mockAboutRef,
  }),
);
// Captures the declarative PERPS_SCREEN_VIEWED options so tests can assert the
// properties the page constructs.
const mockPerpsScreenViewedOptions: {
  eventName?: unknown;
  properties?: Record<string, unknown>;
}[] = [];
jest.mock('../../hooks/perps', () => ({
  usePerpsEligibility: () => mockUsePerpsEligibility(),
  usePerpsEventTracking: (options?: {
    eventName?: unknown;
    properties?: Record<string, unknown>;
  }) => {
    if (options) {
      mockPerpsScreenViewedOptions.push(options);
      return undefined;
    }
    return { track: mockPerpsTrack };
  },
  usePerpsMarketAboutTracking: (options: {
    description?: string;
    isPageRendered?: boolean;
  }) => mockUsePerpsMarketAboutTracking(options),
  usePerpsOrderForm: jest.fn(),
  useUserHistory: jest.fn(),
  usePerpsTransactionHistory: jest.fn(),
  usePerpsMarginCalculations: jest.fn(),
  usePerpsMarketFills: (...args: unknown[]) => mockUsePerpsMarketFills(...args),
  usePerpsMarketInfo: jest.fn(() => ({
    market: undefined,
    isLoading: false,
  })),
}));
// Cancel/close/reverse/TP-SL modals call usePerpsAttribution; keep them
// renderable without mounting PerpsAttributionProvider in this page suite.
const mockSetFlowAttribution = jest.fn();
jest.mock('../../hooks/perps/usePerpsAttribution', () => ({
  usePerpsAttribution: () => ({
    buildTrackingData: (input: Record<string, unknown>) => ({
      ...input,
      entryPoint: 'homescreen_tab',
      discoverySource: 'market_list',
    }),
    buildTpslTrackingData: (input: Record<string, unknown>) => input,
    setFlowAttribution: mockSetFlowAttribution,
  }),
}));
jest.mock(
  '../../components/app/perps/hooks/usePerpsDepositConfirmation',
  () => ({
    usePerpsDepositConfirmation: () => ({
      trigger: mockTriggerDeposit,
      isLoading: false,
    }),
  }),
);

const mockLivePositions = jest.fn(
  (): {
    positions: typeof mockPositions;
    isInitialLoading: boolean;
    isSeeded?: boolean;
  } => ({
    positions: mockPositions,
    isInitialLoading: false,
  }),
);
const mockLiveMarketData = jest.fn(() => ({
  markets: [...mockCryptoMarkets, ...mockHip3Markets],
  isInitialLoading: false,
}));

// Mock the perps stream hooks
jest.mock('../../hooks/perps/stream', () => ({
  usePerpsLivePositions: () => mockLivePositions(),
  usePerpsLiveOrders: () => ({
    orders: mockOrders,
    isInitialLoading: false,
  }),
  usePerpsLiveAccount: () => mockLiveAccount(),
  usePerpsLiveMarketData: () => mockLiveMarketData(),
  usePerpsLiveCandles: () => ({
    candleData: {
      symbol: 'ETH',
      interval: '5m',
      candles: [
        {
          time: 1768188300000,
          open: '2880.0',
          high: '2920.0',
          low: '2870.0',
          close: '2900.0',
          volume: '100.0',
        },
      ],
    },
    isInitialLoading: false,
    isLoadingMore: false,
    hasHistoricalData: true,
    error: null,
    fetchMoreHistory: jest.fn(),
  }),
}));

jest.mock('../../hooks/perps/usePerpsOrderFees', () => ({
  usePerpsOrderFees: () => ({
    feeRate: 0.00145,
    isLoading: false,
    hasError: false,
  }),
}));

// Mock usePerpsTransactionHistory hook to avoid controller dependency
jest.mock('../../hooks/perps/usePerpsTransactionHistory', () => ({
  usePerpsTransactionHistory: () => ({
    transactions: mockTransactions,
    isLoading: false,
    error: null,
    refetch: jest.fn(),
  }),
}));

jest.mock('../../components/app/perps/perps-tutorial-modal', () => ({
  PerpsTutorialModal: () => null,
}));

jest.mock('../../components/app/perps/perps-candlestick-chart', () => {
  // require React inside factory to avoid jest.mock hoisting scope restrictions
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

const mockUseParams = jest.fn().mockReturnValue({ symbol: 'ETH' });
const mockUseNavigate = jest.fn();
const mockUseLocation = jest.fn().mockReturnValue({
  pathname: '/perps/market/ETH',
  search: '',
  state: null,
});
const mockNavigateComponent = jest.fn();

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockUseNavigate,
  useLocation: () => mockUseLocation(),
  useParams: () => mockUseParams(),
  Navigate: (props: { to: string; replace?: boolean }) => {
    mockNavigateComponent(props);
    return null;
  },
}));

// eslint-disable-next-line import-x/first
import PerpsMarketDetailPage from './perps-market-detail-page';

type FakeIntersectionObserver = {
  callback: IntersectionObserverCallback;
  root: Element | Document | null;
  rootMargin: string;
  observed: Element[];
};

type FakeResizeObserver = {
  callback: ResizeObserverCallback;
  observed: Element[];
};

/**
 * Restores a window global, deleting it when jsdom never defined it. Assigning
 * `undefined` back would leave an own property that `in` checks still see.
 *
 * @param key - Name of the global to restore.
 * @param original - Value captured before the global was replaced.
 */
function restoreWindowGlobal(key: string, original: unknown) {
  if (original === undefined) {
    Reflect.deleteProperty(window, key);
    return;
  }

  Reflect.set(window, key, original);
}

/**
 * Replaces the jsdom `IntersectionObserver`/`ResizeObserver` stubs with fakes
 * that expose their callbacks, so tests can drive the market header's
 * scroll-linked price crossfade and its sticky-header measurement.
 *
 * @returns Handles for inspecting observers and simulating scroll/resize.
 */
function installHeaderObserverHarness() {
  const intersectionObservers: FakeIntersectionObserver[] = [];
  const resizeObservers: FakeResizeObserver[] = [];
  const originalIntersectionObserver = window.IntersectionObserver;
  const originalResizeObserver = window.ResizeObserver;

  window.IntersectionObserver = class {
    // Read back by `useIntersectionObserver` when evaluating entries.
    thresholds: readonly number[];

    constructor(
      callback: IntersectionObserverCallback,
      options?: IntersectionObserverInit,
    ) {
      const threshold = options?.threshold ?? 0;
      this.thresholds = Array.isArray(threshold) ? threshold : [threshold];
      intersectionObservers.push({
        callback,
        root: options?.root ?? null,
        rootMargin: options?.rootMargin ?? '0px',
        observed: [],
      });
    }

    observe(element: Element) {
      intersectionObservers[intersectionObservers.length - 1].observed.push(
        element,
      );
    }

    unobserve() {
      return undefined;
    }

    disconnect() {
      return undefined;
    }
  } as unknown as typeof IntersectionObserver;

  window.ResizeObserver = class {
    constructor(callback: ResizeObserverCallback) {
      resizeObservers.push({ callback, observed: [] });
    }

    observe(element: Element) {
      resizeObservers[resizeObservers.length - 1].observed.push(element);
    }

    unobserve() {
      return undefined;
    }

    disconnect() {
      return undefined;
    }
  } as unknown as typeof ResizeObserver;

  const latestIntersectionObserver = () =>
    intersectionObservers[intersectionObservers.length - 1];

  return {
    latestIntersectionObserver,
    /**
     * Reports the observed price row as (in)visible below the sticky header.
     * @param isIntersecting
     */
    setPriceRowVisible(isIntersecting: boolean) {
      const observer = latestIntersectionObserver();
      act(() => {
        observer.callback(
          [
            {
              isIntersecting,
              intersectionRatio: isIntersecting ? 1 : 0,
              target: observer.observed[0],
            } as IntersectionObserverEntry,
          ],
          observer as unknown as IntersectionObserver,
        );
      });
    },
    /**
     * Emits a resize for the sticky header, optionally with a border box.
     * @param options0
     * @param options0.borderBoxBlockSize
     */
    resizeHeader({ borderBoxBlockSize }: { borderBoxBlockSize?: number }) {
      const observer = resizeObservers[resizeObservers.length - 1];
      act(() => {
        observer.callback(
          [
            {
              target: observer.observed[0],
              ...(borderBoxBlockSize === undefined
                ? {}
                : { borderBoxSize: [{ blockSize: borderBoxBlockSize }] }),
            } as unknown as ResizeObserverEntry,
          ],
          observer as unknown as ResizeObserver,
        );
      });
    },
    restore() {
      restoreWindowGlobal('IntersectionObserver', originalIntersectionObserver);
      restoreWindowGlobal('ResizeObserver', originalResizeObserver);
    },
  };
}

async function renderPage(
  store: ReturnType<ReturnType<typeof configureMockStore>>,
) {
  let result!: ReturnType<typeof renderWithProvider>;
  await act(async () => {
    result = renderWithProvider(<PerpsMarketDetailPage />, store);
  });
  return result;
}

describe('PerpsMarketDetailPage', () => {
  const middlewares = [thunk];
  const mockStore = configureMockStore(middlewares);

  // Create a state with perps enabled
  const createMockState = (perpsEnabled = true) => ({
    ...mockState,
    metamask: {
      ...mockState.metamask,
      remoteFeatureFlags: {
        ...mockState.metamask.remoteFeatureFlags,
        perpsEnabledVersion: perpsEnabled
          ? { enabled: true, minimumVersion: '0.0.0' }
          : { enabled: false, minimumVersion: '99.99.99' },
        perpsShowFullAssetNames: { enabled: true, minimumVersion: '0.0.0' },
      },
    },
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockPerpsScreenViewedOptions.length = 0;
    mockUsePerpsEligibility.mockReturnValue({ isEligible: true });
    mockReplacePerpsToastByKey.mockReset();
    mockTriggerDeposit.mockClear();
    mockLiveAccount.mockReturnValue({
      account: mockAccountState,
      isInitialLoading: false,
    });
    mockLivePositions.mockReturnValue({
      positions: mockPositions,
      isInitialLoading: false,
    });
    mockLiveMarketData.mockReturnValue({
      markets: [...mockCryptoMarkets, ...mockHip3Markets],
      isInitialLoading: false,
    });
    mockUsePerpsMarketFills.mockReturnValue({
      fills: [],
      isInitialLoading: false,
    });
    mockUseParams.mockReturnValue({ symbol: 'ETH' });
    latestPriceSubscriber = undefined;
    mockUseLocation.mockReturnValue({
      pathname: '/perps/market/ETH',
      search: '',
      state: null,
    });
  });

  describe('when perps feature is enabled', () => {
    it('reports watchlisted false on the asset_detail screen view for an unwatchlisted market', async () => {
      await renderPage(mockStore(createMockState(true)));

      const assetDetailView = mockPerpsScreenViewedOptions.find(
        (option) => option.properties?.screen_type === 'asset_details',
      );

      expect(assetDetailView?.properties?.watchlisted).toBe(false);
    });

    it('reports watchlisted true when the market is in the watchlist', async () => {
      const state = createMockState(true);
      (state.metamask as Record<string, unknown>).watchlistMarkets = {
        testnet: [],
        mainnet: ['ETH'],
      };

      await renderPage(mockStore(state));

      const assetDetailView = mockPerpsScreenViewedOptions.find(
        (option) => option.properties?.screen_type === 'asset_details',
      );

      expect(assetDetailView?.properties?.watchlisted).toBe(true);
    });

    it('emits the error screen view when the market is not found', async () => {
      mockLiveMarketData.mockReturnValue({
        markets: [mockCryptoMarkets[0]],
        isInitialLoading: false,
      });
      await renderPage(mockStore(createMockState(true)));

      const errorView = mockPerpsScreenViewedOptions.find(
        (option) => option.properties?.screen_type === 'error',
      ) as
        | { conditions?: boolean; properties?: Record<string, unknown> }
        | undefined;

      expect(errorView).toBeDefined();
      expect(errorView?.conditions).toBe(true);
      expect(errorView?.properties).toMatchObject({
        error_type: 'market_not_found',
        screen_name: 'perps_market_details',
      });
    });

    it('emits exactly one error screen view and no asset_details view for an unknown symbol', async () => {
      mockLiveMarketData.mockReturnValue({
        markets: [mockCryptoMarkets[0]],
        isInitialLoading: false,
      });
      mockUseParams.mockReturnValue({ symbol: 'DOESNOTEXIST' });
      await renderPage(mockStore(createMockState(true)));

      type ScreenViewOption = {
        conditions?: boolean;
        properties?: Record<string, unknown>;
      };
      const activeErrorViews = (
        mockPerpsScreenViewedOptions as ScreenViewOption[]
      ).filter(
        (option) =>
          option.properties?.screen_type === 'error' &&
          option.conditions === true,
      );
      const activeAssetDetailViews = (
        mockPerpsScreenViewedOptions as ScreenViewOption[]
      ).filter(
        (option) =>
          option.properties?.screen_type === 'asset_details' &&
          option.conditions === true,
      );

      expect(activeErrorViews).toHaveLength(1);
      // asset_details is gated on `market`, so an unknown symbol must not also
      // fire it (one rendered error screen => one screen-view event).
      expect(activeAssetDetailViews).toHaveLength(0);
    });

    it('does not emit a market-not-found view for an empty initial snapshot', async () => {
      mockLiveMarketData.mockReturnValue({
        markets: [],
        isInitialLoading: false,
      });
      await renderPage(mockStore(createMockState(true)));

      const errorView = mockPerpsScreenViewedOptions.find(
        (option) => option.properties?.screen_type === 'error',
      ) as { conditions?: boolean } | undefined;

      expect(errorView?.conditions).toBe(false);
    });

    it('re-arms the error screen view per symbol via resetKey', async () => {
      mockLiveMarketData.mockReturnValue({
        markets: [mockCryptoMarkets[0]],
        isInitialLoading: false,
      });
      mockUseParams.mockReturnValue({ symbol: 'BADONE' });
      await renderPage(mockStore(createMockState(true)));

      const errorView = mockPerpsScreenViewedOptions.find(
        (option) => option.properties?.screen_type === 'error',
      ) as { resetKey?: unknown } | undefined;

      // resetKey keyed on the symbol lets consecutive invalid symbols each track.
      expect(errorView?.resetKey).toBe('BADONE');
    });

    it('re-asserts the asset_details entry point on mount', async () => {
      await renderPage(mockStore(createMockState(true)));

      expect(mockSetFlowAttribution).toHaveBeenCalledWith({
        entryPoint: 'asset_detail_screen',
      });
    });

    it('renders market detail page for ETH', async () => {
      const store = mockStore(createMockState(true));

      const { getByTestId } = await renderPage(store);

      expect(
        getByTestId('parent-selector-perps-market-detail'),
      ).toBeInTheDocument();
      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'perpsActivatePriceStream',
        [{ symbols: ['ETH'], includeMarketData: true }],
      );
    });

    it('renders return using percent semantics from controller values', async () => {
      const store = mockStore(createMockState(true));
      await renderPage(store);

      expect(screen.getByText(/15\.79%/u)).toBeInTheDocument();
    });

    it('masks position P&L, return, size, and margin when privacy mode is enabled', async () => {
      const state = createMockState(true);
      const store = mockStore({
        ...state,
        metamask: {
          ...state.metamask,
          preferences: {
            ...state.metamask.preferences,
            privacyMode: true,
          },
        },
      });

      await renderPage(store);

      expect(screen.getByTestId('perps-position-pnl-value')).toHaveTextContent(
        '••••••',
      );
      expect(
        screen.getByTestId('perps-position-return-value'),
      ).toHaveTextContent('••••••');
      expect(screen.getByTestId('perps-position-size-value')).toHaveTextContent(
        '••••••',
      );
      expect(
        screen.getByTestId('perps-position-margin-value'),
      ).toHaveTextContent('••••••');
    });

    it('uses the default text color instead of green/red for P&L and return when privacy mode is enabled', async () => {
      const state = createMockState(true);
      const store = mockStore({
        ...state,
        metamask: {
          ...state.metamask,
          preferences: {
            ...state.metamask.preferences,
            privacyMode: true,
          },
        },
      });

      await renderPage(store);

      const pnl = screen.getByTestId('perps-position-pnl-value');
      const returnValue = screen.getByTestId('perps-position-return-value');
      expect(pnl).toHaveClass('text-default');
      expect(pnl).not.toHaveClass('text-success-default');
      expect(pnl).not.toHaveClass('text-error-default');
      expect(returnValue).toHaveClass('text-default');
      expect(returnValue).not.toHaveClass('text-success-default');
      expect(returnValue).not.toHaveClass('text-error-default');
    });

    it('uses the success color for a profitable P&L outside of privacy mode', async () => {
      const store = mockStore(createMockState(true));

      await renderPage(store);

      expect(screen.getByTestId('perps-position-pnl-value')).toHaveClass(
        'text-success-default',
      );
    });

    it('masks entry price, liquidation price, funding payments, and auto close TP/SL when privacy mode is enabled', async () => {
      const state = createMockState(true);
      const store = mockStore({
        ...state,
        metamask: {
          ...state.metamask,
          preferences: {
            ...state.metamask.preferences,
            privacyMode: true,
          },
        },
      });

      await renderPage(store);

      expect(
        screen.getByTestId('perps-position-entry-value'),
      ).toHaveTextContent('••••••');
      expect(
        screen.getByTestId('perps-position-liquidation-value'),
      ).toHaveTextContent('••••••');
      expect(
        screen.getByTestId('perps-position-funding-value'),
      ).toHaveTextContent('••••••');
      expect(screen.getByTestId('perps-auto-close-tp-value')).toHaveTextContent(
        '••••••',
      );
      expect(screen.getByTestId('perps-auto-close-sl-value')).toHaveTextContent(
        '••••••',
      );
    });

    it('shows order filled toast when route state has pendingOrderSymbol and matching position exists', async () => {
      mockUseLocation.mockReturnValue({
        pathname: '/perps/market/ETH',
        search: '',
        state: {
          pendingOrderSymbol: 'ETH',
          pendingOrderFilledDescription: 'Long 0.33 ETH',
        },
      });
      const store = mockStore(createMockState(true));

      await renderPage(store);

      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
        key: 'perpsToastOrderFilled',
        description: 'Long 0.33 ETH',
      });
    });

    it('shows order filled toast without description when pendingOrderFilledDescription is absent', async () => {
      mockUseLocation.mockReturnValue({
        pathname: '/perps/market/ETH',
        search: '',
        state: {
          pendingOrderSymbol: 'ETH',
        },
      });
      const store = mockStore(createMockState(true));

      await renderPage(store);

      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
        key: 'perpsToastOrderFilled',
      });
    });

    it('does not show order filled toast when no matching position exists', async () => {
      mockUseLocation.mockReturnValue({
        pathname: '/perps/market/ETH',
        search: '',
        state: {
          pendingOrderSymbol: 'DOGE',
          pendingOrderFilledDescription: 'Long 100 DOGE',
        },
      });
      const store = mockStore(createMockState(true));

      await renderPage(store);

      expect(mockReplacePerpsToastByKey).not.toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'perpsToastOrderFilled',
        }),
      );
    });

    it('does not show order filled toast when pendingOrderSymbol is absent', async () => {
      mockUseLocation.mockReturnValue({
        pathname: '/perps/market/ETH',
        search: '',
        state: { someOtherKey: 'value' },
      });
      const store = mockStore(createMockState(true));

      await renderPage(store);

      expect(mockReplacePerpsToastByKey).not.toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'perpsToastOrderFilled',
        }),
      );
    });

    it('does not show order filled toast when pendingOrderSymbol is not a string', async () => {
      mockUseLocation.mockReturnValue({
        pathname: '/perps/market/ETH',
        search: '',
        state: {
          pendingOrderSymbol: 123,
        },
      });
      const store = mockStore(createMockState(true));

      await renderPage(store);

      expect(mockReplacePerpsToastByKey).not.toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'perpsToastOrderFilled',
        }),
      );
    });

    it('does not show order filled toast when route state is null', async () => {
      mockUseLocation.mockReturnValue({
        pathname: '/perps/market/ETH',
        search: '',
        state: null,
      });
      const store = mockStore(createMockState(true));

      await renderPage(store);

      expect(mockReplacePerpsToastByKey).not.toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'perpsToastOrderFilled',
        }),
      );
    });

    it('shows handed-off perps toast and clears route state', async () => {
      mockUseLocation.mockReturnValue({
        pathname: '/perps/market/ETH',
        search: '',
        state: {
          perpsToastKey: 'perpsToastOrderPlaced',
          perpsToastDescription: 'Long 0.5 ETH',
        },
      });
      const store = mockStore(createMockState(true));

      await renderPage(store);

      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
        key: 'perpsToastOrderPlaced',
        description: 'Long 0.5 ETH',
      });
      expect(mockUseNavigate).toHaveBeenCalledWith('/perps/market/ETH', {
        replace: true,
        state: undefined,
      });
    });

    it('displays market symbol and price', async () => {
      const store = mockStore(createMockState(true));

      const { getByTestId } = await renderPage(store);

      expect(getByTestId('perps-market-detail-price')).toBeInTheDocument();
      expect(getByTestId('perps-market-detail-name')).toHaveTextContent(
        'Ethereum',
      );
      expect(getByTestId('perps-market-detail-pair')).toHaveTextContent(
        'ETH-USDC perp',
      );
    });

    describe('sticky header price crossfade', () => {
      let harness: ReturnType<typeof installHeaderObserverHarness>;

      beforeEach(() => {
        harness = installHeaderObserverHarness();
      });

      afterEach(() => {
        harness.restore();
      });

      it('shows the market pair subtitle while the large price row is visible', async () => {
        const store = mockStore(createMockState(true));

        const { getByTestId } = await renderPage(store);

        expect(getByTestId('perps-market-detail-pair-layer')).toHaveAttribute(
          'aria-hidden',
          'false',
        );
        expect(
          getByTestId('perps-market-detail-header-price-layer'),
        ).toHaveAttribute('aria-hidden', 'true');
      });

      it('crossfades the subtitle to compact price when the large price row scrolls away', async () => {
        const store = mockStore(createMockState(true));
        const { getByTestId } = await renderPage(store);

        harness.setPriceRowVisible(false);

        expect(getByTestId('perps-market-detail-pair-layer')).toHaveAttribute(
          'aria-hidden',
          'true',
        );
        expect(
          getByTestId('perps-market-detail-header-price-layer'),
        ).toHaveAttribute('aria-hidden', 'false');
        // The compact header mirrors the large row it replaces.
        expect(
          getByTestId('perps-market-detail-header-price'),
        ).toHaveTextContent(
          getByTestId('perps-market-detail-price').textContent as string,
        );
        expect(
          getByTestId('perps-market-detail-header-change'),
        ).toHaveTextContent(
          getByTestId('perps-market-detail-change').textContent as string,
        );
      });

      it('restores the subtitle when the large price row scrolls back into view', async () => {
        const store = mockStore(createMockState(true));
        const { getByTestId } = await renderPage(store);

        harness.setPriceRowVisible(false);
        harness.setPriceRowVisible(true);

        expect(getByTestId('perps-market-detail-pair-layer')).toHaveAttribute(
          'aria-hidden',
          'false',
        );
        expect(
          getByTestId('perps-market-detail-header-price-layer'),
        ).toHaveAttribute('aria-hidden', 'true');
      });

      it('observes the large price row inside the page scroll container', async () => {
        const store = mockStore(createMockState(true));
        const { getByTestId } = await renderPage(store);

        const observer = harness.latestIntersectionObserver();

        expect(observer.root).toBe(
          getByTestId('parent-selector-perps-market-detail'),
        );
        expect(observer.observed).toContain(
          getByTestId('perps-market-detail-summary'),
        );
      });

      it('offsets the crossfade threshold by the sticky header border box height', async () => {
        const store = mockStore(createMockState(true));
        await renderPage(store);

        expect(harness.latestIntersectionObserver().rootMargin).toBe('0px');

        harness.resizeHeader({ borderBoxBlockSize: 72 });

        expect(harness.latestIntersectionObserver().rootMargin).toBe(
          '-72px 0px 0px 0px',
        );
      });

      it('falls back to the measured bounding rect when borderBoxSize is unavailable', async () => {
        const store = mockStore(createMockState(true));
        const { getByTestId } = await renderPage(store);

        jest
          .spyOn(
            getByTestId('perps-market-detail-back-button')
              .parentElement as HTMLElement,
            'getBoundingClientRect',
          )
          .mockReturnValue({ height: 56 } as DOMRect);

        harness.resizeHeader({});

        expect(harness.latestIntersectionObserver().rootMargin).toBe(
          '-56px 0px 0px 0px',
        );
      });
    });

    it('displays the market max leverage pill in the header', async () => {
      const store = mockStore(createMockState(true));

      const { getByTestId } = await renderPage(store);

      expect(getByTestId('perps-market-max-leverage')).toHaveTextContent('20x');
    });

    it('omits the market max leverage pill when max leverage is unavailable', async () => {
      mockLiveMarketData.mockReturnValue({
        markets: [
          {
            ...mockCryptoMarkets[1],
            maxLeverage: '',
          },
        ],
        isInitialLoading: false,
      });
      const store = mockStore(createMockState(true));

      await renderPage(store);

      expect(
        screen.queryByTestId('perps-market-max-leverage'),
      ).not.toBeInTheDocument();
    });

    it('renders market detail page for BTC', async () => {
      mockUseParams.mockReturnValue({ symbol: 'BTC' });
      const store = mockStore(createMockState(true));

      const { getByTestId } = await renderPage(store);

      expect(
        getByTestId('parent-selector-perps-market-detail'),
      ).toBeInTheDocument();
      expect(getByTestId('perps-market-detail-name')).toHaveTextContent(
        'Bitcoin',
      );
      expect(getByTestId('perps-market-detail-pair')).toHaveTextContent(
        'BTC-USDC perp',
      );
    });

    it('shows the ticker instead of the full name in the header when the full asset names flag is disabled', async () => {
      mockUseParams.mockReturnValue({ symbol: 'BTC' });
      const state = createMockState(true);
      state.metamask.remoteFeatureFlags.perpsShowFullAssetNames = {
        enabled: false,
        minimumVersion: '99.99.99',
      };
      const store = mockStore(state);

      const { getByTestId } = await renderPage(store);

      expect(getByTestId('perps-market-detail-name')).toHaveTextContent('BTC');
      expect(getByTestId('perps-market-detail-name')).not.toHaveTextContent(
        'Bitcoin',
      );
    });

    it('navigates to the market list when the header chevron is clicked', async () => {
      const store = mockStore(createMockState(true));

      const { getByTestId } = await renderPage(store);

      getByTestId('perps-market-detail-market-list-button').click();

      expect(mockUseNavigate).toHaveBeenCalledWith(PERPS_MARKET_LIST_ROUTE);
    });

    it('displays back button', async () => {
      const store = mockStore(createMockState(true));

      const { getByTestId } = await renderPage(store);

      expect(
        getByTestId('perps-market-detail-back-button'),
      ).toBeInTheDocument();
    });

    it('navigates back in history when back button is clicked', async () => {
      const originalLength = window.history.length;
      Object.defineProperty(window.history, 'length', {
        value: 2,
        configurable: true,
      });

      const store = mockStore(createMockState(true));

      const { getByTestId } = await renderPage(store);

      const backButton = getByTestId('perps-market-detail-back-button');
      backButton.click();

      expect(mockUseNavigate).toHaveBeenCalledWith(PREVIOUS_ROUTE);

      Object.defineProperty(window.history, 'length', {
        value: originalLength,
        configurable: true,
      });
    });

    it('falls back to Perps tab when history is empty', async () => {
      const originalLength = window.history.length;
      Object.defineProperty(window.history, 'length', {
        value: 1,
        configurable: true,
      });

      const store = mockStore(createMockState(true));

      const { getByTestId } = await renderPage(store);

      const backButton = getByTestId('perps-market-detail-back-button');
      backButton.click();

      expect(mockUseNavigate).toHaveBeenCalledWith(PERPS_HOME_PAGE_ROUTE, {
        replace: true,
      });

      Object.defineProperty(window.history, 'length', {
        value: originalLength,
        configurable: true,
      });
    });

    it('uses market 24h change as fallback when no live percent update exists', async () => {
      const store = mockStore(createMockState(true));

      const { getByTestId } = await renderPage(store);

      expect(getByTestId('perps-market-detail-change')).toHaveTextContent(
        '+2.56%',
      );
    });

    it('uses live percentChange24h when the price stream provides it', async () => {
      const store = mockStore(createMockState(true));
      const { getByTestId } = await renderPage(store);

      await waitFor(() => {
        expect(mockPriceSubscribe).toHaveBeenCalled();
      });

      act(() => {
        latestPriceSubscriber?.([
          {
            symbol: 'ETH',
            percentChange24h: '+9.99%',
          },
        ]);
      });

      await waitFor(() => {
        expect(getByTestId('perps-market-detail-change')).toHaveTextContent(
          '+9.99%',
        );
      });
    });

    it('appends % to live percentChange24h when the stream omits it', async () => {
      const store = mockStore(createMockState(true));
      const { getByTestId } = await renderPage(store);

      await waitFor(() => {
        expect(mockPriceSubscribe).toHaveBeenCalled();
      });

      act(() => {
        latestPriceSubscriber?.([
          {
            symbol: 'ETH',
            percentChange24h: '+9.99',
          },
        ]);
      });

      await waitFor(() => {
        expect(getByTestId('perps-market-detail-change')).toHaveTextContent(
          '+9.99%',
        );
      });
    });

    it('displays candlestick chart', async () => {
      const store = mockStore(createMockState(true));

      const { getByTestId } = await renderPage(store);

      expect(getByTestId('perps-market-detail-chart')).toBeInTheDocument();
      expect(getByTestId('perps-candlestick-chart')).toBeInTheDocument();
    });

    it('restores and updates the visible candle count', async () => {
      const state = createMockState(true);
      (state.metamask as Record<string, unknown>).visibleCandleCount = 60;
      const { getByTestId } = await renderPage(mockStore(state));

      const chart = getByTestId('perps-candlestick-chart');
      expect(chart).toHaveAttribute('data-visible-candle-count', '60');
      fireEvent.click(chart);

      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'PerpsController:setVisibleCandleCount',
        [75],
      );
    });

    it('passes a Liq price line to the chart when position has a liquidationPrice', async () => {
      // ETH mock position has liquidationPrice: '2400.00'
      mockLivePositions.mockReturnValue({
        positions: mockPositions,
        isInitialLoading: false,
      });
      const store = mockStore(createMockState(true));

      const { getByTestId } = await renderPage(store);

      const chart = getByTestId('perps-candlestick-chart');
      const priceLines = JSON.parse(
        chart.getAttribute('data-price-lines') ?? '[]',
      ) as { label: string; price: number }[];

      const liqLine = priceLines.find((l) => l.label === 'Liq');
      expect(liqLine).toBeDefined();
      expect(liqLine?.price).toBe(2400);
    });

    it('omits the Liq price line from the chart when position liquidationPrice is null', async () => {
      mockLivePositions.mockReturnValue({
        positions: [{ ...mockPositions[0], liquidationPrice: null }],
        isInitialLoading: false,
      });
      const store = mockStore(createMockState(true));

      const { getByTestId } = await renderPage(store);

      const chart = getByTestId('perps-candlestick-chart');
      const priceLines = JSON.parse(
        chart.getAttribute('data-price-lines') ?? '[]',
      ) as { label: string }[];

      expect(priceLines.find((l) => l.label === 'Liq')).toBeUndefined();
    });

    it('displays a fallback when the position liquidationPrice is not positive', async () => {
      mockLivePositions.mockReturnValue({
        positions: [{ ...mockPositions[0], liquidationPrice: '-1' }],
        isInitialLoading: false,
      });
      const store = mockStore(createMockState(true));

      const { getByTestId } = await renderPage(store);

      expect(getByTestId('perps-position-liquidation-value')).toHaveTextContent(
        PERPS_LIQUIDATION_PRICE_FALLBACK,
      );
    });

    it('displays favorite button', async () => {
      const store = mockStore(createMockState(true));

      const { getByTestId } = await renderPage(store);

      expect(
        getByTestId('perps-market-detail-favorite-button'),
      ).toBeInTheDocument();
    });

    it('renders HIP-3 stock market (TSLA)', async () => {
      mockUseParams.mockReturnValue({ symbol: 'xyz:TSLA' });
      const store = mockStore(createMockState(true));

      const { getByTestId } = await renderPage(store);

      expect(
        getByTestId('parent-selector-perps-market-detail'),
      ).toBeInTheDocument();
      // Should display the full name and the ticker-collateral pair (stripped display name)
      expect(getByTestId('perps-market-detail-name')).toHaveTextContent(
        'Tesla',
      );
      expect(getByTestId('perps-market-detail-pair')).toHaveTextContent(
        'TSLA-USDC perp',
      );
    });

    it('displays position section when user has a position', async () => {
      const store = mockStore(createMockState(true));

      const { getByText } = await renderPage(store);

      // ETH has a mock position
      expect(getByText(messages.perpsPosition.message)).toBeInTheDocument();
    });

    it('displays position P&L', async () => {
      const store = mockStore(createMockState(true));

      const { getByText } = await renderPage(store);

      // Check for P&L label
      expect(getByText(messages.perpsPnl.message)).toBeInTheDocument();
    });

    it('displays position details section', async () => {
      const store = mockStore(createMockState(true));

      const { getByText, getAllByText } = await renderPage(store);

      expect(getByText(messages.perpsDetails.message)).toBeInTheDocument();
      expect(getByText(messages.perpsDirection.message)).toBeInTheDocument();
      expect(getByText(messages.perpsEntryPrice.message)).toBeInTheDocument();
      // 'Liquidation price' appears in both the Details section and the
      // Edit Margin expandable, so use getAllByText
      expect(
        getAllByText(messages.perpsLiquidationPrice.message).length,
      ).toBeGreaterThanOrEqual(1);
    });

    it('displays leverage value in position details', () => {
      const store = mockStore(createMockState(true));

      const { getByTestId, getByText } = renderWithProvider(
        <PerpsMarketDetailPage />,
        store,
      );

      expect(getByTestId('perps-position-leverage')).toBeInTheDocument();
      expect(
        getByText(new RegExp(`${messages.perpsLong.message} 3x`, 'u')),
      ).toBeInTheDocument();
    });

    it('displays stats section', async () => {
      const store = mockStore(createMockState(true));

      const { getByText } = await renderPage(store);

      expect(getByText(messages.perpsStats.message)).toBeInTheDocument();
      expect(getByText(messages.perps24hVolume.message)).toBeInTheDocument();
    });

    it('displays the About section between Stats and Recent Activity', async () => {
      mockLiveMarketData.mockReturnValue({
        markets: mockCryptoMarkets.map((market) =>
          market.symbol === 'ETH'
            ? { ...market, description: 'Ethereum market description.' }
            : market,
        ),
        isInitialLoading: false,
      });

      const store = mockStore(createMockState(true));
      const { getByTestId, getByText } = await renderPage(store);

      const statsHeader = getByTestId('perps-stats-section-header');
      const aboutSection = getByTestId('perps-market-about-section');
      const recentActivityHeader = getByText(
        messages.perpsRecentActivity.message,
      );

      expect(statsHeader.compareDocumentPosition(aboutSection)).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
      expect(aboutSection.compareDocumentPosition(recentActivityHeader)).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
      expect(mockUsePerpsMarketAboutTracking).toHaveBeenCalledWith(
        expect.objectContaining({
          symbol: 'ETH',
          description: 'Ethereum market description.',
          isPageRendered: true,
        }),
      );
    });

    it('reattaches the about view observer when navigating between markets with descriptions', async () => {
      mockLiveMarketData.mockReturnValue({
        markets: mockCryptoMarkets.map((market) =>
          market.symbol === 'ETH' || market.symbol === 'BTC'
            ? { ...market, description: `${market.symbol} market description.` }
            : market,
        ),
        isInitialLoading: false,
      });
      const { rerender } = await renderPage(mockStore(createMockState(true)));
      const initialNode = mockAboutRef.mock.calls.findLast(
        ([node]) => node instanceof HTMLElement,
      )?.[0];

      expect(initialNode).toBeInstanceOf(HTMLElement);

      mockAboutRef.mockClear();
      mockUseParams.mockReturnValue({ symbol: 'BTC' });
      await act(async () => {
        rerender(<PerpsMarketDetailPage />);
      });

      expect(mockAboutRef).toHaveBeenCalledWith(null);
      const nextNode = mockAboutRef.mock.calls.findLast(
        ([node]) => node instanceof HTMLElement,
      )?.[0];
      expect(nextNode).toBeInstanceOf(HTMLElement);
      expect(nextNode).not.toBe(initialNode);
    });

    it('does not render the About section without a description', async () => {
      const store = mockStore(createMockState(true));

      const { queryByTestId } = await renderPage(store);

      expect(
        queryByTestId('perps-market-about-section'),
      ).not.toBeInTheDocument();
    });

    it('displays recent activity section', async () => {
      const store = mockStore(createMockState(true));

      const { getByText } = await renderPage(store);

      expect(
        getByText(messages.perpsRecentActivity.message),
      ).toBeInTheDocument();
    });

    it('does not show View All button when there are no fills', () => {
      const store = mockStore(createMockState(true));

      renderWithProvider(<PerpsMarketDetailPage />, store);

      expect(
        screen.queryByTestId('perps-market-detail-view-all-activity'),
      ).not.toBeInTheDocument();
    });

    it('shows View All button when there are fills and navigates to activity page', () => {
      mockUsePerpsMarketFills.mockReturnValue({
        fills: [
          {
            orderId: 'fill-1',
            symbol: 'ETH',
            side: 'buy',
            size: '1.0',
            price: '2500.00',
            pnl: '0',
            direction: 'Open Long',
            fee: '0.50',
            feeToken: 'USDC',
            timestamp: Date.now(),
          },
        ],
        isInitialLoading: false,
      });
      const store = mockStore(createMockState(true));

      renderWithProvider(<PerpsMarketDetailPage />, store);

      const viewAllButton = screen.getByTestId(
        'perps-market-detail-view-all-activity',
      );
      expect(viewAllButton).toBeInTheDocument();

      fireEvent.click(viewAllButton);
      expect(mockUseNavigate).toHaveBeenCalledWith(PERPS_ACTIVITY_ROUTE);
    });

    it('displays learn section', async () => {
      const store = mockStore(createMockState(true));

      const { getByText } = await renderPage(store);

      expect(getByText(messages.perpsLearnBasics.message)).toBeInTheDocument();
    });

    it('opens Modify menu with Add exposure, Reduce exposure, and Reverse position when Modify button is clicked', async () => {
      const store = mockStore(createMockState(true));

      await renderPage(store);

      fireEvent.click(screen.getByTestId('perps-modify-cta-button'));

      const modifyMenu = screen.getByTestId('perps-modify-menu');
      expect(modifyMenu).toBeInTheDocument();
      expect(modifyMenu.parentElement).toBe(document.body);
      expect(
        screen.getByTestId('perps-modify-menu-add-exposure'),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId('perps-modify-menu-reduce-exposure'),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId('perps-modify-menu-reverse-position'),
      ).toBeInTheDocument();
      expect(
        screen.getByText(messages.perpsAddExposure.message),
      ).toBeInTheDocument();
      expect(
        screen.getByText(messages.perpsReduceExposure.message),
      ).toBeInTheDocument();
    });

    it('opens Margin menu with Add margin and Remove margin when Margin card is clicked', async () => {
      const store = mockStore(createMockState(true));

      await renderPage(store);

      fireEvent.click(screen.getByTestId('perps-margin-card'));
      const marginMenu = screen.getByTestId('perps-margin-menu');
      expect(marginMenu).toBeInTheDocument();
      expect(marginMenu.parentElement).toBe(document.body);
      expect(mockPerpsTrack).toHaveBeenCalledWith(
        MetaMetricsEventName.PerpsUiInteraction,
        expect.objectContaining({
          interaction_type: 'button_clicked',
          button_clicked: 'margin',
          button_location: 'asset_details',
        }),
      );
      mockPerpsTrack.mock.calls.forEach(([, properties]) => {
        expect(properties).not.toHaveProperty('button_type');
      });
      expect(
        screen.getByText(messages.perpsAddMargin.message),
      ).toBeInTheDocument();
      expect(
        screen.getByText(messages.perpsRemoveMargin.message),
      ).toBeInTheDocument();
    });

    it('opens Close position modal when Close button is clicked', async () => {
      const store = mockStore(createMockState(true));

      await renderPage(store);

      fireEvent.click(screen.getByTestId('perps-close-cta-button'));
      expect(
        screen.getByTestId('perps-close-position-modal'),
      ).toBeInTheDocument();
      expect(
        screen.getByText(messages.perpsAvailableToClose.message),
      ).toBeInTheDocument();
    });

    it('navigates to order entry in modify mode when Add exposure is clicked', async () => {
      const store = mockStore(createMockState(true));

      await renderPage(store);

      fireEvent.click(screen.getByTestId('perps-modify-cta-button'));
      fireEvent.click(screen.getByTestId('perps-modify-menu-add-exposure'));

      expect(mockUseNavigate).toHaveBeenCalledWith(
        expect.stringContaining('/perps/trade/ETH'),
      );
      expect(mockUseNavigate).toHaveBeenCalledWith(
        expect.stringContaining('mode=modify'),
      );
      expect(mockUseNavigate).toHaveBeenCalledWith(
        expect.stringContaining('direction=long'),
      );
    });

    it('shows cross-margin toast and does not navigate when Add exposure is clicked on a cross-margin position', async () => {
      const crossPosition = {
        ...mockPositions[0],
        leverage: { type: 'cross' as const, value: 5 },
      };
      mockLivePositions.mockReturnValue({
        positions: [crossPosition, ...mockPositions.slice(1)],
        isInitialLoading: false,
      });
      const store = mockStore(createMockState(true));

      await renderPage(store);

      fireEvent.click(screen.getByTestId('perps-modify-cta-button'));
      fireEvent.click(screen.getByTestId('perps-modify-menu-add-exposure'));

      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
        key: 'perpsCrossMarginNotSupportedTitle',
        description: messages.perpsCrossMarginNotSupportedDescription.message,
      });
      expect(mockUseNavigate).not.toHaveBeenCalledWith(
        expect.stringContaining('mode=modify'),
      );
    });

    it('opens Close position modal when Reduce exposure is clicked', async () => {
      const store = mockStore(createMockState(true));

      await renderPage(store);

      fireEvent.click(screen.getByTestId('perps-modify-cta-button'));
      fireEvent.click(screen.getByTestId('perps-modify-menu-reduce-exposure'));

      expect(
        screen.getByTestId('perps-close-position-modal'),
      ).toBeInTheDocument();
    });

    it('opens Reverse position modal when Reverse position is clicked in Modify menu', async () => {
      const store = mockStore(createMockState(true));

      await renderPage(store);

      fireEvent.click(screen.getByTestId('perps-modify-cta-button'));

      expect(
        screen.getByTestId('perps-modify-menu-reverse-position'),
      ).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('perps-modify-menu-reverse-position'));

      expect(
        screen.getByTestId('perps-reverse-position-modal'),
      ).toBeInTheDocument();
    });

    it('opens Add margin modal from Margin menu', async () => {
      const store = mockStore(createMockState(true));

      await renderPage(store);

      fireEvent.click(screen.getByTestId('perps-margin-card'));
      fireEvent.click(screen.getByTestId('perps-margin-menu-add'));

      expect(screen.getByTestId('perps-add-margin-modal')).toBeInTheDocument();
    });

    it('opens Remove margin modal from Margin menu', async () => {
      const store = mockStore(createMockState(true));

      await renderPage(store);

      fireEvent.click(screen.getByTestId('perps-margin-card'));
      fireEvent.click(screen.getByTestId('perps-margin-menu-remove'));

      expect(
        screen.getByTestId('perps-decrease-margin-modal'),
      ).toBeInTheDocument();
    });

    it('updates the selected candle period from the More menu', async () => {
      const store = mockStore(createMockState(true));

      await renderPage(store);

      fireEvent.click(screen.getByTestId('perps-candle-period-more'));

      expect(
        screen.getByTestId('perps-candle-period-modal'),
      ).toBeInTheDocument();
      expect(
        screen.getByText(messages.perpsCandleIntervals.message),
      ).toBeInTheDocument();
      expect(
        screen.getByText(messages.perpsCandlePeriodMinutes.message),
      ).toBeInTheDocument();
      expect(
        screen.getByText(messages.perpsCandlePeriodHours.message),
      ).toBeInTheDocument();
      expect(
        screen.getByText(messages.perpsCandlePeriodDays.message),
      ).toBeInTheDocument();

      const morePeriodOption = screen.getByTestId(
        'perps-candle-period-modal-30m',
      );
      expect(morePeriodOption).toBeInTheDocument();

      fireEvent.click(morePeriodOption);

      expect(screen.getByText('30min')).toBeInTheDocument();
      expect(
        screen.queryByTestId('perps-candle-period-modal'),
      ).not.toBeInTheDocument();
    });

    it('does not mark 1min as selected after selecting 1M from the modal', async () => {
      const store = mockStore(createMockState(true));

      await renderPage(store);

      fireEvent.click(screen.getByTestId('perps-candle-period-more'));
      fireEvent.click(screen.getByTestId('perps-candle-period-modal-1M'));

      expect(screen.getByText('1m')).toBeInTheDocument();
      expect(screen.getByTestId('perps-candle-period-more')).toHaveClass(
        'bg-muted',
      );
      expect(screen.getByTestId('perps-candle-period-1m')).not.toHaveClass(
        'bg-muted',
      );
    });

    it('restores persisted candle period from preferences on mount', async () => {
      const state = createMockState(true);
      const store = mockStore({
        ...state,
        metamask: {
          ...state.metamask,
          preferences: {
            ...state.metamask.preferences,
            perpsSelectedCandlePeriod: '15m',
          },
        },
      });

      await renderPage(store);

      expect(screen.getByTestId('perps-candle-period-15m')).toHaveClass(
        'bg-muted',
      );
      expect(screen.getByTestId('perps-candle-period-5m')).not.toHaveClass(
        'bg-muted',
      );
    });

    it('restores a non-default persisted period and highlights More button', async () => {
      const state = createMockState(true);
      const store = mockStore({
        ...state,
        metamask: {
          ...state.metamask,
          preferences: {
            ...state.metamask.preferences,
            perpsSelectedCandlePeriod: '1h',
          },
        },
      });

      await renderPage(store);

      expect(screen.getByTestId('perps-candle-period-more')).toHaveClass(
        'bg-muted',
      );
      expect(screen.getByTestId('perps-candle-period-5m')).not.toHaveClass(
        'bg-muted',
      );
    });

    it('defaults to 5min when persisted candle period is invalid', async () => {
      const state = createMockState(true);
      const store = mockStore({
        ...state,
        metamask: {
          ...state.metamask,
          preferences: {
            ...state.metamask.preferences,
            perpsSelectedCandlePeriod: 'invalid-period',
          },
        },
      });

      await renderPage(store);

      expect(screen.getByTestId('perps-candle-period-5m')).toHaveClass(
        'bg-muted',
      );
    });

    it('defaults to 5min when perpsSelectedCandlePeriod is not set', async () => {
      const store = mockStore(createMockState(true));

      await renderPage(store);

      expect(screen.getByTestId('perps-candle-period-5m')).toHaveClass(
        'bg-muted',
      );
    });

    it('persists candle period selection via setPreference background call', async () => {
      const store = mockStore(createMockState(true));

      await renderPage(store);

      fireEvent.click(screen.getByTestId('perps-candle-period-more'));
      fireEvent.click(screen.getByTestId('perps-candle-period-modal-30m'));

      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'PreferencesController:setPreference',
        ['perpsSelectedCandlePeriod', '30m'],
      );
    });

    it('persists candle period when selecting a default period button', async () => {
      const store = mockStore(createMockState(true));

      await renderPage(store);

      fireEvent.click(screen.getByTestId('perps-candle-period-15m'));

      expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
        'PreferencesController:setPreference',
        ['perpsSelectedCandlePeriod', '15m'],
      );
    });

    it('updates chart even if preference save fails', async () => {
      mockSubmitRequestToBackground.mockImplementation((method: string) => {
        if (method === 'PreferencesController:setPreference') {
          return Promise.reject(new Error('save failed'));
        }
        return Promise.resolve({ success: true });
      });
      const store = mockStore(createMockState(true));

      await renderPage(store);

      fireEvent.click(screen.getByTestId('perps-candle-period-more'));
      fireEvent.click(screen.getByTestId('perps-candle-period-modal-30m'));

      expect(screen.getByText('30min')).toBeInTheDocument();
    });

    it('closes the candle period modal when the close button is clicked', async () => {
      const store = mockStore(createMockState(true));

      await renderPage(store);

      fireEvent.click(screen.getByTestId('perps-candle-period-more'));
      fireEvent.click(screen.getByLabelText(messages.close.message));

      expect(
        screen.queryByTestId('perps-candle-period-modal'),
      ).not.toBeInTheDocument();
    });

    it('displays Close Long button text for long position', async () => {
      const store = mockStore(createMockState(true));

      await renderPage(store);

      expect(
        screen.getByText(messages.perpsCloseLong.message),
      ).toBeInTheDocument();
    });

    it('displays Close Short button text for short position', async () => {
      mockUseParams.mockReturnValue({ symbol: 'BTC' });
      const store = mockStore(createMockState(true));

      await renderPage(store);

      expect(
        screen.getByText(messages.perpsCloseShort.message),
      ).toBeInTheDocument();
    });

    it('shows short-specific descriptions in Modify menu for short position', async () => {
      mockUseParams.mockReturnValue({ symbol: 'BTC' });
      const store = mockStore(createMockState(true));

      await renderPage(store);

      fireEvent.click(screen.getByTestId('perps-modify-cta-button'));

      expect(
        screen.getByText(messages.perpsAddExposureDescriptionShort.message),
      ).toBeInTheDocument();
      expect(
        screen.getByText(messages.perpsReduceExposureDescriptionShort.message),
      ).toBeInTheDocument();
    });

    it('displays disclaimer text', async () => {
      const store = mockStore(createMockState(true));

      await renderPage(store);

      expect(
        screen.getByText(messages.perpsDisclaimer.message),
      ).toBeInTheDocument();
    });

    it('disables TP/SL and close controls while positions are a seeded snapshot', async () => {
      mockLivePositions.mockReturnValue({
        positions: mockPositions,
        isInitialLoading: false,
        isSeeded: true,
      });
      const store = mockStore(createMockState(true));

      await renderPage(store);

      expect(screen.getByTestId('perps-close-cta-button')).toBeDisabled();
      expect(screen.getByTestId('perps-modify-cta-button')).toBeDisabled();
      const autoCloseRow = screen.getByTestId('perps-auto-close-row');
      expect(autoCloseRow).toHaveAttribute('aria-disabled', 'true');
      fireEvent.click(autoCloseRow);
      expect(
        screen.queryByText(messages.perpsTakeProfit.message),
      ).not.toBeInTheDocument();
    });

    it('opens TP/SL modal when Auto Close row is clicked', async () => {
      const store = mockStore(createMockState(true));

      await renderPage(store);

      fireEvent.click(screen.getByTestId('perps-auto-close-row'));
      expect(
        screen.getByText(messages.perpsTakeProfit.message),
      ).toBeInTheDocument();
      expect(
        screen.getByText(messages.perpsStopLoss.message),
      ).toBeInTheDocument();
    });

    it('populates TP price from preset button for long position', async () => {
      const store = mockStore(createMockState(true));
      await renderPage(store);

      fireEvent.click(screen.getByText(messages.perpsAutoClose.message));

      // After expand, TP input is initialized to position's existing TP (3200.00)
      expect(screen.getByDisplayValue('3200.00')).toBeInTheDocument();

      // ETH is long, entry=2850, leverage=3.
      // RoE formula: targetPrice = 2850 * (1 + 25/(3*100)) = 2850 * 1.08333 = 3087.50
      // formatPerpsFiat/PRICE_RANGES_UNIVERSAL caps $1k-$10k range at 1 decimal
      // (5 sig digs) and strips the comma for input display → "3087.5".
      const presetButton = screen.getByText('+25%').closest('[class]');
      fireEvent.click(presetButton as HTMLElement);

      expect(screen.getByDisplayValue('3087.5')).toBeInTheDocument();
    });

    it('populates SL price from preset button for long position', async () => {
      const store = mockStore(createMockState(true));
      await renderPage(store);

      fireEvent.click(screen.getByText(messages.perpsAutoClose.message));

      // After expand, SL input is initialized to position's existing SL (2600.00)
      expect(screen.getByDisplayValue('2600.00')).toBeInTheDocument();

      // ETH is long, entry=2850, leverage=3.
      // RoE formula: targetPrice = 2850 * (1 - 25/(3*100)) = 2850 * 0.91667 = 2612.50
      // formatPerpsFiat/PRICE_RANGES_UNIVERSAL (1 decimal for $1k-$10k).
      const presetButton = screen.getByText('-25%').closest('[class]');
      fireEvent.click(presetButton as HTMLElement);

      expect(screen.getByDisplayValue('2612.5')).toBeInTheDocument();
    });

    it('populates TP price from preset button for short position', async () => {
      // BTC is short (size=-0.5), entry=45,000, leverage=15
      mockUseParams.mockReturnValue({ symbol: 'BTC' });
      const store = mockStore(createMockState(true));
      await renderPage(store);

      fireEvent.click(screen.getByText(messages.perpsAutoClose.message));

      // RoE formula (short TP): targetPrice = 45000 * (1 - 10/(15*100)) = 45000 * 0.99333 = 44700.00
      // formatPerpsFiat/PRICE_RANGES_UNIVERSAL (0 decimals for > $10k).
      const presetButton = screen.getByText('+10%').closest('[class]');
      fireEvent.click(presetButton as HTMLElement);

      expect(screen.getByDisplayValue('44700')).toBeInTheDocument();
    });

    it('populates SL price from preset button for short position', async () => {
      // BTC is short (size=-0.5), entry=45,000, leverage=15
      mockUseParams.mockReturnValue({ symbol: 'BTC' });
      const store = mockStore(createMockState(true));
      await renderPage(store);

      fireEvent.click(screen.getByText(messages.perpsAutoClose.message));

      // RoE formula (short SL): targetPrice = 45000 * (1 + 10/(15*100)) = 45000 * 1.00667 = 45300.00
      // formatPerpsFiat/PRICE_RANGES_UNIVERSAL (0 decimals for > $10k).
      const presetButton = screen.getByText('-10%').closest('[class]');
      fireEvent.click(presetButton as HTMLElement);

      expect(screen.getByDisplayValue('45300')).toBeInTheDocument();
    });

    it('shows TP/SL success toast without in-progress toast when saving', async () => {
      const store = mockStore(createMockState(true));
      await renderPage(store);

      fireEvent.click(screen.getByText(messages.perpsAutoClose.message));

      await act(async () => {
        fireEvent.click(screen.getByText(messages.perpsSaveChanges.message));
      });

      await waitFor(() => {
        expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
          'perpsUpdatePositionTPSL',
          [
            expect.objectContaining({
              symbol: 'ETH',
            }),
          ],
        );
      });

      expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
        key: 'perpsToastUpdateSuccess',
      });
      expect(mockReplacePerpsToastByKey).not.toHaveBeenCalledWith({
        key: 'perpsToastUpdateInProgress',
      });
    });

    it('shows TP/SL failure toast when saving fails', async () => {
      const consoleErrorSpy = jest
        .spyOn(console, 'error')
        .mockImplementation(() => undefined);
      mockSubmitRequestToBackground.mockImplementation((method: string) => {
        if (method === 'perpsUpdatePositionTPSL') {
          return Promise.resolve({
            success: false,
            error: 'TP/SL rejected',
          });
        }
        return Promise.resolve({ success: true });
      });

      const store = mockStore(createMockState(true));
      await renderPage(store);

      fireEvent.click(screen.getByText(messages.perpsAutoClose.message));

      await act(async () => {
        fireEvent.click(screen.getByText(messages.perpsSaveChanges.message));
      });

      await waitFor(() => {
        expect(mockReplacePerpsToastByKey).toHaveBeenCalledWith({
          key: 'perpsToastUpdateFailed',
          description: messages.perpsTpslUpdateFailed.message,
        });
      });

      expect(screen.queryByText('TP/SL rejected')).not.toBeInTheDocument();
      consoleErrorSpy.mockRestore();
    });
  });

  describe('when user has no position on the viewed market', () => {
    it('shows Long and Short trade buttons instead of Modify/Close', async () => {
      mockUseParams.mockReturnValue({ symbol: 'xyz:AAPL' });
      const store = mockStore(createMockState(true));

      await renderPage(store);

      expect(screen.getByTestId('perps-trade-cta-buttons')).toBeInTheDocument();
      expect(screen.getByTestId('perps-long-cta-button')).toBeInTheDocument();
      expect(screen.getByTestId('perps-short-cta-button')).toBeInTheDocument();
      expect(
        screen.queryByTestId('perps-modify-cta-button'),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByTestId('perps-close-cta-button'),
      ).not.toBeInTheDocument();
    });

    it('shows Long/Short buttons even when balance is zero', async () => {
      mockUseParams.mockReturnValue({ symbol: 'xyz:AAPL' });
      mockLiveAccount.mockReturnValue({
        account: {
          ...mockAccountState,
          spendableBalance: '0',
          withdrawableBalance: '0',
          totalBalance: '0',
        },
        isInitialLoading: false,
      });
      const store = mockStore(createMockState(true));

      await renderPage(store);

      expect(screen.getByTestId('perps-trade-cta-buttons')).toBeInTheDocument();
      expect(screen.getByTestId('perps-long-cta-button')).toBeInTheDocument();
      expect(screen.getByTestId('perps-short-cta-button')).toBeInTheDocument();
    });

    it('navigates to order entry when Long button is clicked', async () => {
      mockUseParams.mockReturnValue({ symbol: 'xyz:AAPL' });
      const store = mockStore(createMockState(true));

      await renderPage(store);

      fireEvent.click(screen.getByTestId('perps-long-cta-button'));

      expect(mockUseNavigate).toHaveBeenCalledWith(
        expect.stringMatching(/direction=long/u),
      );
      expect(mockUseNavigate).toHaveBeenCalledWith(
        expect.stringMatching(/mode=new/u),
      );
    });

    it('navigates to order entry when Short button is clicked', async () => {
      mockUseParams.mockReturnValue({ symbol: 'xyz:AAPL' });
      const store = mockStore(createMockState(true));

      await renderPage(store);

      fireEvent.click(screen.getByTestId('perps-short-cta-button'));

      expect(mockUseNavigate).toHaveBeenCalledWith(
        expect.stringMatching(/direction=short/u),
      );
      expect(mockUseNavigate).toHaveBeenCalledWith(
        expect.stringMatching(/mode=new/u),
      );
    });

    it('does not render position section', async () => {
      mockUseParams.mockReturnValue({ symbol: 'xyz:AAPL' });
      const store = mockStore(createMockState(true));

      await renderPage(store);

      expect(
        screen.queryByText(messages.perpsPosition.message),
      ).not.toBeInTheDocument();
    });

    it('keeps trade buttons disabled while account state is loading', async () => {
      mockUseParams.mockReturnValue({ symbol: 'xyz:AAPL' });
      mockLiveAccount.mockReturnValue({
        account: mockAccountState,
        isInitialLoading: true,
      });
      const store = mockStore(createMockState(true));

      await renderPage(store);

      expect(screen.getByTestId('perps-long-cta-button')).toBeDisabled();
      expect(screen.getByTestId('perps-short-cta-button')).toBeDisabled();
    });
  });

  describe('when market is not found', () => {
    it('renders error state for unknown market', async () => {
      mockUseParams.mockReturnValue({ symbol: 'UNKNOWN_MARKET_XYZ' });
      const store = mockStore(createMockState(true));

      const { getByText } = await renderPage(store);

      expect(
        getByText(messages.perpsMarketNotFound.message),
      ).toBeInTheDocument();
    });

    it('displays the unknown market symbol in error message', async () => {
      mockUseParams.mockReturnValue({ symbol: 'NONEXISTENT' });
      const store = mockStore(createMockState(true));

      const { getByText } = await renderPage(store);

      expect(
        getByText(/The market "NONEXISTENT" could not be found/u),
      ).toBeInTheDocument();
    });

    it('displays back button on error state', async () => {
      mockUseParams.mockReturnValue({ symbol: 'UNKNOWN' });
      const store = mockStore(createMockState(true));

      const { getByTestId } = await renderPage(store);

      expect(
        getByTestId('perps-market-detail-back-button'),
      ).toBeInTheDocument();
    });
  });

  describe('when perps feature is disabled', () => {
    it('redirects to home when perps is disabled', async () => {
      const store = mockStore(createMockState(false));

      await renderPage(store);

      expect(mockNavigateComponent).toHaveBeenCalledWith(
        expect.objectContaining({
          to: '/',
          replace: true,
        }),
      );
    });

    it('does not mark About as rendered when cached metadata exists but perps is unavailable', async () => {
      mockLiveMarketData.mockReturnValue({
        markets: mockCryptoMarkets.map((market) =>
          market.symbol === 'ETH'
            ? { ...market, description: 'Ethereum market description.' }
            : market,
        ),
        isInitialLoading: false,
      });

      await renderPage(mockStore(createMockState(false)));

      expect(mockNavigateComponent).toHaveBeenCalledWith(
        expect.objectContaining({
          to: '/',
          replace: true,
        }),
      );
      expect(mockUsePerpsMarketAboutTracking).toHaveBeenCalledWith(
        expect.objectContaining({
          description: 'Ethereum market description.',
          isPageRendered: false,
        }),
      );
      expect(
        screen.queryByTestId('perps-market-about-section'),
      ).not.toBeInTheDocument();
    });
  });

  describe('when no symbol is provided', () => {
    it('redirects to home when symbol is undefined', async () => {
      mockUseParams.mockReturnValue({ symbol: undefined });
      const store = mockStore(createMockState(true));

      await renderPage(store);

      expect(mockNavigateComponent).toHaveBeenCalledWith(
        expect.objectContaining({
          to: '/',
          replace: true,
        }),
      );
    });
  });

  describe('cancel order modal', () => {
    it('does not render cancel order modal before an order card is clicked', () => {
      const store = mockStore(createMockState(true));
      renderWithProvider(<PerpsMarketDetailPage />, store);

      expect(
        screen.queryByTestId('perps-cancel-order-modal'),
      ).not.toBeInTheDocument();
    });

    it('opens cancel order modal when an order card is clicked', () => {
      const store = mockStore(createMockState(true));
      renderWithProvider(<PerpsMarketDetailPage />, store);

      // ETH has order-001 (buy limit) in mockOrders
      const orderCard = screen.getByTestId('order-card-order-001');
      fireEvent.click(orderCard);

      expect(
        screen.getByTestId('perps-cancel-order-modal'),
      ).toBeInTheDocument();
    });

    it('displays "Cancel order" button inside the modal', () => {
      const store = mockStore(createMockState(true));
      renderWithProvider(<PerpsMarketDetailPage />, store);

      fireEvent.click(screen.getByTestId('order-card-order-001'));

      expect(
        screen.getByTestId('perps-cancel-order-button'),
      ).toBeInTheDocument();
    });

    it('closes the cancel order modal when the close button is pressed', () => {
      const store = mockStore(createMockState(true));
      renderWithProvider(<PerpsMarketDetailPage />, store);

      fireEvent.click(screen.getByTestId('order-card-order-001'));
      expect(
        screen.getByTestId('perps-cancel-order-modal'),
      ).toBeInTheDocument();

      // ModalHeader renders a close button with localized aria-label
      const closeButton = screen.getByLabelText(messages.close.message);
      fireEvent.click(closeButton);

      expect(
        screen.queryByTestId('perps-cancel-order-modal'),
      ).not.toBeInTheDocument();
    });

    it('submits perpsCancelOrder with the correct orderId and symbol', async () => {
      const store = mockStore(createMockState(true));
      renderWithProvider(<PerpsMarketDetailPage />, store);

      fireEvent.click(screen.getByTestId('order-card-order-001'));
      fireEvent.click(screen.getByTestId('perps-cancel-order-button'));

      await waitFor(() => {
        expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
          'perpsCancelOrder',
          [
            expect.objectContaining({
              orderId: 'order-001',
              symbol: 'ETH',
              trackingData: expect.objectContaining({
                entryPoint: 'homescreen_tab',
                discoverySource: 'market_list',
              }),
            }),
          ],
        );
      });
    });

    it('closes modal after successful cancel', async () => {
      mockSubmitRequestToBackground.mockResolvedValue({ success: true });
      const store = mockStore(createMockState(true));
      renderWithProvider(<PerpsMarketDetailPage />, store);

      fireEvent.click(screen.getByTestId('order-card-order-001'));
      expect(
        screen.getByTestId('perps-cancel-order-modal'),
      ).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('perps-cancel-order-button'));

      await waitFor(() => {
        expect(
          screen.queryByTestId('perps-cancel-order-modal'),
        ).not.toBeInTheDocument();
      });
    });
  });

  describe('geo-blocking', () => {
    it('shows geo-block modal when clicking Long while not eligible', async () => {
      mockUsePerpsEligibility.mockReturnValue({ isEligible: false });
      mockUseParams.mockReturnValue({ symbol: 'xyz:AAPL' });
      const store = mockStore(createMockState(true));
      await renderPage(store);

      const longButton = screen.getByTestId('perps-long-cta-button');
      fireEvent.click(longButton);

      await waitFor(() => {
        expect(screen.getByTestId('perps-geo-block-modal')).toBeInTheDocument();
      });
      expect(mockUseNavigate).not.toHaveBeenCalled();
    });

    it('shows geo-block modal when clicking Short while not eligible', async () => {
      mockUsePerpsEligibility.mockReturnValue({ isEligible: false });
      mockUseParams.mockReturnValue({ symbol: 'xyz:AAPL' });
      const store = mockStore(createMockState(true));
      await renderPage(store);

      const shortButton = screen.getByTestId('perps-short-cta-button');
      fireEvent.click(shortButton);

      await waitFor(() => {
        expect(screen.getByTestId('perps-geo-block-modal')).toBeInTheDocument();
      });
      expect(mockUseNavigate).not.toHaveBeenCalled();
    });

    it('shows geo-block modal when clicking Close while not eligible', async () => {
      mockUsePerpsEligibility.mockReturnValue({ isEligible: false });
      const store = mockStore(createMockState(true));
      await renderPage(store);

      const closeButton = screen.getByTestId('perps-close-cta-button');
      fireEvent.click(closeButton);

      await waitFor(() => {
        expect(screen.getByTestId('perps-geo-block-modal')).toBeInTheDocument();
      });
    });

    it('shows geo-block modal when clicking Modify while not eligible', async () => {
      mockUsePerpsEligibility.mockReturnValue({ isEligible: false });
      const store = mockStore(createMockState(true));
      await renderPage(store);

      const modifyButton = screen.getByTestId('perps-modify-cta-button');
      fireEvent.click(modifyButton);

      await waitFor(() => {
        expect(screen.getByTestId('perps-geo-block-modal')).toBeInTheDocument();
      });
    });
  });

  describe('orders section spacing (TAT-3264)', () => {
    it('renders the orders section header with the same top spacing token as the stats section header', () => {
      const store = mockStore(createMockState(true));
      renderWithProvider(<PerpsMarketDetailPage />, store);

      const ordersHeader = screen.getByTestId('perps-orders-section-header');
      const statsHeader = screen.getByTestId('perps-stats-section-header');

      // Both adjacent section headers must use the page's section-spacing token
      // (paddingTop={4} → 16px → `pt-4`). Before the fix the orders header had no
      // paddingTop, so it sat flush against the preceding block.
      expect(ordersHeader).toHaveClass('pt-4');
      expect(statsHeader).toHaveClass('pt-4');
    });

    it('does not render the orders section when there are no open orders (empty-state, no regression)', () => {
      const savedOrders = mockOrders.splice(0, mockOrders.length);
      mockLivePositions.mockReturnValue({
        positions: [],
        isInitialLoading: false,
      });
      try {
        const store = mockStore(createMockState(true));
        renderWithProvider(<PerpsMarketDetailPage />, store);

        expect(
          screen.queryByTestId('perps-orders-section-header'),
        ).not.toBeInTheDocument();
        // The rest of the page still renders correctly.
        expect(
          screen.getByTestId('perps-stats-section-header'),
        ).toBeInTheDocument();
      } finally {
        mockOrders.push(...savedOrders);
      }
    });
  });

  describe('oracle price display (perps-controller 26.0.0+)', () => {
    it('renders livePrice.oraclePrice rather than livePrice.markPrice', () => {
      const store = mockStore(createMockState(true));
      renderWithProvider(<PerpsMarketDetailPage />, store);

      act(() => {
        latestPriceSubscriber?.([
          {
            symbol: 'ETH',
            price: '45100',
            timestamp: Date.now(),
            markPrice: '45200',
            oraclePrice: '44987',
            percentChange24h: '1.25',
          },
        ]);
      });

      const oracleRow = screen.getByTestId('perps-market-detail-oracle-price');
      expect(oracleRow).toHaveTextContent('$44,987');
      expect(oracleRow).not.toHaveTextContent('$45,200');
    });

    it('uses livePrice.oraclePrice rather than livePrice.markPrice for ClosePositionModal deviation checks', async () => {
      const user = userEvent.setup();
      const state = createMockState(true);
      const store = mockStore({
        ...state,
        metamask: {
          ...state.metamask,
          remoteFeatureFlags: {
            ...state.metamask.remoteFeatureFlags,
            perpsClosePositionLimitOrderEnabled: true,
          },
        },
      });
      await renderPage(store);

      act(() => {
        latestPriceSubscriber?.([
          {
            symbol: 'ETH',
            price: '3000',
            timestamp: Date.now(),
            // Mark matches the entered limit (3000), while oracle is far away
            // (100000). Validation must follow oraclePrice and reject 3000.
            markPrice: '3000',
            oraclePrice: '100000',
            percentChange24h: '1.25',
          },
        ]);
      });

      await act(async () => {
        await user.click(screen.getByTestId('perps-close-cta-button'));
      });
      await act(async () => {
        await user.click(screen.getByTestId('order-type-limit'));
      });

      const limitInput = screen
        .getByTestId('limit-price-input')
        .querySelector('input') as HTMLInputElement;
      await act(async () => {
        await user.clear(limitInput);
        await user.type(limitInput, '3000');
        await user.tab();
      });

      expect(
        screen.getByText(
          messages.perpsCloseLimitPriceOutsideOracleBand.message,
        ),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId('perps-close-position-modal-submit'),
      ).toBeDisabled();
    });
  });
});
