import {
  Messenger,
  type MessengerActions,
  type MessengerEvents,
} from '@metamask/messenger';
import type { SecurityAlertsApiServiceMessenger } from '@metamask/phishing-controller';
import type { RootMessenger } from '../../lib/messenger';

/**
 * Create a messenger for the SecurityAlertsApiService. The service calls no
 * other controllers, so nothing is delegated to it.
 *
 * @param messenger - The root messenger.
 * @returns The SecurityAlertsApiService messenger.
 */
export function getSecurityAlertsApiServiceMessenger(
  messenger: RootMessenger<
    MessengerActions<SecurityAlertsApiServiceMessenger>,
    MessengerEvents<SecurityAlertsApiServiceMessenger>
  >,
): SecurityAlertsApiServiceMessenger {
  return new Messenger({
    namespace: 'SecurityAlertsApiService',
    parent: messenger,
  });
}
