/**
 * Platform Infrastructure for PerpsController
 *
 * Provides the PerpsPlatformDependencies required by @metamask/perps-controller.
 * Several dependencies are stubbed pending integration with extension services.
 */

import { CaipAccountId, createProjectLogger } from '@metamask/utils';
import type * as Sentry from '@sentry/browser';
import type {
  PerpsPlatformDependencies,
  PerpsCacheInvalidator,
  MarketDataFormatters,
  PerpsLogger,
  PerpsDebugLogger,
  PerpsMetrics,
  PerpsPerformance,
  PerpsTracer,
  PerpsStreamManager,
  PerpsAnalyticsEvent,
  PerpsAnalyticsProperties,
  PerpsTraceName,
  InvalidateCacheParams,
  FiatRangeConfig,
} from '@metamask/perps-controller';
import {
  formatPerpsFiat,
  formatPercentage,
  formatVolume,
  PRICE_RANGES_UNIVERSAL,
} from '../../../../shared/lib/perps-formatters';
import { PERPS_EVENT_PROPERTY } from '../../../../shared/constants/perps-events';
import { MetaMetricsEventCategory } from '../../../../shared/constants/metametrics';
import { createEventBuilder, trackEvent } from '../analytics';
import { captureException } from '../../../../shared/lib/sentry';
import { ENVIRONMENT } from '../../../../shared/constants/build';
import { isBeta } from '../../../../shared/lib/build-types';
import { validatedVersionGatedFeatureFlag } from '../../../../shared/lib/feature-flags/version-gating';
import { trace, endTrace, TraceName } from '../../../../shared/lib/trace';
import { isBenignDisconnectError } from './perps-error-utils';

const TERMINAL_API_URLS = {
  dev: 'https://terminal.dev-api.cx.metamask.io/v1/perpetuals',
  uat: 'https://terminal.uat-api.cx.metamask.io/v1/perpetuals',
  prd: 'https://terminal.api.cx.metamask.io/v1/perpetuals',
} as const;

function getTerminalApiUrl(): string {
  if (
    process.env.METAMASK_ENVIRONMENT === ENVIRONMENT.DEVELOPMENT ||
    process.env.METAMASK_ENVIRONMENT === ENVIRONMENT.TESTING
  ) {
    return TERMINAL_API_URLS.dev;
  }

  // Beta builds target UAT for all non-dev/testing environments.
  if (isBeta()) {
    return TERMINAL_API_URLS.uat;
  }

  if (
    process.env.METAMASK_ENVIRONMENT === ENVIRONMENT.PRODUCTION ||
    process.env.METAMASK_ENVIRONMENT === ENVIRONMENT.RELEASE_CANDIDATE
  ) {
    return TERMINAL_API_URLS.prd;
  }

  return TERMINAL_API_URLS.uat;
}

/**
 * Dependencies required to wire {@link createPerpsInfrastructure} to extension services.
 */
export type InfrastructureDeps = {
  getStorageItem: (key: string) => Promise<{
    result?: unknown;
    error?: Error;
  }>;
  setStorageItem: (key: string, value: string) => Promise<void>;
  removeStorageItem: (key: string) => Promise<void>;
  /**
   * Returns true while a self-initiated disconnect() is in progress (e.g.
   * during an account switch). Used to suppress benign WS-race errors that
   * are guaranteed to be side-effects of our own teardown rather than real
   * failures.
   */
  isDisconnecting?: () => boolean;
  /**
   * Bridge to {@link RewardsController.getPerpsDiscountForAccount}. The
   * rewards controller owns the fee-discount logic; perps just supplies the
   * account and its own base fee in bips. The controller returns null when
   * the discount is currently unknowable (unhydrated cache, fetch error, no
   * subscription); this adapter collapses null to 0 before returning to the
   * core perps-controller, which expects a numeric discount.
   */
  getPerpsDiscountForAccount: (
    caipAccountId: `${string}:${string}:${string}`,
    baseFeeBips: number,
  ) => Promise<number | null>;
  /**
   * Merges controller-stored UTM attribution into event properties before
   * MetaMetrics emission. Optional so unit tests can omit it;
   * production wiring supplies PerpsController.mergeAttributionContext.
   */
  mergeAttributionContext?: (
    properties?: PerpsAnalyticsProperties,
  ) => PerpsAnalyticsProperties;
};

const debugLog = createProjectLogger('perps');

