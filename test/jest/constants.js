export const METASWAP_BASE_URL = 'https://bridge.api.cx.metamask.io';
export const GAS_API_URL = 'https://gas.api.cx.metamask.io';

export const ESM_DEPENDENCIES_TO_TRANSPILE = [
  '@metamask',
  '@open-rpc/spec',
  '@open-rpc/spec-types',
  '@signinwithethereum',
  '@trezor',
  'lodash-es',
  'uuid',
  'nanoid',
  '@noble/curves',
  '@noble/hashes',
  // v10 is CJS-compatible, but nests the ESM-only `@noble/*` v2 packages
  // under its own node_modules, which must be reachable for transpilation
  '@ethereumjs/util',
];
