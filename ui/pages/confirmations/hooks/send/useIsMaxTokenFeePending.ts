import {
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import { useSelector } from 'react-redux';
import { selectMaxValueModeForTransaction } from '../../../../ducks/send-max-value/send-max-value';
import type { MetaMaskReduxState } from '../../../../store/store';
import { useConfirmContext } from '../../context/confirm';

/**
 * Whether a max ERC-20 send is still waiting for `useMaxTokenFeeRefresher` to
 * settle the final amount. While pending, the confirmation hides the amount
 * and alerts and blocks confirm so the user never sees the amount change.
 *
 * @returns True while the max token amount is not final yet.
 */
export function useIsMaxTokenFeePending(): boolean {
  const { currentConfirmation: transactionMeta, maxTokenFee } =
    useConfirmContext<TransactionMeta>();
  const transactionId = transactionMeta?.id;

  const isMaxValueMode = useSelector((state: MetaMaskReduxState) =>
    selectMaxValueModeForTransaction(state, transactionId),
  );

  return (
    isMaxValueMode &&
    transactionMeta?.type === TransactionType.tokenMethodTransfer &&
    !maxTokenFee?.isSettled
  );
}
