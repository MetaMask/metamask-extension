import { AccountWalletType, type AccountGroupId } from '@metamask/account-api';
import type { AccountWalletObject } from '@metamask/account-tree-controller';
import { KeyringTypes } from '@metamask/keyring-controller';

import type { AccountTreeWallets } from '../../../selectors/multichain-accounts/account-tree.types';
import { extractWalletIdFromGroupId } from '../../../selectors/multichain-accounts/utils';
import type { AddDeviceSyncRequest } from './types';

/**
 * Whether a wallet can be synced to MetaMask Mobile via QR sync.
 * @param wallet
 */
export function isSyncableWallet(wallet: AccountWalletObject): boolean {
  if (wallet.type === AccountWalletType.Entropy) {
    return true;
  }

  if (wallet.type !== AccountWalletType.Keyring) {
    return false;
  }

  const keyringType = wallet.metadata.keyring.type;

  return keyringType === KeyringTypes.hd || keyringType === KeyringTypes.simple;
}

/**
 * Whether a wallet holds imported private-key accounts.
 *
 * QR sync can only send a whole wallet group (HD/SRP) or an individual
 * imported private-key account. Accounts inside any other wallet cannot be
 * selected one by one, so only private-key wallets are individually selectable.
 * @param wallet
 */
export function isPrivateKeyWallet(wallet: AccountWalletObject): boolean {
  return (
    wallet.type === AccountWalletType.Keyring &&
    wallet.metadata.keyring.type === KeyringTypes.simple
  );
}

/**
 * Returns only wallets that can be synced (HD/SRP and imported private-key wallets).
 * @param wallets
 */
export function filterSyncableWallets(
  wallets: AccountTreeWallets,
): AccountTreeWallets {
  return Object.fromEntries(
    Object.entries(wallets).filter(([, wallet]) => isSyncableWallet(wallet)),
  ) as AccountTreeWallets;
}

/**
 * Derives success-screen counts from the selected account groups.
 * Entropy and HD keyring wallets contribute to `syncedWalletCount`; imported
 * private-key account groups contribute to `syncedAccountCount`.
 *
 * @param wallets - Syncable wallets shown in the wallet picker.
 * @param selectedAccountGroupIds - Selected account group IDs.
 */
export function getSyncSummaryCounts(
  wallets: AccountTreeWallets,
  selectedAccountGroupIds: AccountGroupId[],
): Pick<AddDeviceSyncRequest, 'syncedAccountCount' | 'syncedWalletCount'> {
  const selectedWalletIds = [
    ...new Set(
      selectedAccountGroupIds.map((accountGroupId) =>
        extractWalletIdFromGroupId(accountGroupId),
      ),
    ),
  ];

  let syncedWalletCount = 0;
  let syncedAccountCount = 0;

  for (const walletId of selectedWalletIds) {
    const wallet = wallets[walletId];
    if (!wallet) {
      continue;
    }

    const selectedGroupCount = selectedAccountGroupIds.filter(
      (accountGroupId) =>
        extractWalletIdFromGroupId(accountGroupId) === walletId,
    ).length;

    if (selectedGroupCount === 0) {
      continue;
    }

    if (wallet.type === AccountWalletType.Entropy) {
      syncedWalletCount += 1;
      continue;
    }

    if (wallet.type === AccountWalletType.Keyring) {
      const keyringType = wallet.metadata.keyring.type;

      if (keyringType === KeyringTypes.hd) {
        syncedWalletCount += 1;
      } else if (keyringType === KeyringTypes.simple) {
        syncedAccountCount += selectedGroupCount;
      }
    }
  }

  return { syncedWalletCount, syncedAccountCount };
}

/**
 * Whether a wallet is an HD/SRP wallet exported as a mnemonic payload.
 * Only Entropy wallets are exported as `mnemonic` by AccountTreeController.
 *
 * @param wallet - Account tree wallet to check.
 */
export function isHdWallet(wallet: AccountWalletObject): boolean {
  return wallet.type === AccountWalletType.Entropy;
}

/**
 * Picks the selection summary message key and its values.
 * The wallet count is left out when no HD/SRP wallet is selected.
 *
 * @param selectedWalletCount - Number of selected HD/SRP wallets.
 * @param selectedAccountGroupCount - Number of selected account groups.
 */
export function getSelectionSummary(
  selectedWalletCount: number,
  selectedAccountGroupCount: number,
): { key: string; values: number[] } {
  if (selectedWalletCount === 0) {
    return {
      key:
        selectedAccountGroupCount === 1
          ? 'qrSyncSelectionSummaryOneAccountOnly'
          : 'qrSyncSelectionSummaryAccountsOnly',
      values: [selectedAccountGroupCount],
    };
  }

  const values = [selectedWalletCount, selectedAccountGroupCount];

  if (selectedWalletCount === 1 && selectedAccountGroupCount === 1) {
    return { key: 'qrSyncSelectionSummaryOneWalletOneAccount', values };
  }
  if (selectedWalletCount === 1) {
    return { key: 'qrSyncSelectionSummaryOneWallet', values };
  }
  if (selectedAccountGroupCount === 1) {
    return { key: 'qrSyncSelectionSummaryOneAccount', values };
  }
  return { key: 'qrSyncSelectionSummary', values };
}

/**
 * Whether the selected account groups include at least one HD/SRP wallet.
 *
 * @param wallets - Syncable wallets shown in the wallet picker.
 * @param selectedAccountGroupIds - Selected account group IDs.
 */
export function hasSelectedHdWallet(
  wallets: AccountTreeWallets,
  selectedAccountGroupIds: AccountGroupId[],
): boolean {
  return selectedAccountGroupIds.some((accountGroupId) => {
    const walletId = extractWalletIdFromGroupId(accountGroupId);
    const wallet = wallets[walletId];
    return Boolean(wallet && isHdWallet(wallet));
  });
}