function createLogger(deps: InfrastructureDeps): PerpsLogger {
  return {
    error: (error, options) => {
      // Suppress benign WS-close errors only while our own disconnect() is
      // active (account switch in progress). Outside that window the same
      // error shapes indicate real connectivity problems and must reach Sentry.
      //
      // KNOWN TRADEOFF: this guard intentionally suppresses every benign-shaped
      // error during the disconnect window, including write-context errors
      // (placeOrder, editOrder, cancelOrder, closePosition, updateMargin,
      // flipPosition, withdraw, ...). We accept this for two reasons:
      //
      //   1. Account switches generate a high volume of in-flight read/stream
      //      cancellations whose error shape is indistinguishable from a true
      //      write race at this layer. Reporting them clutters both the dev
      //      console (captureException -> console.error) and the Sentry inbox
      //      enough to drown out real signal. We verified empirically that
      //      gating on `options.context.data.method` to let write-path errors
      //      through produced many false positives during normal account
      //      switches without surfacing actionable failures.
      //   2. Writes that genuinely race with `disconnect()` are observable to
      //      the user via the UI (orders surface success/failure inline and
      //      withdrawals via transaction state) and to the team via product
      //      reports, so we are not relying on Sentry as the primary signal
      //      for "did the order go through?" during account switches.
      //
      // If that invariant changes (e.g. writes start being issued from
      // non-user-initiated paths during disconnect, or UI surfacing weakens),
      // tighten this guard by gating on `options.context.data.method` against
      // the upstream write-method names so write contexts bypass suppression.
      if (
        isBenignDisconnectError(error) &&
        (deps.isDisconnecting?.() ?? false)
      ) {
        debugLog('Suppressed benign perps WS disconnect race', error, options);
        return;
      }
      const withScope = globalThis.sentry?.withScope;
      if (!withScope) {
        captureException(error);
        return;
      }
      withScope((scope: Sentry.Scope) => {
        scope.setTag('feature', 'perps');
        if (options?.level) {
          scope.setLevel(options.level);
        }
        if (options?.fingerprint) {
          scope.setFingerprint(options.fingerprint);
        }
        if (options?.tags) {
          for (const [k, v] of Object.entries(options.tags)) {
            scope.setTag(k, String(v));
          }
        }
        if (options?.context) {
          scope.setContext(options.context.name, options.context.data);
        }
        if (options?.extras) {
          scope.setExtras(options.extras);
        }
        captureException(error);
      });
    },
  };
}

function createDebugLogger(): PerpsDebugLogger {
  return { log: debugLog };
}

function createMetrics(
  mergeAttributionContext?: InfrastructureDeps['mergeAttributionContext'],
): PerpsMetrics {
  return {
    // isEnabled always true: AnalyticsController.trackEvent is a no-op when the
    // user has not opted into analytics, so consent filtering is enforced at
    // that layer rather than here. Mobile delegates this check to
    // analytics.isEnabled() directly because it uses a different analytics stack.
    isEnabled: () => true,
    trackPerpsEvent: (
      event: PerpsAnalyticsEvent,
      properties: PerpsAnalyticsProperties,
    ) => {
      // Merge stored UTM context into every controller-emitted event so AC3
      // attribution reaches MetaMetrics (TradingService only attaches
      // entry/discovery/hlFeeRate from trackingData, not UTM).
      const attributedProperties = mergeAttributionContext
        ? mergeAttributionContext(properties)
        : properties;
      // NOTE: controller-emitted events (transaction events) are
      // fired from the background PerpsController singleton, which has no
      // knowledge of which UI surface (sidepanel/popup/fullscreen) initiated
      // them. Stamping the real environment_type here is intentionally NOT
      // done: it cannot be scoped per-request without controller support
      // (TradingService forwards only entry/discovery/perpDiscovery/hlFeeRate
      // from trackingData, and a shared background mutable would misattribute
      // concurrent surfaces). It is deferred to the controller (9.2.2). Note
      // client-emitted perps events (ScreenViewed, UiInteraction, PerpsError,
      // TransactionConsidered) already carry the correct environment_type via
      // useAnalytics, so only background transaction events are affected.
      trackEvent(
        createEventBuilder(event)
          .addCategory(MetaMetricsEventCategory.Perps)
          .addProperties({
            ...attributedProperties,
            [PERPS_EVENT_PROPERTY.TIMESTAMP]: Date.now(),
          })
          .build(),
      );
    },
  };
}

function createPerformance(): PerpsPerformance {
  return {
    now: () => performance.now(),
  };
}

const MAX_PENDING_SPANS = 50;

