import {
  PaymentOverride,
  TransactionPayClientId,
  TransactionPayController,
  TransactionPayControllerMessenger,
  TransactionPayStrategy,
  type TransactionData,
} from '@metamask/transaction-pay-controller';
import type { TransactionMeta } from '@metamask/transaction-controller';
import type { Hex } from '@metamask/byte-utils';
import {
  getMoneyAccountFlow,
  MoneyAccountFlow,
} from '../../../shared/lib/money/money-account-flow';
import { decodeEvmAssetId } from '../../../shared/lib/transaction/pay-token';
import {
  type DelegationMessenger,
  getDelegationTransaction,
} from '../lib/transaction/delegation';
import { getBalance } from '../lib/money/pay/get-balance-callback';
import {
  clearMaxSourceBalance,
  setMaxSourceBalance,
} from '../lib/money/pay/max-source-balance';
import { createMoneyAccountDepositTransaction } from '../lib/money/pay/create-deposit-transaction';
import { createMoneyAccountWithdrawTransaction } from '../lib/money/pay/create-withdraw-transaction';
import { getPaymentOverrideData } from '../lib/money/pay/payment-override-callback';
import {
  getMoneyAccountAmountData,
  updateMoneyAccountDepositAmount,
} from '../lib/money/pay/update-deposit-amount';
import {
  syncMoneyAccountWithdrawTransfer,
  updateMoneyAccountWithdrawAmount,
  type WithdrawPaymentToken,
} from '../lib/money/pay/update-withdraw-amount';
import { subscribePersistPayMetadata } from '../lib/money/pay/persist-pay-metadata';
import {
  getDepositChainId,
  getPayEvmAccountOverride,
  getVaultConfig,
  type MoneyPayMessenger,
  type PaymentOverrideMessenger,
} from '../lib/money/pay/pay-context';
import { getPremiumDepositVaultConfig } from '../lib/money/pay/premium-deposit';
import { getTransactionMeta } from '../lib/money/pay/amount-commit';
import type {
  MessengerClientInitFunction,
  MessengerClientInitResult,
} from './types';
import type { TransactionPayControllerInitMessenger } from './messengers';

export const TransactionPayControllerInit: MessengerClientInitFunction<
  TransactionPayController,
  TransactionPayControllerMessenger,
  TransactionPayControllerInitMessenger
> = (request) => {
  const { controllerMessenger, initMessenger, persistedState } = request;

  const getDelegationTransactionCallback: (request: {
    transaction: TransactionMeta;
    isSubsidized?: boolean;
  }) => ReturnType<typeof getDelegationTransaction> = ({
    transaction,
    isSubsidized,
  }) =>
    getDelegationTransaction(
      {
        messenger: initMessenger as DelegationMessenger,
        isSubsidized,
      },
      transaction,
    );

  const messengerClient: TransactionPayController =
    new TransactionPayController({
      clientId: TransactionPayClientId.Extension,
      getAmountData: (amountDataRequest) =>
        getMoneyAccountAmountData(
          initMessenger as MoneyPayMessenger,
          amountDataRequest,
          getPayTransactionData(
            messengerClient,
            amountDataRequest.transaction.id,
          ),
        ),
      getBalance: (balanceRequest) =>
        getBalance(balanceRequest, initMessenger as MoneyPayMessenger),
      getDelegationTransaction: getDelegationTransactionCallback,
      getPaymentOverrideData: (paymentOverrideRequest) =>
        getPaymentOverrideData(
          paymentOverrideRequest,
          initMessenger as PaymentOverrideMessenger,
        ),
      getStrategy,
      messenger: controllerMessenger,
      state: persistedState.TransactionPayController,
    });

  subscribePersistPayMetadata(controllerMessenger);
  subscribeWithdrawTransferSync(
    controllerMessenger,
    messengerClient,
    initMessenger as MoneyPayMessenger,
  );

  const api = getApi(messengerClient, initMessenger as MoneyPayMessenger);

  return { messengerClient, api };
};

