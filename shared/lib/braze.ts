import type { AuthenticationControllerState } from '@metamask/profile-sync-controller/auth';
import { hasProperty } from '@metamask/utils';
import { DEEP_LINK_HOSTS } from './deep-links/common';

/**
 * Banner placement on the wallet home. Mobile's equivalent is
 * `mobile-wallet-home`.
 */
export const BRAZE_BANNER_HOME_PLACEMENT_ID = 'extension-wallet-home';

/**
 * Every banner placement the extension renders.
 */
export const BRAZE_BANNER_PLACEMENT_IDS: readonly string[] = [
  BRAZE_BANNER_HOME_PLACEMENT_ID,
];

/**
 * A Braze banner, reduced to plain fields the UI renders. Campaign HTML
 * never leaves the Braze snap.
 *
 * Control banners (users held out of a campaign) carry no content. The UI
 * renders nothing for them but still reports the impression, so the campaign
 * can compare both groups.
 */
export type BrazeBanner = {
  id: string;
  placementId: string;
  isControl: boolean;
  title: string | null;
  /** Always present for non-control banners. */
  body: string | null;
  /** An `https` URL. */
  imageUrl: string | null;
  ctaLabel: string | null;
  /** A MetaMask universal link, or `null` for a non-interactive banner. */
  deeplink: string | null;
};

export type BrazeBannerInteraction = 'impression' | 'click' | 'dismiss';

/**
 * What to do with the Braze identity.
 *
 * - `identify`: identify this profile ID, with the language chosen in
 * MetaMask when known.
 * - `clear`: Braze must not hold user data, so clear all of it.
 * - `keep`: leave the current Braze identity and data as they are.
 */
export type BrazeIdentityAction =
  | { type: 'identify'; profileId: string; language: string | undefined }
  | { type: 'clear' }
  | { type: 'keep' };

/**
 * Whether this build has the configuration required to activate Braze.
 * Test builds never activate Braze.
 *
 * @returns True when Braze can be initialized in this build.
 */
export function isBrazeConfigured(): boolean {
  return Boolean(
    !process.env.IN_TEST &&
    process.env.BRAZE_WEB_API_KEY &&
    process.env.BRAZE_SDK_ENDPOINT,
  );
}

/**
 * Canonical profile ID of the session belonging to the wallet's primary SRP.
 *
 * `srpSessionData` is persisted and keyed by keyring `metadata.id`. It is not
 * pruned when a keyring goes away, so its first entry can outlive the wallet it
 * was created for. Keying by the primary HD keyring — the identity Mobile uses
 * — avoids identifying a reset-away session.
 *
 * @param primaryEntropySourceId - The primary HD keyring ID. Keyrings are only
 * populated while the wallet is unlocked.
 * @param srpSessionData - The session data from `AuthenticationController`.
 * @returns The canonical profile ID, or `undefined`.
 */
export function getPrimaryCanonicalProfileId(
  primaryEntropySourceId: string | undefined,
  srpSessionData: AuthenticationControllerState['srpSessionData'],
): string | undefined {
  if (
    !primaryEntropySourceId ||
    !srpSessionData ||
    !hasProperty(srpSessionData, primaryEntropySourceId)
  ) {
    return undefined;
  }

  return (
    srpSessionData[primaryEntropySourceId]?.profile?.canonicalProfileId ||
    undefined
  );
}

/**
 * MetaMask locales whose language part is not their ISO 639-1 code.
 */
const ISO_639_1_LANGUAGES: Record<string, string> = {
  hn: 'hi',
};

/**
 * The Braze user language for a MetaMask locale. Braze expects an ISO 639-1
 * code, so the region is dropped: `pt_BR` and `pt_PT` are both `pt`.
 *
 * @param locale - The MetaMask locale, such as `en` or `pt_BR`.
 * @returns The ISO 639-1 code, or `undefined` if the locale has none.
 */
