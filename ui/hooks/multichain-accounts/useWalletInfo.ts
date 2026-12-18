import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { AccountWalletId } from '@metamask/account-api';
import { AccountGroupObject } from '@metamask/account-tree-controller';
import { useHdKeyringsWithSnapAccounts } from '../multi-srp/useHdKeyringsWithSnapAccounts';
import { getMultichainAccountsByWalletId } from '../../selectors/multichain-accounts/account-tree';
import { MultichainAccountsState } from '../../selectors/multichain-accounts/account-tree.types';
import {
  getIsPrimarySeedPhraseBackedUp,
  getSrpBackupStatus,
} from '../../ducks/metamask/metamask';
import { stripWalletTypePrefixFromWalletId } from './utils';

/**
 * Hook that provides comprehensive wallet information including accounts, keyring ID and backup status.
 *
 * @param walletId - ID of a wallet.
 * @returns Object containing multichain accounts, keyringId and isSRPBackedUp.
 */
export const useWalletInfo = (walletId: AccountWalletId) => {
  const hdKeyringsWithSnapAccounts = useHdKeyringsWithSnapAccounts();
  const globalSRPBackedUp = useSelector(getIsPrimarySeedPhraseBackedUp);
  const srpBackupStatus = useSelector(getSrpBackupStatus);
  const rawMultichainAccounts = useSelector((state: MultichainAccountsState) =>
    getMultichainAccountsByWalletId(state, walletId),
  );
  const multichainAccounts: AccountGroupObject[] = Object.values(
    rawMultichainAccounts ?? {},
  );

  return useMemo(() => {
    if (Object.entries(multichainAccounts || {}).length === 0) {
      return {
        multichainAccounts,
        keyringId: undefined,
      };
    }

    // Find which HD keyring this wallet belongs to using the first account
    const keyringIndex = hdKeyringsWithSnapAccounts.findIndex(
      (keyring) =>
        keyring.metadata.id === stripWalletTypePrefixFromWalletId(walletId),
    );

    if (keyringIndex === -1) {
      return {
        multichainAccounts,
        keyringId: undefined,
      };
    }

    const keyring = hdKeyringsWithSnapAccounts[keyringIndex];
    const keyringId = keyring?.metadata.id ?? undefined;

    const srpIndex = keyringIndex + 1;

    let isSRPBackedUp: boolean | undefined;
    if (keyringId && typeof srpBackupStatus[keyringId] === 'boolean') {
      isSRPBackedUp = srpBackupStatus[keyringId];
    } else if (srpIndex === 1) {
      isSRPBackedUp = globalSRPBackedUp;
    } else {
      // Pre-existing secondary SRPs not present in srpBackupStatus default to backed up.
      isSRPBackedUp = true;
    }

    return {
      multichainAccounts,
      keyringId,
      isSRPBackedUp,
    };
  }, [
    multichainAccounts,
    hdKeyringsWithSnapAccounts,
    globalSRPBackedUp,
    srpBackupStatus,
    walletId,
  ]);
};
