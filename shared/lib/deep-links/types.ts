import type { InterstitialCleared } from './security-policy';
import type { SignatureStatus } from './verify';

/**
 * Represents deferred deep link data retrieved from browser cookies.
 * This contains information about a deep link that should be used
 * to redirect the user after the wallet initialization is complete.
 */
export type DeferredDeepLink = {
  /**
   * Timestamp (in milliseconds) when the deep link was created.
   */
  createdAt: number;

  /**
   * The original deep-link URL received before installation or onboarding.
   */
  originalUrl: string;
};

/**
 * Type of deferred deep link route destination.
 */
export enum DeferredDeepLinkRouteType {
  /**
   * External URL redirect.
   */
  Redirect = 'redirect',
  /**
   * Internal app route.
   */
  Navigate = 'navigate',
  /**
   * Internal route requiring interstitial page (unsigned/invalid signature).
   */
  Interstitial = 'interstitial',
}

/**
 * Represents the result of parsing a deferred deep link.
 */
export type DeferredDeepLinkRoute =
  | {
      /**
       * External URL that can be opened without showing the interstitial.
       */
      type: DeferredDeepLinkRouteType.Redirect;
      url: InterstitialCleared;
      signature: SignatureStatus;
    }
  | {
      /**
       * Internal app route that can be opened without showing the interstitial.
       */
      type: DeferredDeepLinkRouteType.Navigate;
      route: InterstitialCleared;
      signature: SignatureStatus;
    }
  | {
      type: DeferredDeepLinkRouteType.Interstitial;
      /**
       * The URL path and query to pass to the interstitial page.
       * Format: /path?query (e.g., /buy?address=0x...)
       */
      urlPathAndQuery: string;
      signature: SignatureStatus;
    }
  | null;
