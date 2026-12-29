import {
  Messenger,
  MOCK_ANY_NAMESPACE,
  MockAnyNamespace,
  type ActionConstraint,
  type EventConstraint,
} from '@metamask/messenger';
import type { NetworkEnablementController } from '@metamask/network-enablement-controller';
import { BtcScope, SolAccountType, SolScope } from '@metamask/keyring-api';
import { AccountsControllerSelectedAccountChangeEvent } from '@metamask/accounts-controller';
import {
  AccountTreeControllerGetAccountsFromSelectedAccountGroupAction,
  AccountTreeControllerSelectedAccountGroupChangeEvent,
} from '@metamask/account-tree-controller';
import { KnownCaipNamespace } from '@metamask/utils';
import { CHAIN_IDS } from '../../../shared/constants/network';
import type { MessengerClientPersistedState } from '../messenger-client-init/types';
import { getRootMessenger } from '../lib/messenger';
import { setupNetworkEnablementController } from './network-enablement-controller';

function createMessengerClient(): jest.Mocked<NetworkEnablementController> {
  return {
    state: {
      enabledNetworkMap: {},
      nativeAssetIdentifiers: {},
    },
    init: jest.fn().mockResolvedValue(undefined),
    enableNetwork: jest.fn(),
    enableAllPopularNetworks: jest.fn(),
    enableNetworkInNamespace: jest.fn(),
  } as unknown as jest.Mocked<NetworkEnablementController>;
}

function getInitRequestMock<
  AllowedActions extends ActionConstraint = never,
  AllowedEvents extends EventConstraint = never,
>(
  baseMessenger: Messenger<
    MockAnyNamespace,
    AllowedActions,
    AllowedEvents
  > = getRootMessenger<AllowedActions, AllowedEvents>(),
) {
  return {
    baseMessenger,
    messengerClient: createMessengerClient(),
    persistedState: {} as MessengerClientPersistedState,
  };
}

function runNetworkEnablementSetup(
  request: ReturnType<typeof getInitRequestMock>,
) {
  setupNetworkEnablementController({
    networkEnablementController: request.messengerClient,
    messenger: request.baseMessenger as never,
    persistedState: request.persistedState,
  });

  return { messengerClient: request.messengerClient };
}

