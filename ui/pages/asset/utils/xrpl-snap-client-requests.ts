import { HandlerType } from '@metamask/snaps-utils';
import type { CaipAssetType, CaipChainId } from '@metamask/utils';

import { XRPL_WALLET_SNAP_ID } from '../../../../shared/lib/accounts/xrpl-wallet-snap';
import { handleSnapRequest } from '../../../store/actions';

/** Response from the XRPL snap `changeTrustOpt` client request. */
export type XrplChangeTrustOptResult = {
  status: boolean;
  transactionId?: string;
};

/**
 * Request the XRPL wallet snap to add a trustline (`changeTrustOpt` with action `add`).
 *
 * @param params - The parameters for the request.
 * @param params.accountId - The account ID.
 * @param params.assetId - The IOU asset ID.
 * @param params.scope - The scope (for example `xrpl:0`).
 * @param params.limit - Optional trustline limit. The snap applies its default when omitted.
 * @returns The result of the request.
 */
export async function requestXrplChangeTrustOptAdd(params: {
  accountId: string;
  assetId: CaipAssetType;
  scope: CaipChainId;
  limit?: string;
}): Promise<XrplChangeTrustOptResult> {
  return handleSnapRequest({
    snapId: XRPL_WALLET_SNAP_ID,
    origin: 'metamask',
    handler: HandlerType.OnClientRequest,
    request: {
      method: 'changeTrustOpt',
      params: {
        ...params,
        action: 'add',
      },
    },
  }) as Promise<XrplChangeTrustOptResult>;
}

/**
 * Request the XRPL wallet snap to remove a trustline (`changeTrustOpt` with action `delete`).
 * The snap validates the zero balance and prompts for confirmation.
 *
 * @param params - The parameters for the request.
 * @param params.accountId - The account ID.
 * @param params.assetId - The IOU asset ID.
 * @param params.scope - The scope (for example `xrpl:0`).
 */
export async function requestXrplChangeTrustOptDelete(params: {
  accountId: string;
  assetId: CaipAssetType;
  scope: CaipChainId;
}): Promise<void> {
  await handleSnapRequest({
    snapId: XRPL_WALLET_SNAP_ID,
    origin: 'metamask',
    handler: HandlerType.OnClientRequest,
    request: {
      method: 'changeTrustOpt',
      params: {
        ...params,
        action: 'delete',
      },
    },
  });
}
