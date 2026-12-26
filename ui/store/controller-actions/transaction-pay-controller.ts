import type {
  PaymentOverride,
  UpdatePaymentTokenRequest,
} from '@metamask/transaction-pay-controller';
import type { Hex } from '@metamask/byte-utils';
import type { MoneyAccountWithdrawAmountUpdate } from '../../../shared/lib/money/withdraw-amount-commit';
import { submitRequestToBackground } from '../background-connection';

export type { MoneyAccountWithdrawAmountUpdate };

export async function updateTransactionPaymentToken({
  transactionId,
  assetId,
}: UpdatePaymentTokenRequest): Promise<void> {
  return await submitRequestToBackground(
    'TransactionPayController:updatePaymentToken',
    [
      {
        transactionId,
        assetId,
      },
    ],
  );
}

export async function setPaymentOverride(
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
): Promise<void> {
  return await submitRequestToBackground('setTransactionPayPaymentOverride', [
    transactionId,
    { atomic, paymentOverride, refundTo },
  ]);
}

export async function setIsMaxAmount(
  transactionId: string,
  isMaxAmount: boolean,
  options: {
    /**
     * Whether Core may quote this Max atomically. Money-account deposits only:
     * requires the `atomicMaxEnabled` gate and a matching fixed-spread route.
     */
    isAtomicMaxAllowed?: boolean;
    isMoneyAccountDeposit?: boolean;
    sourceAccountAddress?: string;
    /**
     * Funding-account pay-token balance in base units. Money-account deposits
     * must supply it: the snapshot the controller would otherwise use as the
     * Max source amount can be `0` for this flow.
     */
    sourceBalanceRaw?: string;
    sourceChainId?: string;
    sourceTokenAddress?: string;
  } = {},
): Promise<void> {
  return await submitRequestToBackground('setTransactionPayIsMaxAmount', [
    transactionId,
    isMaxAmount,
    options,
  ]);
}

/**
 * Refreshes the atomic hint for an already-armed Money Account deposit Max,
 * without disturbing the recorded Max source balance. Used when the
 * `atomicMaxEnabled` gate changes while Max is active.
 *
 * @param transactionId - Confirmation transaction id.
 * @param isAtomicMaxAllowed - Whether Core may quote this Max atomically.
 */
export async function setTransactionPayAtomic(
  transactionId: string,
  isAtomicMaxAllowed: boolean,
): Promise<void> {
  return await submitRequestToBackground('setTransactionPayAtomic', [
    transactionId,
    isAtomicMaxAllowed,
  ]);
}

/**
 * Creates the placeholder Money Account deposit batch in the background and
 * returns the created transaction's id for confirmation navigation. The
 * caller generates and supplies the batch id so the deposit intent can be
 * recorded against it before this call.
 *
 * @param batchId - Caller-generated batch id.
 * @param accountOverride - ID of the currently selected EVM account, used as
 * the default funding account on the confirmation (`txParams.from` is the
 * money account, which executes the batch).
 * @returns The created transaction id and the batch id.
 */
export async function createMoneyAccountDepositTransaction(
  batchId: Hex,
  accountOverride: string,
): Promise<{ transactionId: string; batchId: Hex }> {
  return await submitRequestToBackground(
    'createMoneyAccountDepositTransaction',
    [batchId, accountOverride],
  );
}

/**
 * Creates the placeholder Money Account withdrawal batch in the background
 * and returns the created transaction's id for confirmation navigation.
 *
 * @param recipientAccountId - ID of the default recipient account on the
 * confirmation, stored as Pay's account override. `txParams.from` is the
 * money account, which executes and signs the batch.
 * @returns The created transaction id and the batch id.
 */
export async function createMoneyAccountWithdrawTransaction(
  recipientAccountId: string,
): Promise<{
  transactionId: string;
  batchId: Hex;
}> {
  return await submitRequestToBackground(
    'createMoneyAccountWithdrawTransaction',
    [recipientAccountId],
  );
}

const lastWithdrawAmountByTransactionId = new Map<string, string>();
const rejectedWithdrawAmountByTransactionId = new Map<string, string>();
const lastWithdrawAmountListeners = new Set<() => void>();

/**
 * Last human-readable withdraw amount recorded for this transaction.
 * Confirm uses this so Send can re-encode even if the confirmation UI still
 * holds the unencoded placeholder. The footer uses it to enable Send when
 * TPC has no required token / quote totals (direct withdraws).
 *
 * @param transactionId - Id of the Money Account withdrawal transaction.
 * @returns The last amount, if any update has been recorded.
 */
export function getLastMoneyAccountWithdrawAmount(
  transactionId: string,
): string | undefined {
  return lastWithdrawAmountByTransactionId.get(transactionId);
}

/**
 * Record the typed withdraw amount immediately so Send can encode before the
 * debounced background write finishes.
 *
 * @param transactionId - Id of the Money Account withdrawal transaction.
 * @param amountHuman - Exact human-readable amount.
 */
