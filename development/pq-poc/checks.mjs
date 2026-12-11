// EXPERIMENTAL. Extra checks of the pq-poc image, run by the pq-devnet entrypoint once the devnet and Frame Scan are
// up (PQ_DEVNET_CHECKS): checks that the wallet's accounts are funded, and returns the wallet for the Ready message.
import fs from 'node:fs';

const ACCOUNTS = '/data/accounts.txt';
const WALLET = '/pq-poc/wallet.json';

export default async function checks({ rpc, tick }) {
  if (!fs.existsSync(ACCOUNTS)) {
    throw new Error('This devnet has no funded wallet accounts; reset it to start from this image');
  }
  const accounts = fs.readFileSync(ACCOUNTS, 'utf8').trim().split('\n');
  let funded = 0;
  for (const line of accounts) {
    const [address, , , ...label] = line.split(' ');
    if (BigInt(await rpc('eth_getBalance', [address, 'latest'])) === 0n) {
      throw new Error(`${label.join(' ')} ${address} has no ETH`);
    }
    funded += 1;
  }
  tick(`${funded} wallet accounts funded (5 accounts, and the first 5 new PQ accounts of each algorithm)`);

  const { password, srp } = JSON.parse(fs.readFileSync(WALLET, 'utf8'));
  return `  Password:  ${password}\n  SRP:       ${srp} (public test SRP)`;
}
