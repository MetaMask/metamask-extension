import { AccountWalletType, toAccountWalletId } from '@metamask/account-api';
import { KeyringTypes } from '@metamask/keyring-controller';

import type { AccountTreeWallets } from '../../../selectors/multichain-accounts/account-tree.types';
import {
  filterSyncableWallets,
  getSelectionSummary,
  getSyncSummaryCounts,
  hasSelectedHdWallet,
  isHdWallet,
  isPrivateKeyWallet,
  isSyncableWallet,
} from './utils';

const entropyWalletId = toAccountWalletId(
  AccountWalletType.Entropy,
  'entropy1',
);
const importedWalletId = toAccountWalletId(
  AccountWalletType.Keyring,
  'imported',
);
const hdKeyringWalletId = toAccountWalletId(
  AccountWalletType.Keyring,
  'hd-wallet',
);
const ledgerWalletId = toAccountWalletId(AccountWalletType.Keyring, 'ledger');
const snapWalletId = toAccountWalletId(AccountWalletType.Snap, 'snap1');

const mockWallets = {
  [entropyWalletId]: {
    id: entropyWalletId,
    type: AccountWalletType.Entropy,
    metadata: { name: 'SRP Wallet', entropy: { id: 'entropy1' } },
    groups: {},
  },
  [importedWalletId]: {
    id: importedWalletId,
    type: AccountWalletType.Keyring,
    metadata: {
      name: 'Imported',
      keyring: { type: KeyringTypes.simple },
    },
    groups: {},
  },
  [hdKeyringWalletId]: {
    id: hdKeyringWalletId,
    type: AccountWalletType.Keyring,
    metadata: {
      name: 'HD Keyring',
      keyring: { type: KeyringTypes.hd },
    },
    groups: {},
  },
  [ledgerWalletId]: {
    id: ledgerWalletId,
    type: AccountWalletType.Keyring,
    metadata: {
      name: 'Ledger',
      keyring: { type: KeyringTypes.ledger },
    },
    groups: {},
  },
  [snapWalletId]: {
    id: snapWalletId,
    type: AccountWalletType.Snap,
    metadata: { name: 'Snap', snap: { id: 'npm:example' } },
    groups: {},
  },
} as unknown as AccountTreeWallets;

