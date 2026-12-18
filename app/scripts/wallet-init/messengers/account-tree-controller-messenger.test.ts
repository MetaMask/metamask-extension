import { Messenger } from '@metamask/messenger';
import { createMockMessenger } from '../test-utils';
import { getAccountTreeControllerInitMessenger } from './account-tree-controller-messenger';

const ACCOUNT_TREE_CONTROLLER_INIT_DELEGATED_ACTIONS = [
  'AccountsController:getAccount',
  'AccountOrderController:getState',
] as const;

describe('getAccountTreeControllerInitMessenger', () => {
  it('returns a restricted messenger', () => {
    const messenger = createMockMessenger();
    const accountTreeControllerInitMessenger =
      getAccountTreeControllerInitMessenger(messenger);

    expect(accountTreeControllerInitMessenger).toBeInstanceOf(Messenger);
  });

  // @ts-expect-error This is missing from the Mocha type definitions
  it.each(ACCOUNT_TREE_CONTROLLER_INIT_DELEGATED_ACTIONS)(
    'delegates %s action for initialization',
    (action: string) => {
      const messenger = createMockMessenger();
      const delegateSpy = jest.spyOn(messenger, 'delegate');

      getAccountTreeControllerInitMessenger(messenger);

      expect(delegateSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          actions: expect.arrayContaining([action]),
        }),
      );
    },
  );
});
