import { defineAllowedRouteCapabilities } from '../../../helpers/route-messenger-helpers';
import type { RouteMessengerFromCapabilities } from '../../../messengers/route-messenger';

export const CREATE_SRP_ROUTE_CAPABILITIES = defineAllowedRouteCapabilities({
  actions: [
    'OnboardingController:createNewSrpWallet',
    'OnboardingController:setSrpBackedUp',
  ],
  events: [],
});

export type CreateSrpRouteMessenger = RouteMessengerFromCapabilities<
  typeof CREATE_SRP_ROUTE_CAPABILITIES
>;
