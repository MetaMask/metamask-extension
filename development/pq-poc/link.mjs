// EXPERIMENTAL. Links the unreleased EthereumJS and core packages of the post-quantum accounts proof of concept into
// core or the extension, for the pq-poc image. Copies them from the yalc store into .pq-packages, like
// `yalc add --pure`, and points package.json at them.
//
// Usage: node link.mjs <core | extension> (in the repository to link into)
import fs from 'node:fs';
import path from 'node:path';

const STORE = '/yalc/packages';
const CORE_PACKAGES = [
  '@metamask/account-tree-controller',
  '@metamask/accounts-controller',
  '@metamask/keyring-controller',
  '@metamask/signature-controller',
  '@metamask/transaction-controller',
  '@metamask/wallet',
];
const ETHEREUMJS_RESOLUTIONS = {
  '@ethereumjs/common-v10': '@ethereumjs/common',
  '@ethereumjs/common@npm:^10.1.3': '@ethereumjs/common',
  '@ethereumjs/tx-v10': '@ethereumjs/tx',
};
const EXTENSION_RESOLUTIONS = {
  '@metamask/accounts-controller': '@metamask/accounts-controller',
  '@metamask/keyring-controller': '@metamask/keyring-controller',
  '@metamask/signature-controller': '@metamask/signature-controller',
  '@metamask/transaction-controller': '@metamask/transaction-controller',
};

const target = process.argv[2];
const packageFile = 'package.json';
const json = JSON.parse(fs.readFileSync(packageFile, 'utf8'));
const link = (name) => `file:./.pq-packages/${name}`;

const resolutions = { ...ETHEREUMJS_RESOLUTIONS };
const dependencies = [];
if (target === 'extension') {
  Object.assign(resolutions, EXTENSION_RESOLUTIONS);
  dependencies.push(...CORE_PACKAGES);
} else if (target !== 'core') {
  throw new Error('Usage: node link.mjs <core | extension>');
}

for (const name of new Set([...Object.values(resolutions), ...dependencies])) {
  const [version] = fs.readdirSync(path.join(STORE, name));
  fs.cpSync(path.join(STORE, name, version), path.join('.pq-packages', name), { recursive: true });
  console.log(`Linked ${name}@${version}`);
}
for (const name of dependencies) json.dependencies[name] = link(name);
for (const [from, name] of Object.entries(resolutions)) json.resolutions[from] = link(name);

fs.writeFileSync(packageFile, `${JSON.stringify(json, null, 2)}\n`);
