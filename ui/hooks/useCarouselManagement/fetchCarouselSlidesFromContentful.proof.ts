import { fetchCarouselSlidesFromContentful } from './fetchCarouselSlidesFromContentful';

// @ts-expect-error: the token is a required first argument.
fetchCarouselSlidesFromContentful();

// @ts-expect-error: a locale is not a token.
fetchCarouselSlidesFromContentful('en');
