// TODO: Remove restricted import
/* eslint-disable import-x/no-restricted-paths */
import {
  CROSS_CHAIN_SWAP_ROUTE,
  PREPARE_SWAP_ROUTE,
} from '../../../../ui/helpers/constants/routes';

export {
  ASSET_ROUTE,
  DEFAULT_ROUTE,
  DEEP_LINK_ROUTE,
  DISCOVER_SEARCH_ROUTE,
  MONEY_DEPOSIT_ROUTE,
  MONEY_HOME_ROUTE,
  NOTIFICATIONS_ROUTE,
  RAMPS_BUY_INTERSTITIAL_ROUTE,
  PERPS_MARKET_DETAIL_ROUTE,
  PERPS_MARKET_LIST_ROUTE,
  SHIELD_PLAN_ROUTE,
  SETTINGS_ROUTE,
  PRIVACY_ROUTE,
  DEVELOPER_OPTIONS_ROUTE,
} from '../../../../ui/helpers/constants/routes';

export { default as ZENDESK_URLS } from '../../../../ui/helpers/constants/zendesk-url';

/**
 * Represents the final destination.
 */
export type Destination =
  | {
      path: string;
      query: URLSearchParams;
      /**
       * Temporary mobile QR handoff. Normally `ref` belongs to the extension
       * document (home.html?ref=...#/path): startup consumes it and opens the
       * extension invite. A QR fallback must instead carry it after the hash
       * so the destination can include it in the mobile link without opening
       * a second invite here. This is a delivery choice, not a trust signal:
       * `ref` may be unsigned and must never influence signature verification.
       *
       * Opt in only for destinations that build a mobile QR. If a destination
       * can also open natively, its UI must hand the code back to the native
       * invite in that case. Remove the opt-in when the native route ships;
       * remove this option once the last registered QR fallback is gone.
       */
      referralTarget?: 'route';
    }
  | {
      redirectTo: URL;
    };

export type RouteOptions = {
  /**
   * The pathname of the route.
   * This is the deep link URL path that identifies the route, e.g. '/swap'.
   */
  pathname: string;
  /**
   * A function that takes URL parameters and returns a title for the route.
   */
  getTitle: (params: URLSearchParams) => string;
  /**
   * A handler function that processes URL parameters and returns a destination.
   * The destination includes a path and query parameters.
   *
   * @throws if the handler fails to process the params
   */
  handler: (params: URLSearchParams) => Destination;
};

export const SWAP_ROUTE = `${CROSS_CHAIN_SWAP_ROUTE}${PREPARE_SWAP_ROUTE}`;

/**
 * Represents a route in the application.
 * A route is defined by a pathname, a function to get the title based on URL parameters,
 * and a handler function that processes URL parameters to return a destination.
 */
export class Route {
  /**
   * @see {@link RouteOptions.pathname}
   */
  public readonly pathname: RouteOptions['pathname'];

  /**
   * @see {@link RouteOptions.getTitle}
   */
  public readonly getTitle: RouteOptions['getTitle'];

  /**
   * @see {@link RouteOptions.handler}
   */
  public readonly handler: RouteOptions['handler'];

  constructor(options: RouteOptions) {
    this.pathname = options.pathname.toLowerCase();
    this.getTitle = options.getTitle;
    this.handler = options.handler;
  }
}
