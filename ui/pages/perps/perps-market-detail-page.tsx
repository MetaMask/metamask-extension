import React, {
  useMemo,
  useCallback,
  useState,
  useRef,
  useEffect,
} from 'react';
import { useSelector } from 'react-redux';
import {
  Navigate,
  createSearchParams,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router-dom';
import {
  Box,
  BoxFlexDirection,
  BoxAlignItems,
  BoxJustifyContent,
  Text,
  SensitiveText,
  TextVariant,
  TextColor,
  FontFamily,
  FontWeight,
  Icon,
  IconName,
  IconSize,
  IconColor,
  AvatarTokenSize,
  Button,
  ButtonVariant,
  ButtonSize,
  Skeleton,
  twMerge,
} from '@metamask/design-system-react';
import type { PriceUpdate } from '@metamask/perps-controller';
import { PERPS_CONSTANTS } from '@metamask/perps-controller/constants/perpsConfig';
import {
  formatFundingRate,
  formatPerpsFiat,
  formatPnl,
  formatPositionSize,
  PRICE_RANGES_MINIMAL_VIEW,
} from '../../../shared/lib/perps-formatters';
import { AccountOverviewTabKey } from '../../../shared/constants/app-state';
import {
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
} from '../../../shared/constants/perps-events';
import {
  getIsPerpsExperienceAvailable,
  getIsPerpsServiceInterruptionBannerEnabled,
  getIsPerpsShowFullAssetNamesEnabled,
} from '../../selectors/perps/feature-flags';
import { getSelectedInternalAccount } from '../../../shared/lib/selectors/accounts';
import { getPreferences } from '../../../shared/lib/selectors/preferences';
import { useI18nContext } from '../../hooks/useI18nContext';
import { useIntersectionObserver } from '../../hooks/useIntersectionObserver';
import { useTheme } from '../../hooks/useTheme';
import {
  DEFAULT_ROUTE,
  PERPS_HOME_PAGE_ROUTE,
  PERPS_MARKET_LIST_ROUTE,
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
  usePerpsEligibility,
  usePerpsEventTracking,
  usePerpsMarketAboutTracking,
  usePerpsMarketInfo,
} from '../../hooks/perps';
import { usePerpsAttribution } from '../../hooks/perps/usePerpsAttribution';
import { getPerpsStreamManager } from '../../providers/perps';
import { submitRequestToBackground } from '../../store/background-connection';
import { usePerpsMeasurement } from '../../hooks/perps/usePerpsMeasurement';
import { getTradeableBalance } from '../../hooks/perps/getTradeableBalance';
import { OrderCard } from '../../components/app/perps/order-card';
import { PerpsMarketAbout } from '../../components/app/perps/perps-market-about';
import { PerpsMarketRecentActivity } from '../../components/app/perps/perps-market-recent-activity';
import { PerpsTokenLogo } from '../../components/app/perps/perps-token-logo';
import {
  PerpsCandlestickChart,
  PerpsCandlestickChartRef,
} from '../../components/app/perps/perps-candlestick-chart';
import { buildPerpsChartPriceLines } from '../../components/app/perps/perps-chart-content/build-perps-chart-price-lines';
import { PerpsCandlePeriodSelector } from '../../components/app/perps/perps-candle-period-selector';
import {
  CandlePeriod,
  TimeDuration,
} from '../../components/app/perps/constants/chartConfig';
import {
  getDisplaySymbol,
  safeDecodeURIComponent,
  getChangeColor,
  formatSignedChangePercent,
  getPrivacyAwareColor,
} from '../../components/app/perps/utils';
import {
  parsePerpsDisplayPrice,
  formatPerpsFiatMinimal,
  formatPerpsFiatUniversal,
  formatPerpsLiquidationPrice,
} from '../../components/app/perps/utils/formatPerpsDisplayPrice';
import { PERPS_COLLATERAL_SYMBOL } from '../../components/app/perps/constants';
import {
  derivePositionTpslPricesFromOrders,
  normalizeMarketDetailsOrders,
} from '../../components/app/perps/utils/orderUtils';
import { PerpsDetailPageSkeleton } from '../../components/app/perps/perps-skeletons';
import { Popover, PopoverPosition } from '../../components/component-library';
import { useFormatters } from '../../hooks/useFormatters';
import { EditMarginModal } from '../../components/app/perps/edit-margin';
import { ReversePositionModal } from '../../components/app/perps/reverse-position';
import { UpdateTPSLModal } from '../../components/app/perps/update-tpsl';
import { ClosePositionModal } from '../../components/app/perps/close-position';
import { CancelOrderModal } from '../../components/app/perps/cancel-order';
import { PerpsGeoBlockModal } from '../../components/app/perps/perps-geo-block-modal';
import { useSelectedAccountComplianceGate } from '../../components/app/compliance';
import type { Order } from '../../components/app/perps/types';
import {
  PERPS_TOAST_KEYS,
  type PerpsToastKey,
  usePerpsToast,
} from '../../components/app/perps/perps-toast';
import Tooltip from '../../components/ui/tooltip';
import type { MetaMaskReduxState } from '../../store/store';
import { MetaMetricsEventName } from '../../../shared/constants/metametrics';
import { captureException } from '../../../shared/lib/sentry';
import {
  type PerpsState,
  selectPerpsIsWatchlistMarket,
  selectPerpsVisibleCandleCount,
} from '../../selectors/perps-controller';
import { setTutorialModalOpen } from '../../ducks/perps';
import { PerpsTutorialModal } from '../../components/app/perps/perps-tutorial-modal';
import { useDispatch } from '../../store/hooks';

const HEADER_SUBTITLE_CROSSFADE_LAYER =
  'absolute inset-0 flex items-center motion-reduce:transition-none motion-safe:transition-[opacity,transform] motion-safe:duration-200 motion-safe:ease-in-out';

/**
 * Calculate the funding countdown string (time until next UTC hour).
 * Funding on HyperLiquid is paid every hour on the hour (UTC).
 *
 * @returns Formatted countdown string, e.g. "00:23:45"
 */
function calculateFundingCountdown(): string {
  const now = new Date();
  let minutesRemaining = 59 - now.getUTCMinutes();
  let secondsRemaining = 60 - now.getUTCSeconds();

  // Handle rollover: if seconds hit 60, carry to minutes
  if (secondsRemaining === 60) {
    secondsRemaining = 0;
    minutesRemaining += 1;
  }

  // Handle rollover: if minutes hit 60, display as 01:00:00
  if (minutesRemaining === 60) {
    return '01:00:00';
  }

  const hh = '00';
  const mm = String(minutesRemaining).padStart(2, '0');
  const ss = String(secondsRemaining).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

/**
 * Hook that returns a live funding countdown string, updated every second.
 *
 * @returns Formatted countdown string, e.g. "00:23:45"
 */
function useFundingCountdown(): string {
  const [countdown, setCountdown] = useState(calculateFundingCountdown);

  useEffect(() => {
    const interval = setInterval(() => {
      setCountdown(calculateFundingCountdown());
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  return countdown;
}

type PopoverMenuItemProps = {
  icon: IconName;
  label: string;
  description: string;
  onClick: () => void;
  className?: string;
  'data-testid'?: string;
};

const PopoverMenuItem = ({
  icon,
  label,
  description,
  onClick,
  className = '',
  'data-testid': testId,
}: PopoverMenuItemProps) => (
  <Box
    className={`w-full text-left px-4 py-4 bg-transparent hover:bg-hover active:bg-pressed flex items-start gap-3 cursor-pointer ${className}`}
    onClick={onClick}
    data-testid={testId}
  >
    <Icon
      name={icon}
      size={IconSize.Sm}
      color={IconColor.IconDefault}
      className="shrink-0 mt-0.5"
    />
    <Box
      flexDirection={BoxFlexDirection.Column}
      gap={0}
      className="min-w-0 flex-1"
    >
      <Text variant={TextVariant.BodySm} fontWeight={FontWeight.Medium}>
        {label}
      </Text>
      <Text variant={TextVariant.BodyXs} color={TextColor.TextAlternative}>
        {description}
      </Text>
    </Box>
  </Box>
);

const PERPS_TOAST_KEY_SET: Set<string> = new Set(
  Object.values(PERPS_TOAST_KEYS),
);

const isPerpsToastKey = (value: unknown): value is PerpsToastKey => {
  return typeof value === 'string' && PERPS_TOAST_KEY_SET.has(value);
};

type ParsedPerpsToastRouteState = {
  perpsToastDescription?: string;
  perpsToastKey: PerpsToastKey;
  remainingState?: Record<string, unknown>;
};

const parsePerpsToastRouteState = (
  state: unknown,
): ParsedPerpsToastRouteState | null => {
  if (!state || typeof state !== 'object') {
    return null;
  }

  const routeState = state as Record<string, unknown>;
  if (!isPerpsToastKey(routeState.perpsToastKey)) {
    return null;
  }

  const { perpsToastKey, perpsToastDescription, ...remainingState } =
    routeState;

  const routeToastDescription =
    typeof perpsToastDescription === 'string' && perpsToastDescription
      ? perpsToastDescription
      : undefined;

  return {
    perpsToastKey,
    ...(routeToastDescription
      ? { perpsToastDescription: routeToastDescription }
      : {}),
    ...(Object.keys(remainingState).length > 0 ? { remainingState } : {}),
  };
};

/**
 * PerpsMarketDetailPage component
 * Displays detailed market information for a specific perps market
 * Accessible via /perps/market/:symbol route
 */
const PerpsMarketDetailPage = () => {
  const t = useI18nContext();
  const theme = useTheme();
  const isDark = theme === 'dark';
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const { symbol } = useParams<{ symbol: string }>();
  const isPerpsExperienceAvailable = useSelector(getIsPerpsExperienceAvailable);
  const isServiceInterruptionBannerEnabled = useSelector(
    getIsPerpsServiceInterruptionBannerEnabled,
  );
  const showFullAssetNames = useSelector(getIsPerpsShowFullAssetNamesEnabled);
  const selectedAccount = useSelector(getSelectedInternalAccount);
  const selectedAddress = selectedAccount?.address;
  const { gate } = useSelectedAccountComplianceGate();
  const { isEligible } = usePerpsEligibility();
  const { track } = usePerpsEventTracking();
  const { setFlowAttribution } = usePerpsAttribution();

  // Re-assert this screen's entry point on mount so `trackingData` for actions
  // taken here (close / cancel / TP-SL / margin) reflects asset_details even
  // after returning from the order-entry screen, which sets trade_screen on the
  // shared provider.
  useEffect(() => {
    setFlowAttribution({
      entryPoint: PERPS_EVENT_VALUE.SOURCE.ASSET_DETAILS,
    });
  }, [setFlowAttribution]);
  const {
    formatCurrencyWithMinThreshold,
    formatNumber,
    formatPercentWithMinThreshold,
  } = useFormatters();
  const fundingCountdown = useFundingCountdown();
  const { replacePerpsToastByKey, pendingOrder, setPendingOrder } =
    usePerpsToast();
  const [isGeoBlockModalOpen, setIsGeoBlockModalOpen] = useState(false);

  useEffect(() => {
    const parsedRouteState = parsePerpsToastRouteState(location.state);
    if (!parsedRouteState) {
      return;
    }

    replacePerpsToastByKey({
      key: parsedRouteState.perpsToastKey,
      ...(parsedRouteState.perpsToastDescription
        ? { description: parsedRouteState.perpsToastDescription }
        : {}),
    });

    navigate(`${location.pathname}${location.search}`, {
      replace: true,
      state: parsedRouteState.remainingState ?? undefined,
    });
  }, [
    location.pathname,
    location.search,
    location.state,
    navigate,
    replacePerpsToastByKey,
  ]);

  // Use stream hooks for real-time data
  // A seeded position may already be closed: keep its TP/SL and close
  // controls disabled until a live update confirms it.
  const { positions: allPositions, isSeeded: isPositionSeeded } =
    usePerpsLivePositions();
  const orderFilledToastShownRef = useRef(false);

  useEffect(() => {
    if (orderFilledToastShownRef.current) {
      return;
    }

    // Primary: read from shared toast context (set by order entry via navigate(-1) flow).
    // Fallback: read from location.state for any remaining route-state-based navigation.
    const routeState = location.state as Record<string, unknown> | null;
    const pendingSymbol =
      pendingOrder?.symbol ??
      (typeof routeState?.pendingOrderSymbol === 'string'
        ? routeState.pendingOrderSymbol
        : null);

    if (!pendingSymbol) {
      return;
    }

    const hasPosition = allPositions.some((p) => p.symbol === pendingSymbol);
    if (hasPosition) {
      orderFilledToastShownRef.current = true;

      const filledDescription =
        pendingOrder?.filledDescription ??
        (typeof routeState?.pendingOrderFilledDescription === 'string'
          ? routeState.pendingOrderFilledDescription
          : undefined);

      replacePerpsToastByKey({
        key: PERPS_TOAST_KEYS.ORDER_FILLED,
        ...(filledDescription ? { description: filledDescription } : {}),
      });

      setPendingOrder(null);
    }
  }, [
    location.state,
    allPositions,
    replacePerpsToastByKey,
    pendingOrder,
    setPendingOrder,
  ]);

  const { orders: allOrders } = usePerpsLiveOrders();
  const { account, isInitialLoading: isLoadingAccount } = usePerpsLiveAccount();
  const { markets: allMarkets, isInitialLoading: marketsLoading } =
    usePerpsLiveMarketData();

  // Safely decode the symbol from URL
  const decodedSymbol = useMemo(() => {
    if (!symbol) {
      return undefined;
    }
    return safeDecodeURIComponent(symbol);
  }, [symbol]);

  // Find market data for the given symbol. Computed before the screen-view
  // tracking below so the asset_details event can be gated on the market
  // existing (an unknown symbol renders the error state instead).
  const market = useMemo(() => {
    if (!decodedSymbol) {
      return undefined;
    }
    return allMarkets.find(
      (m) => m.symbol.toLowerCase() === decodedSymbol.toLowerCase(),
    );
  }, [decodedSymbol, allMarkets]);
  const marketCatalogReady = !marketsLoading && allMarkets.length > 0;
  // This hook runs before the feature-availability redirect below. Pass the
  // same guards that mount the market body so a cached description cannot emit
  // displayed while the page returns Navigate or another non-About state.
  const isMarketDetailRendered =
    isPerpsExperienceAvailable &&
    Boolean(symbol) &&
    Boolean(decodedSymbol) &&
    marketCatalogReady &&
    Boolean(market);
  const { hasDescription: hasAboutDescription, aboutRef } =
    usePerpsMarketAboutTracking({
      symbol: market?.symbol,
      marketType: market?.marketType,
      description: market?.description,
      isPageRendered: isMarketDetailRendered,
    });

  const hasPerpBalance = Boolean(
    account && Number.parseFloat(getTradeableBalance(account)) > 0,
  );
  const isInWatchlist = useSelector((state: MetaMaskReduxState) =>
    selectPerpsIsWatchlistMarket(state as PerpsState, decodedSymbol ?? ''),
  );
  usePerpsEventTracking({
    eventName: MetaMetricsEventName.PerpsScreenViewed,
    // Gate on `market` so an unknown symbol emits only the error screen view
    // below (not both asset_details and error for one rendered error screen).
    conditions:
      marketCatalogReady &&
      Boolean(decodedSymbol) &&
      account !== null &&
      Boolean(market),
    properties: {
      [PERPS_EVENT_PROPERTY.SCREEN_TYPE]:
        PERPS_EVENT_VALUE.SCREEN_TYPE.ASSET_DETAILS,
      ...(decodedSymbol && {
        [PERPS_EVENT_PROPERTY.ASSET]: decodedSymbol,
      }),
      [PERPS_EVENT_PROPERTY.SOURCE]: PERPS_EVENT_VALUE.SOURCE.MARKET_LIST,
      [PERPS_EVENT_PROPERTY.HAS_PERP_BALANCE]: hasPerpBalance,
      // watchlisted only surfaces on the asset_detail screen.
      [PERPS_EVENT_PROPERTY.WATCHLISTED]: isInWatchlist,
      [PERPS_EVENT_PROPERTY.OUTAGE_BANNER_SHOWN]:
        isServiceInterruptionBannerEnabled,
    },
    resetKey: decodedSymbol,
  });

  const [showSizeInFiat, setShowSizeInFiat] = useState(false);

  // Subscribe to live price data for current symbol (provides oracle price, live funding, OI)
  // Uses background streaming via perpsActivatePriceStream + PerpsStreamManager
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
      // Controller not ready yet, skip silently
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
          percentChange24h: update.percentChange24h,
          markPrice: update.markPrice,
          oraclePrice: update.oraclePrice,
          isTradable: update.isTradable,
        });
      }
    });

    return () => {
      submitRequestToBackground('perpsDeactivatePriceStream', []);
      unsubscribe();
    };
  }, [decodedSymbol, selectedAddress]);

  const { market: marketInfo } = usePerpsMarketInfo(decodedSymbol ?? '');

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
        PERPS_EVENT_VALUE.SCREEN_NAME.PERPS_MARKET_DETAILS,
    },
    // Re-arm per symbol so navigating between distinct invalid symbols tracks
    // each one (otherwise the one-shot guard suppresses the second).
    resetKey: decodedSymbol,
  });

  // Find position for this market (if exists)
  const position = useMemo(() => {
    if (!decodedSymbol) {
      return undefined;
    }
    return allPositions.find(
      (pos) => pos.symbol.toLowerCase() === decodedSymbol.toLowerCase(),
    );
  }, [decodedSymbol, allPositions]);

  // Ref to track current position - avoids stale data in callbacks
  // This follows mobile's pattern (currentPositionRef) to ensure we always
  // have the latest position data when callbacks execute after navigation/delays
  //
  // TODO: Future improvement - pass the live position from WebSocket to
  // updatePositionTPSL to avoid REST fallback. See mobile's architecture:
  // - If params.position is provided, use it (WebSocket-derived)
  // - Otherwise, controller falls back to REST fetch
  // This optimization should be implemented in @metamask/perps-controller
  // and applied to multiple operations (TPSL, closePosition, etc.)
  const positionRef = useRef(position);
  useEffect(() => {
    positionRef.current = position;
  }, [position]);

  // Filter and sort open orders for this market, then normalize for display.
  // Normalization adds synthetic TP/SL rows for parent orders when no matching
  // real trigger exists. Full-position TP/SL is excluded from this list — it
  // appears in the auto-close section above (driven by position.takeProfitPrice
  // / stopLossPrice).
  const marketOrders = useMemo(() => {
    if (!decodedSymbol) {
      return [];
    }
    return allOrders
      .filter(
        (order) =>
          order.symbol.toLowerCase() === decodedSymbol.toLowerCase() &&
          order.status === 'open',
      )
      .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  }, [decodedSymbol, allOrders]);

  const orders = useMemo(
    () =>
      normalizeMarketDetailsOrders({
        orders: marketOrders,
        existingPosition: position,
      }),
    [marketOrders, position],
  );

  // Hyperliquid sometimes omits `isPositionTpsl` on WebSocket order updates,
  // so the controller may not surface `position.takeProfitPrice` /
  // `stopLossPrice` even when full-position TP/SL trigger orders are open.
  // Derive the missing prices from those orders so the auto-close row matches
  // what the user just configured.
  const derivedPositionTpsl = useMemo(
    () => derivePositionTpslPricesFromOrders(marketOrders, position),
    [marketOrders, position],
  );
  const effectiveTakeProfitPrice =
    position?.takeProfitPrice ?? derivedPositionTpsl.takeProfitPrice;
  const effectiveStopLossPrice =
    position?.stopLossPrice ?? derivedPositionTpsl.stopLossPrice;

  // Candle period: persisted in PreferencesController across sessions/markets.
  // Local override gives instant UI feedback; background save persists for next visit.
  const { perpsSelectedCandlePeriod: persistedCandlePeriod, privacyMode } =
    useSelector(getPreferences) as {
      perpsSelectedCandlePeriod?: string;
      privacyMode?: boolean;
    };

  const positionPnlColor = getPrivacyAwareColor(
    position && parseFloat(position.unrealizedPnl) < 0
      ? TextColor.ErrorDefault
      : TextColor.SuccessDefault,
    privacyMode,
  );
  const positionReturnColor = getPrivacyAwareColor(
    position && parseFloat(position.returnOnEquity) < 0
      ? TextColor.ErrorDefault
      : TextColor.SuccessDefault,
    privacyMode,
  );
  const resolvedPersistedPeriod =
    persistedCandlePeriod &&
    Object.values(CandlePeriod).includes(persistedCandlePeriod as CandlePeriod)
      ? (persistedCandlePeriod as CandlePeriod)
      : CandlePeriod.FiveMinutes;
  const [localPeriodOverride, setLocalPeriodOverride] =
    useState<CandlePeriod | null>(null);
  const selectedPeriod = localPeriodOverride ?? resolvedPersistedPeriod;
  const persistedVisibleCandleCount = useSelector(
    selectPerpsVisibleCandleCount,
  );
  const chartRef = useRef<PerpsCandlestickChartRef>(null);
  const [scrollRoot, setScrollRoot] = useState<HTMLElement | null>(null);
  const [stickyHeaderEl, setStickyHeaderEl] = useState<HTMLElement | null>(
    null,
  );
  const [headerHeight, setHeaderHeight] = useState(0);

  useEffect(() => {
    if (!stickyHeaderEl || typeof ResizeObserver === 'undefined') {
      return undefined;
    }

    // Border-box height: the sticky header's padding is part of what covers
    // the scrolled content, so `contentRect` would under-report the offset.
    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      const borderBoxHeight = Array.isArray(entry?.borderBoxSize)
        ? entry.borderBoxSize[0]?.blockSize
        : undefined;
      setHeaderHeight(
        borderBoxHeight ?? stickyHeaderEl.getBoundingClientRect().height,
      );
    });
    resizeObserver.observe(stickyHeaderEl);

    return () => {
      resizeObserver.disconnect();
    };
  }, [stickyHeaderEl]);

  const priceRowRootMargin =
    headerHeight > 0 ? `-${headerHeight}px 0px 0px 0px` : '0px';
  const [setPriceRowRef, isPriceRowVisible] = useIntersectionObserver({
    root: scrollRoot,
    rootMargin: priceRowRootMargin,
    initialIsIntersecting: true,
  });
  const isCompactHeaderPrice = !isPriceRowVisible;

  // Live candle data from CandleStreamChannel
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

  usePerpsMeasurement(
    'PerpsMarketDetailLoaded',
    !marketsLoading && !isCandleLoading,
  );

  // OHLCV bar state: the candle currently hovered by crosshair (null = no hover)
  // const [hoveredCandle, setHoveredCandle] = useState<CandleStick | null>(null);

  const [isModifyMenuOpen, setIsModifyMenuOpen] = useState(false);
  const [isMarginMenuOpen, setIsMarginMenuOpen] = useState(false);
  const [marginModalMode, setMarginModalMode] = useState<
    'add' | 'remove' | null
  >(null);
  const [isReverseModalOpen, setIsReverseModalOpen] = useState(false);
  const [isTPSLModalOpen, setIsTPSLModalOpen] = useState(false);
  const [isCloseModalOpen, setIsCloseModalOpen] = useState(false);
  // Which CTA opened the close modal (close vs reduce_exposure), surfaced on the
  // position_close PERPS_SCREEN_VIEWED event.
  const [closeButtonClicked, setCloseButtonClicked] = useState<string>(
    PERPS_EVENT_VALUE.BUTTON_CLICKED.CLOSE,
  );
  const [cancelOrderTarget, setCancelOrderTarget] = useState<Order | null>(
    null,
  );
  const [marginMenuElement, setMarginMenuElement] =
    useState<HTMLDivElement | null>(null);
  const [modifyMenuElement, setModifyMenuElement] =
    useState<HTMLDivElement | null>(null);
  const setMarginMenuRef = useCallback((node: HTMLDivElement | null) => {
    setMarginMenuElement(node);
  }, []);
  const setModifyMenuRef = useCallback((node: HTMLDivElement | null) => {
    setModifyMenuElement(node);
  }, []);

  // Parse fallback price from market data (used before candle stream is ready)
  const marketPrice = useMemo(() => {
    if (!market) {
      return 0;
    }
    return parseFloat(market.price.replace(/[$,]/gu, ''));
  }, [market]);

  // Current price derived from the last candle's close price.
  // Updates on every live tick (~1000ms), keeping the price line in sync with the chart.
  // This is the single source of truth for price display on the detail page.
  const chartCurrentPrice = useMemo(() => {
    if (!candleData?.candles?.length) {
      return 0;
    }
    const lastCandle = candleData.candles.at(-1);
    return lastCandle?.close ? parseFloat(lastCandle.close) : 0;
  }, [candleData]);

  // Current price for calculations (orders, margin, slippage).
  // Prefers the live candle price, falls back to market data during initial load.
  const currentPrice = chartCurrentPrice > 0 ? chartCurrentPrice : marketPrice;

  // Formatted display price for the header — synced with the chart price line.
  // Falls back to market.price string during initial candle load.
  const displayPrice = useMemo(() => {
    if (chartCurrentPrice > 0) {
      return formatPerpsFiatUniversal(chartCurrentPrice);
    }
    const streamPrice = Number.parseFloat(livePrice?.price ?? '');
    if (Number.isFinite(streamPrice) && streamPrice > 0) {
      return formatPerpsFiatUniversal(streamPrice);
    }
    if (market?.price) {
      return formatPerpsFiatUniversal(market.price);
    }
    return '$0.00';
  }, [market, livePrice?.price, chartCurrentPrice]);

  // 24h change prefers live stream updates when available, with market-data fallback.
  const displayChange = formatSignedChangePercent(
    livePrice?.percentChange24h ?? market?.change24hPercent ?? '',
  );

  const chartPriceLines = useMemo(
    () =>
      buildPerpsChartPriceLines({
        chartCurrentPrice,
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
      chartCurrentPrice,
      effectiveStopLossPrice,
      effectiveTakeProfitPrice,
      isDark,
      position,
    ],
  );

  // Handle candle period change
  //
  // TODO: When integrating live data, this handler must trigger a NEW API call
  // for candle data at the selected interval. Key implementation notes:
  //
  // 1. RE-FETCH, DON'T AGGREGATE: Each interval change should call the candle
  // API with the new interval parameter (e.g., candleSnapshot({ interval: '1h' })).
  // The server returns pre-aggregated candles - do NOT fetch 1m candles and
  // aggregate client-side.
  //
  // 2. CACHE KEY PER INTERVAL: Use separate cache keys for each interval
  // (e.g., "BTC-1h", "BTC-15m") since they are different data sets.
  //
  // 3. DATA FLOW ON INTERVAL CHANGE:
  // User taps interval → Update selectedPeriod state
  // → Hook re-runs with new interval in dependency array
  // → New API call: candleSnapshot({ symbol, interval: newPeriod })
  // → Chart re-renders with new data
  // → Call applyZoom() to reset view
  //
  // 4. LIVE CANDLE UPDATES VIA WEBSOCKET:
  // Two-phase data loading:
  // - Phase 1: Fetch historical candles (includes partial "forming" candle at end)
  // - Phase 2: Subscribe to WebSocket for real-time updates
  //
  // WebSocket update logic (compare timestamps):
  // | Condition                          | Action                              |
  // |------------------------------------|-------------------------------------|
  // | lastCandle.time === newCandle.time | REPLACE last candle (still forming) |
  // | lastCandle.time !== newCandle.time | APPEND new candle (previous closed) |
  //
  // Example timeline:
  // Initial:   [c1, c2, c3, c4, c5(partial)] ← c5 is forming
  // WS update: [c1, c2, c3, c4, c5(updated)] ← REPLACE (same time)
  // WS update: [c1, c2, c3, c4, c5, c6(new)] ← APPEND (new time)
  //
  // Key: Always create NEW arrays for immutable updates to trigger React re-renders.
  //
  // 5. MOBILE REFERENCE: See usePerpsLiveCandles hook, CandleStreamChannel,
  // and HyperLiquidClientService.subscribeToCandles() in the mobile app.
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

  const handleBackClick = useCallback(() => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      navigate(PREVIOUS_ROUTE);
      return;
    }
    navigate(PERPS_HOME_PAGE_ROUTE, { replace: true });
  }, [navigate]);

  const handleMarketListClick = useCallback(() => {
    navigate(PERPS_MARKET_LIST_ROUTE);
  }, [navigate]);

  const buildOrderEntryUrl = useCallback(
    (direction: 'long' | 'short', mode: 'new' | 'modify') => {
      if (!decodedSymbol) {
        return '#';
      }
      const params = new URLSearchParams({ direction, mode });
      return `${PERPS_ORDER_ENTRY_ROUTE}/${encodeURIComponent(decodedSymbol)}?${params.toString()}`;
    },
    [decodedSymbol],
  );

  const handleOpenOrder = useCallback(
    (direction: 'long' | 'short') => {
      gate(() => {
        if (!isEligible) {
          setIsGeoBlockModalOpen(true);
          return;
        }
        if (!decodedSymbol || isLoadingAccount) {
          return;
        }
        track(MetaMetricsEventName.PerpsUiInteraction, {
          [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
            PERPS_EVENT_VALUE.INTERACTION_TYPE.BUTTON_CLICKED,
          [PERPS_EVENT_PROPERTY.BUTTON_CLICKED]:
            PERPS_EVENT_VALUE.BUTTON_CLICKED.TRADE,
          [PERPS_EVENT_PROPERTY.BUTTON_LOCATION]:
            PERPS_EVENT_VALUE.BUTTON_LOCATION.ASSET_DETAILS,
          [PERPS_EVENT_PROPERTY.ASSET]: decodedSymbol,
          [PERPS_EVENT_PROPERTY.DIRECTION]: direction,
        });
        navigate(buildOrderEntryUrl(direction, 'new'));
      }).catch((error: unknown) => {
        console.error(error);
      });
    },
    [
      gate,
      isEligible,
      decodedSymbol,
      isLoadingAccount,
      navigate,
      buildOrderEntryUrl,
      track,
    ],
  );

  const handleClosePosition = useCallback(() => {
    gate(() => {
      if (!isEligible) {
        setIsGeoBlockModalOpen(true);
        return;
      }
      if (!position) {
        return;
      }
      setCloseButtonClicked(PERPS_EVENT_VALUE.BUTTON_CLICKED.CLOSE);
      setIsCloseModalOpen(true);
    }).catch((error: unknown) => {
      console.error(error);
    });
  }, [gate, isEligible, position]);

  const handleOpenAddMarginModal = useCallback(() => {
    gate(() => {
      track(MetaMetricsEventName.PerpsUiInteraction, {
        [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
          PERPS_EVENT_VALUE.INTERACTION_TYPE.BUTTON_CLICKED,
        [PERPS_EVENT_PROPERTY.BUTTON_CLICKED]:
          PERPS_EVENT_VALUE.BUTTON_CLICKED.ADD_MARGIN,
        [PERPS_EVENT_PROPERTY.BUTTON_LOCATION]:
          PERPS_EVENT_VALUE.BUTTON_LOCATION.ASSET_DETAILS,
      });
      setIsModifyMenuOpen(false);
      setIsMarginMenuOpen(false);
      setMarginModalMode('add');
    }).catch((error: unknown) => {
      console.error(error);
    });
  }, [gate, track]);

  const handleOpenDecreaseMarginModal = useCallback(() => {
    gate(() => {
      track(MetaMetricsEventName.PerpsUiInteraction, {
        [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
          PERPS_EVENT_VALUE.INTERACTION_TYPE.BUTTON_CLICKED,
        [PERPS_EVENT_PROPERTY.BUTTON_CLICKED]:
          PERPS_EVENT_VALUE.BUTTON_CLICKED.REMOVE_MARGIN,
        [PERPS_EVENT_PROPERTY.BUTTON_LOCATION]:
          PERPS_EVENT_VALUE.BUTTON_LOCATION.ASSET_DETAILS,
      });
      setIsModifyMenuOpen(false);
      setIsMarginMenuOpen(false);
      setMarginModalMode('remove');
    }).catch((error: unknown) => {
      console.error(error);
    });
  }, [gate, track]);

  const handleOpenReverseModal = useCallback(() => {
    setIsModifyMenuOpen(false);
    setIsReverseModalOpen(true);
  }, []);

  const handleAddExposure = useCallback(() => {
    gate(() => {
      if (!position || !decodedSymbol) {
        return;
      }
      track(MetaMetricsEventName.PerpsUiInteraction, {
        [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
          PERPS_EVENT_VALUE.INTERACTION_TYPE.BUTTON_CLICKED,
        [PERPS_EVENT_PROPERTY.BUTTON_CLICKED]:
          PERPS_EVENT_VALUE.BUTTON_CLICKED.INCREASE_EXPOSURE,
        [PERPS_EVENT_PROPERTY.BUTTON_LOCATION]:
          PERPS_EVENT_VALUE.BUTTON_LOCATION.ASSET_DETAILS,
      });
      setIsModifyMenuOpen(false);
      if (position.leverage?.type === 'cross') {
        replacePerpsToastByKey({
          key: PERPS_TOAST_KEYS.INCREASE_POSITION_CROSS_MARGIN_BLOCKED,
          description: t('perpsCrossMarginNotSupportedDescription'),
        });
        return;
      }
      const direction = parseFloat(position.size) >= 0 ? 'long' : 'short';
      navigate(buildOrderEntryUrl(direction, 'modify'));
    }).catch((error: unknown) => {
      console.error(error);
    });
  }, [
    gate,
    position,
    decodedSymbol,
    navigate,
    buildOrderEntryUrl,
    track,
    replacePerpsToastByKey,
    t,
  ]);

  const handleReduceExposure = useCallback(() => {
    gate(() => {
      if (!isEligible) {
        setIsGeoBlockModalOpen(true);
        return;
      }
      if (!position || !decodedSymbol) {
        return;
      }
      track(MetaMetricsEventName.PerpsUiInteraction, {
        [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
          PERPS_EVENT_VALUE.INTERACTION_TYPE.BUTTON_CLICKED,
        [PERPS_EVENT_PROPERTY.BUTTON_CLICKED]:
          PERPS_EVENT_VALUE.BUTTON_CLICKED.REDUCE_EXPOSURE,
        [PERPS_EVENT_PROPERTY.BUTTON_LOCATION]:
          PERPS_EVENT_VALUE.BUTTON_LOCATION.ASSET_DETAILS,
      });
      setCloseButtonClicked(PERPS_EVENT_VALUE.BUTTON_CLICKED.REDUCE_EXPOSURE);
      setIsModifyMenuOpen(false);
      setIsCloseModalOpen(true);
    }).catch((error: unknown) => {
      console.error(error);
    });
  }, [gate, isEligible, position, decodedSymbol, track]);

  const handleOpenMarginMenu = useCallback(() => {
    track(MetaMetricsEventName.PerpsUiInteraction, {
      [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
        PERPS_EVENT_VALUE.INTERACTION_TYPE.BUTTON_CLICKED,
      [PERPS_EVENT_PROPERTY.BUTTON_CLICKED]:
        PERPS_EVENT_VALUE.BUTTON_CLICKED.MARGIN,
      [PERPS_EVENT_PROPERTY.BUTTON_LOCATION]:
        PERPS_EVENT_VALUE.BUTTON_LOCATION.ASSET_DETAILS,
    });
    setIsModifyMenuOpen(false);
    setIsMarginMenuOpen((prev) => !prev);
  }, [track]);

  const handleCloseMarginModal = useCallback(() => {
    setMarginModalMode(null);
  }, []);

  const handleCloseReverseModal = useCallback(() => {
    setIsReverseModalOpen(false);
  }, []);

  const handleOpenTPSLModal = useCallback(() => {
    gate(() => {
      setIsTPSLModalOpen(true);
    }).catch((error: unknown) => {
      console.error(error);
    });
  }, [gate]);

  const handleCloseTPSLModal = useCallback(() => {
    setIsTPSLModalOpen(false);
  }, []);

  const handleFavoriteClick = useCallback(() => {
    if (!decodedSymbol) {
      return;
    }
    track(MetaMetricsEventName.PerpsUiInteraction, {
      [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
        PERPS_EVENT_VALUE.INTERACTION_TYPE.FAVORITE_TOGGLED,
      [PERPS_EVENT_PROPERTY.ASSET]: decodedSymbol,
      [PERPS_EVENT_PROPERTY.BUTTON_LOCATION]:
        PERPS_EVENT_VALUE.BUTTON_LOCATION.ASSET_DETAILS,
    });
    submitRequestToBackground('PerpsController:toggleWatchlistMarket', [
      decodedSymbol,
    ]).catch((error) => {
      // The star icon renders from `isInWatchlist`, a controller-backed Redux
      // selector — not optimistic local state. A failed toggle leaves the store
      // (and therefore the icon) unchanged, so the UI is already consistent and
      // there is nothing to revert. Surface the failure to Sentry rather than
      // swallowing it, since a silently dropped favorite is still a real defect.
      captureException(error);
    });
  }, [decodedSymbol, track]);

  // Opens the cancel order modal for the selected order
  const handleOrderClick = useCallback((order: Order) => {
    setCancelOrderTarget(order);
  }, []);

  // Guard: redirect if perps feature is disabled
  if (!isPerpsExperienceAvailable) {
    return <Navigate to={DEFAULT_ROUTE} replace />;
  }

  // If no symbol provided or malformed URL encoding, redirect to home
  if (!symbol || !decodedSymbol) {
    return <Navigate to={DEFAULT_ROUTE} replace />;
  }

  // Show loading state while market data is being fetched
  if (!marketCatalogReady) {
    return <PerpsDetailPageSkeleton />;
  }

  // If market not found after loading, show error state
  if (!market) {
    return (
      <Box className="main-container asset__container">
        <Box paddingLeft={2} paddingBottom={4} paddingTop={4}>
          <Box
            data-testid="perps-market-detail-back-button"
            onClick={handleBackClick}
            aria-label={t('back')}
            className="p-2 cursor-pointer"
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
          <Box paddingTop={2}>
            <Text
              variant={TextVariant.BodyMd}
              color={TextColor.TextAlternative}
            >
              {t('perpsMarketNotFoundDescription', [
                getDisplaySymbol(safeDecodeURIComponent(symbol) ?? symbol),
              ])}
            </Text>
          </Box>
        </Box>
      </Box>
    );
  }

  const displayName = getDisplaySymbol(market.symbol);
  // Full market name (e.g. "Bitcoin"), gated behind the feature flag and falling
  // back to the ticker when disabled or unavailable.
  const fullName = showFullAssetNames
    ? market.name || displayName
    : displayName;

  // Render the chart area: skeleton during initial load, error state on failure,
  // or the live chart once data is available.
  const renderChartContent = () => {
    if (isCandleLoading && !candleData) {
      return <Skeleton className="h-[250px] w-full rounded-lg" />;
    }

    if (candleError && !candleData) {
      return (
        <Box
          flexDirection={BoxFlexDirection.Column}
          alignItems={BoxAlignItems.Center}
          justifyContent={BoxJustifyContent.Center}
          className="h-[250px] w-full rounded-lg bg-muted"
          gap={2}
        >
          <Icon
            name={IconName.Warning}
            size={IconSize.Lg}
            color={IconColor.IconAlternative}
          />
          <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
            {t('perpsChartLoadError') ?? 'Failed to load chart data'}
          </Text>
        </Box>
      );
    }

    return (
      <PerpsCandlestickChart
        ref={chartRef}
        height={250}
        selectedPeriod={selectedPeriod}
        candleData={candleData}
        currentPrice={currentPrice}
        priceLines={chartPriceLines}
        onNeedMoreHistory={fetchMoreHistory}
        initialVisibleCandleCount={persistedVisibleCandleCount}
        onVisibleCandleCountChange={handleVisibleCandleCountChange}
        // onCrosshairMove={setHoveredCandle}
      />
    );
  };

  return (
    <Box
      ref={setScrollRoot}
      className="main-container asset__container"
      data-testid="parent-selector-perps-market-detail"
    >
      {/* Sticky identity header — large price lives in the scroll flow below. */}
      <Box
        ref={setStickyHeaderEl}
        className="sticky top-0 z-10 bg-background-default"
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        paddingTop={4}
        paddingBottom={2}
        paddingLeft={4}
        paddingRight={4}
        gap={2}
      >
        {/* Back Button */}
        <Box
          data-testid="perps-market-detail-back-button"
          onClick={handleBackClick}
          aria-label={t('back')}
          className="p-2 -ml-2 cursor-pointer"
        >
          <Icon
            name={IconName.ArrowLeft}
            size={IconSize.Md}
            color={IconColor.IconAlternative}
          />
        </Box>

        {/* Token Logo */}
        <PerpsTokenLogo symbol={market.symbol} size={AvatarTokenSize.Md} />

        {/* Market identity: full name + leverage + chevron, ticker / compact price */}
        <Box flexDirection={BoxFlexDirection.Column} className="min-w-0 flex-1">
          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            gap={1}
          >
            <Text
              variant={TextVariant.HeadingMd}
              className="truncate"
              data-testid="perps-market-detail-name"
            >
              {fullName}
            </Text>
            {market.maxLeverage && (
              <Box
                className="shrink-0 rounded-md bg-background-muted px-1.5"
                data-testid="perps-market-max-leverage"
              >
                <Text
                  variant={TextVariant.BodyXs}
                  color={TextColor.TextAlternative}
                >
                  {market.maxLeverage}
                </Text>
              </Box>
            )}
            <Box
              data-testid="perps-market-detail-market-list-button"
              aria-label={t('perpsMarkets')}
              onClick={handleMarketListClick}
              className="shrink-0 cursor-pointer p-1 -m-1"
            >
              <Icon
                name={IconName.ArrowDown}
                size={IconSize.Sm}
                color={IconColor.IconAlternative}
              />
            </Box>
          </Box>
          <div className="relative h-5 overflow-hidden">
            <div
              className={twMerge(
                HEADER_SUBTITLE_CROSSFADE_LAYER,
                isCompactHeaderPrice
                  ? 'pointer-events-none opacity-0 translate-y-2'
                  : 'opacity-100 translate-y-0',
              )}
              aria-hidden={isCompactHeaderPrice}
              data-testid="perps-market-detail-pair-layer"
            >
              <Text
                variant={TextVariant.BodySm}
                color={TextColor.TextAlternative}
                data-testid="perps-market-detail-pair"
              >
                {t('perpsPerpMarketSubtitle', [
                  displayName,
                  PERPS_COLLATERAL_SYMBOL,
                ])}
              </Text>
            </div>
            <div
              className={twMerge(
                HEADER_SUBTITLE_CROSSFADE_LAYER,
                'gap-1.5',
                isCompactHeaderPrice
                  ? 'opacity-100 translate-y-0'
                  : 'pointer-events-none opacity-0 translate-y-2',
              )}
              aria-hidden={!isCompactHeaderPrice}
              data-testid="perps-market-detail-header-price-layer"
            >
              <Text
                variant={TextVariant.BodySm}
                color={TextColor.TextAlternative}
                data-testid="perps-market-detail-header-price"
              >
                {displayPrice}
              </Text>
              <Text
                variant={TextVariant.BodySm}
                color={getChangeColor(displayChange)}
                data-testid="perps-market-detail-header-change"
              >
                {displayChange}
              </Text>
            </div>
          </div>
        </Box>

        <Box
          data-testid="perps-market-detail-favorite-button"
          aria-label={
            isInWatchlist
              ? t('perpsRemoveFromFavorites')
              : t('perpsAddToFavorites')
          }
          className="p-2 cursor-pointer transition-transform hover:scale-110"
          onClick={handleFavoriteClick}
        >
          <Icon
            name={isInWatchlist ? IconName.StarFilled : IconName.Star}
            size={IconSize.Md}
            color={
              isInWatchlist ? IconColor.IconDefault : IconColor.IconAlternative
            }
          />
        </Box>
      </Box>

      {/* Large price + 24h change — scrolls with the page */}
      <Box
        ref={setPriceRowRef}
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Baseline}
        paddingLeft={4}
        paddingRight={4}
        paddingTop={2}
        paddingBottom={2}
        gap={2}
        data-testid="perps-market-detail-summary"
      >
        <Text
          variant={TextVariant.AmountDisplayLg}
          fontFamily={FontFamily.Hero}
          data-testid="perps-market-detail-price"
        >
          {displayPrice}
        </Text>
        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Medium}
          color={getChangeColor(displayChange)}
          data-testid="perps-market-detail-change"
        >
          {displayChange}
        </Text>
      </Box>

      {/* OHLCV Bar — commented out for now
      {hoveredCandle && (
        <Box
          flexDirection={BoxFlexDirection.Row}
          justifyContent={BoxJustifyContent.Between}
          paddingLeft={4}
          paddingRight={4}
          paddingBottom={1}
          data-testid="perps-ohlcv-bar"
        >
          {[
            { label: 'Open', value: hoveredCandle.open },
            { label: 'Close', value: hoveredCandle.close },
            { label: 'High', value: hoveredCandle.high },
            { label: 'Low', value: hoveredCandle.low },
          ].map(({ label, value }) => (
            <Box
              key={label}
              flexDirection={BoxFlexDirection.Column}
              alignItems={BoxAlignItems.Start}
            >
              <Text variant={TextVariant.BodySm} fontWeight={FontWeight.Medium}>
                {`$${formatNumber(parseFloat(value), { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`}
              </Text>
              <Text
                variant={TextVariant.BodyXs}
                color={TextColor.TextAlternative}
              >
                {label}
              </Text>
            </Box>
          ))}
          <Box
            flexDirection={BoxFlexDirection.Column}
            alignItems={BoxAlignItems.End}
          >
            <Text variant={TextVariant.BodySm} fontWeight={FontWeight.Medium}>
              {`$${formatNumber(parseFloat(hoveredCandle.volume) * parseFloat(hoveredCandle.close), { notation: 'compact', maximumFractionDigits: 2 })}`}
            </Text>
            <Text
              variant={TextVariant.BodyXs}
              color={TextColor.TextAlternative}
            >
              Volume
            </Text>
          </Box>
        </Box>
      )}
      */}

      {/* Candle Period Selector */}
      <PerpsCandlePeriodSelector
        selectedPeriod={selectedPeriod}
        onPeriodChange={handlePeriodChange}
      />

      {/* Candlestick Chart */}
      <Box
        paddingLeft={4}
        paddingRight={4}
        paddingBottom={2}
        data-testid="perps-market-detail-chart"
      >
        {renderChartContent()}
      </Box>

      {/* Detail View Content */}
      <>
        {/* Position Section */}
        {position && (
          <Box paddingLeft={4} paddingRight={4}>
            <Box paddingBottom={2}>
              <Text
                variant={TextVariant.HeadingSm}
                fontWeight={FontWeight.Medium}
              >
                {t('perpsPosition')}
              </Text>
            </Box>

            {/* Position Details Cards */}
            <Box flexDirection={BoxFlexDirection.Column} gap={2} paddingTop={2}>
              {/* First Row: P&L and Return */}
              <Box flexDirection={BoxFlexDirection.Row} gap={2}>
                {/* P&L Card */}
                <Box className="flex-1 rounded-xl bg-muted px-4 py-3">
                  <Box paddingBottom={1}>
                    <Text
                      variant={TextVariant.BodySm}
                      color={TextColor.TextAlternative}
                    >
                      {t('perpsPnl')}
                    </Text>
                  </Box>
                  <SensitiveText
                    variant={TextVariant.BodyMd}
                    fontWeight={FontWeight.Medium}
                    color={positionPnlColor}
                    isHidden={privacyMode}
                    data-testid="perps-position-pnl-value"
                  >
                    {formatPnl(position.unrealizedPnl)}
                  </SensitiveText>
                </Box>

                {/* Return Card */}
                <Box className="flex-1 rounded-xl bg-muted px-4 py-3">
                  <Box paddingBottom={1}>
                    <Text
                      variant={TextVariant.BodySm}
                      color={TextColor.TextAlternative}
                    >
                      {t('perpsReturn')}
                    </Text>
                  </Box>
                  <SensitiveText
                    variant={TextVariant.BodyMd}
                    fontWeight={FontWeight.Medium}
                    color={positionReturnColor}
                    isHidden={privacyMode}
                    data-testid="perps-position-return-value"
                  >
                    {/* Controller/mobile ROE is a ratio (e.g. 0.1579), same as what the formatter expects. */}
                    {formatPercentWithMinThreshold(
                      Number.parseFloat(position.returnOnEquity),
                    )}
                  </SensitiveText>
                </Box>
              </Box>

              {/* Second Row: Size and Margin */}
              <Box flexDirection={BoxFlexDirection.Row} gap={2}>
                {/* Size Card */}
                <Box
                  className="flex-1 cursor-pointer rounded-xl bg-muted px-4 py-3 hover:bg-muted-hover active:bg-muted-pressed"
                  flexDirection={BoxFlexDirection.Column}
                  onClick={() => {
                    setShowSizeInFiat((prev) => !prev);
                  }}
                >
                  <Box paddingBottom={1}>
                    <Text
                      variant={TextVariant.BodySm}
                      color={TextColor.TextAlternative}
                    >
                      {t('perpsSize')}
                    </Text>
                  </Box>
                  <SensitiveText
                    variant={TextVariant.BodyMd}
                    fontWeight={FontWeight.Medium}
                    isHidden={privacyMode}
                    data-testid="perps-position-size-value"
                  >
                    {showSizeInFiat && Boolean(position.entryPrice)
                      ? formatPerpsFiatMinimal(
                          Math.abs(parseFloat(position.size)) *
                            parsePerpsDisplayPrice(position.entryPrice),
                        )
                      : `${formatPositionSize(
                          Math.abs(parseFloat(position.size)),
                          marketInfo?.szDecimals,
                        )} ${getDisplaySymbol(position.symbol)}`}
                  </SensitiveText>
                </Box>

                {/* Margin Card - click to open Add/Remove margin popover */}
                <Box
                  ref={setMarginMenuRef}
                  className="relative flex-1 rounded-xl bg-muted px-4 py-3 cursor-pointer hover:bg-muted-hover active:bg-muted-pressed transition-colors"
                  flexDirection={BoxFlexDirection.Column}
                  onClick={handleOpenMarginMenu}
                  data-testid="perps-margin-card"
                >
                  <Box paddingBottom={1}>
                    <Text
                      variant={TextVariant.BodySm}
                      color={TextColor.TextAlternative}
                    >
                      {t('perpsMargin')}
                    </Text>
                  </Box>
                  <SensitiveText
                    variant={TextVariant.BodyMd}
                    fontWeight={FontWeight.Medium}
                    isHidden={privacyMode}
                    data-testid="perps-position-margin-value"
                  >
                    {formatPerpsFiatMinimal(position.marginUsed)}
                  </SensitiveText>
                  <Popover
                    referenceElement={marginMenuElement}
                    isOpen={isMarginMenuOpen}
                    isPortal
                    onClickOutside={() => setIsMarginMenuOpen(false)}
                    onPressEscKey={() => setIsMarginMenuOpen(false)}
                    position={PopoverPosition.Top}
                    preventOverflow
                    flip
                    offset={[0, 8]}
                    padding={0}
                    className="min-w-[220px] rounded-lg z-[1050]"
                    data-testid="perps-margin-menu"
                  >
                    <Box flexDirection={BoxFlexDirection.Column}>
                      <PopoverMenuItem
                        icon={IconName.Add}
                        label={t('perpsAddMargin')}
                        description={t('perpsAddMarginDescription')}
                        onClick={handleOpenAddMarginModal}
                        className="rounded-t-lg py-3"
                        data-testid="perps-margin-menu-add"
                      />
                      <PopoverMenuItem
                        icon={IconName.Minus}
                        label={t('perpsRemoveMargin')}
                        description={t('perpsRemoveMarginDescription')}
                        onClick={handleOpenDecreaseMarginModal}
                        className="rounded-b-lg py-3"
                        data-testid="perps-margin-menu-remove"
                      />
                    </Box>
                  </Popover>
                </Box>
              </Box>

              {/* Third Row: Auto Close - Click to open modal */}
              <Box
                className={`rounded-xl bg-muted px-4 py-3 transition-colors ${isPositionSeeded ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:bg-muted-hover active:bg-muted-pressed'}`}
                flexDirection={BoxFlexDirection.Row}
                justifyContent={BoxJustifyContent.Between}
                alignItems={BoxAlignItems.Center}
                onClick={isPositionSeeded ? undefined : handleOpenTPSLModal}
                aria-disabled={isPositionSeeded}
                data-testid="perps-auto-close-row"
              >
                <Box flexDirection={BoxFlexDirection.Column}>
                  <Box paddingBottom={1}>
                    <Text
                      variant={TextVariant.BodySm}
                      color={TextColor.TextAlternative}
                    >
                      {t('perpsAutoClose')}
                    </Text>
                  </Box>
                  <Box
                    flexDirection={BoxFlexDirection.Row}
                    alignItems={BoxAlignItems.Center}
                    gap={1}
                  >
                    <Text
                      variant={TextVariant.BodyMd}
                      fontWeight={FontWeight.Medium}
                    >
                      TP{' '}
                    </Text>
                    <SensitiveText
                      variant={TextVariant.BodyMd}
                      fontWeight={FontWeight.Medium}
                      isHidden={privacyMode}
                      data-testid="perps-auto-close-tp-value"
                    >
                      {effectiveTakeProfitPrice
                        ? formatPerpsFiatUniversal(effectiveTakeProfitPrice)
                        : '-'}
                    </SensitiveText>
                    <Text
                      variant={TextVariant.BodyMd}
                      fontWeight={FontWeight.Medium}
                    >
                      , SL{' '}
                    </Text>
                    <SensitiveText
                      variant={TextVariant.BodyMd}
                      fontWeight={FontWeight.Medium}
                      isHidden={privacyMode}
                      data-testid="perps-auto-close-sl-value"
                    >
                      {effectiveStopLossPrice
                        ? formatPerpsFiatUniversal(effectiveStopLossPrice)
                        : '-'}
                    </SensitiveText>
                  </Box>
                </Box>
                <Icon
                  name={IconName.ArrowRight}
                  size={IconSize.Sm}
                  color={IconColor.IconAlternative}
                />
              </Box>

              {/* Details Section */}
              <Box paddingTop={4} paddingBottom={2}>
                <Text
                  variant={TextVariant.HeadingSm}
                  fontWeight={FontWeight.Medium}
                >
                  {t('perpsDetails')}
                </Text>
              </Box>
              <Box flexDirection={BoxFlexDirection.Column}>
                {/* Direction Row */}
                <Box
                  className="rounded-t-xl bg-muted px-4 py-3"
                  flexDirection={BoxFlexDirection.Row}
                  justifyContent={BoxJustifyContent.Between}
                  alignItems={BoxAlignItems.Center}
                >
                  <Text
                    variant={TextVariant.BodySm}
                    color={TextColor.TextAlternative}
                  >
                    {t('perpsDirection')}
                  </Text>
                  <Text
                    variant={TextVariant.BodySm}
                    fontWeight={FontWeight.Medium}
                    color={
                      parseFloat(position.size) >= 0
                        ? TextColor.SuccessDefault
                        : TextColor.ErrorDefault
                    }
                    data-testid="perps-position-leverage"
                  >
                    {parseFloat(position.size) >= 0
                      ? t('perpsLong')
                      : t('perpsShort')}{' '}
                    {position.leverage.value === undefined
                      ? PERPS_CONSTANTS.FallbackDataDisplay
                      : `${position.leverage.value}x`}
                  </Text>
                </Box>

                {/* Entry Price Row */}
                <Box
                  className="bg-muted px-4 py-3"
                  flexDirection={BoxFlexDirection.Row}
                  justifyContent={BoxJustifyContent.Between}
                  alignItems={BoxAlignItems.Center}
                >
                  <Text
                    variant={TextVariant.BodySm}
                    color={TextColor.TextAlternative}
                  >
                    {t('perpsEntryPrice')}
                  </Text>
                  <SensitiveText
                    variant={TextVariant.BodySm}
                    fontWeight={FontWeight.Medium}
                    isHidden={privacyMode}
                    data-testid="perps-position-entry-value"
                  >
                    {formatPerpsFiatUniversal(position.entryPrice)}
                  </SensitiveText>
                </Box>

                {/* Liquidation Price Row */}
                <Box
                  className="bg-muted px-4 py-3"
                  flexDirection={BoxFlexDirection.Row}
                  justifyContent={BoxJustifyContent.Between}
                  alignItems={BoxAlignItems.Center}
                >
                  <Text
                    variant={TextVariant.BodySm}
                    color={TextColor.TextAlternative}
                  >
                    {t('perpsLiquidationPrice')}
                  </Text>
                  <SensitiveText
                    variant={TextVariant.BodySm}
                    fontWeight={FontWeight.Medium}
                    isHidden={privacyMode}
                    data-testid="perps-position-liquidation-value"
                  >
                    {formatPerpsLiquidationPrice(position.liquidationPrice)}
                  </SensitiveText>
                </Box>

                {/* Funding Payments Row */}
                <Box
                  className="rounded-b-xl bg-muted px-4 py-3"
                  flexDirection={BoxFlexDirection.Row}
                  justifyContent={BoxJustifyContent.Between}
                  alignItems={BoxAlignItems.Center}
                >
                  <Text
                    variant={TextVariant.BodySm}
                    color={TextColor.TextAlternative}
                  >
                    {t('perpsFundingPayments')}
                  </Text>
                  <SensitiveText
                    variant={TextVariant.BodySm}
                    fontWeight={FontWeight.Medium}
                    isHidden={privacyMode}
                    data-testid="perps-position-funding-value"
                  >
                    {(() => {
                      if (!position.cumulativeFunding) {
                        return PERPS_CONSTANTS.FallbackDataDisplay;
                      }
                      const fundingSinceOpen = Number.parseFloat(
                        position.cumulativeFunding.sinceOpen,
                      );
                      const isNearZeroFunding =
                        Math.abs(fundingSinceOpen) < 0.005;
                      if (isNearZeroFunding) {
                        return '$0.00';
                      }
                      const signPrefix = fundingSinceOpen >= 0 ? '-' : '+';
                      return `${signPrefix}${formatPerpsFiat(
                        Math.abs(fundingSinceOpen),
                        { ranges: PRICE_RANGES_MINIMAL_VIEW },
                      )}`;
                    })()}
                  </SensitiveText>
                </Box>
              </Box>
            </Box>
          </Box>
        )}

        {/* Orders Section - shown regardless of position, but only if there are orders */}
        {orders.length > 0 && (
          <Box paddingLeft={4} paddingRight={4}>
            <Box
              paddingTop={4}
              paddingBottom={2}
              data-testid="perps-orders-section-header"
            >
              <Text
                variant={TextVariant.HeadingSm}
                fontWeight={FontWeight.Medium}
              >
                {t('perpsOrders')}
              </Text>
            </Box>
            <Box
              flexDirection={BoxFlexDirection.Column}
              className="overflow-hidden rounded-xl"
            >
              {orders.map((order) => (
                <OrderCard
                  key={order.orderId}
                  order={order}
                  variant="muted"
                  onClick={handleOrderClick}
                  assetName={market.name}
                />
              ))}
            </Box>
          </Box>
        )}

        {/* Stats Section - always visible */}
        <Box paddingLeft={4} paddingRight={4}>
          <Box
            paddingTop={4}
            paddingBottom={2}
            data-testid="perps-stats-section-header"
          >
            <Text
              variant={TextVariant.HeadingSm}
              fontWeight={FontWeight.Medium}
            >
              {t('perpsStats')}
            </Text>
          </Box>
          <Box
            flexDirection={BoxFlexDirection.Column}
            className="overflow-hidden rounded-xl"
          >
            {/* 24h Volume Row */}
            <Box
              className="bg-muted px-4 py-3"
              flexDirection={BoxFlexDirection.Row}
              justifyContent={BoxJustifyContent.Between}
              alignItems={BoxAlignItems.Center}
            >
              <Text
                variant={TextVariant.BodySm}
                color={TextColor.TextAlternative}
              >
                {t('perps24hVolume')}
              </Text>
              <Text variant={TextVariant.BodySm} fontWeight={FontWeight.Medium}>
                {market.volume}
              </Text>
            </Box>

            {/* Open Interest Row */}
            {market.openInterest && (
              <Box
                className="bg-muted px-4 py-3"
                flexDirection={BoxFlexDirection.Row}
                justifyContent={BoxJustifyContent.Between}
                alignItems={BoxAlignItems.Center}
              >
                <Box
                  flexDirection={BoxFlexDirection.Row}
                  alignItems={BoxAlignItems.Center}
                  gap={1}
                >
                  <Text
                    variant={TextVariant.BodySm}
                    color={TextColor.TextAlternative}
                  >
                    {t('perpsOpenInterest')}
                  </Text>
                  <Tooltip
                    position="top"
                    html={t('perpsOpenInterestTooltip')}
                    interactive
                  >
                    <Icon
                      name={IconName.Info}
                      size={IconSize.Xs}
                      color={IconColor.IconAlternative}
                    />
                  </Tooltip>
                </Box>
                <Text
                  variant={TextVariant.BodySm}
                  fontWeight={FontWeight.Medium}
                >
                  {market.openInterest}
                </Text>
              </Box>
            )}

            {/* Funding Rate Row */}
            {market.fundingRate !== undefined && (
              <Box
                className="bg-muted px-4 py-3"
                flexDirection={BoxFlexDirection.Row}
                justifyContent={BoxJustifyContent.Between}
                alignItems={BoxAlignItems.Center}
              >
                <Box
                  flexDirection={BoxFlexDirection.Row}
                  alignItems={BoxAlignItems.Center}
                  gap={1}
                >
                  <Text
                    variant={TextVariant.BodySm}
                    color={TextColor.TextAlternative}
                  >
                    {t('perpsFundingRate')}
                  </Text>
                  <Tooltip
                    position="top"
                    html={t('perpsFundingRateTooltip')}
                    interactive
                  >
                    <Icon
                      name={IconName.Info}
                      size={IconSize.Xs}
                      color={IconColor.IconAlternative}
                    />
                  </Tooltip>
                </Box>
                <Box
                  flexDirection={BoxFlexDirection.Row}
                  alignItems={BoxAlignItems.Center}
                  gap={1}
                >
                  <Text
                    variant={TextVariant.BodySm}
                    fontWeight={FontWeight.Medium}
                    color={
                      market.fundingRate >= 0
                        ? TextColor.SuccessDefault
                        : TextColor.ErrorDefault
                    }
                  >
                    {formatFundingRate(market.fundingRate)}
                  </Text>
                  <Text
                    variant={TextVariant.BodySm}
                    color={TextColor.TextAlternative}
                  >
                    ({fundingCountdown})
                  </Text>
                </Box>
              </Box>
            )}

            {/* Oracle Price Row */}
            <Box
              className="bg-muted px-4 py-3"
              flexDirection={BoxFlexDirection.Row}
              justifyContent={BoxJustifyContent.Between}
              alignItems={BoxAlignItems.Center}
            >
              <Box
                flexDirection={BoxFlexDirection.Row}
                alignItems={BoxAlignItems.Center}
                gap={1}
              >
                <Text
                  variant={TextVariant.BodySm}
                  color={TextColor.TextAlternative}
                >
                  {t('perpsOraclePrice')}
                </Text>
                <Tooltip
                  position="top"
                  html={t('perpsOraclePriceTooltip')}
                  interactive
                >
                  <Icon
                    name={IconName.Info}
                    size={IconSize.Xs}
                    color={IconColor.IconAlternative}
                  />
                </Tooltip>
              </Box>
              <Text
                variant={TextVariant.BodySm}
                fontWeight={FontWeight.Medium}
                data-testid="perps-market-detail-oracle-price"
              >
                {livePrice?.oraclePrice
                  ? formatPerpsFiatUniversal(livePrice.oraclePrice)
                  : '—'}
              </Text>
            </Box>
          </Box>
        </Box>

        {hasAboutDescription && (
          // Key the observed wrapper, not only the section. A market change
          // must detach the intersection observer so `viewed` fires again
          // when this section stays on screen.
          <div key={market.symbol} ref={aboutRef}>
            <PerpsMarketAbout
              description={market.description}
              assetName={market.name}
            />
          </div>
        )}

        {/* Recent Activity Section - always visible */}
        <Box paddingTop={4} paddingBottom={4}>
          <PerpsMarketRecentActivity symbol={decodedSymbol} />

          <Box paddingLeft={4} paddingRight={4}>
            {/* Learn Section */}
            <Box
              className="mt-4 w-full cursor-pointer rounded-xl bg-muted px-4 py-3 hover:bg-muted-hover active:bg-muted-pressed"
              flexDirection={BoxFlexDirection.Row}
              justifyContent={BoxJustifyContent.Between}
              alignItems={BoxAlignItems.Center}
              data-testid="perps-learn-basics"
              onClick={() => {
                track(MetaMetricsEventName.PerpsUiInteraction, {
                  [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
                    PERPS_EVENT_VALUE.INTERACTION_TYPE.BUTTON_CLICKED,
                  [PERPS_EVENT_PROPERTY.BUTTON_CLICKED]:
                    PERPS_EVENT_VALUE.BUTTON_CLICKED.TUTORIAL,
                  [PERPS_EVENT_PROPERTY.BUTTON_LOCATION]:
                    PERPS_EVENT_VALUE.BUTTON_LOCATION.ASSET_DETAILS,
                });
                dispatch(setTutorialModalOpen(true));
              }}
            >
              <Text variant={TextVariant.BodyMd} fontWeight={FontWeight.Medium}>
                {t('perpsLearnBasics')}
              </Text>
              <Icon
                name={IconName.ArrowRight}
                size={IconSize.Sm}
                color={IconColor.IconAlternative}
              />
            </Box>

            {/* Disclaimer */}
            <Box paddingTop={4} paddingBottom={4}>
              <Text
                variant={TextVariant.BodyXs}
                color={TextColor.TextAlternative}
              >
                {t('perpsDisclaimer')}
              </Text>
            </Box>
          </Box>
        </Box>
      </>

      {/* Sticky Footer */}
      <Box
        className="sticky bottom-0 left-0 right-0 bg-default border-t border-muted"
        paddingLeft={4}
        paddingRight={4}
        paddingTop={3}
        paddingBottom={4}
      >
        {/* With Position: Show Modify dropdown and Close button */}
        {position && (
          <Box
            flexDirection={BoxFlexDirection.Row}
            gap={3}
            data-testid="perps-position-cta-buttons"
          >
            {/* Modify dropdown */}
            <Box ref={setModifyMenuRef} className="flex-1 min-w-0">
              <Button
                variant={ButtonVariant.Secondary}
                size={ButtonSize.Lg}
                onClick={() => {
                  gate(() => {
                    if (!isEligible) {
                      setIsGeoBlockModalOpen(true);
                      return;
                    }
                    setIsModifyMenuOpen((prev) => !prev);
                  }).catch((error: unknown) => {
                    console.error(error);
                  });
                }}
                disabled={isPositionSeeded}
                className="w-full flex items-center gap-2"
                data-testid="perps-modify-cta-button"
              >
                {t('perpsModify')}
                <Icon
                  name={
                    isModifyMenuOpen ? IconName.ArrowUp : IconName.ArrowDown
                  }
                  size={IconSize.Sm}
                  color={IconColor.IconDefault}
                />
              </Button>
              <Popover
                referenceElement={modifyMenuElement}
                isOpen={isModifyMenuOpen}
                isPortal
                onClickOutside={() => setIsModifyMenuOpen(false)}
                onPressEscKey={() => setIsModifyMenuOpen(false)}
                position={PopoverPosition.Top}
                preventOverflow
                flip
                offset={[0, 8]}
                padding={0}
                className="rounded-lg z-[1050] w-[294px]"
                data-testid="perps-modify-menu"
              >
                <Box flexDirection={BoxFlexDirection.Column}>
                  <PopoverMenuItem
                    icon={IconName.Add}
                    label={t('perpsAddExposure')}
                    description={
                      parseFloat(position.size) >= 0
                        ? t('perpsAddExposureDescriptionLong')
                        : t('perpsAddExposureDescriptionShort')
                    }
                    onClick={handleAddExposure}
                    className="rounded-t-lg"
                    data-testid="perps-modify-menu-add-exposure"
                  />
                  <PopoverMenuItem
                    icon={IconName.Minus}
                    label={t('perpsReduceExposure')}
                    description={
                      parseFloat(position.size) >= 0
                        ? t('perpsReduceExposureDescriptionLong')
                        : t('perpsReduceExposureDescriptionShort')
                    }
                    onClick={handleReduceExposure}
                    data-testid="perps-modify-menu-reduce-exposure"
                  />
                  <PopoverMenuItem
                    icon={IconName.SwapHorizontal}
                    label={t('perpsReversePosition')}
                    description={
                      parseFloat(position.size) >= 0
                        ? t('perpsReversePositionDescriptionLong')
                        : t('perpsReversePositionDescriptionShort')
                    }
                    onClick={handleOpenReverseModal}
                    className="rounded-b-lg"
                    data-testid="perps-modify-menu-reverse-position"
                  />
                </Box>
              </Popover>
            </Box>

            {/* Close Button - White / Primary style */}
            <Box className="flex-1 min-w-0">
              <Button
                variant={ButtonVariant.Primary}
                size={ButtonSize.Lg}
                onClick={handleClosePosition}
                disabled={isPositionSeeded}
                className="w-full"
                data-testid="perps-close-cta-button"
              >
                {parseFloat(position.size) >= 0
                  ? t('perpsCloseLong')
                  : t('perpsCloseShort')}
              </Button>
            </Box>
          </Box>
        )}

        {/* Without Position: Show Long and Short buttons */}
        {!position && (
          <Box
            flexDirection={BoxFlexDirection.Row}
            gap={3}
            data-testid="perps-trade-cta-buttons"
          >
            {/* Long Button */}
            <Button
              variant={ButtonVariant.Primary}
              size={ButtonSize.Lg}
              onClick={() => handleOpenOrder('long')}
              disabled={isLoadingAccount}
              className="flex-1"
              data-testid="perps-long-cta-button"
            >
              {t('perpsLong')}
            </Button>

            {/* Short Button */}
            <Button
              variant={ButtonVariant.Primary}
              size={ButtonSize.Lg}
              onClick={() => handleOpenOrder('short')}
              disabled={isLoadingAccount}
              className="flex-1"
              data-testid="perps-short-cta-button"
            >
              {t('perpsShort')}
            </Button>
          </Box>
        )}
      </Box>

      {/* Add / Decrease margin modals (from Modify menu) */}
      {position && selectedAddress && marginModalMode && (
        <EditMarginModal
          isOpen={marginModalMode !== null}
          onClose={handleCloseMarginModal}
          position={position}
          account={account}
          currentPrice={currentPrice}
          mode={marginModalMode}
        />
      )}

      {position && isReverseModalOpen && (
        <ReversePositionModal
          isOpen={isReverseModalOpen}
          onClose={handleCloseReverseModal}
          position={position}
          currentPrice={currentPrice}
          sizeDecimals={marketInfo?.szDecimals}
        />
      )}

      {/* TP/SL update modal (from Auto Close row) */}
      {position && isTPSLModalOpen && (
        <UpdateTPSLModal
          key={position.symbol}
          isOpen={isTPSLModalOpen}
          onClose={handleCloseTPSLModal}
          position={{
            ...position,
            takeProfitPrice: effectiveTakeProfitPrice,
            stopLossPrice: effectiveStopLossPrice,
          }}
          currentPrice={currentPrice}
        />
      )}

      {/* Close position modal */}
      {position && isCloseModalOpen && (
        <ClosePositionModal
          isOpen={isCloseModalOpen}
          onClose={() => setIsCloseModalOpen(false)}
          position={position}
          currentPrice={currentPrice}
          oraclePrice={livePrice?.oraclePrice}
          markPrice={livePrice?.markPrice}
          sizeDecimals={marketInfo?.szDecimals}
          buttonClicked={closeButtonClicked}
          buttonLocation={PERPS_EVENT_VALUE.BUTTON_LOCATION.ASSET_DETAILS}
          displayPrice={displayPrice}
          displayChange={displayChange}
        />
      )}

      {/* Cancel order modal */}
      {cancelOrderTarget && (
        <CancelOrderModal
          isOpen={cancelOrderTarget !== null}
          onClose={() => setCancelOrderTarget(null)}
          order={cancelOrderTarget}
        />
      )}

      {/* Tutorial modal — opened via "Learn the basics of perps" */}
      <PerpsTutorialModal />

      <PerpsGeoBlockModal
        isOpen={isGeoBlockModalOpen}
        onClose={() => setIsGeoBlockModalOpen(false)}
      />
    </Box>
  );
};

export default PerpsMarketDetailPage;
