import type { CaipAssetType, CaipChainId } from '@metamask/utils';

import {
  isStellarClassicAssetId,
  isXrplIouAssetId,
} from '../../../selectors/stellar-assets';
import {
  requestStellarChangeTrustOptAdd,
  requestStellarChangeTrustOptDelete,
} from './stellar-snap-client-requests';
import {
  requestXrplChangeTrustOptAdd,
  requestXrplChangeTrustOptDelete,
} from './xrpl-snap-client-requests';

/** Parameters shared by the Stellar and XRPL `changeTrustOpt` requests. */
export type ChangeTrustOptParams = {
  accountId: string;
  assetId: CaipAssetType;
  scope: CaipChainId;
};

/** The add and delete trustline requests for one chain. */
export type ChangeTrustOptRequests = {
  add: (params: ChangeTrustOptParams) => Promise<{ status: boolean }>;
  delete: (params: ChangeTrustOptParams) => Promise<unknown>;
};

// Wrappers resolve the request at call time, not at import time.
const STELLAR_CHANGE_TRUST_OPT_REQUESTS: ChangeTrustOptRequests = {
  add: (params) => requestStellarChangeTrustOptAdd(params),
  delete: (params) => requestStellarChangeTrustOptDelete(params),
};

const XRPL_CHANGE_TRUST_OPT_REQUESTS: ChangeTrustOptRequests = {
  add: (params) => requestXrplChangeTrustOptAdd(params),
  delete: (params) => requestXrplChangeTrustOptDelete(params),
};

/**
 * Maps an asset id to the trustline requests of the chain it belongs to.
 * Returns `undefined` for any asset that is not a recognised trustline asset,
 * so the caller never sends a request to the wrong snap.
 *
 * @param assetId - CAIP asset id.
 * @returns The chain's requests, or `undefined` when the asset is unsupported.
 */
export function getChangeTrustOptRequests(
  assetId: string | undefined,
): ChangeTrustOptRequests | undefined {
  if (isStellarClassicAssetId(assetId)) {
    return STELLAR_CHANGE_TRUST_OPT_REQUESTS;
  }
  if (isXrplIouAssetId(assetId)) {
    return XRPL_CHANGE_TRUST_OPT_REQUESTS;
  }
  return undefined;
}
