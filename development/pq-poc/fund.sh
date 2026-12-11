#!/usr/bin/env bash
# EXPERIMENTAL. Funds the wallet of the pq-poc image on a copy of the devnet chain (see Dockerfile): its first 5
# accounts with 5 ETH, and its first 5 new PQ accounts of each algorithm with 1 ETH, listed in /pq-accounts.txt.
# Writes the funded accounts to <datadir>/accounts.txt as lines of: <address> <ether> <funding tx> <label>
#
# Usage: fund.sh <datadir>
# Env: TEST_SRP
set -euo pipefail

DATADIR=$1
RPC=http://127.0.0.1:8545
# Foundry test key 0, funded in the devnet genesis.
KEY=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80
export ETH_RPC_URL=$RPC

GETH=geth DATADIR=$DATADIR /pq-devnet/start.sh > /tmp/geth.log 2>&1 &
geth=$!
for _ in $(seq 1 60); do cast chain-id > /dev/null 2>&1 && break; sleep 1; done

fund() {
  local address=$1 ether=$2 label=$3 tx
  tx=$(cast send --json --private-key $KEY "$address" --value "${ether}ether" |
    grep -o '"transactionHash":"0x[0-9a-f]*"' | head -1 | cut -d'"' -f4)
  [[ "$(cast balance --ether "$address")" == "$ether.000000000000000000" ]] ||
    { echo "$label $address was not funded" >&2; exit 1; }
  echo "$address $ether $tx $label" | tee -a "$DATADIR/accounts.txt"
}

: > "$DATADIR/accounts.txt"
for index in 0 1 2 3 4; do
  fund "$(cast wallet address --mnemonic "$TEST_SRP" --mnemonic-index $index)" 5 "Account $((index + 1))"
done
declare -A counts
while read -r algorithm address; do
  counts[$algorithm]=$((${counts[$algorithm]:-0} + 1))
  fund "$address" 1 "New $algorithm account ${counts[$algorithm]}"
done < /pq-accounts.txt

kill -INT $geth
wait $geth || true
cat /proc/sys/kernel/random/uuid > "$DATADIR/id"
