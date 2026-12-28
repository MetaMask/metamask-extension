import { TransactionMeta } from '@metamask/transaction-controller';
import type { Hex } from '@metamask/byte-utils';
import { BigNumber } from 'bignumber.js';
import { useCallback } from 'react';

import { getMoneyAccountWithdrawTransferTarget } from '../../../../../shared/lib/money/withdraw-amount-commit';
import { isEqualCaseInsensitive } from '../../../../../shared/lib/string-utils';
import {
  selectTransactionById,
  type TransactionState,
} from '../../../../selectors/transactionController';
import {
  selectPaymentTokenEvmAssetByTransactionId,
  selectTransactionPayEvmAccountOverrideByTransactionId,
  type TransactionPayAccountsState,
  type TransactionPayState,
} from '../../../../selectors/transactionPayController';
import { submitRequestToBackground } from '../../../../store/background-connection';
import {
  clearLastMoneyAccountWithdrawAmount,
  getLastMoneyAccountWithdrawAmount,
  updateMoneyAccountWithdrawAmount,
} from '../../../../store/controller-actions/transaction-pay-controller';
import { useDispatch } from '../../../../store/hooks';
import type { MetaMaskReduxDispatch } from '../../../../store/types';
import {
  applyWithdrawCalldata,
  asFundedWithdrawUpdate,
  doesWithdrawCalldataMatchAmount,
  getMoneyAccountWithdrawTransferDetails,
  withFundedBatchCalldata,
} from '../../utils/money-account-withdraw';

async function persistWithdrawTransaction(
  transaction: TransactionMeta,
): Promise<void> {
  await submitRequestToBackground('TransactionController:updateTransaction', [
    transaction,
    'Prepared Money Account withdrawal for approval',
  ]);
}

async function finalizePreparedWithdraw(
  transaction: TransactionMeta,
): Promise<TransactionMeta> {
  await persistWithdrawTransaction(transaction);
  clearLastMoneyAccountWithdrawAmount(transaction.id);
  return transaction;
}

function readTransactionFromStore(
  dispatch: MetaMaskReduxDispatch,
  transactionId: string,
): TransactionMeta | undefined {
  return dispatch((_, getState) =>
    selectTransactionById(getState() as TransactionState, transactionId),
  );
}

/**
 * Prepares a Money Account withdrawal for approval.
 *
 * Withdraw placeholders have no calldata. Await the amount commit and approve
 * only a funded withdraw (nested transfer amount > 0). Never approve the
 * empty placeholder or `transfer(recipient, 0)` — both mine successfully
 * and move no funds.
 *
 * Nested calls can look funded while the parent still carries the empty
 * `execute()`. Rebuild `to` + `data` from those nested calls and persist
 * before approve so publish signs the real batch.
 *
 * The background encoder returns the full ordered nested calls (one or more
 * vault withdraws followed by the mUSD transfer). The UI bridge often strips a
 * full TransactionMeta, so confirm applies those calls onto the confirmation
 * clone instead of requiring the IPC object to be funded.
 *
 * Funded nested calldata is reused only when it already encodes the latest
 * typed amount and pays the current transfer target. Otherwise Send could
 * approve a previous encode for an older amount, recipient, or receive token.
 *
 * @returns An object with `prepareWithdrawTransaction`.
 */
