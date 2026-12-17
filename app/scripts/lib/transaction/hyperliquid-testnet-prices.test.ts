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

      expect(withHyperliquidTestnetPrices(state).assetsPrice).toStrictEqual({
        [MAINNET_USDC]: USDC_PRICE,
        [TESTNET_USDC2]: USDC_PRICE,
      });
    });

    it('replaces an entry that is not a fungible price', () => {
      const state = buildState({
        assetsPrice: {
          [MAINNET_USDC]: USDC_PRICE,
          [TESTNET_USDC2]: { ...NFT_PRICE, price: 0 },
        },
      });

      expect(
        withHyperliquidTestnetPrices(state).assetsPrice[TESTNET_USDC2],
      ).toStrictEqual(USDC_PRICE);
    });

    it('prices a lowercase-only USDC2 entry, the key Pay resolves before checksummed indexing', () => {
      const lowercaseUsdc2 = TESTNET_USDC2.toLowerCase();
      const state = buildState({
        assetsInfo: { [lowercaseUsdc2]: USDC_INFO },
        assetsPrice: { [MAINNET_USDC]: USDC_PRICE },
      });

      expect(withHyperliquidTestnetPrices(state).assetsPrice).toStrictEqual({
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

      expect(
        withHyperliquidTestnetPrices(state).assetsPrice[TESTNET_USDC2],
      ).toBe(USDC_PRICE);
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

      expect(withHyperliquidTestnetPrices(state).assetsPrice).toStrictEqual({
        [MAINNET_USDC]: USDC_PRICE,
        [TESTNET_USDC2]: usdc2Price,
        [lowercaseUsdc2]: usdc2Price,
      });
    });

    const unchangedCases: [
      string,
      Partial<Pick<AssetsControllerState, 'assetsInfo' | 'assetsPrice'>>,
    ][] = [
      [
        'keeps its own price',
        {
          assetsPrice: {
            [MAINNET_USDC]: USDC_PRICE,
            [TESTNET_USDC2]: { ...USDC_PRICE, price: 1 },
          },
        },
      ],
      ['stays without a price when Arbitrum USDC has none', {}],
      [
        'ignores a non-fungible Arbitrum USDC price',
        { assetsPrice: { [MAINNET_USDC]: NFT_PRICE } },
      ],
      [
        'leaves a lowercase-only USDC2 entry unpriced when Arbitrum USDC has none',
        { assetsInfo: { [TESTNET_USDC2.toLowerCase()]: USDC_INFO } },
      ],
    ];
    for (const [label, input] of unchangedCases) {
      it(`returns state unchanged: ${label}`, () => {
        const state = buildState(input);
        const result = withHyperliquidTestnetPrices(state);

        expect(result).toBe(state);
        if (Object.keys(input.assetsPrice ?? {}).length === 0) {
          expect(result.assetsPrice).toStrictEqual({});
        }
      });
    }
  });

  describe('Arbitrum Sepolia native ETH', () => {
    it('prices every native entry of the chain from Arbitrum ETH', () => {
      const state = buildState({
        assetsInfo: {
          [MAINNET_ETH]: NATIVE_INFO,
          'eip155:421614/slip44:1': NATIVE_INFO,
          [TESTNET_ETH]: NATIVE_INFO,
        },
        assetsPrice: { [MAINNET_ETH]: ETH_PRICE },
      });

      expect(withHyperliquidTestnetPrices(state).assetsPrice).toStrictEqual({
        [MAINNET_ETH]: ETH_PRICE,
        'eip155:421614/slip44:1': ETH_PRICE,
        [TESTNET_ETH]: ETH_PRICE,
      });
    });

    const unchangedCases: [
      string,
      Partial<Pick<AssetsControllerState, 'assetsInfo' | 'assetsPrice'>>,
    ][] = [
      [
        'keeps its own price',
        {
          assetsInfo: {
            [MAINNET_ETH]: NATIVE_INFO,
            [TESTNET_ETH]: NATIVE_INFO,
          },
          assetsPrice: {
            [MAINNET_ETH]: ETH_PRICE,
            [TESTNET_ETH]: { ...ETH_PRICE, price: 1 },
          },
        },
      ],
      [
        'stays without a price when Arbitrum ETH has none',
        {
          assetsInfo: {
            [MAINNET_ETH]: NATIVE_INFO,
            [TESTNET_ETH]: NATIVE_INFO,
          },
        },
      ],
      [
        'does not price a non-native Arbitrum Sepolia token',
        {
          assetsInfo: {
            [MAINNET_ETH]: NATIVE_INFO,
            'eip155:421614/erc20:0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d':
              USDC_INFO,
          },
          assetsPrice: { [MAINNET_ETH]: ETH_PRICE },
        },
      ],
    ];
    for (const [label, input] of unchangedCases) {
      it(`returns state unchanged: ${label}`, () => {
        const state = buildState(input);

        expect(withHyperliquidTestnetPrices(state)).toBe(state);
      });
    }
  });

  it('leaves mainnet and other entries unchanged without mutating input state', () => {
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
    expect(Object.keys(state.assetsPrice)).toStrictEqual([
      MAINNET_USDC,
      MAINNET_ETH,
      'eip155:1/slip44:60',
    ]);
  });
});
