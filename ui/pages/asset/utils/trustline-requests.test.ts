import {
  requestStellarChangeTrustOptAdd,
  requestStellarChangeTrustOptDelete,
} from './stellar-snap-client-requests';
import {
  requestXrplChangeTrustOptAdd,
  requestXrplChangeTrustOptDelete,
} from './xrpl-snap-client-requests';
import { getChangeTrustOptRequests } from './trustline-requests';

jest.mock('./stellar-snap-client-requests');
jest.mock('./xrpl-snap-client-requests');

const STELLAR_ASSET_ID =
  'stellar:pubnet/asset:USDC-GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN';
const XRPL_IOU_ASSET_ID = 'xrpl:0/token:USD.rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY';
const XRPL_NATIVE_ASSET_ID = 'xrpl:0/slip44:144';

describe('getChangeTrustOptRequests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('routes add and delete to the Stellar requests for a Stellar classic asset', async () => {
    const requests = getChangeTrustOptRequests(STELLAR_ASSET_ID);
    const params = {
      accountId: 'account-id',
      assetId: STELLAR_ASSET_ID,
      scope: 'stellar:pubnet',
    } as const;

    await requests?.add(params);
    await requests?.delete(params);

    expect(requestStellarChangeTrustOptAdd).toHaveBeenCalledWith(params);
    expect(requestStellarChangeTrustOptDelete).toHaveBeenCalledWith(params);
    expect(requestXrplChangeTrustOptAdd).not.toHaveBeenCalled();
    expect(requestXrplChangeTrustOptDelete).not.toHaveBeenCalled();
  });

  it('routes add and delete to the XRPL requests for an XRPL IOU', async () => {
    const requests = getChangeTrustOptRequests(XRPL_IOU_ASSET_ID);
    const params = {
      accountId: 'account-id',
      assetId: XRPL_IOU_ASSET_ID,
      scope: 'xrpl:0',
    } as const;

    await requests?.add(params);
    await requests?.delete(params);

    expect(requestXrplChangeTrustOptAdd).toHaveBeenCalledWith(params);
    expect(requestXrplChangeTrustOptDelete).toHaveBeenCalledWith(params);
    expect(requestStellarChangeTrustOptAdd).not.toHaveBeenCalled();
    expect(requestStellarChangeTrustOptDelete).not.toHaveBeenCalled();
  });

  it('returns undefined for XRP native', () => {
    expect(getChangeTrustOptRequests(XRPL_NATIVE_ASSET_ID)).toBeUndefined();
  });

  it('returns undefined for an unknown asset id', () => {
    expect(getChangeTrustOptRequests('eip155:1/erc20:0xabc')).toBeUndefined();
  });

  it('returns undefined when the asset id is missing', () => {
    expect(getChangeTrustOptRequests(undefined)).toBeUndefined();
  });
});
