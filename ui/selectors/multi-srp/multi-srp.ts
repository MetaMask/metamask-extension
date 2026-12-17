import { createSelector } from 'reselect';
import { AccountWalletType, type AccountWalletId } from '@metamask/account-api';
import { isEvmAccountType } from '@metamask/keyring-api';
import { SnapId } from '@metamask/snaps-sdk';
import { InternalAccount } from '@metamask/keyring-internal-api';
import { KeyringObject } from '@metamask/keyring-controller';
import {
  getSelectedAccountTokensAcrossChains,
  getCrossChainMetaMaskCachedBalances,
  getMetaMaskHdKeyrings,
  getInternalAccounts,
} from '..';
import {
  getIsPrimarySeedPhraseBackedUp,
  getSrpBackupStatus,
} from '../../ducks/metamask/metamask';
import { getMultichainAggregatedBalance } from '../assets';
import { isMultichainWalletSnap } from '../../../shared/lib/accounts/snaps';
import { isEqualCaseInsensitive } from '../../../shared/lib/string-utils';
import { isSnapPreinstalled } from '../../../shared/lib/snaps/snaps';

type AccountsByChainId = {
  [chainId: string]: {
    [address: string]: string;
  };
};

type TokensByChainId = {
  [chainId: string]: {
    balance: string;
  }[];
};

const isPrimaryHdAndFirstPartySnapAccount = createSelector(
  (_state, account) => account,
  getMetaMaskHdKeyrings,
  (account, hdKeyrings: KeyringObject[]) => {
    const [primaryKeyring] = hdKeyrings;

    // There are no keyrings during onboarding.
    if (!primaryKeyring) {
      return false;
    }

    if (
      primaryKeyring.accounts.find((address: string) =>
        isEqualCaseInsensitive(account.address, address),
      )
    ) {
      return true;
    }

    if (
      account.metadata.snap &&
      isMultichainWalletSnap(account.metadata.snap.id as SnapId) &&
      account.options?.entropySource === primaryKeyring.metadata.id
    ) {
      return true;
    }

    return false;
  },
);

export const getShouldShowSeedPhraseReminder = createSelector(
  (state) => state,
  (_state, account) => account,
  getSelectedAccountTokensAcrossChains,
  getCrossChainMetaMaskCachedBalances,
  (state, account) => getMultichainAggregatedBalance(state, account),
  (state, account) => isPrimaryHdAndFirstPartySnapAccount(state, account),
  (
    state,
    account: InternalAccount,
    tokens: TokensByChainId,
    crossChainBalances: AccountsByChainId,
    aggregatedBalance,
    isAccountAPrimaryHdOrFirstPartySnapAccount,
  ) => {
    const { seedPhraseBackedUp, dismissSeedBackUpReminder } = state.metamask;

    // If there is no account, we don't need to show the seed phrase reminder
    // or if the account is not a primary HD or first party snap account
    // It is assumed that imported srp accounts are backed up
    if (!account || !isAccountAPrimaryHdOrFirstPartySnapAccount) {
      return false;
    }

    let hasBalance = false;

    if (isEvmAccountType(account.type)) {
      hasBalance =
        Object.values(tokens).some((chains) => {
          return chains.some(
            (chain) => chain.balance && parseInt(chain.balance, 16) > 0,
          );
        }) ||
        Object.values(crossChainBalances).some((chain) => {
          return (
            chain?.[account.address as keyof typeof chain] &&
            parseInt(chain?.[account.address as keyof typeof chain], 16) > 0
          );
        });
    } else {
      hasBalance = aggregatedBalance > 0;
    }

    const showMessage =
      seedPhraseBackedUp === false &&
      hasBalance &&
      dismissSeedBackUpReminder === false;

    return showMessage;
  },
);

export const getSnapAccountsByKeyringId = createSelector(
  getInternalAccounts,
  (_state, keyringId) => keyringId,
  (accounts, keyringId) => {
    return accounts.filter(
      (account: InternalAccount) =>
        account.metadata.snap &&
        isSnapPreinstalled(account.metadata.snap.id as SnapId) &&
        account.options?.entropySource === keyringId,
    );
  },
);

