// EXPERIMENTAL. `install` command of the pq-poc image: copies the extension, its wallet and the host scripts to /out,
// a host folder, and points the extension at the host ports.
//
// Env: IMAGE (the image, for pq-poc.sh), RPC_PORT (8545), EXPLORER_PORT (8780), CDP_PORT (9242)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const FILES = ['check.mjs', 'open.mjs', 'pq-poc.sh', 'SKILL.md', 'wallet.json'];
const OUT = '/out';
const PLAYWRIGHT_VERSION = '1.59.1';
const SNAPSHOT_FILES = ['accounts.txt', 'contracts.txt'];
const SOURCE = '/pq-poc';

const config = {
  CDP_PORT: process.env.CDP_PORT ?? '9242',
  EXPLORER_PORT: process.env.EXPLORER_PORT ?? '8780',
  IMAGE: process.env.IMAGE ?? 'ghcr.io/matthewwalsh0/pq-poc:latest',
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
    `MetaMask with a wallet on PQ Devnet (RPC port ${config.RPC_PORT}, explorer port ${config.EXPLORER_PORT}${
      changed ? `, ${changed} files updated` : ''
    })`,
  );

  for (const file of FILES) fs.copyFileSync(path.join(SOURCE, file), path.join(OUT, file));
  for (const file of SNAPSHOT_FILES) fs.copyFileSync(path.join(SOURCE, 'snapshot', file), path.join(OUT, file));
  fs.chmodSync(path.join(OUT, 'pq-poc.sh'), 0o755);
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
    ['rpcUrl\\":\\"http://127.0.0.1:8545', `rpcUrl\\":\\"http://127.0.0.1:${config.RPC_PORT}`],
    ['blockExplorerUrl\\":\\"http://127.0.0.1:8780', `blockExplorerUrl\\":\\"http://127.0.0.1:${config.EXPLORER_PORT}`],
  ].filter(([from, to]) => from !== to);
  let changed = 0;
  if (!replacements.length) return changed;

  for (const entry of fs.readdirSync(directory, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.js')) continue;
    const file = path.join(entry.parentPath, entry.name);
    const content = fs.readFileSync(file, 'utf8');
    let updated = content;
    for (const [from, to] of replacements) updated = updated.split(from).join(to);
    if (updated !== content) {
      fs.writeFileSync(file, updated);
      changed += 1;
    }
  }
  return changed;
}
