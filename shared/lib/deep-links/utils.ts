import log from 'loglevel';
import {
  DeferredDeepLink,
  DeferredDeepLinkRoute,
  DeferredDeepLinkRouteType,
} from './types';
import { parse } from './parse';
import { DEEP_LINK_ROUTE } from './routes/route';
import {
  clearDeepLinkDestination,
  type DeepLinkInterstitialContext,
} from './security-policy';

/**
 * Builds the interstitial page route with the given URL path and query.
 * This is used to redirect users to the interstitial warning page for
 * unsigned or invalidly signed deferred deep links.
 *
 * @param urlPathAndQuery - The URL path and query to pass to the interstitial page.
 * @returns The interstitial page route (e.g., /link?u=/buy?address=0x...)
 */
export function buildInterstitialRoute(urlPathAndQuery: string): string {
  const params = new URLSearchParams({ u: urlPathAndQuery });
  return `${DEEP_LINK_ROUTE}?${params.toString()}`;
}

/**
 * Extracts the route from a deferred deep link.
 * This function parses the original deep-link URL and extracts the destination.
 * If the destination is an external URL (redirectTo) with a valid signature,
 * it returns the full URL.
 * If the destination is an internal route with a valid signature, it returns the path with query parameters.
 * If the signature is missing or invalid, it returns an interstitial route to show a warning page.
 *
 * @param deferredDeepLink - The deferred deep link data, or null if none is stored.
 * @returns A DeferredDeepLinkRoute with either:
 * - `type: DeferredDeepLinkRouteType.Redirect` and `url: InterstitialCleared` for external URLs with a valid signature.
 * - `type: DeferredDeepLinkRouteType.Navigate` and `route: InterstitialCleared` for internal routes with valid signature.
 * - `type: DeferredDeepLinkRouteType.Interstitial` and `urlPathAndQuery: string` for unsigned/invalid signature links.
 * - `null` if the input is null, parsing fails, the link is invalid, or the link is older than two hours.
 */
export async function getDeferredDeepLinkRoute(
  deferredDeepLink: DeferredDeepLink | null,
): Promise<DeferredDeepLinkRoute> {
  if (!deferredDeepLink?.originalUrl) {
    return null;
  }

  // Check if the deferred deep link is older than two hours
  const TWO_HOURS_IN_MILLISECONDS = 2 * 60 * 60 * 1000;
  const currentTime = Date.now();
  const linkAge = currentTime - deferredDeepLink.createdAt;

  if (linkAge > TWO_HOURS_IN_MILLISECONDS) {
    return null;
  }

  try {
    // Parse the original deep-link URL
    const url = new URL(deferredDeepLink.originalUrl);

    // Parse the deep link to extract the destination path and query parameters
    const parsed = await parse(url);

    if (!parsed) {
      return null;
    }

    const { destination, signature } = parsed;

    // SECURITY BOUNDARY — **YOU PROBABLY SHOULDN'T EDIT THIS**
    // Keep the deferred flow on the same centralized policy as intercepted
    // links. Do not add route-specific exceptions or remote lookups here.
    const context = {
      source: 'deferred',
      signatureStatus: signature,
    } as const satisfies DeepLinkInterstitialContext;

    // If the destination has a redirectTo property, it's an external URL redirect.
    if ('redirectTo' in destination) {
      const redirectUrl = clearDeepLinkDestination(context, () =>
        destination.redirectTo.toString(),
      );
      if (redirectUrl !== undefined) {
        return {
          type: DeferredDeepLinkRouteType.Redirect,
          url: redirectUrl,
          signature,
        };
      }
    } else {
      // Internal route, built from the path and query parameters.
      const { path, query } = destination;
      const route = clearDeepLinkDestination(context, () => {
        const queryString = query.toString();
        return queryString ? `${path}?${queryString}` : path;
      });
      if (route !== undefined) {
        return { type: DeferredDeepLinkRouteType.Navigate, route, signature };
      }
    }

    return {
      type: DeferredDeepLinkRouteType.Interstitial,
      urlPathAndQuery: url.pathname + url.search,
      signature,
    };
  } catch (error) {
    log.error('Failed to parse deferred deep link:', deferredDeepLink, error);
    return null;
  }
}
