import type { SmartTransactionsController } from '@metamask/smart-transactions-controller';
import {
  type PublishBatchHookRequest,
  type PublishBatchHookTransaction,
  PublishHook,
  TransactionController,
  TransactionControllerOptions,
  TransactionMeta,
  TransactionType,
} from '@metamask/transaction-controller';
import {
  TransactionPayControllerMessenger,
  TransactionPayPublishHook,
} from '@metamask/transaction-pay-controller';
import { Hex } from '@metamask/utils';

import {
  getMoneyAccountFlow,
  MoneyAccountFlow,
} from '../../../../../shared/lib/money/money-account-flow';
import {
  isQuotedMoneyAccountWithdraw,
  isSelfTransferMoneyAccountWithdraw,
} from '../../../../../shared/lib/money/withdraw-amount-commit';
import { getEip7702SupportedChains } from '../../../../../shared/lib/eip7702-support-utils';
import {
  getInternalEvmAddresses,
  isEnforcedSimulationsEligible,
} from '../../../../../shared/lib/transaction/enforced-simulations';
import { TransactionMetricsRequest } from '../../../../../shared/types/metametrics';
import { accountSupports7702ForRelay } from '../../account-supports-7702';
import {
  getSmartTransactionCommonParams,
  SmartTransactionHookMessenger,
  submitBatchSmartTransactionHook,
  submitSmartTransactionHook,
} from '../../smart-transaction/smart-transactions';
import { MessengerClientFlatState } from '../../../messenger-client-init/controller-list';
import { TransactionControllerInitMessenger } from '../../../wallet-init/messengers/transaction-controller-messenger';
import { getTransactionById } from '../util';
import { isSendBundleSupported } from '../sentinel-api';
import { Delegation7702PublishHook } from './delegation-7702-publish';
import { EnforceSimulationHook } from './enforce-simulation-hook';

export type TransactionControllerHookRequest = {
  getFlatState: () => MessengerClientFlatState;
  getTransactionMetricsRequest: () => TransactionMetricsRequest;
  messenger: TransactionControllerInitMessenger;
};

const STX_GET_FEES_ERROR_METRIC_NAME = 'stx_get_fees_error';

const TRANSACTION_SUBMISSION_METHOD_METRIC_NAME =
  'transaction_submission_method';

const TRANSACTION_SUBMISSION_METHOD = {
  SENTINEL_STX: 'sentinel_stx',
  SENTINEL_RELAY: 'sentinel_relay',
};

/**
 * @param request - The hook request dependencies.
 * @returns The hooks to pass to TransactionController. Note:
 * `beforeCheckPendingTransaction` is intentionally omitted — it was previously
 * silently inactive due to a misspelled key and requires further assessment
 * before enabling.
 */
export function getTransactionControllerHooks(
  request: TransactionControllerHookRequest,
): TransactionControllerOptions['hooks'] {
  return {
    afterAdd: afterAddHook(request),
    beforePublish: beforePublishHook(request),
    beforeSign: beforeSignHook(request),
    // @ts-expect-error - Controller type is missing signedTx parameter
    publish: publishHook(request),
    publishBatch: publishBatchHook(request),
  };
}

function afterAddHook({ messenger }: TransactionControllerHookRequest) {
  return async ({ transactionMeta }: { transactionMeta: TransactionMeta }) => {
    await messenger.call(
      'ShieldSubscriptionService:submitSubscriptionSponsorshipIntent',
      transactionMeta,
    );
    return {};
  };
}

function beforePublishHook({ messenger }: TransactionControllerHookRequest) {
  return (transactionMeta: TransactionMeta) =>
    messenger.call('InstitutionalSnapController:publishHook', transactionMeta);
}

