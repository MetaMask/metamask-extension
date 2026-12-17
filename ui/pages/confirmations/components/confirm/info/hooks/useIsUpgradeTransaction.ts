import {
  getPQRegistrationInfo,
  isPQDelegator,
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
      isUpgrade &&
      (!data || data === '0x' || Boolean(getPQRegistrationInfo(data))),
  };
}

/**
 * EXPERIMENTAL. Whether the transaction upgrades to the PQ Lean DeleGator,
 * whether it registers a post-quantum key and disables the account's ECDSA
 * authority, and the type of the keyring holding the key.
 *
 * @returns Post-quantum upgrade state.
 */
export function usePQUpgradeTransaction() {
  const authorizationAddress = useTransactionAuthorizationAddress();
  const { currentConfirmation } = useConfirmContext<TransactionMeta>();
  const { chainId, txParams } = currentConfirmation ?? {};
  const data = txParams?.data;

  const isPQUpgrade = Boolean(
    chainId && isPQDelegator(chainId, authorizationAddress),
  );

  const registration = isPQUpgrade ? getPQRegistrationInfo(data) : undefined;

  return {
    isPQDisableECDSA: Boolean(registration?.disableECDSA),
    isPQKeyRegistration: Boolean(registration),
    isPQUpgrade,
    pqKeyringType: registration?.keyringType,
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
