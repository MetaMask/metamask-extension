// EXPERIMENTAL. The wallet of the pq-poc image, bundled with its dependencies into /pq-poc/wallet.mjs in a core
// checkout (see Dockerfile): a random SRP per install and reset, and the funding of its accounts on the devnets.
//
// Usage: node wallet.mjs new (in the folder the image installed to): replaces the SRP in wallet.json and in the
// extension with a random one, for a wallet the extension creates in a new browser profile.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { RLP } from '@ethereumjs/rlp';
import { bigIntToUnpaddedBytes, bytesToHex, hexToBytes, privateToAddress, toChecksumAddress } from '@ethereumjs/util';
import { secp256k1 } from '@noble/curves/secp256k1';
import { keccak_256 as keccak256 } from '@noble/hashes/sha3';
import { HDKey } from '@scure/bip32';
import { generateMnemonic, mnemonicToSeedSync } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english';

import {
  LeanSPHINCSKeyring,
  MLDSA65Keyring,
  MLDSA65MonadKeyring,
  SLHDSAKeyring,
  SLHDSAMonadKeyring,
} from './packages/keyring-controller/dist/index.js';
import { getPQAccountAddress } from './packages/transaction-controller/dist/sca/actions.js';

const ACCOUNTS = 5;
const ACCOUNT_ETHER = 5;
// Foundry test key 0, funded in the genesis of every chain.
const FUNDER_KEY = hexToBytes('0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80');
const PQ_ACCOUNT_ETHER = 1;
const PQ_ALGORITHMS = [
  { algorithm: 'ML-DSA-65', chain: 'frame', Keyring: MLDSA65Keyring },
  { algorithm: 'leanSPHINCS', chain: 'frame', Keyring: LeanSPHINCSKeyring },
  { algorithm: 'SLH-DSA-SHA2-128s', chain: 'frame', Keyring: SLHDSAKeyring },
  { algorithm: 'Monad ML-DSA-65', chain: 'monad', Keyring: MLDSA65MonadKeyring },
  { algorithm: 'Monad SLH-DSA', chain: 'monad', Keyring: SLHDSAMonadKeyring },
];
const WASM = path.join(path.dirname(fileURLToPath(import.meta.url)), 'lean-sphincs.wasm');

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2] === 'new') {
  console.log(`✓ ${newWallet('.')}`);
}

/**
 * Replaces the SRP of an installed wallet with a random one, in wallet.json and the extension.
 *
 * @param {string} directory - Folder the image installed to.
 * @returns {string} Message for the user.
 */
export function newWallet(directory) {
  const file = path.join(directory, 'wallet.json');
  const wallet = JSON.parse(fs.readFileSync(file, 'utf8'));
  const srp = generateMnemonic(wordlist);
  const extension = path.join(directory, 'extension');
  let changed = 0;
  for (const entry of fs.readdirSync(extension, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.js')) continue;
    const bundle = path.join(entry.parentPath, entry.name);
    const content = fs.readFileSync(bundle, 'utf8');
    if (!content.includes(wallet.srp)) continue;
    fs.writeFileSync(bundle, content.replaceAll(wallet.srp, srp));
    changed += 1;
  }
  if (!changed) throw new Error(`The extension in ${extension} has no wallet SRP to replace`);
  fs.writeFileSync(file, `${JSON.stringify({ ...wallet, srp }, null, 2)}\n`);
  return 'New random wallet SRP, in wallet.json';
}

/**
 * Identifies the wallet of an SRP without revealing it.
 *
 * @param {string} srp - Secret recovery phrase.
 * @returns {string} Wallet ID.
 */
export function walletId(srp) {
  return createHash('sha256').update(srp).digest('hex');
}

/**
 * Funds the wallet's accounts on a devnet: its first accounts, and its first new PQ accounts of each algorithm of the
 * chain.
 *
 * @param {object} options - Options.
 * @param {string} options.chain - Devnet: frame, base or monad.
 * @param {(method: string, params?: unknown[]) => Promise<any>} options.rpc - Calls the devnet.
 * @param {string} options.srp - Secret recovery phrase of the wallet.
 * @returns {Promise<string[]>} Funded accounts, as lines of: <address> <ether> <funding tx> <label>.
 */
export async function fundWallet({ chain, rpc, srp }) {
  const accounts = await getAccounts(chain, srp);
  const chainId = BigInt(await rpc('eth_chainId'));
  const gasPrice = BigInt(await rpc('eth_gasPrice')) * 2n;
  const funder = bytesToHex(privateToAddress(FUNDER_KEY));
  const nonce = BigInt(await rpc('eth_getTransactionCount', [funder, 'pending']));
  const hashes = [];
  for (const [index, { address, ether }] of accounts.entries()) {
    const value = BigInt(ether) * 10n ** 18n;
    // Creating an account costs more than 21,000 gas from Amsterdam.
    const gas = BigInt(await rpc('eth_estimateGas', [{ from: funder, to: address, value: `0x${value.toString(16)}` }]));
    const fields = [nonce + BigInt(index), gasPrice, gas, hexToBytes(address), value, new Uint8Array()];
    hashes.push(await rpc('eth_sendRawTransaction', [signLegacy(fields, chainId)]));
  }
  for (const hash of hashes) {
    let receipt;
    for (let attempt = 0; attempt < 60 && !receipt; attempt++) {
      receipt = await rpc('eth_getTransactionReceipt', [hash]);
      if (!receipt) await new Promise((resolve) => setTimeout(resolve, 500));
    }
    if (receipt?.status !== '0x1') throw new Error(`Funding transaction ${hash} failed`);
  }
  return accounts.map(({ address, ether, label }, index) => `${address} ${ether} ${hashes[index]} ${label}`);
}

async function getAccounts(chain, srp) {
  const seed = mnemonicToSeedSync(srp);
  const root = HDKey.fromMasterSeed(seed);
  const accounts = [];
  for (let index = 0; index < ACCOUNTS; index++) {
    const { privateKey } = root.derive(`m/44'/60'/0'/0/${index}`);
    const address = toChecksumAddress(bytesToHex(privateToAddress(privateKey)));
    accounts.push({ address, ether: ACCOUNT_ETHER, label: `Account ${index + 1}` });
  }
  for (const { algorithm, Keyring } of PQ_ALGORITHMS.filter((entry) => entry.chain === chain)) {
    for (let index = 0; index < ACCOUNTS; index++) {
      const keyring = new Keyring({
        // The PQ account address of a key comes from the transaction controller; Monad keyrings derive their own.
        getAddress: (publicKey) => getPQAccountAddress({ keyringType: Keyring.type, publicKey }),
        loadWasm: () => fs.promises.readFile(WASM),
      });
      keyring.addRoot('primary', seed);
      await keyring.deserialize({ accounts: [{ entropySource: 'primary', index, version: 0 }] });
      const [address] = await keyring.getAccounts();
      accounts.push({ address, ether: PQ_ACCOUNT_ETHER, label: `New ${algorithm} account ${index + 1}` });
    }
  }
  return accounts;
}

// An EIP-155 legacy transaction, which every devnet accepts.
function signLegacy(fields, chainId) {
  const encode = (values) => values.map((value) => (typeof value === 'bigint' ? bigIntToUnpaddedBytes(value) : value));
  const hash = keccak256(RLP.encode(encode([...fields, chainId, 0n, 0n])));
  const signature = secp256k1.sign(hash, FUNDER_KEY);
  const v = chainId * 2n + 35n + BigInt(signature.recovery);
  return bytesToHex(RLP.encode(encode([...fields, v, signature.r, signature.s])));
}
