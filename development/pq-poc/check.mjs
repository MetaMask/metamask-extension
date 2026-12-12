// EXPERIMENTAL. `pq-poc.sh check`: tests the devnet, Frame Scan, the funded wallet accounts and the installed extension
// from the host, the way MetaMask and the browser reach them.
//
// Env: RPC_PORT, EXPLORER_PORT
import fs from 'node:fs';

const EXPLORER = `http://127.0.0.1:${process.env.EXPLORER_PORT}`;
const RPC = `http://127.0.0.1:${process.env.RPC_PORT}`;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const short = (address) => `${address.slice(0, 6)}…${address.slice(-4)}`;
let failed = 0;

await test('Devnet', async (check) => {
  check((await rpc('eth_chainId')) === '0x539', `Devnet answers at ${RPC} (chain ID 1337)`);
  const first = Number(await rpc('eth_blockNumber'));
  await sleep(2500);
  const latest = Number(await rpc('eth_blockNumber'));
  check(latest > first, `New blocks every second (block ${latest})`);
  const contracts = lines('contracts.txt').map((line) => line.split(' '));
  const missing = [];
  for (const [name, address] of contracts) {
    if ((await rpc('eth_getCode', [address, 'latest'])) === '0x') missing.push(name);
  }
  check(!missing.length, `${contracts.length} PQ contracts deployed${missing.length ? `, missing ${missing}` : ''}`);
});

await test('Frame Scan', async (check) => {
  const page = await fetch(EXPLORER);
  check(page.ok && (await page.text()).includes('Frame Scan'), `Explorer page loads at ${EXPLORER}`);
  const home = await get('/api/home');
  check(home.chainId === 1337, `Explorer follows the devnet (block ${home.latest})`);
  const [, keystore] = lines('contracts.txt').map((line) => line.split(' ')).find(([name]) => name === 'Keystore') ?? [];
  check(Boolean(keystore) && (await get(`/api/address/${keystore}`)).label === 'EIP-8130 Keystore', 'Explorer recognises the Keystore contract');
  const [address, ether, hash] = lines('accounts.txt')[0].split(' ');
  const tx = await get(`/api/tx/${hash}`);
  check(
    tx.receiptStatus === 1 && tx.to?.toLowerCase() === address.toLowerCase(),
    `Explorer shows the ${ether} ETH funding of Account 1 (${short(hash)})`,
  );
});

await test('Wallet accounts', async (check) => {
  const groups = new Map();
  for (const line of lines('accounts.txt')) {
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

await test('MetaMask', async (check) => {
  const manifest = JSON.parse(fs.readFileSync('extension/manifest.json', 'utf8'));
  check(manifest.manifest_version === 3, `MetaMask ${manifest.version} dev build installed in extension/`);
  const bundle = fs
    .readdirSync('extension', { recursive: true })
    .filter((file) => file.endsWith('.js'))
    .find((file) => fs.readFileSync(`extension/${file}`, 'utf8').includes('PQ Devnet'));
  const content = bundle ? fs.readFileSync(`extension/${bundle}`, 'utf8') : '';
  check(content.includes(RPC) && content.includes(EXPLORER), 'Its wallet uses this devnet and Frame Scan');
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

function lines(file) {
  return fs.readFileSync(file, 'utf8').trim().split('\n');
}

async function rpc(method, params = []) {
  const response = await fetch(RPC, {
    body: JSON.stringify({ id: 1, jsonrpc: '2.0', method, params }),
    headers: { 'content-type': 'application/json' },
    method: 'POST',
  });
  const { error, result } = await response.json();
  if (error) throw new Error(`${method}: ${error.message}`);
  return result;
}

async function get(path) {
  const body = await (await fetch(`${EXPLORER}${path}`)).json();
  if (body.error) throw new Error(`Explorer ${path}: ${body.error}`);
  return body;
}
