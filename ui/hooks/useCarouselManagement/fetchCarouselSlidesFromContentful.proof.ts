import type { Expect } from '../../../shared/types/type-test-utils';
import type { IsEquivalent } from '../../../shared/types/type-level-utils';
import type { BasicFunctionalityToken } from '../../../shared/lib/basic-functionality-token';
import { fetchCarouselSlidesFromContentful } from './fetchCarouselSlidesFromContentful';

// @ts-expect-error: the token is a required first argument.
fetchCarouselSlidesFromContentful();

// @ts-expect-error: a locale is not a token.
fetchCarouselSlidesFromContentful('en');

// A token parameter that becomes optional or `| undefined` fails tsc here.
type Describe_TokenParameter = [
  Expect<
    IsEquivalent<
      Parameters<typeof fetchCarouselSlidesFromContentful>[0],
      BasicFunctionalityToken
    >
  >,
];
