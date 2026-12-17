import { Messenger } from '@metamask/messenger';
import { getRootMessenger } from '../../lib/messenger';
import {
  getTransactionPayControllerInitMessenger,
  getTransactionPayControllerMessenger,
} from './transaction-pay-controller-messenger';

describe('getTransactionPayControllerMessenger', () => {
  it('returns a restricted messenger', () => {
    const messenger = getRootMessenger<never, never>();
    const transactionPayControllerMessenger =
      getTransactionPayControllerMessenger(messenger);

    expect(transactionPayControllerMessenger).toBeInstanceOf(Messenger);
  });

  it('delegates NetworkController:getNetworkConfigurationByChainId', () => {
    const messenger = getRootMessenger<never, never>();
    const delegateSpy = jest.spyOn(messenger, 'delegate');

    getTransactionPayControllerMessenger(messenger);

    expect(delegateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        actions: expect.arrayContaining([
          'NetworkController:getNetworkConfigurationByChainId',
        ]),
      }),
    );
  });

  it('delegates the AccountTreeController actions that resolve the payment token account', () => {
    const messenger = getRootMessenger<never, never>();
    const delegateSpy = jest.spyOn(messenger, 'delegate');

    getTransactionPayControllerMessenger(messenger);

    expect(delegateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        actions: expect.arrayContaining([
          'AccountTreeController:getAccountContext',
          'AccountTreeController:getAccountGroupObject',
        ]),
      }),
    );
  });

  it('delegates the actions and events needed to resume interrupted transactions', () => {
    const messenger = getRootMessenger<never, never>();
    const delegateSpy = jest.spyOn(messenger, 'delegate');

    getTransactionPayControllerMessenger(messenger);

    expect(delegateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        actions: expect.arrayContaining([
          'AccountTreeController:getState',
          'KeyringController:getState',
          'NetworkController:getState',
          'RampsController:getState',
          'RemoteFeatureFlagController:getState',
          'TransactionController:addTransactionBatch',
          'TransactionController:failTransaction',
          'TransactionController:finalizeResumedTransaction',
        ]),
        events: expect.arrayContaining(['KeyringController:unlock']),
      }),
    );
  });

  it('delegates SentinelApiService:simulateTransactions', () => {
    const messenger = getRootMessenger<never, never>();
    const delegateSpy = jest.spyOn(messenger, 'delegate');

    getTransactionPayControllerMessenger(messenger);

    expect(delegateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        actions: expect.arrayContaining([
          'SentinelApiService:simulateTransactions',
        ]),
      }),
    );
  });
});

describe('AssetsController:getState for TransactionPayController', () => {
  const TESTNET_USDC2 =
    'eip155:421614/erc20:0x1baAbB04529D43a73232B713C0FE471f7c7334d5';
  const MAINNET_USDC =
    'eip155:42161/erc20:0xaf88d065e77c8cC2239327C5EDb3A432268e5831';
  const MAINNET_USDC_PRICE = { assetPriceType: 'fungible', price: 0.9998 };

  function setup(assetsPrice: Record<string, unknown>) {
    const messenger = getRootMessenger<never, never>();
    const state = { assetsBalance: {}, assetsInfo: {}, assetsPrice };
    const getState = jest.fn(() => state);
    const assetsMessenger = new Messenger({
      namespace: 'AssetsController',
      parent: messenger,
    } as never) as unknown as {
      registerActionHandler: (name: string, handler: () => unknown) => void;
    };
    assetsMessenger.registerActionHandler(
      'AssetsController:getState',
      getState,
    );

    const payMessenger = getTransactionPayControllerMessenger(
      messenger,
    ) as unknown as { call: (name: string) => typeof state };

    return { getState, payMessenger, state };
  }

  it('prices Hyperliquid testnet USDC2 from mainnet USDC', () => {
    const { payMessenger } = setup({ [MAINNET_USDC]: MAINNET_USDC_PRICE });

    const result = payMessenger.call('AssetsController:getState');

    expect(result.assetsPrice).toStrictEqual({
      [MAINNET_USDC]: MAINNET_USDC_PRICE,
      [TESTNET_USDC2]: MAINNET_USDC_PRICE,
    });
  });

  it('returns the AssetsController state unchanged when no testnet price can be derived', () => {
    const { payMessenger, state } = setup({});

    const result = payMessenger.call('AssetsController:getState');

    expect(result).toBe(state);
  });

  it('reuses the derived state while AssetsController state is unchanged', () => {
    const { payMessenger, state } = setup({
      [MAINNET_USDC]: MAINNET_USDC_PRICE,
    });

    const first = payMessenger.call('AssetsController:getState');
    const second = payMessenger.call('AssetsController:getState');

    expect(first).not.toBe(state);
    expect(first.assetsPrice).toHaveProperty(TESTNET_USDC2, MAINNET_USDC_PRICE);
    expect(second).toBe(first);
  });

  it('derives again when AssetsController state changes', () => {
    const { getState, payMessenger } = setup({
      [MAINNET_USDC]: MAINNET_USDC_PRICE,
    });
    const first = payMessenger.call('AssetsController:getState');
    const updatedPrice = { assetPriceType: 'fungible', price: 1.0001 };
    getState.mockReturnValue({
      assetsBalance: {},
      assetsInfo: {},
      assetsPrice: { [MAINNET_USDC]: updatedPrice },
    });

    const second = payMessenger.call('AssetsController:getState');

    expect(second).not.toBe(first);
    expect(second.assetsPrice).toHaveProperty(TESTNET_USDC2, updatedPrice);
  });
});

describe('getTransactionPayControllerInitMessenger', () => {
  it('returns a restricted messenger', () => {
    const messenger = getRootMessenger<never, never>();
    const transactionPayControllerInitMessenger =
      getTransactionPayControllerInitMessenger(messenger);

    expect(transactionPayControllerInitMessenger).toBeInstanceOf(Messenger);
  });

  it('delegates amount-commit TransactionController and AccountsController actions', () => {
    const messenger = getRootMessenger<never, never>();
    const delegateSpy = jest.spyOn(messenger, 'delegate');

    getTransactionPayControllerInitMessenger(messenger);

    expect(delegateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        actions: expect.arrayContaining([
          'AccountsController:getSelectedAccount',
          'AccountsController:getState',
          'NetworkController:getNetworkClientById',
          'TransactionController:getState',
          'TransactionController:updateTransactionMetadata',
        ]),
      }),
    );
  });
});
