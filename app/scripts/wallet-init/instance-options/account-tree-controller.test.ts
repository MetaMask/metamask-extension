import { TraceName, trace } from '../../../../shared/lib/trace';
import { getAccountTreeControllerInitMessenger } from '../messengers/account-tree-controller-messenger';
import { createMockMessenger } from '../test-utils';
import { getAccountTreeControllerInstanceOptions } from './account-tree-controller';

jest.mock('../../../../shared/lib/trace', () => ({
  ...jest.requireActual('../../../../shared/lib/trace'),
  trace: jest.fn(),
}));

describe('getAccountTreeControllerInstanceOptions', () => {
  const traceMock = jest.mocked(trace);

  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('looks up the account address in the hidden and pinned lists', () => {
    const messenger = createMockMessenger();
    const accountId = '11111111-1111-4111-8111-111111111111';
    const address = '0x1111111111111111111111111111111111111111';
    const getState = jest.fn(() => ({
      hiddenAccountList: [address],
      pinnedAccountList: [],
    }));
    messenger.registerActionHandler(
      'AccountsController:getAccount',
      jest.fn().mockReturnValue({ address }),
    );
    messenger.registerActionHandler(
      'AccountOrderController:getState',
      getState,
    );
    const { accountOrderCallbacks } = getAccountTreeControllerInstanceOptions(
      getAccountTreeControllerInitMessenger(messenger),
    );

    expect(accountOrderCallbacks?.isHiddenAccount?.(accountId)).toBe(true);
    expect(accountOrderCallbacks?.isPinnedAccount?.(accountId)).toBe(false);
  });

  it('roots multichain account sync entry traces', () => {
    const { trace: traceFn } = getAccountTreeControllerInstanceOptions(
      getAccountTreeControllerInitMessenger(createMockMessenger()),
    );
    const callback = jest.fn();

    traceFn?.({ name: TraceName.AccountSyncFull } as never, callback);

    expect(traceMock).toHaveBeenCalledWith(
      {
        name: TraceName.AccountSyncFull,
        root: true,
      },
      callback,
    );
  });

  it('passes other traces through unchanged, with or without a callback', () => {
    const { trace: traceFn } = getAccountTreeControllerInstanceOptions(
      getAccountTreeControllerInitMessenger(createMockMessenger()),
    );
    const callback = jest.fn();

    traceFn?.({ name: TraceName.AccountSyncSaveIndividual } as never, callback);
    traceFn?.({ name: TraceName.AccountSyncFull } as never);

    expect(traceMock).toHaveBeenNthCalledWith(
      1,
      { name: TraceName.AccountSyncSaveIndividual },
      callback,
    );
    expect(traceMock).toHaveBeenNthCalledWith(2, {
      name: TraceName.AccountSyncFull,
      root: true,
    });
    expect(traceMock.mock.calls[1]).toHaveLength(1);
  });
});
