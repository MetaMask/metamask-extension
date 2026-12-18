import React, {
  useMemo,
  useCallback,
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
} from 'react';
import type { Json } from '@metamask/utils';
import { useSelector } from 'react-redux';
import {
  Navigate,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import {
  twMerge,
  Box,
  BoxFlexDirection,
  BoxAlignItems,
  BoxJustifyContent,
  Text,
  TextVariant,
  TextColor,
  Icon,
  IconName,
  IconSize,
  IconColor,
  Button,
  ButtonVariant,
  ButtonSize,
  Skeleton,
} from '@metamask/design-system-react';
import {
  getSpendableBalanceForMarket,
  ORDER_SLIPPAGE_CONFIG,
  PERPS_CONSTANTS,
  PERPS_ERROR_CODES,
  PERFORMANCE_CONFIG,
  TRADING_DEFAULTS,
  validateTPSLPrices,
  type ClosePositionParams,
  type OrderType,
  type OrderParams,
  type PriceUpdate,
  type InputMethod,
} from '@metamask/perps-controller';
import {
  formatPerpsFiat,
  PRICE_RANGES_UNIVERSAL,
} from '../../../shared/lib/perps-formatters';
import {
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
  type PerpsButtonLocation,
  type PerpsDepositClickOutcome,
} from '../../../shared/constants/perps-events';
import { MetaMetricsEventName } from '../../../shared/constants/metametrics';
import {
  getIsPerpsExperienceAvailable,
  getIsPerpsOrderBookEnabled,
  getIsPerpsServiceInterruptionBannerEnabled,
  getIsPerpsSlippageConfigEnabled,
} from '../../selectors/perps/feature-flags';
import { getSelectedInternalAccount } from '../../../shared/lib/selectors/accounts';
import { getPreferences } from '../../../shared/lib/selectors/preferences';
import { useI18nContext } from '../../hooks/useI18nContext';
import { useTheme } from '../../hooks/useTheme';
import {
  DEFAULT_ROUTE,
  PERPS_MARKET_DETAIL_ROUTE,
  PERPS_ORDER_ENTRY_ROUTE,
  PREVIOUS_ROUTE,
} from '../../helpers/constants/routes';
import {
  usePerpsLivePositions,
  usePerpsLiveOrders,
  usePerpsLiveAccount,
  usePerpsLiveMarketData,
  usePerpsLiveCandles,
} from '../../hooks/perps/stream';
import {
  type PerpsState,
  selectPerpsDepositPending,
  selectPerpsActiveProvider,
  selectOrderBookPosition,
  selectOrderBookExpanded,
  selectChartExpanded,
  selectPerpsPendingTradeConfiguration,
  selectPerpsTradeConfiguration,
  selectPerpsSelectedOrderType,
  selectPerpsVisibleCandleCount,
} from '../../selectors/perps-controller';
import {
  CandlePeriod,
  TimeDuration,
} from '../../components/app/perps/constants/chartConfig';
import {
  PerpsCandlestickChart,
  type PerpsCandlestickChartRef,
} from '../../components/app/perps/perps-candlestick-chart';
import { PerpsCandlePeriodSelector } from '../../components/app/perps/perps-candle-period-selector';
import { PerpsExpandableChartPanel } from '../../components/app/perps/perps-chart-content/perps-expandable-chart-panel';
import { buildPerpsChartPriceLines } from '../../components/app/perps/perps-chart-content/build-perps-chart-price-lines';
import {
  usePerpsEligibility,
  usePerpsEstimatedSlippage,
  usePerpsEventTracking,
  usePerpsMaxSlippage,
} from '../../hooks/perps';
import { usePerpsAttribution } from '../../hooks/perps/usePerpsAttribution';
import { usePerpsAbandonOrderTracking } from '../../hooks/perps/usePerpsAbandonOrderTracking';
import { usePerpsMarketInfo } from '../../hooks/perps/usePerpsMarketInfo';
import { usePerpsOrderFees } from '../../hooks/perps/usePerpsOrderFees';
import { getPerpsNotionalUsd } from '../../hooks/perps/perps-fee-utils';
import {
  getTradeableBalance,
  getTradeableBalanceRaw,
} from '../../hooks/perps/getTradeableBalance';
import { useFormatters } from '../../hooks/useFormatters';
import {
  isPerpsErrorCode,
  isSlippageFailure,
  translatePerpsError,
  type PerpsErrorInput,
} from '../../components/app/perps/utils/translate-perps-error';
import { trackPerpsErrorScreenViewed } from '../../components/app/perps/utils/track-perps-error-screen';
import { PerpsGeoBlockModal } from '../../components/app/perps/perps-geo-block-modal';
import { PerpsSlippageConfigModal } from '../../components/app/perps/slippage-config';
import { bpsToPercent } from '../../components/app/perps/constants/slippageConfig';
import { useSelectedAccountComplianceGate } from '../../components/app/compliance';
import { usePerpsDepositConfirmation } from '../../components/app/perps/hooks/usePerpsDepositConfirmation';
import { usePerpsPositionAlreadyClosed } from '../../components/app/perps/hooks/usePerpsPositionAlreadyClosed';
import { getPerpsStreamManager } from '../../providers/perps';
import { submitRequestToBackground } from '../../store/background-connection';
import type { PerpsBackgroundResult } from '../../components/app/perps/types';
import {
  getDisplaySymbol,
  getPositionPnlRatio,
  normalizeTpslPrices,
  safeDecodeURIComponent,
  formatSignedChangePercent,
  willFlipPosition,
  getPositionDirection,
} from '../../components/app/perps/utils';
import { derivePositionTpslPricesFromOrders } from '../../components/app/perps/utils/orderUtils';
import { derivePerpsTradeAction } from '../../components/app/perps/utils/deriveTradeAction';
import {
  parsePerpsDisplayPrice,
  formatPerpsFiatMinimal,
  formatPerpsFiatUniversal,
} from '../../components/app/perps/utils/formatPerpsDisplayPrice';
import { isNearLiquidationPrice as checkNearLiquidationPrice } from '../../components/app/perps/order-entry/limit-price-warnings';
import { PerpsDetailPageSkeleton } from '../../components/app/perps/perps-skeletons';
import {
  PERPS_MIN_MARKET_ORDER_USD,
  PERPS_UNFUNDED_BALANCE_THRESHOLD_USDC,
} from '../../components/app/perps/constants';
import {
  consumeUnfundedDepositFunnel,
  markUnfundedDepositFunnel,
} from '../../components/app/perps/utils/unfunded-deposit-funnel';
import {
  OrderEntry,
  OrderEntryHeader,
  DirectionTabs,
  OrderSummary,
  type OrderDirection,
  type OrderFormDraft,
  type OrderFormState,
  type OrderMode,
  type OrderCalculations,
  getOrderFormPositionSize,
} from '../../components/app/perps/order-entry';
import {
  PERPS_TOAST_KEYS,
  type PerpsToastKey,
  type PerpsToastRouteState,
  usePerpsToast,
} from '../../components/app/perps/perps-toast';
import { calculatePositionSize } from '../../components/app/perps/order-entry/order-entry.mocks';
import {
  PerpsOrderBook,
  ORDER_BOOK_DEFAULT_WIDTH_PCT,
  ORDER_BOOK_MIN_WIDTH_PCT,
  ORDER_BOOK_MAX_WIDTH_PCT,
  ORDER_BOOK_MIN_WIDTH_PX,
  ORDER_BOOK_FORM_MIN_WIDTH_PX,
  clampOrderBookWidthPct,
  computeOrderBookWidthPct,
  computeOrderBookWidthPctFromLeft,
  getOrderBookMaxWidthPct,
} from '../../components/app/perps/order-book';
import { useVipTier } from '../../hooks/rewards/useVipTier';

/** Percentage points the order-book divider moves per arrow-key press. */
const ORDER_BOOK_RESIZE_STEP_PCT = 2;

const ORDER_MODE_TOAST_KEYS: Record<
  OrderMode,
  {
    inProgress?: PerpsToastKey;
    failed: PerpsToastKey;
  }
> = {
  new: {
    inProgress: PERPS_TOAST_KEYS.SUBMIT_IN_PROGRESS,
    failed: PERPS_TOAST_KEYS.ORDER_FAILED,
  },
  modify: {
    failed: PERPS_TOAST_KEYS.UPDATE_FAILED,
  },
  close: {
    inProgress: PERPS_TOAST_KEYS.CLOSE_IN_PROGRESS,
    failed: PERPS_TOAST_KEYS.CLOSE_FAILED,
  },
};

export function shouldShowPerpsOrderSubmissionToasts(
  hasPendingPerpsDeposit: boolean,
) {
  return !hasPendingPerpsDeposit;
}

function createPerpsBackgroundError(
  result: PerpsBackgroundResult,
  fallbackMessage: string,
  maxSlippageBps?: number,
): PerpsErrorInput {
  return {
    error: result.error ?? fallbackMessage,
    errorCode: result.errorCode,
    errorDetails: result.errorDetails,
    maxSlippageBps,
  };
}

/**
 * Convert UI OrderFormState to PerpsController OrderParams
 *
 * @param formState - Current order form state
 * @param currentPrice - Current asset price in USD
 * @param mode - Order mode (new, modify, close)
 * @param orderSize - Order size in asset units from `getOrderFormPositionSize`
 * @param existingPositionSize - Size of existing position when closing
 * @param maxSlippageBps
 */
function formStateToOrderParams(
  formState: OrderFormState,
  currentPrice: number,
  mode: OrderMode,
  orderSize: string,
  existingPositionSize?: string,
  maxSlippageBps?: number,
): OrderParams {
  const isBuy = formState.direction === 'long';
  const size =
    mode === 'close' && existingPositionSize
      ? Math.abs(Number.parseFloat(existingPositionSize)).toString()
      : orderSize;
  const cleanAmount = formState.amount.replaceAll(',', '');

  const params: OrderParams = {
    symbol: formState.asset,
    isBuy,
    size,
    orderType: formState.type,
    leverage: formState.leverage,
    currentPrice,
    usdAmount: cleanAmount,
    priceAtCalculation: currentPrice,
    maxSlippageBps:
      formState.type === 'limit'
        ? ORDER_SLIPPAGE_CONFIG.DefaultLimitSlippageBps
        : (maxSlippageBps ?? ORDER_SLIPPAGE_CONFIG.DefaultMarketSlippageBps),
  };

  if (formState.type === 'limit' && formState.limitPrice) {
    params.price = formState.limitPrice.replaceAll(',', '');
  }
  if (formState.autoCloseEnabled && formState.takeProfitPrice) {
    params.takeProfitPrice = formState.takeProfitPrice.replaceAll(',', '');
  }
  if (formState.autoCloseEnabled && formState.stopLossPrice) {
    params.stopLossPrice = formState.stopLossPrice.replaceAll(',', '');
  }
  if (mode === 'close') {
    params.reduceOnly = true;
    params.isFullClose = true;
  }

  return params;
}

const FULL_CLOSE_PERCENT = 100;

/** Leverage ceiling assumed when the market is unknown or not yet loaded. */
const DEFAULT_MAX_LEVERAGE = PERPS_CONSTANTS.DefaultMaxLeverage;
const ORDER_ENTRY_CHART_HEIGHT = 250;
const ORDER_ENTRY_CHART_STYLE = { height: ORDER_ENTRY_CHART_HEIGHT };
// Clears the fixed CTA's padded height plus breathing room from scroll content.
const FIXED_CTA_CLEARANCE_PX = 96;

/**
 * How long the order form must be idle before PERPS_TRANSACTION_CONSIDERED is
 * emitted, so a burst of keystrokes reports one considered event.
 */
export const TRANSACTION_CONSIDERED_DEBOUNCE_MS = 1000;

function buildClosePositionParams(
  formState: OrderFormState,
  currentPrice: number,
  existingPositionSize: string,
  szDecimals?: number,
): ClosePositionParams {
  const closePercent = formState.closePercent ?? FULL_CLOSE_PERCENT;
  const positionSize = Math.abs(Number.parseFloat(existingPositionSize)) || 0;
  const closeNotionalUsd = positionSize * currentPrice * (closePercent / 100);
  const closeSize = calculatePositionSize(
    closeNotionalUsd,
    currentPrice,
    szDecimals,
  ).toString();

  return {
    symbol: formState.asset,
    orderType: 'market',
    currentPrice,
    maxSlippageBps: ORDER_SLIPPAGE_CONFIG.DefaultMarketSlippageBps,
    ...(closePercent >= FULL_CLOSE_PERCENT ? {} : { size: closeSize }),
  };
}

/**
 * PerpsOrderEntryPage - Full-page order entry for perps trading
 * Accessible via /perps/trade/:symbol?direction=long|short&mode=new|modify|close&orderType=market|limit
 */
const PerpsOrderEntryPage = () => {
  const t = useI18nContext();
  const theme = useTheme();
  const isDark = theme === 'dark';
  const { formatNumber } = useFormatters();
  const navigate = useNavigate();
  const { symbol } = useParams<{ symbol: string }>();
  const [searchParams] = useSearchParams();
  const isPerpsExperienceAvailable = useSelector(getIsPerpsExperienceAvailable);
  const isServiceInterruptionBannerEnabled = useSelector(
    getIsPerpsServiceInterruptionBannerEnabled,
  );
  const isSlippageConfigEnabled = useSelector(getIsPerpsSlippageConfigEnabled);
  const isOrderBookEnabled = useSelector(getIsPerpsOrderBookEnabled);
  const selectedAccount = useSelector(getSelectedInternalAccount);
  const selectedAddress = selectedAccount?.address;
  const { gate } = useSelectedAccountComplianceGate();
  const { isEligible } = usePerpsEligibility();
  const { track } = usePerpsEventTracking();
  const { buildTrackingData, buildTpslTrackingData, setFlowAttribution } =
    usePerpsAttribution();
  const [isGeoBlockModalOpen, setIsGeoBlockModalOpen] = useState(false);
  const persistedOrderBookExpanded = useSelector(selectOrderBookExpanded);
  const [isOrderBookOpen, setIsOrderBookOpen] = useState(
    persistedOrderBookExpanded,
  );
  const persistedChartExpanded = useSelector(selectChartExpanded);
  const [isChartOpen, setIsChartOpen] = useState(persistedChartExpanded);
  const [orderBookWidthPct, setOrderBookWidthPct] = useState(
    ORDER_BOOK_DEFAULT_WIDTH_PCT,
  );
  // Pixel-aware ceiling for the current body width. Updated by the body
  // ResizeObserver so clamping and aria-valuemax stay in sync (a 360px popup
  // can only reach ~37%, not the constant 60% percentage max).
  const [orderBookMaxWidthPct, setOrderBookMaxWidthPct] = useState(
    ORDER_BOOK_MAX_WIDTH_PCT,
  );
  const [isResizingOrderBook, setIsResizingOrderBook] = useState(false);
  // Callback ref (state) so the ResizeObserver attaches when the body mounts
  // after the markets-loading skeleton — a plain useRef + [] effect would
  // see null on the cold-load first commit and never retry.
  const [bodyEl, setBodyEl] = useState<HTMLDivElement | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const ctaRef = useRef<HTMLDivElement>(null);
  const orderTypeInteractionSkippedRef = useRef(false);
  const trackRef = useRef(track);
  // Last size input method the user used (keypad/percentage/max), attributed on
  // PERPS_TRANSACTION_CONSIDERED. Defaults to 'default' until the
  // user interacts with a size control.
  const lastInputMethodRef = useRef<InputMethod>('default');
  // True once the user has driven a size control (keypad/percentage/max). Used
  // to gate PERPS_TRANSACTION_CONSIDERED so the seeded/default amount and any
  // pre-edit recomputation never count as a user "consideration".
  const hasUserEditedSizeRef = useRef(false);
  // Abandon-order tracking: latest form snapshot, a stable reader for it, and
  // the commit flag that suppresses the event once an order is submitted.
  const latestAbandonPropsRef = useRef<Record<string, Json>>({});
  const getAbandonProperties = useCallback(
    () => latestAbandonPropsRef.current,
    [],
  );
  const hasSubmittedOrderRef = useRef(false);
  const latestOrderFormStateRef = useRef<{
    symbol: string;
    formState: OrderFormState;
  } | null>(null);
  // Read by the considered-event effect, which is declared above `currentPrice`
  // and must not re-arm its debounce when the price ticks.
  const currentPriceRef = useRef(0);
  // Same reason: the considered event reads the latest slippage config without
  // re-arming its debounce whenever the estimate recomputes.
  const slippageTradePropertiesRef = useRef<Record<string, Json>>({});

  useLayoutEffect(() => {
    trackRef.current = track;
  }, [track]);

  const activeProvider = useSelector(selectPerpsActiveProvider);
  const hasPendingPerpsDeposit = useSelector(selectPerpsDepositPending);
  const orderBookPosition = useSelector(selectOrderBookPosition);
  const isOrderBookOnLeft = orderBookPosition === 'left';
  const { trigger: triggerDeposit, isLoading: isDepositLoading } =
    usePerpsDepositConfirmation();
  const { formatPercentWithMinThreshold } = useFormatters();
  const { replacePerpsToastByKey, hidePerpsToast, setPendingOrder } =
    usePerpsToast();

  const vipTier = useVipTier();

  const {
    positions: allPositions,
    isInitialLoading: isLoadingPositions,
    isSeeded: isPositionSeeded,
  } = usePerpsLivePositions();
  const { orders: allOrders } = usePerpsLiveOrders();
  const { account, isInitialLoading: isLoadingAccount } = usePerpsLiveAccount();
  const { markets: allMarkets, isInitialLoading: marketsLoading } =
    usePerpsLiveMarketData();

  const decodedSymbol = useMemo(() => {
    if (!symbol) {
      return undefined;
    }
    return safeDecodeURIComponent(symbol);
  }, [symbol]);
  const persistedSelectedOrderType = useSelector(selectPerpsSelectedOrderType);
  const persistedVisibleCandleCount = useSelector(
    selectPerpsVisibleCandleCount,
  );
  const pendingTradeConfiguration = useSelector((state: PerpsState) =>
    decodedSymbol
      ? selectPerpsPendingTradeConfiguration(state, decodedSymbol)
      : undefined,
  );
  const savedTradeConfiguration = useSelector((state: PerpsState) =>
    decodedSymbol
      ? selectPerpsTradeConfiguration(state, decodedSymbol)
      : undefined,
  );

  // Computed before the screen-view tracking below so the trading event can be
  // gated on the market existing (an unknown symbol renders the error state).
  const market = useMemo(() => {
    if (!decodedSymbol) {
      return undefined;
    }
    return allMarkets.find(
      (m) => m.symbol.toLowerCase() === decodedSymbol.toLowerCase(),
    );
  }, [decodedSymbol, allMarkets]);
  const marketCatalogReady = !marketsLoading && allMarkets.length > 0;

  const hasPerpBalance = Boolean(
    account && Number.parseFloat(getTradeableBalance(account)) > 0,
  );

  // Saved trade-configuration defaults surfaced on the trading screen view.
  // `default_payment_token` is intentionally omitted — the Extension
  // trade flow has no pay-with-token selector.
  const tradingScreenDefaults = useMemo(() => {
    // Report the leverage the UI actually seeds, which is clamped to the
    // market max (mirrors `initialLeverage`) — not the raw saved config.
    const marketMaxLeverage = market
      ? parseInt(market.maxLeverage.replace('x', ''), 10)
      : DEFAULT_MAX_LEVERAGE;
    const savedLeverage =
      savedTradeConfiguration?.leverage ?? TRADING_DEFAULTS.leverage;
    return {
      [PERPS_EVENT_PROPERTY.SAVED_ORDER]: Boolean(pendingTradeConfiguration),
      [PERPS_EVENT_PROPERTY.DEFAULT_LEVERAGE]: Math.min(
        savedLeverage,
        marketMaxLeverage,
      ),
      ...(pendingTradeConfiguration?.amount
        ? {
            [PERPS_EVENT_PROPERTY.DEFAULT_SIZE_AMOUNT]:
              pendingTradeConfiguration.amount,
          }
        : {}),
      [PERPS_EVENT_PROPERTY.DEFAULT_AUTO_CLOSE]: Boolean(
        pendingTradeConfiguration?.takeProfitPrice ||
        pendingTradeConfiguration?.stopLossPrice,
      ),
    };
  }, [pendingTradeConfiguration, savedTradeConfiguration, market]);

  usePerpsEventTracking({
    eventName: MetaMetricsEventName.PerpsScreenViewed,
    // Gate on `market` so an unknown symbol emits only the error screen view
    // below (not both trading and error for one rendered error screen), and on
    // the exact symbol so a mis-cased route that redirects emits it only once.
    conditions:
      !marketsLoading &&
      Boolean(decodedSymbol) &&
      account !== null &&
      market?.symbol === decodedSymbol,
    properties: {
      [PERPS_EVENT_PROPERTY.SCREEN_TYPE]: PERPS_EVENT_VALUE.SCREEN_TYPE.TRADING,
      ...(decodedSymbol && { [PERPS_EVENT_PROPERTY.ASSET]: decodedSymbol }),
      [PERPS_EVENT_PROPERTY.SOURCE]: PERPS_EVENT_VALUE.SOURCE.ASSET_DETAILS,
      [PERPS_EVENT_PROPERTY.HAS_PERP_BALANCE]: hasPerpBalance,
      [PERPS_EVENT_PROPERTY.OUTAGE_BANNER_SHOWN]:
        isServiceInterruptionBannerEnabled,
      ...tradingScreenDefaults,
    },
    resetKey: decodedSymbol,
  });

  useEffect(() => {
    setFlowAttribution({
      entryPoint: PERPS_EVENT_VALUE.SOURCE.TRADE_SCREEN,
    });
  }, [setFlowAttribution]);

  const { perpsSelectedCandlePeriod: persistedCandlePeriod } =
    useSelector(getPreferences);
  const resolvedPersistedPeriod =
    persistedCandlePeriod &&
    Object.values(CandlePeriod).includes(persistedCandlePeriod as CandlePeriod)
      ? (persistedCandlePeriod as CandlePeriod)
      : CandlePeriod.FiveMinutes;
  const [localPeriodOverride, setLocalPeriodOverride] =
    useState<CandlePeriod | null>(null);
  const selectedPeriod = localPeriodOverride ?? resolvedPersistedPeriod;
  const chartRef = useRef<PerpsCandlestickChartRef>(null);

  // Same candle stream as market detail so header price matches the chart line.
  const {
    candleData,
    isInitialLoading: isCandleLoading,
    error: candleError,
    fetchMoreHistory,
  } = usePerpsLiveCandles({
    symbol: decodedSymbol ?? '',
    interval: selectedPeriod,
    duration: TimeDuration.YearToDate,
    throttleMs: 1000,
  });

  const directionParam = searchParams.get('direction');
  const modeParam = searchParams.get('mode');
  const orderTypeParam = searchParams.get('orderType');
  const explicitOrderType =
    orderTypeParam === 'market' || orderTypeParam === 'limit'
      ? orderTypeParam
      : undefined;
  const routeDirection: OrderDirection =
    directionParam === 'short' ? 'short' : 'long';
  const [orderMode] = useState<OrderMode>(
    modeParam === 'modify' || modeParam === 'close' ? modeParam : 'new',
  );
  const [ignoredDraftSymbol, setIgnoredDraftSymbol] = useState<string | null>(
    null,
  );
  const [pendingDraftSnapshot, setPendingDraftSnapshot] = useState({
    symbol: decodedSymbol,
    configuration: pendingTradeConfiguration,
  });
  if (pendingDraftSnapshot.symbol !== decodedSymbol) {
    setPendingDraftSnapshot({
      symbol: decodedSymbol,
      configuration: pendingTradeConfiguration,
    });
  } else if (!pendingDraftSnapshot.configuration && pendingTradeConfiguration) {
    // Capture a late-hydrated draft once. Do not follow later TTL expiry while
    // this screen is still mounted — the 30s window starts on leave, not while
    // the trader is still editing.
    setPendingDraftSnapshot({
      symbol: decodedSymbol,
      configuration: pendingTradeConfiguration,
    });
  }
  const initialPendingTradeConfiguration =
    pendingDraftSnapshot.symbol === decodedSymbol
      ? pendingDraftSnapshot.configuration
      : pendingTradeConfiguration;
  const isPendingDraftCompatible =
    orderMode === 'new' &&
    ignoredDraftSymbol !== decodedSymbol &&
    (!initialPendingTradeConfiguration?.direction ||
      initialPendingTradeConfiguration.direction === routeDirection);
  const restoredOrderDraft = useMemo<OrderFormDraft | undefined>(() => {
    if (!isPendingDraftCompatible || !initialPendingTradeConfiguration) {
      return undefined;
    }
    let restoredOrderType = persistedSelectedOrderType;
    if (
      initialPendingTradeConfiguration.orderType === 'market' ||
      initialPendingTradeConfiguration.orderType === 'limit'
    ) {
      restoredOrderType = initialPendingTradeConfiguration.orderType;
    }
    return {
      amount: initialPendingTradeConfiguration.amount,
      leverage: initialPendingTradeConfiguration.leverage,
      takeProfitPrice: initialPendingTradeConfiguration.takeProfitPrice,
      stopLossPrice: initialPendingTradeConfiguration.stopLossPrice,
      limitPrice: initialPendingTradeConfiguration.limitPrice,
      type: explicitOrderType ?? restoredOrderType,
      direction: routeDirection,
    };
  }, [
    explicitOrderType,
    isPendingDraftCompatible,
    initialPendingTradeConfiguration,
    persistedSelectedOrderType,
    routeDirection,
  ]);

  const [orderDirection, setOrderDirection] =
    useState<OrderDirection>(routeDirection);
  const resolvedInitialOrderType =
    explicitOrderType ?? restoredOrderDraft?.type ?? persistedSelectedOrderType;
  const [orderType, setOrderType] = useState<OrderType>(
    resolvedInitialOrderType,
  );
  const [appliedInitialOrderType, setAppliedInitialOrderType] =
    useState<OrderType>(resolvedInitialOrderType);
  const [hasUserPickedOrderType, setHasUserPickedOrderType] = useState(false);
  if (
    !hasUserPickedOrderType &&
    resolvedInitialOrderType !== appliedInitialOrderType
  ) {
    // Controller state hydrates after the first render, so a saved Limit
    // preference or a late draft arrives with the toggle already initialized.
    // Adopt it; once the trader picks a type that choice is pinned.
    setAppliedInitialOrderType(resolvedInitialOrderType);
    setOrderType(resolvedInitialOrderType);
  }
  // One-shot limit-price prefill from tapping an order-book price row. A fresh
  // object per tap lets the form re-apply the same price after a manual edit.
  const [limitPricePrefill, setLimitPricePrefill] = useState<{
    price: string;
  } | null>(null);
  const [orderFormState, setOrderFormState] = useState<OrderFormState | null>(
    null,
  );
  const [orderCalculations, setOrderCalculations] =
    useState<OrderCalculations | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSlippageModalOpen, setIsSlippageModalOpen] = useState(false);

  useEffect(() => {
    if (
      !decodedSymbol ||
      !initialPendingTradeConfiguration?.direction ||
      initialPendingTradeConfiguration.direction === routeDirection
    ) {
      return;
    }
    submitRequestToBackground(
      'PerpsController:clearPendingTradeConfiguration',
      [decodedSymbol],
    ).catch(() => {
      // A mismatched draft is ignored locally even if best-effort cleanup fails.
    });
  }, [
    decodedSymbol,
    initialPendingTradeConfiguration?.direction,
    routeDirection,
  ]);

  useEffect(
    () => () => {
      const latestFormSnapshot = latestOrderFormStateRef.current;
      if (
        orderMode !== 'new' ||
        !decodedSymbol ||
        latestFormSnapshot?.symbol !== decodedSymbol ||
        hasSubmittedOrderRef.current
      ) {
        return;
      }
      const { formState: latestFormState } = latestFormSnapshot;
      const { autoCloseEnabled } = latestFormState;
      submitRequestToBackground(
        'PerpsController:savePendingTradeConfiguration',
        [
          decodedSymbol,
          {
            amount: latestFormState.amount,
            leverage: latestFormState.leverage,
            // Restoration derives Auto-close from these prices, so omit them
            // when the trader disabled Auto-close or the next visit would
            // re-enable exits they turned off.
            takeProfitPrice: autoCloseEnabled
              ? latestFormState.takeProfitPrice || undefined
              : undefined,
            stopLossPrice: autoCloseEnabled
              ? latestFormState.stopLossPrice || undefined
              : undefined,
            limitPrice:
              latestFormState.type === 'limit'
                ? latestFormState.limitPrice || undefined
                : undefined,
            orderType: latestFormState.type,
            direction: latestFormState.direction,
          },
        ],
      ).catch(() => {
        // Draft persistence is best-effort and must not block navigation.
      });
    },
    [decodedSymbol, orderMode],
  );

  const {
    maxSlippageBps,
    maxSlippageSource,
    setMaxSlippage,
    isLoading: isMaxSlippageLoading,
  } = usePerpsMaxSlippage();
  const submittedMaxSlippageBps = isSlippageConfigEnabled
    ? maxSlippageBps
    : ORDER_SLIPPAGE_CONFIG.DefaultMarketSlippageBps;
  const submittedMaxSlippageSource = isSlippageConfigEnabled
    ? maxSlippageSource
    : PERPS_EVENT_VALUE.MAX_SLIPPAGE_SOURCE.DEFAULT;

  const isOrderPending = isSubmitting;

  const protocolFeeLabel =
    activeProvider === 'hyperliquid'
      ? t('perpsFeesTooltipHyperliquidFee')
      : t('perpsFeesTooltipProviderFee');

  const isLimitPriceInvalid = useMemo(() => {
    if (orderType !== 'limit' || !orderFormState) {
      return false;
    }
    const cleaned = orderFormState.limitPrice?.replaceAll(',', '') ?? '';
    const parsed = Number.parseFloat(cleaned);
    return !cleaned || Number.isNaN(parsed) || parsed <= 0;
  }, [orderType, orderFormState]);

  const {
    market: marketInfo,
    isLoading: isMarketInfoLoading,
    retry: retryMarketInfo,
  } = usePerpsMarketInfo(decodedSymbol ?? '');

  // Market-not-found renders a displayed error state (see the `!market` branch
  // below); emit the error screen view for that funnel state.
  usePerpsEventTracking({
    eventName: MetaMetricsEventName.PerpsScreenViewed,
    conditions: marketCatalogReady && Boolean(decodedSymbol) && !market,
    properties: {
      [PERPS_EVENT_PROPERTY.SCREEN_TYPE]: PERPS_EVENT_VALUE.SCREEN_TYPE.ERROR,
      [PERPS_EVENT_PROPERTY.ERROR_TYPE]:
        PERPS_EVENT_VALUE.ERROR_TYPE.MARKET_NOT_FOUND,
      [PERPS_EVENT_PROPERTY.SCREEN_NAME]:
        PERPS_EVENT_VALUE.SCREEN_NAME.PERPS_ORDER,
    },
    // Re-arm per symbol so navigating between distinct invalid symbols tracks
    // each one (otherwise the one-shot guard suppresses the second).
    resetKey: decodedSymbol,
  });

  useEffect(() => {
    if (!orderTypeInteractionSkippedRef.current) {
      orderTypeInteractionSkippedRef.current = true;
      return;
    }
    trackRef.current(MetaMetricsEventName.PerpsUiInteraction, {
      [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
        PERPS_EVENT_VALUE.INTERACTION_TYPE.ORDER_TYPE_SELECTED,
      [PERPS_EVENT_PROPERTY.SELECTED_ORDER_TYPE]: orderType,
    });
    // Intentionally omit `track`: stable ref avoids spurious events when useAnalytics changes.
  }, [orderType]);

  const position = useMemo(() => {
    if (!decodedSymbol) {
      return undefined;
    }
    return allPositions.find(
      (pos) => pos.symbol.toLowerCase() === decodedSymbol.toLowerCase(),
    );
  }, [decodedSymbol, allPositions]);
  // Stable primitives for the considered-event effect: only the position
  // DIRECTION and MAGNITUDE (not the live object) affect `action`, so gating on
  // them avoids position-stream churn resetting the debounce when the form is
  // unchanged.
  const positionDirection = position
    ? getPositionDirection(position.size)
    : null;
  const positionSizeAbs = position
    ? Math.abs(Number.parseFloat(position.size.replaceAll(',', '')))
    : null;
  const orderSzDecimals = marketInfo?.szDecimals;

  // Reset the considered-event gating refs when the market or order context
  // changes, so a prior edit doesn't make the next market's seeded default fire
  // as a user consideration (the page is reused across symbols). `orderDirection`
  // is included because switching Long/Short reseeds usePerpsOrderForm to its
  // default amount — without this reset a prior size edit would let that reseeded
  // default emit CONSIDERED with no new size interaction.
  useEffect(() => {
    hasUserEditedSizeRef.current = false;
    lastInputMethodRef.current = 'default';
  }, [decodedSymbol, orderMode, orderDirection]);

  // Emit PERPS_TRANSACTION_CONSIDERED once the user has a meaningful
  // fill on the open-order screen. Debounced 1s and re-armed on EVERY form
  // change (once the user has edited the size) so it fires once, 1s after the
  // LATEST change, with the latest payload — a non-size change (leverage / TP /
  // SL / order type) reschedules the pending event rather than cancelling it.
  //
  // Gated to avoid over-firing: only the open-order flow (`new`, not modify or
  // close), and only after the user has driven a size control — the `new` form
  // seeds a positive default amount, so `hasUserEditedSizeRef` (set only by
  // AmountInput's user handlers) excludes the seeded default and any pre-edit
  // recomputation. `action` is derived from the existing position direction and
  // the order direction (create / increase / flip), matching the executed tx.
  //
  // Feasible input props ARE included: `input_method` (keypad/slider/
  // percentage/max), reported from AmountInput's per-control handlers (attributed
  // there rather than in usePerpsOrderForm because typing an amount also fires
  // the shared balance-percent sync, which would clobber the method).
  // `limit_price_input_type` / `limit_price_input_preset` are omitted — they
  // require the limit-price control to surface a manual-vs-preset signal it does
  // not expose today (limit-order only). `trade_with_token` is always false: the
  // extension has no
  // pay-with-token selector, so `from_token`/`from_chain` are N/A.
  // PERPS_TRADE_QUOTE_RECEIVED + `quote_latency_ms` are not emitted: the
  // extension has no async pay-with-token relay quote to time (its fee/margin
  // quote is synchronous), and `order_execution_latency_ms` on submitted tx
  // events is controller-owned (deferred to controller 9.2.2).
  // Size precision only matters for an opposite-side order (reduction vs
  // flip). Elsewhere it stays out of the effect's inputs, so its late arrival
  // does not re-emit an unchanged considered event.
  const consideredSzDecimals =
    positionDirection !== null &&
    orderFormState !== null &&
    positionDirection !== orderFormState.direction
      ? orderSzDecimals
      : undefined;
  useEffect(() => {
    if (
      orderMode !== 'new' ||
      !orderFormState ||
      !hasUserEditedSizeRef.current
    ) {
      return undefined;
    }
    const orderSize = Number.parseFloat(
      orderFormState.amount.replace(/,/gu, ''),
    );
    if (!(orderSize > 0)) {
      return undefined;
    }
    // `orderSize` is the USD notional the user typed; the position is in asset
    // units. Convert with the same sizing submission uses
    // (`getOrderFormPositionSize`) before comparing, or a $100 order against
    // 2.5 ETH reads as a flip here while the executed event calls it a
    // reduction.
    const orderAssetSizeText =
      consideredSzDecimals === undefined
        ? undefined
        : getOrderFormPositionSize(
            orderFormState,
            currentPriceRef.current,
            consideredSzDecimals,
          );
    const orderAssetSize =
      orderAssetSizeText === undefined
        ? undefined
        : Number.parseFloat(orderAssetSizeText);
    // Against an opposite-side position only the size separates a reduction
    // from a flip. Wait for it; this effect re-runs once market info lands.
    if (
      positionDirection !== null &&
      positionDirection !== orderFormState.direction &&
      !(orderAssetSize !== undefined && orderAssetSize > 0)
    ) {
      return undefined;
    }
    // Derive from the existing position direction + order direction so an
    // opposite-side order against an open position reports a flip, and so this
    // matches the executed-tx `action` (both use derivePerpsTradeAction).
    const action = derivePerpsTradeAction(
      positionDirection,
      orderFormState.direction,
      positionSizeAbs === null ||
        orderAssetSize === undefined ||
        !(orderAssetSize > 0)
        ? undefined
        : { orderSize: orderAssetSize, positionSize: positionSizeAbs },
    );
    const timeoutId = setTimeout(() => {
      trackRef.current(MetaMetricsEventName.PerpsTransactionConsidered, {
        [PERPS_EVENT_PROPERTY.ORDER_CONTEXT]:
          PERPS_EVENT_VALUE.ORDER_CONTEXT.TRADE,
        // Omitted for a reduction — see derivePerpsTradeAction.
        ...(action === undefined
          ? {}
          : { [PERPS_EVENT_PROPERTY.ACTION]: action }),
        [PERPS_EVENT_PROPERTY.ORDER_SIZE]: orderSize,
        [PERPS_EVENT_PROPERTY.ORDER_SIZE_PERCENT]:
          orderFormState.balancePercent,
        [PERPS_EVENT_PROPERTY.INPUT_METHOD]: lastInputMethodRef.current,
        [PERPS_EVENT_PROPERTY.ASSET]: orderFormState.asset,
        [PERPS_EVENT_PROPERTY.DIRECTION]:
          orderFormState.direction === 'long'
            ? PERPS_EVENT_VALUE.DIRECTION.LONG
            : PERPS_EVENT_VALUE.DIRECTION.SHORT,
        [PERPS_EVENT_PROPERTY.ORDER_TYPE]: orderFormState.type,
        [PERPS_EVENT_PROPERTY.ORDER_HAS_TP]: Boolean(
          orderFormState.autoCloseEnabled && orderFormState.takeProfitPrice,
        ),
        [PERPS_EVENT_PROPERTY.ORDER_HAS_SL]: Boolean(
          orderFormState.autoCloseEnabled && orderFormState.stopLossPrice,
        ),
        ...(orderFormState.leverage !== undefined && {
          [PERPS_EVENT_PROPERTY.LEVERAGE]: orderFormState.leverage,
        }),
        [PERPS_EVENT_PROPERTY.TRADE_WITH_TOKEN]: false,
        // Slippage rides the client-owned CONSIDERED event because the
        // controller's TrackingData has no slippage fields and AC5 forbids
        // re-adding a client trade event to carry them. Move these onto the
        // transaction event once the controller contract gains them.
        ...(isSlippageConfigEnabled ? slippageTradePropertiesRef.current : {}),
      });
    }, TRANSACTION_CONSIDERED_DEBOUNCE_MS);
    return () => clearTimeout(timeoutId);
  }, [
    orderMode,
    orderFormState,
    positionDirection,
    positionSizeAbs,
    consideredSzDecimals,
    isSlippageConfigEnabled,
  ]);

  // Snapshot of the abandon-order props, refreshed after each render so the
  // unmount / page-hide emit carries the latest form state rather than a
  // mount-time copy. Written in an effect to keep the render body pure.
  useEffect(() => {
    latestAbandonPropsRef.current = {
      [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
        PERPS_EVENT_VALUE.INTERACTION_TYPE.TAP,
      [PERPS_EVENT_PROPERTY.ACTION]: PERPS_EVENT_VALUE.ACTION.ABANDON_ORDER,
      [PERPS_EVENT_PROPERTY.ASSET]:
        orderFormState?.asset ?? decodedSymbol ?? '',
      [PERPS_EVENT_PROPERTY.DIRECTION]:
        orderDirection === 'long'
          ? PERPS_EVENT_VALUE.DIRECTION.LONG
          : PERPS_EVENT_VALUE.DIRECTION.SHORT,
      [PERPS_EVENT_PROPERTY.ORDER_SIZE]: Number.parseFloat(
        orderFormState?.amount?.replace(/,/gu, '') || '0',
      ),
      // Same rule as the close modal: omit rather than report a 0x reading.
      ...(orderFormState?.leverage === undefined
        ? {}
        : { [PERPS_EVENT_PROPERTY.LEVERAGE_USED]: orderFormState.leverage }),
    };
  }, [
    orderFormState?.asset,
    orderFormState?.amount,
    orderFormState?.leverage,
    decodedSymbol,
    orderDirection,
  ]);
  usePerpsAbandonOrderTracking({
    getAbandonProperties,
    hasCommittedRef: hasSubmittedOrderRef,
    // Only once the order form actually renders. The component returns early
    // for the feature-disabled, still-loading and market-not-found paths, and
    // leaving one of those screens is not an abandoned order — it also keeps
    // market-loading time out of `time_on_screen_ms`. A mis-cased route
    // redirects before the form renders, so gate on the exact symbol too.
    active: Boolean(
      isPerpsExperienceAvailable &&
      !marketsLoading &&
      market &&
      market.symbol === decodedSymbol,
    ),
  });

  const [livePrice, setLivePrice] = useState<PriceUpdate | undefined>(
    undefined,
  );
  const livePriceStreamKey =
    decodedSymbol && selectedAddress
      ? `${decodedSymbol}:${selectedAddress}`
      : null;
  const [prevLivePriceStreamKey, setPrevLivePriceStreamKey] =
    useState(livePriceStreamKey);
  if (livePriceStreamKey !== prevLivePriceStreamKey) {
    setPrevLivePriceStreamKey(livePriceStreamKey);
    setLivePrice(undefined);
  }
  useEffect(() => {
    if (!decodedSymbol || !selectedAddress) {
      return undefined;
    }
    // Activate background price stream for this symbol
    submitRequestToBackground('perpsActivatePriceStream', [
      { symbols: [decodedSymbol], includeMarketData: true },
    ]).catch(() => {
      // Controller not ready
    });

    // Subscribe to price updates from the stream manager
    const streamManager = getPerpsStreamManager();
    const unsubscribe = streamManager.prices.subscribe((priceUpdates) => {
      const update = priceUpdates.find((p) => p.symbol === decodedSymbol);
      if (update) {
        setLivePrice({
          symbol: update.symbol,
          price: update.price,
          timestamp: update.timestamp,
          markPrice: update.markPrice,
          oraclePrice: update.oraclePrice,
          percentChange24h: update.percentChange24h,
          isTradable: update.isTradable,
        });
      }
    });

    return () => {
      submitRequestToBackground('perpsDeactivatePriceStream', []);
      unsubscribe();
    };
  }, [decodedSymbol, selectedAddress]);

  const [topOfBook, setTopOfBook] = useState<{
    midPrice: number;
  } | null>(null);
  const topOfBookStreamKey =
    decodedSymbol && selectedAddress
      ? `${decodedSymbol}:${selectedAddress}`
      : null;
  const [prevTopOfBookStreamKey, setPrevTopOfBookStreamKey] =
    useState(topOfBookStreamKey);
  if (topOfBookStreamKey !== prevTopOfBookStreamKey) {
    setPrevTopOfBookStreamKey(topOfBookStreamKey);
    setTopOfBook(null);
  }
  useEffect(() => {
    if (!decodedSymbol || !selectedAddress) {
      return undefined;
    }
    // Activate background orderBook stream for this symbol
    submitRequestToBackground('perpsActivateOrderBookStream', [
      {
        symbol: decodedSymbol,
        levels: PERFORMANCE_CONFIG.SlippageEstimateBookLevels,
      },
    ]).catch(() => {
      // Controller not ready
    });

    // Drop any previous symbol's cached raw order book so late-mounting
    // consumers and the immediate subscribe replay below never render the prior
    // market's book before this symbol's first update arrives. Aggregated book
    // + status caches are cleared by usePerpsLiveOrderBook's layout cleanup
    // (same commit that nulls the active subscription identity).
    const streamManager = getPerpsStreamManager();
    streamManager.orderBook.clearCache();

    // Subscribe to order book updates from the stream manager
    const unsubscribe = streamManager.orderBook.subscribe((orderBook) => {
      if (!orderBook) {
        return;
      }
      if (
        orderBook.bids.length > 0 &&
        orderBook.asks.length > 0 &&
        orderBook.midPrice
      ) {
        setTopOfBook({
          midPrice: parseFloat(orderBook.midPrice),
        });
      }
    });

    return () => {
      submitRequestToBackground('perpsDeactivateOrderBookStream', []);
      unsubscribe();
    };
  }, [decodedSymbol, selectedAddress]);

  const marketPrice = useMemo(() => {
    if (!market) {
      return 0;
    }
    return parseFloat(market.price.replace(/[$,]/gu, ''));
  }, [market]);

  const chartCurrentPrice = useMemo(() => {
    if (!candleData?.candles?.length) {
      return 0;
    }
    const lastCandle = candleData.candles.at(-1);
    return lastCandle?.close ? Number.parseFloat(lastCandle.close) : 0;
  }, [candleData]);

  const liveStreamPrice = Number.parseFloat(livePrice?.price ?? '');
  let currentPrice = marketPrice;
  if (chartCurrentPrice > 0) {
    currentPrice = chartCurrentPrice;
  }
  if (Number.isFinite(liveStreamPrice) && liveStreamPrice > 0) {
    currentPrice = liveStreamPrice;
  }

  useLayoutEffect(() => {
    currentPriceRef.current = currentPrice;
  }, [currentPrice]);

  const marketOrders = useMemo(
    () => allOrders.filter((order) => order.symbol === decodedSymbol),
    [allOrders, decodedSymbol],
  );
  const derivedPositionTpsl = useMemo(
    () => derivePositionTpslPricesFromOrders(marketOrders, position),
    [marketOrders, position],
  );
  // Dynamic fee rate matching the user-selected order type. Used for both:
  // 1. Reverse-engineering the original (pre-discount) fee from
  //    orderCalculations.estimatedFees (which OrderEntry computes with the
  //    same orderType).
  // 2. Order submission tracking — passed as hlFeeRate on all order types
  //    (new / modify / close).
  let feeNotional: number | undefined;
  try {
    feeNotional = getPerpsNotionalUsd(
      orderMode === 'close' && position
        ? {
            size: position.size,
            price: currentPrice,
            closePercent: orderFormState?.closePercent,
          }
        : { usdAmount: orderFormState?.amount ?? '0' },
    );
  } catch (notionalError) {
    if (!(notionalError instanceof RangeError)) {
      throw notionalError;
    }
    // Invalid live values cannot provide a fee estimate or a submit amount.
  }
  const {
    feeRate: currentFeeRate,
    undiscountedFeeRate: currentUndiscountedFeeRate,
    protocolFeeRate,
    metamaskFeeRate,
    originalMetamaskFeeRate,
    metamaskFeeRateDiscountPercentage,
    feeResult,
  } = usePerpsOrderFees({
    symbol: decodedSymbol ?? '',
    orderType,
    amount: feeNotional?.toString(),
  });

  const originalEstimatedFees = useMemo(() => {
    if (
      orderCalculations?.estimatedFees === null ||
      orderCalculations?.estimatedFees === undefined ||
      currentFeeRate === undefined ||
      currentFeeRate === 0 ||
      currentUndiscountedFeeRate === undefined
    ) {
      return null;
    }
    return (
      orderCalculations.estimatedFees *
      (currentUndiscountedFeeRate / currentFeeRate)
    );
  }, [
    orderCalculations?.estimatedFees,
    currentFeeRate,
    currentUndiscountedFeeRate,
  ]);

  const effectiveTakeProfitPrice =
    position?.takeProfitPrice ?? derivedPositionTpsl.takeProfitPrice;
  const effectiveStopLossPrice =
    position?.stopLossPrice ?? derivedPositionTpsl.stopLossPrice;

  const chartPriceLines = useMemo(
    () =>
      buildPerpsChartPriceLines({
        chartCurrentPrice: currentPrice,
        isDark,
        position: position
          ? {
              entryPrice: position.entryPrice,
              takeProfitPrice: effectiveTakeProfitPrice,
              stopLossPrice: effectiveStopLossPrice,
              liquidationPrice: position.liquidationPrice,
            }
          : null,
      }),
    [
      currentPrice,
      effectiveStopLossPrice,
      effectiveTakeProfitPrice,
      isDark,
      position,
    ],
  );

  const handlePeriodChange = useCallback(
    (period: CandlePeriod) => {
      setLocalPeriodOverride(period);
      submitRequestToBackground('PreferencesController:setPreference', [
        'perpsSelectedCandlePeriod',
        period,
      ]).catch(() => {
        // Preference save is best-effort; chart still updates via local state.
      });
      if (chartRef.current) {
        chartRef.current.applyZoom(persistedVisibleCandleCount, true);
      }
    },
    [persistedVisibleCandleCount],
  );

  const handleVisibleCandleCountChange = useCallback((count: number) => {
    submitRequestToBackground('PerpsController:setVisibleCandleCount', [
      count,
    ]).catch(() => {
      // The chart remains interactive if preference persistence fails.
    });
  }, []);

  // Venue mark price from HyperLiquid's activeAssetCtx feed (markPx).
  // Used for pre-trade margin estimation to match mobile's usePerpsOrderForm.
  // Falls back to currentPrice until the stream delivers its first update.
  const markPrice = (() => {
    if (!livePrice?.markPrice) {
      return currentPrice;
    }
    const parsed = parseFloat(livePrice.markPrice);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : currentPrice;
  })();

  // Order-entry surface — use per-market spendable balance so Standard-mode
  // HIP-3 markets respect per-DEX collateral limits while Unified accounts
  // keep full tradeable spot USDC. Falls back to the aggregate tradeable
  // balance when the per-market figure is unknown (e.g. before per-DEX
  // breakdown hydrates or while adding to an existing Standard HIP-3 position).
  const rawTradeableBalance = getTradeableBalanceRaw(account);
  const parsedTradeableBalance =
    rawTradeableBalance === undefined
      ? Number.NaN
      : Number.parseFloat(rawTradeableBalance);
  const marketSpendableBalance =
    account && decodedSymbol
      ? getSpendableBalanceForMarket({
          accountState: {
            ...account,
            spendableBalance: rawTradeableBalance ?? '',
          },
          symbol: decodedSymbol,
          positions: allPositions,
        }).spendableBalance
      : undefined;
  const availableBalance =
    marketSpendableBalance ??
    (Number.isFinite(parsedTradeableBalance) ? parsedTradeableBalance : 0);
  // A missing or unparseable balance field is an unknown balance, not a zero
  // one: enabling the deposit CTA there would prompt a funded trader to deposit
  // collateral they already hold. Only a balance we actually read counts, so
  // this reads the raw field rather than the `'0'`-defaulted one.
  const hasKnownBalance =
    marketSpendableBalance !== undefined ||
    Number.isFinite(parsedTradeableBalance);
  const hasNoAvailableBalance =
    orderMode === 'new' &&
    !isLoadingAccount &&
    hasKnownBalance &&
    availableBalance < PERPS_UNFUNDED_BALANCE_THRESHOLD_USDC;
  const isPrimaryTradeAction = orderMode !== 'new' || !hasNoAvailableBalance;

  const isNearLiquidation = useMemo(() => {
    if (orderType !== 'limit' || !orderFormState) {
      return false;
    }
    return checkNearLiquidationPrice(
      currentPrice,
      orderCalculations?.liquidationPriceRaw,
      orderDirection,
    );
  }, [
    orderType,
    orderFormState,
    orderDirection,
    currentPrice,
    orderCalculations,
  ]);

  const hasInvalidTPSL = useMemo(() => {
    // In modify mode the TP/SL section is hidden and values carry over untouched,
    // so stale prices that crossed the current market or liquidation price should
    // not block submission. TP/SL edits are validated in the dedicated modal.
    if (!orderFormState?.autoCloseEnabled || orderMode === 'modify') {
      return false;
    }

    const isLimitWithPrice =
      orderType === 'limit' && Boolean(orderFormState.limitPrice?.trim());
    const referencePrice = isLimitWithPrice
      ? Number.parseFloat(orderFormState.limitPrice.replaceAll(/[$,]/gu, ''))
      : currentPrice;

    // Core's check; a pair it cannot resolve yet (no reference price) does
    // not block submission.
    return (
      validateTPSLPrices(
        orderFormState.takeProfitPrice?.trim(),
        orderFormState.stopLossPrice?.trim(),
        {
          currentPrice: referencePrice,
          direction: orderFormState.direction,
          liquidationPrice: orderCalculations?.liquidationPriceRaw?.toString(),
        },
      ) === 'invalid'
    );
  }, [
    orderFormState,
    orderType,
    currentPrice,
    orderMode,
    orderCalculations?.liquidationPriceRaw,
  ]);

  const isInsufficientFunds = useMemo(() => {
    if (!orderFormState || orderMode === 'close') {
      return false;
    }
    const amount =
      Number.parseFloat(orderFormState.amount.replace(/,/gu, '')) || 0;
    if (
      amount <= 0 ||
      orderFormState.leverage === undefined ||
      orderFormState.leverage <= 0
    ) {
      return false;
    }
    const marginRequired = amount / orderFormState.leverage;
    return marginRequired > availableBalance;
  }, [orderFormState, orderMode, availableBalance]);

  // For new market and limit orders and modify-with-amount paths, require an
  // amount meeting the $10 order minimum so submit stays disabled (and the
  // button advertises the minimum) while the user has not entered a valid
  // size. The controller rejects smaller orders of either type with
  // ORDER_SIZE_MIN. Modify with empty amount is the TP/SL-only update path and
  // is intentionally exempt — it does not call perpsPlaceOrder.
  const isBelowMinOrderSize = useMemo(() => {
    if (!orderFormState) {
      return false;
    }
    if (orderMode !== 'new' && orderMode !== 'modify') {
      return false;
    }
    const rawAmount = orderFormState.amount.replace(/,/gu, '').trim();
    if (orderMode === 'modify' && rawAmount === '') {
      return false;
    }
    const amount = Number.parseFloat(rawAmount) || 0;
    return amount < PERPS_MIN_MARKET_ORDER_USD;
  }, [orderFormState, orderMode]);

  const orderUsdAmount = useMemo(() => {
    if (!orderFormState) {
      return 0;
    }
    return Number.parseFloat(orderFormState.amount.replace(/,/gu, '')) || 0;
  }, [orderFormState]);

  const isMarketOrderWithAmount =
    orderType === 'market' &&
    orderUsdAmount > 0 &&
    orderMode !== 'close' &&
    isSlippageConfigEnabled;

  const { estimatedSlippageBps, isReady: isEstimatedSlippageReady } =
    usePerpsEstimatedSlippage({
      symbol: decodedSymbol ?? '',
      sizeUsd: isMarketOrderWithAmount ? orderUsdAmount : undefined,
      isBuy: (orderFormState?.direction ?? orderDirection) === 'long',
      enabled: isMarketOrderWithAmount,
    });

  const estimatedSlippagePct = useMemo(
    () =>
      typeof estimatedSlippageBps === 'number'
        ? bpsToPercent(estimatedSlippageBps)
        : null,
    [estimatedSlippageBps],
  );

  const estimatedSlippagePctDisplay = useMemo(
    () =>
      estimatedSlippagePct === null ? null : estimatedSlippagePct.toFixed(2),
    [estimatedSlippagePct],
  );

  const exceedsMaxSlippage =
    !isMaxSlippageLoading &&
    isMarketOrderWithAmount &&
    isEstimatedSlippageReady &&
    typeof estimatedSlippageBps === 'number' &&
    estimatedSlippageBps > maxSlippageBps;

  const slippageDisplay = useMemo(() => {
    if (
      !isSlippageConfigEnabled ||
      orderType !== 'market' ||
      orderMode === 'close'
    ) {
      return null;
    }
    if (isMaxSlippageLoading) {
      return t('perpsSlippageRowFormatPending', ['--']);
    }
    const maxPct = bpsToPercent(maxSlippageBps);
    if (!isEstimatedSlippageReady || estimatedSlippagePctDisplay === null) {
      return t('perpsSlippageRowFormatPending', [`${maxPct}`]);
    }
    return t('perpsSlippageRowFormat', [
      estimatedSlippagePctDisplay,
      `${maxPct}`,
    ]);
  }, [
    estimatedSlippagePctDisplay,
    isEstimatedSlippageReady,
    isMaxSlippageLoading,
    isSlippageConfigEnabled,
    maxSlippageBps,
    orderMode,
    orderType,
    t,
  ]);

  const slippageTradeProperties = useMemo(
    () => ({
      [PERPS_EVENT_PROPERTY.MAX_SLIPPAGE_PCT]: bpsToPercent(maxSlippageBps),
      [PERPS_EVENT_PROPERTY.MAX_SLIPPAGE_SOURCE]:
        maxSlippageSource === 'user_configured'
          ? PERPS_EVENT_VALUE.MAX_SLIPPAGE_SOURCE.USER_CONFIGURED
          : PERPS_EVENT_VALUE.MAX_SLIPPAGE_SOURCE.DEFAULT,
      ...(estimatedSlippagePct !== null && {
        [PERPS_EVENT_PROPERTY.ESTIMATED_SLIPPAGE_PCT]: estimatedSlippagePct,
      }),
    }),
    [estimatedSlippagePct, maxSlippageBps, maxSlippageSource],
  );

  useLayoutEffect(() => {
    slippageTradePropertiesRef.current = slippageTradeProperties;
  }, [slippageTradeProperties]);

  // Only placing an order (new, or modify that adds size) needs the asset's
  // size grid; Add Funds, TP/SL-only edits and close do not.
  const placesOrder =
    isPrimaryTradeAction &&
    (orderMode === 'new' ||
      (orderMode === 'modify' &&
        Number.parseFloat(orderFormState?.amount.replaceAll(',', '') ?? '') >
          0));
  const isOrderSizeUnavailable = placesOrder && orderSzDecimals === undefined;
  // The lookup settled without the market: the primary button retries it.
  const canRetryMarketInfo = isOrderSizeUnavailable && !isMarketInfoLoading;

  const isModifyLeverageUnavailable =
    orderMode === 'modify' &&
    position !== undefined &&
    (position.leverage.value === undefined ||
      orderFormState?.leverage === undefined);
  const isSubmitDisabled =
    !canRetryMarketInfo &&
    (isModifyLeverageUnavailable ||
      !selectedAddress ||
      feeNotional === undefined ||
      (orderMode === 'new' && isLoadingAccount) ||
      isOrderSizeUnavailable ||
      // Modify and close act on the position: wait until live data confirms it.
      (orderMode !== 'new' && (isLoadingPositions || isPositionSeeded)) ||
      isDepositLoading ||
      isOrderPending ||
      (isPrimaryTradeAction &&
        ((isMarketOrderWithAmount &&
          (isMaxSlippageLoading || !isEstimatedSlippageReady)) ||
          isLimitPriceInvalid ||
          isNearLiquidation ||
          hasInvalidTPSL ||
          isInsufficientFunds ||
          isBelowMinOrderSize ||
          currentPrice <= 0 ||
          (orderMode === 'close' &&
            (orderFormState?.closePercent ?? FULL_CLOSE_PERCENT) <= 0))));

  const maxLeverage = useMemo(() => {
    if (!market) {
      return DEFAULT_MAX_LEVERAGE;
    }
    return parseInt(market.maxLeverage.replace('x', ''), 10);
  }, [market]);

  const initialLeverage = useMemo(() => {
    if (!decodedSymbol || orderMode !== 'new') {
      return undefined;
    }
    const saved =
      savedTradeConfiguration?.leverage ?? TRADING_DEFAULTS.leverage;
    return Math.min(saved, maxLeverage);
  }, [decodedSymbol, orderMode, maxLeverage, savedTradeConfiguration]);

  const existingPositionForOrder = useMemo(() => {
    if (!position) {
      return undefined;
    }
    return {
      size: position.size,
      leverage: position.leverage.value,
      entryPrice: position.entryPrice,
      takeProfitPrice: position.takeProfitPrice,
      stopLossPrice: position.stopLossPrice,
    };
  }, [position]);

  const displayPrice = useMemo(() => {
    if (currentPrice > 0) {
      return formatPerpsFiat(currentPrice, {
        ranges: PRICE_RANGES_UNIVERSAL,
      });
    }
    if (market?.price) {
      const parsedMarketPrice = Number.parseFloat(
        market.price.replace(/[$,]/gu, ''),
      );
      if (Number.isFinite(parsedMarketPrice) && parsedMarketPrice > 0) {
        return formatPerpsFiat(parsedMarketPrice, {
          ranges: PRICE_RANGES_UNIVERSAL,
        });
      }
    }
    return '$0.00';
  }, [currentPrice, market]);

  // 24h change prefers live stream updates when available, with market-data fallback.
  const displayChange = formatSignedChangePercent(
    livePrice?.percentChange24h ?? market?.change24hPercent ?? '',
  );

  // Visible header back button: pop the history stack so the user returns to
  // wherever they came from. Pushing marketDetailPath instead would create a
  // market-detail -> order-entry -> market-detail loop, since the
  // market-detail back button uses navigate(-1).
  const navigateBack = useCallback(() => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      navigate(PREVIOUS_ROUTE);
      return;
    }
    if (decodedSymbol) {
      navigate(
        `${PERPS_MARKET_DETAIL_ROUTE}/${encodeURIComponent(decodedSymbol)}`,
        { replace: true },
      );
      return;
    }
    navigate(DEFAULT_ROUTE, { replace: true });
  }, [decodedSymbol, navigate]);

  const handleBackClick = useCallback(
    (extraState?: Partial<PerpsToastRouteState>) => {
      if (extraState?.pendingOrderSymbol) {
        setPendingOrder({
          symbol: extraState.pendingOrderSymbol,
          filledDescription: extraState.pendingOrderFilledDescription,
        });
      }
      navigateBack();
    },
    [setPendingOrder, navigateBack],
  );

  const getTradeActionToastDescription = useCallback(() => {
    if (orderMode === 'modify' || !orderFormState) {
      return undefined;
    }

    let directionLabel =
      orderFormState.direction === 'long' ? t('perpsLong') : t('perpsShort');

    if (orderMode === 'close' && position?.size) {
      directionLabel =
        Number.parseFloat(position.size) >= 0
          ? t('perpsLong')
          : t('perpsShort');
    }
    const rawAssetSymbol = orderFormState.asset;
    const displayAssetSymbol = getDisplaySymbol(rawAssetSymbol);
    const formattedPositionSize = orderCalculations?.positionSize?.trim();
    if (!formattedPositionSize) {
      return undefined;
    }

    const rawAmount = formattedPositionSize.endsWith(` ${displayAssetSymbol}`)
      ? formattedPositionSize
          .slice(0, -` ${displayAssetSymbol}`.length)
          .trimEnd()
      : formattedPositionSize;

    if (!rawAmount) {
      return undefined;
    }

    return t('perpsToastOrderPlacementSubtitle', [
      directionLabel,
      rawAmount,
      displayAssetSymbol,
    ]);
  }, [orderCalculations, orderFormState, orderMode, position, t]);

  const getClosePartialToastDescription = useCallback(() => {
    if (orderMode !== 'close' || !orderFormState || !position?.size) {
      return undefined;
    }

    const closePercent = orderFormState.closePercent ?? FULL_CLOSE_PERCENT;
    if (closePercent >= FULL_CLOSE_PERCENT) {
      return undefined;
    }

    const positionSize = Math.abs(Number.parseFloat(position.size));
    if (Number.isNaN(positionSize)) {
      return undefined;
    }

    const closeSize = (positionSize * closePercent) / 100;
    const directionLabel = t(
      Number.parseFloat(position.size) >= 0 ? 'perpsLong' : 'perpsShort',
    );

    return t('perpsToastOrderPlacementSubtitle', [
      directionLabel,
      formatNumber(closeSize, {
        minimumFractionDigits: 0,
        maximumFractionDigits: 4,
      }),
      getDisplaySymbol(orderFormState.asset),
    ]);
  }, [formatNumber, orderFormState, orderMode, position, t]);

  const getCloseSuccessToastDescription = useCallback(() => {
    if (orderMode !== 'close' || !position) {
      return undefined;
    }

    const pnlRatio = getPositionPnlRatio(position);
    if (pnlRatio === undefined || Number.isNaN(pnlRatio)) {
      return undefined;
    }

    const formattedPnl = formatPercentWithMinThreshold(pnlRatio);
    if (!formattedPnl) {
      return undefined;
    }

    return t('perpsToastClosePnlSubtitle', [formattedPnl]);
  }, [formatPercentWithMinThreshold, orderMode, position, t]);

  const getCloseFailureToastConfig = useCallback(
    (translatedError?: string, shouldExplainFailure = false) => {
      const closePercent = orderFormState?.closePercent ?? FULL_CLOSE_PERCENT;
      const isPartialClose = closePercent < FULL_CLOSE_PERCENT;

      if (isPartialClose) {
        return {
          key: PERPS_TOAST_KEYS.PARTIAL_CLOSE_FAILED,
          description:
            shouldExplainFailure && translatedError
              ? translatedError
              : t('perpsToastPositionStillActive'),
        };
      }

      return {
        key: PERPS_TOAST_KEYS.CLOSE_FAILED,
        description: translatedError ?? t('somethingWentWrong'),
      };
    },
    [orderFormState?.closePercent, t],
  );

  const handleFormStateChange = useCallback(
    (formState: OrderFormState) => {
      if (decodedSymbol) {
        latestOrderFormStateRef.current = {
          symbol: decodedSymbol,
          formState,
        };
      }
      setSubmitError(null);
      setOrderFormState(formState);
    },
    [decodedSymbol],
  );

  // Records the size input method and that the user has edited the size, used to
  // gate + attribute PERPS_TRANSACTION_CONSIDERED.
  const handleInputMethodChange = useCallback((inputMethod: InputMethod) => {
    lastInputMethodRef.current = inputMethod;
    hasUserEditedSizeRef.current = true;
  }, []);

  const handleCalculationsChange = useCallback(
    (calculations: OrderCalculations) => {
      setOrderCalculations(calculations);
    },
    [],
  );

  const handleDirectionChange = useCallback(
    (direction: OrderDirection) => {
      track(MetaMetricsEventName.PerpsUiInteraction, {
        [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
          PERPS_EVENT_VALUE.INTERACTION_TYPE.TAP,
        [PERPS_EVENT_PROPERTY.DIRECTION]:
          direction === 'long'
            ? PERPS_EVENT_VALUE.DIRECTION.LONG
            : PERPS_EVENT_VALUE.DIRECTION.SHORT,
      });
      if (decodedSymbol) {
        setIgnoredDraftSymbol(decodedSymbol);
        submitRequestToBackground(
          'PerpsController:clearPendingTradeConfiguration',
          [decodedSymbol],
        ).catch(() => {
          // The local reset still takes effect if best-effort cleanup fails.
        });
      }
      setOrderDirection(direction);
    },
    [decodedSymbol, track],
  );

  const handleOrderTypeChange = useCallback((type: OrderType) => {
    setHasUserPickedOrderType(true);
    setOrderType(type);
    submitRequestToBackground('PerpsController:setSelectedOrderType', [
      type,
    ]).catch(() => {
      // The local order type still updates if persistence fails.
    });
  }, []);

  const handleLeverageChange = useCallback(
    (leverage: number) => {
      if (!decodedSymbol) {
        return;
      }
      submitRequestToBackground('PerpsController:saveTradeConfiguration', [
        decodedSymbol,
        leverage,
      ]).catch(() => {
        // The form remains usable if preference persistence fails.
      });
    },
    [decodedSymbol],
  );

  // Draggable divider between the order form and the order book panel. Width is
  // tracked as a percentage of the body so the split stays proportional when the
  // window is resized. Clamped so neither side collapses.
  const handleOrderBookResizeStart = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      // preventDefault suppresses text selection during the drag, but it also
      // suppresses the browser's default focus, so focus the divider explicitly:
      // a mouse user can then fine-tune the split with the arrow keys.
      event.preventDefault();
      event.currentTarget.focus();
      setIsResizingOrderBook(true);
    },
    [],
  );

  // Window listeners are driven by the resizing state so they are always
  // removed on unmount, when resizing stops, or if the mouseup is missed —
  // attaching them imperatively inside mousedown risks leaking the listeners.
  useEffect(() => {
    if (!isResizingOrderBook) {
      return undefined;
    }
    const handleMove = (moveEvent: MouseEvent) => {
      if (!bodyEl) {
        return;
      }
      const rect = bodyEl.getBoundingClientRect();
      // Keep the announced max aligned with the live clamp ceiling while
      // dragging (ResizeObserver also refreshes this on container resize).
      setOrderBookMaxWidthPct(getOrderBookMaxWidthPct(rect.width));
      setOrderBookWidthPct(
        isOrderBookOnLeft
          ? computeOrderBookWidthPctFromLeft(
              rect.left,
              rect.width,
              moveEvent.clientX,
            )
          : computeOrderBookWidthPct(rect.right, rect.width, moveEvent.clientX),
      );
    };
    const handleUp = () => setIsResizingOrderBook(false);
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [isResizingOrderBook, bodyEl, isOrderBookOnLeft]);

  // Re-clamp the stored width when the body resizes (popup resize / expand to
  // fullscreen). Without this, a width set on a wide body would exceed the
  // pixel-aware maximum on a narrower body and spill the panel off-screen.
  // Persist that same effective maximum for aria-valuemax so assistive tech
  // announces the reachable ceiling, not the constant percentage max.
  // Depends on `bodyEl` (callback ref) so setup runs when the body mounts
  // after the markets-loading skeleton — not only on the first commit.
  useEffect(() => {
    if (!bodyEl || typeof ResizeObserver === 'undefined') {
      return undefined;
    }
    const observer = new ResizeObserver(() => {
      const { width } = bodyEl.getBoundingClientRect();
      const maxPct = getOrderBookMaxWidthPct(width);
      setOrderBookMaxWidthPct(maxPct);
      setOrderBookWidthPct((pct) => clampOrderBookWidthPct(pct, width));
    });
    observer.observe(bodyEl);
    return () => observer.disconnect();
  }, [bodyEl]);

  useEffect(() => {
    if (!isChartOpen || !bodyEl || typeof ResizeObserver === 'undefined') {
      return undefined;
    }
    const form = formRef.current;
    const cta = ctaRef.current;
    if (!form || !cta) {
      return undefined;
    }
    const updateBounds = () => {
      const { left, width } = form.getBoundingClientRect();
      cta.style.left = `${left}px`;
      cta.style.width = `${width}px`;
    };
    updateBounds();
    const observer = new ResizeObserver(updateBounds);
    observer.observe(form);
    window.addEventListener('resize', updateBounds);
    bodyEl.addEventListener('scroll', updateBounds);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateBounds);
      bodyEl.removeEventListener('scroll', updateBounds);
      cta.style.removeProperty('left');
      cta.style.removeProperty('width');
    };
  }, [bodyEl, isChartOpen, isOrderBookOnLeft]);

  const handleOrderBookResizeKeyDown = useCallback(
    (event: React.KeyboardEvent) => {
      const containerWidth = bodyEl?.getBoundingClientRect().width;
      const maxPct = getOrderBookMaxWidthPct(containerWidth);
      setOrderBookMaxWidthPct(maxPct);
      switch (event.key) {
        case 'ArrowLeft':
          event.preventDefault();
          setOrderBookWidthPct((width) =>
            clampOrderBookWidthPct(
              isOrderBookOnLeft
                ? width - ORDER_BOOK_RESIZE_STEP_PCT
                : width + ORDER_BOOK_RESIZE_STEP_PCT,
              containerWidth,
            ),
          );
          break;
        case 'ArrowRight':
          event.preventDefault();
          setOrderBookWidthPct((width) =>
            clampOrderBookWidthPct(
              isOrderBookOnLeft
                ? width + ORDER_BOOK_RESIZE_STEP_PCT
                : width - ORDER_BOOK_RESIZE_STEP_PCT,
              containerWidth,
            ),
          );
          break;
        case 'Home':
          event.preventDefault();
          setOrderBookWidthPct(maxPct);
          break;
        case 'End':
          event.preventDefault();
          setOrderBookWidthPct(ORDER_BOOK_MIN_WIDTH_PCT);
          break;
        default:
          break;
      }
    },
    [bodyEl, isOrderBookOnLeft],
  );

  const handleToggleOrderBook = useCallback(() => {
    const next = !isOrderBookOpen;
    setIsOrderBookOpen(next);
    submitRequestToBackground('PerpsController:setProLayoutPreferences', [
      { orderBookExpanded: next },
    ]).catch((error) =>
      console.error('Failed to persist order book open state', error),
    );
    // Tracking is a side effect and must run outside the state updater (updaters
    // must be pure and may be invoked more than once). Specific open/close values
    // keep dark-launch open-rate measurable (generic TAP cannot).
    track(MetaMetricsEventName.PerpsUiInteraction, {
      [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]: next
        ? PERPS_EVENT_VALUE.INTERACTION_TYPE.ORDER_BOOK_OPENED
        : PERPS_EVENT_VALUE.INTERACTION_TYPE.ORDER_BOOK_CLOSED,
      ...(decodedSymbol && {
        [PERPS_EVENT_PROPERTY.ASSET]: decodedSymbol,
      }),
    });
  }, [isOrderBookOpen, track, decodedSymbol]);

  const handleToggleChart = useCallback(() => {
    const next = !isChartOpen;
    setIsChartOpen(next);
    submitRequestToBackground('PerpsController:setProLayoutPreferences', [
      { chartExpanded: next },
    ]).catch((error) =>
      console.error('Failed to persist chart open state', error),
    );
    track(MetaMetricsEventName.PerpsUiInteraction, {
      [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]: next
        ? PERPS_EVENT_VALUE.INTERACTION_TYPE.CHART_OPENED
        : PERPS_EVENT_VALUE.INTERACTION_TYPE.CHART_CLOSED,
      ...(decodedSymbol && {
        [PERPS_EVENT_PROPERTY.ASSET]: decodedSymbol,
      }),
    });
  }, [isChartOpen, track, decodedSymbol]);

  // Tapping an order-book price turns the order into a limit order prefilled
  // with that price. Switching the type is a no-op when already on limit.
  const handleOrderBookPriceSelect = useCallback(
    (price: string) => {
      handleOrderTypeChange('limit');
      setLimitPricePrefill({ price });
    },
    [handleOrderTypeChange],
  );

  // The position closed after this form rendered: say so, drop it from the
  // view and leave rather than fall through to placing a new order.
  const notifyPositionAlreadyClosed = usePerpsPositionAlreadyClosed();
  const handlePositionAlreadyClosed = useCallback(() => {
    notifyPositionAlreadyClosed();
    handleBackClick();
  }, [notifyPositionAlreadyClosed, handleBackClick]);

  const handleOrderSubmit = useCallback(async () => {
    if (!isEligible) {
      setIsGeoBlockModalOpen(true);
      return;
    }
    if (!orderFormState || !selectedAddress || currentPrice <= 0) {
      return;
    }

    if (orderMode !== 'new' && !position) {
      hasSubmittedOrderRef.current = true;
      handlePositionAlreadyClosed();
      return;
    }
    if (isModifyLeverageUnavailable || orderFormState.leverage === undefined) {
      return;
    }

    if (
      isMarketOrderWithAmount &&
      (isMaxSlippageLoading || !isEstimatedSlippageReady)
    ) {
      return;
    }

    if (exceedsMaxSlippage && typeof estimatedSlippageBps === 'number') {
      const estPct = bpsToPercent(estimatedSlippageBps);
      const maxPct = bpsToPercent(maxSlippageBps);
      const message = t('perpsSlippageExceedsMax', [
        estPct.toFixed(2),
        maxPct.toFixed(2),
      ]);
      setSubmitError(message);
      // Slippage limit blocks the order and shows an inline error.
      trackPerpsErrorScreenViewed(
        track,
        PERPS_EVENT_VALUE.ERROR_TYPE.VALIDATION,
        PERPS_EVENT_VALUE.SCREEN_NAME.PERPS_ORDER,
      );
      track(MetaMetricsEventName.PerpsUiInteraction, {
        [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
          PERPS_EVENT_VALUE.INTERACTION_TYPE.SLIPPAGE_LIMIT_BLOCKED_ORDER,
        [PERPS_EVENT_PROPERTY.ASSET]: orderFormState.asset,
        [PERPS_EVENT_PROPERTY.MAX_SLIPPAGE_PCT]: maxPct,
        [PERPS_EVENT_PROPERTY.ESTIMATED_SLIPPAGE_PCT]: estPct,
        [PERPS_EVENT_PROPERTY.MAX_SLIPPAGE_SOURCE]:
          maxSlippageSource === 'user_configured'
            ? PERPS_EVENT_VALUE.MAX_SLIPPAGE_SOURCE.USER_CONFIGURED
            : PERPS_EVENT_VALUE.MAX_SLIPPAGE_SOURCE.DEFAULT,
      });
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);
    // The user committed: leaving after this point is not an abandonment.
    hasSubmittedOrderRef.current = true;

    const tradeActionToastDescription = getTradeActionToastDescription();
    const closePartialToastDescription = getClosePartialToastDescription();
    const closeSuccessToastDescription =
      getCloseSuccessToastDescription() ?? tradeActionToastDescription;
    const closePercent = orderFormState.closePercent ?? FULL_CLOSE_PERCENT;
    const isPartialClose =
      orderMode === 'close' && closePercent < FULL_CLOSE_PERCENT;

    const shouldShowOrderSubmissionToasts =
      shouldShowPerpsOrderSubmissionToasts(hasPendingPerpsDeposit);
    let inProgressToastKey: PerpsToastKey | undefined;
    let inProgressToastDescription: string | undefined;
    if (orderMode === 'close') {
      inProgressToastKey = isPartialClose
        ? PERPS_TOAST_KEYS.PARTIAL_CLOSE_IN_PROGRESS
        : PERPS_TOAST_KEYS.CLOSE_IN_PROGRESS;
      inProgressToastDescription = isPartialClose
        ? closePartialToastDescription
        : tradeActionToastDescription;
    } else {
      inProgressToastKey =
        orderMode === 'new' && !shouldShowOrderSubmissionToasts
          ? undefined
          : ORDER_MODE_TOAST_KEYS[orderMode].inProgress;
      inProgressToastDescription =
        orderMode === 'new' ? tradeActionToastDescription : undefined;
    }
    if (inProgressToastKey) {
      replacePerpsToastByKey({
        key: inProgressToastKey,
        ...(inProgressToastDescription
          ? { description: inProgressToastDescription }
          : {}),
      });
    }

    // Controller `{ success: false }` already ran submitted/terminal analytics —
    // surface UI only. Transport throws still use catch + client PerpsError.
    const surfaceControllerFailure = (error: unknown) => {
      if (
        orderMode !== 'new' &&
        isPerpsErrorCode(error, PERPS_ERROR_CODES.POSITION_NOT_FOUND)
      ) {
        handlePositionAlreadyClosed();
        return;
      }
      // The submission did not go through and the user stays on the form, so
      // this is no longer a committed flow: re-arm abandon tracking, otherwise
      // one failed submit suppresses every later abandonment on this page.
      hasSubmittedOrderRef.current = false;
      if (inProgressToastKey) {
        hidePerpsToast();
      }
      // Every controller-failure / transport-throw path surfaces an error here,
      // so emit the error screen view for all of them.
      trackPerpsErrorScreenViewed(
        track,
        PERPS_EVENT_VALUE.ERROR_TYPE.BACKEND,
        PERPS_EVENT_VALUE.SCREEN_NAME.PERPS_ORDER,
      );
      const translatedError = translatePerpsError(
        error,
        t as (key: string, substitutions?: string[]) => string,
      );
      if (orderMode === 'close') {
        const shouldExplainFailure =
          orderFormState.type === 'market' && isSlippageFailure(error);
        if (isPartialClose) {
          setSubmitError(translatedError ?? t('somethingWentWrong'));
        }
        replacePerpsToastByKey(
          getCloseFailureToastConfig(
            translatedError ?? undefined,
            shouldExplainFailure,
          ),
        );
        return;
      }
      const failedToastKey = ORDER_MODE_TOAST_KEYS[orderMode].failed;
      const failedToastDescription =
        translatedError ??
        (failedToastKey === PERPS_TOAST_KEYS.ORDER_FAILED
          ? t('perpsToastOrderFailedDescriptionFallback')
          : t('somethingWentWrong'));
      replacePerpsToastByKey({
        key: failedToastKey,
        description: failedToastDescription,
      });
    };

    // Modify (add size) and new orders attach the same tracking payload.
    const buildSubmittedOrderParams = (): OrderParams => {
      const szDecimals = marketInfo?.szDecimals;
      const orderSize =
        szDecimals === undefined
          ? undefined
          : getOrderFormPositionSize(orderFormState, currentPrice, szDecimals);
      if (orderSize === undefined) {
        // Placement stays disabled until market info supplies size precision.
        throw new Error('Perps order size is unavailable');
      }
      const orderParams = formStateToOrderParams(
        orderFormState,
        currentPrice,
        orderMode,
        orderSize,
        position?.size,
        submittedMaxSlippageBps,
      );
      orderParams.trackingData = buildTrackingData({
        totalFee: orderCalculations?.estimatedFees ?? 0,
        marketPrice: currentPrice,
        vipTier,
        vipDiscount: metamaskFeeRateDiscountPercentage,
        feeSource: feeResult?.feeSource,
        hlFeeRate: protocolFeeRate,
        tradeAction: derivePerpsTradeAction(
          position ? getPositionDirection(position.size) : null,
          orderFormState.direction,
          position
            ? {
                orderSize: Number.parseFloat(
                  orderParams.size.replaceAll(',', ''),
                ),
                positionSize: Number.parseFloat(
                  position.size.replaceAll(',', ''),
                ),
              }
            : undefined,
        ),
        ...(orderFormState.type === 'market'
          ? {
              maxSlippageBps: orderParams.maxSlippageBps,
              maxSlippageSource: submittedMaxSlippageSource,
              estimatedSlippageBps:
                typeof estimatedSlippageBps === 'number'
                  ? estimatedSlippageBps
                  : undefined,
            }
          : {}),
      });
      return orderParams;
    };

    try {
      if (orderMode === 'close' && position) {
        const closePercentage = closePercent;
        const closeNotionalUsd =
          Math.abs(Number.parseFloat(position.size)) *
          currentPrice *
          (closePercentage / 100);
        const closeEstimatedFees = closeNotionalUsd * (currentFeeRate ?? 0);

        const closeParams = buildClosePositionParams(
          orderFormState,
          currentPrice,
          position.size,
          marketInfo?.szDecimals,
        );
        closeParams.trackingData = buildTrackingData({
          totalFee: closeEstimatedFees,
          marketPrice: currentPrice,
          vipTier,
          vipDiscount: metamaskFeeRateDiscountPercentage,
          feeSource: feeResult?.feeSource,
          hlFeeRate: protocolFeeRate,
          maxSlippageBps: closeParams.maxSlippageBps,
          maxSlippageSource: PERPS_EVENT_VALUE.MAX_SLIPPAGE_SOURCE.DEFAULT,
        });
        const result = await submitRequestToBackground<PerpsBackgroundResult>(
          'perpsClosePosition',
          [closeParams],
        );
        if (!result.success) {
          surfaceControllerFailure(
            createPerpsBackgroundError(
              result,
              'Failed to close position',
              closeParams.maxSlippageBps,
            ),
          );
          return;
        }
        // Navigate only on success. Staying on the form on failure lets the
        // catch block surface the inline error (setSubmitError for partial
        // close) and the failure toast renders on the current page.
        handleBackClick();
        replacePerpsToastByKey({
          key: isPartialClose
            ? PERPS_TOAST_KEYS.PARTIAL_CLOSE_SUCCESS
            : PERPS_TOAST_KEYS.TRADE_SUCCESS,
          description: closeSuccessToastDescription,
        });
        return;
      } else if (orderMode === 'modify' && position) {
        const marginAmount =
          Number.parseFloat(orderFormState.amount.replaceAll(',', '')) || 0;

        if (marginAmount > 0) {
          const orderParams = buildSubmittedOrderParams();
          // Emit the submit-in-progress toast here (not via route state).
          replacePerpsToastByKey({
            key: PERPS_TOAST_KEYS.SUBMIT_IN_PROGRESS,
            ...(tradeActionToastDescription
              ? { description: tradeActionToastDescription }
              : {}),
          });
          const result = await submitRequestToBackground<PerpsBackgroundResult>(
            'perpsPlaceOrder',
            [orderParams],
          );
          if (!result.success) {
            surfaceControllerFailure(
              createPerpsBackgroundError(
                result,
                'Failed to add to position',
                orderParams.maxSlippageBps,
              ),
            );
            return;
          }
          // Navigate only on success. On failure, stay on the form so the
          // catch block's failure toast renders on the current page.
          handleBackClick();

          submitRequestToBackground('PerpsController:saveTradeConfiguration', [
            orderFormState.asset,
            orderFormState.leverage,
          ]).catch((e) => {
            console.warn('[Perps] Save trade configuration failed:', e);
          });
          replacePerpsToastByKey({
            key: PERPS_TOAST_KEYS.ORDER_PLACED,
            description: tradeActionToastDescription,
          });
          return;
        }

        const { takeProfitPrice, stopLossPrice } = normalizeTpslPrices({
          takeProfitPrice: orderFormState.autoCloseEnabled
            ? orderFormState.takeProfitPrice
            : undefined,
          stopLossPrice: orderFormState.autoCloseEnabled
            ? orderFormState.stopLossPrice
            : undefined,
        });
        // Emit the update-in-progress toast here (not via route state).
        replacePerpsToastByKey({ key: PERPS_TOAST_KEYS.UPDATE_IN_PROGRESS });
        const positionSize = Math.abs(Number.parseFloat(position.size)) || 0;
        const result = await submitRequestToBackground<PerpsBackgroundResult>(
          'perpsUpdatePositionTPSL',
          [
            {
              symbol: orderFormState.asset,
              takeProfitPrice,
              stopLossPrice,
              trackingData: buildTpslTrackingData({
                direction:
                  Number.parseFloat(position.size) >= 0 ? 'long' : 'short',
                source: PERPS_EVENT_VALUE.SOURCE.TRADE_SCREEN,
                positionSize,
                isEditingExistingPosition: Boolean(
                  position.takeProfitPrice || position.stopLossPrice,
                ),
              }),
            },
          ],
        );
        if (!result.success) {
          surfaceControllerFailure(
            createPerpsBackgroundError(result, 'Failed to update TP/SL'),
          );
          return;
        }
        replacePerpsToastByKey({
          key: PERPS_TOAST_KEYS.UPDATE_SUCCESS,
        });
        handleBackClick();
        return;
      }

      const orderParams = buildSubmittedOrderParams();
      // Do not re-emit SUBMIT_IN_PROGRESS via route state — it was already
      // emitted above by replacePerpsToastByKey. Re-emitting from the
      // market-detail useEffect races with the ORDER_SUBMITTED replace below
      // and can leave the toast stuck at "Submitting your trade".
      //
      // Market orders with TP/SL on a new (or flipping) position route through
      // the two-step flow used by mobile: place the market order without
      // TP/SL, then call `perpsUpdatePositionTPSL` so the controller submits
      // the trigger orders under `grouping: 'positionTpsl'`. Sending TP/SL in
      // the same `placeOrder` call falls back to the controller's
      // `normalTpsl` default, which leaves the resulting trigger orders
      // tagged `isPositionTpsl: false` and breaks the auto-close/orders
      // partition on the market-detail page.
      const shouldHandleTpslSeparately =
        (orderParams.takeProfitPrice || orderParams.stopLossPrice) &&
        orderFormState.type === 'market' &&
        (!position ||
          parseFloat(position.size.replaceAll(',', '')) === 0 ||
          willFlipPosition(position, orderParams));
      const placeOrderParams = shouldHandleTpslSeparately
        ? (() => {
            const stripped = { ...orderParams };
            delete stripped.takeProfitPrice;
            delete stripped.stopLossPrice;
            return stripped;
          })()
        : orderParams;
      const result = await submitRequestToBackground<PerpsBackgroundResult>(
        'perpsPlaceOrder',
        [placeOrderParams],
      );
      if (!result.success) {
        surfaceControllerFailure(
          createPerpsBackgroundError(
            result,
            'Failed to place order',
            orderParams.maxSlippageBps,
          ),
        );
        return;
      }
      if (orderMode === 'new') {
        submitRequestToBackground(
          'PerpsController:clearPendingTradeConfiguration',
          [orderFormState.asset],
        ).catch(() => {
          // placeOrder already clears the controller draft; this is defensive.
        });
      }
      if (consumeUnfundedDepositFunnel(selectedAddress)) {
        track(MetaMetricsEventName.PerpsUiInteraction, {
          [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
            PERPS_EVENT_VALUE.INTERACTION_TYPE.TRADE_SUBMITTED_AFTER_DEPOSIT,
          [PERPS_EVENT_PROPERTY.HAS_PERP_BALANCE]: true,
          ...(decodedSymbol
            ? { [PERPS_EVENT_PROPERTY.ASSET]: decodedSymbol }
            : {}),
        });
      }
      if (shouldHandleTpslSeparately) {
        const { takeProfitPrice: cleanTp, stopLossPrice: cleanSl } =
          normalizeTpslPrices({
            takeProfitPrice: orderParams.takeProfitPrice,
            stopLossPrice: orderParams.stopLossPrice,
          });
        const tpslResult =
          await submitRequestToBackground<PerpsBackgroundResult>(
            'perpsUpdatePositionTPSL',
            [
              {
                symbol: orderFormState.asset,
                takeProfitPrice: cleanTp,
                stopLossPrice: cleanSl,
                trackingData: buildTpslTrackingData({
                  direction: orderFormState.direction,
                  source: PERPS_EVENT_VALUE.SOURCE.TRADE_SCREEN,
                  // After a flip the resulting position is what the order
                  // overshot the old one by, not the full order size. The
                  // controller publishes this as the risk event's
                  // `position_size`.
                  positionSize: Math.max(
                    (Math.abs(Number.parseFloat(orderParams.size)) || 0) -
                      (positionSizeAbs ?? 0),
                    0,
                  ),
                  // New/flip market attach — not editing an existing TP/SL set.
                  isEditingExistingPosition: false,
                }),
              },
            ],
          );
        if (!tpslResult.success) {
          // The market order already filled — treat as "position opened,
          // TP/SL not set": show the TP/SL-specific failure toast and
          // navigate back to the market detail page so the user can attach
          // TP/SL from the open position rather than re-submitting the
          // order form (which would open a duplicate position).
          const tpslMessage =
            tpslResult.error || 'Failed to attach TP/SL to position';
          const translatedTpslError = translatePerpsError(
            createPerpsBackgroundError(tpslResult, tpslMessage),
            t as (key: string, substitutions?: string[]) => string,
          );
          replacePerpsToastByKey({
            key: PERPS_TOAST_KEYS.UPDATE_FAILED,
            description: translatedTpslError ?? tpslMessage,
          });
          // TP/SL attach failed after the order filled — surfaced via toast.
          trackPerpsErrorScreenViewed(
            track,
            PERPS_EVENT_VALUE.ERROR_TYPE.BACKEND,
            PERPS_EVENT_VALUE.SCREEN_NAME.PERPS_ORDER,
          );
          handleBackClick();
          return;
        }
      }
      // Navigate only on success. On failure, stay on the form so the catch
      // block's failure toast renders on the current page. Navigating before
      // the await previously unmounted this page and orphaned the Promise
      // response, leaving the "Submitting your trade" toast stuck forever.
      handleBackClick(
        orderFormState.type === 'market'
          ? {
              pendingOrderSymbol: orderFormState.asset,
              pendingOrderFilledDescription: tradeActionToastDescription,
            }
          : undefined,
      );

      submitRequestToBackground('PerpsController:saveTradeConfiguration', [
        orderFormState.asset,
        orderFormState.leverage,
      ]).catch((e) => {
        console.warn('[Perps] Save trade configuration failed:', e);
      });

      if (shouldShowOrderSubmissionToasts) {
        replacePerpsToastByKey({
          key:
            orderFormState.type === 'limit'
              ? PERPS_TOAST_KEYS.ORDER_PLACED
              : PERPS_TOAST_KEYS.ORDER_SUBMITTED,
          description: tradeActionToastDescription,
          autoHideTime: 3000,
        });
      }
    } catch (error) {
      // Transport/background throws never reach the controller trade/close
      // submitted/terminal pipeline — keep client PerpsError for that gap.
      // Controller `{ success: false }` is handled above via surfaceControllerFailure.
      const rawErrorMessage =
        error instanceof Error ? error.message : t('somethingWentWrong');
      track(MetaMetricsEventName.PerpsError, {
        [PERPS_EVENT_PROPERTY.ERROR_TYPE]: PERPS_EVENT_VALUE.ERROR_TYPE.BACKEND,
        [PERPS_EVENT_PROPERTY.ERROR_MESSAGE]: rawErrorMessage,
      });
      const failure =
        error instanceof Error ? error : new Error(rawErrorMessage);
      if (orderFormState.type === 'market') {
        Object.assign(failure, {
          maxSlippageBps:
            orderMode === 'close'
              ? ORDER_SLIPPAGE_CONFIG.DefaultMarketSlippageBps
              : submittedMaxSlippageBps,
        });
      }
      surfaceControllerFailure(failure);
    } finally {
      setIsSubmitting(false);
    }
  }, [
    isModifyLeverageUnavailable,
    isEligible,
    orderFormState,
    orderMode,
    orderCalculations,
    position,
    selectedAddress,
    decodedSymbol,
    currentPrice,
    getTradeActionToastDescription,
    getClosePartialToastDescription,
    getCloseSuccessToastDescription,
    getCloseFailureToastConfig,
    handleBackClick,
    handlePositionAlreadyClosed,
    track,
    hidePerpsToast,
    replacePerpsToastByKey,
    t,
    currentFeeRate,
    protocolFeeRate,
    hasPendingPerpsDeposit,
    marketInfo?.szDecimals,
    vipTier,
    metamaskFeeRateDiscountPercentage,
    feeResult,
    exceedsMaxSlippage,
    estimatedSlippageBps,
    maxSlippageBps,
    maxSlippageSource,
    submittedMaxSlippageBps,
    submittedMaxSlippageSource,
    positionSizeAbs,
    buildTrackingData,
    buildTpslTrackingData,
    isMarketOrderWithAmount,
    isMaxSlippageLoading,
    isEstimatedSlippageReady,
  ]);

  /**
   * Emits the Add funds click. Called before the eligibility branch so a
   * geo-blocked click still lands in the funnel — that dismissal is the
   * drop-off this instrumentation exists to measure.
   */
  const trackDepositCta = useCallback(
    ({
      buttonLocation,
      isFunded,
      outcome,
    }: {
      buttonLocation: PerpsButtonLocation;
      isFunded: boolean;
      outcome: PerpsDepositClickOutcome;
    }) => {
      if (!isFunded && selectedAddress) {
        markUnfundedDepositFunnel(selectedAddress);
      }
      track(MetaMetricsEventName.PerpsUiInteraction, {
        [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
          PERPS_EVENT_VALUE.INTERACTION_TYPE.BUTTON_CLICKED,
        [PERPS_EVENT_PROPERTY.BUTTON_CLICKED]:
          PERPS_EVENT_VALUE.BUTTON_CLICKED.DEPOSIT,
        [PERPS_EVENT_PROPERTY.BUTTON_LOCATION]: buttonLocation,
        [PERPS_EVENT_PROPERTY.HAS_PERP_BALANCE]: isFunded,
        [PERPS_EVENT_PROPERTY.DEPOSIT_CLICK_OUTCOME]: outcome,
        ...(decodedSymbol
          ? { [PERPS_EVENT_PROPERTY.ASSET]: decodedSymbol }
          : {}),
      });
    },
    [decodedSymbol, selectedAddress, track],
  );

  const handlePrimaryAction = useCallback(async () => {
    await gate(async () => {
      if (canRetryMarketInfo) {
        retryMarketInfo();
        return;
      }
      if (hasNoAvailableBalance) {
        if (!isEligible) {
          trackDepositCta({
            buttonLocation: PERPS_EVENT_VALUE.BUTTON_LOCATION.ORDER_FORM_FOOTER,
            isFunded: false,
            outcome: PERPS_EVENT_VALUE.DEPOSIT_CLICK_OUTCOME.GEO_BLOCK_MODAL,
          });
          setIsGeoBlockModalOpen(true);
          return;
        }
        if (!selectedAddress || isDepositLoading) {
          return;
        }

        trackDepositCta({
          buttonLocation: PERPS_EVENT_VALUE.BUTTON_LOCATION.ORDER_FORM_FOOTER,
          isFunded: false,
          outcome: PERPS_EVENT_VALUE.DEPOSIT_CLICK_OUTCOME.DEPOSIT,
        });
        await triggerDeposit();
        return;
      }

      await handleOrderSubmit();
    });
  }, [
    gate,
    canRetryMarketInfo,
    retryMarketInfo,
    handleOrderSubmit,
    hasNoAvailableBalance,
    isDepositLoading,
    isEligible,
    selectedAddress,
    trackDepositCta,
    triggerDeposit,
  ]);

  const handleAddFunds = useCallback(async () => {
    await gate(async () => {
      if (isLoadingAccount) {
        return;
      }
      if (!isEligible) {
        trackDepositCta({
          buttonLocation: PERPS_EVENT_VALUE.BUTTON_LOCATION.AMOUNT_INPUT,
          isFunded: !hasNoAvailableBalance,
          outcome: PERPS_EVENT_VALUE.DEPOSIT_CLICK_OUTCOME.GEO_BLOCK_MODAL,
        });
        setIsGeoBlockModalOpen(true);
        return;
      }
      if (!selectedAddress || isDepositLoading) {
        return;
      }

      trackDepositCta({
        buttonLocation: PERPS_EVENT_VALUE.BUTTON_LOCATION.AMOUNT_INPUT,
        isFunded: !hasNoAvailableBalance,
        outcome: PERPS_EVENT_VALUE.DEPOSIT_CLICK_OUTCOME.DEPOSIT,
      });

      await triggerDeposit();
    });
  }, [
    gate,
    hasNoAvailableBalance,
    isLoadingAccount,
    isDepositLoading,
    isEligible,
    selectedAddress,
    trackDepositCta,
    triggerDeposit,
  ]);

  const handleFormSubmit = useCallback(
    (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (isSubmitDisabled) {
        return;
      }
      handlePrimaryAction().catch(() => {
        // Errors are surfaced via the page's submit-error state / toast system.
      });
    },
    [handlePrimaryAction, isSubmitDisabled],
  );

  if (!isPerpsExperienceAvailable) {
    return <Navigate to={DEFAULT_ROUTE} replace />;
  }
  if (!symbol || !decodedSymbol) {
    return <Navigate to={DEFAULT_ROUTE} replace />;
  }
  if (!marketCatalogReady) {
    return <PerpsDetailPageSkeleton />;
  }
  if (!market) {
    return (
      <Box className="main-container asset__container">
        <Box paddingLeft={2} paddingBottom={4} paddingTop={4}>
          <Box
            data-testid="perps-order-entry-back-button"
            onClick={() => handleBackClick()}
            aria-label={t('back')}
            className="cursor-pointer p-2"
          >
            <Icon
              name={IconName.ArrowLeft}
              size={IconSize.Sm}
              color={IconColor.IconAlternative}
            />
          </Box>
        </Box>
        <Box
          flexDirection={BoxFlexDirection.Column}
          alignItems={BoxAlignItems.Center}
          justifyContent={BoxJustifyContent.Center}
          padding={4}
        >
          <Text variant={TextVariant.HeadingMd} color={TextColor.TextDefault}>
            {t('perpsMarketNotFound')}
          </Text>
        </Box>
      </Box>
    );
  }

  // The market and position lookups above are case-insensitive, but the
  // controller resolves positions by exact symbol. Canonicalize a mis-cased
  // route (deeplink or typed URL) so close and TP/SL submits don't fail with
  // POSITION_NOT_FOUND for an open position.
  if (market.symbol !== decodedSymbol) {
    return (
      <Navigate
        to={{
          pathname: `${PERPS_ORDER_ENTRY_ROUTE}/${encodeURIComponent(market.symbol)}`,
          search: searchParams.toString(),
        }}
        replace
      />
    );
  }

  const displayName = getDisplaySymbol(market.symbol);
  const isLong = orderDirection === 'long';
  const submitButtonText = (() => {
    if (hasNoAvailableBalance) {
      return t('perpsAddFundsToTrade');
    }

    switch (orderMode) {
      case 'modify':
        return t('perpsModifyPosition');
      case 'close':
        return t('perpsClosePosition');
      default:
        return isLong
          ? t('perpsOpenLong', [displayName])
          : t('perpsOpenShort', [displayName]);
    }
  })();

  let resolvedButtonText = submitButtonText;
  if (canRetryMarketInfo) {
    resolvedButtonText = t('tryAgain');
  } else if (isPrimaryTradeAction) {
    if (isBelowMinOrderSize) {
      resolvedButtonText = t('perpsMinOrderSize', [
        `$${PERPS_MIN_MARKET_ORDER_USD}`,
      ]);
    } else if (isInsufficientFunds) {
      resolvedButtonText = t('insufficientFundsSend');
    }
  }

  // The keys are structural: they let React move these panes when the layout
  // preference flips instead of remounting them and discarding a part-filled
  // order form.
  const formPane = (
    <form
      ref={formRef}
      key="form"
      style={{
        minWidth: isOrderBookOpen ? ORDER_BOOK_FORM_MIN_WIDTH_PX : undefined,
      }}
      className={twMerge(
        'flex min-w-0 flex-1 flex-col',
        isChartOpen ? 'min-h-full' : 'h-full overflow-hidden',
      )}
      onSubmit={handleFormSubmit}
    >
      {/* Scrollable form */}
      <Box
        paddingLeft={4}
        paddingRight={4}
        paddingBottom={4}
        style={{
          paddingBottom: isChartOpen ? FIXED_CTA_CLEARANCE_PX : undefined,
        }}
        flexDirection={BoxFlexDirection.Column}
        gap={4}
        data-testid="perps-order-form-content"
        className={twMerge(
          'overflow-x-hidden',
          !isChartOpen && 'flex-1 overflow-y-auto',
          isOrderPending && 'pointer-events-none opacity-50',
        )}
      >
        {orderMode === 'new' && (
          <DirectionTabs
            direction={orderDirection}
            onDirectionChange={handleDirectionChange}
          />
        )}
        <OrderEntry
          asset={decodedSymbol}
          currentPrice={currentPrice}
          markPrice={markPrice}
          marginTiers={marketInfo?.marginTiers}
          maxLeverage={maxLeverage}
          availableBalance={availableBalance}
          initialDirection={orderDirection}
          showSubmitButton={false}
          showOrderSummary={false}
          onFormStateChange={handleFormStateChange}
          onInputMethodChange={handleInputMethodChange}
          onCalculationsChange={handleCalculationsChange}
          mode={orderMode}
          orderType={orderType}
          existingPosition={existingPositionForOrder}
          midPrice={topOfBook?.midPrice}
          onOrderTypeChange={handleOrderTypeChange}
          onAddFunds={handleAddFunds}
          isLoadingAccount={isLoadingAccount}
          hasNoAvailableBalance={hasNoAvailableBalance}
          initialLeverage={initialLeverage}
          initialDraft={restoredOrderDraft}
          onLeverageChange={handleLeverageChange}
          autoFocusUsd={orderMode !== 'close'}
          autoFocusLimitPrice={orderMode !== 'close'}
          sizeDecimals={marketInfo?.szDecimals}
          limitPricePrefill={limitPricePrefill ?? undefined}
        />
        {orderCalculations && (
          <OrderSummary
            marginRequired={orderCalculations.marginRequired}
            estimatedFees={orderCalculations.estimatedFees}
            originalEstimatedFees={originalEstimatedFees}
            liquidationPrice={orderCalculations.liquidationPrice}
            metamaskFeeRateDiscountPercentage={
              metamaskFeeRateDiscountPercentage
            }
            feeSource={feeResult?.feeSource}
            metamaskFeeRate={metamaskFeeRate}
            originalMetamaskFeeRate={originalMetamaskFeeRate}
            protocolFeeRate={protocolFeeRate}
            protocolFeeLabel={protocolFeeLabel}
            showSlippageRow={
              isSlippageConfigEnabled &&
              orderType === 'market' &&
              orderMode !== 'close'
            }
            slippageDisplay={slippageDisplay}
            exceedsMaxSlippage={exceedsMaxSlippage}
            isSlippageRowDisabled={isMaxSlippageLoading}
            onSlippageClick={() => {
              if (isMaxSlippageLoading) {
                return;
              }
              setIsSlippageModalOpen(true);
              track(MetaMetricsEventName.PerpsUiInteraction, {
                [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
                  PERPS_EVENT_VALUE.INTERACTION_TYPE.SLIPPAGE_CONFIG_OPENED,
                [PERPS_EVENT_PROPERTY.ASSET]: decodedSymbol,
                [PERPS_EVENT_PROPERTY.MAX_SLIPPAGE_PCT]:
                  bpsToPercent(maxSlippageBps),
                [PERPS_EVENT_PROPERTY.MAX_SLIPPAGE_SOURCE]:
                  maxSlippageSource === 'user_configured'
                    ? PERPS_EVENT_VALUE.MAX_SLIPPAGE_SOURCE.USER_CONFIGURED
                    : PERPS_EVENT_VALUE.MAX_SLIPPAGE_SOURCE.DEFAULT,
              });
            }}
          />
        )}
        {submitError && (
          <Text
            variant={TextVariant.BodySm}
            color={TextColor.ErrorDefault}
            data-testid="perps-order-submit-error"
          >
            {submitError}
          </Text>
        )}
      </Box>

      <Box
        ref={ctaRef}
        paddingLeft={4}
        paddingRight={4}
        paddingBottom={4}
        paddingTop={3}
        className={twMerge(
          'bottom-0 z-10 bg-background-default',
          isChartOpen ? 'fixed left-0 w-full' : 'sticky shrink-0',
        )}
      >
        {hasNoAvailableBalance && (
          <Text
            variant={TextVariant.BodySm}
            color={TextColor.TextAlternative}
            data-testid="perps-unfunded-add-funds-hint"
          >
            {t('perpsAddFundsHint', [`$${PERPS_MIN_MARKET_ORDER_USD}`])}
          </Text>
        )}
        <Button
          type="submit"
          variant={ButtonVariant.Primary}
          size={ButtonSize.Lg}
          disabled={isSubmitDisabled}
          className={twMerge(
            'w-full',
            isSubmitDisabled && 'cursor-not-allowed opacity-70',
          )}
          data-testid="submit-order-button"
        >
          {isOrderPending ? t('perpsSubmitting') : resolvedButtonText}
        </Button>
      </Box>
    </form>
  );

  // Draggable divider: resize the order book / form split.
  const resizeDivider =
    isOrderBookEnabled && isOrderBookOpen ? (
      <div
        key="divider"
        role="separator"
        aria-orientation="vertical"
        aria-label={t('perpsOrderBookResize')}
        aria-valuenow={Math.round(orderBookWidthPct)}
        aria-valuemin={ORDER_BOOK_MIN_WIDTH_PCT}
        aria-valuemax={Math.round(orderBookMaxWidthPct)}
        tabIndex={0}
        onMouseDown={handleOrderBookResizeStart}
        onKeyDown={handleOrderBookResizeKeyDown}
        className="w-0.5 shrink-0 cursor-col-resize bg-muted hover:bg-primary-default active:bg-primary-default"
        data-testid="perps-order-book-resize-handle"
      />
    ) : null;

  // Order book: slides in from whichever side `orderBookPosition` pins it to,
  // resizable via the divider. It is unmounted while collapsed so its focusable
  // controls never sit in a zero-width, hidden panel.
  const orderBookPane = isOrderBookEnabled ? (
    <Box
      key="order-book"
      flexDirection={BoxFlexDirection.Column}
      style={{
        width: isOrderBookOpen ? `${orderBookWidthPct}%` : '0%',
        // Floor the width while open, and use a transitionable 0 (not
        // `undefined`/`auto`) while closed: CSS cannot interpolate
        // `auto -> <floor>`, so an `undefined` closed value made the panel
        // snap to full width on open instead of animating. Animating
        // min-width between 0 and the floor keeps open and close symmetric.
        minWidth: isOrderBookOpen ? ORDER_BOOK_MIN_WIDTH_PX : 0,
      }}
      className={twMerge(
        'shrink-0 overflow-hidden',
        isChartOpen ? 'self-stretch' : 'h-full',
        !isResizingOrderBook && 'transition-all duration-300 ease-in-out',
      )}
    >
      {isOrderBookOpen && (
        <PerpsOrderBook
          key={decodedSymbol}
          symbol={decodedSymbol}
          isOpen={isOrderBookOpen}
          marketPrice={currentPrice}
          szDecimals={marketInfo?.szDecimals}
          onSelectPrice={handleOrderBookPriceSelect}
        />
      )}
    </Box>
  ) : null;

  const bodyPanes = isOrderBookOnLeft
    ? [orderBookPane, resizeDivider, formPane]
    : [formPane, resizeDivider, orderBookPane];

  let chartContent: React.ReactNode;
  if (isCandleLoading && !candleData) {
    chartContent = (
      <Skeleton
        className="w-full rounded-lg"
        style={ORDER_ENTRY_CHART_STYLE}
        data-testid="perps-order-entry-chart-loading"
      />
    );
  } else if (candleError && !candleData) {
    chartContent = (
      <Box
        flexDirection={BoxFlexDirection.Column}
        alignItems={BoxAlignItems.Center}
        justifyContent={BoxJustifyContent.Center}
        className="w-full rounded-lg bg-muted"
        style={ORDER_ENTRY_CHART_STYLE}
        gap={2}
        data-testid="perps-order-entry-chart-error"
      >
        <Icon
          name={IconName.Warning}
          size={IconSize.Lg}
          color={IconColor.IconAlternative}
        />
        <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
          {t('perpsChartLoadError')}
        </Text>
      </Box>
    );
  } else {
    chartContent = (
      <PerpsCandlestickChart
        ref={chartRef}
        height={ORDER_ENTRY_CHART_HEIGHT}
        selectedPeriod={selectedPeriod}
        candleData={candleData}
        currentPrice={currentPrice}
        priceLines={chartPriceLines}
        onNeedMoreHistory={fetchMoreHistory}
        initialVisibleCandleCount={persistedVisibleCandleCount}
        onVisibleCandleCountChange={handleVisibleCandleCountChange}
      />
    );
  }

  return (
    <div
      className={twMerge(
        'main-container asset__container relative',
        isChartOpen ? 'overflow-y-auto' : 'overflow-hidden',
      )}
      data-testid="parent-selector-perps-order-entry"
    >
      <OrderEntryHeader
        displayName={displayName}
        displayPrice={displayPrice}
        displayChange={displayChange}
        onBack={() => handleBackClick()}
        rightAccessory={
          <>
            {isOrderBookEnabled ? (
              <button
                type="button"
                data-testid="perps-order-book-toggle"
                onClick={handleToggleOrderBook}
                aria-label={t('perpsOrderBook')}
                aria-pressed={isOrderBookOpen}
                className={twMerge(
                  'flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-transparent bg-transparent',
                  isOrderBookOpen && 'border-primary-default bg-muted',
                )}
              >
                <Icon
                  name={IconName.Book}
                  size={IconSize.Lg}
                  className={
                    isOrderBookOpen ? 'text-default' : 'text-alternative'
                  }
                />
              </button>
            ) : null}
            <button
              type="button"
              data-testid="perps-order-entry-chart-toggle"
              onClick={handleToggleChart}
              aria-label={
                isChartOpen ? t('perpsCollapseChart') : t('perpsExpandChart')
              }
              aria-expanded={isChartOpen}
              aria-controls="perps-order-entry-chart"
              className={twMerge(
                'flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-transparent bg-transparent',
                isChartOpen && 'border-primary-default bg-muted',
              )}
            >
              <Icon
                name={IconName.Candlestick}
                size={IconSize.Lg}
                className={isChartOpen ? 'text-default' : 'text-alternative'}
              />
            </button>
          </>
        }
      />

      <PerpsExpandableChartPanel
        isExpanded={isChartOpen}
        id="perps-order-entry-chart"
        label={t('perpsChart')}
      >
        <PerpsCandlePeriodSelector
          selectedPeriod={selectedPeriod}
          onPeriodChange={handlePeriodChange}
        />
        <Box paddingLeft={4} paddingRight={4} paddingBottom={2}>
          {chartContent}
        </Box>
      </PerpsExpandableChartPanel>

      {/* Body: form content + sliding order book, ordered by
          `orderBookPosition`. Scrolls horizontally as a fallback when a narrow
          popup cannot fit both pixel-floored panes, so the panes must lay out
          left-to-right (a reversed container would push the overflow past the
          inline-start edge, where it cannot be scrolled to). */}
      <div
        ref={setBodyEl}
        data-testid="perps-order-body"
        className={twMerge(
          'flex w-full flex-row overflow-x-auto',
          isChartOpen ? 'min-h-full shrink-0' : 'min-h-0 flex-1',
        )}
      >
        {bodyPanes}
      </div>
      <PerpsGeoBlockModal
        isOpen={isGeoBlockModalOpen}
        onClose={() => setIsGeoBlockModalOpen(false)}
      />
      {isSlippageConfigEnabled && (
        <PerpsSlippageConfigModal
          isOpen={isSlippageModalOpen && !isMaxSlippageLoading}
          currentValueBps={maxSlippageBps}
          onClose={() => setIsSlippageModalOpen(false)}
          onSave={(valueBps) =>
            setMaxSlippage(valueBps)
              .then(() => {
                const savedCapStillExceeded =
                  isEstimatedSlippageReady &&
                  typeof estimatedSlippageBps === 'number' &&
                  estimatedSlippageBps > valueBps;
                if (!savedCapStillExceeded) {
                  setSubmitError(null);
                }
                track(MetaMetricsEventName.PerpsUiInteraction, {
                  [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
                    PERPS_EVENT_VALUE.INTERACTION_TYPE.SLIPPAGE_CONFIG_CHANGED,
                  [PERPS_EVENT_PROPERTY.ASSET]: decodedSymbol,
                  [PERPS_EVENT_PROPERTY.MAX_SLIPPAGE_PCT]:
                    bpsToPercent(valueBps),
                  [PERPS_EVENT_PROPERTY.MAX_SLIPPAGE_SOURCE]:
                    PERPS_EVENT_VALUE.MAX_SLIPPAGE_SOURCE.USER_CONFIGURED,
                  [PERPS_EVENT_PROPERTY.SETTING_TYPE]:
                    PERPS_EVENT_VALUE.SETTING_TYPE.SLIPPAGE,
                });
              })
              .catch((error) => {
                setSubmitError(t('somethingWentWrong'));
                throw error;
              })
          }
        />
      )}
    </div>
  );
};

export default PerpsOrderEntryPage;
