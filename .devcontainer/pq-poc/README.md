# MetaMask post-quantum accounts PoC

_⚠️ **Experimental proof of concept only.** Everything runs in this codespace on a throwaway devnet with a public test SRP._

## Open MetaMask

1. Open the **Ports** tab and the globe icon of **Desktop (MetaMask)** (port 6080), then click **Connect**.
2. Chromium is open on the desktop with MetaMask, unlocked on **PQ Devnet** with 5 funded accounts.

If Chromium is not there yet, the codespace is still starting: wait a minute, or follow it in the terminal with
**View Creation Log**.

| | |
|---|---|
| Password | `pq-poc-password` |
| SRP | `spread raise short crane omit tent fringe mandate neglect detail suspect cradle` (public test SRP) |
| Block explorer | Frame Scan, at `http://127.0.0.1:8780` in Chromium |

## What to try

- **Upgrade an account:** account details → Smart account → switch PQ Devnet on. On the confirmation, tick
  "Post-quantum", choose the algorithm, and optionally disable the ECDSA key.
- **New PQ account:** account list → Add wallet → "Create post-quantum account", choosing the algorithm. The first 5 of
  each algorithm are already funded.
- **Send:** send ETH from an upgraded or PQ account; it's sent as a PQ frame transaction.
- **Inspect:** open a transaction in the block explorer to see its frames and verified signatures.

## Commands

In a terminal, from `~/pq-poc`:

| Command | What it does |
|---|---|
| `./pq-poc.sh open` | Open Chromium with MetaMask again, if you closed it |
| `./pq-poc.sh check` | Test the devnet, the explorer, the accounts and MetaMask |
| `./pq-poc.sh status` | What's running |
| `./pq-poc.sh reset` then `bash /workspaces/metamask-extension/.devcontainer/pq-poc/start.sh` | Start again with a new chain and wallet |

Codespaces stop after 30 minutes idle; the chain and wallet are kept. Delete the codespace when you're done at
https://github.com/codespaces.
