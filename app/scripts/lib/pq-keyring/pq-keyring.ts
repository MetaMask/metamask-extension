import { hmac } from '@noble/hashes/hmac';
import { sha256 } from '@noble/hashes/sha2';
import { ml_dsa44 as mlDsa44 } from '@noble/post-quantum/ml-dsa.js';
import {
  PQ_KEYRING_TYPE,
  getPQAccountAddress,
} from '@metamask/transaction-controller';
import { bytesToHex, hexToBytes, type Hex } from '@metamask/utils';

const ROOT_DOMAIN = new TextEncoder().encode('MetaMask PQ Keyring v1 ML-DSA-44');

type PQKeyringState = {
  indices: number[];
  root: Hex;
};

type PQAccount = {
  address: Hex;
  index: number;
  publicKey: Hex;
  secretKey: Uint8Array;
};

/**
 * Experimental post-quantum keyring.
 *
 * Accounts are deterministic: account `i` is an ML-DSA-44 key pair generated
 * from `HMAC-SHA256(root, uint32be(i))`, where `root` is derived from the SRP's
 * BIP-39 seed (see {@link getPQKeyringRoot}). Each key controls a counterfactual
 * EIP-8141 smart account whose address is derived from the public key.
 * Transactions are signed as frame transactions by the TransactionController,
 * which calls `signFrameTransactionHash`.
 */
export class PQKeyring {
  static type = PQ_KEYRING_TYPE;

  type = PQ_KEYRING_TYPE;

  #accounts: PQAccount[] = [];

  #root?: Uint8Array;

  async serialize(): Promise<Partial<PQKeyringState>> {
    if (!this.#root) {
      return {};
    }

    return {
      indices: this.#accounts.map((account) => account.index),
      root: bytesToHex(this.#root),
    };
  }

  async deserialize(state?: Partial<PQKeyringState>): Promise<void> {
    this.#root = state?.root ? hexToBytes(state.root) : undefined;
    this.#accounts = (state?.indices ?? []).map((index) =>
      this.#createAccount(index),
    );
  }

  async addAccounts(count: number): Promise<Hex[]> {
    const newAccounts: PQAccount[] = [];

    for (let i = 0; i < count; i++) {
      const account = this.#createAccount(this.#getNextIndex());
      this.#accounts.push(account);
      newAccounts.push(account);
    }

    return newAccounts.map((account) => account.address);
  }

  async getAccounts(): Promise<Hex[]> {
    return this.#accounts.map((account) => account.address);
  }

  removeAccount(address: string): void {
    this.#accounts = this.#accounts.filter(
      (account) => account.address !== address.toLowerCase(),
    );
  }

  async getPublicKey(address: Hex): Promise<Hex> {
    return this.#getAccount(address).publicKey;
  }

  async signFrameTransactionHash(address: Hex, hash: Uint8Array): Promise<Hex> {
    const { secretKey } = this.#getAccount(address);
    return bytesToHex(mlDsa44.sign(hash, secretKey));
  }

  async signTransaction(): Promise<never> {
    throw new Error('PQ accounts only support frame transactions');
  }

  #createAccount(index: number): PQAccount {
    if (!this.#root) {
      throw new Error('PQ keyring has no root; create it from the SRP');
    }

    const indexBytes = new Uint8Array(4);
    new DataView(indexBytes.buffer).setUint32(0, index);

    const seed = hmac(sha256, this.#root, indexBytes);
    const { publicKey, secretKey } = mlDsa44.keygen(seed);
    const publicKeyHex = bytesToHex(publicKey);

    return {
      address: getPQAccountAddress(publicKeyHex).toLowerCase() as Hex,
      index,
      publicKey: publicKeyHex,
      secretKey,
    };
  }

  #getNextIndex(): number {
    const used = new Set(this.#accounts.map((account) => account.index));
    let index = 0;

    while (used.has(index)) {
      index += 1;
    }

    return index;
  }

  #getAccount(address: string): PQAccount {
    const account = this.#accounts.find(
      (candidate) => candidate.address === address.toLowerCase(),
    );

    if (!account) {
      throw new Error(`PQ account not found: ${address}`);
    }

    return account;
  }
}

/**
 * Derive the PQ keyring root from an SRP's BIP-39 seed.
 *
 * @param bip39Seed - 64-byte BIP-39 seed of the SRP.
 * @returns 32-byte root, as hex.
 */
export function getPQKeyringRoot(bip39Seed: Uint8Array): Hex {
  return bytesToHex(hmac(sha256, ROOT_DOMAIN, bip39Seed));
}
