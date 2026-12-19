import {
  AccountsControllerGetSelectedAccountAction,
  AccountsControllerGetStateAction,
} from '@metamask/accounts-controller';
import type { AccountTreeControllerGetAccountsFromSelectedAccountGroupAction } from '@metamask/account-tree-controller';
import { AssetsContractControllerGetTokenStandardAndDetailsAction } from '@metamask/assets-controllers';
import { ApprovalControllerActions } from '@metamask/approval-controller';
import {
  BridgeStatusControllerActions,
  BridgeStatusControllerStateChangeEvent,
} from '@metamask/bridge-status-controller';
import { DelegationControllerSignDelegationAction } from '@metamask/delegation-controller';
import { GasFeeControllerFetchGasFeeEstimatesAction } from '@metamask/gas-fee-controller';
import {
  KeyringControllerGetKeyringForAccountAction,
  KeyringControllerGetStateAction,
  KeyringControllerSignEip7702AuthorizationAction,
  KeyringControllerSignTransactionAction,
  KeyringControllerSignTypedMessageAction,
} from '@metamask/keyring-controller';
import { Messenger } from '@metamask/messenger';
import {
  NetworkControllerFindNetworkClientIdByChainIdAction,
  NetworkControllerGetEIP1559CompatibilityAction,
  NetworkControllerGetNetworkClientByIdAction,
  NetworkControllerGetNetworkClientRegistryAction,
} from '@metamask/network-controller';
import type { AuthenticationController } from '@metamask/profile-sync-controller';
import { RemoteFeatureFlagControllerGetStateAction } from '@metamask/remote-feature-flag-controller';
import {
  SmartTransactionsControllerGetFeesAction,
  SmartTransactionsControllerSmartTransactionEvent,
  SmartTransactionsControllerSubmitSignedTransactionsAction,
} from '@metamask/smart-transactions-controller';
import { SubscriptionControllerActions } from '@metamask/subscription-controller';
import {
  TransactionControllerAddTransactionAction,
  TransactionControllerAddTransactionBatchAction,
  TransactionControllerEstimateGasAction,
  TransactionControllerGetNonceLockAction,
  TransactionControllerGetStateAction,
  TransactionControllerIsAtomicBatchSupportedAction,
  TransactionControllerPostTransactionBalanceUpdatedEvent,
  TransactionControllerStateChangeEvent,
  TransactionControllerTransactionApprovedEvent,
  TransactionControllerTransactionConfirmedEvent,
  TransactionControllerTransactionDroppedEvent,
  TransactionControllerTransactionFailedEvent,
  TransactionControllerTransactionNewSwapApprovalEvent,
  TransactionControllerTransactionNewSwapEvent,
  TransactionControllerTransactionRejectedEvent,
  TransactionControllerTransactionSubmittedEvent,
  TransactionControllerUnapprovedTransactionAddedEvent,
  TransactionControllerUpdateTransactionAction,
} from '@metamask/transaction-controller';
import { TransactionPayControllerActions } from '@metamask/transaction-pay-controller';
import type { AssetsControllerGetAssetsAction } from '@metamask/assets-controller';
import type { RootMessenger } from '../../lib/messenger';
import { AppStateControllerGetStateAction } from '../../controllers/app-state-controller';
import { AppStateControllerSetDefaultHomeActiveTabNameAction } from '../../controllers/app-state-controller-method-action-types';
import { ShieldSubscriptionServiceSubmitSubscriptionSponsorshipIntentAction } from '../../services/subscription/types';
import {
  InstitutionalSnapControllerBeforeCheckPendingTransactionHookAction,
  InstitutionalSnapControllerPublishHookAction,
} from '../../controllers/institutional-snap/InstitutionalSnapController-method-action-types';
import { PreferencesControllerGetStateAction } from '../../controllers/preferences-controller';

export type TransactionControllerInitMessenger = ReturnType<
  typeof getTransactionControllerInitMessenger
>;

export type TransactionControllerInitMessengerActions =
  | AccountsControllerGetSelectedAccountAction
  | AccountsControllerGetStateAction
  | AccountTreeControllerGetAccountsFromSelectedAccountGroupAction
  | ApprovalControllerActions
  | AssetsControllerGetAssetsAction
  | AppStateControllerGetStateAction
  | AppStateControllerSetDefaultHomeActiveTabNameAction
  | AssetsContractControllerGetTokenStandardAndDetailsAction
  | AuthenticationController.AuthenticationControllerGetBearerTokenAction
  | BridgeStatusControllerActions
  | DelegationControllerSignDelegationAction
  | GasFeeControllerFetchGasFeeEstimatesAction
  | InstitutionalSnapControllerPublishHookAction
  | InstitutionalSnapControllerBeforeCheckPendingTransactionHookAction
  | KeyringControllerGetKeyringForAccountAction
  | KeyringControllerGetStateAction
  | KeyringControllerSignEip7702AuthorizationAction
  | KeyringControllerSignTransactionAction
  | KeyringControllerSignTypedMessageAction
  | NetworkControllerFindNetworkClientIdByChainIdAction
  | NetworkControllerGetEIP1559CompatibilityAction
  | NetworkControllerGetNetworkClientByIdAction
  | NetworkControllerGetNetworkClientRegistryAction
  | PreferencesControllerGetStateAction
  | RemoteFeatureFlagControllerGetStateAction
  | SmartTransactionsControllerGetFeesAction
  | SmartTransactionsControllerSubmitSignedTransactionsAction
  | SubscriptionControllerActions
  | ShieldSubscriptionServiceSubmitSubscriptionSponsorshipIntentAction
  | TransactionControllerAddTransactionAction
  | TransactionControllerAddTransactionBatchAction
  | TransactionControllerEstimateGasAction
  | TransactionControllerGetNonceLockAction
  | TransactionControllerGetStateAction
  | TransactionControllerIsAtomicBatchSupportedAction
  | TransactionControllerUpdateTransactionAction
  | TransactionPayControllerActions;

