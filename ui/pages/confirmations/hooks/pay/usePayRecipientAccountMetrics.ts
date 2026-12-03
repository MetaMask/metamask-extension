import {
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import {
  hasTransactionType,
  isPostQuoteWithdrawTransaction,
} from '../../../../../shared/lib/transactions.utils';
import { useConfirmContext } from '../../context/confirm';
import { useTransactionAccountOverride } from '../transactions/useTransactionAccountOverride';
import {
  useSectionTracking,
  type SectionTrackingResult,
} from './useSectionTracking';

const RECIPIENT_SECTIONS: Partial<Record<TransactionType, string>> = {
  [TransactionType.perpsDeposit]: 'perps',
  [TransactionType.perpsLighterDeposit]: 'perps',
  [TransactionType.perpsDepositAndOrder]: 'perps',
  [TransactionType.perpsLighterDepositAndOrder]: 'perps',
  [TransactionType.predictDeposit]: 'predict',
  [TransactionType.predictDepositAndOrder]: 'predict',
  [TransactionType.moneyAccountDeposit]: 'money-account',
  [TransactionType.membershipSubscription]: 'money-account',
};
const SUB_ACCOUNT_TYPES = [
  TransactionType.perpsDeposit,
  TransactionType.perpsLighterDeposit,
  TransactionType.predictDeposit,
];

function getRecipientSectionId(
  tx: TransactionMeta | undefined,
  payWith: string,
): string {
  if (isPostQuoteWithdrawTransaction(tx)) {
    return payWith;
  }
  const direct = tx?.type && RECIPIENT_SECTIONS[tx.type];
  if (direct) {
    return direct;
  }
  const nested = tx?.nestedTransactions?.find(
    (item) => item.type && RECIPIENT_SECTIONS[item.type],
  );
  return (nested?.type && RECIPIENT_SECTIONS[nested.type]) ?? payWith;
}

export function usePayRecipientAccountMetrics(
  payWithSection: string,
  hasPayToken: boolean,
): SectionTrackingResult<string> {
  const { currentConfirmation: tx } = useConfirmContext<TransactionMeta>();
  const accountOverride = useTransactionAccountOverride();
  const currentSection = getRecipientSectionId(tx, payWithSection);
  const isWithdraw = hasTransactionType(tx, [
    TransactionType.moneyAccountWithdraw,
  ]);
  let recipientAccount: string | undefined;
  if (isWithdraw) {
    recipientAccount = accountOverride;
  } else if (hasTransactionType(tx, SUB_ACCOUNT_TYPES)) {
    recipientAccount = tx?.txParams?.from;
  }
  const switchKey = recipientAccount
    ? `${currentSection}:${recipientAccount.toLowerCase()}`
    : currentSection;
  return useSectionTracking(
    currentSection,
    hasPayToken && (!isWithdraw || Boolean(accountOverride)),
    switchKey,
    tx?.id ?? '',
  );
}