export type UnbackedUpWallet = {
  walletId: AccountWalletId;
  keyringId: string;
  walletName: string;
  isPrimary: boolean;
};

/**
 * Resolves whether a specific HD keyring (SRP) is backed up.
 * - Explicit entries in `srpBackupStatus` take precedence.
 * - Primary SRP (index 0) falls back to `getIsPrimarySeedPhraseBackedUp`.
 * - Pre-existing secondary SRPs not in `srpBackupStatus` default to `true`.
 *
 * @param state - Redux state.
 * @param keyringId - HD keyring ID (entropy source).
 * @returns `true` if the SRP is backed up, `false` otherwise.
 */
export const getIsSrpBackedUp = (
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  state: any,
  keyringId?: string,
): boolean => {
  const srpBackupStatus: Record<string, boolean> = getSrpBackupStatus(state);
  const hdKeyrings: KeyringObject[] = getMetaMaskHdKeyrings(state);

  if (!keyringId) {
    return Boolean(getIsPrimarySeedPhraseBackedUp(state));
  }

  if (typeof srpBackupStatus[keyringId] === 'boolean') {
    return srpBackupStatus[keyringId];
  }

  const primaryKeyringId = hdKeyrings[0]?.metadata?.id;
  if (keyringId === primaryKeyringId) {
    return Boolean(getIsPrimarySeedPhraseBackedUp(state));
  }

  // Pre-existing secondary SRPs default to backed up.
  return true;
};

/**
 * Returns all active HD (entropy) wallets that are not yet backed up,
 * prioritizing the primary wallet first if it is unbacked up.
 * Removed/deleted wallets are automatically excluded because this iterates
 * only over active HD keyrings.
 */
export const getUnbackedUpWallets = createSelector(
  getMetaMaskHdKeyrings,
  getSrpBackupStatus,
  getIsPrimarySeedPhraseBackedUp,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (state: any) => state.metamask?.accountTree?.wallets,
  (
    hdKeyrings: KeyringObject[],
    srpBackupStatus: Record<string, boolean>,
    isPrimaryBackedUp: boolean | null,
    wallets?: Record<
      AccountWalletId,
      {
        id: AccountWalletId;
        type: AccountWalletType;
        metadata?: { name?: string; entropy?: { id?: string } };
      }
    >,
  ): UnbackedUpWallet[] => {
    const entropyWalletsByKeyringId = new Map<
      string,
      { id: AccountWalletId; name?: string }
    >();

    if (wallets) {
      for (const wallet of Object.values(wallets)) {
        if (wallet.type === AccountWalletType.Entropy) {
          const entropyId =
            wallet.metadata?.entropy?.id ??
            wallet.id.replace(`${AccountWalletType.Entropy}:`, '');
          entropyWalletsByKeyringId.set(entropyId, {
            id: wallet.id,
            name: wallet.metadata?.name,
          });
        }
      }
    }

    const seenKeyringIds = new Set<string>();
    const unbackedUp: UnbackedUpWallet[] = [];

    hdKeyrings.forEach((keyring, index) => {
      const keyringId = keyring.metadata?.id;
      if (!keyringId || seenKeyringIds.has(keyringId)) {
        return;
      }
      seenKeyringIds.add(keyringId);

      const isPrimary = index === 0;
      let isBackedUp: boolean;
      if (typeof srpBackupStatus[keyringId] === 'boolean') {
        isBackedUp = srpBackupStatus[keyringId];
      } else if (isPrimary) {
        isBackedUp = Boolean(isPrimaryBackedUp);
      } else {
        isBackedUp = true;
      }

      if (!isBackedUp) {
        const walletInfo = entropyWalletsByKeyringId.get(keyringId);
        unbackedUp.push({
          walletId:
            walletInfo?.id ??
            (`${AccountWalletType.Entropy}:${keyringId}` as AccountWalletId),
          keyringId,
          walletName: walletInfo?.name || `Wallet ${index + 1}`,
          isPrimary,
        });
      }
    });

    return unbackedUp;
  },
);

export const getHasAnyUnbackedUpWallet = createSelector(
  getUnbackedUpWallets,
  (unbackedUpWallets) => unbackedUpWallets.length > 0,
);
