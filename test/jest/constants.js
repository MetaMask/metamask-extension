export const METASWAP_BASE_URL = 'https://bridge.api.cx.metamask.io';
export const GAS_API_URL = 'https://gas.api.cx.metamask.io';

export const ESM_DEPENDENCIES_TO_TRANSPILE = [
  '@metamask',
  '@open-rpc/spec',
  '@open-rpc/spec-types',
  '@signinwithethereum',
  'lodash-es',
  'uuid',
  'nanoid',
  '@noble/curves',
  '@noble/hashes',
  // @metamask/transaction-controller nests @ethereumjs/util, whose ESM-only
  // @noble dependencies live under it and need transpiling too.
  '@ethereumjs/util',
];
