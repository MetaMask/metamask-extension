#!/usr/bin/env bash
# EXPERIMENTAL. Funds the wallet of the pq-poc image on copies of the devnet chains (see Dockerfile): its first 5
# accounts with 5 ETH on every chain, and its first 5 new PQ accounts of each algorithm with 1 ETH on their chain,
# listed in /pq-accounts.txt. Writes the funded accounts of each chain to <snapshot>/<chain>/accounts.txt as lines of:
# <address> <ether> <funding tx> <label>
#
# Usage: fund.sh <snapshot> (with a <chain>/ directory per chain of the devnet image: frame, base, monad)
# Env: TEST_SRP
set -euo pipefail

SNAPSHOT=$1
# Foundry test key 0, funded in the genesis of every chain.
KEY=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80
declare -A GENESIS=([frame]=genesis.json [base]=genesis-base.json [monad]=genesis-monad.json)
declare -A RPC_PORT=([frame]=8545 [base]=8546 [monad]=8547)
declare -A P2P_PORT=([frame]=30303 [base]=30304 [monad]=30305)
declare -A AUTHRPC_PORT=([frame]=8551 [base]=8552 [monad]=8553)
CHAINS=$(for chain in frame base monad; do [[ -f $SNAPSHOT/$chain/id ]] && echo $chain; done | paste -sd, -)
[[ -n $CHAINS ]] || { echo "No chains in $SNAPSHOT" >&2; exit 1; }

fund() {
  local chain=$1 address=$2 ether=$3 label=$4 rpc=http://127.0.0.1:${RPC_PORT[$1]} tx
  tx=$(cast send --json --rpc-url "$rpc" --private-key $KEY "$address" --value "${ether}ether" |
    grep -o '"transactionHash":"0x[0-9a-f]*"' | head -1 | cut -d'"' -f4)
  [[ "$(cast balance --rpc-url "$rpc" --ether "$address")" == "$ether.000000000000000000" ]] ||
    { echo "$label $address was not funded on $chain" >&2; exit 1; }
  echo "$address $ether $tx $label" | tee -a "$SNAPSHOT/$chain/accounts.txt"
}

for chain in ${CHAINS//,/ }; do
  GETH=geth GENESIS=${GENESIS[$chain]} DATADIR=$SNAPSHOT/$chain RPC_PORT=${RPC_PORT[$chain]} \
    P2P_PORT=${P2P_PORT[$chain]} AUTHRPC_PORT=${AUTHRPC_PORT[$chain]} /pq-devnet/start.sh > /tmp/geth-$chain.log 2>&1 &
  echo $! > /tmp/geth-$chain.pid
  for _ in $(seq 1 60); do cast chain-id --rpc-url http://127.0.0.1:${RPC_PORT[$chain]} > /dev/null 2>&1 && break; sleep 1; done

  : > "$SNAPSHOT/$chain/accounts.txt"
  for index in 0 1 2 3 4; do
    fund "$chain" "$(cast wallet address --mnemonic "$TEST_SRP" --mnemonic-index $index)" 5 "Account $((index + 1))"
  done
done

declare -A counts
while read -r chain address algorithm; do
  [[ ",$CHAINS," == *",$chain,"* ]] || continue
  counts[$algorithm]=$((${counts[$algorithm]:-0} + 1))
  fund "$chain" "$address" 1 "New $algorithm account ${counts[$algorithm]}"
done < /pq-accounts.txt

for chain in ${CHAINS//,/ }; do
  geth=$(cat /tmp/geth-$chain.pid)
  kill -INT "$geth"
  wait "$geth" || true
  cat /proc/sys/kernel/random/uuid > "$SNAPSHOT/$chain/id"
  # geth makes its data directory private, but `install` runs as the host user to copy the account lists.
  chmod 755 "$SNAPSHOT/$chain"
done
