import { InternalAccount } from '@metamask/keyring-internal-api';

import { Numeric } from '../../../../../../shared/lib/Numeric';
import { getMaxSendableAmountMultichain } from '../../../utils/multichain-snaps';
import { getStellarMaxSendableAmount } from './getStellarMaxSendableAmount';
import type { MaxSendableAmountRequest } from './types';

jest.mock('../../../utils/multichain-snaps', () => ({
  getMaxSendableAmountMultichain: jest.fn(),
}));

const STELLAR_ACCOUNT = {
  id: 'stellar-account-id',
  address: 'GDEM2RN4QLPSSPGSPSKSEQ3XXFGM4X4BRH4X4EOPABHAXBVV6OQ6YE6K',
} as unknown as InternalAccount;

const NATIVE_ASSET_ID = 'stellar:pubnet/slip44:148';
const TOKEN_ASSET_ID =
  'stellar:pubnet/asset:USDC-GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN';
const TO_ADDRESS = 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN';

const mockGetMaxSendableAmount = jest.mocked(getMaxSendableAmountMultichain);

const getRequest = (
  overrides: Partial<MaxSendableAmountRequest> = {},
): MaxSendableAmountRequest => ({
  fromAccount: STELLAR_ACCOUNT,
  assetId: NATIVE_ASSET_ID,
  balance: {
    rawBalanceNumeric: new Numeric('100000000', 10),
    decimals: 7,
    isNative: true,
  },
  ...overrides,
});

describe('getStellarMaxSendableAmount', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns the amount quoted by the Snap', async () => {
    mockGetMaxSendableAmount.mockResolvedValue({ amount: '9.9899' });

    const result = await getStellarMaxSendableAmount(getRequest());

    expect(result).toBe('9.9899');
    expect(mockGetMaxSendableAmount).toHaveBeenCalledWith(STELLAR_ACCOUNT, {
      accountId: STELLAR_ACCOUNT.id,
      assetId: NATIVE_ASSET_ID,
    });
  });

  it('returns the token amount quoted by the Snap as-is', async () => {
    mockGetMaxSendableAmount.mockResolvedValue({ amount: '2.5' });

    const result = await getStellarMaxSendableAmount(
      getRequest({
        assetId: TOKEN_ASSET_ID,
        balance: {
          rawBalanceNumeric: new Numeric('25000000', 10),
          decimals: 7,
          isNative: false,
        },
      }),
    );

    expect(result).toBe('2.5');
    expect(mockGetMaxSendableAmount).toHaveBeenCalledWith(STELLAR_ACCOUNT, {
      accountId: STELLAR_ACCOUNT.id,
      assetId: TOKEN_ASSET_ID,
    });
  });

  it('passes the recipient when it is a Stellar address', async () => {
    mockGetMaxSendableAmount.mockResolvedValue({ amount: '9.9899' });

    await getStellarMaxSendableAmount(getRequest({ toAddress: TO_ADDRESS }));

    expect(mockGetMaxSendableAmount).toHaveBeenCalledWith(STELLAR_ACCOUNT, {
      accountId: STELLAR_ACCOUNT.id,
      assetId: NATIVE_ASSET_ID,
      toAddress: TO_ADDRESS,
    });
  });

  it('omits the recipient when it is not a Stellar address', async () => {
    mockGetMaxSendableAmount.mockResolvedValue({ amount: '9.9899' });

    await getStellarMaxSendableAmount(getRequest({ toAddress: '0x123' }));

    expect(mockGetMaxSendableAmount).toHaveBeenCalledWith(STELLAR_ACCOUNT, {
      accountId: STELLAR_ACCOUNT.id,
      assetId: NATIVE_ASSET_ID,
    });
  });

  it('falls back to the full native balance when the Snap returns zero', async () => {
    mockGetMaxSendableAmount.mockResolvedValue({ amount: '0' });

    expect(await getStellarMaxSendableAmount(getRequest())).toBe('10');
  });

  it('falls back to the full native balance when the Snap returns no amount', async () => {
    mockGetMaxSendableAmount.mockResolvedValue({ amount: '' });

    expect(await getStellarMaxSendableAmount(getRequest())).toBe('10');
  });

  it('falls back to the full native balance when the Snap fails', async () => {
    mockGetMaxSendableAmount.mockRejectedValue(new Error('Snap unavailable'));

    expect(await getStellarMaxSendableAmount(getRequest())).toBe('10');
  });

  it('falls back to the full token balance when the Snap returns zero', async () => {
    mockGetMaxSendableAmount.mockResolvedValue({ amount: '0' });

    const result = await getStellarMaxSendableAmount(
      getRequest({
        assetId: TOKEN_ASSET_ID,
        balance: {
          rawBalanceNumeric: new Numeric('25000000', 10),
          decimals: 7,
          isNative: false,
        },
      }),
    );

    expect(result).toBe('2.5');
  });

  it('returns zero for a zero balance when the Snap fails', async () => {
    mockGetMaxSendableAmount.mockRejectedValue(new Error('Snap unavailable'));

    const result = await getStellarMaxSendableAmount(
      getRequest({
        balance: {
          rawBalanceNumeric: new Numeric('0', 10),
          decimals: 7,
          isNative: true,
        },
      }),
    );

    expect(result).toBe('0');
  });

  it('returns zero for a negative balance when the Snap fails', async () => {
    mockGetMaxSendableAmount.mockRejectedValue(new Error('Snap unavailable'));

    const result = await getStellarMaxSendableAmount(
      getRequest({
        balance: {
          rawBalanceNumeric: new Numeric('-1', 10),
          decimals: 7,
          isNative: true,
        },
      }),
    );

    expect(result).toBe('0');
  });
});
