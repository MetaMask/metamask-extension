import { useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { TransactionMeta } from '@metamask/transaction-controller';
import type { CaipChainId } from '@metamask/utils';
import { useSelector } from 'react-redux';
import { ORIGIN_METAMASK } from '../../../../shared/constants/app';
import { getSelectedInternalAccount } from '../../../../shared/lib/selectors/accounts';
import { getInternalAccountByAddress } from '../../../selectors/accounts';
import { useMessenger } from '../../../hooks/useMessenger';
import type { ConfirmationMessenger } from '../confirmation-messenger';
import { useConfirmContext } from '../context/confirm';

const REFRESH_INTERVAL_MS = 10_000;

/**
 * Keeps the native balance of a confirmation's `from` account fresh while the
 * confirmation is open, but only when that account is not the selected one.
 * AssetsController tracks balances for the selected account, so a dapp request
 * from another account would otherwise show no balance. MetaMask-initiated
 * transactions are skipped.
 */
export function useRefreshNonSelectedFromBalance() {
  const { currentConfirmation } = useConfirmContext<TransactionMeta>();
  const from = currentConfirmation?.txParams?.from;
  const chainId = currentConfirmation?.chainId;
  const isDappOrigin = currentConfirmation?.origin !== ORIGIN_METAMASK;
  const messenger = useMessenger<ConfirmationMessenger>();

  const selectedAccount = useSelector(getSelectedInternalAccount);
  const fromAccount = useSelector((state) =>
    getInternalAccountByAddress(state, from ?? ''),
  );

  const isNonSelectedFrom =
    isDappOrigin &&
    Boolean(fromAccount) &&
    fromAccount?.id !== selectedAccount?.id;

  const onRefresh = useCallback(async () => {
    if (!fromAccount || !chainId) {
      return null;
    }
    const caipChainId = `eip155:${parseInt(chainId, 16)}` as CaipChainId;
    await messenger.call('AssetsController:getAssets', [fromAccount], {
      chainIds: [caipChainId],
      forceUpdate: true,
      dataTypes: ['balance'],
    });
    return null;
  }, [messenger, fromAccount, chainId]);

  useQuery({
    queryKey: ['nonSelectedFromBalance', fromAccount?.id, chainId],
    queryFn: onRefresh,
    enabled: isNonSelectedFrom && Boolean(chainId),
    refetchInterval: REFRESH_INTERVAL_MS,
    refetchIntervalInBackground: false,
  });
}
