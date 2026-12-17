import { defineAllowedRouteCapabilities } from '../../../../../helpers/route-messenger-helpers';
import type { RouteMessengerFromCapabilities } from '../../../../../messengers/route-messenger';

/**
 * EXPERIMENTAL. Capabilities of the post-quantum options on transaction
 * confirmations.
 */
export const PQ_CONFIRMATION_ALLOWED_CAPABILITIES =
  defineAllowedRouteCapabilities({
    actions: [
      'PQAccountService:setPQ7702KeyRegistration',
      'TransactionController:getPQKeyringTypes',
      'TransactionController:setECDSAForced',
    ],
    events: [],
  });

export type PQConfirmationMessenger = RouteMessengerFromCapabilities<
  typeof PQ_CONFIRMATION_ALLOWED_CAPABILITIES
>;
