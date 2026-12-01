import { wordlist } from '@metamask/scure-bip39/dist/wordlists/english';

/**
 * Encodes a BIP-39 mnemonic as the indices of words in the English BIP-39 wordlist.
 *
 * @param mnemonic - The BIP-39 mnemonic.
 * @returns The Unicode code points for the seed phrase formed from the words in the wordlist.
 */
export function convertMnemonicToWordlistIndices(mnemonic: Buffer): Uint8Array {
  const indices = mnemonic
    .toString()
    .split(' ')
    .map((word) => wordlist.indexOf(word));
  return new Uint8Array(new Uint16Array(indices).buffer);
}