export function useMoneyAccountWithdrawConfirm() {
  const dispatch = useDispatch();

  /**
   * Encodes (when needed) and returns the funded withdraw transaction to
   * approve, or `null` when it is not encoded.
   *
   * @param transactionMeta - Confirmation transaction to prepare.
   * @returns The funded transaction, or `null`.
   */
  const prepareWithdrawTransaction = useCallback(
    async (
      transactionMeta: TransactionMeta,
    ): Promise<TransactionMeta | null> => {
      const amountHuman = getLastMoneyAccountWithdrawAmount(transactionMeta.id);
      const fromStore = readTransactionFromStore(dispatch, transactionMeta.id);
      const paymentToken = dispatch((_, getState) =>
        selectPaymentTokenEvmAssetByTransactionId(
          getState() as unknown as TransactionPayState,
          transactionMeta.id,
        ),
      );
      // Read at confirm time so a recipient picked after the last render is
      // used. It never signs.
      const recipient = dispatch((_, getState) =>
        selectTransactionPayEvmAccountOverrideByTransactionId(
          getState() as unknown as TransactionPayAccountsState,
          transactionMeta.id,
        ),
      );

      // Skip re-encode only when nested calldata already matches the amount
      // on screen and pays the current target. Quoted tokens keep the mUSD on
      // the money account.
      const isReusable = (transaction: TransactionMeta | undefined) => {
        if (
          !transaction ||
          !doesWithdrawCalldataMatchAmount(transaction, amountHuman)
        ) {
          return false;
        }
        const transferRecipient =
          getMoneyAccountWithdrawTransferDetails(transaction).recipient;
        if (!transferRecipient) {
          return false;
        }
        const target = getMoneyAccountWithdrawTransferTarget({
          moneyAccountAddress: transaction.txParams.from as Hex,
          paymentToken,
          recipient: recipient ?? (transferRecipient as Hex),
          transaction,
        });
        return isEqualCaseInsensitive(transferRecipient, target);
      };
      const ready =
        (isReusable(fromStore) ? withFundedBatchCalldata(fromStore) : null) ??
        (isReusable(transactionMeta)
          ? withFundedBatchCalldata(transactionMeta)
          : null);

      if (ready) {
        return finalizePreparedWithdraw(ready);
      }

      const hasAmount = Boolean(
        amountHuman && new BigNumber(amountHuman).gt(0),
      );

      if (!hasAmount) {
        console.error(
          'Money Account withdraw: no committed amount, refusing to approve placeholder',
          { transactionId: transactionMeta.id, amountHuman },
        );
        return null;
      }

      const encode = () =>
        updateMoneyAccountWithdrawAmount(
          transactionMeta.id,
          amountHuman as string,
          recipient,
        );
      const isAmountStillCurrent = () =>
        getLastMoneyAccountWithdrawAmount(transactionMeta.id) === amountHuman;
      // The debounced typing update can supersede the first encode. Retry only
      // when the user has not typed a different amount since.
      let rawUpdate = await encode();
      if (!rawUpdate && isAmountStillCurrent()) {
        rawUpdate = await encode();
      }
      if (!isAmountStillCurrent()) {
        return null;
      }
      const update = asFundedWithdrawUpdate(rawUpdate);
      if (update) {
        const applied =
          applyWithdrawCalldata(fromStore, update) ??
          applyWithdrawCalldata(transactionMeta, update);
        if (applied) {
          return finalizePreparedWithdraw(applied);
        }
      }

      const fromStoreAfterEncode = readTransactionFromStore(
        dispatch,
        transactionMeta.id,
      );
      // After encode, only accept store calldata that matches the typed amount.
      // A superseded commit can leave an older funded batch in the store.
      if (isReusable(fromStoreAfterEncode)) {
        const matching = withFundedBatchCalldata(fromStoreAfterEncode);
        if (matching) {
          return finalizePreparedWithdraw(matching);
        }
      }

      console.error(
        'Money Account withdraw: amount encode did not produce a funded batch, refusing to approve placeholder',
        {
          transactionId: transactionMeta.id,
          amountHuman,
          encodeCommitted: rawUpdate !== false,
          encodeFunded: Boolean(update),
          hasStoreTransaction: Boolean(fromStore),
          hasStoreNestedCalls:
            (fromStore?.nestedTransactions?.length ?? 0) >= 2,
          hasConfirmationNestedCalls:
            (transactionMeta.nestedTransactions?.length ?? 0) >= 2,
        },
      );
      return null;
    },
    [dispatch],
  );

  return { prepareWithdrawTransaction };
}
