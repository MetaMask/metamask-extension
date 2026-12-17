import {
  getDefaultAssetsControllerState,
  type AssetsControllerState,
  type FungibleAssetMetadata,
  type FungibleAssetPrice,
  type NFTAssetPrice,
} from '@metamask/assets-controller';
import { withHyperliquidTestnetPrices } from './hyperliquid-testnet-prices';

const TESTNET_USDC2 =
  'eip155:421614/erc20:0x1baAbB04529D43a73232B713C0FE471f7c7334d5';
const MAINNET_USDC =
  'eip155:42161/erc20:0xaf88d065e77c8cC2239327C5EDb3A432268e5831';
const TESTNET_ETH = 'eip155:421614/slip44:60';
const MAINNET_ETH = 'eip155:42161/slip44:60';

const USDC_PRICE: FungibleAssetPrice = {
  assetPriceType: 'fungible',
  price: 0.9998,
  usdPrice: 0.9998,
  lastUpdated: 1,
};

const ETH_PRICE: FungibleAssetPrice = {
  assetPriceType: 'fungible',
  price: 3000,
  usdPrice: 3000,
  lastUpdated: 1,
};

const NFT_PRICE: NFTAssetPrice = {
  assetPriceType: 'nft',
  price: 1,
  lastUpdated: 1,
};

const NATIVE_INFO: FungibleAssetMetadata = {
  type: 'native',
  symbol: 'ETH',
  name: 'Ether',
  decimals: 18,
};

const USDC_INFO: FungibleAssetMetadata = {
  type: 'erc20',
  symbol: 'USDC',
  name: 'USD Coin',
  decimals: 6,
};

function buildState({
  assetsInfo = {},
  assetsPrice = {},
}: Partial<
  Pick<AssetsControllerState, 'assetsInfo' | 'assetsPrice'>
>): AssetsControllerState {
  return { ...getDefaultAssetsControllerState(), assetsInfo, assetsPrice };
}

