import { defineAllowedRouteCapabilities } from '../../../helpers/route-messenger-helpers';
import type { RouteMessengerFromCapabilities } from '../../../messengers/route-messenger';

/**
 * Actions the confirmation page may use on the UI messenger.
 */
export const CONFIRM_ALLOWED_CAPABILITIES = defineAllowedRouteCapabilities({
  actions: ['AssetsController:getAssets'],
  events: [],
});

export type ConfirmMessenger = RouteMessengerFromCapabilities<
  typeof CONFIRM_ALLOWED_CAPABILITIES
>;
