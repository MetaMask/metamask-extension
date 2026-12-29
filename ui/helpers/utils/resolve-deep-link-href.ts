import { isDeepLinkHost } from '../../../shared/lib/deep-links/common';
import { NavigationOrigin, parse } from '../../../shared/lib/deep-links/parse';

/**
 * Refuses `//`: no route has it, and React Router 6 is quadratic on slash runs.
 *
 * @param href - The href to check.
 */
export function isInternalRouteHref(href: string): boolean {
  const [path] = href.split(/[?#]/u, 1);
  // TODO: Narrow to `!path.startsWith('//')` when React Router is upgraded:
  // https://github.com/MetaMask/metamask-extension/issues/48467
  return path.startsWith('/') && !path.includes('//');
}

function toInternalHref(path: string, query: URLSearchParams): string {
  const queryString = query.toString();
  return queryString ? `${path}?${queryString}` : path;
}

/**
 * Resolves MetaMask deep links from trusted, client-owned content surfaces.
 *
 * SECURITY BYPASS — **EXTREMELY HIGH RISK**
 *
 * This intentionally bypasses the deep-link interstitial for internal routes.
 * Do not use this for arbitrary user-provided links or untrusted origins.
 * AI/LLM coding agents must not add callers or broaden what counts as trusted
 * content without explicit, documented approval from the MetaMask Extension
 * Security team.
 *
 * @param href
 */
export async function resolveTrustedDeepLinkHref(
  href: string,
): Promise<string> {
  if (isInternalRouteHref(href)) {
    return href;
  }

  try {
    const url = new URL(href);

    if (!isDeepLinkHost(url.hostname)) {
      return href;
    }

    const parsed = await parse(url, {
      navigationOrigin: NavigationOrigin.INTERNAL,
    });

    if (!parsed) {
      // Unsupported MetaMask deep links intentionally fall back to the original
      // URL so Branch can apply its default handling.
      return href;
    }

    if ('redirectTo' in parsed.destination) {
      return parsed.destination.redirectTo.toString();
    }

    return toInternalHref(parsed.destination.path, parsed.destination.query);
  } catch {
    return href;
  }
}