function getApi(
  messengerClient: TransactionPayController,
  moneyPayMessenger: MoneyPayMessenger,
): MessengerClientInitResult<TransactionPayController>['api'] {
  return {
    createMoneyAccountDepositTransaction: async (
      batchId: Hex,
      accountOverride: string,
    ) => {
      const result = await createMoneyAccountDepositTransaction(
        moneyPayMessenger,
        batchId,
      );
      seedDepositPayConfig(
        messengerClient,
        moneyPayMessenger,
        result.transactionId,
        accountOverride,
      );
      return result;
    },
    createMoneyAccountWithdrawTransaction: async (
      recipientAccountId: string,
    ) => {
      const result =
        await createMoneyAccountWithdrawTransaction(moneyPayMessenger);
      seedWithdrawPayConfig(
        messengerClient,
        result.transactionId,
        recipientAccountId,
      );
      return result;
    },
    setTransactionPayIsMaxAmount: (
      transactionId: string,
      isMaxAmount: boolean,
      options: {
        isAtomicMaxAllowed?: boolean;
        isMoneyAccountDeposit?: boolean;
        sourceAccountAddress?: string;
        sourceBalanceRaw?: string;
        sourceChainId?: string;
        sourceTokenAddress?: string;
      } = {},
    ) => {
      // Deposit Max quotes the funding-account balance, which the controller's
      // own pay-token snapshot does not hold reliably. Record what the UI
      // resolved so the getBalance callback can supply it (see
      // max-source-balance).
      if (options.isMoneyAccountDeposit) {
        if (isMaxAmount && options.sourceBalanceRaw) {
          setMaxSourceBalance(
            {
              transactionId,
              accountAddress: options.sourceAccountAddress,
              chainId: options.sourceChainId,
              tokenAddress: options.sourceTokenAddress,
            },
            options.sourceBalanceRaw,
          );
        } else {
          clearMaxSourceBalance(transactionId);
        }
      }

      const isNonMaxPremiumCandidate =
        options.isMoneyAccountDeposit && !isMaxAmount
          ? isDepositTransactionPremiumCandidate(
              moneyPayMessenger,
              transactionId,
            )
          : false;

      messengerClient.setTransactionConfig(transactionId, (config) => {
        config.isMaxAmount = isMaxAmount;

        if (options.isMoneyAccountDeposit) {
          if (isMaxAmount) {
            // Leave `atomic` unset when Core may quote Max atomically: the route
            // match only predicts the subsidy, and Core verifies it and re-quotes
            // non-atomically when the response is unsubsidized.
            config.atomic = options.isAtomicMaxAllowed ? undefined : false;
          } else {
            // Non-max premium candidates settle non-atomically so Sentinel can
            // sign the exact settled mUSD amount on the second leg.
            config.atomic = isNonMaxPremiumCandidate ? false : undefined;
          }
        }
      });
    },
    setTransactionPayAtomic: (transactionId: string, isAllowed: boolean) => {
      messengerClient.setTransactionConfig(transactionId, (config) => {
        if (config.isMaxAmount) {
          config.atomic = isAllowed ? undefined : false;
        }
      });
    },
    setTransactionPayPostQuote: (
      transactionId: string,
      options: { isHyperliquidSource?: boolean } = {},
    ) => {
      messengerClient.setTransactionConfig(transactionId, (config) => {
        config.isPostQuote = true;
        if (options.isHyperliquidSource) {
          config.isHyperliquidSource = true;
        }
      });
    },
    setTransactionPayAccountOverride: async (
      transactionId: string,
      accountOverride: string,
    ) => {
      const transaction = moneyPayMessenger
        .call('TransactionController:getState')
        .transactions.find(({ id }) => id === transactionId);

      if (getMoneyAccountFlow(transaction) !== MoneyAccountFlow.Withdraw) {
        messengerClient.setTransactionConfig(transactionId, (config) => {
          config.accountOverride = accountOverride;
        });
        return;
      }

      seedWithdrawPayConfig(messengerClient, transactionId, accountOverride);
      await syncWithdrawTransfer(
        messengerClient,
        moneyPayMessenger,
        transactionId,
      ).catch(logWithdrawSyncError);
    },
    updateMoneyAccountDepositAmount: async (
      transactionId: string,
      amountHuman: string,
    ) => {
      // Refresh the payment-token snapshot before committing so source amounts
      // can use a current balanceRaw. Prefill often runs while the snapshot is
      // still 0/stale (tx `from` is the vault).
      // `updatePaymentToken` is synchronous: it resolves the token and writes
      // state before returning, so the refresh cannot land after the amount
      // commit below and only throws synchronously.
      const paymentToken = getPayTransactionData(
        messengerClient,
        transactionId,
      )?.paymentToken;
      if (paymentToken) {
        try {
          messengerClient.updatePaymentToken({
            transactionId,
            assetId: paymentToken.assetId,
          });
        } catch {
          // Balance/rates may still be settling; amount commit below still runs.
        }
      }

      // Re-assert quote-required on every amount update so confirmations
      // created before seedDepositPayConfig still quote. Also re-derive
      // `atomic` while Max is off, since premium candidacy can change while the
      // confirmation is open. Max keeps the hint from
      // setTransactionPayIsMaxAmount and setTransactionPayAtomic. Only premium
      // candidates are non-atomic: standard deposits must stay atomic so Relay
      // quotes EXACT_OUTPUT, matching mobile.
      const isPremiumCandidate = isDepositTransactionPremiumCandidate(
        moneyPayMessenger,
        transactionId,
      );
      messengerClient.setTransactionConfig(transactionId, (config) => {
        config.isQuoteRequired = true;
        if (!config.isMaxAmount) {
          config.atomic = isPremiumCandidate ? false : undefined;
        }
      });
      return updateMoneyAccountDepositAmount(
        moneyPayMessenger,
        transactionId,
        amountHuman,
      );
    },
    updateMoneyAccountWithdrawAmount: (
      transactionId: string,
      amountHuman: string,
      recipientOverride?: Hex,
    ) => {
      const transactionData = getPayTransactionData(
        messengerClient,
        transactionId,
      );
      return updateMoneyAccountWithdrawAmount(
        moneyPayMessenger,
        transactionId,
        amountHuman,
        recipientOverride ??
          getPayEvmAccountOverride(
            moneyPayMessenger,
            transactionData?.accountOverride,
          ),
        getWithdrawPaymentToken(transactionData),
      );
    },
    setTransactionPayPaymentOverride: (
      transactionId: string,
      {
        atomic,
        paymentOverride,
        refundTo,
      }: {
        atomic?: boolean;
        paymentOverride?: PaymentOverride;
        refundTo?: Hex;
      } = {},
    ) => {
      messengerClient.setTransactionConfig(transactionId, (config) => {
        config.paymentOverride = paymentOverride;
        if (paymentOverride === undefined) {
          const transaction = moneyPayMessenger
            .call('TransactionController:getState')
            .transactions.find(({ id }) => id === transactionId);
          // Money Account deposits own their `atomic` hint (Max and premium
          // candidate rules), and payment overrides never set it for them.
          // Clearing the override must leave `atomic` untouched.
          const keepAtomicHint =
            getMoneyAccountFlow(transaction) === MoneyAccountFlow.Deposit;
          if (!keepAtomicHint) {
            config.atomic = undefined;
          }
          config.refundTo = undefined;
          return;
        }
        if (atomic !== undefined) {
          config.atomic = atomic;
        }
        if (refundTo !== undefined) {
          config.refundTo = refundTo;
        }
      });
    },
  };
}

