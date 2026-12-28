import { CANONICAL_DEEP_LINK_HOST } from '../common';
import { DEFAULT_ROUTE, Route } from './route';
import type { Destination } from './route';

export const DEEP_LINK_ORIGIN = `https://${CANONICAL_DEEP_LINK_HOST}`;

export enum HomeQueryParams {
  BatchSellDeeplinkUrl = 'batchSellDeeplinkUrl',
  LimitOrderDeeplinkUrl = 'limitOrderDeeplinkUrl',
  OpenNetworkSelector = 'openNetworkSelector',
  OrangeDeeplinkUrl = 'orangeDeeplinkUrl',
  PredictDeeplinkUrl = 'predictDeeplinkUrl',
  RecurringSwapsDeeplinkUrl = 'recurringSwapsDeeplinkUrl',
  TrendingDeeplinkUrl = 'trendingDeeplinkUrl',
}

export function createHomeQrCodeDestination(
  queryParam:
    | HomeQueryParams.BatchSellDeeplinkUrl
    | HomeQueryParams.LimitOrderDeeplinkUrl
    | HomeQueryParams.OrangeDeeplinkUrl
    | HomeQueryParams.PredictDeeplinkUrl
    | HomeQueryParams.RecurringSwapsDeeplinkUrl
    | HomeQueryParams.TrendingDeeplinkUrl,
  deeplinkUrl: string,
): Destination {
  return {
    path: DEFAULT_ROUTE,
    query: new URLSearchParams({ [queryParam]: deeplinkUrl }),
  };
}

export const home = new Route({
  pathname: '/home',
  getTitle: (_: URLSearchParams) => 'deepLink_theHomePage',
  handler: function handler(params: URLSearchParams) {
    const query = new URLSearchParams();
    const openNetworkSelector = params.get(HomeQueryParams.OpenNetworkSelector);

    if (
      openNetworkSelector?.toLowerCase() === 'true' ||
      openNetworkSelector === '1'
    ) {
      query.set(HomeQueryParams.OpenNetworkSelector, 'true');
    }

    return { path: DEFAULT_ROUTE, query };
  },
});
