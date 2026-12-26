import { buildMoneyAccountDepositBatch } from '@metamask/money-account-utils';
import { BigNumber } from 'bignumber.js';
import { TransactionStatus } from '@metamask/transaction-controller';
import type {
  GetAmountDataRequest,
  GetAmountDataResponse,
} from '@metamask/transaction-pay-controller';
import {
  getMoneyAccountFlow,
  MoneyAccountFlow,
} from '../../../../../shared/lib/money/money-account-flow';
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

const LOG_TAG = '[Money Account]';

/**
 * Re-encodes nested approve + deposit calldata for a raw mUSD amount.
 * Used both when the user types an amount and when Pay re-encodes the vault
 * calls after Relay settles (`getAmountData`).
 *
 * @param messenger - Messenger used to resolve vault context.
 * @param request - Raw amount and the transaction whose nested calls to encode.
 * @param request.amount - Deposit amount in mUSD base units (decimal string).
 * @param request.transaction - Transaction whose nested vault calls are re-encoded.
 * @returns Nested calldata updates, or empty when this is not a deposit.
 */
export async function getMoneyAccountAmountData(
  messenger: MoneyPayMessenger,
  { amount, transaction }: GetAmountDataRequest,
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

  return { updates: await encodeDepositCalldata(messenger, amountRaw) };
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

    // Encoding yields, so the transaction may have been approved since. See
    // the same check in `commitWithdrawBatchCalls`.
    if (
      !isCurrent() ||
      getTransactionMeta(messenger, transactionId)?.status !==
        TransactionStatus.unapproved
    ) {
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

/**
 * Encodes the approve + deposit pair for a raw mUSD amount.
 *
 * @param messenger - Messenger used to resolve vault context.
 * @param amount - Deposit amount in mUSD base units.
 * @returns Nested calldata updates for the approve and deposit calls.
 */
async function encodeDepositCalldata(
  messenger: MoneyPayMessenger,
  amount: bigint,
): Promise<GetAmountDataResponse['updates']> {
  const context = getMoneyPayContext(messenger);
  if (!context) {
    throw new Error(`${LOG_TAG} Money account deposit is not available`);
  }

  const { vaultConfig, provider } = context;
  const { approveTx, depositTx } = await buildMoneyAccountDepositBatch({
    amount,
    chainId: vaultConfig.chainId,
    boringVault: vaultConfig.boringVault,
    tellerAddress: vaultConfig.tellerAddress,
    accountantAddress: vaultConfig.accountantAddress,
    lensAddress: vaultConfig.lensAddress,
    provider,
  });

  return [
    { nestedTransactionIndex: 0, data: approveTx.params.data },
    { nestedTransactionIndex: 1, data: depositTx.params.data },
  ];
}
