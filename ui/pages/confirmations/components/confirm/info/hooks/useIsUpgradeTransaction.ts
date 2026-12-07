import {
  getPQ7702DelegatorAddress,
  isPQ7702DisableECDSAData,
  isPQ7702RegisterKeyData,
  TransactionMeta,
} from '@metamask/transaction-controller';
import { Hex } from '@metamask/utils';
import { useConfirmContext } from '../../../../context/confirm';
import { EIP_7702_REVOKE_ADDRESS } from '../../../../hooks/useEIP7702Account';

export function useIsUpgradeTransaction() {
  const authorizationAddress = useTransactionAuthorizationAddress();
  const { currentConfirmation } = useConfirmContext<TransactionMeta>();
  const { txParams } = currentConfirmation ?? { txParams: {} };
  const { data } = txParams ?? {};
  const isUpgrade =
    Boolean(authorizationAddress) &&
    authorizationAddress !== EIP_7702_REVOKE_ADDRESS;
  return {
    isUpgrade,
    isUpgradeOnly:
      isUpgrade && (!data || data === '0x' || isPQ7702RegisterKeyData(data)),
  };
}

/**
 * EXPERIMENTAL. Whether the transaction upgrades to the PQ EIP-7702 DeleGator,
 * whether it also registers the account's post-quantum key, and whether it
 * also permanently disables the account's ECDSA authority (EIP-7851).
 *
 * @returns Post-quantum upgrade state.
 */
export function usePQUpgradeTransaction() {
  const authorizationAddress = useTransactionAuthorizationAddress();
  const { currentConfirmation } = useConfirmContext<TransactionMeta>();
  const { chainId, txParams } = currentConfirmation ?? {};
  const delegatorAddress = chainId
    ? getPQ7702DelegatorAddress(chainId)
    : undefined;

  const isPQUpgrade =
    Boolean(delegatorAddress) &&
    authorizationAddress?.toLowerCase() === delegatorAddress?.toLowerCase();

  return {
    isPQDisableECDSA: isPQUpgrade && isPQ7702DisableECDSAData(txParams?.data),
    isPQKeyRegistration: isPQUpgrade && isPQ7702RegisterKeyData(txParams?.data),
    isPQUpgrade,
  };
}

export function useIsDowngradeTransaction(): boolean {
  const authorizationAddress = useTransactionAuthorizationAddress();

  return (
    Boolean(authorizationAddress) &&
    authorizationAddress === EIP_7702_REVOKE_ADDRESS
  );
}

function useTransactionAuthorizationAddress(): Hex | undefined {
  const { currentConfirmation } = useConfirmContext<TransactionMeta>();
  const { txParams } = currentConfirmation ?? {};
  const { authorizationList } = txParams ?? {};
  const authorization = authorizationList?.[0];

  return authorization?.address;
}