describe('add-device-tab utils', () => {
  describe('isSyncableWallet', () => {
    it('returns true for entropy wallets', () => {
      expect(isSyncableWallet(mockWallets[entropyWalletId])).toBe(true);
    });

    it('returns true for imported private-key wallets', () => {
      expect(isSyncableWallet(mockWallets[importedWalletId])).toBe(true);
    });

    it('returns true for HD keyring wallets', () => {
      expect(isSyncableWallet(mockWallets[hdKeyringWalletId])).toBe(true);
    });

    it('returns false for hardware wallets', () => {
      expect(isSyncableWallet(mockWallets[ledgerWalletId])).toBe(false);
    });

    it('returns false for snap wallets', () => {
      expect(isSyncableWallet(mockWallets[snapWalletId])).toBe(false);
    });
  });

  describe('isPrivateKeyWallet', () => {
    it('returns true for imported private-key wallets', () => {
      expect(isPrivateKeyWallet(mockWallets[importedWalletId])).toBe(true);
    });

    it('returns false for entropy wallets', () => {
      expect(isPrivateKeyWallet(mockWallets[entropyWalletId])).toBe(false);
    });

    it('returns false for HD keyring wallets', () => {
      expect(isPrivateKeyWallet(mockWallets[hdKeyringWalletId])).toBe(false);
    });
  });

  describe('filterSyncableWallets', () => {
    it('keeps only entropy, HD keyring, and imported private-key wallets', () => {
      expect(filterSyncableWallets(mockWallets)).toEqual({
        [entropyWalletId]: mockWallets[entropyWalletId],
        [importedWalletId]: mockWallets[importedWalletId],
        [hdKeyringWalletId]: mockWallets[hdKeyringWalletId],
      });
    });
  });

  describe('getSyncSummaryCounts', () => {
    const entropyGroupId = `${entropyWalletId}/0` as const;
    const importedGroupId = `${importedWalletId}/0` as const;
    const hdKeyringGroupId = `${hdKeyringWalletId}/0` as const;

    const walletsWithGroups = {
      [entropyWalletId]: {
        ...mockWallets[entropyWalletId],
        groups: {
          [entropyGroupId]: {
            id: entropyGroupId,
            metadata: { name: 'Account 1' },
          },
        },
      },
      [importedWalletId]: {
        ...mockWallets[importedWalletId],
        groups: {
          [importedGroupId]: {
            id: importedGroupId,
            metadata: { name: 'Imported Account 1' },
          },
        },
      },
      [hdKeyringWalletId]: {
        ...mockWallets[hdKeyringWalletId],
        groups: {
          [hdKeyringGroupId]: {
            id: hdKeyringGroupId,
            metadata: { name: 'HD Account 1' },
          },
        },
      },
    } as unknown as AccountTreeWallets;

    it('counts entropy wallets and imported account groups separately', () => {
      expect(
        getSyncSummaryCounts(walletsWithGroups, [
          entropyGroupId,
          importedGroupId,
        ]),
      ).toEqual({
        syncedWalletCount: 1,
        syncedAccountCount: 1,
      });
    });

    it('counts HD keyring wallets as wallets', () => {
      expect(
        getSyncSummaryCounts(walletsWithGroups, [hdKeyringGroupId]),
      ).toEqual({
        syncedWalletCount: 1,
        syncedAccountCount: 0,
      });
    });

    it('counts multiple entropy wallets and one imported account', () => {
      const secondEntropyWalletId = toAccountWalletId(
        AccountWalletType.Entropy,
        'entropy2',
      );
      const secondEntropyGroupId = `${secondEntropyWalletId}/0` as const;

      const multiWalletState = {
        ...walletsWithGroups,
        [secondEntropyWalletId]: {
          id: secondEntropyWalletId,
          type: AccountWalletType.Entropy,
          metadata: { name: 'Wallet 2', entropy: { id: 'entropy2' } },
          groups: {
            [secondEntropyGroupId]: {
              id: secondEntropyGroupId,
              metadata: { name: 'Account 1' },
            },
          },
        },
      } as unknown as AccountTreeWallets;

      expect(
        getSyncSummaryCounts(multiWalletState, [
          entropyGroupId,
          secondEntropyGroupId,
          importedGroupId,
        ]),
      ).toEqual({
        syncedWalletCount: 2,
        syncedAccountCount: 1,
      });
    });
  });

  describe('isHdWallet', () => {
    it('returns true for entropy wallets', () => {
      expect(isHdWallet(mockWallets[entropyWalletId])).toBe(true);
    });

    it('returns false for HD keyring wallets', () => {
      expect(isHdWallet(mockWallets[hdKeyringWalletId])).toBe(false);
    });

    it('returns false for imported private-key wallets', () => {
      expect(isHdWallet(mockWallets[importedWalletId])).toBe(false);
    });

    it('returns false for hardware and snap wallets', () => {
      expect(isHdWallet(mockWallets[ledgerWalletId])).toBe(false);
      expect(isHdWallet(mockWallets[snapWalletId])).toBe(false);
    });
  });

  describe('getSelectionSummary', () => {
    it('uses the accounts-only key when no wallet is selected', () => {
      expect(getSelectionSummary(0, 2)).toStrictEqual({
        key: 'qrSyncSelectionSummaryAccountsOnly',
        values: [2],
      });
    });

    it('uses the one-account-only key when one account is selected and no wallet is', () => {
      expect(getSelectionSummary(0, 1)).toStrictEqual({
        key: 'qrSyncSelectionSummaryOneAccountOnly',
        values: [1],
      });
    });

    it('uses the one-wallet-one-account key when both counts are one', () => {
      expect(getSelectionSummary(1, 1)).toStrictEqual({
        key: 'qrSyncSelectionSummaryOneWalletOneAccount',
        values: [1, 1],
      });
    });

    it('uses the one-wallet key when one wallet and several accounts are selected', () => {
      expect(getSelectionSummary(1, 3)).toStrictEqual({
        key: 'qrSyncSelectionSummaryOneWallet',
        values: [1, 3],
      });
    });

    it('uses the one-account key when several wallets and one account are selected', () => {
      expect(getSelectionSummary(2, 1)).toStrictEqual({
        key: 'qrSyncSelectionSummaryOneAccount',
        values: [2, 1],
      });
    });

    it('uses the default key when several wallets and accounts are selected', () => {
      expect(getSelectionSummary(2, 3)).toStrictEqual({
        key: 'qrSyncSelectionSummary',
        values: [2, 3],
      });
    });
  });

  describe('hasSelectedHdWallet', () => {
    const entropyGroupId = `${entropyWalletId}/0` as const;
    const importedGroupId = `${importedWalletId}/0` as const;
    const hdKeyringGroupId = `${hdKeyringWalletId}/0` as const;

    it('returns false when selection is empty', () => {
      expect(hasSelectedHdWallet(mockWallets, [])).toBe(false);
    });

    it('returns false when only private-key accounts are selected', () => {
      expect(hasSelectedHdWallet(mockWallets, [importedGroupId])).toBe(false);
    });

    it('returns true when an entropy wallet group is selected', () => {
      expect(
        hasSelectedHdWallet(mockWallets, [importedGroupId, entropyGroupId]),
      ).toBe(true);
    });

    it('returns false when only an HD keyring wallet group is selected', () => {
      expect(hasSelectedHdWallet(mockWallets, [hdKeyringGroupId])).toBe(false);
    });
  });
});
