#!/usr/bin/env bash
# EXPERIMENTAL. Runs the MetaMask post-quantum accounts proof of concept from the folder the pq-poc image installed
# to: the devnet with Frame Scan in Docker, and Chromium with MetaMask on the host.
#
# Usage: ./pq-poc.sh <command>
#   start    start the devnet and Frame Scan (a new chain the first time)
#   check    test the devnet, Frame Scan, the funded accounts and the extension from this machine
#   open     open Chromium with MetaMask, unlocked on PQ Devnet
#   status   show what is running
#   stop     stop Chromium and the devnet (the chain is kept)
#   reset    stop, then delete the chain and the browser profile (the next start is fresh)
#   logs     show the devnet logs
set -euo pipefail
cd "$(dirname "$0")"

CONTAINER=pq-poc
VOLUME=pq-poc-chain
PROFILE=chrome-profile

source config.env
export CDP_PORT EXPLORER_PORT RPC_PORT
export npm_config_loglevel=error
RPC_URL=http://127.0.0.1:$RPC_PORT
EXPLORER_URL=http://127.0.0.1:$EXPLORER_PORT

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
    tick "Devnet already running"
    sed -n '/^Ready$/,$p' < <(docker logs $CONTAINER 2>&1)
    return
  fi
  docker rm -f $CONTAINER > /dev/null 2>&1 || true
  for port in "$RPC_PORT" "$EXPLORER_PORT"; do
    port_in_use "$port" && fail "Port $port is in use. Stop what uses it, or install again with other ports (see SKILL.md)"
  done
  if ! docker volume inspect $VOLUME > /dev/null 2>&1; then
    # A new chain needs a new wallet, as the old one has the old chain's transactions.
    rm -rf "$PROFILE"
  fi
  if ! docker image inspect "$IMAGE" > /dev/null 2>&1; then
    echo "Downloading $IMAGE (once, a few hundred MB)"
    docker pull -q "$IMAGE" > /dev/null
    tick "Downloaded $IMAGE"
  fi
  docker run -d --name $CONTAINER -v $VOLUME:/data \
    -p "127.0.0.1:$RPC_PORT:8545" -p "127.0.0.1:$EXPLORER_PORT:8780" \
    -e "PUBLIC_RPC_URL=$RPC_URL" -e "PUBLIC_EXPLORER_URL=$EXPLORER_URL" "$IMAGE" > /dev/null

  local printed=0 logs
  for _ in $(seq 1 180); do
    logs=$(docker logs $CONTAINER 2>&1)
    if [[ -n $logs ]]; then
      tail -n +$((printed + 1)) <<< "$logs"
      printed=$(wc -l <<< "$logs")
    fi
    grep -q '^Ready$' <<< "$logs" && return
    if grep -q '^✗' <<< "$logs" || ! running; then
      fail "The devnet did not start. Run ./pq-poc.sh logs for details, ./pq-poc.sh reset to start again"
    fi
    sleep 1
  done
  fail "The devnet did not start in 3 minutes. Run ./pq-poc.sh logs for details"
}

open_browser() {
  need_node
  running || fail "The devnet is not running, run ./pq-poc.sh start first"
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
    tick "Devnet stopped (the chain is kept)"
  fi
}

status() {
  need_docker
  if running; then
    tick "Devnet running: RPC $RPC_URL, explorer $EXPLORER_URL"
  else
    echo "- Devnet stopped"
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
    tick "Chain and browser profile deleted, the next start is fresh"
    ;;
  logs)
    need_docker
    docker logs $CONTAINER 2>&1
    docker exec $CONTAINER sh -c 'tail -n 30 /data/devnet.log /data/frame-scan.log'
    ;;
  *)
    sed -n '/^# Usage/,/^set /p' "$0" | sed '$d; s/^# \{0,1\}//'
    exit 1
    ;;
esac
