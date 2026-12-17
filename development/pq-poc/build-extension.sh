#!/usr/bin/env bash
# EXPERIMENTAL. Builds the extension for the pq-poc image (see Dockerfile): a dev build whose wallet already exists on
# first run, imported from TEST_SRP with PASSWORD, with 5 accounts, the Base PQ and Monad PQ devnets, the public Hegota
# devnet-0, and PQ Devnet (the frame devnet) selected.
#
# Usage: development/pq-poc/build-extension.sh (from the root of the extension, after link.mjs and yarn install)
# Env: PASSWORD, TEST_SRP
set -euo pipefail

WITH_STATE='{"withAccounts":5,"withConfirmedTransactions":0,"withContacts":0,"withErc20Tokens":false,"withNetworks":false,"withNfts":0,"withPreferences":true,"withUnreadNotifications":0,"withNetwork":{"blockExplorerUrl":"http://127.0.0.1:8780/#","chainId":"0x539","name":"PQ Devnet","rpcUrl":"http://127.0.0.1:8545"},"withExtraNetworks":[{"blockExplorerUrl":"http://127.0.0.1:8781/#","chainId":"0x509d889","name":"Base PQ Devnet","rpcUrl":"http://127.0.0.1:8546"},{"blockExplorerUrl":"http://127.0.0.1:8782/#","chainId":"0x4eaf","name":"Monad PQ Devnet","rpcUrl":"http://127.0.0.1:8547"},{"blockExplorerUrl":"https://dora.hegota-devnet-0.ethpandaops.io","chainId":"0x2a0f1895","name":"Hegota devnet-0","rpcUrl":"https://rpc.hegota-devnet-0.ethpandaops.io"}]}'

[[ -f .metamaskrc ]] || cp .metamaskrc.dist .metamaskrc

# The build reads the commit from git.
[[ -e .git ]] || { git init -q && git -c user.name=pq-poc -c user.email=pq-poc@localhost commit -q --allow-empty -m pq-poc; }

# The dev build makes SLH-DSA signing ~10x slower through webpack's module getters, so it uses a pre-bundled copy.
echo "export * from '@noble/post-quantum/slh-dsa.js';" |
  node_modules/.bin/esbuild --bundle --format=esm --outfile=.pq-packages/slh-dsa.mjs --log-level=warning
node - << 'EOF'
const fs = require('fs');
const file = 'development/webpack/webpack.config.ts';
const marker = '// #endregion conditionally remove developer tooling';
const config = fs
  .readFileSync(file, 'utf8')
  .replace(/^\s*'@noble\/post-quantum\/slh-dsa\.js\$':.*\n/gmu, '');
if (!config.includes(marker)) throw new Error(`${marker} not found in ${file}`);
const alias = `'@noble/post-quantum/slh-dsa.js$': join(projectRoot, '.pq-packages/slh-dsa.mjs'),`;
fs.writeFileSync(file, config.replace(`${marker}\n`, () => `${marker}\n      ${alias}\n`));
EOF

NODE_OPTIONS=--max-old-space-size=6144 WITH_STATE=$WITH_STATE yarn build:dev

find dist/chrome -name '*.map' -delete
[[ -f dist/chrome/manifest.json ]] || { echo "dist/chrome/manifest.json is missing" >&2; exit 1; }
! grep -rls "webpackMissingModule" dist/chrome || { echo "The build has unresolved modules" >&2; exit 1; }
grep -rqs "SLH-DSA-SHA2-128s" dist/chrome || { echo "The build has no PQ keyrings" >&2; exit 1; }
for network in "PQ Devnet" "Base PQ Devnet" "Monad PQ Devnet" "Hegota devnet-0"; do
  grep -rqs "$network" dist/chrome || { echo "The build has no $network wallet state" >&2; exit 1; }
done
du -sh dist/chrome
