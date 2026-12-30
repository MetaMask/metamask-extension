/* eslint-disable prefer-template */
import {
  CaipAssetType,
  CaipAssetTypeStruct,
  CaipChainId,
} from '@metamask/utils';
import { Hex } from '@metamask/byte-utils';
import { toEvmCaipChainId } from '@metamask/multichain-network-controller';
import { MultichainNetwork } from '@metamask/multichain-transactions-controller';
import { getNativeAssetForChainId } from '@metamask/bridge-controller';
import { MultichainNetworks } from '../constants/multichain/networks';
import {
  TRON_SPECIAL_ASSET_CAIP_TYPES,
  TronSpecialAssetCaipType,
} from '../constants/multichain/assets';
import {
  getAssetImageUrl,
  fetchAssetMetadata,
  toAssetId,
  toNormalizedCaipAssetId,
  fetchAssetMetadataForAssetIds,
  getNativeAssetId,
  isNativeCaipAssetId,
  isEvmChainId,
  isTronSpecialAsset,
  toCanonicalAssetId,
} from './asset-utils';

jest.mock('@metamask/multichain-network-controller');
jest.mock('@metamask/controller-utils');

const mockFetchWithTimeout = jest.fn();
jest.mock('./fetch-with-timeout', () => ({
  // eslint-disable-next-line  @typescript-eslint/naming-convention
  __esModule: true,
  default: jest
    .fn()
    .mockReturnValue((...args: unknown[]) => mockFetchWithTimeout(...args)),
}));

