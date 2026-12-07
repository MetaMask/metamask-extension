import {
  Messenger,
  MessengerActions,
  MessengerEvents,
} from '@metamask/messenger';
import type { PerpNotificationsServiceMessenger } from '@metamask/notification-services-controller/notification-services';
import { RootMessenger } from '../../lib/messenger';

export function getPerpNotificationsServiceMessenger(
  messenger: RootMessenger<
    MessengerActions<PerpNotificationsServiceMessenger>,
    MessengerEvents<PerpNotificationsServiceMessenger>
  >,
): PerpNotificationsServiceMessenger {
  return new Messenger({
    namespace: 'PerpNotificationsService',
    parent: messenger,
  });
}
