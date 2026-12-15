// EXPERIMENTAL. Extra checks of the pq-poc image, run by the pq-devnet entrypoint once the devnets and Frame Scans are
// up (PQ_DEVNET_CHECKS): funds the accounts of the install's wallet (WALLET_SRP, set by pq-poc.sh) on every chain the
// first time, checks they are funded, and returns the wallet for the Ready message.
import fs from 'node:fs';

import { fundWallet, walletId } from './wallet.mjs';

const DATA = '/data';
const NAMES = { base: 'Base PQ', frame: 'Frame PQ', monad: 'Monad PQ' };
const WALLET = '/pq-poc/wallet.json';

export default async function checks({ rpcs, tick }) {
  const wallet = JSON.parse(fs.readFileSync(WALLET, 'utf8'));
  const { password } = wallet;
  const srp = process.env.WALLET_SRP || wallet.srp;
  const id = walletId(srp);

  for (const [chain, rpc] of Object.entries(rpcs)) {
    const file = `${DATA}/${chain}/accounts.txt`;
    const idFile = `${DATA}/${chain}/wallet-id`;
    if (!fs.existsSync(idFile) || fs.readFileSync(idFile, 'utf8') !== id) {
      fs.writeFileSync(file, `${(await fundWallet({ chain, rpc, srp })).join('\n')}\n`);
      fs.writeFileSync(idFile, id);
      tick(`${NAMES[chain]}: wallet accounts funded`);
    }

    const accounts = fs.readFileSync(file, 'utf8').trim().split('\n');
    let pq = 0;
    for (const line of accounts) {
      const [address, , , ...label] = line.split(' ');
      if (BigInt(await rpc('eth_getBalance', [address, 'latest'])) === 0n) {
        throw new Error(`${NAMES[chain]}: ${label.join(' ')} ${address} has no ETH`);
      }
      pq += label[0] === 'New' ? 1 : 0;
    }
    tick(
      `${NAMES[chain]}: ${accounts.length} wallet accounts funded (${accounts.length - pq} accounts${
        pq ? `, and the first new PQ accounts of each algorithm` : ''
      })`,
    );
  }

  return `  Password:  ${password}\n  SRP:       ${srp} (random, this install only)`;
}
