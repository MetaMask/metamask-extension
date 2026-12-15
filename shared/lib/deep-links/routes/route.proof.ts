import type { Expect } from '../../../types/type-test-utils';
import type { IsEquivalent } from '../../../types/type-level-utils';
import { Route, type RouteOptions } from './route';

/**
 * The fields a deep link route may declare. None of them can mark a route as
 * skipping the interstitial; a new field, such as a `skipInterstitial` flag,
 * fails tsc here until this list names it.
 */
type RouteField = 'pathname' | 'getTitle' | 'handler';

type Describe_RouteFields = [
  Expect<IsEquivalent<keyof RouteOptions, RouteField>>,
  Expect<IsEquivalent<keyof Route, RouteField>>,
];

declare function defineRoute(
  options: ConstructorParameters<typeof Route>[0],
): Route;

defineRoute({
  pathname: '/swap',
  getTitle: () => 'Swap',
  handler: () => ({ path: '/swap', query: new URLSearchParams() }),
  // @ts-expect-error: a route entry cannot carry a bypass field.
  skipInterstitial: true,
});
