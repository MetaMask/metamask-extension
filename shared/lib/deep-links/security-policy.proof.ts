import type { Expect } from '../../types/type-test-utils';
import type { IsEquivalent } from '../../types/type-level-utils';
import { DeferredDeepLinkRouteType, type DeferredDeepLinkRoute } from './types';
import {
  clearDeepLinkDestination,
  shouldShowDeepLinkInterstitial,
  type DeepLinkInterstitialContext,
  type InterstitialCleared,
} from './security-policy';
import { VALID } from './verify';

/**
 * Each `@ts-expect-error` marks code tsc must reject. If tsc ever accepts one,
 * the directive becomes unused and this file fails tsc.
 */

declare function openDeferred(route: DeferredDeepLinkRoute): void;

openDeferred({
  type: DeferredDeepLinkRouteType.Navigate,
  // @ts-expect-error: a deferred route opens no destination the policy did not clear.
  route: '/swap',
  signature: VALID,
});

openDeferred({
  type: DeferredDeepLinkRouteType.Redirect,
  // @ts-expect-error: neither does a deferred external redirect.
  url: 'https://example.com',
  signature: VALID,
});

const cleared = clearDeepLinkDestination(
  { source: 'deferred', signatureStatus: VALID },
  () => '/swap',
);

openDeferred({
  type: DeferredDeepLinkRouteType.Navigate,
  // @ts-expect-error: the producer yields `undefined` when the interstitial must show.
  route: cleared,
  signature: VALID,
});

if (cleared !== undefined) {
  openDeferred({
    type: DeferredDeepLinkRouteType.Navigate,
    route: cleared,
    signature: VALID,
  });
}

type ContextFor<Source extends DeepLinkInterstitialContext['source']> = Extract<
  DeepLinkInterstitialContext,
  { source: Source }
>;

/**
 * The decision reads only these inputs and returns synchronously. A route,
 * pathname, destination or URL among them, or a `Promise` result, is how a
 * route allowlist or a remote lookup would enter the policy, and fails here.
 */
type Describe_PolicyInputs = [
  Expect<
    IsEquivalent<
      keyof ContextFor<'intercepted'>,
      | 'source'
      | 'requestOrigin'
      | 'signatureStatus'
      | 'getCompletedOnboarding'
      | 'getSkipDeepLinkInterstitial'
    >
  >,
  Expect<
    IsEquivalent<keyof ContextFor<'deferred'>, 'source' | 'signatureStatus'>
  >,
  Expect<
    IsEquivalent<
      DeepLinkInterstitialContext['source'],
      'intercepted' | 'deferred'
    >
  >,
  Expect<
    IsEquivalent<
      Parameters<typeof shouldShowDeepLinkInterstitial>,
      [context: DeepLinkInterstitialContext]
    >
  >,
  Expect<
    IsEquivalent<ReturnType<typeof shouldShowDeepLinkInterstitial>, boolean>
  >,
  Expect<
    IsEquivalent<
      ReturnType<typeof clearDeepLinkDestination>,
      InterstitialCleared | undefined
    >
  >,
];
