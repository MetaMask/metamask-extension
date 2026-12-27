import { BigNumber } from 'bignumber.js';
import { MUSD_DECIMALS } from '@metamask/money-account-utils';
import {
  generateEIP7702BatchTransaction,
  TransactionStatus,
  updateEIP7702BatchData,
  type NestedTransactionMetadata,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import type { GetAmountDataResponse } from '@metamask/transaction-pay-controller';
import type { Hex } from '@metamask/byte-utils';
import type { MoneyPayMessenger } from './pay-context';

const MUSD_UNIT = 10 ** MUSD_DECIMALS;

const latestIntentByTransactionId = new Map<string, { amountRaw?: bigint }>();

/**
 * Parses a human-readable mUSD amount into base units. Returns `undefined`
 * for zero, negative, or non-numeric input so callers can skip a commit
 * rather than encoding a no-op vault call.
 *
 * Sub-base-unit fractions round with `roundingMode` (default
 * `BigNumber.ROUND_UP`) so vault calls never under-deliver relative to the
 * typed amount. Use `ROUND_DOWN` when the amount must not exceed a known
 * balance (e.g. Max against withdrawable funds).
 *
 * @param amountHuman - Exact human-readable mUSD amount.
 * @param roundingMode - BigNumber rounding mode applied after scaling.
 * @returns The amount in mUSD base units, or `undefined` when unusable.
 */
export function parseMusdHumanAmount(
  amountHuman: string,
  roundingMode: number = BigNumber.ROUND_UP,
): bigint | undefined {
  // BigNumber is configured to throw on non-numeric input in this repo.
  let value: BigNumber;
  try {
    value = new BigNumber(amountHuman);
  } catch {
    return undefined;
  }

  if (!value.isFinite() || value.lte(0)) {
    return undefined;
  }

  const raw = value.times(MUSD_UNIT).round(0, roundingMode);
  if (raw.lte(0)) {
    return undefined;
  }

  return BigInt(raw.toString(10));
}

/**
 * Hex-encodes an mUSD base-unit amount for `requiredAssets`.
 *
 * @param amount - Amount in mUSD base units.
 * @returns The amount as hex.
 */
export function toMusdAmountHex(amount: bigint): Hex {
  return `0x${amount.toString(16)}` as Hex;
}

/**
 * Starts an amount-commit intent for a transaction. Later typing wins:
 * `isCurrent()` is false once a newer intent has started for the same id.
 *
 * @param transactionId - Id of the transaction being updated.
 * @param amountRaw - Raw amount this intent commits, if known.
 * @returns A function that is true only while this intent is still latest.
 */
export function beginAmountCommit(
  transactionId: string,
  amountRaw?: bigint,
): () => boolean {
  // Compared by reference. Entries are deleted after each commit, so a
  // per-transaction counter would restart and make an old intent current again.
  const intent = { amountRaw };
  latestIntentByTransactionId.set(transactionId, intent);
  return () => latestIntentByTransactionId.get(transactionId) === intent;
}

/**
 * Returns whether an amount commit is in flight for a transaction, and the
 * raw amount it commits when known.
 *
 * @param transactionId - Id of the transaction being updated.
 * @returns The in-flight commit, or `undefined` when none is pending.
 */
export function getPendingAmountCommit(
  transactionId: string,
): { amountRaw?: bigint } | undefined {
  const pending = latestIntentByTransactionId.get(transactionId);
  return pending ? { amountRaw: pending.amountRaw } : undefined;
}

/**
 * Removes the intent entry for `transactionId` only when `isCurrent` still
 * owns it. A superseded commit must not delete a newer intent.
 *
 * @param transactionId - Id whose intent entry may be cleared.
 * @param isCurrent - Predicate from the matching {@link beginAmountCommit}.
 */
export function clearAmountCommitIfCurrent(
  transactionId: string,
  isCurrent: () => boolean,
): void {
  if (isCurrent()) {
    latestIntentByTransactionId.delete(transactionId);
  }
}

/**
 * Removes intent entries for transactions that are gone or no longer
 * unapproved so the map does not grow for the lifetime of the background
 * process. Leaves entries alone when the transaction is still unapproved.
 *
 * @param messenger - Messenger used to read TransactionController state.
 */
export function pruneStaleAmountCommits(messenger: MoneyPayMessenger): void {
  if (latestIntentByTransactionId.size === 0) {
    return;
  }

  const { transactions } = messenger.call('TransactionController:getState');
  const transactionsById = new Map(
    transactions.map((transaction) => [transaction.id, transaction]),
  );

  for (const transactionId of latestIntentByTransactionId.keys()) {
    const transaction = transactionsById.get(transactionId);
    if (!transaction || transaction.status !== TransactionStatus.unapproved) {
      latestIntentByTransactionId.delete(transactionId);
    }
  }
}

/**
 * Reads a transaction from TransactionController state by id.
 *
 * @param messenger - Messenger used to read TransactionController state.
 * @param transactionId - Id of the transaction to find.
 * @returns The transaction metadata, or `undefined` if it is gone.
 */
export function getTransactionMeta(
  messenger: MoneyPayMessenger,
  transactionId: string,
): TransactionMeta | undefined {
  const { transactions } = messenger.call('TransactionController:getState');
  return transactions.find((transaction) => transaction.id === transactionId);
}

/**
 * Commits Money Account pay updates onto the live transaction: nested
 * calldata (when provided), regenerated parent EIP-7702 batch
 * `txParams.data`, and optionally `requiredAssets[0].amount`.
 *
 * Pay requotes when `txParams.data` changes; nested-only writes would leave
 * Relay skip-embedding vault calls because parent data stayed empty.
 * Re-reads state first so a concurrent commit cannot clobber unrelated
 * fields from a stale copy.
 *
 * Clears simulation, security, and receipt-less revert metadata derived from
 * the previous amount, but keeps the gas limit — see the inline note below.
 *
 * @param messenger - Messenger used to read and write the transaction.
 * @param transactionId - Id of the transaction to update.
 * @param updates - Nested calldata updates keyed by index.
 * @param requiredAssetAmount - Optional new `requiredAssets[0].amount`.
 */
export function commitTransactionPayUpdates(
  messenger: MoneyPayMessenger,
  transactionId: string,
  updates: GetAmountDataResponse['updates'],
  requiredAssetAmount?: Hex,
): void {
  messenger.call('TransactionController:updateTransactionMetadata', {
    transactionId,
    skipResimulate: true,
    callback: (transaction) => {
      applyNestedAndParentCalldata(transaction, updates);

      if (
        requiredAssetAmount !== undefined &&
        transaction.requiredAssets?.[0]
      ) {
        transaction.requiredAssets = [
          { ...transaction.requiredAssets[0], amount: requiredAssetAmount },
          ...transaction.requiredAssets.slice(1),
        ];
      }

      // The gas limit is deliberately retained. Clearing it sends the next
      // simulation with no gas limit, so Monad applies its 150M default; a
      // pre-funding revert then burns the whole limit and the node masks the
      // real revert reason as "reserve balance violation", which raises a
      // blocking reserve alert on a deposit that succeeds once Pay delivers
      // the mUSD. Nothing re-estimates gas after this point either: the
      // deferred `skipInitialGasEstimate` estimate runs once at creation, and
      // neither GasFeePoller nor the resimulation loop writes `txParams.gas`.
      // The batch shape is fixed, so the existing estimate stays valid across
      // amount changes.
      clearAmountDerivedMetadata(transaction);
    },
  });
}

/**
 * Replaces nested withdrawal calls, regenerates parent EIP-7702 execute()
 * calldata, and re-estimates gas. The estimate runs on every commit: the batch
 * grows when it splits across base and premium vaults, and a failed estimate
 * is retried on the next amount. Funds already sit in the vault, so this does
 * not hit the pre-funding revert that deposits have.
 *
 * A failed estimate keeps the previous gas limit. Monad has no fallback
 * override, so the controller's fallback is a large share of the block limit.
 *
 * @param messenger - Messenger used to read, estimate, and write the transaction.
 * @param transactionId - Id of the transaction to update.
 * @param calls - Full ordered nested call list (withdraw call(s) + transfer last).
 * @param isCurrent - Intent predicate; skips committing if superseded.
 * @returns Whether the transaction metadata was committed.
 */
export async function commitWithdrawBatchCalls(
  messenger: MoneyPayMessenger,
  transactionId: string,
  calls: NestedTransactionMetadata[],
  isCurrent: () => boolean,
): Promise<boolean> {
  const transaction = getTransactionMeta(messenger, transactionId);
  if (!transaction) {
    return false;
  }

  const from = transaction.txParams?.from as Hex | undefined;
  const batch = from ? generateEIP7702BatchTransaction(from, calls) : undefined;

  let estimatedGas: Hex | undefined;
  let estimationSimulationFails: TransactionMeta['simulationFails'];
  if (batch && transaction.networkClientId) {
    const estimationParams = {
      ...transaction.txParams,
      to: batch.to ?? from,
      data: batch.data,
    };
    delete estimationParams.gas;

    try {
      const { gas, simulationFails } = await messenger.call(
        'TransactionController:estimateGasBuffered',
        estimationParams,
        undefined,
        transaction.networkClientId,
      );
      if (simulationFails) {
        estimationSimulationFails = simulationFails;
      } else {
        estimatedGas = gas as Hex;
      }
    } catch {
      // Keep the previous limit. Direct withdrawals relay without a gas field,
      // and quoted withdrawals estimate again in Pay.
    }
  }

  // The estimate yields, so the user may have typed a new amount or approved
  // the transaction since. An old amount must not replace the approved one.
  // Keep this check and the write free of `await`.
  // shortcut: relies on external signing, which skips the nonce fetch before
  // `approved`. Cancel pending commits on confirm if the account signs locally.
  if (
    !isCurrent() ||
    getTransactionMeta(messenger, transactionId)?.status !==
      TransactionStatus.unapproved
  ) {
    return false;
  }

  messenger.call('TransactionController:updateTransactionMetadata', {
    transactionId,
    skipResimulate: true,
    callback: (liveTransaction) => {
      liveTransaction.nestedTransactions = calls.map((call) => ({ ...call }));
      const liveFrom = liveTransaction.txParams?.from as Hex | undefined;
      if (liveFrom) {
        const liveBatch = generateEIP7702BatchTransaction(liveFrom, calls);
        liveTransaction.txParams.to = liveBatch.to ?? liveFrom;
        liveTransaction.txParams.data = liveBatch.data;
      }

      if (estimatedGas) {
        liveTransaction.txParams.gas = estimatedGas;
        // Consumers prefer this over `txParams.gas`, so a stale value wins.
        liveTransaction.gasLimitNoBuffer = undefined;
      }

      clearAmountDerivedMetadata(liveTransaction);
      if (estimationSimulationFails) {
        liveTransaction.simulationFails = estimationSimulationFails;
      }
    },
  });

  return true;
}

/**
 * Clears simulation, security and receipt-less revert data that describes the
 * previous amount.
 *
 * @param transaction - Transaction to mutate.
 */
function clearAmountDerivedMetadata(transaction: TransactionMeta): void {
  transaction.gasUsed = undefined;
  transaction.securityAlertResponse = undefined;
  transaction.simulationData = undefined;
  transaction.simulationFails = undefined;

  if (transaction.revert) {
    delete transaction.revert.gas;
    delete transaction.revert.simulation;

    if (!transaction.revert.receipt) {
      transaction.revert = undefined;
    }
  }
}

/**
 * Applies nested calldata updates and, when the batch has a `from`,
 * regenerates parent EIP-7702 execute() data so Pay sees a non-empty
 * `txParams.data` and embeds the vault calls in the Relay quote.
 *
 * @param transaction - Transaction to mutate.
 * @param updates - Nested calldata updates keyed by index.
 */
function applyNestedAndParentCalldata(
  transaction: TransactionMeta,
  updates: GetAmountDataResponse['updates'],
): void {
  if (!updates.length) {
    return;
  }

  const from = transaction.txParams?.from as Hex | undefined;
  if (from && transaction.nestedTransactions?.length) {
    const { nestedTransactions, transactionData } = updateEIP7702BatchData({
      from,
      transactions: transaction.nestedTransactions,
      updates: updates.map(({ nestedTransactionIndex, data }) => ({
        transactionIndex: nestedTransactionIndex,
        transactionData: data,
      })),
    });
    transaction.nestedTransactions = nestedTransactions;
    transaction.txParams.data = transactionData;
    return;
  }

  for (const { nestedTransactionIndex, data } of updates) {
    const nested = transaction.nestedTransactions?.[nestedTransactionIndex];
    if (nested) {
      nested.data = data;
    }
  }
}
