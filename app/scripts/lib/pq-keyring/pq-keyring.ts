import { ml_dsa44 as mlDsa44 } from '@noble/post-quantum/ml-dsa.js';
import {
  PQ_KEYRING_TYPE,
  getPQAccountAddress,
} from '@metamask/transaction-controller';
import { bytesToHex, hexToBytes, type Hex } from '@metamask/utils';

type PQKeyringState = {
  seeds: Hex[];
};

type PQAccount = {
  address: Hex;
  publicKey: Hex;
  secretKey: Uint8Array;
  seed: Hex;
};

/**
 * Experimental post-quantum keyring.
 *
 * Each account is an ML-DSA-44 key pair generated from a random 32-byte seed,
 * controlling a counterfactual EIP-8141 smart account whose address is derived
 * from the public key. Transactions are signed as frame transactions by the
 * TransactionController, which calls `signFrameTransactionHash`.
 */
export class PQKeyring {
  static type = PQ_KEYRING_TYPE;

  type = PQ_KEYRING_TYPE;

  #accounts: PQAccount[] = [];

  async serialize(): Promise<PQKeyringState> {
    return { seeds: this.#accounts.map((account) => account.seed) };
  }

  async deserialize(state?: Partial<PQKeyringState>): Promise<void> {
    this.#accounts = (state?.seeds ?? []).map(createAccount);
  }

  async addAccounts(count: number): Promise<Hex[]> {
    const newAccounts = Array.from({ length: count }, () =>
      createAccount(bytesToHex(crypto.getRandomValues(new Uint8Array(32)))),
    );

    this.#accounts.push(...newAccounts);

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
 * Create an account from a seed.
 *
 * @param seed - 32-byte seed.
 * @returns Account.
 */
function createAccount(seed: Hex): PQAccount {
  const { publicKey, secretKey } = mlDsa44.keygen(hexToBytes(seed));
  const publicKeyHex = bytesToHex(publicKey);

  return {
    address: getPQAccountAddress(publicKeyHex).toLowerCase() as Hex,
    publicKey: publicKeyHex,
    secretKey,
    seed,
  };
}
