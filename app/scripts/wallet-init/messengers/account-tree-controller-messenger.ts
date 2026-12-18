import type { AccountsControllerGetAccountAction } from '@metamask/accounts-controller';
import { Messenger } from '@metamask/messenger';
import type { RootMessenger } from '../../lib/messenger';
import type { AccountOrderControllerGetStateAction } from '../../controllers/account-order';

export type AccountTreeControllerInitMessengerActions =
  | AccountsControllerGetAccountAction
  | AccountOrderControllerGetStateAction;

export type AccountTreeControllerInitMessenger = ReturnType<
  typeof getAccountTreeControllerInitMessenger
>;

/**
 * Get a restricted messenger for the account tree controller’s ordering callbacks.
 *
 * @param messenger - The controller messenger to restrict.
 * @returns The restricted controller messenger.
 */
export function getAccountTreeControllerInitMessenger(
  messenger: RootMessenger<AccountTreeControllerInitMessengerActions, never>,
) {
  const accountTreeControllerInitMessenger = new Messenger<
    'AccountTreeControllerInit',
    AccountTreeControllerInitMessengerActions,
    never,
    typeof messenger
  >({
    namespace: 'AccountTreeControllerInit',
    parent: messenger,
  });
  messenger.delegate({
    messenger: accountTreeControllerInitMessenger,
    actions: [
      'AccountsController:getAccount',
      'AccountOrderController:getState',
    ],
    events: [],
  });
  return accountTreeControllerInitMessenger;
}
