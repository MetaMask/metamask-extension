import {
  DEEP_LINK_ORIGIN,
  createHomeQrCodeDestination,
  HomeQueryParams,
} from './home';
import { Route } from './route';

export const orange = new Route({
  pathname: '/orange',
  getTitle: (_: URLSearchParams) => 'deepLink_theOrangePage',
  handler: function handler(params: URLSearchParams) {
    const deeplinkUrl = new URL('/orange', DEEP_LINK_ORIGIN);
    params.forEach((value, key) => deeplinkUrl.searchParams.append(key, value));

    return createHomeQrCodeDestination(
      HomeQueryParams.OrangeDeeplinkUrl,
      deeplinkUrl.toString(),
    );
  },
});
