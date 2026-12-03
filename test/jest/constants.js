export const METASWAP_BASE_URL = 'https://bridge.api.cx.metamask.io';
export const GAS_API_URL = 'https://gas.api.cx.metamask.io';

export const ESM_DEPENDENCIES_TO_TRANSPILE = [
  '@metamask',
  // `@ethereumjs/util` v10, used by the Core preview builds, is ESM only.
  '@ethereumjs/util',
  '@noble/curves',
  '@noble/hashes',
  '@open-rpc/spec',
  '@open-rpc/spec-types',
  '@signinwithethereum',
  'lodash-es',
  'uuid',
  'nanoid',
  '@noble/curves',
  '@noble/hashes',
  '@ethereumjs/util',
];