function beforeSignHook({ messenger }: TransactionControllerHookRequest) {
  return new EnforceSimulationHook({
    messenger,
    isEligible: (transactionMeta) => {
      const { addressSecurityAlertResponses } = messenger.call(
        'AppStateController:getState',
      );

      const featureFlagState = messenger.call(
        'RemoteFeatureFlagController:getState',
      );

      const {
        internalAccounts: { accounts },
      } = messenger.call('AccountsController:getState');

      const internalAddresses = getInternalEvmAddresses(
        Object.values(accounts),
      );

      return isEnforcedSimulationsEligible(transactionMeta, {
        addressSecurityAlertResponses,
        eip7702SupportedChains: getEip7702SupportedChains(featureFlagState),
        internalAddresses,
      });
    },
  }).getBeforeSignHook();
}

function beforeCheckPendingTransactionsHook({
  messenger,
}: TransactionControllerHookRequest) {
  return (transactionMeta: TransactionMeta) =>
    messenger.call(
      'InstitutionalSnapController:beforeCheckPendingTransactionHook',
      transactionMeta,
    );
}

function publishHook({
  getFlatState,
  getTransactionMetricsRequest,
  messenger,
}: TransactionControllerHookRequest): PublishHook {
  return async (transactionMeta: TransactionMeta, signedTx: string) => {
    const flatState = getFlatState();
    const transactionController = {
      state: messenger.call('TransactionController:getState'),
    } as unknown as TransactionController;

    const { isSmartTransaction, featureFlags } =
      getSmartTransactionCommonParams(flatState, transactionMeta.chainId);

    const sendBundleSupport = await isSendBundleSupported(
      transactionMeta.chainId,
    );

    const payResult = await new TransactionPayPublishHook({
      isSmartTransaction: () => isSmartTransaction,
      messenger: messenger as unknown as TransactionPayControllerMessenger,
    }).getHook()(transactionMeta, signedTx as Hex);

    if (payResult?.transactionHash) {
      return payResult;
    }

    validateMoneyAccountWithdrawPublish(transactionMeta, messenger);

    const { isExternalSign } = transactionMeta;

    const keyringSupports7702 = await accountSupports7702ForRelay(
      transactionMeta.txParams?.from,
      getKeyringController(messenger),
    );

    const isRevokeDelegation =
      transactionMeta.type === TransactionType.revokeDelegation;

    const isSwapGasIncluded7702 = transactionMeta.isGasFeeIncluded;

    if (
      keyringSupports7702 &&
      !isRevokeDelegation &&
      (isSwapGasIncluded7702 ||
        !isSmartTransaction ||
        !sendBundleSupport ||
        isExternalSign)
    ) {
      const hook = new Delegation7702PublishHook({
        messenger,
      }).getHook();

      const result = await hook(transactionMeta, signedTx);
      if (result?.transactionHash) {
        try {
          getTransactionMetricsRequest().upsertTransactionUIMetricsFragment(
            transactionMeta.id,
            {
              properties: {
                [TRANSACTION_SUBMISSION_METHOD_METRIC_NAME]:
                  TRANSACTION_SUBMISSION_METHOD.SENTINEL_RELAY,
              },
            },
          );
        } catch (e) {
          console.error('Failed to record sentinel_relay metrics fragment', e);
        }
        return result;
      }
    }

    if (
      isSmartTransaction &&
      (sendBundleSupport || transactionMeta.selectedGasFeeToken === undefined)
    ) {
      const result = await submitSmartTransactionHook({
        transactionMeta,
        signedTransactionInHex: signedTx as Hex,
        transactionController,
        smartTransactionsController: getSmartTransactionsController(messenger),
        controllerMessenger: messenger,
        isSmartTransaction,
        featureFlags,
      });

      if (result?.getFeesError) {
        try {
          getTransactionMetricsRequest().upsertTransactionUIMetricsFragment(
            transactionMeta.id,
            {
              properties: {
                [STX_GET_FEES_ERROR_METRIC_NAME]: result?.getFeesError,
              },
            },
          );
        } catch (e) {
          console.error(
            'Failed to record stx_get_fees_error metrics fragment',
            e,
          );
        }
      }

      if (result?.transactionHash) {
        try {
          getTransactionMetricsRequest().upsertTransactionUIMetricsFragment(
            transactionMeta.id,
            {
              properties: {
                [TRANSACTION_SUBMISSION_METHOD_METRIC_NAME]:
                  TRANSACTION_SUBMISSION_METHOD.SENTINEL_STX,
              },
            },
          );
        } catch (e) {
          console.error('Failed to record sentinel_stx metrics fragment', e);
        }
        return result;
      }
    }

    return { transactionHash: undefined };
  };
}

