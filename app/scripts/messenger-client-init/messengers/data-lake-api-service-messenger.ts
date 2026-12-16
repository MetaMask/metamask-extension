import {
  Messenger,
  MessengerActions,
  MessengerEvents,
} from '@metamask/messenger';
import type { DataLakeApiServiceMessenger } from '@metamask/perps-controller';
import { RootMessenger } from '../../lib/messenger';

export function getDataLakeApiServiceMessenger(
  messenger: RootMessenger<
    MessengerActions<DataLakeApiServiceMessenger>,
    MessengerEvents<DataLakeApiServiceMessenger>
  >,
): DataLakeApiServiceMessenger {
  return new Messenger({
    namespace: 'DataLakeApiService',
    parent: messenger,
  });
}