export function setLastMoneyAccountWithdrawAmount(
  transactionId: string,
  amountHuman: string,
): void {
  lastWithdrawAmountByTransactionId.set(transactionId, amountHuman);
  lastWithdrawAmountListeners.forEach((listener) => listener());
}

/**
 * Clears the recorded withdraw amount for a transaction. Called when the
 * confirmation unmounts or after a successful prepare so the module-level map
 * does not retain stale entries for the UI process lifetime.
 *
 * @param transactionId - Id of the Money Account withdrawal transaction.
 */
export function clearLastMoneyAccountWithdrawAmount(
  transactionId: string,
): void {
  rejectedWithdrawAmountByTransactionId.delete(transactionId);
  if (!lastWithdrawAmountByTransactionId.delete(transactionId)) {
    return;
  }
  lastWithdrawAmountListeners.forEach((listener) => listener());
}

/**
 * Subscribe to last-withdraw-amount writes. Used by
 * `useLastMoneyAccountWithdrawAmount`.
 *
 * @param onStoreChange - Listener invoked after any amount is recorded.
 * @returns Unsubscribe function.
 */
export function subscribeLastMoneyAccountWithdrawAmount(
  onStoreChange: () => void,
): () => void {
  lastWithdrawAmountListeners.add(onStoreChange);
  return () => {
    lastWithdrawAmountListeners.delete(onStoreChange);
  };
}

/**
 * @param transactionId - Id of the Money Account withdrawal transaction.
 * @returns The last amount the vaults could not cover, if any.
 */
export function getRejectedMoneyAccountWithdrawAmount(
  transactionId: string,
): string | undefined {
  return rejectedWithdrawAmountByTransactionId.get(transactionId);
}

/**
 * Encodes and commits a Money Account withdrawal amount in the background.
 * Confirm approves the returned transaction so Send does not use the empty
 * placeholder. Superseded or zero-amount intents resolve `false`.
 *
 * @param transactionId - Id of the Money Account withdrawal transaction.
 * @param amountHuman - Exact human-readable amount.
 * @param recipientOverride - Optional EVM address to receive the redeemed mUSD.
 * @returns The encoded calls, transaction data, and gas limit, or `false` if
 * this intent did not commit.
 */
export async function updateMoneyAccountWithdrawAmount(
  transactionId: string,
  amountHuman: string,
  recipientOverride?: Hex,
): Promise<MoneyAccountWithdrawAmountUpdate | false> {
  rejectedWithdrawAmountByTransactionId.delete(transactionId);
  setLastMoneyAccountWithdrawAmount(transactionId, amountHuman);
  try {
    const update = await submitRequestToBackground<
      MoneyAccountWithdrawAmountUpdate | false
    >('updateMoneyAccountWithdrawAmount', [
      transactionId,
      amountHuman,
      recipientOverride,
    ]);
    // An older request for the same amount can fail while this one runs.
    if (
      update &&
      rejectedWithdrawAmountByTransactionId.get(transactionId) === amountHuman
    ) {
      rejectedWithdrawAmountByTransactionId.delete(transactionId);
      lastWithdrawAmountListeners.forEach((listener) => listener());
    }
    return update;
  } catch (error) {
    // The builder reads vault holdings on chain, so it can refuse an amount
    // that the displayed balance allows.
    // shortcut: matches the message text of `@metamask/money-account-utils`,
    // use an error code once it exports one.
    if (
      (error as Error)?.message?.includes(
        'Insufficient Money Account vault balance',
      )
    ) {
      rejectedWithdrawAmountByTransactionId.set(transactionId, amountHuman);
      lastWithdrawAmountListeners.forEach((listener) => listener());
    }
    throw error;
  }
}

/**
 * Prepares and commits a Money Account deposit amount in the background:
 * re-encodes the nested approve + deposit calldata for the new amount and
 * writes `requiredAssets` so TransactionPayController can fetch quotes.
 * Superseded intents resolve `false`.
 *
 * @param transactionId - Id of the Money Account deposit transaction.
 * @param amountHuman - Exact human-readable amount.
 * @returns Whether this intent committed transaction metadata.
 */
export async function updateMoneyAccountDepositAmount(
  transactionId: string,
  amountHuman: string,
): Promise<boolean> {
  return await submitRequestToBackground('updateMoneyAccountDepositAmount', [
    transactionId,
    amountHuman,
  ]);
}

export async function setPostQuote(
  transactionId: string,
  options: { isHyperliquidSource?: boolean } = {},
): Promise<void> {
  return await submitRequestToBackground('setTransactionPayPostQuote', [
    transactionId,
    options,
  ]);
}

/**
 * Sets the MetaMask Pay account override of a transaction.
 *
 * @param transactionId - Confirmation transaction id.
 * @param accountOverride - ID of the selected account.
 */
export async function setAccountOverride(
  transactionId: string,
  accountOverride: string,
): Promise<void> {
  return await submitRequestToBackground('setTransactionPayAccountOverride', [
    transactionId,
    accountOverride,
  ]);
}
