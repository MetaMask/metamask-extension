import { lazy } from 'react';
import type { FC } from 'react';
import { eagerRoute, mmLazy } from '../../helpers/utils/mm-lazy';
import type { RoutePages } from './routes.component';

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