export type TransactionControllerInitMessengerEvents =
  | BridgeStatusControllerStateChangeEvent
  | SmartTransactionsControllerSmartTransactionEvent
  | TransactionControllerPostTransactionBalanceUpdatedEvent
  | TransactionControllerStateChangeEvent
  | TransactionControllerTransactionApprovedEvent
  | TransactionControllerTransactionConfirmedEvent
  | TransactionControllerTransactionDroppedEvent
  | TransactionControllerTransactionFailedEvent
  | TransactionControllerTransactionNewSwapApprovalEvent
  | TransactionControllerTransactionNewSwapEvent
  | TransactionControllerTransactionRejectedEvent
  | TransactionControllerTransactionSubmittedEvent
  | TransactionControllerUnapprovedTransactionAddedEvent;

export function getTransactionControllerInitMessenger(
  messenger: RootMessenger<
    TransactionControllerInitMessengerActions,
    TransactionControllerInitMessengerEvents
  >,
) {
  const controllerInitMessenger = new Messenger<
    'TransactionControllerInit',
    TransactionControllerInitMessengerActions,
    TransactionControllerInitMessengerEvents,
    typeof messenger
  >({
    namespace: 'TransactionControllerInit',
    parent: messenger,
  });

  messenger.delegate({
    messenger: controllerInitMessenger,
    events: [
      'BridgeStatusController:stateChange',
      'SmartTransactionsController:smartTransaction',
      'TransactionController:postTransactionBalanceUpdated',
      'TransactionController:stateChange',
      'TransactionController:transactionApproved',
      'TransactionController:transactionConfirmed',
      'TransactionController:transactionDropped',
      'TransactionController:transactionFailed',
      'TransactionController:transactionNewSwapApproval',
      'TransactionController:transactionNewSwap',
      'TransactionController:transactionRejected',
      'TransactionController:transactionSubmitted',
      'TransactionController:unapprovedTransactionAdded',
    ],
    actions: [
      'AccountsController:getState',
      'AccountTreeController:getAccountsFromSelectedAccountGroup',
      'ApprovalController:acceptRequest',
      'ApprovalController:addRequest',
      'ApprovalController:endFlow',
      'ApprovalController:startFlow',
      'ApprovalController:updateRequestState',
      'AppStateController:getState',
      'AssetsContractController:getTokenStandardAndDetails',
      'AssetsController:getAssets',
      'AuthenticationController:getBearerToken',
      'BridgeStatusController:getState',
      'BridgeStatusController:submitTx',
      'DelegationController:signDelegation',
      'InstitutionalSnapController:beforeCheckPendingTransactionHook',
      'InstitutionalSnapController:publishHook',
      'KeyringController:getKeyringForAccount',
      'KeyringController:getState',
      'KeyringController:signEip7702Authorization',
      'KeyringController:signTypedMessage',
      'NetworkController:findNetworkClientIdByChainId',
      'NetworkController:getEIP1559Compatibility',
      'NetworkController:getNetworkClientById',
      'NetworkController:getNetworkClientRegistry',
      'PreferencesController:getState',
      'RemoteFeatureFlagController:getState',
      'SmartTransactionsController:getFees',
      'SmartTransactionsController:submitSignedTransactions',
      'SubscriptionController:getSubscriptionByProduct',
      'ShieldSubscriptionService:submitSubscriptionSponsorshipIntent',
      'TransactionController:addTransaction',
      'TransactionController:addTransactionBatch',
      'TransactionController:estimateGas',
      'TransactionController:getNonceLock',
      'TransactionController:getState',
      'TransactionController:isAtomicBatchSupported',
      'TransactionController:updateTransaction',
      'TransactionPayController:getDelegationTransaction',
      'TransactionPayController:getPaymentOverrideData',
      'TransactionPayController:getState',
      'TransactionPayController:getStrategy',
      'TransactionPayController:getAmountData',
    ],
  });

  return controllerInitMessenger;
}
