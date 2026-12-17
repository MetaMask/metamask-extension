---
name: pq-poc
description: Run the MetaMask post-quantum (PQ) accounts proof of concept locally with Docker, from nothing to a browser with MetaMask on local Frame PQ, Base PQ and Monad PQ devnets with funded accounts. Use when asked to set up, start, open, check, stop or reset the PQ PoC, or to "follow" this file.
---

# MetaMask post-quantum accounts PoC

_⚠️ **Experimental proof of concept only.** Everything runs locally on throwaway devnets with a random test SRP per install._

You'll take the user from nothing to a Chromium window with MetaMask, unlocked on **PQ Devnet** with funded accounts,
ready to try quantum-safe accounts (ML-DSA-65, leanSPHINCS and SLH-DSA) on three local chains. Everything comes
prebuilt in one Docker image:

- **PQ Devnet** (Frame PQ, chain ID 1337, port 8545): an [EIP-8141](https://eips.ethereum.org/EIPS/eip-8141) frame
  transaction devnet (geth `hegota-devnet-0` with PQ protocol verifiers) with the PQ contracts deployed;
- **Base PQ Devnet** (chain ID 84531337, port 8546): a theoretical Base PQ flow, emulated in the PoC geth, with
  [EIP-8430](https://github.com/ethereum/EIPs/pull/12385) transactions (type 0x79), where an upgraded EOA signs with a PQ
  key registered as a signer of its PQ Lean DeleGator (ML-DSA-65 and SLH-DSA);
- **Monad PQ Devnet** (chain ID 20143, port 8547): a theoretical Monad PQ flow, emulated in the PoC geth, with native PQ
  accounts (ML-DSA-65 and SLH-DSA) following Monad's draft flexible authentication;
- a Frame Scan block explorer per chain (ports 8780, 8781 and 8782), to inspect transactions and their frames;
- the public **Hegota devnet-0** (chain ID 705632405), with the PQ contracts deployed and leanSPHINCS as its only PQ
  algorithm; its accounts aren't funded, so send them ETH (e.g. from its faucet) to try it;
- MetaMask built from the PoC branches, with a wallet already on all four networks.

## How to run it

- **Tell the user the plan first:** 5 steps, a few minutes the first time (mostly the download), seconds after that.
- **Show progress.** Before each step, say what it does in one line, e.g. "Step 3/5: starting the devnet". After it,
  relay its `✓` lines as they are (or a short summary when there are many), then move on.
- **On a `✗`,** stop and tell the user what failed and the fix the message suggests. Don't change any files to work
  around it.
- **Only use the random test SRP the wallet comes with.** Never enter a real SRP or private key.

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

If the user already runs something on ports 8545-8547 (RPCs) or 8780-8782 (explorers), add `-e <VARIABLE>=<port>`
before the image name for each busy port: `RPC_PORT`, `BASE_RPC_PORT`, `MONAD_RPC_PORT`, `EXPLORER_PORT`,
`BASE_EXPLORER_PORT` or `MONAD_EXPLORER_PORT`. Step 3 tells you if a port is busy.

### 3. Start the devnets

```sh
pq-poc/pq-poc.sh start
```

Starts the three devnets and their Frame Scans in one container, checking each part as it comes up: chain ID, new
blocks, each contract, the explorer and the funded accounts. Ends with a `Ready` block.

### 4. Test it

```sh
pq-poc/pq-poc.sh check
```

Tests everything the way MetaMask and the browser reach it, for each chain: the devnet answers and makes blocks, the
contracts exist, the explorer page loads and shows a real transaction, each account has its ETH, and MetaMask points at
these devnets.
Relay the groups and their `✓` lines. It ends with `All checks passed`.

### 5. Open MetaMask

```sh
pq-poc/pq-poc.sh open
```

The first time, installs Playwright and its Chromium (a few minutes), then opens Chromium with MetaMask and unlocks
the wallet. The window stays open.

## Hand over

Relay the `Ready to test` block (password, SRP, RPC and explorer URLs), then suggest what to try. Algorithms a network
doesn't support are greyed out.

- **Upgrade an account:** account details → Smart account → switch PQ Devnet, Base PQ Devnet or Hegota devnet-0 on. On the
  confirmation, tick "Post-quantum", choose the algorithm, and optionally disable the ECDSA key.
- **New PQ account:** select PQ Devnet or Monad PQ Devnet as the network, then account list → Add wallet → "Create
  post-quantum account", choosing the algorithm. The first 5 of each algorithm are already funded on their chain. On
  PQ Devnet and Hegota devnet-0, optionally pick a funded account under "Deploy now" to deploy it straight away; on
  Hegota this is needed, as its mempool rejects an account deploying itself.
- **Send:** send ETH from an upgraded or PQ account. On PQ Devnet it's a frame transaction, on Base PQ Devnet an
  EIP-8430 transaction (type 0x79), and on Monad PQ Devnet a native PQ transaction (type 0x40). Tick "Sign with
  original key" on the confirmation to force an ECDSA signature instead.
- **Inspect:** open a transaction in the chain's block explorer (Frame Scan) to see its frames and signatures, or
  Dora on Hegota devnet-0.

## Later

All from the `pq-poc` folder:

| Command | What it does |
|---|---|
| `./pq-poc.sh start` then `./pq-poc.sh open` | Start again, e.g. after a reboot; the chains and wallet are kept |
| `./pq-poc.sh check` | Test that everything works |
| `./pq-poc.sh status` | What's running, plus the password and SRP |
| `./pq-poc.sh stop` | Close Chromium and stop the devnets |
| `./pq-poc.sh reset` | Stop, then delete the chains and the browser profile, with a new random SRP; the next start is fresh |
| `./pq-poc.sh logs` | The devnet and explorer logs, to debug |

To update to a newer image, run `./pq-poc.sh reset`, then step 2 again.