export function getBrazeLanguage(locale: string): string | undefined {
  const [language] = locale.split('_');
  const code = ISO_639_1_LANGUAGES[language] ?? language;
  return /^[a-z]{2}$/u.test(code) ? code : undefined;
}

function isHttpsUrl(href: string): boolean {
  try {
    return new URL(href).protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Whether a campaign link may be opened. Only MetaMask universal links are
 * allowed, so every banner click goes through the deep-link router and its
 * interstitial instead of opening an arbitrary site.
 *
 * @param href - The campaign link.
 * @returns True for an `https` link on a configured deep-link host.
 */
export function isAllowedBrazeBannerLink(href: string): boolean {
  try {
    const url = new URL(href);
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.port &&
      DEEP_LINK_HOSTS.includes(url.hostname)
    );
  } catch {
    return false;
  }
}

/**
 * Enforce extension URL, deep-link, and content rules on a banner returned by
 * the Braze snap.
 *
 * Unsupported URLs are dropped rather than rejecting the whole card: an image
 * that is not `https` is omitted, and a non-deep-link makes the card static.
 *
 * @param banner - The raw banner from the snap.
 * @returns The sanitized banner, or `null` when missing or lacking a body.
 */
export function sanitizeBrazeBanner(
  banner: BrazeBanner | null | undefined,
): BrazeBanner | null {
  if (!banner) {
    return null;
  }

  const { id, placementId, isControl } = banner;
  if (isControl) {
    return {
      id,
      placementId,
      isControl: true,
      title: null,
      body: null,
      imageUrl: null,
      ctaLabel: null,
      deeplink: null,
    };
  }

  const body = banner.body?.trim() || null;
  if (!body) {
    return null;
  }

  const imageUrl = banner.imageUrl?.trim() || null;
  const deeplink = banner.deeplink?.trim() || null;

  return {
    id,
    placementId,
    isControl: false,
    title: banner.title?.trim() || null,
    body,
    imageUrl: imageUrl && isHttpsUrl(imageUrl) ? imageUrl : null,
    ctaLabel: banner.ctaLabel?.trim() || null,
    deeplink: deeplink && isAllowedBrazeBannerLink(deeplink) ? deeplink : null,
  };
}

export type BrazeIdentityInputs = {
  completedOnboarding: boolean;
  useExternalServices: boolean;
  hasAnalyticsConsent: boolean;
  hasMarketingConsent: boolean;
  isUnlocked: boolean;
  canonicalProfileId: string | undefined;
  language: string | undefined;
  isUiOpen: boolean;
};

/**
 * Decide what to do with the Braze identity.
 *
 * - `clear`: onboarding is incomplete (Basic Functionality defaults to on
 * before the user can choose), Basic Functionality is off, or both MetaMetrics
 * and marketing consents are off.
 * - `keep`: the wallet is locked, auto sign-in has not completed yet, the
 * profile ID is unavailable, or no MetaMask UI document is open.
 * - `identify`: every gate passes.
 *
 * @param inputs - The relevant wallet state.
 * @param inputs.completedOnboarding
 * @param inputs.useExternalServices
 * @param inputs.hasAnalyticsConsent
 * @param inputs.hasMarketingConsent
 * @param inputs.isUnlocked
 * @param inputs.canonicalProfileId
 * @param inputs.language
 * @param inputs.isUiOpen
 * @returns The Braze identity action.
 */
export function getBrazeIdentityAction({
  completedOnboarding,
  useExternalServices,
  hasAnalyticsConsent,
  hasMarketingConsent,
  isUnlocked,
  canonicalProfileId,
  language,
  isUiOpen,
}: BrazeIdentityInputs): BrazeIdentityAction {
  if (
    !completedOnboarding ||
    !useExternalServices ||
    (!hasAnalyticsConsent && !hasMarketingConsent)
  ) {
    return { type: 'clear' };
  }

  if (!isUnlocked || !canonicalProfileId || !isUiOpen) {
    return { type: 'keep' };
  }

  return { type: 'identify', profileId: canonicalProfileId, language };
}
