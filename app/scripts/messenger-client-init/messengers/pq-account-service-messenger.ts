import {
  Messenger,
  MessengerActions,
  MessengerEvents,
} from '@metamask/messenger';
import { RootMessenger } from '../../lib/messenger';
import { PQAccountServiceMessenger } from '../../services/pq-account-service';

/**
 * Create a messenger restricted to the allowed actions of the experimental
 * post-quantum account service.
 *
 * @param messenger - The root messenger.
 * @returns The restricted messenger.
 */
export function getPQAccountServiceMessenger(
  messenger: RootMessenger<
    MessengerActions<PQAccountServiceMessenger>,
    MessengerEvents<PQAccountServiceMessenger>
  >,
) {
  const serviceMessenger: PQAccountServiceMessenger = new Messenger({
    namespace: 'PQAccountService',
    parent: messenger,
  });

  messenger.delegate({
    messenger: serviceMessenger,
    actions: [
      'AccountsController:getAccountByAddress',
      'AccountsController:setSelectedAccount',
      'KeyringController:addNewKeyring',
      'KeyringController:getKeyringsByType',
      'KeyringController:getSigningPublicKey',
      'KeyringController:withKeyring',
      'LegacyBackgroundApiService:addTransaction',
      'NetworkController:getNetworkClientById',
      'NetworkController:getState',
      'TransactionController:getPQAccountDeployParams',
      'TransactionController:getPQKeyringTypes',
      'TransactionController:getState',
      'TransactionController:setPQRegistration',
    ],
  });

  return serviceMessenger;
}
