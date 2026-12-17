import type { MultichainAccountServiceMessenger } from '@metamask/multichain-account-service';
import { KeyringTypes } from '@metamask/keyring-controller';
import type { Bip44Account } from '@metamask/account-api';
import type { InternalAccount } from '@metamask/keyring-internal-api';

import { XRPL_WALLET_SNAP_ID } from '../../../../shared/lib/accounts/xrpl-wallet-snap';
import { XrplAccountProvider } from './xrpl-account-provider';

const SNAP_CONFIG = {
  discovery: { maxAttempts: 3, timeoutMs: 2000, backOffMs: 1000 },
  createAccounts: { timeoutMs: 3000 },
};

/**
 * Builds a minimal account with the metadata the provider reads.
 *
 * @param overrides - Metadata overrides.
 * @param overrides.keyringType - Keyring type of the account.
 * @param overrides.snapId - Snap ID that created the account, if any.
 * @returns A Bip44 account stub.
 */
function createAccount(overrides: {
  keyringType?: string;
  snapId?: string;
}): Bip44Account<InternalAccount> {
  return {
    type: 'any:account',
    metadata: {
      keyring: { type: overrides.keyringType ?? KeyringTypes.snap },
      snap:
        overrides.snapId === undefined
          ? undefined
          : { id: overrides.snapId, enabled: true },
    },
  } as unknown as Bip44Account<InternalAccount>;
}

describe('XrplAccountProvider', () => {
  const provider = new XrplAccountProvider(
    {} as MultichainAccountServiceMessenger,
    SNAP_CONFIG,
  );

  describe('getName', () => {
    it('returns the XRP Ledger provider name', () => {
      expect(provider.getName()).toBe('XRP Ledger');
    });
  });

  describe('isAccountCompatible', () => {
    it('returns true for an account created by the XRPL snap', () => {
      const account = createAccount({ snapId: XRPL_WALLET_SNAP_ID });

      expect(provider.isAccountCompatible(account)).toBe(true);
    });

    it('returns false for an account created by another snap', () => {
      const account = createAccount({
        snapId: 'npm:@metamask/tron-wallet-snap',
      });

      expect(provider.isAccountCompatible(account)).toBe(false);
    });

    it('returns false for a non-snap account', () => {
      const account = createAccount({
        keyringType: KeyringTypes.hd,
        snapId: XRPL_WALLET_SNAP_ID,
      });

      expect(provider.isAccountCompatible(account)).toBe(false);
    });
  });
});
