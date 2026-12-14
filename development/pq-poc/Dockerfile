# syntax=docker/dockerfile:1
# EXPERIMENTAL. The MetaMask post-quantum accounts proof of concept in one image: the pq-devnet image (the Frame PQ,
# Base PQ and Monad PQ devnets on geth with the PQ contracts, and a Frame Scan each) plus a dev build of this extension
# with the unreleased core and EthereumJS packages, a wallet already on PQ Devnet with the Base PQ and Monad PQ devnets,
# and its accounts funded on every chain.
#
# Build from the root of this repository:
#   docker build -f development/pq-poc/Dockerfile -t pq-poc .
# To use local checkouts rather than the GitHub branches, add --build-context core=<path> or
# --build-context ethereumjs=<path>, and --build-arg DEVNET_IMAGE=<image> for a local devnet image.
#
# Run `docker run --rm -v "$PWD/pq-poc:/out" pq-poc install` to copy the extension and the scripts to start it to the
# host, then see SKILL.md. Run without arguments to start the devnets as in the pq-devnet image.

ARG DEVNET_IMAGE=ghcr.io/matthewwalsh0/pq-devnet:latest

FROM scratch AS ethereumjs
ADD https://github.com/matthewwalsh0/ethereumjs-monorepo.git#poc-post-quantum /

FROM scratch AS core
ADD https://github.com/MetaMask/core.git#poc-post-quantum /

# The extension build is the same for every platform, so it runs once on the build machine.
FROM --platform=$BUILDPLATFORM node:26.13.1-bookworm AS node
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN npm install -g corepack yalc@1.0.0-pre.53 && corepack enable

FROM node AS ethereumjs-build
COPY --from=ethereumjs / /ethereumjs
WORKDIR /ethereumjs
RUN npm ci --ignore-scripts
RUN for package in rlp util common tx; do (cd packages/$package && npm run build) || exit 1; done && \
    for package in common tx; do (cd packages/$package && yalc publish --no-scripts --store-folder /yalc) || exit 1; done

FROM node AS core-build
COPY --from=core / /core
COPY --from=ethereumjs-build /yalc /yalc
COPY development/pq-poc/link.mjs development/pq-poc/pq-accounts.mjs /pq-poc/
WORKDIR /core
RUN node /pq-poc/link.mjs core && YARN_ENABLE_IMMUTABLE_INSTALLS=false yarn install
ARG CORE_PACKAGES="account-tree-controller accounts-controller keyring-controller transaction-controller wallet"
RUN yarn tsc --build $(for package in $CORE_PACKAGES; do echo packages/$package/tsconfig.build.json; done) && \
    for package in $CORE_PACKAGES; do (cd packages/$package && yalc publish --no-scripts --store-folder /yalc) || exit 1; done
ARG TEST_SRP="spread raise short crane omit tent fringe mandate neglect detail suspect cradle"
RUN node /pq-poc/pq-accounts.mjs "$TEST_SRP" 5 > /pq-accounts.txt && cat /pq-accounts.txt

FROM node AS extension-build
COPY --from=core-build /yalc /yalc
WORKDIR /extension
COPY . .
RUN node development/pq-poc/link.mjs extension && CI=true YARN_ENABLE_IMMUTABLE_INSTALLS=false yarn install
ARG WALLET_PASSWORD=pq-poc-password
ARG TEST_SRP="spread raise short crane omit tent fringe mandate neglect detail suspect cradle"
RUN PASSWORD="$WALLET_PASSWORD" TEST_SRP="$TEST_SRP" development/pq-poc/build-extension.sh

# Funds the wallet's accounts on a copy of each devnet chain, which new chains then start from.
FROM --platform=$BUILDPLATFORM ${DEVNET_IMAGE} AS devnet-native
FROM --platform=$BUILDPLATFORM ghcr.io/foundry-rs/foundry:v1.5.1 AS funded
USER root
COPY --from=devnet-native /usr/local/bin/geth /usr/local/bin/geth
COPY --from=devnet-native /pq-devnet /pq-devnet
COPY --from=devnet-native /snapshot /funded
COPY --from=core-build /pq-accounts.txt /pq-accounts.txt
COPY development/pq-poc/fund.sh /fund.sh
ARG TEST_SRP="spread raise short crane omit tent fringe mandate neglect detail suspect cradle"
RUN TEST_SRP="$TEST_SRP" bash /fund.sh /funded

FROM ${DEVNET_IMAGE}
COPY --from=extension-build /extension/dist/chrome /pq-poc/extension
COPY --from=funded /funded /pq-poc/snapshot
COPY development/pq-poc/check.mjs development/pq-poc/checks.mjs development/pq-poc/entrypoint.sh \
     development/pq-poc/install.mjs development/pq-poc/open.mjs development/pq-poc/pq-poc.sh \
     development/pq-poc/SKILL.md /pq-poc/
ARG WALLET_PASSWORD=pq-poc-password
ARG TEST_SRP="spread raise short crane omit tent fringe mandate neglect detail suspect cradle"
RUN printf '{\n  "password": "%s",\n  "srp": "%s"\n}\n' "$WALLET_PASSWORD" "$TEST_SRP" > /pq-poc/wallet.json
ENV PQ_DEVNET_CHECKS=/pq-poc/checks.mjs PQ_DEVNET_SNAPSHOT=/pq-poc/snapshot
ENTRYPOINT ["/pq-poc/entrypoint.sh"]
