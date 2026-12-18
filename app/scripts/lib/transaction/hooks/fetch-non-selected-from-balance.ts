import type { TransactionMeta } from '@metamask/transaction-controller';
import type { CaipChainId } from '@metamask/utils';
import { ORIGIN_METAMASK } from '../../../../../shared/constants/app';
import type { TransactionControllerInitMessenger } from '../../../wallet-init/messengers/transaction-controller-messenger';

/**
 * Fetches the native balance of a transaction's `from` account when it is not
 * part of the selected account group. AssetsController only tracks balances
 * for the selected group, so a dapp request from another account would
 * otherwise have no balance for the confirmation to check. Not awaited, so it
 * does not delay approval.
 *
 * @param request - The hook messenger and the transaction being added.
 * @param request.messenger - The transaction controller init messenger.
 * @param request.transactionMeta - The transaction being added.
 */
export function fetchBalanceForNonSelectedFrom({
  messenger,
  transactionMeta,
}: {
  messenger: TransactionControllerInitMessenger;
  transactionMeta: TransactionMeta;
}) {
  if (transactionMeta.origin === ORIGIN_METAMASK) {
    return;
  }

  const from = transactionMeta.txParams?.from?.toLowerCase();
  if (!from) {
    return;
  }

  const selectedAccounts =
    messenger.call(
      'AccountTreeController:getAccountsFromSelectedAccountGroup',
    ) ?? [];
  if (
    selectedAccounts.some((account) => account.address.toLowerCase() === from)
  ) {
    return;
  }

  const accounts =
    messenger.call('AccountsController:getState')?.internalAccounts?.accounts ??
    {};
  const account = Object.values(accounts).find(
    (internalAccount) => internalAccount.address.toLowerCase() === from,
  );
  if (!account) {
    return;
  }

  const caipChainId =
    `eip155:${parseInt(transactionMeta.chainId, 16)}` as CaipChainId;

  messenger
    .call('AssetsController:getAssets', [account], {
      chainIds: [caipChainId],
      forceUpdate: true,
      dataTypes: ['balance'],
    })
    .catch(() => undefined);
}
