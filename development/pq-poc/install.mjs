// EXPERIMENTAL. `install` command of the pq-poc image: copies the extension, its wallet and the host scripts to /out,
// a host folder, points the extension at the host ports, and gives the wallet a random SRP.
//
// Env: IMAGE (the image, for pq-poc.sh), RPC_PORT (8545), EXPLORER_PORT (8780), BASE_RPC_PORT (8546),
// BASE_EXPLORER_PORT (8781), MONAD_RPC_PORT (8547), MONAD_EXPLORER_PORT (8782), CDP_PORT (9242)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import { newWallet } from './wallet.mjs';

const FILES = ['check.mjs', 'open.mjs', 'pq-poc.sh', 'SKILL.md', 'wallet.json', 'wallet.mjs'];
const OUT = '/out';
const PLAYWRIGHT_VERSION = '1.59.1';
const SNAPSHOT = '/snapshot';
const SNAPSHOT_CHAINS = ['base', 'frame', 'monad'];
const SOURCE = '/pq-poc';

const config = {
  BASE_EXPLORER_PORT: process.env.BASE_EXPLORER_PORT ?? '8781',
  BASE_RPC_PORT: process.env.BASE_RPC_PORT ?? '8546',
  CDP_PORT: process.env.CDP_PORT ?? '9242',
  EXPLORER_PORT: process.env.EXPLORER_PORT ?? '8780',
  IMAGE: process.env.IMAGE ?? 'ghcr.io/matthewwalsh0/pq-poc:latest',
  MONAD_EXPLORER_PORT: process.env.MONAD_EXPLORER_PORT ?? '8782',
  MONAD_RPC_PORT: process.env.MONAD_RPC_PORT ?? '8547',
  RPC_PORT: process.env.RPC_PORT ?? '8545',
};
const tick = (message) => console.log(`✓ ${message}`);

try {
  install();
} catch (error) {
  console.log(`✗ ${error.message}`);
  process.exit(1);
}

function install() {
  if (!fs.existsSync(OUT)) {
    throw new Error('Mount the host folder to install to at /out, e.g. -v "$PWD/pq-poc:/out"');
  }

  const extension = path.join(OUT, 'extension');
  fs.rmSync(extension, { force: true, recursive: true });
  // fs.cpSync fails on some host folder mounts.
  execFileSync('cp', ['-R', path.join(SOURCE, 'extension'), extension]);
  const changed = pointAtPorts(extension);
  tick(
    `MetaMask with a wallet on PQ Devnet, Base PQ Devnet and Monad PQ Devnet (RPC ports ${config.RPC_PORT}, ${
      config.BASE_RPC_PORT
    } and ${config.MONAD_RPC_PORT}, explorer ports ${config.EXPLORER_PORT}, ${config.BASE_EXPLORER_PORT} and ${
      config.MONAD_EXPLORER_PORT
    }${changed ? `, ${changed} files updated` : ''})`,
  );

  for (const file of FILES) fs.copyFileSync(path.join(SOURCE, file), path.join(OUT, file));
  for (const chain of SNAPSHOT_CHAINS) {
    fs.mkdirSync(path.join(OUT, chain), { recursive: true });
    fs.copyFileSync(path.join(SNAPSHOT, chain, 'contracts.txt'), path.join(OUT, chain, 'contracts.txt'));
  }
  fs.chmodSync(path.join(OUT, 'pq-poc.sh'), 0o755);
  // A browser profile from an earlier install has the wallet of the old SRP.
  fs.rmSync(path.join(OUT, 'chrome-profile'), { force: true, recursive: true });
  tick(newWallet(OUT));
  fs.writeFileSync(
    path.join(OUT, 'package.json'),
    `${JSON.stringify({ private: true, type: 'module', dependencies: { playwright: PLAYWRIGHT_VERSION } }, null, 2)}\n`,
  );
  fs.writeFileSync(
    path.join(OUT, 'config.env'),
    Object.entries(config)
      .map(([key, value]) => `${key}=${value}\n`)
      .join(''),
  );
  tick(`Scripts and settings (image ${config.IMAGE})`);
}

// The wallet state in the build, a JSON string in the bundle, points at the standard ports.
function pointAtPorts(directory) {
  const replacements = [
    ['8545', config.RPC_PORT],
    ['8546', config.BASE_RPC_PORT],
    ['8547', config.MONAD_RPC_PORT],
  ]
    .map(([from, to]) => [`rpcUrl\\":\\"http://127.0.0.1:${from}`, `rpcUrl\\":\\"http://127.0.0.1:${to}`])
    .concat(
      [
        ['8780', config.EXPLORER_PORT],
        ['8781', config.BASE_EXPLORER_PORT],
        ['8782', config.MONAD_EXPLORER_PORT],
      ].map(([from, to]) => [
        `blockExplorerUrl\\":\\"http://127.0.0.1:${from}`,
        `blockExplorerUrl\\":\\"http://127.0.0.1:${to}`,
      ]),
    )
    .filter(([from, to]) => from !== to);
  let changed = 0;
  if (!replacements.length) return changed;
  // One pass, so a port moved to another standard port isn't moved again.
  const targets = new Map(replacements);
  const pattern = new RegExp([...targets.keys()].map((from) => from.replace(/[.\\]/gu, '\\$&')).join('|'), 'gu');

  for (const entry of fs.readdirSync(directory, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.js')) continue;
    const file = path.join(entry.parentPath, entry.name);
    const content = fs.readFileSync(file, 'utf8');
    const updated = content.replace(pattern, (from) => targets.get(from));
    if (updated !== content) {
      fs.writeFileSync(file, updated);
      changed += 1;
    }
  }
  return changed;
}
