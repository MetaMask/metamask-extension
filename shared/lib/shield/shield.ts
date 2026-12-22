import {
  CANCEL_TYPES,
  CancelType,
  PAYMENT_TYPES,
  PRODUCT_TYPES,
  ProductType,
  RECURRING_INTERVALS,
  Subscription,
} from '@metamask/subscription-controller';
import { DefaultSubscriptionPaymentOptions } from '../../types/metametrics';
// This file is only accessed by MetamaskController.
// eslint-disable-next-line import-x/no-restricted-paths
import { PreferencesController } from '../../../app/scripts/controllers/preferences-controller';
import type {
  RootMessenger,
  RootMessengerActions,
  RootMessengerEvents,
  // This file is only accessed by MetamaskController.
  // eslint-disable-next-line import-x/no-restricted-paths
} from '../../../app/scripts/lib/messenger';
import { getIsCoverageSubscriptionActive } from './subscription-utils';
import { loadShieldConfig } from './config';

/**
 * Get the gateway URL and bearer token for a security request. The gateway is
 * used for coverage subscribers (Shield or Money Account Plus).
 *
 * @param getToken - Returns the bearer token for the user.
 * @param getSubscriptionByProduct - Returns the subscription for a product, if any.
 * @param url - The URL to route through the gateway.
 * @param opts - Optional settings.
 * @param opts.origin - The origin of the request, forwarded to the gateway.
 * @param opts.remoteFeatureFlags - Remote feature flags for Plus gating.
 * @returns The gateway URL and authorization header.
 */
export async function getShieldGatewayConfig(
  getToken: () => Promise<string>,
  getSubscriptionByProduct: (
    productType: ProductType,
  ) => Subscription | undefined,
  url: string,
  opts?: {
    origin?: string;
    remoteFeatureFlags?: Record<string, unknown>;
  },
): Promise<{ newUrl: string; authorization: string | undefined }> {
  const shieldConfig = loadShieldConfig();
  const coverageSubscriptions = [
    getSubscriptionByProduct(PRODUCT_TYPES.SHIELD),
    getSubscriptionByProduct(PRODUCT_TYPES.MONEY_ACCOUNT_PLUS),
  ].filter((subscription): subscription is Subscription =>
    Boolean(subscription),
  );
  const isCoverageSubscriptionActive = getIsCoverageSubscriptionActive(
    coverageSubscriptions,
    opts?.remoteFeatureFlags,
  );

  if (!isCoverageSubscriptionActive) {
    return {
      newUrl: url,
      authorization: undefined,
    };
  }

  const host = shieldConfig.gatewayUrl;
  if (!host) {
    throw new Error('Shield gateway URL is not set');
  }

  try {
    let newUrl = `${host}/proxy?url=${encodeURIComponent(url)}`;
    const origin = opts?.origin;
    if (origin) {
      newUrl += `&origin=${encodeURIComponent(origin)}`;
    }

    let authorization = await getToken();
    if (authorization && !authorization.startsWith(`Bearer`)) {
      authorization = `Bearer ${authorization}`;
    }

    return {
      newUrl,
      authorization,
    };
  } catch (error) {
    console.error('Failed to get bearer token', error);
    return {
      newUrl: url,
      authorization: undefined,
    };
  }
}

/**
 * Get the default subscription payment options displayed to the user in the Shield plan page.
 * Since we can't access the UI here, we get from the AppStateController.
 *
 * @param defaultOption - The default option.
 * @returns The default subscription payment options.
 */
export function getDefaultSubscriptionPaymentOptions(
  defaultOption?: DefaultSubscriptionPaymentOptions,
) {
  const defaultBillingInterval =
    defaultOption?.defaultBillingInterval || RECURRING_INTERVALS.year;
  const defaultPaymentType =
    defaultOption?.defaultPaymentType || PAYMENT_TYPES.byCard;
  const defaultPaymentCurrency = defaultOption?.defaultPaymentCurrency || 'USD';
  const defaultPaymentChain = defaultOption?.defaultPaymentChain;
  return {
    defaultBillingInterval,
    defaultPaymentType,
    defaultPaymentCurrency,
    defaultPaymentChain,
  };
}

/**
 * Check if a product is an already trialed subscription
 *
 * @param trialProducts - The trial products.
 * @param product - The product.
 * @returns True if the product is a trialed subscription, false otherwise.
 */
export function getIsTrialedSubscription(
  trialProducts: ProductType[],
  product: ProductType,
): boolean {
  return Boolean(trialProducts?.includes(product));
}

/**
 * Check if subscription cancellation is not allowed based on cancel type
 *
 * @param cancelType - The cancel type from the subscription.
 * @returns True if cancellation is not allowed, false otherwise.
 */
export function getIsSubscriptionCancelNotAllowed(
  cancelType: CancelType,
): boolean {
  return (
    cancelType === CANCEL_TYPES.NOT_ALLOWED ||
    cancelType === CANCEL_TYPES.NOT_ALLOWED_PENDING_VERIFICATION
  );
}

/**
 * Update the preferences after a shield subscription is active
 *
 * @param preferencesController - PreferencesController instance.
 */
export function updatePreferencesAndMetricsForShieldSubscription(
  preferencesController: PreferencesController,
  controllerMessenger: RootMessenger<RootMessengerActions, RootMessengerEvents>,
) {
  // shield subscribers have to turn on metametrics
  controllerMessenger.call(
    'LegacyBackgroundApiService:setParticipateInMetaMetrics',
    true,
  );
  // shield subscribers have to turn on security alerts
  preferencesController.setSecurityAlertsEnabled(true);
  // shield subscribers have to turn on phishing detection
  preferencesController.setUsePhishDetect(true);
  // shield subscribers have to turn on transaction simulations
  preferencesController.setUseTransactionSimulations(true);
}
