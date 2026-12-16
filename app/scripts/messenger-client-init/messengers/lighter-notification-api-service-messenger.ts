import {
  Messenger,
  MessengerActions,
  MessengerEvents,
} from '@metamask/messenger';
import type { LighterNotificationApiServiceMessenger } from '@metamask/perps-controller';
import { RootMessenger } from '../../lib/messenger';

export function getLighterNotificationApiServiceMessenger(
  messenger: RootMessenger<
    MessengerActions<LighterNotificationApiServiceMessenger>,
    MessengerEvents<LighterNotificationApiServiceMessenger>
  >,
): LighterNotificationApiServiceMessenger {
  return new Messenger({
    namespace: 'LighterNotificationApiService',
    parent: messenger,
  });
}
