import { useSyncExternalStore } from 'react';
import {
  getLastMoneyAccountWithdrawAmount,
  getRejectedMoneyAccountWithdrawAmount,
  subscribeLastMoneyAccountWithdrawAmount,
} from '../../../../store/controller-actions/transaction-pay-controller';

/**
 * Last human-readable withdraw amount recorded for this confirmation.
 * Reactive so the footer can enable Send without waiting on TPC required
 * tokens or quote totals.
 *
 * @param transactionId - Id of the Money Account withdrawal transaction.
 * @returns The last amount, if any update has been recorded.
 */
export function useLastMoneyAccountWithdrawAmount(
  transactionId: string,
): string | undefined {
  return useSyncExternalStore(subscribeLastMoneyAccountWithdrawAmount, () =>
    getLastMoneyAccountWithdrawAmount(transactionId),
  );
}

/**
 * Last withdraw amount the background refused because the vaults cannot cover
 * it.
 *
 * @param transactionId - Id of the Money Account withdrawal transaction.
 * @returns The refused amount, if the latest attempt was refused.
 */
export function useRejectedMoneyAccountWithdrawAmount(
  transactionId: string,
): string | undefined {
  return useSyncExternalStore(subscribeLastMoneyAccountWithdrawAmount, () =>
    getRejectedMoneyAccountWithdrawAmount(transactionId),
  );
}