const PERPS_TRACE_NAMES = {
  'Perps Open Position': TraceName.PerpsOpenPosition,
  'Perps Close Position': TraceName.PerpsClosePosition,
  'Perps Deposit': TraceName.PerpsDeposit,
  'Perps Withdraw': TraceName.PerpsWithdraw,
  'Perps Place Order': TraceName.PerpsPlaceOrder,
  'Perps Edit Order': TraceName.PerpsEditOrder,
  'Perps Cancel Order': TraceName.PerpsCancelOrder,
  'Perps Update TP/SL': TraceName.PerpsUpdateTPSL,
  'Perps Update Margin': TraceName.PerpsUpdateMargin,
  'Perps Flip Position': TraceName.PerpsFlipPosition,
  'Perps Market Data Update': TraceName.PerpsMarketDataUpdate,
  'Perps Order View': TraceName.PerpsOrderView,
  'Perps Tab View': TraceName.PerpsTabView,
  'Perps Market List View': TraceName.PerpsMarketListView,
  'Perps Position Details View': TraceName.PerpsPositionDetailsView,
  'Perps Adjust Margin View': TraceName.PerpsAdjustMarginView,
  'Perps Order Details View': TraceName.PerpsOrderDetailsView,
  'Perps Order Book View': TraceName.PerpsOrderBookView,
  'Perps Flip Position Sheet': TraceName.PerpsFlipPositionSheet,
  'Perps Transactions View': TraceName.PerpsTransactionsView,
  'Perps Order Fills Fetch': TraceName.PerpsOrderFillsFetch,
  'Perps Orders Fetch': TraceName.PerpsOrdersFetch,
  'Perps Funding Fetch': TraceName.PerpsFundingFetch,
  'Perps Get Positions': TraceName.PerpsGetPositions,
  'Perps Get Account State': TraceName.PerpsGetAccountState,
  'Perps Get Historical Portfolio': TraceName.PerpsGetHistoricalPortfolio,
  'Perps Get Markets': TraceName.PerpsGetMarkets,
  'Perps Get Market Data With Prices': TraceName.PerpsGetMarketDataWithPrices,
  'Perps Fetch Historical Candles': TraceName.PerpsFetchHistoricalCandles,
  'Perps WebSocket Connected': TraceName.PerpsWebSocketConnected,
  'Perps WebSocket Disconnected': TraceName.PerpsWebSocketDisconnected,
  'Perps WebSocket First Positions': TraceName.PerpsWebSocketFirstPositions,
  'Perps WebSocket First Orders': TraceName.PerpsWebSocketFirstOrders,
  'Perps WebSocket First Account': TraceName.PerpsWebSocketFirstAccount,
  'Perps Data Lake Report': TraceName.PerpsDataLakeReport,
  'Perps Rewards API Call': TraceName.PerpsRewardsAPICall,
  'Perps Close Position View': TraceName.PerpsClosePositionView,
  'Perps Withdraw View': TraceName.PerpsWithdrawView,
  'Perps Connection Establishment': TraceName.PerpsConnectionEstablishment,
  'Perps Account Switch Reconnection': TraceName.PerpsAccountSwitchReconnection,
  'Perps Market Data Preload': TraceName.PerpsMarketDataPreload,
  'Perps User Data Preload': TraceName.PerpsUserDataPreload,
} as const satisfies Record<PerpsTraceName, TraceName>;

function createTracer(): PerpsTracer {
  const pendingSpans = new Map<
    `${PerpsTraceName}:${string}`,
    { name: TraceName; id: string }
  >();

  return {
    trace: (params) => {
      const request = { ...params, name: PERPS_TRACE_NAMES[params.name] };
      const key = `${params.name}:${params.id}` as const;
      const existing = pendingSpans.get(key);
      if (existing) {
        endTrace({
          ...existing,
          data: { success: false, reason: 'superseded' },
        });
        pendingSpans.delete(key);
      }
      if (pendingSpans.size >= MAX_PENDING_SPANS) {
        const oldest = pendingSpans.entries().next().value;
        if (oldest) {
          endTrace({
            ...oldest[1],
            data: { success: false, reason: 'capacity' },
          });
          pendingSpans.delete(oldest[0]);
        }
      }
      trace(request);
      pendingSpans.set(key, { name: request.name, id: request.id });
    },
    endTrace: (params) => {
      const key = `${params.name}:${params.id}` as const;
      const pending = pendingSpans.get(key);
      if (pending) {
        endTrace({
          ...pending,
          status: params.status,
          data: params.data,
        });
        pendingSpans.delete(key);
      }
    },
    setMeasurement: (name: string, value: number, unit: string) => {
      globalThis.sentry?.setMeasurement?.(name, value, unit);
    },
    addBreadcrumb: (breadcrumb: {
      category: string;
      message: string;
      level: 'fatal' | 'error' | 'warning' | 'log' | 'info' | 'debug';
      data?: Record<string, unknown>;
    }) => {
      globalThis.sentry?.addBreadcrumb?.(breadcrumb);
    },
  };
}

