import { CaipNamespace, KnownCaipNamespace } from '@metamask/utils';
import { validate, Network } from 'bitcoin-address-validation';
import { isAddress } from '@solana/addresses';
import { isTronAddress as isValidTronAddress } from './addresses/tron';

/**
 * Returns whether an address is on the Bitcoin mainnet.
 *
 * This function only checks the prefix of the address to determine if it's on
 * the mainnet or not. It doesn't validate the address itself, and should only
 * be used as a temporary solution until this information is included in the
 * account object.
 *
 * @param address - The address to check.
 * @returns `true` if the address is on the Bitcoin mainnet, `false` otherwise.
 */
export function isBtcMainnetAddress(address: string): boolean {
  return validate(address, Network.mainnet);
}

/**
 * Returns whether an address is on the Bitcoin testnet.
 *
 * See {@link isBtcMainnetAddress} for implementation details.
 *
 * @param address - The address to check.
 * @returns `true` if the address is on the Bitcoin testnet, `false` otherwise.
 */
export function isBtcTestnetAddress(address: string): boolean {
  return validate(address, Network.testnet);
}

/**
 * Returns whether an address is a valid Solana address, specifically an account's.
 * Derived addresses (like Program's) will return false.
 * See: https://stackoverflow.com/questions/71200948/how-can-i-validate-a-solana-wallet-address-with-web3js
 *
 * @param address - The address to check.
 * @returns `true` if the address is a valid Solana address, `false` otherwise.
 */
export function isSolanaAddress(address: string): boolean {
  return isAddress(address);
}

/**
 * Returns whether an address is a valid Tron address.
 *
 * @param address - The address to check.
 * @returns `true` if the address is a valid Tron address, `false` otherwise.
 */
export const isTronAddress = (address: string): boolean => {
  return isValidTronAddress(address);
};

/**
 * Stellar account address (StrKey, starts with G).
 *
 * @param address - The address to check.
 * @returns `true` if the string matches the Stellar account key format.
 */
export function isStellarAddress(address: string): boolean {
  return /^G[A-Z2-7]{55}$/u.test(address);
}

/**
 * XRP Ledger classic address (starts with r, XRPL Base58 alphabet).
 * Format check only.
 *
 * TODO: Verify the Base58Check checksum. Same gap as Stellar's StrKey check.
 *
 * @param address - The address to check.
 * @returns `true` if the address matches the XRP Ledger format.
 */
export function isXrplAddress(address: string): boolean {
  return /^r[rpshnaf39wBUDNEGHJKLM4PQRST7VWXYZ2bcdeCg65jkm8oFqi1tuvAxyz]{24,34}$/u.test(
    address,
  );
}

/**
 * Returns the associated chain's type for the given address.
 *
 * @param address - The address to check.
 * @returns The chain's type for that address.
 */
export function getCaipNamespaceFromAddress(address: string): CaipNamespace {
  if (isBtcMainnetAddress(address) || isBtcTestnetAddress(address)) {
    return KnownCaipNamespace.Bip122;
  }

  if (isSolanaAddress(address)) {
    return KnownCaipNamespace.Solana;
  }

  if (isTronAddress(address)) {
    return KnownCaipNamespace.Tron;
  }

  if (isStellarAddress(address)) {
    return KnownCaipNamespace.Stellar;
  }

  if (isXrplAddress(address)) {
    return KnownCaipNamespace.Xrpl;
  }

  // Defaults to "Ethereum" for all other cases for now.
  return KnownCaipNamespace.Eip155;
}