describe('asset-utils', () => {
  const STATIC_METAMASK_BASE_URL = 'https://static.cx.metamask.io';
  const TOKEN_API_V3_BASE_URL = 'https://tokens.api.cx.metamask.io/v3';

  describe('getNativeAssetId', () => {
    it('returns the native asset id for a supported chain', () => {
      expect(getNativeAssetId('eip155:1')).toBe(
        getNativeAssetForChainId('eip155:1').assetId,
      );
    });

    it('returns undefined when no chainId is given', () => {
      expect(getNativeAssetId(undefined)).toBeUndefined();
    });

    it('returns undefined for a chain unknown to the asset map', () => {
      // getNativeAssetForChainId throws on custom/unsupported networks.
      expect(getNativeAssetId('0x123456' as Hex)).toBeUndefined();
    });
  });

  describe('isNativeCaipAssetId', () => {
    it('returns true for slip44 native asset ids', () => {
      expect(isNativeCaipAssetId('eip155:1/slip44:60' as CaipAssetType)).toBe(
        true,
      );
    });

    it('returns false for erc20 asset ids', () => {
      expect(
        isNativeCaipAssetId(
          'eip155:1/erc20:0x6b175474e89094c44da98b954eedeac495271d0f' as CaipAssetType,
        ),
      ).toBe(false);
    });

    it('returns false for invalid asset ids', () => {
      expect(isNativeCaipAssetId('not-a-caip-asset-id' as CaipAssetType)).toBe(
        false,
      );
    });
  });

  describe('toAssetId', () => {
    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('should return the same asset ID if input is already a CAIP asset type', () => {
      const caipAssetId = CaipAssetTypeStruct.create('eip155:1/erc20:0x123');
      const chainId = 'eip155:1' as CaipChainId;

      const result = toAssetId(caipAssetId, chainId);
      expect(result).toBe(caipAssetId);
    });

    it('should return native asset ID for native EVM address', () => {
      const nativeAddress = '0x0000000000000000000000000000000000000000';
      const chainId = 'eip155:1' as CaipChainId;

      const result = toAssetId(nativeAddress, chainId);
      expect(result).toBe(getNativeAssetForChainId(chainId).assetId);
      expect(CaipAssetTypeStruct.validate(result)).toStrictEqual([
        undefined,
        result,
      ]);
    });

    it('should return native asset ID for null EVM address', () => {
      const nativeAddress = null;
      const chainId = 'eip155:1' as CaipChainId;

      const result = toAssetId(nativeAddress as never, chainId);
      expect(result).toBe(getNativeAssetForChainId(chainId).assetId);
      expect(CaipAssetTypeStruct.validate(result)).toStrictEqual([
        undefined,
        result,
      ]);
    });

    it('should return erc20:0x... format if getNativeAssetForChainId returns undefined for unsupported chain', () => {
      const nativeAddress = '0x0000000000000000000000000000000000000000';
      const chainId = 'eip155:1231' as CaipChainId;

      // getNativeAssetForChainId returns undefined (not throws) for chains not in the swaps map
      // Format normalization in isEvmChainId should prevent conversion errors
      const result = toAssetId(nativeAddress, chainId);
      expect(result).toStrictEqual(
        'eip155:1231/erc20:0x0000000000000000000000000000000000000000',
      );
    });

    it('should create Solana token asset ID correctly', () => {
      const address = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
      const chainId = MultichainNetwork.Solana as CaipChainId;

      const result = toAssetId(address, chainId);
      expect(result).toBe(`${MultichainNetwork.Solana}/token:${address}`);
      expect(CaipAssetTypeStruct.validate(result)).toStrictEqual([
        undefined,
        result,
      ]);
    });

    it('should create EVM token asset ID correctly', () => {
      const address = '0x1f9840a85d5af5bf1d1762f925bdaddc4201f984';
      const chainId = 'eip155:1' as CaipChainId;

      const result = toAssetId(address, chainId);
      expect(result).toBe(`eip155:1/erc20:${address}`);
      expect(CaipAssetTypeStruct.validate(result)).toStrictEqual([
        undefined,
        result,
      ]);
    });

    it('should return undefined for non-hex address on EVM chains', () => {
      const address = 'not-a-hex-address';
      const chainId = 'eip155:1' as CaipChainId;

      const result = toAssetId(address, chainId);
      expect(result).toBeUndefined();
    });

    it('should handle different EVM chain IDs', () => {
      const address = '0x1f9840a85d5af5bf1d1762f925bdaddc4201f984';
      const chainId = 'eip155:137' as CaipChainId;

      const result = toAssetId(address, chainId);
      expect(result).toBe(`eip155:137/erc20:${address}`);
      expect(CaipAssetTypeStruct.validate(result)).toStrictEqual([
        undefined,
        result,
      ]);
    });

    it('returns native asset ID for Polygon native token address', () => {
      const polygonNativeAddress = '0x0000000000000000000000000000000000001010';
      const chainId = 'eip155:137' as CaipChainId;

      const result = toAssetId(polygonNativeAddress, chainId);
      expect(result).toBe(getNativeAssetForChainId(chainId).assetId);
      expect(CaipAssetTypeStruct.validate(result)).toStrictEqual([
        undefined,
        result,
      ]);
    });

    it('should handle checksummed addresses', () => {
      const address = '0x1F9840a85d5aF5bf1D1762F925BDADdC4201F984';
      const chainId = 'eip155:1' as CaipChainId;

      const result = toAssetId(address, chainId);
      expect(result).toBe(`eip155:1/erc20:${address}`);
      expect(CaipAssetTypeStruct.validate(result)).toStrictEqual([
        undefined,
        result,
      ]);
    });

    it('creates Stellar classic asset ID from CODE-ISSUER reference', () => {
      const ref =
        'USDY-GAJMPX5NBOG6TQFPQGRABJEEB2YE7RFRLUKJDZAZGAD5GFX4J7TADAZ6';
      const chainId = MultichainNetworks.STELLAR;

      const result = toAssetId(ref, chainId);
      expect(result).toBe(`${chainId}/asset:${ref}`);
      expect(CaipAssetTypeStruct.validate(result)).toStrictEqual([
        undefined,
        result,
      ]);
    });

    it('creates Stellar SEP-41 asset ID from Soroban contract StrKey', () => {
      const contractId =
        'CAUP7NFABXE5TJRL3FKTPMWRLC7IAXYDCTHQRFSCLR5TMGKHOOQO772J';
      const chainId = MultichainNetworks.STELLAR;

      const result = toAssetId(contractId, chainId);
      expect(result).toBe(`${chainId}/sep41:${contractId}`);
      expect(CaipAssetTypeStruct.validate(result)).toStrictEqual([
        undefined,
        result,
      ]);
    });

    it('creates Stellar SEP-41 asset ID when reference includes sep41: prefix', () => {
      const contractId =
        'CBOOCGZSVRSZFRE4U2NWR2B4RXYVJWRCBTGOUD2JPI2TDJPWMTJX7FZP';
      const chainId = MultichainNetworks.STELLAR;

      expect(toAssetId(contractId, chainId)).toBe(
        `${chainId}/sep41:${contractId}`,
      );
      expect(toAssetId(`sep41:${contractId}`, chainId)).toBe(
        `${chainId}/sep41:${contractId}`,
      );
    });
  });

  describe('toNormalizedCaipAssetId', () => {
    const usdcAddress = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48';
    const normalizedUsdcId =
      'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';

    it('returns a normalized CAIP-19 id for a caip chain id and address', () => {
      expect(toNormalizedCaipAssetId(usdcAddress, 'eip155:1')).toBe(
        normalizedUsdcId,
      );
    });

    it('returns undefined for decimal chain ids that would make toAssetId throw', () => {
      expect(toNormalizedCaipAssetId(usdcAddress, '1')).toBeUndefined();
    });

    it('returns undefined when the address is missing', () => {
      expect(toNormalizedCaipAssetId(undefined, '0x1')).toBeUndefined();
    });

    it('normalizes an existing CAIP-19 asset id without a chain id', () => {
      expect(
        toNormalizedCaipAssetId(
          'eip155:1/erc20:0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
        ),
      ).toBe(normalizedUsdcId);
    });
  });

  describe('toCanonicalAssetId', () => {
    it('resolves the Arc ERC-20 USDC id to the native USDC id', () => {
      expect(
        toCanonicalAssetId(
          'eip155:5042/erc20:0x3600000000000000000000000000000000000000',
        ),
      ).toBe('eip155:5042/slip44:5042');
    });

    it('resolves aliases regardless of casing', () => {
      expect(
        toCanonicalAssetId(
          'EIP155:5042/ERC20:0x3600000000000000000000000000000000000000',
        ),
      ).toBe('eip155:5042/slip44:5042');
    });

    it('returns the native Arc USDC id unchanged', () => {
      expect(toCanonicalAssetId('eip155:5042/slip44:5042')).toBe(
        'eip155:5042/slip44:5042',
      );
    });

    it('returns ids without an alias unchanged', () => {
      const assetId =
        'eip155:5042/erc20:0xbEf5f6d51CB62b58e6A8f77868681825C6fe21c1';

      expect(toCanonicalAssetId(assetId)).toBe(assetId);
    });
  });

  describe('getAssetImageUrl', () => {
    it('should return correct image URL for a CAIP asset ID', () => {
      const assetId = 'eip155:1/erc20:0x123' as CaipAssetType;
      const expectedUrl = `${STATIC_METAMASK_BASE_URL}/api/v2/tokenIcons/assets/eip155/1/erc20/0x123.png`;

      expect(getAssetImageUrl(assetId, 'eip155:1')).toBe(expectedUrl);
    });

    it('keeps the SLIP-44 path for a native asset on a chain missing from the bridge native asset map', () => {
      const assetId = 'eip155:50/slip44:550' as CaipAssetType;
      const expectedUrl = `${STATIC_METAMASK_BASE_URL}/api/v2/tokenIcons/assets/eip155/50/slip44/550.png`;

      expect(getAssetImageUrl(assetId, 'eip155:50')).toBe(expectedUrl);
    });

    (
      [
        ['Ethereum', 'eip155:1/slip44:60', 'eip155:1'],
        ['Arc', 'eip155:5042/slip44:5042', 'eip155:5042'],
        ['Polygon', 'eip155:137/slip44:966', 'eip155:137'],
      ] as [string, CaipAssetType, CaipChainId][]
    ).forEach(([name, assetId, chainId]) => {
      it(`keeps the SLIP-44 path for ${name} native asset`, () => {
        const expectedUrl = `${STATIC_METAMASK_BASE_URL}/api/v2/tokenIcons/assets/${assetId.replaceAll(':', '/')}.png`;

        expect(getAssetImageUrl(assetId, chainId)).toBe(expectedUrl);
      });
    });

    it('keeps the SLIP-44 path for a non-EVM native asset', () => {
      const assetId =
        `${MultichainNetworks.SOLANA}/slip44:501` as CaipAssetType;
      const expectedUrl = `${STATIC_METAMASK_BASE_URL}/api/v2/tokenIcons/assets/${assetId.replaceAll(':', '/')}.png`;

      expect(getAssetImageUrl(assetId, MultichainNetworks.SOLANA)).toBe(
        expectedUrl,
      );
    });

    it('still lowercases an ERC-20 address and ignores slip44 handling', () => {
      const assetId =
        'eip155:50/erc20:0x2A8E898b6242355c290E1f4Fc966b8788729A4D4' as CaipAssetType;
      const expectedUrl = `${STATIC_METAMASK_BASE_URL}/api/v2/tokenIcons/assets/eip155/50/erc20/0x2a8e898b6242355c290e1f4fc966b8788729a4d4.png`;

      expect(getAssetImageUrl(assetId, 'eip155:50')).toBe(expectedUrl);
    });

    it('resolves a bare hex address through toAssetId', () => {
      const address = '0x2A8E898b6242355c290E1f4Fc966b8788729A4D4';
      const url = getAssetImageUrl(address, 'eip155:50');

      expect(url).toContain('/eip155/50/erc20/0x');
      expect(url).not.toContain('slip44');
    });

    it('should return correct image URL for non-hex CAIP asset ID', () => {
      const assetId =
        `${MultichainNetworks.SOLANA}/token:aBCD` as CaipAssetType;
      const expectedUrl =
        'https://static.cx.metamask.io/api/v2/tokenIcons/assets/solana/5eykt4usfv8p8njdtrepy1vzqkqzkvdp/token/abcd.png';

      expect(getAssetImageUrl(assetId, 'eip155:1')).toBe(expectedUrl);
    });

    it('should handle asset IDs with multiple colons', () => {
      const assetId = 'test:chain:1/token:0x123' as CaipAssetType;

      expect(getAssetImageUrl(assetId, 'eip155:1')).toBe(undefined);
    });
  });

  describe('fetchAssetMetadata', () => {
    const mockAddress = '0x123' as Hex;
    const mockChainId = 'eip155:1' as CaipChainId;
    const mockHexChainId = '0x1' as Hex;
    const mockAssetId = 'eip155:1/erc20:0x123' as CaipAssetType;

    beforeEach(() => {
      jest.clearAllMocks();
      (toEvmCaipChainId as jest.Mock).mockReturnValue(mockChainId);
    });

    it('should fetch EVM token metadata successfully', async () => {
      const mockMetadata = {
        assetId: mockAssetId + 'ABcDe',
        symbol: 'TEST',
        name: 'Test Token',
        decimals: 18,
      };

      mockFetchWithTimeout.mockResolvedValueOnce({
        json: async () => await Promise.resolve([mockMetadata]),
      });

      const result = await fetchAssetMetadata(
        mockAddress + 'ABcDe',
        mockHexChainId,
      );

      expect(mockFetchWithTimeout).toHaveBeenCalledWith(
        `${TOKEN_API_V3_BASE_URL}/assets?assetIds=${mockAssetId + 'ABcDe'}`,
        {
          method: 'GET',
          headers: { 'X-Client-Id': 'extension' },
        },
      );

      expect(result).toStrictEqual({
        symbol: 'TEST',
        decimals: 18,
        image:
          'https://static.cx.metamask.io/api/v2/tokenIcons/assets/eip155/1/erc20/0x123abcde.png',
        assetId: 'eip155:1/erc20:0x123ABcDe',
        address: '0x123abcde',
        chainId: mockHexChainId,
      });
    });

    it('should fetch Solana token metadata successfully', async () => {
      const solanaChainId = MultichainNetwork.Solana;
      const solanaAddress = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
      const solanaAssetId = `${solanaChainId}/token:${solanaAddress}`;

      const mockMetadata = {
        assetId: solanaAssetId,
        symbol: 'SOL',
        name: 'Solana Token',
        decimals: 9,
      };

      mockFetchWithTimeout.mockResolvedValueOnce({
        json: async () => await Promise.resolve([mockMetadata]),
      });

      const mockSignal = new AbortController().signal;
      const result = await fetchAssetMetadata(
        solanaAddress,
        solanaChainId,
        mockSignal,
      );

      expect(mockFetchWithTimeout).toHaveBeenCalledWith(
        'https://tokens.api.cx.metamask.io/v3/assets?assetIds=solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
        {
          headers: { 'X-Client-Id': 'extension' },
          method: 'GET',
          signal: mockSignal,
        },
      );
      expect(result).toStrictEqual({
        symbol: 'SOL',
        decimals: 9,
        image:
          'https://static.cx.metamask.io/api/v2/tokenIcons/assets/solana/5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token/EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v.png',
        assetId: solanaAssetId,
        address: solanaAddress,
        chainId: solanaChainId,
      });
    });

    it('should handle CAIP chain IDs', async () => {
      const mockMetadata = {
        assetId: mockAssetId,
        symbol: 'TEST',
        name: 'Test Token',
        decimals: 18,
      };

      mockFetchWithTimeout.mockResolvedValueOnce({
        json: async () => await Promise.resolve([mockMetadata]),
      });

      const result = await fetchAssetMetadata(mockAddress, mockChainId);

      expect(toEvmCaipChainId).not.toHaveBeenCalled();

      expect(mockFetchWithTimeout).toHaveBeenCalledWith(
        'https://tokens.api.cx.metamask.io/v3/assets?assetIds=eip155:1/erc20:0x123',
        {
          headers: { 'X-Client-Id': 'extension' },
          method: 'GET',
          signal: undefined,
        },
      );

      expect(result).toStrictEqual({
        symbol: 'TEST',
        decimals: 18,
        image:
          'https://static.cx.metamask.io/api/v2/tokenIcons/assets/eip155/1/erc20/0x123.png',
        assetId: mockAssetId,
        address: mockAddress,
        chainId: mockHexChainId,
      });
    });

    it('should handle hex chain IDs', async () => {
      const mockMetadata = {
        assetId: mockAssetId,
        symbol: 'TEST',
        name: 'Test Token',
        decimals: 18,
      };

      mockFetchWithTimeout.mockResolvedValueOnce({
        json: async () => await Promise.resolve([mockMetadata]),
      });

      const result = await fetchAssetMetadata(mockAddress, mockHexChainId);

      expect(toEvmCaipChainId).toHaveBeenCalledWith(mockHexChainId);
      expect(mockFetchWithTimeout).toHaveBeenCalledWith(
        'https://tokens.api.cx.metamask.io/v3/assets?assetIds=eip155:1/erc20:0x123',
        {
          headers: { 'X-Client-Id': 'extension' },
          method: 'GET',
          signal: undefined,
        },
      );

      expect(result).toStrictEqual({
        symbol: 'TEST',
        decimals: 18,
        image:
          'https://static.cx.metamask.io/api/v2/tokenIcons/assets/eip155/1/erc20/0x123.png',
        assetId: mockAssetId,
        address: mockAddress,
        chainId: mockHexChainId,
      });
    });

    it('should return undefined when API call fails', async () => {
      mockFetchWithTimeout.mockRejectedValueOnce(new Error('API Error'));
      const result = await fetchAssetMetadata(mockAddress, mockHexChainId);
      expect(result).toBeUndefined();
    });

    it('should return undefined when metadata processing fails', async () => {
      mockFetchWithTimeout.mockResolvedValueOnce([null]);
      const result = await fetchAssetMetadata(mockAddress, mockHexChainId);
      expect(result).toBeUndefined();
    });

    it('should return undefined when EVM address is not valid', async () => {
      const result = await fetchAssetMetadata('abc', mockHexChainId);
      expect(mockFetchWithTimeout).not.toHaveBeenCalled();
      expect(result).toStrictEqual(undefined);
    });
  });

  describe('fetchAssetMetadataForAssetIds', () => {
    const mockChainId = 'eip155:1' as CaipChainId;
    const mockAssetId = 'eip155:1/erc20:0x123' as CaipAssetType;

    beforeEach(() => {
      jest.clearAllMocks();
      (toEvmCaipChainId as jest.Mock).mockReturnValue(mockChainId);
    });

    it('should fetch EVM token metadata successfully', async () => {
      const mockMetadata = {
        assetId: (mockAssetId + 'ABcDe').toLowerCase(),
        symbol: 'TEST',
        name: 'Test Token',
        decimals: 18,
      };

      mockFetchWithTimeout.mockResolvedValueOnce({
        json: async () => await Promise.resolve([mockMetadata]),
      });

      const result = await fetchAssetMetadataForAssetIds([
        (mockAssetId + 'ABcDe') as never,
      ]);

      expect(mockFetchWithTimeout).toHaveBeenCalledWith(
        `${TOKEN_API_V3_BASE_URL}/assets?assetIds=${mockAssetId + 'ABcDe'.toLowerCase()}`,
        {
          method: 'GET',
          headers: { 'X-Client-Id': 'extension' },
        },
      );

      expect(result).toStrictEqual({
        [(mockAssetId + 'ABcDe').toLowerCase()]: {
          symbol: 'TEST',
          decimals: 18,
          assetId: 'eip155:1/erc20:0x123abcde',
          name: 'Test Token',
        },
      });
    });

    it('should fetch Solana token metadata successfully', async () => {
      const solanaChainId = MultichainNetwork.Solana;
      const solanaAddress = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
      const solanaAssetId = `${solanaChainId}/token:${solanaAddress}`;

      const mockMetadata = {
        assetId: solanaAssetId,
        symbol: 'SOL',
        name: 'Solana Token',
        decimals: 9,
      };

      mockFetchWithTimeout.mockResolvedValueOnce({
        json: async () =>
          await Promise.resolve([
            mockMetadata,
            { ...mockMetadata, assetId: solanaAssetId + 'ABcDe' },
          ]),
      });

      const mockSignal = new AbortController().signal;
      const result = await fetchAssetMetadataForAssetIds(
        [
          solanaAssetId,
          (solanaAssetId + 'ABcDe') as never,
          getNativeAssetForChainId(solanaChainId).assetId,
        ],
        mockSignal,
      );

      expect(mockFetchWithTimeout).toHaveBeenCalledWith(
        'https://tokens.api.cx.metamask.io/v3/assets?assetIds=solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v,solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1vABcDe,solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44:501',
        {
          headers: { 'X-Client-Id': 'extension' },
          method: 'GET',
          signal: mockSignal,
        },
      );
      expect(result).toStrictEqual({
        'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v':
          {
            assetId:
              'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
            decimals: 9,
            name: 'Solana Token',
            symbol: 'SOL',
          },
        'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1vABcDe':
          {
            assetId:
              'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1vABcDe',
            decimals: 9,
            name: 'Solana Token',
            symbol: 'SOL',
          },
      });
    });

    it('should return null when API call fails', async () => {
      mockFetchWithTimeout.mockRejectedValueOnce(new Error('API Error'));
      const result = await fetchAssetMetadataForAssetIds([mockAssetId]);
      expect(result).toBeNull();
    });

    it('should return null when metadata processing fails', async () => {
      mockFetchWithTimeout.mockResolvedValueOnce([null]);
      const result = await fetchAssetMetadataForAssetIds([mockAssetId]);
      expect(result).toBeNull();
    });

    it('should return null when EVM address is not valid', async () => {
      const result = await fetchAssetMetadataForAssetIds(['abc' as never]);
      expect(mockFetchWithTimeout).not.toHaveBeenCalled();
      expect(result).toStrictEqual(null);
    });
  });

  describe('isEvmChainId', () => {
    it('should return true for EVM chain ids on caip format', () => {
      expect(isEvmChainId('eip155:1')).toBe(true);
    });

    it('should return true for EVM chain ids on hex format', () => {
      expect(isEvmChainId('0x1')).toBe(true);
    });

    it('should return false for non-EVM chain ids', () => {
      expect(isEvmChainId('solana:1')).toBe(false);
    });

    it('should return true for EVM chain ids passed as decimal strings', () => {
      // Test Injective testnet (1439) - the original bug case
      expect(isEvmChainId('1439' as Hex)).toBe(true);
      // Test other EVM chains as decimal strings
      expect(isEvmChainId('1' as Hex)).toBe(true); // Ethereum mainnet
      expect(isEvmChainId('137' as Hex)).toBe(true); // Polygon
      expect(isEvmChainId('1776' as Hex)).toBe(true); // Injective mainnet
    });

    it('should return false for non-EVM chain ids passed as decimal strings', () => {
      // Test Solana (1151111081099710)
      expect(isEvmChainId('1151111081099710' as Hex)).toBe(false);
      // Test Bitcoin (20000000000001)
      expect(isEvmChainId('20000000000001' as Hex)).toBe(false);
      // Test Tron (728126428)
      expect(isEvmChainId('728126428' as Hex)).toBe(false);
    });

    it('should handle Injective testnet chainId in different formats', () => {
      // All these should return true for Injective testnet (1439)
      expect(isEvmChainId('1439' as Hex)).toBe(true); // Decimal string
      expect(isEvmChainId('0x59f' as Hex)).toBe(true); // Hex format
      expect(isEvmChainId('eip155:1439' as CaipChainId)).toBe(true); // CAIP format
    });

    it('returns false for non-string chain ids without recursing', () => {
      let depth = 0;
      const chainId = {
        toString() {
          depth += 1;
          isEvmChainId(chainId as never);
          return '0x1';
        },
      };

      expect(isEvmChainId(chainId as never)).toBe(false);
      expect(depth).toBe(0);
    });
  });

  describe('isTronSpecialAsset', () => {
    const tronMainnet = MultichainNetworks.TRON;
    const tronNile = MultichainNetworks.TRON_NILE;
    const tronShasta = MultichainNetworks.TRON_SHASTA;

    (
      Object.entries(TRON_SPECIAL_ASSET_CAIP_TYPES) as [
        string,
        TronSpecialAssetCaipType,
      ][]
    ).forEach(([key, assetType]) => {
      it(`returns true for ${key} on Tron mainnet`, () => {
        expect(
          isTronSpecialAsset(`${tronMainnet}/${assetType}` as CaipAssetType),
        ).toBe(true);
      });
    });

    it('returns true for special assets on Tron Nile testnet', () => {
      expect(
        isTronSpecialAsset(
          `${tronNile}/${TRON_SPECIAL_ASSET_CAIP_TYPES.ENERGY}` as CaipAssetType,
        ),
      ).toBe(true);
    });

    it('returns true for special assets on Tron Shasta testnet', () => {
      expect(
        isTronSpecialAsset(
          `${tronShasta}/${TRON_SPECIAL_ASSET_CAIP_TYPES.BANDWIDTH}` as CaipAssetType,
        ),
      ).toBe(true);
    });

    it('returns false for native TRX (slip44:195)', () => {
      expect(
        isTronSpecialAsset(`${tronMainnet}/slip44:195` as CaipAssetType),
      ).toBe(false);
    });

    it('returns false for a normal Tron TRC20 token', () => {
      expect(
        isTronSpecialAsset(
          `${tronMainnet}/trc20:TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t` as CaipAssetType,
        ),
      ).toBe(false);
    });

    it('returns false for non-Tron CAIP IDs', () => {
      expect(isTronSpecialAsset('eip155:1/erc20:0x123' as CaipAssetType)).toBe(
        false,
      );
      expect(
        isTronSpecialAsset(
          'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44:501' as CaipAssetType,
        ),
      ).toBe(false);
    });

    it('returns false for undefined', () => {
      expect(isTronSpecialAsset(undefined)).toBe(false);
    });

    it('returns false for non-CAIP strings', () => {
      expect(isTronSpecialAsset('0xabc123')).toBe(false);
      expect(isTronSpecialAsset('')).toBe(false);
      expect(isTronSpecialAsset('not-a-caip-id')).toBe(false);
    });
  });
});
