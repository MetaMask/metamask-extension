#!/usr/bin/env bash
# EXPERIMENTAL. Entrypoint of the pq-poc image.
#   install   copies the extension and the scripts to start it to /out (mount a host folder there)
#   (none)    starts the devnet with the funded wallet and Frame Scan
set -euo pipefail

if [[ ${1:-} == install ]]; then
  exec node /pq-poc/install.mjs
fi
exec node /pq-devnet/entrypoint.mjs "$@"
