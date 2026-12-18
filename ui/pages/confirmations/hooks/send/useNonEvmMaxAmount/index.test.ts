import { renderHook } from '@testing-library/react';
import { InternalAccount } from '@metamask/keyring-internal-api';

import { Numeric } from '../../../../../../shared/lib/Numeric';
import * as SendContext from '../../../context/send';
import { useBalance } from '../useBalance';
import { getBitcoinMaxSendableAmount } from './getBitcoinMaxSendableAmount';
import { getSolanaMaxSendableAmount } from './getSolanaMaxSendableAmount';
import { getStellarMaxSendableAmount } from './getStellarMaxSendableAmount';
import { getTronMaxSendableAmount } from './getTronMaxSendableAmount';
import { useNonEvmMaxAmount } from '.';

jest.mock('../../../context/send', () => ({
  useSendContext: jest.fn(),
}));

jest.mock('../useBalance', () => ({
  useBalance: jest.fn(),
}));

jest.mock('./getTronMaxSendableAmount', () => ({
  getTronMaxSendableAmount: jest.fn(),
}));

jest.mock('./getSolanaMaxSendableAmount', () => ({
  getSolanaMaxSendableAmount: jest.fn(),
}));

jest.mock('./getBitcoinMaxSendableAmount', () => ({
  getBitcoinMaxSendableAmount: jest.fn(),
}));

jest.mock('./getStellarMaxSendableAmount', () => ({
  getStellarMaxSendableAmount: jest.fn(),
}));

const TRON_ACCOUNT = {
  id: 'tron-account-id',
  address: 'TJ3QZbBREK1Xybe1jf4nR9Attb8i54vGS3',
} as unknown as InternalAccount;

const SOLANA_ACCOUNT = {
  id: 'solana-account-id',
  address: '7EcDhSYGxXyscszYEp35KHN8vvw3svAuLKTzXwCFLtV',
} as unknown as InternalAccount;

const BITCOIN_ACCOUNT = {
  id: 'bitcoin-account-id',
  address: 'bc1qsqvczpxkgvp3lw230p7jffuuqnw9pp4j5tawmf',
} as unknown as InternalAccount;

const STELLAR_ACCOUNT = {
  id: 'stellar-account-id',
  address: 'GDEM2RN4QLPSSPGSPSKSEQ3XXFGM4X4BRH4X4EOPABHAXBVV6OQ6YE6K',
} as unknown as InternalAccount;

const TRON_ASSET = {
  assetId: 'tron:728126428/slip44:195',
  chainId: 'tron:728126428',
  decimals: 6,
  isNative: true,
  symbol: 'TRX',
};

const SOLANA_ASSET = {
  assetId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44:501',
  chainId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
  decimals: 9,
  isNative: true,
  symbol: 'SOL',
};

const BITCOIN_ASSET = {
  assetId: 'bip122:000000000019d6689c085ae165831e93/slip44:0',
  chainId: 'bip122:000000000019d6689c085ae165831e93',
  decimals: 8,
  isNative: true,
  symbol: 'BTC',
};

const STELLAR_ASSET = {
  assetId: 'stellar:pubnet/slip44:148',
  chainId: 'stellar:pubnet',
  decimals: 7,
  isNative: true,
  symbol: 'XLM',
};

const UNSUPPORTED_ASSET = {
  assetId: 'eip155:1/slip44:60',
  chainId: 'eip155:1',
  decimals: 18,
  isNative: true,
  symbol: 'ETH',
};

const TO_ADDRESS = 'TK3xRFq22eEiATz6kfamDeAAQrPdfdGPeq';

const mockUseSendContext = jest.mocked(SendContext.useSendContext);
const mockUseBalance = jest.mocked(useBalance);
const mockGetTronMaxSendableAmount = jest.mocked(getTronMaxSendableAmount);
const mockGetSolanaMaxSendableAmount = jest.mocked(getSolanaMaxSendableAmount);
const mockGetBitcoinMaxSendableAmount = jest.mocked(
  getBitcoinMaxSendableAmount,
);
const mockGetStellarMaxSendableAmount = jest.mocked(
  getStellarMaxSendableAmount,
);

const setContext = (overrides: Partial<SendContext.SendContextType>) => {
  mockUseSendContext.mockReturnValue({
    asset: TRON_ASSET,
    fromAccount: TRON_ACCOUNT,
    ...overrides,
  } as unknown as SendContext.SendContextType);
};

