import { getDefaultRedirectCallbackUrl } from '@metamask/ramps-controller';
import { getRampsEnvironment } from './environment';

const METAMASK_IO_DOMAIN_SUFFIX = '.cx.metamask.io';
const METAMASK_COM_DOMAIN_SUFFIX = '.cx.metamask.com';

/**
 * Builds the redirect URL handed to providers when a quote is requested. A
 * hosted checkout completes when the tab navigates to this URL or to its twin
 * on the other MetaMask `cx` domain (see {@link getRampCallbackBaseUrls}).
 *
 * Delegates to `@metamask/ramps-controller`'s `getDefaultRedirectCallbackUrl`
 * so the callback host map has a single source of truth in core instead of
 * being duplicated here. Lives in `shared` so both the UI (quote redirectUrl)
 * and the background checkout watcher resolve the same host.
 *
 * @returns The callback base URL for the current build's ramps environment.
 */
export function getRampCallbackBaseUrl(): string {
  return getDefaultRedirectCallbackUrl(getRampsEnvironment());
}

/**
 * Returns the same URL on the other MetaMask `cx` domain, when it has one.
 *
 * Ramps hosts serve on both `cx.metamask.io` and `cx.metamask.com`, and both
 * keep working after the company-wide domain migration. A provider can
 * therefore redirect to either domain: a checkout started before the client
 * moved to `.com`, a provider that still only allowlists the `.io` callback,
 * or core's default changing between the two.
 *
 * @param url - The callback base URL to find the twin for.
 * @returns The URL on the other MetaMask `cx` domain, or `undefined` when
 * there is none (for example the local `localhost:3000` callback).
 */
function getOtherMetaMaskDomainUrl(url: string): string | undefined {
  const parsed = new URL(url);
  const { hostname } = parsed;

  if (hostname.endsWith(METAMASK_IO_DOMAIN_SUFFIX)) {
    parsed.hostname = `${hostname.slice(
      0,
      -METAMASK_IO_DOMAIN_SUFFIX.length,
    )}${METAMASK_COM_DOMAIN_SUFFIX}`;
    return parsed.toString();
  }

  if (hostname.endsWith(METAMASK_COM_DOMAIN_SUFFIX)) {
    parsed.hostname = `${hostname.slice(
      0,
      -METAMASK_COM_DOMAIN_SUFFIX.length,
    )}${METAMASK_IO_DOMAIN_SUFFIX}`;
    return parsed.toString();
  }

  return undefined;
}

/**
 * Returns every callback base URL a hosted checkout may redirect to.
 *
 * The first entry is core's default, which is the URL handed to providers; the
 * second is its twin on the other MetaMask `cx` domain. The checkout watcher
 * matches navigations against all of them, so the flow completes wherever the
 * provider lands. Both domains are supported indefinitely, so this is not
 * gated on a version or a migration date.
 *
 * @returns The default callback base URL followed by its domain twin.
 */
export function getRampCallbackBaseUrls(): string[] {
  const callbackBaseUrl = getRampCallbackBaseUrl();
  const otherDomainUrl = getOtherMetaMaskDomainUrl(callbackBaseUrl);

  return otherDomainUrl ? [callbackBaseUrl, otherDomainUrl] : [callbackBaseUrl];
}
