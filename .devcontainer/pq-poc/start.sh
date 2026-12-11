#!/usr/bin/env bash
# EXPERIMENTAL. Starts the PQ accounts PoC each time the codespace starts: the devnet, then Chromium with MetaMask on
# the desktop.
set -euo pipefail

cd "$HOME/pq-poc"

for _ in $(seq 1 60); do docker info > /dev/null 2>&1 && break; sleep 1; done
./pq-poc.sh start
./pq-poc.sh check

for _ in $(seq 1 60); do [[ -S /tmp/.X11-unix/X1 ]] && break; sleep 1; done
./pq-poc.sh open
