#!/usr/bin/env bash
# EXPERIMENTAL. Runs the MetaMask post-quantum accounts proof of concept from the folder the pq-poc image installed
# to: the Frame PQ, Base PQ and Monad PQ devnets with a Frame Scan each in Docker, and Chromium with MetaMask on the
# host.
#
# Usage: ./pq-poc.sh <command>
#   start    start the devnets and Frame Scans (new chains the first time)
#   check    test the devnets, Frame Scans, the funded accounts and the extension from this machine
#   open     open Chromium with MetaMask, unlocked on PQ Devnet
#   status   show what is running
#   stop     stop Chromium and the devnets (the chains are kept)
#   reset    stop, then delete the chains and the browser profile, and give the wallet a new random SRP (the next start
#            is fresh)
#   logs     show the devnet logs
set -euo pipefail
cd "$(dirname "$0")"

CONTAINER=pq-poc
VOLUME=pq-poc-chain
PROFILE=chrome-profile

source config.env
# Installs of single-chain images have no Base and Monad ports.
: "${BASE_RPC_PORT:=8546}" "${BASE_EXPLORER_PORT:=8781}" "${MONAD_RPC_PORT:=8547}" "${MONAD_EXPLORER_PORT:=8782}"
export BASE_EXPLORER_PORT BASE_RPC_PORT CDP_PORT EXPLORER_PORT MONAD_EXPLORER_PORT MONAD_RPC_PORT RPC_PORT
export npm_config_loglevel=error
RPC_URL=http://127.0.0.1:$RPC_PORT
EXPLORER_URL=http://127.0.0.1:$EXPLORER_PORT
BASE_RPC_URL=http://127.0.0.1:$BASE_RPC_PORT
BASE_EXPLORER_URL=http://127.0.0.1:$BASE_EXPLORER_PORT
MONAD_RPC_URL=http://127.0.0.1:$MONAD_RPC_PORT
MONAD_EXPLORER_URL=http://127.0.0.1:$MONAD_EXPLORER_PORT

tick() { echo "✓ $*"; }
fail() {
  echo "✗ $*"
  exit 1
}

running() { [[ "$(docker inspect -f '{{.State.Running}}' $CONTAINER 2> /dev/null)" == true ]]; }

port_in_use() { (echo > "/dev/tcp/127.0.0.1/$1") 2> /dev/null; }

need_docker() {
  command -v docker > /dev/null || fail "Docker is not installed (Docker Desktop, or: brew install colima docker && colima start)"
  docker info > /dev/null 2>&1 || fail "Docker is not running (start Docker Desktop, or: colima start)"
}

need_node() {
  command -v node > /dev/null || fail "Node.js 20 or later is not installed (https://nodejs.org)"
  (($(node -p 'process.versions.node.split(".")[0]') >= 20)) || fail "Node.js $(node -v) is too old, need 20 or later"
}

