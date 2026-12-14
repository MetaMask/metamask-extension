// EXPERIMENTAL. Prints the addresses of the first PQ accounts of each algorithm for an SRP, as the wallet's PQ keyrings
// derive them, so the pq-poc image can fund them on their chain. Run in a core checkout with the keyring controller
// built.
//
// Usage: node pq-accounts.mjs <srp> <count>
// Prints lines of: <chain> <address> <algorithm>
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ALGORITHMS = [
  { algorithm: 'ML-DSA-65', chain: 'frame', keyringName: 'MLDSA65Keyring' },
  { algorithm: 'leanSPHINCS', chain: 'frame', keyringName: 'LeanSPHINCSKeyring' },
  { algorithm: 'SLH-DSA-SHA2-128s', chain: 'frame', keyringName: 'SLHDSAKeyring' },
  { algorithm: 'Monad ML-DSA-65', chain: 'monad', keyringName: 'MLDSA65MonadKeyring' },
  { algorithm: 'Monad SLH-DSA', chain: 'monad', keyringName: 'SLHDSAMonadKeyring' },
];

const [mnemonic, count] = process.argv.slice(2);
const load = (file) => import(pathToFileURL(path.resolve(file)));
const { mnemonicToSeedSync } = await load('node_modules/@scure/bip39/esm/index.js');
const keyrings = await load('packages/keyring-controller/dist/index.js');
const seed = mnemonicToSeedSync(mnemonic);

for (const { algorithm, chain, keyringName } of ALGORITHMS) {
  for (let index = 0; index < Number(count); index++) {
    const keyring = new keyrings[keyringName]({
      loadWasm: () => fs.readFile('packages/keyring-controller/tests/fixtures/lean-sphincs.wasm'),
    });
    keyring.addRoot('primary', seed);
    await keyring.deserialize({ accounts: [{ entropySource: 'primary', index, version: 0 }] });
    const [address] = await keyring.getAccounts();
    console.log(`${chain} ${address} ${algorithm}`);
  }
}
