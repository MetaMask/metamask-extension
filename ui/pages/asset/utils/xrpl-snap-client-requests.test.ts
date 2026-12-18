import { HandlerType } from '@metamask/snaps-utils';
import type { CaipAssetType, CaipChainId } from '@metamask/utils';

import { XRPL_WALLET_SNAP_ID } from '../../../../shared/lib/accounts/xrpl-wallet-snap';
import * as storeActions from '../../../store/actions';
import {
  requestXrplChangeTrustOptAdd,
  requestXrplChangeTrustOptDelete,
} from './xrpl-snap-client-requests';

const XRPL_IOU_ASSET_ID =
  'xrpl:0/token:USD.rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY' as CaipAssetType;
const XRPL_SCOPE = 'xrpl:0' as CaipChainId;

describe('xrpl-snap-client-requests', () => {
  beforeEach(() => {
    jest.spyOn(storeActions, 'handleSnapRequest').mockResolvedValue({
      status: true,
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('requestXrplChangeTrustOptAdd', () => {
    it('requests changeTrustOpt add via OnClientRequest', async () => {
      await requestXrplChangeTrustOptAdd({
        accountId: 'acc-1',
        assetId: XRPL_IOU_ASSET_ID,
        scope: XRPL_SCOPE,
        limit: '100',
      });

      expect(storeActions.handleSnapRequest).toHaveBeenCalledWith({
        snapId: XRPL_WALLET_SNAP_ID,
        origin: 'metamask',
        handler: HandlerType.OnClientRequest,
        request: {
          method: 'changeTrustOpt',
          params: {
            accountId: 'acc-1',
            assetId: XRPL_IOU_ASSET_ID,
            scope: XRPL_SCOPE,
            limit: '100',
            action: 'add',
          },
        },
      });
    });

    it('returns the snap status and transaction id', async () => {
      jest.spyOn(storeActions, 'handleSnapRequest').mockResolvedValue({
        status: true,
        transactionId: 'ABC123',
      });

      await expect(
        requestXrplChangeTrustOptAdd({
          accountId: 'acc-1',
          assetId: XRPL_IOU_ASSET_ID,
          scope: XRPL_SCOPE,
        }),
      ).resolves.toStrictEqual({ status: true, transactionId: 'ABC123' });
    });
  });

  describe('requestXrplChangeTrustOptDelete', () => {
    it('requests changeTrustOpt delete via OnClientRequest without a limit', async () => {
      await requestXrplChangeTrustOptDelete({
        accountId: 'acc-1',
        assetId: XRPL_IOU_ASSET_ID,
        scope: XRPL_SCOPE,
      });

      expect(storeActions.handleSnapRequest).toHaveBeenCalledWith({
        snapId: XRPL_WALLET_SNAP_ID,
        origin: 'metamask',
        handler: HandlerType.OnClientRequest,
        request: {
          method: 'changeTrustOpt',
          params: {
            accountId: 'acc-1',
            assetId: XRPL_IOU_ASSET_ID,
            scope: XRPL_SCOPE,
            action: 'delete',
          },
        },
      });
    });
  });
});
