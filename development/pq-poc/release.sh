#!/usr/bin/env bash
# EXPERIMENTAL. Builds the pq-devnet and pq-poc images of the post-quantum accounts proof of concept from the
# poc-post-quantum branches on GitHub, for linux/amd64 and linux/arm64, and pushes them. Run `docker login ghcr.io`
# first, and make the packages public on GitHub after the first push.
#
# Usage: development/pq-poc/release.sh [tag] (default latest)
# Env: REGISTRY (ghcr.io/matthewwalsh0), PLATFORMS (linux/amd64,linux/arm64)
set -euo pipefail

TAG=${1:-latest}
REGISTRY=${REGISTRY:-ghcr.io/matthewwalsh0}
PLATFORMS=${PLATFORMS:-linux/amd64,linux/arm64}
BUILDER=pq-poc-release

# Multi-platform builds need a container builder, and emulation for the steps that run on the other platform.
docker buildx inspect $BUILDER > /dev/null 2>&1 || docker buildx create --name $BUILDER --driver docker-container > /dev/null
docker run --rm --privileged tonistiigi/binfmt --install arm64,amd64 > /dev/null

echo "Building $REGISTRY/pq-devnet:$TAG"
docker buildx build --builder $BUILDER --platform "$PLATFORMS" --push \
  -f pq-devnet/Dockerfile -t "$REGISTRY/pq-devnet:$TAG" \
  "https://github.com/matthewwalsh0/go-ethereum.git#poc-post-quantum"

echo "Building $REGISTRY/pq-poc:$TAG"
docker buildx build --builder $BUILDER --platform "$PLATFORMS" --push \
  -f development/pq-poc/Dockerfile -t "$REGISTRY/pq-poc:$TAG" --build-arg "DEVNET_IMAGE=$REGISTRY/pq-devnet:$TAG" \
  "https://github.com/MetaMask/metamask-extension.git#poc-post-quantum"

echo "✓ Pushed $REGISTRY/pq-devnet:$TAG and $REGISTRY/pq-poc:$TAG"