/**
 * Re-encodes a withdraw transfer whenever its payment token changes, since
 * the target depends on whether the new token is quoted.
 *
 * @param controllerMessenger - Transaction Pay controller messenger.
 * @param messengerClient - TransactionPayController to read config from.
 * @param moneyPayMessenger - Messenger used to encode and commit.
 */
function subscribeWithdrawTransferSync(
  controllerMessenger: TransactionPayControllerMessenger,
  messengerClient: TransactionPayController,
  moneyPayMessenger: MoneyPayMessenger,
): void {
  const paymentTokenKeys = new Map<string, string | undefined>();

  controllerMessenger.subscribe(
    'TransactionPayController:stateChange',
    ({ transactionData }: TransactionPayController['state']) => {
      for (const transactionId of paymentTokenKeys.keys()) {
        if (!transactionData[transactionId]) {
          paymentTokenKeys.delete(transactionId);
        }
      }

      for (const [transactionId, { paymentToken }] of Object.entries(
        transactionData,
      )) {
        const key = paymentToken?.assetId.toLowerCase();

        if (
          paymentTokenKeys.has(transactionId) &&
          paymentTokenKeys.get(transactionId) === key
        ) {
          continue;
        }

        paymentTokenKeys.set(transactionId, key);
        syncWithdrawTransfer(
          messengerClient,
          moneyPayMessenger,
          transactionId,
        ).catch(logWithdrawSyncError);
      }
    },
  );
}

