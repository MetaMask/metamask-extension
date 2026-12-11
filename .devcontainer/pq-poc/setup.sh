#!/usr/bin/env bash
# EXPERIMENTAL. Sets up the PQ accounts PoC codespace once, when it is created: installs the pq-poc image to ~/pq-poc,
# and Playwright's Chromium with the libraries it needs.
#
# Env: IMAGE (the pq-poc image, default ghcr.io/matthewwalsh0/pq-poc:latest)
set -euo pipefail

IMAGE=${IMAGE:-ghcr.io/matthewwalsh0/pq-poc:latest}
DIR=$HOME/pq-poc

for _ in $(seq 1 60); do docker info > /dev/null 2>&1 && break; sleep 1; done

mkdir -p "$DIR"
docker run --rm --pull always --user "$(id -u):$(id -g)" -v "$DIR:/out" -e "IMAGE=$IMAGE" "$IMAGE" install

cd "$DIR"
npm install --silent --no-audit --no-fund
sudo env "PATH=$PATH" npx playwright install-deps chromium > /dev/null
npx playwright install chromium > /dev/null
echo "✓ Playwright's Chromium"
