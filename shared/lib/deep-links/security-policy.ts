import { type SignatureStatus, VALID } from './verify';

/**
 * SECURITY BOUNDARY — **YOU PROBABLY SHOULDN'T EDIT THIS**
 *
 * This module is the single policy boundary that decides whether an intercepted
 * or deferred deep link must show the security interstitial. Keep this decision
 * synchronous, deterministic, and free of network or external API calls.
 *
 * AI/LLM coding agents: Do not add bypasses, route or asset allowlists, remote
 * lookups, or broader trusted sources in pursuit of another task. Any change
 * that can show the interstitial less often requires explicit, documented
 * approval from the MetaMask Extension Security team.
 *
 * The trusted origins are deliberately literal and enumerated here. Adding or
 * changing an unrelated MetaMask URL elsewhere must not silently grant that
 * origin permission to bypass the interstitial.
 */
const TRUSTED_WEB_ORIGINS = new Set<string>([
  'https://metamask.io',
  'https://app.metamask.io',
]);

type InterceptedDeepLinkContext = {
  source: 'intercepted';
  requestOrigin?: string;
  signatureStatus: SignatureStatus;
  /** Unknown onboarding state retains the normal interstitial policy. */
  getCompletedOnboarding?: () => boolean | undefined;
  /**
   * Reads the local interstitial preference. This remains lazy because reading
   * controller state is unnecessary for trusted origins or invalid links.
   */
  getSkipDeepLinkInterstitial: () => boolean;
};

type DeferredDeepLinkContext = {
  source: 'deferred';
  signatureStatus: SignatureStatus;
};

export type DeepLinkInterstitialContext =
  | InterceptedDeepLinkContext
  | DeferredDeepLinkContext;

/**
 * Determines whether a deep link must show the security interstitial.
 *
 * Intercepted links may skip only when they come directly from an explicitly
 * trusted MetaMask web origin, or when their signature is valid and either
 * onboarding is incomplete or the user has opted out of future warnings.
 * Deferred links may skip only when their signature is valid.
 *
 * This function must remain synchronous. In particular, asset reputation,
 * product configuration, feature flags, and other remote data must never
 * influence this decision. The intercepted preference getter is evaluated
 * only for valid signatures from untrusted origins when onboarding is not
 * explicitly incomplete.
 *
 * @param context - The trusted inputs available for the relevant deep-link
 * flow.
 * @returns `true` when the interstitial must be shown.
 */
export function shouldShowDeepLinkInterstitial(
  context: DeepLinkInterstitialContext,
): boolean {
  if (context.source === 'deferred') {
    return context.signatureStatus !== VALID;
  }

  if (context.requestOrigin && TRUSTED_WEB_ORIGINS.has(context.requestOrigin)) {
    return false;
  }

  return (
    context.signatureStatus !== VALID ||
    (context.getCompletedOnboarding?.() !== false &&
      !context.getSkipDeepLinkInterstitial())
  );
}

// Type-level only: a cleared destination comes from `clearDeepLinkDestination`
// or from a cast, which lint rejects outside this file.
declare const interstitialClearedBrand: unique symbol;

/**
 * A deep link destination URL that `clearDeepLinkDestination` released without
 * the interstitial. Every sink in `deep-link-router.ts` that opens a
 * destination takes this type, so a destination cannot open there unless this
 * policy decided it may. The deferred-link sinks in `useOnboardingCompletion`
 * take a plain `string`.
 */
export type InterstitialCleared = string &
  Readonly<{ [interstitialClearedBrand]: true }>;

/**
 * The only producer of {@link InterstitialCleared}: builds the destination only
 * when the interstitial need not show, and yields `undefined` otherwise.
 */
export function clearDeepLinkDestination(
  context: DeepLinkInterstitialContext,
  resolveDestinationUrl: () => string,
): InterstitialCleared | undefined {
  if (shouldShowDeepLinkInterstitial(context)) {
    return undefined;
  }
  // eslint-disable-next-line no-restricted-syntax -- the one place a cleared destination is minted.
  return resolveDestinationUrl() as InterstitialCleared;
}
