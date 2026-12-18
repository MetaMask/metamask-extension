import { InternalAccount } from '@metamask/keyring-internal-api';

import { Numeric } from '../../../../../../shared/lib/Numeric';
import { getMaxSendableAmountMultichain } from '../../../utils/multichain-snaps';
import { getSolanaMaxSendableAmount } from './getSolanaMaxSendableAmount';
import type { MaxSendableAmountRequest } from './types';

jest.mock('../../../utils/multichain-snaps', () => ({
  getMaxSendableAmountMultichain: jest.fn(),
}));

const SOLANA_ACCOUNT = {
  id: 'solana-account-id',
  address: '7EcDhSYGxXyscszYEp35KHN8vvw3svAuLKTzXwCFLtV',
} as unknown as InternalAccount;

const NATIVE_ASSET_ID = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44:501';
const TOKEN_ASSET_ID =
  'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const TO_ADDRESS = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

const mockGetMaxSendableAmount = jest.mocked(getMaxSendableAmountMultichain);

const getRequest = (
  overrides: Partial<MaxSendableAmountRequest> = {},
): MaxSendableAmountRequest => ({
  fromAccount: SOLANA_ACCOUNT,
  assetId: NATIVE_ASSET_ID,
  balance: {
    rawBalanceNumeric: new Numeric('1000000000', 10),
    decimals: 9,
    isNative: true,
  },
  ...overrides,
});

describe('getSolanaMaxSendableAmount', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns the amount quoted by the Snap', async () => {
    mockGetMaxSendableAmount.mockResolvedValue({ amount: '0.9987' });

    const result = await getSolanaMaxSendableAmount(getRequest());

    expect(result).toBe('0.9987');
    expect(mockGetMaxSendableAmount).toHaveBeenCalledWith(SOLANA_ACCOUNT, {
      accountId: SOLANA_ACCOUNT.id,
      assetId: NATIVE_ASSET_ID,
    });
  });

  it('returns the token amount quoted by the Snap as-is', async () => {
    mockGetMaxSendableAmount.mockResolvedValue({ amount: '2.5' });

    const result = await getSolanaMaxSendableAmount(
      getRequest({
        assetId: TOKEN_ASSET_ID,
        balance: {
          rawBalanceNumeric: new Numeric('2500000', 10),
          decimals: 6,
          isNative: false,
        },
      }),
    );

    expect(result).toBe('2.5');
    expect(mockGetMaxSendableAmount).toHaveBeenCalledWith(SOLANA_ACCOUNT, {
      accountId: SOLANA_ACCOUNT.id,
      assetId: TOKEN_ASSET_ID,
    });
  });

  it('passes the recipient when it is a Solana address', async () => {
    mockGetMaxSendableAmount.mockResolvedValue({ amount: '0.9987' });

    await getSolanaMaxSendableAmount(getRequest({ toAddress: TO_ADDRESS }));

    expect(mockGetMaxSendableAmount).toHaveBeenCalledWith(SOLANA_ACCOUNT, {
      accountId: SOLANA_ACCOUNT.id,
      assetId: NATIVE_ASSET_ID,
      toAddress: TO_ADDRESS,
    });
  });

  it('omits the recipient when it is not a Solana address', async () => {
    mockGetMaxSendableAmount.mockResolvedValue({ amount: '0.9987' });

    await getSolanaMaxSendableAmount(getRequest({ toAddress: '0x123' }));

    expect(mockGetMaxSendableAmount).toHaveBeenCalledWith(SOLANA_ACCOUNT, {
      accountId: SOLANA_ACCOUNT.id,
      assetId: NATIVE_ASSET_ID,
    });
  });

  it('falls back to the full native balance when the Snap returns zero', async () => {
    mockGetMaxSendableAmount.mockResolvedValue({ amount: '0' });

    expect(await getSolanaMaxSendableAmount(getRequest())).toBe('1');
  });

  it('falls back to the full native balance when the Snap returns no amount', async () => {
    mockGetMaxSendableAmount.mockResolvedValue({ amount: '' });

    expect(await getSolanaMaxSendableAmount(getRequest())).toBe('1');
  });

  it('falls back to the full native balance when the Snap fails', async () => {
    mockGetMaxSendableAmount.mockRejectedValue(new Error('Snap unavailable'));

    expect(await getSolanaMaxSendableAmount(getRequest())).toBe('1');
  });

  it('falls back to the full token balance when the Snap returns zero', async () => {
    mockGetMaxSendableAmount.mockResolvedValue({ amount: '0' });

    const result = await getSolanaMaxSendableAmount(
      getRequest({
        assetId: TOKEN_ASSET_ID,
        balance: {
          rawBalanceNumeric: new Numeric('2500000', 10),
          decimals: 6,
          isNative: false,
        },
      }),
    );

    expect(result).toBe('2.5');
  });

  it('returns zero for a zero balance when the Snap fails', async () => {
    mockGetMaxSendableAmount.mockRejectedValue(new Error('Snap unavailable'));

    const result = await getSolanaMaxSendableAmount(
      getRequest({
        balance: {
          rawBalanceNumeric: new Numeric('0', 10),
          decimals: 9,
          isNative: true,
        },
      }),
    );

    expect(result).toBe('0');
  });

  it('returns zero for a negative balance when the Snap fails', async () => {
    mockGetMaxSendableAmount.mockRejectedValue(new Error('Snap unavailable'));

    const result = await getSolanaMaxSendableAmount(
      getRequest({
        balance: {
          rawBalanceNumeric: new Numeric('-1', 10),
          decimals: 9,
          isNative: true,
        },
      }),
    );

    expect(result).toBe('0');
  });
});
