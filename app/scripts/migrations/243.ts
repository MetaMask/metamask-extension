import {
  BtcAccountType,
  BtcScope,
  EthAccountType,
  EthScope,
  SolAccountType,
  SolScope,
  TrxAccountType,
  TrxScope,
  XlmAccountType,
  XlmScope,
  type CaipChainId,
} from '@metamask/keyring-api';
import { hasProperty, isObject } from '@metamask/type-utils';
import { isBtcMainnetAddress } from '../../../shared/lib/multichain/accounts';
import { captureException } from '../../../shared/lib/sentry';
import type { Migrate } from './types';

export const version = 243;

/**
 * Every scope value the extension knows about.
 *
 * Used to detect accounts whose persisted `scopes` are missing, empty, or
 * contain values that are no longer valid.
 */
const KNOWN_SCOPES: ReadonlySet<string> = new Set([
  ...Object.values(EthScope),
  ...Object.values(BtcScope),
  ...Object.values(SolScope),
  ...Object.values(TrxScope),
  ...Object.values(XlmScope),
]);

/**
 * Returns whether an account already has a valid `scopes` array.
 *
 * @param account - A persisted internal account.
 * @returns Whether `scopes` is a non-empty array of known scope values.
 */
function hasValidScopes(account: Record<string, unknown>): boolean {
  return (
    Array.isArray(account.scopes) &&
    account.scopes.length > 0 &&
    account.scopes.every(
      (scope) => typeof scope === 'string' && KNOWN_SCOPES.has(scope),
    )
  );
}

/**
 * Derives the `scopes` of an account from its type.
 *
 * This mirrors the mapping used by the keyrings (see `getScopesForAccountV1`
 * in `@metamask/eth-snap-keyring`), so an account backfilled here ends up
 * equivalent to one rebuilt from its keyring.
 *
 * @param account - A persisted internal account.
 * @returns The scopes for the account.
 */
function getScopesForAccountType(
  account: Record<string, unknown>,
): CaipChainId[] {
  const { type, address } = account;
  const accountType = typeof type === 'string' ? type : undefined;

  switch (accountType) {
    case EthAccountType.Eoa: {
      // EVM EOA accounts are compatible with any EVM network, so we use the
      // `eip155:0` namespace scope.
      return [EthScope.Eoa];
    }

    case EthAccountType.Erc4337: {
      // A smart contract account might not be compatible with every chain, so
      // we default to testnet since we cannot infer it here. No official Snap
      // uses this account type today, so this should not happen in production.
      return [EthScope.Testnet];
    }

    case BtcAccountType.P2pkh:
    case BtcAccountType.P2sh:
    case BtcAccountType.P2wpkh:
    case BtcAccountType.P2tr: {
      // Bitcoin uses different accounts for mainnet and testnet.
      const isMainnet =
        typeof address === 'string' && isBtcMainnetAddress(address);
      return [isMainnet ? BtcScope.Mainnet : BtcScope.Testnet];
    }

    case SolAccountType.DataAccount: {
      // Solana accounts support multiple chains.
      return [SolScope.Mainnet, SolScope.Testnet, SolScope.Devnet];
    }

    case TrxAccountType.Eoa: {
      // Tron accounts support multiple chains.
      return [TrxScope.Mainnet, TrxScope.Nile, TrxScope.Shasta];
    }

    case XlmAccountType.Account: {
      // Stellar accounts support mainnet and testnet.
      return [XlmScope.Pubnet, XlmScope.Testnet];
    }

    default: {
      // We re-use EVM EOA scopes when we do not know what to do.
      captureException(
        new Error(
          `Migration ${version}: Unknown account type "${String(
            accountType,
          )}", defaulting to EVM EOA`,
        ),
      );
      return [EthScope.Eoa];
    }
  }
}

/**
 * Backfills the `scopes` field on `AccountsController` accounts.
 *
 * `scopes` became a required field on `KeyringAccount` in
 * `@metamask/keyring-api@13`. Accounts persisted before that — e.g. those
 * created by migration 105, or by older Snaps — can therefore be missing it,
 * and no other migration backfills it.
 *
 * This matters because `AccountsController.listMultichainAccounts` reads
 * `account.scopes` when resolving the selected account for a non-EVM network,
 * and `setupControllerEventSubscriptions` performs that read while the wallet
 * is still locked — before `updateAccounts` has reconciled the accounts from
 * the (encrypted) keyrings. A missing `scopes` therefore throws
 * `TypeError: Cannot read properties of undefined (reading 'some')` on every
 * locked background start.
 *
 * Repairing the persisted state here runs before the controller is
 * constructed, which removes the error at its source.
 *
 * @param versionedData - The persisted state to migrate.
 * @param changedKeys - The controllers whose changes must be persisted.
 */
export const migrate = (async (versionedData, changedKeys) => {
  versionedData.meta.version = version;

  const data = versionedData.data as Record<string, unknown>;
  const accountsController = data.AccountsController;

  if (
    !isObject(accountsController) ||
    !hasProperty(accountsController, 'internalAccounts') ||
    !isObject(accountsController.internalAccounts) ||
    !hasProperty(accountsController.internalAccounts, 'accounts') ||
    !isObject(accountsController.internalAccounts.accounts)
  ) {
    return;
  }

  const { accounts } = accountsController.internalAccounts;

  for (const account of Object.values(accounts)) {
    if (!isObject(account) || !hasProperty(account, 'type')) {
      continue;
    }

    if (hasValidScopes(account)) {
      continue;
    }

    account.scopes = getScopesForAccountType(account);
    changedKeys.add('AccountsController');
  }
}) satisfies Migrate;
