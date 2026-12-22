import { InternalAccount } from '@metamask/keyring-internal-api';

import { Numeric } from '../../../../../../shared/lib/Numeric';
import { getMaxSendableAmountMultichain } from '../../../utils/multichain-snaps';
import { getBitcoinMaxSendableAmount } from './getBitcoinMaxSendableAmount';
import type { MaxSendableAmountRequest } from './types';

jest.mock('../../../utils/multichain-snaps', () => ({
  getMaxSendableAmountMultichain: jest.fn(),
}));

const BITCOIN_ACCOUNT = {
  id: 'bitcoin-account-id',
  address: 'bc1qsqvczpxkgvp3lw230p7jffuuqnw9pp4j5tawmf',
} as unknown as InternalAccount;

const NATIVE_ASSET_ID = 'bip122:000000000019d6689c085ae165831e93/slip44:0';
const TOKEN_ASSET_ID =
  'bip122:000000000019d6689c085ae165831e93/token:abcdef0123456789';
const TO_ADDRESS = 'bc1qux5pw7w5cjjs375at0c8j96le7nuky693uj3rm';
const TESTNET_TO_ADDRESS = 'tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx';

const mockGetMaxSendableAmount = jest.mocked(getMaxSendableAmountMultichain);

const getRequest = (
  overrides: Partial<MaxSendableAmountRequest> = {},
): MaxSendableAmountRequest => ({
  fromAccount: BITCOIN_ACCOUNT,
  assetId: NATIVE_ASSET_ID,
  balance: {
    rawBalanceNumeric: new Numeric('100000000', 10),
    decimals: 8,
    isNative: true,
  },
  ...overrides,
});

describe('getBitcoinMaxSendableAmount', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns the amount quoted by the Snap', async () => {
    mockGetMaxSendableAmount.mockResolvedValue({ amount: '0.9995' });

    const result = await getBitcoinMaxSendableAmount(getRequest());

    expect(result).toBe('0.9995');
    expect(mockGetMaxSendableAmount).toHaveBeenCalledWith(BITCOIN_ACCOUNT, {
      accountId: BITCOIN_ACCOUNT.id,
      assetId: NATIVE_ASSET_ID,
    });
  });

  it('returns the token amount quoted by the Snap as-is', async () => {
    mockGetMaxSendableAmount.mockResolvedValue({ amount: '1.5' });

    const result = await getBitcoinMaxSendableAmount(
      getRequest({
        assetId: TOKEN_ASSET_ID,
        balance: {
          rawBalanceNumeric: new Numeric('1500000', 10),
          decimals: 6,
          isNative: false,
        },
      }),
    );

    expect(result).toBe('1.5');
    expect(mockGetMaxSendableAmount).toHaveBeenCalledWith(BITCOIN_ACCOUNT, {
      accountId: BITCOIN_ACCOUNT.id,
      assetId: TOKEN_ASSET_ID,
    });
  });

  it('passes the recipient when it is a Bitcoin address', async () => {
    mockGetMaxSendableAmount.mockResolvedValue({ amount: '0.9995' });

    await getBitcoinMaxSendableAmount(getRequest({ toAddress: TO_ADDRESS }));

    expect(mockGetMaxSendableAmount).toHaveBeenCalledWith(BITCOIN_ACCOUNT, {
      accountId: BITCOIN_ACCOUNT.id,
      assetId: NATIVE_ASSET_ID,
      toAddress: TO_ADDRESS,
    });
  });

  it('passes a testnet recipient', async () => {
    mockGetMaxSendableAmount.mockResolvedValue({ amount: '0.9995' });

    await getBitcoinMaxSendableAmount(
      getRequest({ toAddress: TESTNET_TO_ADDRESS }),
    );

    expect(mockGetMaxSendableAmount).toHaveBeenCalledWith(BITCOIN_ACCOUNT, {
      accountId: BITCOIN_ACCOUNT.id,
      assetId: NATIVE_ASSET_ID,
      toAddress: TESTNET_TO_ADDRESS,
    });
  });

  it('omits the recipient when it is not a Bitcoin address', async () => {
    mockGetMaxSendableAmount.mockResolvedValue({ amount: '0.9995' });

    await getBitcoinMaxSendableAmount(getRequest({ toAddress: '0x123' }));

    expect(mockGetMaxSendableAmount).toHaveBeenCalledWith(BITCOIN_ACCOUNT, {
      accountId: BITCOIN_ACCOUNT.id,
      assetId: NATIVE_ASSET_ID,
    });
  });

  it('falls back to the full native balance when the Snap returns zero', async () => {
    mockGetMaxSendableAmount.mockResolvedValue({ amount: '0' });

    expect(await getBitcoinMaxSendableAmount(getRequest())).toBe('1');
  });

  it('falls back to the full native balance when the Snap returns no amount', async () => {
    mockGetMaxSendableAmount.mockResolvedValue({ amount: '' });

    expect(await getBitcoinMaxSendableAmount(getRequest())).toBe('1');
  });

  it('falls back to the full native balance when the Snap fails', async () => {
    mockGetMaxSendableAmount.mockRejectedValue(new Error('Snap unavailable'));

    expect(await getBitcoinMaxSendableAmount(getRequest())).toBe('1');
  });

  it('falls back to the full token balance when the Snap returns zero', async () => {
    mockGetMaxSendableAmount.mockResolvedValue({ amount: '0' });

    const result = await getBitcoinMaxSendableAmount(
      getRequest({
        assetId: TOKEN_ASSET_ID,
        balance: {
          rawBalanceNumeric: new Numeric('1500000', 10),
          decimals: 6,
          isNative: false,
        },
      }),
    );

    expect(result).toBe('1.5');
  });

  it('returns zero for a zero balance when the Snap fails', async () => {
    mockGetMaxSendableAmount.mockRejectedValue(new Error('Snap unavailable'));

    const result = await getBitcoinMaxSendableAmount(
      getRequest({
        balance: {
          rawBalanceNumeric: new Numeric('0', 10),
          decimals: 8,
          isNative: true,
        },
      }),
    );

    expect(result).toBe('0');
  });

  it('returns zero for a negative balance when the Snap fails', async () => {
    mockGetMaxSendableAmount.mockRejectedValue(new Error('Snap unavailable'));

    const result = await getBitcoinMaxSendableAmount(
      getRequest({
        balance: {
          rawBalanceNumeric: new Numeric('-1', 10),
          decimals: 8,
          isNative: true,
        },
      }),
    );

    expect(result).toBe('0');
  });
});
