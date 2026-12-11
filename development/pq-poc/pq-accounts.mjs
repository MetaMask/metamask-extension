// EXPERIMENTAL. Prints the addresses of the first PQ accounts of each algorithm for an SRP, as the wallet's PQ keyrings
// derive them, so the pq-poc image can fund them. Run in a core checkout with the keyring controller built.
//
// Usage: node pq-accounts.mjs <srp> <count>
// Prints lines of: <label> <address>
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ALGORITHMS = {
  'ML-DSA-44': 'MLDSA44Keyring',
  leanSPHINCS: 'LeanSPHINCSKeyring',
  'SLH-DSA-SHA2-128s': 'SLHDSAKeyring',
};

const [mnemonic, count] = process.argv.slice(2);
const load = (file) => import(pathToFileURL(path.resolve(file)));
const { mnemonicToSeedSync } = await load('node_modules/@scure/bip39/esm/index.js');
const keyrings = await load('packages/keyring-controller/dist/index.js');
const seed = mnemonicToSeedSync(mnemonic);

for (const [algorithm, keyringName] of Object.entries(ALGORITHMS)) {
  for (let index = 0; index < Number(count); index++) {
    const keyring = new keyrings[keyringName]({
      loadWasm: () => fs.readFile('packages/keyring-controller/tests/fixtures/lean-sphincs.wasm'),
    });
    keyring.addRoot('primary', seed);
    await keyring.deserialize({ accounts: [{ entropySource: 'primary', index, version: 0 }] });
    const [address] = await keyring.getAccounts();
    console.log(`${algorithm} ${address}`);
  }
}