const setBalance = (rawBalance: string) => {
  mockUseBalance.mockReturnValue({
    balance: '6.072392',
    decimals: 6,
    rawBalanceNumeric: new Numeric(rawBalance, 10),
  });
};

const renderNonEvmMaxAmount = () => renderHook(() => useNonEvmMaxAmount());

const expectNoGetterCalled = () => {
  expect(mockGetTronMaxSendableAmount).not.toHaveBeenCalled();
  expect(mockGetSolanaMaxSendableAmount).not.toHaveBeenCalled();
  expect(mockGetBitcoinMaxSendableAmount).not.toHaveBeenCalled();
  expect(mockGetStellarMaxSendableAmount).not.toHaveBeenCalled();
};

describe('useNonEvmMaxAmount', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetTronMaxSendableAmount.mockResolvedValue('4.972392');
    mockGetSolanaMaxSendableAmount.mockResolvedValue('0.9987');
    mockGetBitcoinMaxSendableAmount.mockResolvedValue('0.9995');
    mockGetStellarMaxSendableAmount.mockResolvedValue('9.9899');
  });

  it('routes a Tron asset to the Tron getter', async () => {
    setContext({ toResolved: TO_ADDRESS });
    setBalance('6072392');

    const { result } = renderNonEvmMaxAmount();

    expect(result.current.isNonEvmMaxSupported).toBe(true);
    await expect(result.current.getNonEvmMaxAmount()).resolves.toBe('4.972392');

    const request = mockGetTronMaxSendableAmount.mock.calls[0][0];
    expect(request.fromAccount).toBe(TRON_ACCOUNT);
    expect(request.assetId).toBe(TRON_ASSET.assetId);
    expect(request.toAddress).toBe(TO_ADDRESS);
    expect(request.balance.decimals).toBe(6);
    expect(request.balance.isNative).toBe(true);
    expect(request.balance.rawBalanceNumeric.toString()).toBe('6072392');
  });

  it('routes Solana assets to the Solana getter', async () => {
    setContext({
      asset: SOLANA_ASSET,
      chainId: SOLANA_ASSET.chainId,
      fromAccount: SOLANA_ACCOUNT,
    });
    setBalance('1000000000');

    const { result } = renderNonEvmMaxAmount();

    expect(result.current.isNonEvmMaxSupported).toBe(true);
    await expect(result.current.getNonEvmMaxAmount()).resolves.toBe('0.9987');
    expect(mockGetSolanaMaxSendableAmount).toHaveBeenCalledTimes(1);
    expect(mockGetSolanaMaxSendableAmount.mock.calls[0][0].assetId).toBe(
      SOLANA_ASSET.assetId,
    );
  });

  const solanaTestnets: [string, string][] = [
    ['Solana Devnet', 'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1'],
    ['Solana Testnet', 'solana:4uhcVJyU9pJkvQyS88uRDiswHXSCkY3z'],
  ];
  for (const [name, chainId] of solanaTestnets) {
    it(`routes ${name} to the Solana getter`, async () => {
      setContext({
        asset: { ...SOLANA_ASSET, chainId, assetId: `${chainId}/slip44:501` },
        chainId,
        fromAccount: SOLANA_ACCOUNT,
      });
      setBalance('1000000000');

      const { result } = renderNonEvmMaxAmount();

      expect(result.current.isNonEvmMaxSupported).toBe(true);
      await expect(result.current.getNonEvmMaxAmount()).resolves.toBe('0.9987');
      expect(mockGetSolanaMaxSendableAmount).toHaveBeenCalledTimes(1);
      expectNoGetterCalledExcept(mockGetSolanaMaxSendableAmount);
    });
  }

  it('routes Bitcoin assets to the Bitcoin getter', async () => {
    setContext({
      asset: BITCOIN_ASSET,
      chainId: BITCOIN_ASSET.chainId,
      fromAccount: BITCOIN_ACCOUNT,
      toResolved: 'bc1qsqvczpxkgvp3lw230p7jffuuqnw9pp4j5tawmf',
    });
    setBalance('100000000');

    const { result } = renderNonEvmMaxAmount();

    expect(result.current.isNonEvmMaxSupported).toBe(true);
    await expect(result.current.getNonEvmMaxAmount()).resolves.toBe('0.9995');
    expect(mockGetBitcoinMaxSendableAmount).toHaveBeenCalledTimes(1);
    expect(mockGetBitcoinMaxSendableAmount.mock.calls[0][0].toAddress).toBe(
      'bc1qsqvczpxkgvp3lw230p7jffuuqnw9pp4j5tawmf',
    );
  });

  const bitcoinTestnets: [string, string, string][] = [
    [
      'Bitcoin Testnet',
      'bip122:000000000933ea01ad0ee984209779ba',
      'tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx',
    ],
    [
      'Bitcoin Signet',
      'bip122:00000008819873e925422c1ff0f99f7c',
      'tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx',
    ],
  ];
  for (const [name, chainId, toAddress] of bitcoinTestnets) {
    it(`routes ${name} to the Bitcoin getter`, async () => {
      setContext({
        asset: { ...BITCOIN_ASSET, chainId, assetId: `${chainId}/slip44:0` },
        chainId,
        fromAccount: BITCOIN_ACCOUNT,
        toResolved: toAddress,
      });
      setBalance('100000000');

      const { result } = renderNonEvmMaxAmount();

      expect(result.current.isNonEvmMaxSupported).toBe(true);
      await expect(result.current.getNonEvmMaxAmount()).resolves.toBe('0.9995');
      expect(mockGetBitcoinMaxSendableAmount).toHaveBeenCalledTimes(1);
      expectNoGetterCalledExcept(mockGetBitcoinMaxSendableAmount);
    });
  }

  it('routes Stellar assets to the Stellar getter', async () => {
    setContext({
      asset: STELLAR_ASSET,
      chainId: STELLAR_ASSET.chainId,
      fromAccount: STELLAR_ACCOUNT,
    });
    setBalance('100000000');

    const { result } = renderNonEvmMaxAmount();

    expect(result.current.isNonEvmMaxSupported).toBe(true);
    await expect(result.current.getNonEvmMaxAmount()).resolves.toBe('9.9899');
    expect(mockGetStellarMaxSendableAmount).toHaveBeenCalledTimes(1);
    expect(mockGetStellarMaxSendableAmount.mock.calls[0][0].assetId).toBe(
      STELLAR_ASSET.assetId,
    );
  });

  const stellarNetworks: [string, string][] = [
    ['Stellar Testnet', 'stellar:testnet'],
    ['Stellar Futurenet', 'stellar:futurenet'],
  ];
  for (const [name, chainId] of stellarNetworks) {
    it(`routes ${name} to the Stellar getter`, async () => {
      setContext({
        asset: { ...STELLAR_ASSET, chainId, assetId: `${chainId}/slip44:148` },
        chainId,
        fromAccount: STELLAR_ACCOUNT,
      });
      setBalance('100000000');

      const { result } = renderNonEvmMaxAmount();

      expect(result.current.isNonEvmMaxSupported).toBe(true);
      await expect(result.current.getNonEvmMaxAmount()).resolves.toBe('9.9899');
      expect(mockGetStellarMaxSendableAmount).toHaveBeenCalledTimes(1);
      expectNoGetterCalledExcept(mockGetStellarMaxSendableAmount);
    });
  }

  it('has no quote without a sender', async () => {
    setContext({ fromAccount: undefined });
    setBalance('6072392');

    const { result } = renderNonEvmMaxAmount();

    await expect(result.current.getNonEvmMaxAmount()).resolves.toBeUndefined();
    expectNoGetterCalled();
  });

  it('has no quote without an asset id', async () => {
    setContext({ asset: { ...TRON_ASSET, assetId: undefined } });
    setBalance('6072392');

    const { result } = renderNonEvmMaxAmount();

    await expect(result.current.getNonEvmMaxAmount()).resolves.toBeUndefined();
    expectNoGetterCalled();
  });

  it('has no quote for a network without a getter', async () => {
    setContext({
      asset: UNSUPPORTED_ASSET,
      chainId: UNSUPPORTED_ASSET.chainId,
    });
    setBalance('1000000000');

    const { result } = renderNonEvmMaxAmount();

    expect(result.current.isNonEvmMaxSupported).toBe(false);
    await expect(result.current.getNonEvmMaxAmount()).resolves.toBeUndefined();
    expectNoGetterCalled();
  });
});

function expectNoGetterCalledExcept(
  expectedGetter: jest.MockedFunction<typeof getSolanaMaxSendableAmount>,
) {
  for (const getter of [
    mockGetTronMaxSendableAmount,
    mockGetSolanaMaxSendableAmount,
    mockGetBitcoinMaxSendableAmount,
    mockGetStellarMaxSendableAmount,
  ]) {
    if (getter === expectedGetter) {
      continue;
    }
    expect(getter).not.toHaveBeenCalled();
  }
}
