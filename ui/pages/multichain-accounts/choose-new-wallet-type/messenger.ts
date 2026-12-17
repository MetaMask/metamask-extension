import { defineAllowedRouteCapabilities } from '../../../helpers/route-messenger-helpers';
import type { RouteMessengerFromCapabilities } from '../../../messengers/route-messenger';

export const CHOOSE_NEW_WALLET_TYPE_ROUTE_CAPABILITIES =
  defineAllowedRouteCapabilities({
    actions: [
      'PQAccountService:addPQAccount',
      'TransactionController:getPQKeyringTypes',
    ],
    events: [],
  });

export type ChooseNewWalletTypeRouteMessenger = RouteMessengerFromCapabilities<
  typeof CHOOSE_NEW_WALLET_TYPE_ROUTE_CAPABILITIES
>;
