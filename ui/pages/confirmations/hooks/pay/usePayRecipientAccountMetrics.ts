import type { TransactionMeta } from '@metamask/transaction-controller';
import { TransactionType } from '@metamask/transaction-controller';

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

const PERPS_DEPOSIT_TRANSACTION_TYPES = [
  TransactionType.perpsDeposit,
  TransactionType.perpsLighterDeposit,
  TransactionType.perpsDepositAndOrder,
  TransactionType.perpsLighterDepositAndOrder,
];

const PREDICT_DEPOSIT_TRANSACTION_TYPES = [
  TransactionType.predictDeposit,
  TransactionType.predictDepositAndOrder,
];

const MONEY_ACCOUNT_DEPOSIT_TRANSACTION_TYPES = [
  TransactionType.moneyAccountDeposit,
  TransactionType.membershipSubscription,
];

const RECIPIENT_SUB_ACCOUNT_TRANSACTION_TYPES = [
  TransactionType.perpsDeposit,
  TransactionType.perpsLighterDeposit,
  TransactionType.predictDeposit,
];

const MONEY_ACCOUNT_WITHDRAW_TRANSACTION_TYPES = [
  TransactionType.moneyAccountWithdraw,
];

function getRecipientSectionId(
  transactionMeta: TransactionMeta | undefined,
  payWithSection: string,
): string {
  if (isPostQuoteWithdrawTransaction(transactionMeta)) {
    return payWithSection;
  }

  if (hasTransactionType(transactionMeta, PERPS_DEPOSIT_TRANSACTION_TYPES)) {
    return 'perps';
  }

  if (hasTransactionType(transactionMeta, PREDICT_DEPOSIT_TRANSACTION_TYPES)) {
    return 'predict';
  }

  if (
    hasTransactionType(transactionMeta, MONEY_ACCOUNT_DEPOSIT_TRANSACTION_TYPES)
  ) {
    return 'money-account';
  }

  return payWithSection;
}

/**
 * Tracks the recipient payment section and recipient account switches for MM Pay
 * analytics.
 *
 * @param payWithSection - Normalized pay-with section identifier.
 * @param hasPayToken - Whether a pay token has been selected yet.
 * @returns The presented section, current section, and recipient switch count.
 */
export function usePayRecipientAccountMetrics(
  payWithSection: string,
  hasPayToken: boolean,
): SectionTrackingResult<string> {
  const { currentConfirmation } = useConfirmContext<TransactionMeta>();
  const transactionId = currentConfirmation?.id ?? '';
  const accountOverride = useTransactionAccountOverride();

  const currentSection = getRecipientSectionId(
    currentConfirmation,
    payWithSection,
  );

  const isMoneyAccountWithdraw = hasTransactionType(
    currentConfirmation,
    MONEY_ACCOUNT_WITHDRAW_TRANSACTION_TYPES,
  );
  const isRecipientSubAccountFlow = hasTransactionType(
    currentConfirmation,
    RECIPIENT_SUB_ACCOUNT_TRANSACTION_TYPES,
  );

  let recipientAccount: string | undefined;
  if (isMoneyAccountWithdraw) {
    recipientAccount = accountOverride;
  } else if (isRecipientSubAccountFlow) {
    recipientAccount = currentConfirmation?.txParams?.from;
  }

  const isRecipientAccountReady =
    !isMoneyAccountWithdraw || Boolean(accountOverride);

  const switchKey = recipientAccount
    ? `${currentSection}:${recipientAccount.toLowerCase()}`
    : currentSection;

  return useSectionTracking(
    currentSection,
    hasPayToken && isRecipientAccountReady,
    switchKey,
    transactionId,
  );
}
