import type { Hex } from '@metamask/byte-utils';
import { buildMoneyAccountDepositBatch } from '@metamask/money-account-utils';
import type { TransactionMeta } from '@metamask/transaction-controller';
import { BigNumber } from 'bignumber.js';
import type {
  GetAmountDataRequest,
  GetAmountDataResponse,
  TransactionData,
} from '@metamask/transaction-pay-controller';
import {
  getMoneyAccountFlow,
  MoneyAccountFlow,
} from '../../../../../shared/lib/money/money-account-flow';
import { getMoneyAccountPremiumVaultConfig } from '../../../../../shared/lib/money/vault-config';
import {
  beginAmountCommit,
  clearAmountCommitIfCurrent,
  commitTransactionPayUpdates,
  getTransactionMeta,
  parseMusdHumanAmount,
  pruneStaleAmountCommits,
  toMusdAmountHex,
} from './amount-commit';
import { getMoneyPayContext, type MoneyPayMessenger } from './pay-context';
import {
  encodePremiumDeposit,
  getPremiumDepositAuthorization,
  isPremiumDepositCandidate,
} from './premium-deposit';

const LOG_TAG = '[Money Account]';

/**
 * Excludes max-amount and fiat-funded deposits from direct premium routing.
 * Keep the base teller for those even if Core requests a second leg.
 *
 * @param messenger - Messenger used to check premium candidacy.
 * @param transaction - Deposit transaction metadata.
 * @param chainId - Deposit chain.
 * @param transactionData - Optional TransactionPayController state for this transaction.
 * @returns Whether this deposit may route directly to the premium teller.
 */
function isPremiumDepositRoute(
  messenger: MoneyPayMessenger,
  transaction: TransactionMeta,
  chainId: Hex,
  transactionData?: TransactionData,
): boolean {
  return (
    isPremiumDepositCandidate(messenger, chainId) &&
    !transactionData?.isMaxAmount &&
    !transaction.metamaskPay?.fiat?.orderId &&
    !transactionData?.fiatPayment?.orderId
  );
}

/**
 * Re-encodes nested approve + deposit calldata for a raw mUSD amount.
 * Used both when the user types an amount and when Pay re-encodes the vault
 * calls after Relay settles (`getAmountData`). Eligible non-max, non-fiat
 * second-leg deposits switch to the premium teller with a Sentinel signature.
 *
 * @param messenger - Messenger used to resolve vault context.
 * @param request - Raw amount and the transaction whose nested calls to encode.
 * @param request.amount - Deposit amount in mUSD base units (decimal string).
 * @param request.secondLeg - True only on Pay's non-atomic second leg.
 * @param request.transaction - Transaction whose nested vault calls are re-encoded.
 * @param transactionData - Optional TransactionPayController state for the transaction.
 * @returns Nested calldata updates, or empty when this is not a deposit.
 */
export async function getMoneyAccountAmountData(
  messenger: MoneyPayMessenger,
  { amount, secondLeg, transaction }: GetAmountDataRequest,
  transactionData?: TransactionData,
): Promise<GetAmountDataResponse> {
  if (getMoneyAccountFlow(transaction) !== MoneyAccountFlow.Deposit) {
    return { updates: [] };
  }

  let amountRaw: bigint;
  try {
    amountRaw = BigInt(amount);
  } catch {
    return { updates: [] };
  }

  if (amountRaw <= 0n) {
    return { updates: [] };
  }

  const context = getMoneyPayContext(messenger);
  if (!context) {
    throw new Error(`${LOG_TAG} Money account deposit is not available`);
  }

  const chainId =
    (transaction.chainId as Hex | undefined) ?? context.vaultConfig.chainId;

  const premiumVaultConfig =
    secondLeg &&
    isPremiumDepositRoute(messenger, transaction, chainId, transactionData)
      ? getMoneyAccountPremiumVaultConfig(
          messenger.call('RemoteFeatureFlagController:getState')
            .remoteFeatureFlags,
        )
      : undefined;

  const premiumAuthorization = premiumVaultConfig
    ? await getPremiumDepositAuthorization(
        chainId,
        transaction.txParams.from,
        amount,
      )
    : undefined;

  const targetVaultConfig =
    premiumVaultConfig && premiumAuthorization
      ? premiumVaultConfig
      : context.vaultConfig;

  const { approveTx, depositTx } = await buildMoneyAccountDepositBatch({
    amount: amountRaw,
    chainId: targetVaultConfig.chainId,
    boringVault: targetVaultConfig.boringVault,
    tellerAddress: targetVaultConfig.tellerAddress,
    accountantAddress: targetVaultConfig.accountantAddress,
    lensAddress: targetVaultConfig.lensAddress,
    provider: context.provider,
  });

  const depositData =
    premiumVaultConfig && premiumAuthorization
      ? encodePremiumDeposit(
          depositTx.params.data,
          transaction.txParams.from as Hex,
          premiumAuthorization,
        )
      : depositTx.params.data;

  return {
    updates: [
      { nestedTransactionIndex: 0, data: approveTx.params.data },
      {
        nestedTransactionIndex: 1,
        data: depositData,
        ...(secondLeg && { to: depositTx.params.to }),
      },
    ],
  };
}

/**
 * Commits a new deposit amount after re-encoding nested approve + deposit
 * calldata. The calldata and `requiredAssets` amount are published together so
 * Pay cannot quote an intermediate transaction state. Superseded intents
 * resolve `false`.
 *
 * @param messenger - Messenger used to encode and commit.
 * @param transactionId - Id of the Money Account deposit transaction.
 * @param amountHuman - Exact human-readable mUSD amount.
 * @returns Whether this intent committed transaction metadata.
 */
export async function updateMoneyAccountDepositAmount(
  messenger: MoneyPayMessenger,
  transactionId: string,
  amountHuman: string,
): Promise<boolean> {
  pruneStaleAmountCommits(messenger);

  const amountRaw = parseMusdHumanAmount(amountHuman, BigNumber.ROUND_DOWN);
  if (amountRaw === undefined) {
    return false;
  }

  const transaction = getTransactionMeta(messenger, transactionId);
  if (!transaction) {
    return false;
  }

  const isCurrent = beginAmountCommit(transactionId);

  try {
    const requiredAssetAmount = toMusdAmountHex(amountRaw);
    const { updates } = await getMoneyAccountAmountData(messenger, {
      amount: amountRaw.toString(10),
      transaction,
    });

    if (!isCurrent()) {
      return false;
    }

    commitTransactionPayUpdates(
      messenger,
      transactionId,
      updates,
      requiredAssetAmount,
    );
    return true;
  } catch (error) {
    if (!isCurrent()) {
      return false;
    }
    throw error;
  } finally {
    clearAmountCommitIfCurrent(transactionId, isCurrent);
  }
}
