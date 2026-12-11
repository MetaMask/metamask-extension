---
name: pq-poc
description: Run the MetaMask post-quantum (PQ) accounts proof of concept locally with Docker, from nothing to a browser with MetaMask on a local devnet with funded accounts. Use when asked to set up, start, open, check, stop or reset the PQ PoC, or to "follow" this file.
---

# MetaMask post-quantum accounts PoC

_⚠️ **Experimental proof of concept only.** Everything runs locally on a throwaway devnet with a public test SRP._

You'll take the user from nothing to a Chromium window with MetaMask, unlocked on **PQ Devnet** with funded accounts,
ready to try quantum-safe accounts (ML-DSA-44, leanSPHINCS and SLH-DSA). Everything comes prebuilt in one Docker
image:

- a local [EIP-8141](https://eips.ethereum.org/EIPS/eip-8141) devnet (geth `hegota-devnet-0` with PQ protocol verifiers) with
  the PQ contracts deployed;
- the Frame Scan block explorer, to inspect transactions and their frames;
- MetaMask built from the PoC branches, with a wallet already on PQ Devnet.

## How to run it

- **Tell the user the plan first:** 5 steps, a few minutes the first time (mostly the download), seconds after that.
- **Show progress.** Before each step, say what it does in one line, e.g. "Step 3/5: starting the devnet". After it,
  relay its `✓` lines as they are (or a short summary when there are many), then move on.
- **On a `✗`,** stop and tell the user what failed and the fix the message suggests. Don't change any files to work
  around it.
- **Only use the public test SRP the wallet comes with.** Never enter a real SRP or private key.

## Steps

### 1. Check Docker and Node.js

```sh
docker info --format '{{.ServerVersion}}' && node --version
```

Both must work, with Node.js 20 or later. If not, tell the user what to install, then stop:

- **Docker:** Docker Desktop, or on macOS the open source `brew install colima docker && colima start`.
- **Node.js:** https://nodejs.org (it runs Playwright to open the browser).

### 2. Install

In the folder the user wants (the current one by default):

```sh
mkdir -p pq-poc && docker run --rm --pull always --user "$(id -u):$(id -g)" -v "$PWD/pq-poc:/out" \
  ghcr.io/matthewwalsh0/pq-poc install
```

This downloads the image and copies MetaMask and the scripts to `pq-poc/`. Run everything else from there.

If the user already runs something on port 8545 (RPC) or 8780 (explorer), add `-e RPC_PORT=<port>` and/or
`-e EXPLORER_PORT=<port>` before the image name. Step 3 tells you if a port is busy.

### 3. Start the devnet

```sh
pq-poc/pq-poc.sh start
```

Starts the devnet and Frame Scan in a container, checking each part as it comes up: chain ID, new blocks, each
contract, the explorer and the funded accounts. Ends with a `Ready` block.

### 4. Test it

```sh
pq-poc/pq-poc.sh check
```

Tests everything the way MetaMask and the browser reach it: the devnet answers and makes blocks, the contracts exist,
the explorer page loads and shows a real transaction, each account has its ETH, and MetaMask points at this devnet.
Relay the groups and their `✓` lines. It ends with `All checks passed`.

### 5. Open MetaMask

```sh
pq-poc/pq-poc.sh open
```

The first time, installs Playwright and its Chromium (a few minutes), then opens Chromium with MetaMask and unlocks
the wallet. The window stays open.

## Hand over

Relay the `Ready to test` block (password, SRP, RPC and explorer URLs), then suggest what to try:

- **Upgrade an account:** account details → Smart account → switch PQ Devnet on. On the confirmation, tick
  "Post-quantum", choose the algorithm, and optionally disable the ECDSA key.
- **New PQ account:** account list → Add wallet → "Create post-quantum account", choosing the algorithm. The first 5 of
  each algorithm are already funded.
- **Send:** send ETH from an upgraded or PQ account; it's sent as a PQ frame transaction.
- **Inspect:** open a transaction in the block explorer (Frame Scan) to see its frames and verified signatures.

## Later

All from the `pq-poc` folder:

| Command | What it does |
|---|---|
| `./pq-poc.sh start` then `./pq-poc.sh open` | Start again, e.g. after a reboot; the chain and wallet are kept |
| `./pq-poc.sh check` | Test that everything works |
| `./pq-poc.sh status` | What's running, plus the password and SRP |
| `./pq-poc.sh stop` | Close Chromium and stop the devnet |
| `./pq-poc.sh reset` | Stop, then delete the chain and the browser profile; the next start is fresh |
| `./pq-poc.sh logs` | The devnet and explorer logs, to debug |

To update to a newer image, run `./pq-poc.sh reset`, then step 2 again.
