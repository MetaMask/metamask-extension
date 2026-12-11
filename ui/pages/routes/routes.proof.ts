import { lazy } from 'react';
import type { FC } from 'react';
import type { IsAny, IsNever } from '../../../shared/types/type-level-utils';
import type { Expect } from '../../../shared/types/type-test-utils';
import { eagerRoute, mmLazy, mmLazyOverlay } from '../../helpers/utils/mm-lazy';
import type {
  ROUTE_PAGES,
  RootComponents,
  RoutePages,
} from './routes.component';

const Page: FC = () => null;

/**
 * Type-level tests for `RoutePages`.
 *
 * `mmLazy` and `eagerRoute` are the only ways to produce a value that fits, so
 * a page that is neither fails to compile.
 */

export const lazyPage = {
  Page: mmLazy(async () => ({ default: Page })),
} as const satisfies RoutePages;

export const eagerPage = {
  Page: eagerRoute(Page, 'Needs to render on first paint.'),
} as const satisfies RoutePages;

export const importedStatically = {
  // @ts-expect-error A statically imported component is neither lazy nor marked eager.
  Page,
} as const satisfies RoutePages;

export const plainReactLazy = {
  // @ts-expect-error `React.lazy` does not carry the `mmLazy` brand.
  Page: lazy(async () => ({ default: Page })),
} as const satisfies RoutePages;

/**
 * Names of the `ROUTE_PAGES` entries that are typed `any` or `never`, or carry
 * no brand. `satisfies RoutePages` accepts `any` and `never`, so both are
 * checked for here.
 */
type UnbrandedRoutePages = {
  [Name in keyof typeof ROUTE_PAGES]: IsAny<
    (typeof ROUTE_PAGES)[Name]
  > extends true
    ? Name
    : IsNever<(typeof ROUTE_PAGES)[Name]> extends true
      ? Name
      : (typeof ROUTE_PAGES)[Name] extends RoutePages[string]
        ? never
        : Name;
}[keyof typeof ROUTE_PAGES];

export type Describe_RoutePageEntries = [Expect<UnbrandedRoutePages, never>];

/**
 * Type-level tests for `RootComponents`: a lazy overlay must come from
 * `mmLazyOverlay`, which renders its own `Suspense` boundary.
 */

export const lazyOverlay = {
  Overlay: mmLazyOverlay(async () => ({ default: Page })),
} as const satisfies RootComponents;

export const eagerRootComponent = {
  Listener: eagerRoute(Page, 'Subscribes to events from the first render.'),
} as const satisfies RootComponents;

export const overlayWithoutBoundary = {
  // @ts-expect-error An `mmLazy` overlay would have no `Suspense` boundary above it.
  Overlay: mmLazy(async () => ({ default: Page })),
} as const satisfies RootComponents;

export const eagerLazyOverlay = {
  Overlay: eagerRoute(
    // @ts-expect-error `eagerRoute` rejects a lazy component, which would have no `Suspense` boundary above it.
    mmLazy(async () => ({ default: Page })),
    'Reason.',
  ),
} as const satisfies RootComponents;

export const eagerReactLazy = {
  Overlay: eagerRoute(
    // @ts-expect-error `eagerRoute` rejects a `React.lazy` component too.
    lazy(async () => ({ default: Page })),
    'Reason.',
  ),
} as const satisfies RootComponents;
