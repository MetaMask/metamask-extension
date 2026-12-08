import {
  getPQ7702DelegatorAddress,
  getPQ7702MigratorAddress,
  getPQ7702RegisterKeyKeyringType,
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
 * or to the PQ ECDSA migrator which also disables the account's ECDSA
 * authority, whether it registers a post-quantum key, and the type of the
 * keyring holding the key.
 *
 * @returns Post-quantum upgrade state.
 */
export function usePQUpgradeTransaction() {
  const authorizationAddress = useTransactionAuthorizationAddress();
  const { currentConfirmation } = useConfirmContext<TransactionMeta>();
  const { chainId, txParams } = currentConfirmation ?? {};
  const data = txParams?.data;

  const isPQUpgrade = Boolean(
    chainId &&
    authorizationAddress &&
    [
      getPQ7702DelegatorAddress(chainId),
      getPQ7702MigratorAddress(chainId),
    ].some(
      (address) =>
        address?.toLowerCase() === authorizationAddress.toLowerCase(),
    ),
  );

  return {
    isPQDisableECDSA: isPQUpgrade && isPQ7702DisableECDSAData(data),
    isPQKeyRegistration: isPQUpgrade && isPQ7702RegisterKeyData(data),
    isPQUpgrade,
    pqKeyringType: isPQUpgrade
      ? getPQ7702RegisterKeyKeyringType(data)
      : undefined,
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