function createStreamManager(): PerpsStreamManager {
  return {
    pauseChannel: (_channel: string) => {
      // No-op for PoC
    },
    resumeChannel: (_channel: string) => {
      // No-op for PoC
    },
    clearAllChannels: () => {
      // No-op for PoC
    },
  };
}

function createFeatureFlags(): PerpsPlatformDependencies['featureFlags'] {
  return {
    validateVersionGated: (flag) => validatedVersionGatedFeatureFlag(flag),
  };
}

function createMarketDataFormatters(): MarketDataFormatters {
  return {
    // Mobile-parity magnitude-aware volume formatter (2 decimals for B/M, 0 for
    // K, 2 below $1K). Replaces the previous Intl.NumberFormat compact config,
    // which dropped trailing `.0` on round billions (`$2B` instead of mobile's
    // `$2.30B`). See shared/lib/perps-formatters.ts:formatVolume.
    formatVolume: (value: number) => formatVolume(value),
    formatPerpsFiat: (
      value: number,
      options?: { ranges?: unknown[] },
    ): string =>
      formatPerpsFiat(value, {
        ...options,
        ranges: options?.ranges as FiatRangeConfig[] | undefined,
      }),
    formatPercentage: (percent: number) => formatPercentage(percent),
    priceRangesUniversal: PRICE_RANGES_UNIVERSAL,
  };
}

function createCacheInvalidator(): PerpsCacheInvalidator {
  return {
    invalidate: (_params: InvalidateCacheParams) => {
      // TODO: Wire to React Query or custom cache when ready
    },
    invalidateAll: () => {
      // TODO: Wire to React Query or custom cache when ready
    },
  };
}

const PERPS_DISK_CACHE_KEY_PREFIX = 'diskCache:';

function getDiskCacheStorageKey(key: string): string {
  return `${PERPS_DISK_CACHE_KEY_PREFIX}${key}`;
}

function createDiskCache(
  deps: InfrastructureDeps,
): PerpsPlatformDependencies['diskCache'] {
  const memoryCache = new Map<string, string>();

  return {
    getItem: async (key: string) => {
      if (memoryCache.has(key)) {
        return memoryCache.get(key) ?? null;
      }

      const { result, error } = await deps.getStorageItem(
        getDiskCacheStorageKey(key),
      );
      if (error || typeof result !== 'string') {
        return null;
      }
      memoryCache.set(key, result);
      return result;
    },
    setItem: async (key: string, value: string) => {
      await deps.setStorageItem(getDiskCacheStorageKey(key), value);
      memoryCache.set(key, value);
    },
    removeItem: async (key: string) => {
      await deps.removeStorageItem(getDiskCacheStorageKey(key));
      memoryCache.delete(key);
    },
  };
}

/**
 * Create the complete PerpsPlatformDependencies for the extension.
 *
 * @param deps - Platform hooks (storage, rewards, Sentry).
 * @returns PerpsPlatformDependencies object ready for PerpsController
 */
export function createPerpsInfrastructure(
  deps: InfrastructureDeps,
): PerpsPlatformDependencies {
  return {
    logger: createLogger(deps),
    debugLogger: createDebugLogger(),
    metrics: createMetrics(deps.mergeAttributionContext),
    performance: createPerformance(),
    tracer: createTracer(),
    streamManager: createStreamManager(),
    featureFlags: createFeatureFlags(),
    marketDataFormatters: createMarketDataFormatters(),
    cacheInvalidator: createCacheInvalidator(),
    diskCache: createDiskCache(deps),
    terminalApiUrl: getTerminalApiUrl(),
    rewards: {
      // The perps package only passes `caipAccountId`; the rewards controller
      // additionally needs the perps MetaMask builder base fee in bips so it
      // can convert the absolute reward fee into a discount fraction. We
      // source the base fee from the perps package's own constants here so
      // the rewards controller stays a pure transformer.
      getPerpsDiscountForAccount: async (
        caipAccountId: `${string}:${string}:${string}`,
        baseFeeBips: number,
      ) => {
        try {
          const result = await deps.getPerpsDiscountForAccount(
            caipAccountId,
            baseFeeBips,
          );
          // The rewards controller returns null when the discount is
          // currently unknowable; treat it the same as a thrown error so
          // the core perps-controller (which expects a number) sees a
          // safe "no discount" fallback.
          return result ?? 0;
        } catch {
          // Never let a discount lookup failure block a trade — return 0.
          return 0;
        }
      },
    },
  };
}
