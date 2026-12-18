import { InternalAccount } from '@metamask/keyring-internal-api';

/**
 * Checks if an account is EVM-compatible for send operations.
 * This includes regular EVM accounts, hardware wallets, and private key accounts.
 *
 * @param account - The internal account object to check
 * @returns true if the account can be used for EVM transactions
 */
export const isEVMAccountForSend = (account: InternalAccount): boolean => {
  if (!account) {
    return false;
  }

  if (account.type.startsWith('eip155:')) {
    return true;
  }

  if (account.scopes?.some((scope) => scope.startsWith('eip155:'))) {
    return true;
  }

  return false;
};

/**
 * Checks if an account is Solana-compatible for send operations.
 *
 * @param account - The internal account object to check
 * @returns true if the account can be used for Solana transactions
 */
export const isSolanaAccountForSend = (account: InternalAccount): boolean => {
  if (!account) {
    return false;
  }

  if (account.type.startsWith('solana:')) {
    return true;
  }

  if (account.scopes?.some((scope) => scope.startsWith('solana:'))) {
    return true;
  }

  return false;
};

/**
 * Checks if an account is Bitcoin-compatible for send operations.
 *
 * @param account - The internal account object to check
 * @returns true if the account can be used for Bitcoin transactions
 */
export const isBitcoinAccountForSend = (account: InternalAccount): boolean => {
  if (!account) {
    return false;
  }

  if (account.type.startsWith('bip122:')) {
    return true;
  }

  if (account.scopes?.some((scope) => scope.startsWith('bip122:'))) {
    return true;
  }

  return false;
};

/**
 * Checks if an account is Tron-compatible for send operations.
 *
 * @param account - The internal account object to check
 * @returns true if the account can be used for Solana transactions
 */
export const isTronAccountForSend = (account: InternalAccount): boolean => {
  if (!account) {
    return false;
  }

  if (account.type.startsWith('tron:')) {
    return true;
  }

  if (account.scopes?.some((scope) => scope.startsWith('tron:'))) {
    return true;
  }

  return false;
};

/**
 * Checks if an account is XRP Ledger-compatible for send operations.
 *
 * @param account - The internal account object to check
 * @returns true if the account can be used for XRP Ledger transactions
 */
export const isXrplAccountForSend = (account: InternalAccount): boolean => {
  if (!account) {
    return false;
  }

  if (account.type.startsWith('xrpl:')) {
    return true;
  }

  if (account.scopes?.some((scope) => scope.startsWith('xrpl:'))) {
    return true;
  }

  return false;
};

/**
 * Checks if an account is Stellar-compatible for send operations.
 *
 * @param account - The internal account object to check
 * @returns true if the account can be used for Stellar transactions
 */
export const isStellarAccountForSend = (account: InternalAccount): boolean => {
  if (!account) {
    return false;
  }

  if (account.type.startsWith('stellar:')) {
    return true;
  }

  if (account.scopes?.some((scope) => scope.startsWith('stellar:'))) {
    return true;
  }

  return false;
};