start() {
  need_docker
  if running; then
    tick "Devnets already running"
    sed -n '/^Ready$/,$p' < <(docker logs $CONTAINER 2>&1)
    return
  fi
  docker rm -f $CONTAINER > /dev/null 2>&1 || true
  for port in "$RPC_PORT" "$EXPLORER_PORT" "$BASE_RPC_PORT" "$BASE_EXPLORER_PORT" "$MONAD_RPC_PORT" "$MONAD_EXPLORER_PORT"; do
    port_in_use "$port" && fail "Port $port is in use. Stop what uses it, or install again with other ports (see SKILL.md)"
  done
  if ! docker volume inspect $VOLUME > /dev/null 2>&1; then
    # New chains need a new wallet, as the old one has the old chains' transactions.
    rm -rf "$PROFILE"
  fi
  if ! docker image inspect "$IMAGE" > /dev/null 2>&1; then
    echo "Downloading $IMAGE (once, a few hundred MB)"
    docker pull -q "$IMAGE" > /dev/null
    tick "Downloaded $IMAGE"
  fi
  docker run -d --name $CONTAINER -v $VOLUME:/data -e "WALLET_SRP=$(sed -n 's/.*"srp": "\(.*\)".*/\1/p' wallet.json)" \
    -p "127.0.0.1:$RPC_PORT:8545" -p "127.0.0.1:$EXPLORER_PORT:8780" \
    -p "127.0.0.1:$BASE_RPC_PORT:8546" -p "127.0.0.1:$BASE_EXPLORER_PORT:8781" \
    -p "127.0.0.1:$MONAD_RPC_PORT:8547" -p "127.0.0.1:$MONAD_EXPLORER_PORT:8782" \
    -e "PUBLIC_RPC_URL=$RPC_URL" -e "PUBLIC_EXPLORER_URL=$EXPLORER_URL" \
    -e "PUBLIC_BASE_RPC_URL=$BASE_RPC_URL" -e "PUBLIC_BASE_EXPLORER_URL=$BASE_EXPLORER_URL" \
    -e "PUBLIC_MONAD_RPC_URL=$MONAD_RPC_URL" -e "PUBLIC_MONAD_EXPLORER_URL=$MONAD_EXPLORER_URL" "$IMAGE" > /dev/null

  local printed=0 logs
  for _ in $(seq 1 180); do
    logs=$(docker logs $CONTAINER 2>&1)
    if [[ -n $logs ]]; then
      tail -n +$((printed + 1)) <<< "$logs"
      printed=$(wc -l <<< "$logs")
    fi
    grep -q '^Ready$' <<< "$logs" && return
    if grep -q '^✗' <<< "$logs" || ! running; then
      fail "The devnets did not start. Run ./pq-poc.sh logs for details, ./pq-poc.sh reset to start again"
    fi
    sleep 1
  done
  fail "The devnets did not start in 3 minutes. Run ./pq-poc.sh logs for details"
}

open_browser() {
  need_node
  running || fail "The devnets are not running, run ./pq-poc.sh start first"
  if [[ "$(node -p 'try { require("./node_modules/playwright/package.json").version } catch { "" }')" != \
    "$(node -p 'require("./package.json").dependencies.playwright')" ]]; then
    echo "Installing Playwright (once)"
    npm install --silent --no-audit --no-fund > /dev/null
    tick "Playwright $(node -p 'require("./node_modules/playwright/package.json").version')"
  fi
  npx playwright install chromium > /dev/null
  tick "Chromium for Playwright"
  node open.mjs
}

stop() {
  if [[ -f chrome.pid ]]; then
    kill "$(cat chrome.pid)" 2> /dev/null && tick "Chromium stopped"
    rm -f chrome.pid
  fi
  need_docker
  if docker inspect $CONTAINER > /dev/null 2>&1; then
    docker stop -t 20 $CONTAINER > /dev/null
    docker rm $CONTAINER > /dev/null
    tick "Devnets stopped (the chains are kept)"
  fi
}

status() {
  need_docker
  if running; then
    tick "Frame PQ devnet running: RPC $RPC_URL, explorer $EXPLORER_URL"
    tick "Base PQ devnet running: RPC $BASE_RPC_URL, explorer $BASE_EXPLORER_URL"
    tick "Monad PQ devnet running: RPC $MONAD_RPC_URL, explorer $MONAD_EXPLORER_URL"
  else
    echo "- Devnets stopped"
  fi
  if [[ -f chrome.pid ]] && kill -0 "$(cat chrome.pid)" 2> /dev/null; then
    tick "Chromium running (DevTools port $CDP_PORT)"
  else
    echo "- Chromium closed"
  fi
  node -e 'const w = require("./wallet.json"); console.log(`  Password:  ${w.password}\n  SRP:       ${w.srp}`)'
}

case ${1:-} in
  start) start ;;
  check)
    need_node
    node check.mjs
    ;;
  open) open_browser ;;
  status) status ;;
  stop) stop ;;
  reset)
    stop
    docker volume rm $VOLUME > /dev/null 2>&1 || true
    rm -rf "$PROFILE"
    tick "Chains and browser profile deleted, the next start is fresh"
    need_node
    node wallet.mjs new
    ;;
  logs)
    need_docker
    docker logs $CONTAINER 2>&1
    docker exec $CONTAINER sh -c 'tail -n 30 /data/*/geth.log /data/*/frame-scan.log'
    ;;
  *)
    sed -n '/^# Usage/,/^set /p' "$0" | sed '$d; s/^# \{0,1\}//'
    exit 1
    ;;
esac
