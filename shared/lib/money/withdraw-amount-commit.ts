import { MUSD_TOKEN_ADDRESS_BY_CHAIN } from '@metamask/money-account-utils';
import {
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import type { TransactionPaymentToken } from '@metamask/transaction-pay-controller';
import type { Hex } from '@metamask/utils';
import { isEqualCaseInsensitive } from '../string-utils';
import { parseStandardTokenTransactionData } from '../transaction.utils';
import { decodePaymentTokenAssetId } from '../transaction/pay-token';
import { getMoneyAccountFlow, MoneyAccountFlow } from './money-account-flow';

/**
 * Encoded nested withdraw + transfer calldata returned by a Money Account
 * amount commit. Shared across the background encoder and the UI confirm
 * bridge so the contract cannot drift.
 */
export type MoneyAccountWithdrawAmountUpdate = {
  transactionData?: Hex;
  transferData: Hex;
  withdrawData: Hex;
};

/**
 * Whether a Money Account withdrawal pays the recipient directly (same-chain
 * mUSD or no receive token selected) instead of bridging through Pay.
 *
 * @param options - Options bag.
 * @param options.paymentToken - Selected Pay receive token, if any.
 * @param options.paymentToken.address - Token contract address.
 * @param options.paymentToken.chainId - Hex chain ID.
 * @param options.transaction - The withdrawal transaction.
 * @returns `true` for a direct mUSD transfer, `false` when Pay must bridge.
 */
export function isDirectMoneyAccountWithdraw({
  paymentToken,
  transaction,
}: {
  paymentToken?: { address: Hex; chainId: Hex };
  transaction: TransactionMeta | undefined;
}): boolean {
  if (!paymentToken) {
    return true;
  }

  const musdAddress =
    transaction?.nestedTransactions?.[1]?.to ??
    (transaction?.chainId
      ? MUSD_TOKEN_ADDRESS_BY_CHAIN[transaction.chainId]
      : undefined);

  return (
    paymentToken.chainId.toLowerCase() ===
      transaction?.chainId?.toLowerCase() &&
    paymentToken.address.toLowerCase() === musdAddress?.toLowerCase()
  );
}

/**
 * Whether a Money Account withdrawal requires an executable Pay bridge quote.
 * Direct same-chain mUSD transfers do not need a quote; any other selected
 * receive token or chain must bridge through Pay.
 *
 * @param options - Options bag.
 * @param options.paymentToken - Selected Pay receive token, if any.
 * @param options.transaction - The withdrawal transaction.
 * @returns `true` when the withdrawal requires an executable Pay quote.
 */
export function isQuotedMoneyAccountWithdraw({
  paymentToken,
  transaction,
}: {
  paymentToken?: Pick<TransactionPaymentToken, 'assetId'>;
  transaction: TransactionMeta | undefined;
}): boolean {
  if (getMoneyAccountFlow(transaction) !== MoneyAccountFlow.Withdraw) {
    return false;
  }

  if (!paymentToken?.assetId) {
    return false;
  }

  const evmToken = decodePaymentTokenAssetId(paymentToken);
  if (!evmToken) {
    return true;
  }

  return !isDirectMoneyAccountWithdraw({
    paymentToken: evmToken,
    transaction,
  });
}

/**
 * Whether a Money Account withdrawal batch transfers the redeemed mUSD back to
 * `txParams.from` (a self-transfer). Quoted withdrawals intentionally use that
 * target so Pay bridges the mUSD; publishing the batch without Pay strands the
 * funds outside the vault.
 *
 * @param transaction - The withdrawal transaction to inspect.
 * @returns `true` when the nested ERC-20 transfer pays `txParams.from`.
 */
export function isSelfTransferMoneyAccountWithdraw(
  transaction: TransactionMeta | undefined,
): boolean {
  if (getMoneyAccountFlow(transaction) !== MoneyAccountFlow.Withdraw) {
    return false;
  }

  const from = transaction?.txParams?.from;
  if (!from) {
    return false;
  }

  const transfer =
    transaction.nestedTransactions?.find(
      (nested) => nested.type === TransactionType.tokenMethodTransfer,
    ) ?? transaction.nestedTransactions?.[1];
  if (!transfer?.data) {
    return false;
  }

  const parsed = parseStandardTokenTransactionData(transfer.data);
  if (parsed?.name !== 'transfer') {
    return false;
  }

  const recipient = parsed.args?._to ?? parsed.args?.to ?? parsed.args?.[0];
  return (
    typeof recipient === 'string' && isEqualCaseInsensitive(recipient, from)
  );
}

/**
 * Picks who the nested mUSD transfer of a withdrawal pays. Same-chain mUSD is
 * not quoted, so it pays the recipient directly. Any other receive token is
 * quoted and bridged from the money account, so the mUSD stays there and Pay
 * delivers the output to the recipient.
 *
 * @param options - Options bag.
 * @param options.moneyAccountAddress - Money account that sends the batch.
 * @param options.paymentToken - Selected Pay receive token, if any.
 * @param options.recipient - Account that receives the withdrawal.
 * @param options.transaction - The withdrawal transaction.
 * @param options.paymentToken.address
 * @param options.paymentToken.chainId
 * @returns The address the nested mUSD transfer pays.
 */
export function getMoneyAccountWithdrawTransferTarget({
  moneyAccountAddress,
  paymentToken,
  recipient,
  transaction,
}: {
  moneyAccountAddress: Hex;
  paymentToken?: { address: Hex; chainId: Hex };
  recipient: Hex;
  transaction: TransactionMeta;
}): Hex {
  return isDirectMoneyAccountWithdraw({ paymentToken, transaction })
    ? recipient
    : moneyAccountAddress;
}
