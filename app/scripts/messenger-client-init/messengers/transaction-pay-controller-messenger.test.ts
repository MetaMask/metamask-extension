import {
  getDefaultAssetsControllerState,
  type AssetsControllerGetStateAction,
  type AssetsControllerState,
  type FungibleAssetPrice,
} from '@metamask/assets-controller';
import {
  Messenger,
  type MessengerActions,
  type MessengerEvents,
} from '@metamask/messenger';
import type { TransactionPayControllerMessenger } from '@metamask/transaction-pay-controller';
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
  const MAINNET_USDC_PRICE: FungibleAssetPrice = {
    assetPriceType: 'fungible',
    price: 0.9998,
    usdPrice: 0.9998,
    lastUpdated: 1,
  };

  function setup(assetsPrice: AssetsControllerState['assetsPrice']) {
    const messenger = getRootMessenger<
      MessengerActions<TransactionPayControllerMessenger>,
      MessengerEvents<TransactionPayControllerMessenger>
    >();
    const state: AssetsControllerState = {
      ...getDefaultAssetsControllerState(),
      assetsPrice,
    };
    const getState = jest.fn(() => state);
    const assetsMessenger = new Messenger<
      'AssetsController',
      AssetsControllerGetStateAction,
      never,
      typeof messenger
    >({ namespace: 'AssetsController', parent: messenger });
    assetsMessenger.registerActionHandler(
      'AssetsController:getState',
      getState,
    );

    const payMessenger = getTransactionPayControllerMessenger(messenger);
    return { getState, payMessenger, state };
  }

  it('prices Hyperliquid testnet USDC2 from mainnet USDC', () => {
    const { payMessenger } = setup({ [MAINNET_USDC]: MAINNET_USDC_PRICE });

    expect(
      payMessenger.call('AssetsController:getState').assetsPrice,
    ).toStrictEqual({
      [MAINNET_USDC]: MAINNET_USDC_PRICE,
      [TESTNET_USDC2]: MAINNET_USDC_PRICE,
    });
  });

  it('returns the AssetsController state unchanged when no testnet price can be derived', () => {
    const { payMessenger, state } = setup({});

    expect(payMessenger.call('AssetsController:getState')).toBe(state);
  });

  it('reuses the derived state while AssetsController state is unchanged', () => {
    const { payMessenger, state } = setup({
      [MAINNET_USDC]: MAINNET_USDC_PRICE,
    });
    const first = payMessenger.call('AssetsController:getState');

    expect(first).not.toBe(state);
    expect(first.assetsPrice).toHaveProperty(TESTNET_USDC2, MAINNET_USDC_PRICE);
    expect(payMessenger.call('AssetsController:getState')).toBe(first);
  });

  it('derives again when AssetsController state changes', () => {
    const { getState, payMessenger } = setup({
      [MAINNET_USDC]: MAINNET_USDC_PRICE,
    });
    const first = payMessenger.call('AssetsController:getState');
    const updatedPrice: FungibleAssetPrice = {
      ...MAINNET_USDC_PRICE,
      price: 1.0001,
      usdPrice: 1.0001,
    };
    getState.mockReturnValue({
      ...getDefaultAssetsControllerState(),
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