/**
 * Reads the Pay state of one transaction. The state is optional-chained
 * because tests mock the controller without it.
 *
 * @param messengerClient - TransactionPayController to read state from.
 * @param transactionId - Transaction id.
 * @returns The transaction's Pay state, or `undefined` if there is none.
 */
function getPayTransactionData(
  messengerClient: TransactionPayController,
  transactionId: string,
): TransactionData | undefined {
  return messengerClient.state?.transactionData?.[transactionId];
}

function getWithdrawPaymentToken(
  transactionData:
    | TransactionPayController['state']['transactionData'][string]
    | undefined,
): WithdrawPaymentToken | undefined {
  const paymentToken = transactionData?.paymentToken;
  return paymentToken && decodeEvmAssetId(paymentToken.assetId);
}

async function syncWithdrawTransfer(
  messengerClient: TransactionPayController,
  moneyPayMessenger: MoneyPayMessenger,
  transactionId: string,
): Promise<void> {
  const transactionData = getPayTransactionData(messengerClient, transactionId);

  await syncMoneyAccountWithdrawTransfer(
    moneyPayMessenger,
    transactionId,
    getPayEvmAccountOverride(
      moneyPayMessenger,
      transactionData?.accountOverride,
    ),
    getWithdrawPaymentToken(transactionData),
  );
}

function logWithdrawSyncError(error: unknown): void {
  console.error('Money Account withdraw: transfer sync failed', error);
}

/**
 * Seeds Pay's withdraw recipient. Without this override the confirmation
 * account row falls back to the money account instead of the user's
 * currently selected EVM account. Pay only sends the output there; quotes
 * are requested and submitted from the money account.
 *
 * @param messengerClient - TransactionPayController to write config on.
 * @param transactionId - Withdrawal transaction id.
 * @param recipientAccountId - ID of the account that receives the withdrawal.
 */
function seedWithdrawPayConfig(
  messengerClient: TransactionPayController,
  transactionId: string,
  recipientAccountId: string,
): void {
  messengerClient.setTransactionConfig(transactionId, (config) => {
    config.accountOverride = recipientAccountId;
  });
}

/**
 * Checks whether a Money Account deposit transaction is a candidate for direct
 * premium-vault routing on the second leg.
 *
 * @param moneyPayMessenger - Messenger used to read transaction, flags, and
 * subscription state.
 * @param transactionId - Deposit transaction id.
 * @returns Whether the deposit is a premium candidate.
 */
function isDepositTransactionPremiumCandidate(
  moneyPayMessenger: MoneyPayMessenger,
  transactionId: string,
): boolean {
  const chainId = getDepositChainId(
    getTransactionMeta(moneyPayMessenger, transactionId),
    getVaultConfig(moneyPayMessenger)?.chainId,
  );

  return Boolean(
    chainId && getPremiumDepositVaultConfig(moneyPayMessenger, chainId),
  );
}

/**
 * Seeds deposit Pay config: funding account, `isQuoteRequired`, and the
 * initial `atomic` hint.
 *
 * Paying with same-chain mUSD is otherwise a Pay no-op (Strategy.None). The
 * publish hook then skips, so Add funds never moves mUSD from the selected
 * EOA onto the money account or embeds the vault calls. Forcing a quote
 * makes Relay own submit.
 *
 * Sets `atomic: false` for premium deposit candidates so Relay settles the
 * exact mUSD amount on the Money Account first and Core runs the second leg
 * with a Sentinel compliance signature. Leaves `atomic` unset for standard
 * non-max deposits so Relay embeds the vault calls atomically (EXACT_OUTPUT).
 *
 * @param messengerClient - TransactionPayController to write config on.
 * @param moneyPayMessenger - Messenger used to check premium candidacy.
 * @param transactionId - Created transaction id.
 * @param accountOverride - ID of the funding EVM account.
 */
function seedDepositPayConfig(
  messengerClient: TransactionPayController,
  moneyPayMessenger: MoneyPayMessenger,
  transactionId: string,
  accountOverride: string,
): void {
  const isPremiumCandidate = isDepositTransactionPremiumCandidate(
    moneyPayMessenger,
    transactionId,
  );
  messengerClient.setTransactionConfig(transactionId, (config) => {
    config.accountOverride = accountOverride;
    config.isQuoteRequired = true;
    if (isPremiumCandidate) {
      config.atomic = false;
    }
  });
}

function getStrategy(_transaction: TransactionMeta): TransactionPayStrategy {
  return TransactionPayStrategy.Relay;
}
