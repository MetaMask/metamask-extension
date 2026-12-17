import {
  Messenger,
  MessengerActions,
  MessengerEvents,
} from '@metamask/messenger';
import type { TransactionPayControllerMessenger } from '@metamask/transaction-pay-controller';
import type {
  AssetsControllerGetStateAction,
  AssetsControllerState,
} from '@metamask/assets-controller';
import type { DelegationControllerSignDelegationAction } from '@metamask/delegation-controller';
import type { KeyringControllerSignEip7702AuthorizationAction } from '@metamask/keyring-controller';
import type {
  AccountsControllerGetSelectedAccountAction,
  AccountsControllerGetStateAction,
} from '@metamask/accounts-controller';
import type { MoneyAccountControllerGetMoneyAccountAction } from '@metamask/money-account-controller';
import type {
  NetworkControllerFindNetworkClientIdByChainIdAction,
  NetworkControllerGetNetworkClientByIdAction,
} from '@metamask/network-controller';
import type { RemoteFeatureFlagControllerGetStateAction } from '@metamask/remote-feature-flag-controller';
import type {
  TransactionControllerAddTransactionBatchAction,
  TransactionControllerGetNonceLockAction,
  TransactionControllerGetStateAction,
  TransactionControllerIsAtomicBatchSupportedAction,
  TransactionControllerUnapprovedTransactionAddedEvent,
  TransactionControllerUpdateTransactionAction,
  TransactionControllerUpdateTransactionMetadataAction,
} from '@metamask/transaction-controller';
import type { RootMessenger } from '../../lib/messenger';
import { withHyperliquidTestnetPrices } from '../../lib/transaction/hyperliquid-testnet-prices';

export function getTransactionPayControllerMessenger(
  messenger: RootMessenger<
    MessengerActions<TransactionPayControllerMessenger>,
    MessengerEvents<TransactionPayControllerMessenger>
  >,
): TransactionPayControllerMessenger {
  const controllerMessenger: TransactionPayControllerMessenger = new Messenger({
    namespace: 'TransactionPayController',
    parent: messenger,
  });

  messenger.delegate({
    messenger: controllerMessenger,
    actions: [
      // Resolve the payment token account in the transaction account group.
      'AccountTreeController:getAccountContext',
      'AccountTreeController:getAccountGroupObject',
      'AccountTreeController:getState',
      'AccountsController:getState',
      'GasFeeController:getState',
      'NetworkController:findNetworkClientIdByChainId',
      'NetworkController:getNetworkClientById',
      'NetworkController:getNetworkConfigurationByChainId',
      'NetworkController:getState',
      'RemoteFeatureFlagController:getState',
      'TransactionController:addTransactionBatch',
      'TransactionController:estimateGas',
      'TransactionController:estimateGasBatch',
      'TransactionController:failTransaction',
      'TransactionController:finalizeResumedTransaction',
      'TransactionController:getGasFeeTokens',
      'TransactionController:getState',
      'TransactionController:updateTransaction',
      'KeyringController:getState',
      'KeyringController:signTypedMessage',
      'RampsController:getOrder',
      'RampsController:getQuoteWithFees',
      'RampsController:getState',
      'SentinelApiService:simulateTransactions',
    ],
    events: [
      'AssetsController:stateChange',
      'KeyringController:unlock',
      'TransactionController:stateChange',
      'TransactionController:unapprovedTransactionAdded',
    ],
  });

  delegateAssetsStateForPay(messenger, controllerMessenger);

  return controllerMessenger;
}

/**
 * Give Pay its own `AssetsController:getState`, which prices the Arbitrum
 * Sepolia assets of a Hyperliquid testnet deposit from their Arbitrum mainnet
 * counterparts (see `withHyperliquidTestnetPrices`).
 * Everything else in the state is passed through unchanged.
 *
 * @param messenger - Root messenger that holds the real AssetsController state.
 * @param controllerMessenger - TransactionPayController messenger.
 */
function delegateAssetsStateForPay(
  messenger: RootMessenger<
    MessengerActions<TransactionPayControllerMessenger>,
    MessengerEvents<TransactionPayControllerMessenger>
  >,
  controllerMessenger: TransactionPayControllerMessenger,
): void {
  const assetsStateMessenger = new Messenger<
    'AssetsController',
    AssetsControllerGetStateAction,
    never
  >({ namespace: 'AssetsController' });

  // Pay reads this state on every token, balance and price lookup, so reuse
  // the derived state until AssetsController state changes.
  let lastState: AssetsControllerState | undefined;
  let lastPayState: AssetsControllerState | undefined;

  assetsStateMessenger.registerActionHandler(
    'AssetsController:getState',
    () => {
      const state = messenger.call('AssetsController:getState');
      if (state !== lastState || !lastPayState) {
        lastState = state;
        lastPayState = withHyperliquidTestnetPrices(state);
      }
      return lastPayState;
    },
  );

  assetsStateMessenger.delegate({
    messenger: controllerMessenger,
    actions: ['AssetsController:getState'],
  });
}

type InitMessengerActions =
  | AccountsControllerGetSelectedAccountAction
  | AccountsControllerGetStateAction
  | DelegationControllerSignDelegationAction
  | KeyringControllerSignEip7702AuthorizationAction
  | TransactionControllerGetNonceLockAction
  | TransactionControllerGetStateAction
  | TransactionControllerIsAtomicBatchSupportedAction
  | TransactionControllerUpdateTransactionAction
  | TransactionControllerUpdateTransactionMetadataAction
  | MoneyAccountControllerGetMoneyAccountAction
  | NetworkControllerFindNetworkClientIdByChainIdAction
  | NetworkControllerGetNetworkClientByIdAction
  | RemoteFeatureFlagControllerGetStateAction
  | TransactionControllerAddTransactionBatchAction;

type InitMessengerEvents = TransactionControllerUnapprovedTransactionAddedEvent;

export type TransactionPayControllerInitMessenger = ReturnType<
  typeof getTransactionPayControllerInitMessenger
>;

export function getTransactionPayControllerInitMessenger(
  messenger: RootMessenger<InitMessengerActions, InitMessengerEvents>,
) {
  const controllerInitMessenger = new Messenger<
    'TransactionPayControllerInit',
    InitMessengerActions,
    InitMessengerEvents,
    typeof messenger
  >({
    namespace: 'TransactionPayControllerInit',
    parent: messenger,
  });

  messenger.delegate({
    messenger: controllerInitMessenger,
    actions: [
      'AccountsController:getSelectedAccount',
      // Resolve the Pay `accountOverride` account ID to its EVM address.
      'AccountsController:getState',
      'DelegationController:signDelegation',
      'KeyringController:signEip7702Authorization',
      'MoneyAccountController:getMoneyAccount',
      'NetworkController:findNetworkClientIdByChainId',
      'NetworkController:getNetworkClientById',
      'RemoteFeatureFlagController:getState',
      'TransactionController:addTransactionBatch',
      'TransactionController:getNonceLock',
      'TransactionController:getState',
      'TransactionController:isAtomicBatchSupported',
      'TransactionController:updateTransaction',
      'TransactionController:updateTransactionMetadata',
    ],
    events: ['TransactionController:unapprovedTransactionAdded'],
  });

  return controllerInitMessenger;
}
