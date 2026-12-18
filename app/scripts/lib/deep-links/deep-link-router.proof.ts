import { clearDeepLinkDestination } from '../../../../shared/lib/deep-links/security-policy';
import { VALID } from '../../../../shared/lib/deep-links/verify';
import type { DeepLinkRouter } from './deep-link-router';

/**
 * Each `@ts-expect-error` marks a call tsc must reject. If tsc ever accepts
 * one, the directive becomes unused and this file fails tsc.
 */

type RedirectTarget = Parameters<DeepLinkRouter['redirectTab']>[1];

declare function redirectTab(url: RedirectTarget): void;

// @ts-expect-error: the sink takes no bare destination URL.
redirectTab('https://link.metamask.io/swap');

// @ts-expect-error: an object literal cannot forge the unique-symbol brand.
redirectTab({});

const cleared = clearDeepLinkDestination(
  {
    source: 'intercepted',
    signatureStatus: VALID,
    getSkipDeepLinkInterstitial: () => true,
  },
  () => 'https://example.com',
);

// @ts-expect-error: the producer yields `undefined` when the interstitial must show.
redirectTab(cleared);

if (cleared !== undefined) {
  redirectTab(cleared);
}