/**
 * Blocks direct publication of a Money Account withdrawal when Pay did not
 * publish it and the batch is a self-transfer or targets a quoted token.
 *
 * @param transactionMeta - Transaction about to fall through to direct publish.
 * @param messenger - Messenger used to read Pay controller state.
 */
function validateMoneyAccountWithdrawPublish(
  transactionMeta: TransactionMeta,
  messenger: TransactionControllerInitMessenger,
): void {
  if (getMoneyAccountFlow(transactionMeta) !== MoneyAccountFlow.Withdraw) {
    return;
  }

  if (isSelfTransferMoneyAccountWithdraw(transactionMeta)) {
    throw new Error(
      'MetaMask Pay: Cannot publish Money Account self-transfer withdrawal without an executable quote',
    );
  }

  const paymentToken = messenger.call('TransactionPayController:getState')
    ?.transactionData?.[transactionMeta.id]?.paymentToken;

  if (
    isQuotedMoneyAccountWithdraw({
      paymentToken,
      transaction: transactionMeta,
    })
  ) {
    throw new Error(
      'MetaMask Pay: Cannot publish quoted Money Account withdrawal without an executable quote',
    );
  }
}

function publishBatchHook({
  getFlatState,
  getTransactionMetricsRequest,
  messenger,
}: TransactionControllerHookRequest) {
  return async (request: PublishBatchHookRequest) => {
    const flatState = getFlatState();
    const transactionController = {
      state: messenger.call('TransactionController:getState'),
    } as unknown as TransactionController;

    const transactions = request.transactions as PublishBatchHookTransaction[];

    const lastTransaction = transactions[transactions.length - 1];
    const transactionMeta = getTransactionById(
      lastTransaction.id ?? '',
      transactionController,
    );

    if (!transactionMeta) {
      throw new Error(
        `publishBatchSmartTransactionHook: Could not find transaction with id ${lastTransaction.id}`,
      );
    }

    const { isSmartTransaction, featureFlags } =
      getSmartTransactionCommonParams(flatState, transactionMeta.chainId);

    if (!isSmartTransaction) {
      return undefined;
    }

    const result = await submitBatchSmartTransactionHook({
      transactions,
      transactionController,
      smartTransactionsController: getSmartTransactionsController(messenger),
      controllerMessenger:
        messenger as unknown as SmartTransactionHookMessenger,
      isSmartTransaction,
      featureFlags,
      transactionMeta,
    });

    if (result) {
      for (const batchTx of request.transactions) {
        if (batchTx.id) {
          try {
            getTransactionMetricsRequest().upsertTransactionUIMetricsFragment(
              batchTx.id,
              {
                properties: {
                  [TRANSACTION_SUBMISSION_METHOD_METRIC_NAME]:
                    TRANSACTION_SUBMISSION_METHOD.SENTINEL_STX,
                },
              },
            );
          } catch (e) {
            console.error(
              'Failed to record sentinel_stx batch metrics fragment',
              e,
            );
          }
        }
      }
    }

    return result;
  };
}

function getKeyringController(messenger: TransactionControllerInitMessenger) {
  return {
    getKeyringForAccount: (address: string) =>
      messenger.call('KeyringController:getKeyringForAccount', address),
  };
}

function getSmartTransactionsController(
  messenger: TransactionControllerInitMessenger,
): SmartTransactionsController {
  return {
    getFees: messenger.call.bind(
      messenger,
      'SmartTransactionsController:getFees',
    ),
    submitSignedTransactions: messenger.call.bind(
      messenger,
      'SmartTransactionsController:submitSignedTransactions',
    ),
  } as unknown as SmartTransactionsController;
}
