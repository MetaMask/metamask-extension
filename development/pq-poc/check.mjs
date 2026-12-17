// EXPERIMENTAL. `pq-poc.sh check`: tests the devnets, their Frame Scans, the funded wallet accounts and the installed
// extension from the host, the way MetaMask and the browser reach them.
//
// Env: RPC_PORT, EXPLORER_PORT, BASE_RPC_PORT, BASE_EXPLORER_PORT, MONAD_RPC_PORT, MONAD_EXPLORER_PORT
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const CHAINS = [
  {
    chainId: 1337,
    dir: 'frame',
    explorer: `http://127.0.0.1:${process.env.EXPLORER_PORT}`,
    name: 'Frame PQ',
    rpc: `http://127.0.0.1:${process.env.RPC_PORT}`,
  },
  {
    chainId: 84531337,
    dir: 'base',
    explorer: `http://127.0.0.1:${process.env.BASE_EXPLORER_PORT}`,
    name: 'Base PQ',
    rpc: `http://127.0.0.1:${process.env.BASE_RPC_PORT}`,
  },
  {
    chainId: 20143,
    dir: 'monad',
    explorer: `http://127.0.0.1:${process.env.MONAD_EXPLORER_PORT}`,
    name: 'Monad PQ',
    rpc: `http://127.0.0.1:${process.env.MONAD_RPC_PORT}`,
  },
];

const short = (address) => `${address.slice(0, 6)}…${address.slice(-4)}`;
let failed = 0;

for (const chain of CHAINS) {
  const rpc = (method, params) => call(chain.rpc, method, params);
  const get = (path) => fetchJson(chain.explorer, path);
  const contracts = lines(`${chain.dir}/contracts.txt`).map((line) => line.split(' '));

  await test(`${chain.name} devnet`, async (check) => {
    check(Number(await rpc('eth_chainId')) === chain.chainId, `Devnet answers at ${chain.rpc} (chain ID ${chain.chainId})`);
    const latest = Number(await rpc('eth_blockNumber'));
    check(latest > 0, `Blocks mined on demand (block ${latest})`);
    if (!contracts.length) return;
    const missing = [];
    for (const [name, address] of contracts) {
      if ((await rpc('eth_getCode', [address, 'latest'])) === '0x') missing.push(name);
    }
    check(!missing.length, `${contracts.length} PQ contracts deployed${missing.length ? `, missing ${missing}` : ''}`);
  });

  await test(`${chain.name} Frame Scan`, async (check) => {
    const page = await fetch(chain.explorer);
    check(page.ok && (await page.text()).includes('Frame Scan'), `Explorer page loads at ${chain.explorer}`);
    const home = await get('/api/home');
    check(home.chainId === chain.chainId, `Explorer follows the devnet (block ${home.latest})`);
    const [, delegator] = contracts.find(([name]) => name === 'PQLeanDeleGator') ?? [];
    if (delegator) {
      check((await get(`/api/address/${delegator}`)).label === 'PQ Lean DeleGator', 'Explorer recognises the PQ Lean DeleGator');
    }
    const [address, ether, hash] = fundedAccounts(chain.dir)[0].split(' ');
    const tx = await get(`/api/tx/${hash}`);
    check(
      tx.receiptStatus === 1 && tx.to?.toLowerCase() === address.toLowerCase(),
      `Explorer shows the ${ether} ETH funding of Account 1 (${short(hash)})`,
    );
  });

  await test(`${chain.name} wallet accounts`, async (check) => {
    const groups = new Map();
    for (const line of fundedAccounts(chain.dir)) {
      const [address, ether, , ...words] = line.split(' ');
      const balance = Number(BigInt(await rpc('eth_getBalance', [address, 'latest'])) / 10n ** 15n) / 1000;
      const label = words.join(' ');
      if (label.startsWith('Account')) {
        check(balance > 0, `${label} ${short(address)} has ${balance} ETH`);
      } else {
        const algorithm = label.replace(/^New (.+) account \d+$/u, '$1');
        const group = groups.get(algorithm) ?? { count: 0, funded: 0, ether };
        group.count += 1;
        group.funded += balance > 0 ? 1 : 0;
        groups.set(algorithm, group);
      }
    }
    for (const [algorithm, { count, ether, funded }] of groups) {
      check(funded === count, `First ${count} new ${algorithm} accounts funded with ${ether} ETH each`);
    }
  });
}

await test('MetaMask', async (check) => {
  const manifest = JSON.parse(fs.readFileSync('extension/manifest.json', 'utf8'));
  check(manifest.manifest_version === 3, `MetaMask ${manifest.version} dev build installed in extension/`);
  const bundle = fs
    .readdirSync('extension', { recursive: true })
    .filter((file) => file.endsWith('.js'))
    .find((file) => fs.readFileSync(`extension/${file}`, 'utf8').includes('Monad PQ Devnet'));
  const content = bundle ? fs.readFileSync(`extension/${bundle}`, 'utf8') : '';
  check(
    CHAINS.every((chain) => content.includes(chain.rpc) && content.includes(chain.explorer)),
    'Its wallet uses these devnets and Frame Scans',
  );
});

console.log(failed ? `\n✗ ${failed} checks failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);

async function test(name, run) {
  console.log(`\n${name}`);
  const check = (ok, message) => {
    console.log(`  ${ok ? '✓' : '✗'} ${message}`);
    if (!ok) failed += 1;
  };
  try {
    await run(check);
  } catch (error) {
    check(false, error.cause?.code === 'ECONNREFUSED' ? `Not reachable (${error.cause.address}:${error.cause.port}); run ./pq-poc.sh start` : error.message);
  }
}

// The devnets fund the wallet's accounts when they start, and list them in the container.
function fundedAccounts(dir) {
  return execFileSync('docker', ['exec', 'pq-poc', 'cat', `/data/${dir}/accounts.txt`], { encoding: 'utf8' })
    .trim()
    .split('\n')
    .filter(Boolean);
}

function lines(file) {
  return fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean);
}

async function call(rpc, method, params = []) {
  const response = await fetch(rpc, {
    body: JSON.stringify({ id: 1, jsonrpc: '2.0', method, params }),
    headers: { 'content-type': 'application/json' },
    method: 'POST',
  });
  const { error, result } = await response.json();
  if (error) throw new Error(`${method}: ${error.message}`);
  return result;
}

async function fetchJson(explorer, path) {
  const body = await (await fetch(`${explorer}${path}`)).json();
  if (body.error) throw new Error(`Explorer ${path}: ${body.error}`);
  return body;
}