describe('withHyperliquidTestnetPrices', () => {
  describe('USDC2', () => {
    it('takes the Arbitrum USDC price when it has none', () => {
      const state = buildState({ assetsPrice: { [MAINNET_USDC]: USDC_PRICE } });

      const result = withHyperliquidTestnetPrices(state);

      expect(result.assetsPrice).toStrictEqual({
        [MAINNET_USDC]: USDC_PRICE,
        [TESTNET_USDC2]: USDC_PRICE,
      });
    });

    it('keeps its own price', () => {
      const usdc2Price = { ...USDC_PRICE, price: 1 };
      const state = buildState({
        assetsPrice: {
          [MAINNET_USDC]: USDC_PRICE,
          [TESTNET_USDC2]: usdc2Price,
        },
      });

      const result = withHyperliquidTestnetPrices(state);

      expect(result).toBe(state);
    });

    it('replaces an entry that is not a fungible price', () => {
      const state = buildState({
        assetsPrice: {
          [MAINNET_USDC]: USDC_PRICE,
          [TESTNET_USDC2]: { ...NFT_PRICE, price: 0 },
        },
      });

      const result = withHyperliquidTestnetPrices(state);

      expect(result.assetsPrice[TESTNET_USDC2]).toStrictEqual(USDC_PRICE);
    });

    it('stays without a price, never 0, when Arbitrum USDC has none', () => {
      const state = buildState({});

      const result = withHyperliquidTestnetPrices(state);

      expect(result).toBe(state);
      expect(result.assetsPrice).toStrictEqual({});
    });

    it('ignores an Arbitrum USDC price that is not fungible', () => {
      const state = buildState({
        assetsPrice: { [MAINNET_USDC]: NFT_PRICE },
      });

      const result = withHyperliquidTestnetPrices(state);

      expect(result).toBe(state);
    });

    it('prices a lowercase-only USDC2 entry, the key Pay resolves before the checksummed one is indexed', () => {
      const lowercaseUsdc2 = TESTNET_USDC2.toLowerCase();
      const state = buildState({
        assetsInfo: { [lowercaseUsdc2]: USDC_INFO },
        assetsPrice: { [MAINNET_USDC]: USDC_PRICE },
      });

      const result = withHyperliquidTestnetPrices(state);

      expect(result.assetsPrice).toStrictEqual({
        [MAINNET_USDC]: USDC_PRICE,
        [TESTNET_USDC2]: USDC_PRICE,
        [lowercaseUsdc2]: USDC_PRICE,
      });
    });

    it('takes a lowercase Arbitrum USDC price when the checksummed entry has none', () => {
      const lowercaseMainnetUsdc = MAINNET_USDC.toLowerCase();
      const state = buildState({
        assetsInfo: { [lowercaseMainnetUsdc]: USDC_INFO },
        assetsPrice: { [lowercaseMainnetUsdc]: USDC_PRICE },
      });

      const result = withHyperliquidTestnetPrices(state);

      expect(result.assetsPrice[TESTNET_USDC2]).toBe(USDC_PRICE);
    });

    it('gives a lowercase USDC2 entry the checksummed USDC2 price rather than the stand-in', () => {
      const lowercaseUsdc2 = TESTNET_USDC2.toLowerCase();
      const usdc2Price = { ...USDC_PRICE, price: 1 };
      const state = buildState({
        assetsInfo: { [lowercaseUsdc2]: USDC_INFO },
        assetsPrice: {
          [MAINNET_USDC]: USDC_PRICE,
          [TESTNET_USDC2]: usdc2Price,
        },
      });

      const result = withHyperliquidTestnetPrices(state);

      expect(result.assetsPrice).toStrictEqual({
        [MAINNET_USDC]: USDC_PRICE,
        [TESTNET_USDC2]: usdc2Price,
        [lowercaseUsdc2]: usdc2Price,
      });
    });

    it('leaves a lowercase-only USDC2 entry without a price, never 0, when Arbitrum USDC has none', () => {
      const state = buildState({
        assetsInfo: {
          [TESTNET_USDC2.toLowerCase()]: USDC_INFO,
        },
      });

      const result = withHyperliquidTestnetPrices(state);

      expect(result).toBe(state);
    });
  });

  describe('Arbitrum Sepolia native ETH', () => {
    it('takes the Arbitrum ETH price when it has none', () => {
      const state = buildState({
        assetsInfo: { [MAINNET_ETH]: NATIVE_INFO, [TESTNET_ETH]: NATIVE_INFO },
        assetsPrice: { [MAINNET_ETH]: ETH_PRICE },
      });

      const result = withHyperliquidTestnetPrices(state);

      expect(result.assetsPrice).toStrictEqual({
        [MAINNET_ETH]: ETH_PRICE,
        [TESTNET_ETH]: ETH_PRICE,
      });
    });

    it('prices every native entry of the chain', () => {
      const state = buildState({
        assetsInfo: {
          [MAINNET_ETH]: NATIVE_INFO,
          'eip155:421614/slip44:1': NATIVE_INFO,
          [TESTNET_ETH]: NATIVE_INFO,
        },
        assetsPrice: { [MAINNET_ETH]: ETH_PRICE },
      });

      const result = withHyperliquidTestnetPrices(state);

      expect(result.assetsPrice).toStrictEqual({
        [MAINNET_ETH]: ETH_PRICE,
        'eip155:421614/slip44:1': ETH_PRICE,
        [TESTNET_ETH]: ETH_PRICE,
      });
    });

    it('keeps its own price', () => {
      const testnetPrice = { ...ETH_PRICE, price: 1 };
      const state = buildState({
        assetsInfo: { [MAINNET_ETH]: NATIVE_INFO, [TESTNET_ETH]: NATIVE_INFO },
        assetsPrice: { [MAINNET_ETH]: ETH_PRICE, [TESTNET_ETH]: testnetPrice },
      });

      const result = withHyperliquidTestnetPrices(state);

      expect(result).toBe(state);
    });

    it('stays without a price, never 0, when Arbitrum ETH has none', () => {
      const state = buildState({
        assetsInfo: { [MAINNET_ETH]: NATIVE_INFO, [TESTNET_ETH]: NATIVE_INFO },
      });

      const result = withHyperliquidTestnetPrices(state);

      expect(result).toBe(state);
      expect(result.assetsPrice).toStrictEqual({});
    });

    it('does not price an Arbitrum Sepolia token that is not native', () => {
      const state = buildState({
        assetsInfo: {
          [MAINNET_ETH]: NATIVE_INFO,
          'eip155:421614/erc20:0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d':
            USDC_INFO,
        },
        assetsPrice: { [MAINNET_ETH]: ETH_PRICE },
      });

      const result = withHyperliquidTestnetPrices(state);

      expect(result).toBe(state);
    });
  });

  it('leaves mainnet and other entries unchanged', () => {
    const otherPrice = { ...ETH_PRICE, price: 1400 };
    const state = buildState({
      assetsInfo: { [MAINNET_ETH]: NATIVE_INFO, [TESTNET_ETH]: NATIVE_INFO },
      assetsPrice: {
        [MAINNET_USDC]: USDC_PRICE,
        [MAINNET_ETH]: ETH_PRICE,
        'eip155:1/slip44:60': otherPrice,
      },
    });

    const result = withHyperliquidTestnetPrices(state);

    expect(result.assetsInfo).toBe(state.assetsInfo);
    expect(result.assetsBalance).toBe(state.assetsBalance);
    expect(result.assetsPrice[MAINNET_USDC]).toBe(USDC_PRICE);
    expect(result.assetsPrice[MAINNET_ETH]).toBe(ETH_PRICE);
    expect(result.assetsPrice['eip155:1/slip44:60']).toBe(otherPrice);
  });

  it('does not mutate the given state', () => {
    const state = buildState({ assetsPrice: { [MAINNET_USDC]: USDC_PRICE } });

    withHyperliquidTestnetPrices(state);

    expect(Object.keys(state.assetsPrice)).toStrictEqual([MAINNET_USDC]);
  });
});