describe('NetworkEnablementControllerInit', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.IN_TEST = '';
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    jest.useRealTimers();
  });

  it('initializes the controller', () => {
    const { messengerClient } = runNetworkEnablementSetup(getInitRequestMock());
    expect(messengerClient.init).toHaveBeenCalledTimes(1);
  });

  it('reports a failed initialization', async () => {
    const captureException = jest.fn();
    const request = getInitRequestMock(
      new Messenger({ namespace: MOCK_ANY_NAMESPACE, captureException }),
    );
    request.messengerClient.init.mockRejectedValue(new Error('failed'));
    runNetworkEnablementSetup(request);
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    expect(captureException).toHaveBeenCalledWith(new Error('failed'));
  });

  it('enables the Solana network when `AccountsController:selectedAccountChange` is emitted', () => {
    const messenger = new Messenger<
      MockAnyNamespace,
      never,
      AccountsControllerSelectedAccountChangeEvent
    >({
      namespace: MOCK_ANY_NAMESPACE,
    });
    const request = getInitRequestMock(messenger);
    const { messengerClient } = runNetworkEnablementSetup(request);

    expect(messengerClient.enableNetworkInNamespace).not.toHaveBeenCalled();

    // @ts-expect-error: Partial mock.
    messenger.publish('AccountsController:selectedAccountChange', {
      type: SolAccountType.DataAccount,
    });

    expect(messengerClient.enableNetworkInNamespace).toHaveBeenCalledWith(
      'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
      'solana',
    );
  });

  it('enables the Ethereum network when `AccountTreeController:selectedAccountGroupChange` is emitted, the current chain ID is Solana mainnet, and there are no Solana accounts', () => {
    const messenger = new Messenger<
      MockAnyNamespace,
      AccountTreeControllerGetAccountsFromSelectedAccountGroupAction,
      AccountTreeControllerSelectedAccountGroupChangeEvent
    >({
      namespace: MOCK_ANY_NAMESPACE,
    });

    messenger.registerActionHandler(
      'AccountTreeController:getAccountsFromSelectedAccountGroup',
      () => [],
    );

    const request = getInitRequestMock(messenger);
    const { messengerClient } = runNetworkEnablementSetup(request);

    messengerClient.state = {
      enabledNetworkMap: {
        solana: { [SolScope.Mainnet]: true },
      },
      nativeAssetIdentifiers: {},
    };

    expect(messengerClient.enableNetwork).not.toHaveBeenCalled();

    messenger.publish(
      'AccountTreeController:selectedAccountGroupChange',
      '',
      '',
    );

    expect(messengerClient.enableNetwork).toHaveBeenCalledWith('0x1');
  });

  it('enables the Ethereum network when `AccountTreeController:selectedAccountGroupChange` is emitted, the current chain ID is Bitcoin mainnet, and there are no Bitcoin accounts', () => {
    const messenger = new Messenger<
      MockAnyNamespace,
      AccountTreeControllerGetAccountsFromSelectedAccountGroupAction,
      AccountTreeControllerSelectedAccountGroupChangeEvent
    >({
      namespace: MOCK_ANY_NAMESPACE,
    });

    messenger.registerActionHandler(
      'AccountTreeController:getAccountsFromSelectedAccountGroup',
      () => [],
    );

    const request = getInitRequestMock(messenger);
    const { messengerClient } = runNetworkEnablementSetup(request);

    messengerClient.state = {
      enabledNetworkMap: {
        bitcoin: { [BtcScope.Mainnet]: true },
      },
      nativeAssetIdentifiers: {},
    };

    expect(messengerClient.enableNetwork).not.toHaveBeenCalled();

    messenger.publish(
      'AccountTreeController:selectedAccountGroupChange',
      '',
      '',
    );

    expect(messengerClient.enableNetwork).toHaveBeenCalledWith('0x1');
  });

  it('does not enable the Ethereum network when `AccountTreeController:selectedAccountGroupChange` is emitted and there are accounts', () => {
    const messenger = new Messenger<
      MockAnyNamespace,
      AccountTreeControllerGetAccountsFromSelectedAccountGroupAction,
      AccountTreeControllerSelectedAccountGroupChangeEvent
    >({ namespace: MOCK_ANY_NAMESPACE });

    messenger.registerActionHandler(
      'AccountTreeController:getAccountsFromSelectedAccountGroup',
      // @ts-expect-error: Partial mock.
      () => [{ type: SolAccountType.DataAccount }],
    );

    const request = getInitRequestMock(messenger);
    const { messengerClient } = runNetworkEnablementSetup(request);

    messengerClient.state = {
      enabledNetworkMap: {
        solana: { [SolScope.Mainnet]: true },
      },
      nativeAssetIdentifiers: {},
    };

    expect(messengerClient.enableNetwork).not.toHaveBeenCalled();

    messenger.publish(
      'AccountTreeController:selectedAccountGroupChange',
      '',
      '',
    );

    expect(messengerClient.enableNetwork).not.toHaveBeenCalled();
  });

  it('does not enable the Ethereum network when `AccountTreeController:selectedAccountGroupChange` is emitted and multiple networks are enabled', () => {
    const messenger = new Messenger<
      MockAnyNamespace,
      AccountTreeControllerGetAccountsFromSelectedAccountGroupAction,
      AccountTreeControllerSelectedAccountGroupChangeEvent
    >({ namespace: MOCK_ANY_NAMESPACE });

    messenger.registerActionHandler(
      'AccountTreeController:getAccountsFromSelectedAccountGroup',
      () => [],
    );

    const request = getInitRequestMock(messenger);
    const { messengerClient } = runNetworkEnablementSetup(request);

    messengerClient.state = {
      enabledNetworkMap: {
        solana: { [SolScope.Mainnet]: true },
        bitcoin: { [BtcScope.Mainnet]: true },
      },
      nativeAssetIdentifiers: {},
    };

    expect(messengerClient.enableNetwork).not.toHaveBeenCalled();

    messenger.publish(
      'AccountTreeController:selectedAccountGroupChange',
      '',
      '',
    );

    expect(messengerClient.enableNetwork).not.toHaveBeenCalled();
  });

  [
    ['production', ''],
    ['production', 'true'],
    ['testing', ''],
  ].forEach(([environment, debug]) => {
    it(`initialises fresh ${environment} builds with all default networks`, () => {
      process.env.METAMASK_DEBUG = debug;
      process.env.METAMASK_ENVIRONMENT = environment;
      process.env.IN_TEST = '';

      const { messengerClient } =
        runNetworkEnablementSetup(getInitRequestMock());

      expect(messengerClient.enableAllPopularNetworks).toHaveBeenCalledTimes(1);
    });
  });

  it('initialises the controller with only localhost enabled in test builds', () => {
    process.env.IN_TEST = 'true';

    const { messengerClient } = runNetworkEnablementSetup(getInitRequestMock());

    expect(messengerClient.enableNetwork).toHaveBeenCalledWith(
      CHAIN_IDS.LOCALHOST,
    );
    expect(messengerClient.enableAllPopularNetworks).not.toHaveBeenCalled();
  });

  it('keeps the persisted network selection', () => {
    process.env.IN_TEST = '';

    const request = getInitRequestMock();
    request.persistedState = {
      NetworkEnablementController: {
        enabledNetworkMap: {
          [KnownCaipNamespace.Eip155]: {
            [CHAIN_IDS.MAINNET]: true,
          },
        },
        nativeAssetIdentifiers: {},
      },
    };

    const { messengerClient } = runNetworkEnablementSetup(request);

    expect(messengerClient.enableAllPopularNetworks).not.toHaveBeenCalled();
    expect(messengerClient.enableNetwork).not.toHaveBeenCalled();
  });
});
