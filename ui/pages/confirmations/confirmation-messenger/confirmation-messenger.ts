import { defineAllowedRouteCapabilities } from '../../../helpers/route-messenger-helpers';
import type { RouteMessengerFromCapabilities } from '../../../messengers/route-messenger';

/**
 * Actions the confirmation page may use on the UI messenger.
 */
export const CONFIRMATION_ALLOWED_CAPABILITIES = defineAllowedRouteCapabilities(
  {
    actions: ['AssetsController:getAssets'],
    events: [],
  },
);

export type ConfirmationMessenger = RouteMessengerFromCapabilities<
  typeof CONFIRMATION_ALLOWED_CAPABILITIES
>;
