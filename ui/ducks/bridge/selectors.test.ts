import { zeroAddress } from 'ethereumjs-util';
import { BigNumber } from 'bignumber.js';
import {
  ChainId,
  type QuoteResponse,
  QuoteStreamCompleteReason,
  RequestStatus,
  SortOrder,
  toQuoteMetadataV1,
  formatChainIdToCaip,
  getNativeAssetForChainId,
  mergeQuoteMetadata,
  selectIsQuoteExpired,
  sumAmounts,
  toQuoteResponseV2,
  type QuoteMetadata,
} from '@metamask/bridge-controller';
import { toEvmCaipChainId } from '@metamask/multichain-network-controller';
import { setGlobalDevModeChecks } from 'reselect';
import {
  SolAccountType,
  SolScope,
  type CaipAssetType,
} from '@metamask/keyring-api';
import type { AssetsControllerState } from '@metamask/assets-controller';
import { toAssetId } from '../../../shared/lib/asset-utils';
import {
  createBridgeMockStore,
  MOCK_BITCOIN_ACCOUNT,
  MOCK_EVM_ACCOUNT,
  MOCK_LEDGER_ACCOUNT,
  MOCK_SOLANA_ACCOUNT,
} from '../../../test/data/bridge/mock-bridge-store';
import {
  MOCK_ACCOUNT_TRON_MAINNET,
  MOCK_ACCOUNT_STELLAR_PUBNET,
} from '../../../test/data/mock-accounts';
import { CHAIN_IDS, FEATURED_RPCS } from '../../../shared/constants/network';
import { mockNetworkState } from '../../../test/stub/networks';
import mockErc20Erc20Quotes from '../../../test/data/bridge/mock-quotes-erc20-erc20';
import mockBridgeQuotesNativeErc20 from '../../../test/data/bridge/mock-quotes-native-erc20';
import { MultichainNetworks } from '../../../shared/constants/multichain/networks';
import { NETWORK_TO_SHORT_NETWORK_NAME_MAP } from '../../../shared/constants/bridge';
import { TRON_SPECIAL_ASSET_CAIP_TYPES } from '../../../shared/constants/multichain/assets';
import { getBatchSellQuotes } from '../batch-sell/selectors';
import * as stellarAssetsSelectors from '../../selectors/stellar-assets';
import { resolveMinimumBalanceToKeep } from '../../pages/bridge/utils/minimum-reserve';
import {
  getBridgeQuotes,
  getFromAmount,
  getFromChain,
  getFromChains,
  getFromToken,
  getToChain,
  getToChains,
  getToToken,
  getValidationErrors,
  getFromTokenConversionRate,
  getFromTokenBalance,
  getFromAccount,
  getSlippage,
  getQuoteRequest,
  getBridgeSortOrder,
  getTxAlerts,
  getWasTxDeclined,
  getPriceImpactThresholds,
  getTopAssetsFromFeatureFlags,
  getBip44DefaultPairsConfig,
  getQuoteRefreshRate,
  selectNoFeeAssets,
  getLastSelectedChainId,
  getIsToOrFromNonEvm,
  getIsSolanaSwap,
  getIsRWASwap,
  getIsStxEnabled,
  getIsFiatToggleEnabled,
  getAccountGroupNameByInternalAccount,
  getToAccounts,
  getHardwareWalletName,
  getActiveQuoteInsufficientNativeReserveError,
  computeQuoteValidationErrors,
  getFromBalances,
  getInsufficientNativeReserveError,
  getQuoteRequestInsufficientBal,
  getFromTokenBalanceInUsd,
  getFromAmountInCurrency,
  getValidatedFromValue,
  getPriceImpact,
  getIsStockMarketClosed,
  getIsInOffHoursTrading,
  getWarningLabels,
  getBridgeUnavailableQuoteReason,
  getChainValueOrderOverride,
  getIsDestSameAsActiveAccount,
  getDestAccountDisplayName,
} from './selectors';
import { toBridgeToken } from './utils';

/**
 * This suite seeds AssetsController fields via createBridgeMockStore /
 * unified fixture helpers. Override the global jest setup mock so migration
 * selectors resolve those fields instead of legacy controller slices.
 */
jest.mock('../../../shared/lib/assets-unify-state/remote-feature-flag', () => ({
  ...jest.requireActual(
    '../../../shared/lib/assets-unify-state/remote-feature-flag',
  ),
  isAssetsUnifyStateFeatureEnabled: () => true,
}));

const SOL_NATIVE = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44:501';
const SOL_USDC =
  'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const BTC_NATIVE = 'bip122:000000000019d6689c085ae165831e93/slip44:0';
const ETH_NATIVE = 'eip155:1/slip44:60';
const USDC_MAINNET =
  'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';

const fungibleAssetPrice = (
  price: number,
  usdPrice = price,
  lastUpdated = 1,
) => ({
  assetPriceType: 'fungible' as const,
  price,
  usdPrice,
  lastUpdated,
});

const solNativeUnifiedState = (amount: string) => ({
  assetsInfo: {
    [SOL_NATIVE]: {
      type: 'native' as const,
      decimals: 18,
      symbol: 'SOL',
      name: 'Solana',
    },
  },
  assetsBalance: {
    [MOCK_SOLANA_ACCOUNT.id]: {
      [SOL_NATIVE]: { amount },
    },
  },
});

const btcNativeUnifiedState = (amount: string) => ({
  assetsInfo: {
    [BTC_NATIVE]: {
      type: 'native' as const,
      decimals: 18,
      symbol: 'BTC',
      name: 'Bitcoin',
    },
  },
  assetsBalance: {
    [MOCK_BITCOIN_ACCOUNT.id]: {
      [BTC_NATIVE]: { amount },
    },
  },
  assetsPrice: {
    [BTC_NATIVE]: fungibleAssetPrice(91238, 91238, 1764366649),
  },
});

describe('Bridge selectors', () => {
  beforeAll(() => {
    setGlobalDevModeChecks({ inputStabilityCheck: 'never' });
  });

  afterAll(() => {
    setGlobalDevModeChecks({ inputStabilityCheck: 'once' });
  });

  const createBtcBridgeState = ({
    fromTokenInputValue = '1',
    fromNativeBalance = '1',
    nonEvmFeesInNative,
    quoteNativeReserve,
    srcTokenAmount = '100000000',
  }: {
    fromTokenInputValue?: string;
    fromNativeBalance?: string;
    nonEvmFeesInNative?: string;
    quoteNativeReserve?: string;
    srcTokenAmount?: string;
  } = {}) => {
    const btcAsset = getNativeAssetForChainId(ChainId.BTC);
    const ethAsset = getNativeAssetForChainId(ChainId.ETH);
    const btcQuote =
      nonEvmFeesInNative === undefined
        ? undefined
        : {
            quote: {
              requestId: 'btc-quote',
              bridgeId: 'rango',
              aggregator: 'rango',
              srcChainId: ChainId.BTC,
              srcTokenAmount,
              srcAsset: btcAsset,
              destChainId: ChainId.ETH,
              destTokenAmount: '1000000000000000000',
              destAsset: ethAsset,
              minDestTokenAmount: '990000000000000000',
              feeData: {
                metabridge: {
                  amount: '0',
                  asset: btcAsset,
                },
              },
              bridges: ['rango'],
              protocols: ['rango'],
              steps: [],
            },
            trade: {
              unsignedPsbtBase64: 'psbt',
              inputsToSign: null,
            },
            estimatedProcessingTimeInSeconds: 600,
            nonEvmFeesInNative,
          };
    const quote = btcQuote ? toQuoteResponseV2(btcQuote) : undefined;
    if (quote && quoteNativeReserve) {
      quote.quote.feeData.reserve = [
        {
          amount: new BigNumber(quoteNativeReserve)
            .times(10 ** btcAsset.decimals)
            .toFixed(0),
          normalizedAmount: quoteNativeReserve,
          asset: btcAsset,
        },
      ];
    }

    const state = createBridgeMockStore({
      bridgeSliceOverrides: {
        fromTokenInputValue,
        fromToken: toBridgeToken(btcAsset),
        toToken: toBridgeToken(ethAsset),
      },
      bridgeStateOverrides: {
        quotesLastFetched: Date.now(),
        quoteRequest: {
          srcChainId: ChainId.BTC,
          srcTokenAmount,
        },
        quotes: quote ? [quote] : [],
      },
      metamaskStateOverrides: {
        internalAccounts: {
          selectedAccount: MOCK_BITCOIN_ACCOUNT.id,
        },
        ...btcNativeUnifiedState(fromNativeBalance),
      },
    });

    // createBridgeMockStore may still expose legacy conversionRates for quote
    // metadata; keep BTC rate available for fee fiat display assertions.
    state.metamask.conversionRates = {
      ...(state.metamask.conversionRates ?? {}),
      [btcAsset.assetId]: {
        rate: '91238',
        conversionTime: 1764366649,
      },
    };

    return state;
  };

  const createTronBridgeState = ({
    fromTokenInputValue = '1',
    fromNativeBalance = '100',
    nonEvmFeesInNative,
    srcTokenAmount = '1000000',
    extraAssetsBalance,
    extraAssetsInfo,
    networkFee,
  }: {
    fromTokenInputValue?: string;
    fromNativeBalance?: string;
    nonEvmFeesInNative?: string;
    srcTokenAmount?: string;
    extraAssetsBalance?: Record<string, { amount: string }>;
    extraAssetsInfo?: Record<
      string,
      { type: 'resource'; decimals: number; symbol: string; name: string }
    >;
    networkFee?: {
      amount: string;
      normalizedAmount: string;
      asset: {
        assetId: string;
        decimals: number;
        symbol: string;
        name: string;
      };
    };
  } = {}) => {
    const tronAsset = getNativeAssetForChainId(ChainId.TRON);
    const ethAsset = getNativeAssetForChainId(ChainId.ETH);
    const tronQuote =
      nonEvmFeesInNative === undefined
        ? undefined
        : {
            quote: {
              requestId: 'tron-quote',
              bridgeId: 'rango',
              aggregator: 'rango',
              srcChainId: ChainId.TRON,
              srcTokenAmount,
              srcAsset: tronAsset,
              destChainId: ChainId.ETH,
              destTokenAmount: '1000000000000000000',
              destAsset: ethAsset,
              minDestTokenAmount: '990000000000000000',
              feeData: {
                metabridge: {
                  amount: '0',
                  asset: tronAsset,
                },
              },
              bridges: ['rango'],
              protocols: ['rango'],
              steps: [],
            },
            trade: {
              // eslint-disable-next-line @typescript-eslint/naming-convention
              raw_data_hex: 'deadbeef',
            },
            estimatedProcessingTimeInSeconds: 120,
            nonEvmFeesInNative,
          };

    const quotes = tronQuote
      ? [
          (() => {
            const quote = toQuoteResponseV2(tronQuote);
            if (!networkFee) {
              return quote;
            }
            return {
              ...quote,
              quote: {
                ...quote.quote,
                feeData: {
                  ...quote.quote.feeData,
                  network: [networkFee],
                },
              },
            };
          })(),
        ]
      : [];

    return createBridgeMockStore({
      bridgeSliceOverrides: {
        fromTokenInputValue,
        fromToken: toBridgeToken(tronAsset),
        toToken: toBridgeToken(ethAsset),
      },
      bridgeStateOverrides: {
        quotesLastFetched: Date.now(),
        quoteRequest: {
          srcChainId: ChainId.TRON,
          srcTokenAmount,
        },
        quotes: quotes as QuoteResponse[],
      },
      metamaskStateOverrides: {
        internalAccounts: {
          accounts: {
            [MOCK_ACCOUNT_TRON_MAINNET.id]: MOCK_ACCOUNT_TRON_MAINNET,
          },
          selectedAccount: MOCK_ACCOUNT_TRON_MAINNET.id,
        },
        assetsInfo: {
          [tronAsset.assetId]: {
            type: 'native' as const,
            decimals: 6,
            symbol: 'TRX',
            name: 'Tron',
          },
          ...extraAssetsInfo,
        },
        assetsBalance: {
          [MOCK_ACCOUNT_TRON_MAINNET.id]: {
            [tronAsset.assetId]: {
              amount: fromNativeBalance,
            },
            ...extraAssetsBalance,
          },
        },
      },
    });
  };

  const getTronBandwidthAsset = () => {
    const tronAsset = getNativeAssetForChainId(ChainId.TRON);
    const chainId = tronAsset.assetId.slice(
      0,
      tronAsset.assetId.lastIndexOf('/'),
    );
    return {
      assetId:
        `${chainId}/${TRON_SPECIAL_ASSET_CAIP_TYPES.BANDWIDTH}` as CaipAssetType,
      decimals: 0,
      symbol: 'BANDWIDTH',
      name: 'Bandwidth',
    };
  };

  const createTronBandwidthFeeState = ({
    bandwidthBalance,
    bandwidthFee = '100',
    fromNativeBalance = '100',
  }: {
    bandwidthBalance: string;
    bandwidthFee?: string;
    fromNativeBalance?: string;
  }) => {
    const bandwidthAsset = getTronBandwidthAsset();
    return createTronBridgeState({
      fromNativeBalance,
      nonEvmFeesInNative: bandwidthFee,
      extraAssetsBalance: {
        [bandwidthAsset.assetId]: { amount: bandwidthBalance },
      },
      extraAssetsInfo: {
        [bandwidthAsset.assetId]: {
          type: 'resource',
          decimals: 0,
          symbol: 'BANDWIDTH',
          name: 'Bandwidth',
        },
      },
      networkFee: {
        amount: bandwidthFee,
        normalizedAmount: bandwidthFee,
        asset: bandwidthAsset,
      },
    });
  };

  const createTronZeroNetworkFeeQuoteState = () =>
    createTronBridgeState({ nonEvmFeesInNative: '0' });

  const createBtcZeroNetworkFeeQuoteState = () =>
    createBtcBridgeState({ nonEvmFeesInNative: '0' });

  describe('getFromChain', () => {
    it('returns the fromChain from the multichain network controller', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            chainRanking: [{ chainId: formatChainIdToCaip(ChainId.ARBITRUM) }],
          },
        },
        bridgeSliceOverrides: {
          toToken: toBridgeToken(getNativeAssetForChainId('0xe708')),
          // toToken: toBridgeToken(getNativeAssetForChainId(10)),
        },
        metamaskStateOverrides: {
          ...mockNetworkState(FEATURED_RPCS[1]),
          ...mockNetworkState({ chainId: CHAIN_IDS.ARBITRUM }),
        },
      });

      const result = getFromChain(state);
      expect(result).toStrictEqual({
        blockExplorerUrls: ['https://localhost/blockExplorer/0xa4b1'],
        chainId: 'eip155:42161',
        defaultBlockExplorerUrlIndex: 0,
        defaultRpcEndpointIndex: 0,
        name: 'Arbitrum',
        nativeCurrency: 'ETH',
        rpcEndpoints: [
          {
            networkClientId: expect.any(String),
            type: 'custom',
            url: 'https://localhost/rpc/0xa4b1',
          },
        ],
      });
    });

    it('returns solana network', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            chainRanking: [{ chainId: MultichainNetworks.SOLANA }],
          },
        },
        metamaskStateOverrides: {
          internalAccounts: {
            selectedAccount: 'bf13d52c-d6e8-40ea-9726-07d7149a3ca5',
          },
          assetsInfo: {
            [SOL_NATIVE]: {
              type: 'native',
              decimals: 18,
              symbol: 'SOL',
              name: 'Solana',
            },
          },
          assetsBalance: {
            'bf13d52c-d6e8-40ea-9726-07d7149a3ca5': {
              [SOL_NATIVE]: {
                amount: '2',
              },
            },
          },
        },
      });

      const result = getFromChain(state);
      expect(result).toStrictEqual(
        expect.objectContaining({
          chainId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
        }),
      );
    });
  });

  describe('getToChain', () => {
    it('returns the toChain from the state', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            chainRanking: [{ chainId: formatChainIdToCaip(ChainId.LINEA) }],
          },
        },
        bridgeSliceOverrides: {
          toToken: toBridgeToken(getNativeAssetForChainId('0xe708')),
        },
      });

      const result = getToChain(state);

      expect(result).toStrictEqual({
        chainId: formatChainIdToCaip(ChainId.LINEA),
        name: 'Linea',
      });
    });

    it('returns the first toChain when toToken is not set', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            chainRanking: [
              { chainId: formatChainIdToCaip(ChainId.ETH), name: 'Test' },
              { chainId: formatChainIdToCaip(ChainId.LINEA) },
            ],
          },
        },
        bridgeSliceOverrides: { toToken: null },
      });

      const result = getToChain(state);

      expect(result).toStrictEqual({
        chainId: 'eip155:1',
        name: 'Test',
      });
    });
  });

  describe('getChainValueOrderOverride', () => {
    it('returns valid controller-processed promotions', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          swapsChainValueOrderOverride: {
            positionOverrides: [
              { chainId: 'eip155:8453', name: 'Base' },
              { chainId: 'eip155:1', name: 'Ethereum' },
            ],
          },
        },
      });

      expect(getChainValueOrderOverride(state)).toStrictEqual([
        { chainId: 'eip155:8453', name: 'Base' },
        { chainId: 'eip155:1', name: 'Ethereum' },
      ]);
    });

    it('returns an empty list for malformed promotions', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          swapsChainValueOrderOverride: {
            positionOverrides: [
              {
                // @ts-expect-error - intentionally malformed remote flag value
                chainId: 'invalid',
                name: 'Invalid',
              },
            ],
          },
        },
      });

      expect(getChainValueOrderOverride(state)).toStrictEqual([]);
    });
  });

  describe('getFromChains', () => {
    it('includes all swap-supported networks from chain ranking including featured RPCs', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            chainRanking: [
              { chainId: formatChainIdToCaip(ChainId.ETH) },
              { chainId: formatChainIdToCaip(ChainId.LINEA) },
              { chainId: formatChainIdToCaip(ChainId.OPTIMISM) },
              { chainId: formatChainIdToCaip(ChainId.POLYGON) },
            ],
          },
        },
        bridgeSliceOverrides: {
          toToken: toBridgeToken(
            getNativeAssetForChainId(CHAIN_IDS.LINEA_MAINNET),
          ),
        },
      });
      const result = getFromChains(state);

      expect(result).toHaveLength(4);
      expect(
        result.map(({ chainId }) => ({
          chainId,
          name: NETWORK_TO_SHORT_NETWORK_NAME_MAP[chainId],
        })),
      ).toMatchInlineSnapshot(`
        [
          {
            "chainId": "eip155:1",
            "name": "Ethereum",
          },
          {
            "chainId": "eip155:59144",
            "name": "Linea",
          },
          {
            "chainId": "eip155:10",
            "name": "OP",
          },
          {
            "chainId": "eip155:137",
            "name": "Polygon",
          },
        ]
      `);
    });

    it('returns all swap-supported chains including featured RPCs when bridgeFeatureFlags are not set (uses fallback)', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            chainRanking: [],
          },
        },
      });
      const result = getFromChains(state);

      expect(result.length).toBeGreaterThanOrEqual(15);
      expect(result.map(({ chainId }) => chainId)).toEqual(
        expect.arrayContaining([
          'eip155:1',
          'eip155:56',
          'bip122:000000000019d6689c085ae165831e93',
          'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
          'eip155:8453',
          'eip155:42161',
          'eip155:59144',
          'eip155:137',
          'eip155:43114',
          'eip155:10',
          'eip155:143',
          'eip155:1329',
          'eip155:999',
          'eip155:4326',
        ]),
      );
    });

    it('returns sorted fromChains list when chainRanking is set', () => {
      const chainRanking = [
        1,
        56,
        8453,
        43114,
        ChainId.SOLANA,
        42161,
        13421,
        10,
        59144,
        137,
        10,
      ].map((c) => ({
        chainId: formatChainIdToCaip(c),
        name: NETWORK_TO_SHORT_NETWORK_NAME_MAP[formatChainIdToCaip(c)],
      }));
      const state = createBridgeMockStore({
        metamaskStateOverrides: {
          ...mockNetworkState(
            { chainId: CHAIN_IDS.MAINNET }, // eth
            FEATURED_RPCS[0], // linea
            FEATURED_RPCS[1], // arb
            FEATURED_RPCS[3], // bsc
            FEATURED_RPCS[4], // opt
          ),
          internalAccounts: {
            selectedAccount: 'bf13d52c-d6e8-40ea-9726-07d7149a3ca5',
          },
          assetsInfo: {
            [SOL_NATIVE]: {
              type: 'native',
              decimals: 18,
              symbol: 'SOL',
              name: 'Solana',
            },
          },
          assetsBalance: {
            'bf13d52c-d6e8-40ea-9726-07d7149a3ca5': {
              [SOL_NATIVE]: {
                amount: '2',
              },
            },
          },
        },
        featureFlagOverrides: {
          bridgeConfig: {
            chainRanking,
          },
        },
      });
      const result = getFromChains(state);
      const resultsInCaip = result
        .map((r) => formatChainIdToCaip(r.chainId))
        .filter(Boolean);
      expect(resultsInCaip.length).toBe(9);
      expect(resultsInCaip).toStrictEqual([
        'eip155:1',
        'eip155:56',
        'eip155:8453',
        'eip155:43114',
        'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
        'eip155:42161',
        'eip155:10',
        'eip155:59144',
        'eip155:137',
      ]);
      expect(result).toHaveLength(9);
      expect(result).toMatchInlineSnapshot(`
        [
          {
            "chainId": "eip155:1",
            "name": "Ethereum",
          },
          {
            "chainId": "eip155:56",
            "name": "BNB Chain",
          },
          {
            "chainId": "eip155:8453",
            "name": "Base",
          },
          {
            "chainId": "eip155:43114",
            "name": "Avalanche",
          },
          {
            "chainId": "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp",
            "name": "Solana",
          },
          {
            "chainId": "eip155:42161",
            "name": "Arbitrum",
          },
          {
            "chainId": "eip155:10",
            "name": "OP",
          },
          {
            "chainId": "eip155:59144",
            "name": "Linea",
          },
          {
            "chainId": "eip155:137",
            "name": "Polygon",
          },
        ]
      `);
      expect(result).not.toContain(undefined);
      expect(result).not.toContain(null);
    });

    it('includes Robinhood Chain when present in chainRanking and the allowlist', () => {
      const robinhoodCaipChainId = formatChainIdToCaip(
        CHAIN_IDS.ROBINHOOD_CHAIN,
      );
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            chainRanking: [{ chainId: robinhoodCaipChainId }],
          },
        },
      });
      const result = getFromChains(state);

      expect(result).toStrictEqual([
        { chainId: robinhoodCaipChainId, name: 'Robinhood' },
      ]);
    });
  });

  describe('getToChains', () => {
    it('includes selected providerConfig and disabled chains', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            chainRanking: [
              { chainId: formatChainIdToCaip(ChainId.LINEA) },
              { chainId: formatChainIdToCaip(ChainId.ARBITRUM) },
              { chainId: formatChainIdToCaip(ChainId.BSC) },
              { chainId: formatChainIdToCaip(ChainId.OPTIMISM) },
              { chainId: formatChainIdToCaip(ChainId.POLYGON) },
            ],
          },
        },
        metamaskStateOverrides: {
          ...mockNetworkState(...FEATURED_RPCS),
        },
      });
      const result = getToChains(state);

      expect(result).toHaveLength(5);
      expect(result).toMatchInlineSnapshot(`
        [
          {
            "chainId": "eip155:59144",
            "name": "Linea",
          },
          {
            "chainId": "eip155:42161",
            "name": "Arbitrum",
          },
          {
            "chainId": "eip155:56",
            "name": "BNB Chain",
          },
          {
            "chainId": "eip155:10",
            "name": "OP",
          },
          {
            "chainId": "eip155:137",
            "name": "Polygon",
          },
        ]
      `);
      expect(result).not.toContain(undefined);
      expect(result).not.toContain(null);
    });

    it('returns all supported chains when bridgeFeatureFlags are not set (uses fallback)', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            chainRanking: [],
          },
        },
      });
      const result = getToChains(state);

      expect(result).toHaveLength(17);
      expect(result.map(({ name, chainId }) => ({ name, chainId })))
        .toMatchInlineSnapshot(`
        [
          {
            "chainId": "eip155:1",
            "name": "Ethereum",
          },
          {
            "chainId": "eip155:56",
            "name": "BNB",
          },
          {
            "chainId": "bip122:000000000019d6689c085ae165831e93",
            "name": "BTC",
          },
          {
            "chainId": "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp",
            "name": "Solana",
          },
          {
            "chainId": "tron:728126428",
            "name": "Tron",
          },
          {
            "chainId": "eip155:8453",
            "name": "Base",
          },
          {
            "chainId": "eip155:42161",
            "name": "Arbitrum",
          },
          {
            "chainId": "eip155:59144",
            "name": "Linea",
          },
          {
            "chainId": "eip155:137",
            "name": "Polygon",
          },
          {
            "chainId": "eip155:43114",
            "name": "Avalanche",
          },
          {
            "chainId": "eip155:10",
            "name": "Optimism",
          },
          {
            "chainId": "eip155:143",
            "name": "Monad",
          },
          {
            "chainId": "eip155:1329",
            "name": "Sei",
          },
          {
            "chainId": "eip155:999",
            "name": "HyperEVM",
          },
          {
            "chainId": "eip155:4326",
            "name": "MegaETH",
          },
          {
            "chainId": "eip155:4663",
            "name": "Robinhood Chain",
          },
          {
            "chainId": "eip155:324",
            "name": "zkSync",
          },
        ]
      `);
    });

    it('includes Robinhood Chain when present in chainRanking and the allowlist', () => {
      const robinhoodCaipChainId = formatChainIdToCaip(
        CHAIN_IDS.ROBINHOOD_CHAIN,
      );
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            chainRanking: [{ chainId: robinhoodCaipChainId }],
          },
        },
      });
      const result = getToChains(state);

      expect(result).toStrictEqual([
        { chainId: robinhoodCaipChainId, name: 'Robinhood' },
      ]);
    });

    it('returns sorted toChains list when chainRanking is set', () => {
      const chainRanking = [
        1,
        56,
        8453,
        43114,
        ChainId.SOLANA,
        42161,
        13421,
        10,
        59144,
        137,
        10,
      ].map((c) => ({
        chainId: formatChainIdToCaip(c),
        name: NETWORK_TO_SHORT_NETWORK_NAME_MAP[formatChainIdToCaip(c)],
      }));
      const state = createBridgeMockStore({
        metamaskStateOverrides: {
          ...mockNetworkState(
            { chainId: CHAIN_IDS.MAINNET }, // eth
            FEATURED_RPCS[0], // linea
            FEATURED_RPCS[1], // arb
            FEATURED_RPCS[3], // bsc
            FEATURED_RPCS[4], // opt
          ),
          internalAccounts: {
            selectedAccount: 'bf13d52c-d6e8-40ea-9726-07d7149a3ca5',
          },
          assetsInfo: {
            [SOL_NATIVE]: {
              type: 'native',
              decimals: 18,
              symbol: 'SOL',
              name: 'Solana',
            },
          },
          assetsBalance: {
            'bf13d52c-d6e8-40ea-9726-07d7149a3ca5': {
              [SOL_NATIVE]: {
                amount: '2',
              },
            },
          },
        },
        featureFlagOverrides: {
          bridgeConfig: {
            chainRanking,
          },
        },
      });
      const result = getToChains(state);
      const resultsInCaip = result
        .map((r) => formatChainIdToCaip(r.chainId))
        .filter(Boolean);
      expect(resultsInCaip.length).toBe(9);
      expect(resultsInCaip).toStrictEqual([
        'eip155:1',
        'eip155:56',
        'eip155:8453',
        'eip155:43114',
        'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
        'eip155:42161',
        'eip155:10',
        'eip155:59144',
        'eip155:137',
      ]);
      expect(result).toHaveLength(9);
      expect(result.map((r) => NETWORK_TO_SHORT_NETWORK_NAME_MAP[r.chainId]))
        .toMatchInlineSnapshot(`
        [
          "Ethereum",
          "BNB Chain",
          "Base",
          "Avalanche",
          "Solana",
          "Arbitrum",
          "OP",
          "Linea",
          "Polygon",
        ]
      `);
      expect(result).not.toContain(undefined);
      expect(result).not.toContain(null);
    });
  });

  describe('getFromToken', () => {
    it('returns fromToken', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          fromToken: { address: '0x123', symbol: 'TEST', chainId: 'eip155:1' },
        },
      });
      const result = getFromToken(state);

      expect(result).toStrictEqual({
        address: '0x123',
        symbol: 'TEST',
        chainId: 'eip155:1',
      });
    });

    it('returns defaultToken if fromToken is undefined', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          fromToken: null,
        },
      });
      const result = getFromToken(state);

      expect(result).toStrictEqual({
        accountType: undefined,
        assetId: 'eip155:1/slip44:60',
        balance: '0',
        chainId: 'eip155:1',
        decimals: 18,
        iconUrl:
          'https://static.cx.metamask.io/api/v2/tokenIcons/assets/eip155/1/slip44/60.png',
        name: 'Ether',
        symbol: 'ETH',
        tokenFiatAmount: undefined,
        rwaData: undefined,
        isVerified: undefined,
        securityData: undefined,
      });
    });
  });

  describe('getToToken', () => {
    it('returns selected toToken', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          fromToken: toBridgeToken({
            symbol: 'TEST',
            assetId: 'eip155:1/erc20:0x123',
            name: 'TEST',
            decimals: 18,
          }),
          toToken: toBridgeToken({
            symbol: 'DEST',
            assetId: 'eip155:1/erc20:0x567',
            name: 'DEST',
            decimals: 18,
          }),
        },
      });
      const result = getToToken(state);

      expect(result).toMatchInlineSnapshot(`
        {
          "accountType": undefined,
          "assetId": "eip155:1/erc20:0x567",
          "balance": "0",
          "chainId": "eip155:1",
          "decimals": 18,
          "iconUrl": "https://static.cx.metamask.io/api/v2/tokenIcons/assets/eip155/1/erc20/0x567.png",
          "isVerified": undefined,
          "name": "DEST",
          "rwaData": undefined,
          "securityData": undefined,
          "symbol": "DEST",
          "tokenFiatAmount": undefined,
        }
      `);
    });

    it('returns default token if toToken is not set', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          fromToken: toBridgeToken({
            symbol: 'TEST',
            assetId: 'eip155:1/erc20:0x123',
            name: 'TEST',
            decimals: 18,
          }),
          toToken: null,
        },
      });
      const result = getToToken(state);

      expect(result).toStrictEqual({
        accountType: undefined,
        assetId: 'eip155:1/erc20:0xacA92E438df0B2401fF60dA7E4337B687a2435DA',
        balance: '0',
        chainId: 'eip155:1',
        decimals: 6,
        iconUrl:
          'https://static.cx.metamask.io/api/v2/tokenIcons/assets/eip155/1/erc20/0xaca92e438df0b2401ff60da7e4337b687a2435da.png',
        name: 'MetaMask USD',
        symbol: 'mUSD',
        tokenFiatAmount: undefined,
        rwaData: undefined,
        isVerified: undefined,
        securityData: undefined,
      });
    });

    it('returns ETH as default token when bridging from Bitcoin', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          fromToken: toBridgeToken(
            getNativeAssetForChainId(MultichainNetworks.BITCOIN),
          ),
          toToken: null,
        },
        featureFlagOverrides: {
          bridgeConfig: {
            support: true,
            chains: {
              [toEvmCaipChainId(CHAIN_IDS.MAINNET)]: {
                isActiveSrc: true,
                isActiveDest: true,
              },
              [MultichainNetworks.BITCOIN]: {
                isActiveSrc: true,
                isActiveDest: true,
              },
            },
            chainRanking: [
              { chainId: formatChainIdToCaip(CHAIN_IDS.MAINNET) },
              { chainId: formatChainIdToCaip(MultichainNetworks.BITCOIN) },
            ],
            bip44DefaultPairs: {
              bip122: {
                standard: {
                  'bip122:000000000019d6689c085ae165831e93/slip44:0':
                    'eip155:1/slip44:60',
                },
                other: {},
              },
            },
          },
        },
        metamaskStateOverrides: {
          internalAccounts: {
            selectedAccount: MOCK_BITCOIN_ACCOUNT.id,
          },
          ...btcNativeUnifiedState('2'),
        },
      });
      const result = getToToken(state);

      // Should return ETH (native token) instead of mUSD for Bitcoin bridges
      expect(result).toStrictEqual({
        accountType: undefined,
        assetId: 'eip155:1/slip44:60',
        balance: '0',
        chainId: 'eip155:1',
        decimals: 18,
        iconUrl:
          'https://static.cx.metamask.io/api/v2/tokenIcons/assets/eip155/1/slip44/60.png',
        name: 'Ether',
        symbol: 'ETH',
        tokenFiatAmount: undefined,
        rwaData: undefined,
        isVerified: undefined,
        securityData: undefined,
      });
    });

    it('returns USDC as default token when swapping from Stellar', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          fromToken: toBridgeToken(
            getNativeAssetForChainId(MultichainNetworks.STELLAR),
          ),
          toToken: null,
        },
      });
      const result = getToToken(state);

      expect(result).toStrictEqual({
        accountType: undefined,
        assetId:
          'stellar:pubnet/asset:USDC-GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN',
        balance: '0',
        chainId: 'stellar:pubnet',
        decimals: 7,
        iconUrl:
          'https://static.cx.metamask.io/api/v2/tokenIcons/assets/stellar/pubnet/asset/USDC-GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN.png',
        isVerified: undefined,
        name: 'USDC',
        rwaData: undefined,
        securityData: undefined,
        symbol: 'USDC',
        tokenFiatAmount: undefined,
      });
    });
  });

  describe('getFromAmount', () => {
    it('returns fromTokenInputValue', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: { fromTokenInputValue: '123' },
      });
      const result = getFromAmount(state);

      expect(result).toStrictEqual('123');
    });

    it('returns empty string', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: { fromTokenInputValue: '' },
      });
      const result = getFromAmount(state);

      expect(result).toStrictEqual('');
    });
  });

  it('returns true only for a strict boolean true flag', () => {
    const enabledState = createBridgeMockStore({
      featureFlagOverrides: {
        enableFiatToggle: true,
      } as never,
    });
    const stringState = createBridgeMockStore({
      featureFlagOverrides: {
        enableFiatToggle: 'true',
      } as never,
    });

    expect(getIsFiatToggleEnabled(enabledState as never)).toBe(true);
    expect(getIsFiatToggleEnabled(stringState as never)).toBe(false);
  });

  describe('getBridgeQuotes', () => {
    it('returns quote list and fetch data, insufficientBal=false,quotesRefreshCount=5', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            maxRefreshCount: 5,
            chainRanking: [
              { chainId: formatChainIdToCaip(ChainId.OPTIMISM) },
              { chainId: formatChainIdToCaip(ChainId.POLYGON) },
            ],
          },
        },
        bridgeSliceOverrides: {
          fromTokenExchangeRate: 1,
          fromToken: {
            address: mockErc20Erc20Quotes[0].quote.src.asset.assetId,
            symbol: 'TEST',
            assetId: mockErc20Erc20Quotes[0].quote.src.asset.assetId,
          },
          toToken: {
            chainId: '0x89',
            address: mockErc20Erc20Quotes[0].quote.dest.asset.assetId,
            symbol: 'TEST',
            assetId: mockErc20Erc20Quotes[0].quote.dest.asset.assetId,
          },
        },
        bridgeStateOverrides: {
          quoteRequest: {
            insufficientBal: false,
            srcChainId: 10,
            srcTokenAddress: mockErc20Erc20Quotes[0].quote.src.asset.assetId,
            destChainId: '0x89',
            destTokenAddress: mockErc20Erc20Quotes[0].quote.dest.asset.assetId,
          },
          quotes: mockErc20Erc20Quotes,
          assetExchangeRates: {
            [mockErc20Erc20Quotes[0].quote.src.asset.assetId.toLowerCase()]: {
              exchangeRate: '1',
              usdExchangeRate: '1',
            },
            [mockErc20Erc20Quotes[0].quote.dest.asset.assetId.toLowerCase()]: {
              exchangeRate: '0.99',
              usdExchangeRate: '0.99',
            },
          },
          quotesRefreshCount: 5,
          quotesLastFetched: 100,
          quotesInitialLoadTime: 11000,
        },
        metamaskStateOverrides: {
          currencyRates: {
            ETH: {
              conversionRate: 1,
              usdConversionRate: 1,
            },
            POL: {
              conversionRate: 0.99,
              usdConversionRate: 0.99,
            },
          },
          marketData: {},
          ...mockNetworkState(
            { chainId: CHAIN_IDS.MAINNET },
            { chainId: CHAIN_IDS.LINEA_MAINNET },
            { chainId: CHAIN_IDS.POLYGON },
            { chainId: CHAIN_IDS.OPTIMISM },
          ),
        },
      });

      const result = getBridgeQuotes(state);
      expect(result.sortedQuotes).toHaveLength(2);
      const { recommendedQuote, activeQuote, ...rest } = result;
      expect(recommendedQuote).toStrictEqual(activeQuote);

      const {
        quote,
        approval,
        trade,
        estimatedProcessingTimeInSeconds,
        ...calculatedQuoteMetadata
      } = recommendedQuote as NonNullable<QuoteResponse> & QuoteMetadata;

      expect(calculatedQuoteMetadata).toMatchSnapshot();

      expect(recommendedQuote).toStrictEqual(
        mergeQuoteMetadata(mockErc20Erc20Quotes[0], calculatedQuoteMetadata),
      );

      expect(rest).toStrictEqual({
        sortedQuotes: expect.any(Array),
        quotesLastFetchedMs: 100,
        isLoading: false,
        quotesRefreshCount: 5,
        quotesInitialLoadTimeMs: 11000,
        isQuoteGoingToRefresh: false,
        quoteFetchError: null,
      });
    });

    it('returns quote list and fetch data, insufficientBal=false,quotesRefreshCount=2', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            maxRefreshCount: 5,
            chainRanking: [
              { chainId: formatChainIdToCaip(ChainId.OPTIMISM) },
              { chainId: formatChainIdToCaip(ChainId.POLYGON) },
            ],
          },
        },
        bridgeSliceOverrides: {
          fromToken: mockErc20Erc20Quotes[0].quote.src.asset,
          toToken: mockErc20Erc20Quotes[0].quote.dest.asset,
          fromTokenExchangeRate: 1,
        },
        bridgeStateOverrides: {
          quoteRequest: {
            insufficientBal: false,
            srcChainId: 10,
            srcTokenAddress: mockErc20Erc20Quotes[0].quote.src.asset.assetId,
            destChainId: '0x89',
            destTokenAddress: mockErc20Erc20Quotes[0].quote.dest.asset.assetId,
          },
          quotes: mockErc20Erc20Quotes,
          assetExchangeRates: {
            [mockErc20Erc20Quotes[0].quote.src.asset.assetId.toLowerCase()]: {
              exchangeRate: '1',
              usdExchangeRate: '20',
            },
            [mockErc20Erc20Quotes[0].quote.dest.asset.assetId.toLowerCase()]: {
              exchangeRate: '0.9899999999999999',
              usdExchangeRate: (0.99 / 0.354073).toFixed(),
            },
            [getNativeAssetForChainId(
              mockErc20Erc20Quotes[0].chainId,
            ).assetId.toLowerCase()]: {
              exchangeRate: '1',
              usdExchangeRate: '20',
            },
          },
          quotesRefreshCount: 2,
          quotesInitialLoadTime: 11000,
          quotesLastFetched: 100,
        },
        metamaskStateOverrides: {
          currencyRates: {
            ETH: {
              conversionRate: 1,
              usdConversionRate: 20,
            },
            POL: {
              conversionRate: 0.9899999999999999,
              usdConversionRate: 0.99 / 0.354073,
            },
          },
          marketData: {},
          ...mockNetworkState(
            { chainId: CHAIN_IDS.OPTIMISM },
            { chainId: CHAIN_IDS.MAINNET },
            { chainId: CHAIN_IDS.LINEA_MAINNET },
            { chainId: CHAIN_IDS.POLYGON },
          ),
        },
      });
      const result = getBridgeQuotes(state);

      expect(result.sortedQuotes).toHaveLength(2);
      const EXPECTED_SORTED_COSTS = [
        {
          usd: '238.0671612885683904',
          valueInCurrency: '0.156562864428420918428',
        },
        {
          usd: '238.6200014947292928',
          valueInCurrency: '0.33900007473646602',
        },
      ];
      result.sortedQuotes.forEach((quote, idx: number) => {
        expect(quote.cost).toStrictEqual(EXPECTED_SORTED_COSTS[idx]);
      });
      const legacyPriceImpact = result.sortedQuotes.map(
        (quote) => quote.priceImpact,
      );
      expect(legacyPriceImpact).toMatchInlineSnapshot(`
        [
          {
            "usd": "238.04716",
            "valueInCurrency": "0.155562800000001398428",
          },
          {
            "usd": "238.6",
            "valueInCurrency": "0.33800000000000138",
          },
        ]
      `);
      expect(
        result.sortedQuotes.map((quote) => quote.quote.priceData?.priceImpact),
      ).toStrictEqual(legacyPriceImpact);

      const { recommendedQuote, activeQuote, ...rest } = result;
      expect(recommendedQuote).toStrictEqual(activeQuote);
      const {
        quote,
        approval,
        trade,
        estimatedProcessingTimeInSeconds,
        chainId,
        namespace,
        isCoercedToV2,
        ...calculatedQuoteMetadata
      } = recommendedQuote as QuoteResponse & QuoteMetadata;
      expect(calculatedQuoteMetadata).toMatchSnapshot();
      expect(recommendedQuote).toStrictEqual(
        mergeQuoteMetadata(mockErc20Erc20Quotes[0], calculatedQuoteMetadata),
      );
      const quoteMetadata = toQuoteMetadataV1(
        recommendedQuote as QuoteResponse,
      );

      expect(quoteMetadata).toStrictEqual(calculatedQuoteMetadata);
      expect(recommendedQuote).toStrictEqual(
        mergeQuoteMetadata(mockErc20Erc20Quotes[0], quoteMetadata),
      );
      expect(rest).toStrictEqual({
        sortedQuotes: expect.any(Array),
        quotesLastFetchedMs: 100,
        isLoading: false,
        quotesRefreshCount: 2,
        isQuoteGoingToRefresh: true,
        quotesInitialLoadTimeMs: 11000,
        quoteFetchError: null,
      });
    });

    it('returns quote list and fetch data, insufficientBal=true', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            maxRefreshCount: 5,
            chainRanking: [
              { chainId: formatChainIdToCaip(ChainId.OPTIMISM) },
              { chainId: formatChainIdToCaip(ChainId.POLYGON) },
            ],
          },
        },
        bridgeSliceOverrides: {
          fromToken: { address: zeroAddress(), symbol: 'ETH' },
          toToken: { chainId: '0x89', address: zeroAddress(), symbol: 'TEST' },
          fromTokenExchangeRate: 1,
        },
        bridgeStateOverrides: {
          quoteRequest: {
            insufficientBal: true,
            srcChainId: 10,
            srcTokenAddress: zeroAddress(),
            destChainId: '0x89',
            destTokenAddress: zeroAddress(),
          },
          quotes: mockErc20Erc20Quotes,
          assetExchangeRates: {
            [mockErc20Erc20Quotes[0].quote.src.asset.assetId.toLowerCase()]: {
              exchangeRate: '1',
              usdExchangeRate: '20',
            },
            [mockErc20Erc20Quotes[0].quote.dest.asset.assetId.toLowerCase()]: {
              exchangeRate: '0.99',
              usdExchangeRate: '0.99',
            },
            [getNativeAssetForChainId(
              mockErc20Erc20Quotes[0].chainId,
            ).assetId.toLowerCase()]: {
              exchangeRate: '1',
              usdExchangeRate: '20',
            },
          },
          quotesRefreshCount: 1,
          quotesLastFetched: 100,
          quotesInitialLoadTime: 11000,
        },
        metamaskStateOverrides: {
          currencyRates: {
            ETH: {
              conversionRate: 1,
              usdConversionRate: 20,
            },
            POL: {
              conversionRate: 0.99,
              usdConversionRate: 0.99,
            },
          },
          marketData: {},
          ...mockNetworkState(
            { chainId: CHAIN_IDS.OPTIMISM },
            { chainId: CHAIN_IDS.MAINNET },
            { chainId: CHAIN_IDS.LINEA_MAINNET },
            { chainId: CHAIN_IDS.POLYGON },
          ),
        },
      });
      const result = getBridgeQuotes(state);

      expect(result.sortedQuotes).toHaveLength(2);

      expect(
        result.sortedQuotes.map(
          (quote: QuoteResponse) => quote.quote.priceData?.priceImpact,
        ),
      ).toMatchInlineSnapshot(`
        [
          {
            "usd": "266.1555628",
            "valueInCurrency": "0.1555628",
          },
          {
            "usd": "266.338",
            "valueInCurrency": "0.338",
          },
        ]
      `);

      const { recommendedQuote, activeQuote, ...rest } = result;
      expect(recommendedQuote).toStrictEqual(activeQuote);
      const {
        quote,
        approval,
        trade,
        estimatedProcessingTimeInSeconds,
        chainId,
        namespace,
        ...calculatedQuoteMetadata
      } = recommendedQuote as NonNullable<QuoteResponse> & QuoteMetadata;
      expect(calculatedQuoteMetadata).toMatchSnapshot();
      expect({
        ...recommendedQuote,
        chainId: 'eip155:10',
        namespace: 'eip155',
      }).toStrictEqual(
        mergeQuoteMetadata(
          mockErc20Erc20Quotes[0],
          toQuoteMetadataV1(recommendedQuote as QuoteResponse),
        ),
      );
      expect(rest).toStrictEqual({
        sortedQuotes: expect.any(Array),
        quotesLastFetchedMs: 100,
        quotesInitialLoadTimeMs: 11000,
        isLoading: false,
        quotesRefreshCount: 1,
        isQuoteGoingToRefresh: false,
        quoteFetchError: null,
      });
    });

    it('returns empty values when quotes are not present', () => {
      const state = createBridgeMockStore({
        bridgeStateOverrides: { quotes: [] },
      });

      const result = getBridgeQuotes(state);

      expect(result).toStrictEqual({
        activeQuote: null,
        isLoading: false,
        isQuoteGoingToRefresh: true,
        quotesLastFetchedMs: null,
        quotesRefreshCount: 0,
        recommendedQuote: null,
        quotesInitialLoadTimeMs: null,
        sortedQuotes: [],
        quoteFetchError: null,
      });
    });

    it('sorts quotes by adjustedReturn', () => {
      const state = createBridgeMockStore({
        bridgeStateOverrides: {
          quotes: mockBridgeQuotesNativeErc20,
        },
      });

      const { activeQuote, recommendedQuote, sortedQuotes } =
        getBridgeQuotes(state);

      expect(activeQuote?.quote.requestId).toStrictEqual(
        '381c23bc-e3e4-48fe-bc53-257471e388ad',
      );
      expect(recommendedQuote?.quote.requestId).toStrictEqual(
        '381c23bc-e3e4-48fe-bc53-257471e388ad',
      );
      expect(sortedQuotes).toHaveLength(2);
      sortedQuotes.forEach((quote: QuoteResponse, idx: number) => {
        expect(quote?.quote.requestId).toStrictEqual(
          mockBridgeQuotesNativeErc20[idx]?.quote.requestId,
        );
      });
    });

    it('sorts quotes by ETA', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: { sortOrder: SortOrder.ETA_ASC },
        bridgeStateOverrides: {
          quotes: [
            ...mockBridgeQuotesNativeErc20,
            {
              ...mockBridgeQuotesNativeErc20[0],
              estimatedProcessingTimeInSeconds: 1,
              quote: {
                ...mockBridgeQuotesNativeErc20[0].quote,
                requestId: 'fastestQuote',
              },
            },
          ],
        },
      });

      const { activeQuote, recommendedQuote, sortedQuotes } =
        getBridgeQuotes(state);

      expect(activeQuote?.quote.requestId).toStrictEqual('fastestQuote');
      expect(recommendedQuote?.quote.requestId).toStrictEqual('fastestQuote');
      expect(sortedQuotes).toHaveLength(3);
      expect(sortedQuotes[0]?.quote.requestId).toStrictEqual('fastestQuote');
      expect(sortedQuotes[1]?.quote.requestId).toStrictEqual(
        mockBridgeQuotesNativeErc20[1]?.quote.requestId,
      );
      expect(sortedQuotes[2]?.quote.requestId).toStrictEqual(
        mockBridgeQuotesNativeErc20[0]?.quote.requestId,
      );
    });
  });

  describe('getBatchSellQuotes', () => {
    it('returns quote list and fetch data, insufficientBal=false,quotesRefreshCount=5', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            maxRefreshCount: 5,
            chainRanking: [
              { chainId: formatChainIdToCaip(ChainId.OPTIMISM) },
              { chainId: formatChainIdToCaip(ChainId.POLYGON) },
            ],
          },
        },
        bridgeSliceOverrides: {
          fromTokenExchangeRate: 1,
          fromToken: { address: zeroAddress(), symbol: 'TEST' },
          toToken: { chainId: '0x89', address: zeroAddress(), symbol: 'TEST' },
        },
        bridgeStateOverrides: {
          quoteRequest: {
            insufficientBal: false,
            srcChainId: 10,
            srcTokenAddress: zeroAddress(),
            destChainId: '0x89',
            destTokenAddress: zeroAddress(),
          },
          quotes: mockErc20Erc20Quotes,
          assetExchangeRates: {
            [mockErc20Erc20Quotes[0].quote.src.asset.assetId.toLowerCase()]: {
              exchangeRate: '1',
              usdExchangeRate: '1',
            },
            [mockErc20Erc20Quotes[0].quote.dest.asset.assetId.toLowerCase()]: {
              exchangeRate: '0.99',
              usdExchangeRate: '0.99',
            },
            [getNativeAssetForChainId(
              mockErc20Erc20Quotes[0].chainId,
            ).assetId.toLowerCase()]: {
              exchangeRate: '1',
              usdExchangeRate: '1',
            },
          },
          quotesRefreshCount: 5,
          quotesLastFetched: 100,
          quotesInitialLoadTime: 11000,
        },
        metamaskStateOverrides: {
          currencyRates: {
            ETH: {
              conversionRate: 1,
              usdConversionRate: 1,
            },
            POL: {
              conversionRate: 0.99,
              usdConversionRate: 0.99,
            },
          },
          marketData: {},
          ...mockNetworkState(
            { chainId: CHAIN_IDS.MAINNET },
            { chainId: CHAIN_IDS.LINEA_MAINNET },
            { chainId: CHAIN_IDS.POLYGON },
            { chainId: CHAIN_IDS.OPTIMISM },
          ),
        },
      });

      const result = getBatchSellQuotes(state, { requestCount: 1 });
      const { recommendedQuotes, ...rest } = result;
      expect(result.recommendedQuotes).toHaveLength(1);
      const recommendedQuote = recommendedQuotes[0] as QuoteResponse;
      const {
        quote,
        approval,
        trade,
        estimatedProcessingTimeInSeconds,
        ...calculatedQuoteMetadata
      } = recommendedQuote;
      expect(calculatedQuoteMetadata).toMatchSnapshot();
      expect({
        ...recommendedQuote,
        chainId: 'eip155:10',
        namespace: 'eip155',
      }).toStrictEqual(
        mergeQuoteMetadata(
          mockErc20Erc20Quotes[0],
          toQuoteMetadataV1(recommendedQuote),
        ),
      );
      expect(rest).toMatchInlineSnapshot(`
        {
          "isLoading": false,
          "isQuoteGoingToRefresh": false,
          "minimumReceived": {
            "amount": "13984280",
            "asset": {
              "assetId": "eip155:137/erc20:0x3c499c542cef5e3811e1192ce70d8cc03d5c3359",
              "decimals": 6,
              "iconUrl": "https://media.socket.tech/tokens/all/USDC",
              "name": "Native USD Coin (POS)",
              "symbol": "USDC",
            },
            "normalizedAmount": "13.98428",
            "usd": "13.8444372",
            "valueInCurrency": "13.8444372",
          },
          "quoteFetchError": null,
          "quotesInitialLoadTimeMs": 11000,
          "quotesLastFetchedMs": 100,
          "quotesRefreshCount": 5,
          "totalReceived": {
            "amount": "13984280",
            "asset": {
              "assetId": "eip155:137/erc20:0x3c499c542cef5e3811e1192ce70d8cc03d5c3359",
              "decimals": 6,
              "iconUrl": "https://media.socket.tech/tokens/all/USDC",
              "name": "Native USD Coin (POS)",
              "symbol": "USDC",
            },
            "minAmount": "13984280",
            "minAmountNormalized": "13.98428",
            "minAmountUsd": "13.8444372",
            "minAmountValueInCurrency": "13.8444372",
            "normalizedAmount": "13.98428",
            "usd": "13.8444372",
            "valueInCurrency": "13.8444372",
          },
        }
      `);
    });

    it('returns quote list and fetch data, insufficientBal=false,quotesRefreshCount=2', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            maxRefreshCount: 5,
            chainRanking: [
              { chainId: formatChainIdToCaip(ChainId.OPTIMISM) },
              { chainId: formatChainIdToCaip(ChainId.POLYGON) },
            ],
          },
        },
        bridgeSliceOverrides: {
          fromToken: { address: zeroAddress(), symbol: 'ETH' },
          toToken: { chainId: '0x89', address: zeroAddress(), symbol: 'TEST' },
          fromTokenExchangeRate: 1,
        },
        bridgeStateOverrides: {
          quoteRequest: {
            insufficientBal: false,
            srcChainId: 10,
            srcTokenAddress: zeroAddress(),
            destChainId: '0x89',
            destTokenAddress: zeroAddress(),
          },
          quotes: mockErc20Erc20Quotes,
          assetExchangeRates: {
            [mockErc20Erc20Quotes[0].quote.src.asset.assetId.toLowerCase()]: {
              exchangeRate: '1',
              usdExchangeRate: '20',
            },
            [mockErc20Erc20Quotes[0].quote.dest.asset.assetId.toLowerCase()]: {
              exchangeRate: '0.9899999999999999',
              usdExchangeRate: (0.99 / 0.354073).toFixed(),
            },
            [getNativeAssetForChainId(
              mockErc20Erc20Quotes[0].chainId,
            ).assetId.toLowerCase()]: {
              exchangeRate: '1',
              usdExchangeRate: '20',
            },
          },
          quotesRefreshCount: 2,
          quotesInitialLoadTime: 11000,
          quotesLastFetched: 100,
        },
        metamaskStateOverrides: {
          currencyRates: {
            ETH: {
              conversionRate: 1,
              usdConversionRate: 20,
            },
            POL: {
              conversionRate: 0.9899999999999999,
              usdConversionRate: 0.99 / 0.354073,
            },
          },
          marketData: {},
          ...mockNetworkState(
            { chainId: CHAIN_IDS.OPTIMISM },
            { chainId: CHAIN_IDS.MAINNET },
            { chainId: CHAIN_IDS.LINEA_MAINNET },
            { chainId: CHAIN_IDS.POLYGON },
          ),
        },
      });
      const result = getBatchSellQuotes(state, { requestCount: 1 });

      expect(result.recommendedQuotes).toHaveLength(1);
      expect(result.recommendedQuotes[0]?.quote.priceData?.priceImpact)
        .toMatchInlineSnapshot(`
        {
          "usd": "238.04716",
          "valueInCurrency": "0.155562800000001398428",
        }
      `);

      const { recommendedQuotes, ...rest } = result;
      const recommendedQuote = recommendedQuotes[0] as QuoteResponse;
      const {
        quote,
        approval,
        trade,
        estimatedProcessingTimeInSeconds,
        ...calculatedQuoteMetadata
      } = recommendedQuote;

      expect(calculatedQuoteMetadata).toMatchSnapshot();
      expect({
        ...recommendedQuote,
        chainId: 'eip155:10',
        namespace: 'eip155',
      }).toStrictEqual(
        expect.objectContaining(
          mergeQuoteMetadata(
            mockErc20Erc20Quotes[0],
            toQuoteMetadataV1(recommendedQuote),
          ),
        ),
      );
      expect(rest).toMatchInlineSnapshot(`
        {
          "isLoading": false,
          "isQuoteGoingToRefresh": true,
          "minimumReceived": {
            "amount": "13984280",
            "asset": {
              "assetId": "eip155:137/erc20:0x3c499c542cef5e3811e1192ce70d8cc03d5c3359",
              "decimals": 6,
              "iconUrl": "https://media.socket.tech/tokens/all/USDC",
              "name": "Native USD Coin (POS)",
              "symbol": "USDC",
            },
            "normalizedAmount": "13.98428",
            "usd": "41.95284",
            "valueInCurrency": "13.844437199999998601572",
          },
          "quoteFetchError": null,
          "quotesInitialLoadTimeMs": 11000,
          "quotesLastFetchedMs": 100,
          "quotesRefreshCount": 2,
          "totalReceived": {
            "amount": "13984280",
            "asset": {
              "assetId": "eip155:137/erc20:0x3c499c542cef5e3811e1192ce70d8cc03d5c3359",
              "decimals": 6,
              "iconUrl": "https://media.socket.tech/tokens/all/USDC",
              "name": "Native USD Coin (POS)",
              "symbol": "USDC",
            },
            "minAmount": "13984280",
            "minAmountNormalized": "13.98428",
            "minAmountUsd": "41.95284",
            "minAmountValueInCurrency": "13.844437199999998601572",
            "normalizedAmount": "13.98428",
            "usd": "41.95284",
            "valueInCurrency": "13.844437199999998601572",
          },
        }
      `);
    });

    it('returns quote list and fetch data, insufficientBal=true', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            maxRefreshCount: 5,
            chainRanking: [
              { chainId: formatChainIdToCaip(ChainId.OPTIMISM) },
              { chainId: formatChainIdToCaip(ChainId.POLYGON) },
            ],
          },
        },
        bridgeSliceOverrides: {
          fromToken: { address: zeroAddress(), symbol: 'ETH' },
          toToken: { chainId: '0x89', address: zeroAddress(), symbol: 'TEST' },
          fromTokenExchangeRate: 1,
        },
        bridgeStateOverrides: {
          quoteRequest: {
            insufficientBal: true,
            srcChainId: 10,
            srcTokenAddress: zeroAddress(),
            destChainId: '0x89',
            destTokenAddress: zeroAddress(),
          },
          quotes: mockErc20Erc20Quotes,
          assetExchangeRates: {
            [mockErc20Erc20Quotes[0].quote.src.asset.assetId.toLowerCase()]: {
              exchangeRate: '1',
              usdExchangeRate: '20',
            },
            [mockErc20Erc20Quotes[0].quote.dest.asset.assetId.toLowerCase()]: {
              exchangeRate: '0.99',
              usdExchangeRate: '0.99',
            },
            [getNativeAssetForChainId(
              mockErc20Erc20Quotes[0].chainId,
            ).assetId.toLowerCase()]: {
              exchangeRate: '1',
              usdExchangeRate: '20',
            },
          },
          quotesRefreshCount: 1,
          quotesLastFetched: 100,
          quotesInitialLoadTime: 11000,
        },
        metamaskStateOverrides: {
          currencyRates: {
            ETH: {
              conversionRate: 1,
              usdConversionRate: 20,
            },
            POL: {
              conversionRate: 0.99,
              usdConversionRate: 0.99,
            },
          },
          marketData: {},
          ...mockNetworkState(
            { chainId: CHAIN_IDS.OPTIMISM },
            { chainId: CHAIN_IDS.MAINNET },
            { chainId: CHAIN_IDS.LINEA_MAINNET },
            { chainId: CHAIN_IDS.POLYGON },
          ),
        },
      });
      const result = getBatchSellQuotes(state, { requestCount: 1 });

      expect(result.recommendedQuotes).toHaveLength(1);

      expect(result.recommendedQuotes[0]?.quote.priceData?.priceImpact)
        .toMatchInlineSnapshot(`
        {
          "usd": "266.1555628",
          "valueInCurrency": "0.1555628",
        }
      `);

      const { recommendedQuotes, ...rest } = result;
      const recommendedQuote = recommendedQuotes[0] as QuoteResponse;
      const {
        quote,
        approval,
        trade,
        estimatedProcessingTimeInSeconds,
        chainId,
        namespace,
        isCoercedToV2,
        ...calculatedQuoteMetadata
      } = recommendedQuote;
      expect(recommendedQuote).toStrictEqual(
        expect.objectContaining(
          mergeQuoteMetadata(
            mockErc20Erc20Quotes[0],
            toQuoteMetadataV1(recommendedQuote),
          ),
        ),
      );
      expect(calculatedQuoteMetadata).toMatchSnapshot();
      expect(toQuoteMetadataV1(recommendedQuote)).toStrictEqual(
        calculatedQuoteMetadata,
      );
      expect(rest).toMatchInlineSnapshot(`
        {
          "isLoading": false,
          "isQuoteGoingToRefresh": false,
          "minimumReceived": {
            "amount": "13984280",
            "asset": {
              "assetId": "eip155:137/erc20:0x3c499c542cef5e3811e1192ce70d8cc03d5c3359",
              "decimals": 6,
              "iconUrl": "https://media.socket.tech/tokens/all/USDC",
              "name": "Native USD Coin (POS)",
              "symbol": "USDC",
            },
            "normalizedAmount": "13.98428",
            "usd": "13.8444372",
            "valueInCurrency": "13.8444372",
          },
          "quoteFetchError": null,
          "quotesInitialLoadTimeMs": 11000,
          "quotesLastFetchedMs": 100,
          "quotesRefreshCount": 1,
          "totalReceived": {
            "amount": "13984280",
            "asset": {
              "assetId": "eip155:137/erc20:0x3c499c542cef5e3811e1192ce70d8cc03d5c3359",
              "decimals": 6,
              "iconUrl": "https://media.socket.tech/tokens/all/USDC",
              "name": "Native USD Coin (POS)",
              "symbol": "USDC",
            },
            "minAmount": "13984280",
            "minAmountNormalized": "13.98428",
            "minAmountUsd": "13.8444372",
            "minAmountValueInCurrency": "13.8444372",
            "normalizedAmount": "13.98428",
            "usd": "13.8444372",
            "valueInCurrency": "13.8444372",
          },
        }
      `);
    });

    it('returns empty values when quotes are not present', () => {
      const state = createBridgeMockStore({
        bridgeStateOverrides: { quotes: [] },
      });

      const result = getBatchSellQuotes(state, { requestCount: 1 });

      expect(result).toMatchInlineSnapshot(`
        {
          "isLoading": false,
          "isQuoteGoingToRefresh": true,
          "minimumReceived": undefined,
          "quoteFetchError": null,
          "quotesInitialLoadTimeMs": null,
          "quotesLastFetchedMs": null,
          "quotesRefreshCount": 0,
          "recommendedQuotes": [
            null,
          ],
          "totalReceived": undefined,
        }
      `);
    });

    it('returns null quotes if requestCount is greater than the number of quotes', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            maxRefreshCount: 5,
            chainRanking: [
              { chainId: formatChainIdToCaip(ChainId.OPTIMISM) },
              { chainId: formatChainIdToCaip(ChainId.POLYGON) },
            ],
          },
        },
        bridgeSliceOverrides: {
          fromToken: toBridgeToken(mockErc20Erc20Quotes[0].quote.src.asset),
          toToken: toBridgeToken(mockErc20Erc20Quotes[0].quote.dest.asset),
          fromTokenExchangeRate: 1,
        },
        bridgeStateOverrides: {
          quoteRequest: {
            insufficientBal: false,
            srcChainId: 10,
            srcTokenAddress: mockErc20Erc20Quotes[0].quote.src.asset.assetId,
            destChainId: '0x89',
            destTokenAddress: mockErc20Erc20Quotes[0].quote.dest.asset.assetId,
          },
          quotes: mockErc20Erc20Quotes,
          assetExchangeRates: {
            [mockErc20Erc20Quotes[0].quote.src.asset.assetId.toLowerCase()]: {
              exchangeRate: '1',
              usdExchangeRate: '20',
            },
            [mockErc20Erc20Quotes[0].quote.dest.asset.assetId.toLowerCase()]: {
              exchangeRate: '0.9899999999999999',
              usdExchangeRate: (0.99 / 0.354073).toFixed(),
            },
            [getNativeAssetForChainId(
              mockErc20Erc20Quotes[0].chainId,
            ).assetId.toLowerCase()]: {
              exchangeRate: '1',
              usdExchangeRate: '20',
            },
          },
          quotesRefreshCount: 2,
          quotesInitialLoadTime: 11000,
          quotesLastFetched: 100,
        },
        metamaskStateOverrides: {
          currencyRates: {
            ETH: {
              conversionRate: 1,
              usdConversionRate: 20,
            },
            POL: {
              conversionRate: 0.9899999999999999,
              usdConversionRate: 0.99 / 0.354073,
            },
          },
          marketData: {},
          ...mockNetworkState(
            { chainId: CHAIN_IDS.OPTIMISM },
            { chainId: CHAIN_IDS.MAINNET },
            { chainId: CHAIN_IDS.LINEA_MAINNET },
            { chainId: CHAIN_IDS.POLYGON },
          ),
        },
      });
      const result = getBatchSellQuotes(state, { requestCount: 4 });

      expect(result.recommendedQuotes).toHaveLength(4);
      expect(result.recommendedQuotes[0]?.quote.priceData?.priceImpact)
        .toMatchInlineSnapshot(`
        {
          "usd": "238.04716",
          "valueInCurrency": "0.155562800000001398428",
        }
      `);

      const { recommendedQuotes, ...rest } = result;
      const recommendedQuote = recommendedQuotes[0] as QuoteResponse;
      expect(toQuoteMetadataV1(recommendedQuote)).toMatchSnapshot();
      expect({
        ...recommendedQuote,
        chainId: 'eip155:10',
        namespace: 'eip155',
      }).toStrictEqual(
        mergeQuoteMetadata(
          mockErc20Erc20Quotes[0],
          toQuoteMetadataV1(recommendedQuote),
        ),
      );
      expect(rest).toMatchInlineSnapshot(`
        {
          "isLoading": false,
          "isQuoteGoingToRefresh": true,
          "minimumReceived": {
            "amount": "13984280",
            "asset": {
              "assetId": "eip155:137/erc20:0x3c499c542cef5e3811e1192ce70d8cc03d5c3359",
              "decimals": 6,
              "iconUrl": "https://media.socket.tech/tokens/all/USDC",
              "name": "Native USD Coin (POS)",
              "symbol": "USDC",
            },
            "normalizedAmount": "13.98428",
            "usd": "41.95284",
            "valueInCurrency": "13.844437199999998601572",
          },
          "quoteFetchError": null,
          "quotesInitialLoadTimeMs": 11000,
          "quotesLastFetchedMs": 100,
          "quotesRefreshCount": 2,
          "totalReceived": {
            "amount": "13984280",
            "asset": {
              "assetId": "eip155:137/erc20:0x3c499c542cef5e3811e1192ce70d8cc03d5c3359",
              "decimals": 6,
              "iconUrl": "https://media.socket.tech/tokens/all/USDC",
              "name": "Native USD Coin (POS)",
              "symbol": "USDC",
            },
            "minAmount": "13984280",
            "minAmountNormalized": "13.98428",
            "minAmountUsd": "41.95284",
            "minAmountValueInCurrency": "13.844437199999998601572",
            "normalizedAmount": "13.98428",
            "usd": "41.95284",
            "valueInCurrency": "13.844437199999998601572",
          },
        }
      `);
    });
  });

  describe('getValidationErrors', () => {
    it('returns isNoQuotesAvailable=false when quote request is invalid', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          toToken: toBridgeToken(getNativeAssetForChainId('0x1')),
          fromTokenInputValue: '1000',
        },
        bridgeStateOverrides: {
          quoteRequest: {
            srcChainId: CHAIN_IDS.MAINNET,
            destChainId: ChainId.SOLANA,
            srcTokenAddress: zeroAddress(),
            walletAddress: zeroAddress(),
            destTokenAddress: zeroAddress(),
          },
          quotes: [],
          quotesLastFetched: Date.now(),
          quotesRefreshCount: 1,
        },
      });
      const result = getValidationErrors(state);

      expect(result.isNoQuotesAvailable).toStrictEqual(false);
    });

    it('returns isNoQuotesAvailable=true when swapping on EVM', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          toToken: toBridgeToken(getNativeAssetForChainId('0x1')),
          fromTokenInputValue: '.000000000000001000',
        },
        bridgeStateOverrides: {
          quoteRequest: {
            srcTokenAmount: '1000',
            srcChainId: CHAIN_IDS.MAINNET,
            destChainId: CHAIN_IDS.MAINNET,
            srcTokenAddress: zeroAddress(),
            walletAddress: MOCK_EVM_ACCOUNT.address,
            destTokenAddress: '0xaca92e438df0b2401ff60da7e4337b687a2435da',
          },
          quotes: [],
          quotesLastFetched: Date.now(),
          quotesRefreshCount: 1,
        },
      });
      const result = getValidationErrors(state);

      expect(result.isNoQuotesAvailable).toStrictEqual(true);
    });

    it('returns isNoQuotesAvailable=false on initial load', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          toToken: toBridgeToken(getNativeAssetForChainId('0x1')),
        },
        bridgeStateOverrides: {
          quotes: [],
        },
      });
      const result = getValidationErrors(state);

      expect(result.isNoQuotesAvailable).toStrictEqual(false);
    });

    it('returns isInsufficientBalance=true', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          toToken: toBridgeToken(getNativeAssetForChainId('0x1')),
          fromToken: {
            decimals: 6,
            address: zeroAddress(),
            chainId: formatChainIdToCaip(CHAIN_IDS.MAINNET),
            assetId: getNativeAssetForChainId(CHAIN_IDS.MAINNET).assetId,
          },
          fromTokenInputValue: '1000',
          fromTokenBalance: '990',
        },
        bridgeStateOverrides: {
          minimumBalanceForRentExemptionInLamports: '890880',
          quotesLastFetched: Date.now(),
        },
      });
      const result = getValidationErrors(state);

      expect(result.isInsufficientBalance).toStrictEqual(true);
    });

    it('returns isInsufficientGasBalance=true when balance === minimumBalanceForRentExemption + srcTokenAmount', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          toToken: toBridgeToken(getNativeAssetForChainId('0x1')),
          fromToken: {
            decimals: 9,
            address: zeroAddress(),
            chainId: formatChainIdToCaip(ChainId.SOLANA),
            assetId: getNativeAssetForChainId(ChainId.SOLANA).assetId,
          },
          fromTokenInputValue: '1000000000',
          fromNativeBalance: '2000000000',
        },
        bridgeStateOverrides: {
          minimumBalanceForRentExemptionInLamports: '1000000000',
          quotesLastFetched: Date.now(),
          quoteRequest: {
            srcChainId: ChainId.SOLANA,
          },
        },
        metamaskStateOverrides: {
          ...solNativeUnifiedState('1.530'),
        },
      });
      const result = getValidationErrors(state);

      expect(result.isInsufficientGasBalance).toStrictEqual(true);
    });

    it('returns isInsufficientGasBalance=true when balance < minimumBalanceForRentExemption + srcTokenAmount', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          toToken: toBridgeToken(getNativeAssetForChainId(ChainId.ETH)),
          fromToken: toBridgeToken(getNativeAssetForChainId(ChainId.SOLANA)),
          fromTokenInputValue: '1000000000',
          fromNativeBalance: null,
        },
        bridgeStateOverrides: {
          minimumBalanceForRentExemptionInLamports: '1000000000',
          quotesLastFetched: Date.now(),
          quoteRequest: {
            srcTokenAmount: '1000000000',
            srcChainId: ChainId.SOLANA,
          },
        },
        metamaskStateOverrides: {
          internalAccounts: {
            selectedAccount: MOCK_SOLANA_ACCOUNT.id,
          },
          ...solNativeUnifiedState('.99'),
          selectedMultichainNetworkChainId: formatChainIdToCaip(ChainId.SOLANA),
        },
        featureFlagOverrides: {
          bridgeConfig: {
            chainRanking: [{ chainId: MultichainNetworks.SOLANA }],
          },
        },
      });
      const result = getValidationErrors(state);

      expect(result.isInsufficientGasBalance).toStrictEqual(true);
    });

    it('returns isInsufficientGasBalance=false when balance > minimumBalanceForRentExemption + srcTokenAmount', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            chainRanking: [{ chainId: MultichainNetworks.SOLANA }],
          },
        },
        bridgeSliceOverrides: {
          toToken: toBridgeToken(getNativeAssetForChainId('0x1')),
          fromToken: toBridgeToken(getNativeAssetForChainId(ChainId.SOLANA)),
          srcTokenInputValue: '1000000000',
        },
        bridgeStateOverrides: {
          minimumBalanceForRentExemptionInLamports: '1000000000',
          quotesLastFetched: Date.now(),
          quoteRequest: {
            srcTokenAmount: '1000000000',
            srcChainId: ChainId.SOLANA,
          },
        },
        metamaskStateOverrides: {
          internalAccounts: {
            selectedAccount: 'test-account-id',
            accounts: {
              'test-account-id': {
                id: 'test-account-id',
                type: SolAccountType.DataAccount,
                address: '8jKM7u4xsyvDpnqL5DQMVrh8AXxZKJPKJw5QsM7KEF8K',
                scopes: [SolScope.Mainnet],
              },
            },
          },
          assetsInfo: {
            [SOL_NATIVE]: {
              type: 'native',
              decimals: 18,
              symbol: 'SOL',
              name: 'Solana',
            },
          },
          assetsBalance: {
            'test-account-id': {
              [SOL_NATIVE]: {
                amount: '2.0000001',
              },
            },
          },
          selectedMultichainNetworkChainId: formatChainIdToCaip(ChainId.SOLANA),
        },
      });
      const result = getValidationErrors(state);

      expect(result.isInsufficientGasBalance).toStrictEqual(false);
    });

    it('returns isInsufficientGasBalance=false when minimumBalanceForRentExemption is null', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          toToken: toBridgeToken(getNativeAssetForChainId('0x1')),
          fromToken: {
            decimals: 9,
            address: zeroAddress(),
            chainId: formatChainIdToCaip(ChainId.SOLANA),
          },
          srcTokenInputValue: '1000000000',
        },
        bridgeStateOverrides: {
          minimumBalanceForRentExemptionInLamports: null,
          quotesLastFetched: Date.now(),
          quoteRequest: {
            srcTokenAmount: '1000000000',
            srcChainId: ChainId.SOLANA,
          },
        },
        metamaskStateOverrides: {
          internalAccounts: {
            selectedAccount: 'test-account-id',
            accounts: {
              'test-account-id': {
                id: 'test-account-id',
                type: SolAccountType.DataAccount,
                address: '8jKM7u4xsyvDpnqL5DQMVrh8AXxZKJPKJw5QsM7KEF8K',
                scopes: [SolScope.Mainnet],
              },
            },
          },
          assetsInfo: {
            [SOL_NATIVE]: {
              type: 'native',
              decimals: 18,
              symbol: 'SOL',
              name: 'Solana',
            },
          },
          assetsBalance: {
            'test-account-id': {
              [SOL_NATIVE]: {
                amount: '1.01',
              },
            },
          },
          selectedMultichainNetworkChainId: formatChainIdToCaip(ChainId.SOLANA),
        },
      });
      const result = getValidationErrors(state);

      expect(result.isInsufficientGasBalance).toStrictEqual(false);
    });

    it('returns isInsufficientBalance=false when there is no input amount', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          toToken: toBridgeToken(getNativeAssetForChainId('0x1')),
          fromTokenBalance: '990',
        },
        bridgeStateOverrides: {
          quotesLastFetched: Date.now(),
        },
      });
      const result = getValidationErrors(state);

      expect(result.isInsufficientBalance).toStrictEqual(false);
    });

    it('returns isInsufficientBalance=false when there is no balance', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          toToken: toBridgeToken(getNativeAssetForChainId('0x1')),
          fromTokenBalance: null,
        },
        bridgeStateOverrides: {
          quotesLastFetched: Date.now(),
        },
      });
      const result = getValidationErrors(state);

      expect(result.isInsufficientBalance).toStrictEqual(false);
    });

    it('returns isInsufficientBalance=false when balance is 0', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          toToken: toBridgeToken(getNativeAssetForChainId('0x1')),
          fromTokenInputValue: '.001000',
          fromToken: toBridgeToken(getNativeAssetForChainId(CHAIN_IDS.MAINNET)),
          fromTokenBalance: '0',
        },
        bridgeStateOverrides: {
          quotesLastFetched: Date.now(),
          quoteRequest: { srcTokenAmount: '1000' },
        },
      });
      const result = getValidationErrors(state);

      expect(result.isInsufficientBalance).toStrictEqual(true);
    });

    it('returns isInsufficientGasBalance=true when balance is equal to srcAmount and fromToken is native', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          toToken: toBridgeToken(getNativeAssetForChainId('0x1')),
          fromTokenInputValue: '.010000000000000000',
          fromToken: toBridgeToken(getNativeAssetForChainId(CHAIN_IDS.MAINNET)),
          fromNativeBalance: '10000000000000000',
        },
        bridgeStateOverrides: {
          quotesLastFetched: Date.now(),
          quoteRequest: { srcTokenAmount: '10000000000000000' },
        },
      });
      const result = getValidationErrors(state);

      expect(result.isInsufficientGasBalance).toStrictEqual(true);
    });

    it('returns isInsufficientGasBalance=true when balance is 0 and fromToken is erc20', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          toToken: {
            chainId: '0x89',
            address: '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359',
            symbol: 'TEST',
          },
          fromTokenInputValue: '0.001',
          fromToken: {
            address: '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359',
            decimals: 6,
            chainId: 'eip155:1',
            assetId: toAssetId(
              '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359',
              'eip155:1',
            ),
          },
          fromTokenBalance: '1000000',
          fromNativeBalance: '0',
        },
        bridgeStateOverrides: {
          quotesLastFetched: Date.now(),
          quoteRequest: { srcTokenAmount: '100000000' },
        },
        metamaskStateOverrides: {
          currencyRates: {
            POL: {
              conversionRate: 0.354073,
              usdConversionRate: 1,
            },
          },
          ...mockNetworkState(
            { chainId: CHAIN_IDS.MAINNET },
            { chainId: CHAIN_IDS.LINEA_MAINNET },
            { chainId: CHAIN_IDS.POLYGON },
          ),
        },
      });
      const result = getValidationErrors(state);

      expect(result.isInsufficientGasBalance).toStrictEqual(true);
    });

    it('returns isInsufficientGasBalance=false if there is no fromAmount', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          toToken: toBridgeToken(getNativeAssetForChainId('0x1')),
          fromNativeBalance: '0',
        },
        bridgeStateOverrides: {
          quotesLastFetched: Date.now(),
          quoteRequest: {},
        },
      });
      const result = getValidationErrors(state);

      expect(result.isInsufficientGasBalance).toStrictEqual(false);
    });

    it('returns isInsufficientGasBalance=false when quotes have been loaded', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          toToken: toBridgeToken(getNativeAssetForChainId('0x1')),
          fromTokenInputValue: '0.001',
          fromNativeBalance: '0',
        },
        bridgeStateOverrides: {
          quotesLastFetched: Date.now(),
          quotes: mockErc20Erc20Quotes,
        },
      });
      const result = getValidationErrors(state);

      expect(result.isInsufficientGasBalance).toStrictEqual(false);
    });

    it('returns isInsufficientGasForQuote=true when balance is less than required network fees in quote', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          toToken: toBridgeToken(
            mockBridgeQuotesNativeErc20[0].quote.dest.asset,
          ),
          fromToken: toBridgeToken(
            mockBridgeQuotesNativeErc20[0].quote.src.asset,
          ),
          fromTokenInputValue: '0.001',
          fromNativeBalance: '1000000000000000',
        },
        bridgeStateOverrides: {
          quotesLastFetched: Date.now(),
          quotes: mockBridgeQuotesNativeErc20,
          assetExchangeRates: {
            [mockBridgeQuotesNativeErc20[0].quote.src.asset.assetId.toLowerCase()]:
              {
                exchangeRate: '2524.25',
                usdExchangeRate: '1',
              },
            [mockBridgeQuotesNativeErc20[0].quote.dest.asset.assetId.toLowerCase()]:
              {
                exchangeRate: '2524.25',
                usdExchangeRate: '1',
              },
          },
        },
      });
      const result = getValidationErrors(state);

      expect(
        getBridgeQuotes(state).activeQuote?.quote.feeData?.network?.[0]
          ?.normalizedAmount,
      ).toStrictEqual('0.00000011265800784');
      expect(
        getBridgeQuotes(state).activeQuote?.quote.feeData?.relayer?.[0]
          ?.normalizedAmount,
      ).toStrictEqual('0.001');
      expect(
        getBridgeQuotes(state).activeQuote?.totalNetworkFee?.amount,
      ).toStrictEqual('0.00100011265800784');
      expect(
        getBridgeQuotes(state).activeQuote?.sentAmount?.amount,
      ).toStrictEqual('0.01');
      expect(
        getBridgeQuotes(state).activeQuote?.quote.src?.normalizedAmount,
      ).toStrictEqual('0.01');
      expect(result.isInsufficientGasForQuote).toBe(true);
    });

    it('returns isInsufficientGasForQuote=false when balance is greater than max network fees in quote', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          toToken: toBridgeToken(getNativeAssetForChainId('0x1')),
          fromTokenInputValue: '0.001',
          fromToken: {
            address: zeroAddress(),
            decimals: 18,
            chainId: 'eip155:10',
            assetId: getNativeAssetForChainId(CHAIN_IDS.OPTIMISM).assetId,
          },
          fromNativeBalance: '1000000000000000000',
        },
        bridgeStateOverrides: {
          quotesLastFetched: Date.now(),
          quotes: mockBridgeQuotesNativeErc20,
        },
      });
      const result = getValidationErrors(state);

      expect(
        getBridgeQuotes(state).activeQuote?.totalNetworkFee?.amount,
      ).toStrictEqual('0.00100011265800784');
      expect(
        getBridgeQuotes(state).activeQuote?.quote.feeData?.network?.[0]
          ?.normalizedAmount,
      ).toStrictEqual('0.00000011265800784');
      expect(
        getBridgeQuotes(state).activeQuote?.quote.feeData?.relayer?.[0]
          ?.normalizedAmount,
      ).toStrictEqual('0.001');
      expect(
        getBridgeQuotes(state).activeQuote?.quote.src?.normalizedAmount,
      ).toStrictEqual('0.01');
      expect(result.isInsufficientGasForQuote).toStrictEqual(false);
    });

    it('returns isNetworkFeeUnavailable=true for a BTC quote with zero network fee', () => {
      const state = createBtcZeroNetworkFeeQuoteState();
      const result = getValidationErrors(state);

      expect(
        getBridgeQuotes(state).activeQuote?.quote.feeData?.network?.[0]
          ?.normalizedAmount,
      ).toStrictEqual('0');
      expect(result.isNetworkFeeUnavailable).toBe(true);
      expect(result.isInsufficientGasForQuote).toBe(false);
    });

    it('returns isNetworkFeeUnavailable=true for a Tron quote with zero network fee', () => {
      const state = createTronZeroNetworkFeeQuoteState();
      const result = getValidationErrors(state);

      expect(
        getBridgeQuotes(state).activeQuote?.totalNetworkFee?.amount,
      ).toStrictEqual('0');
      expect(result.isNetworkFeeUnavailable).toBe(true);
      expect(result.isInsufficientGasForQuote).toBe(false);
    });

    it('returns isNetworkFeeUnavailable=false for a Tron quote with a valid network fee', () => {
      const state = createTronBridgeState({ nonEvmFeesInNative: '1' });
      const result = getValidationErrors(state);

      expect(
        getBridgeQuotes(state).activeQuote?.totalNetworkFee?.amount,
      ).toStrictEqual('1');
      expect(result.isNetworkFeeUnavailable).toBe(false);
    });

    describe('when the Tron quote fee is in bandwidth', () => {
      const computeBandwidthErrors = (
        balances: AssetsControllerState['assetsBalance'][string],
      ) => {
        const tronAsset = getNativeAssetForChainId(ChainId.TRON);
        const bandwidthAsset = getTronBandwidthAsset();
        const fromToken = toBridgeToken(tronAsset);
        const flattenedBalances = getFromBalances.resultFunc(
          balances[tronAsset.assetId]?.amount ?? '100',
          balances[tronAsset.assetId]?.amount ?? '100',
          fromToken,
          balances,
        );
        return computeQuoteValidationErrors(
          {
            quote: {
              src: {
                amount: '1000000',
                normalizedAmount: '1',
                asset: tronAsset,
              },
              feeData: {
                network: [
                  {
                    amount: '100',
                    normalizedAmount: '100',
                    asset: bandwidthAsset,
                  },
                ],
              },
            },
            chainId: formatChainIdToCaip(ChainId.TRON),
          } as unknown as QuoteResponse,
          {
            priceImpactThresholds: { warning: 0.05, error: 0.25 },
            isHardwareWalletAccount: false,
            minimumBalanceForRentExemptionInLamports: null,
            fromTokenInputValue: '1',
            nativeBalance: flattenedBalances[tronAsset.assetId] ?? '100',
            fromTokenBalance: flattenedBalances[tronAsset.assetId] ?? '100',
            balances: flattenedBalances,
          },
        );
      };

      it('returns isInsufficientGasForQuote=true when bandwidth is less than the fee', () => {
        const tronAsset = getNativeAssetForChainId(ChainId.TRON);
        const bandwidthAsset = getTronBandwidthAsset();
        const state = createTronBandwidthFeeState({ bandwidthBalance: '50' });

        expect(getFromBalances(state)[bandwidthAsset.assetId]).toBe('50');
        expect(
          getBridgeQuotes(state).activeQuote?.quote.feeData?.network?.[0]?.asset
            ?.assetId,
        ).toBe(bandwidthAsset.assetId);
        expect(getValidationErrors(state).isInsufficientGasForQuote).toBe(true);
        expect(
          computeBandwidthErrors({
            [tronAsset.assetId]: {
              amount: '100',
              metadata: {
                bandwidth: { limit: '50', available: '50' },
              },
            },
          }).isInsufficientGasForQuote,
        ).toBe(true);
      });

      it('returns isInsufficientGasForQuote=false when bandwidth covers the fee', () => {
        const tronAsset = getNativeAssetForChainId(ChainId.TRON);
        const bandwidthAsset = getTronBandwidthAsset();
        const state = createTronBandwidthFeeState({ bandwidthBalance: '100' });

        expect(getFromBalances(state)[bandwidthAsset.assetId]).toBe('100');
        expect(getValidationErrors(state).isInsufficientGasForQuote).toBe(
          false,
        );
        expect(getValidationErrors(state).isNetworkFeeUnavailable).toBe(false);
        expect(
          computeBandwidthErrors({
            [tronAsset.assetId]: {
              amount: '100',
              metadata: {
                bandwidth: { limit: '100', available: '100' },
              },
            },
          }).isInsufficientGasForQuote,
        ).toBe(false);
      });
    });

    it('returns isEstimatedReturnLow=true return value is less than 65% of sent funds', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            chainRanking: [
              { chainId: formatChainIdToCaip(ChainId.ETH) },
              { chainId: formatChainIdToCaip(ChainId.OPTIMISM) },
              { chainId: formatChainIdToCaip(ChainId.POLYGON) },
            ],
          },
        },
        bridgeSliceOverrides: {
          fromToken: {
            address: zeroAddress(),
            symbol: 'ETH',
            chainId: 'eip155:1',
            assetId: getNativeAssetForChainId(CHAIN_IDS.MAINNET).assetId,
          },
          toToken: {
            chainId: formatChainIdToCaip(CHAIN_IDS.POLYGON),
            address: zeroAddress(),
            symbol: 'TEST',
            assetId: getNativeAssetForChainId(CHAIN_IDS.POLYGON).assetId,
          },
          fromTokenInputValue: '1',
          fromTokenExchangeRate: 2524.25,
        },
        bridgeStateOverrides: {
          quotes: mockBridgeQuotesNativeErc20,
          quoteRequest: {
            srcChainId: 10,
            srcTokenAddress: zeroAddress(),
            destChainId: '0x89',
            destTokenAddress: zeroAddress(),
          },
          assetExchangeRates: {
            [mockBridgeQuotesNativeErc20[0].quote.src.asset.assetId.toLowerCase()]:
              {
                exchangeRate: '2524.25',
                usdExchangeRate: '1',
              },
            [mockBridgeQuotesNativeErc20[0].quote.dest.asset.assetId.toLowerCase()]:
              {
                exchangeRate: '0.61',
                usdExchangeRate: '1',
              },
          },
        },
        metamaskStateOverrides: {
          currencyRates: {
            ETH: {
              conversionRate: 2524.25,
            },
            POL: {
              conversionRate: 0.61,
              usdConversionRate: 1,
            },
          },
          marketData: {},
          ...mockNetworkState(
            { chainId: CHAIN_IDS.OPTIMISM },
            { chainId: CHAIN_IDS.MAINNET },
            { chainId: CHAIN_IDS.LINEA_MAINNET },
            { chainId: CHAIN_IDS.POLYGON },
          ),
        },
      });
      const result = getValidationErrors(state);

      expect(
        getBridgeQuotes(state).activeQuote?.quote.src?.valueInCurrency,
      ).toBe('25.2425');
      expect(
        getBridgeQuotes(state).activeQuote?.quote.feeData?.network?.[0]
          ?.valueInCurrency,
      ).toBe('0.00028437697629012');
      expect(
        getBridgeQuotes(state).activeQuote?.quote.dest?.valueInCurrency,
      ).toBe('14.90773022');
      expect(
        getBridgeQuotes(state).activeQuote?.quote.priceData?.adjustedReturn
          ?.valueInCurrency,
      ).toBe('12.38319584302370988');
      expect(result.isEstimatedReturnLow).toBe(true);
    });

    it('returns isEstimatedReturnLow=false when return value is more than 65% of sent funds', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            chainRanking: [
              { chainId: formatChainIdToCaip(ChainId.ETH) },
              { chainId: formatChainIdToCaip(ChainId.OPTIMISM) },
              { chainId: formatChainIdToCaip(ChainId.POLYGON) },
            ],
          },
        },
        bridgeSliceOverrides: {
          fromToken: toBridgeToken(
            mockBridgeQuotesNativeErc20[0].quote.src.asset,
          ),
          toToken: toBridgeToken(
            mockBridgeQuotesNativeErc20[0].quote.dest.asset,
          ),
          fromTokenExchangeRate: 2524.25,
          fromTokenInputValue: '1',
        },
        bridgeStateOverrides: {
          quoteRequest: {
            srcChainId: 10,
            srcTokenAddress:
              mockBridgeQuotesNativeErc20[0].quote.src.asset.assetId,
            destChainId: '0x89',
            destTokenAddress:
              mockBridgeQuotesNativeErc20[0].quote.dest.asset.assetId,
          },
          quotes: mockBridgeQuotesNativeErc20,
          assetExchangeRates: {
            [mockBridgeQuotesNativeErc20[0].quote.src.asset.assetId.toLowerCase()]:
              {
                exchangeRate: '2524.25',
                usdExchangeRate: '1',
              },
            [mockBridgeQuotesNativeErc20[0].quote.dest.asset.assetId.toLowerCase()]:
              {
                exchangeRate: '0.95',
                usdExchangeRate: '0.95',
              },
          },
        },
        metamaskStateOverrides: {
          currencyRates: {
            ETH: {
              conversionRate: 2524.25,
              usdConversionRate: 1,
            },
            POL: {
              conversionRate: 0.95,
              usdConversionRate: 0.95,
            },
          },
          marketData: {},
          ...mockNetworkState(
            { chainId: CHAIN_IDS.OPTIMISM },
            { chainId: CHAIN_IDS.MAINNET },
            { chainId: CHAIN_IDS.LINEA_MAINNET },
            { chainId: CHAIN_IDS.POLYGON },
          ),
        },
      });
      const result = getValidationErrors(state);
      const { activeQuote } = getBridgeQuotes(state);

      expect(activeQuote?.quote.src?.valueInCurrency).toBe('25.2425');
      expect(activeQuote?.totalNetworkFee).toMatchInlineSnapshot(`
        {
          "amount": "0.00100011265800784",
          "usd": "0.00100011265800784",
          "valueInCurrency": "2.52453437697629012",
        }
      `);
      expect(activeQuote?.relayerFee).toMatchInlineSnapshot(`
        {
          "amount": "0.001",
          "usd": "0.001",
          "valueInCurrency": "2.52425",
        }
      `);
      expect(activeQuote?.gasFee?.total).toMatchInlineSnapshot(`
        {
          "amount": "0.00000011265800784",
          "usd": "0.00000011265800784",
          "valueInCurrency": "0.00028437697629012",
        }
      `);
      expect(activeQuote?.quote.feeData?.network?.[0]).toMatchInlineSnapshot(`
        {
          "amount": "112658007840",
          "asset": {
            "assetId": "eip155:10/slip44:60",
            "decimals": 18,
            "name": "Ether",
            "symbol": "ETH",
          },
          "normalizedAmount": "0.00000011265800784",
          "usd": "0.00000011265800784",
          "valueInCurrency": "0.00028437697629012",
        }
      `);
      expect(activeQuote?.quote.feeData?.relayer?.[0]).toMatchInlineSnapshot(`
        {
          "amount": "1000000000000000",
          "asset": {
            "assetId": "eip155:10/slip44:60",
            "decimals": 18,
            "name": "Ether",
            "symbol": "ETH",
          },
          "normalizedAmount": "0.001",
          "usd": "0.001",
          "valueInCurrency": "2.52425",
        }
      `);
      expect(
        activeQuote?.quote.priceData?.adjustedReturn?.valueInCurrency,
      ).toBe('20.69242252302370988');
      expect(result.isEstimatedReturnLow).toBe(false);
    });

    it('returns isEstimatedReturnLow=false if there are no quotes', () => {
      const state = createBridgeMockStore({
        bridgeStateOverrides: {
          quotes: [],
        },
        metamaskStateOverrides: {
          currencyRates: {
            ETH: {
              conversionRate: 2524.25,
            },
          },
        },
      });
      const result = getValidationErrors(state);

      expect(getBridgeQuotes(state).activeQuote).toStrictEqual(null);
      expect(result.isEstimatedReturnLow).toStrictEqual(false);
    });

    // @ts-expect-error: each is a valid test function in jest
    it.each([
      {
        priceImpact: '-0.05',
        isPriceImpactWarning: false,
        isPriceImpactError: false,
      },
      {
        priceImpact: '0.055',
        isPriceImpactWarning: false,
        isPriceImpactError: false,
      },
      {
        priceImpact: '0.01',
        isPriceImpactWarning: false,
        isPriceImpactError: false,
      },
      {
        priceImpact: '0.252',
        isPriceImpactWarning: false,
        isPriceImpactError: true,
      },
      {
        priceImpact: '0.9',
        isPriceImpactWarning: false,
        isPriceImpactError: true,
      },
      {
        priceImpact: '0.07',
        isPriceImpactWarning: true,
        isPriceImpactError: false,
      },
      {
        priceImpact: undefined,
        isPriceImpactWarning: false,
        isPriceImpactError: false,
      },
    ])(
      'should return isPriceImpactWarning=$isPriceImpactWarning and isPriceImpactError=$isPriceImpactError when priceImpact=$priceImpact',
      ({
        priceImpact,
        isPriceImpactWarning,
        isPriceImpactError,
      }: {
        priceImpact: string;
        isPriceImpactWarning: boolean;
        isPriceImpactError: boolean;
      }) => {
        const state = createBridgeMockStore({
          bridgeStateOverrides: {
            quotes: mockBridgeQuotesNativeErc20.map((quote) => ({
              ...quote,
              quote: {
                ...quote.quote,
                priceData: {
                  ...quote.quote.priceData,
                  priceImpact: {
                    ...(quote.quote.priceData?.priceImpact ?? {}),
                    amount: priceImpact,
                  },
                },
              },
            })),
            quoteRequest: {
              srcChainId: 10,
              srcTokenAddress: zeroAddress(),
              destChainId: '0x89',
              destTokenAddress: zeroAddress(),
            },
          },
        });
        const result = getValidationErrors(state);

        expect(result.isPriceImpactWarning).toBe(isPriceImpactWarning);
        expect(result.isPriceImpactError).toBe(isPriceImpactError);
      },
    );

    it('treats gas-sponsored quotes as non-gasless for hardware wallets', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          toToken: toBridgeToken(
            mockBridgeQuotesNativeErc20[0].quote.dest.asset,
          ),
          fromTokenInputValue: '0.001',
          fromToken: toBridgeToken(
            mockBridgeQuotesNativeErc20[0].quote.src.asset,
          ),
          // Less than the quote source amount plus network fee.
          fromNativeBalance: '10000000000000',
        },
        bridgeStateOverrides: {
          quotesLastFetched: Date.now(),
          quotes: mockBridgeQuotesNativeErc20.map((quote) => ({
            ...quote,
            quote: {
              ...quote.quote,
              gasSponsored: true,
            },
          })),
          quoteRequest: { srcTokenAmount: '10000000000000000' },
        },
        metamaskStateOverrides: {
          internalAccounts: {
            selectedAccount: MOCK_LEDGER_ACCOUNT.id,
          },
        },
      });
      const result = getValidationErrors(state);

      expect(result.isInsufficientGasForQuote).toStrictEqual(true);
    });

    it('returns isInsufficientGasBalance=true for gasIncluded7702 on Monad when native balance after trade < 10 MON but user is using a Hardware Wallet', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          toToken: toBridgeToken(getNativeAssetForChainId(CHAIN_IDS.MONAD)),
          fromTokenInputValue: '95',
          fromToken: toBridgeToken(getNativeAssetForChainId(CHAIN_IDS.MONAD)),
          // 100 MON in wei
          fromNativeBalance: '100000000000000000000',
        },
        bridgeStateOverrides: {
          quotesLastFetched: Date.now(),
          quoteRequest: {
            srcChainId: CHAIN_IDS.MONAD,
            srcTokenAmount: '95000000000000000000',
            gasIncluded7702: true,
          },
        },
        metamaskStateOverrides: {
          ...mockNetworkState({ chainId: CHAIN_IDS.MONAD }),
          internalAccounts: {
            selectedAccount: MOCK_LEDGER_ACCOUNT.id,
          },
        },
        featureFlagOverrides: {
          bridgeConfig: {
            chainRanking: [{ chainId: 'eip155:143' }],
          },
          gasFeesSponsoredNetwork: { [CHAIN_IDS.MONAD]: true },
        },
      });
      const result = getValidationErrors(state);

      // 100 - 95 = 5 MON remaining, which is < 10 MON reserve
      expect(result.isInsufficientGasBalance).toStrictEqual(false);
    });

    it('returns isInsufficientGasBalance=false for gasIncluded7702 on Monad when native balance after trade < 10 MON', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          toToken: toBridgeToken(getNativeAssetForChainId(CHAIN_IDS.MONAD)),
          fromTokenInputValue: '95',
          fromToken: toBridgeToken(getNativeAssetForChainId(CHAIN_IDS.MONAD)),
          // 100 MON in wei
          fromNativeBalance: '100000000000000000000',
        },
        bridgeStateOverrides: {
          quotesLastFetched: Date.now(),
          quoteRequest: {
            srcChainId: CHAIN_IDS.MONAD,
            srcTokenAmount: '95000000000000000000',
            gasIncluded7702: true,
          },
        },
        metamaskStateOverrides: {
          ...mockNetworkState({ chainId: CHAIN_IDS.MONAD }),
        },
        featureFlagOverrides: {
          bridgeConfig: {
            chainRanking: [{ chainId: 'eip155:143' }],
          },
          gasFeesSponsoredNetwork: { [CHAIN_IDS.MONAD]: true },
        },
      });
      const result = getValidationErrors(state);

      // 100 - 95 = 5 MON remaining, which is < 10 MON reserve
      // isInsufficientGasBalance is overshadowed by isInsufficientNativeReserve
      expect(result.isInsufficientGasBalance).toStrictEqual(false);
    });

    it('returns isInsufficientGasBalance=false for gasIncluded7702 on Monad when native balance after trade >= 10 MON', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          toToken: toBridgeToken(getNativeAssetForChainId(CHAIN_IDS.MONAD)),
          fromTokenInputValue: '80',
          fromToken: toBridgeToken(getNativeAssetForChainId(CHAIN_IDS.MONAD)),
          // 100 MON in wei
          fromNativeBalance: '100000000000000000000',
        },
        bridgeStateOverrides: {
          quotesLastFetched: Date.now(),
          quoteRequest: {
            srcChainId: CHAIN_IDS.MONAD,
            srcTokenAmount: '80000000000000000000',
            gasIncluded7702: true,
          },
        },
        metamaskStateOverrides: {
          ...mockNetworkState({ chainId: CHAIN_IDS.MONAD }),
        },
        featureFlagOverrides: {
          bridgeConfig: {
            chainRanking: [{ chainId: 'eip155:143' }],
          },
          gasFeesSponsoredNetwork: { [CHAIN_IDS.MONAD]: true },
        },
      });
      const result = getValidationErrors(state);

      // 100 - 80 = 20 MON remaining, which is >= 10 MON reserve
      expect(result.isInsufficientGasBalance).toStrictEqual(false);
    });

    it('returns isInsufficientNativeReserve=true on Monad when native balance after trade < 10 MON', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          toToken: toBridgeToken(getNativeAssetForChainId(CHAIN_IDS.MONAD)),
          fromTokenInputValue: '95',
          fromToken: toBridgeToken(getNativeAssetForChainId(CHAIN_IDS.MONAD)),
          // 100 MON in wei
          fromNativeBalance: '100000000000000000000',
        },
        bridgeStateOverrides: {
          quotesLastFetched: Date.now(),
          quoteRequest: {
            srcChainId: CHAIN_IDS.MONAD,
            srcTokenAmount: '95000000000000000000',
            gasIncluded7702: true,
          },
        },
        metamaskStateOverrides: {
          ...mockNetworkState({ chainId: CHAIN_IDS.MONAD }),
        },
        featureFlagOverrides: {
          bridgeConfig: {
            chainRanking: [{ chainId: 'eip155:143' }],
          },
          gasFeesSponsoredNetwork: { [CHAIN_IDS.MONAD]: true },
        },
      });
      const result = getValidationErrors(state);

      // 100 - 95 = 5 MON remaining, which is < 10 MON reserve
      expect(result.isInsufficientNativeReserve).toBe(true);
    });

    it('returns isInsufficientNativeReserve=false on Monad when native balance after trade < 10 MON but user is using a Hardware Wallet', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          toToken: toBridgeToken(getNativeAssetForChainId(CHAIN_IDS.MONAD)),
          fromTokenInputValue: '95',
          fromToken: toBridgeToken(getNativeAssetForChainId(CHAIN_IDS.MONAD)),
          // 100 MON in wei
          fromNativeBalance: '100000000000000000000',
        },
        bridgeStateOverrides: {
          quotesLastFetched: Date.now(),
          quoteRequest: {
            srcChainId: CHAIN_IDS.MONAD,
            srcTokenAmount: '95000000000000000000',
            gasIncluded7702: true,
          },
        },
        metamaskStateOverrides: {
          ...mockNetworkState({ chainId: CHAIN_IDS.MONAD }),
          internalAccounts: {
            selectedAccount: MOCK_LEDGER_ACCOUNT.id,
          },
        },
        featureFlagOverrides: {
          bridgeConfig: {
            chainRanking: [{ chainId: 'eip155:143' }],
          },
          gasFeesSponsoredNetwork: { [CHAIN_IDS.MONAD]: true },
        },
      });
      const result = getValidationErrors(state);

      // 100 - 95 = 5 MON remaining, which is < 10 MON reserve
      expect(result.isInsufficientNativeReserve).toBe(false);
    });

    it('returns isInsufficientNativeReserve=false on Monad when native balance after trade >= 10 MON', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          toToken: toBridgeToken(getNativeAssetForChainId(CHAIN_IDS.MONAD)),
          fromTokenInputValue: '80',
          fromToken: toBridgeToken(getNativeAssetForChainId(CHAIN_IDS.MONAD)),
          // 100 MON in wei
          fromNativeBalance: '100000000000000000000',
        },
        bridgeStateOverrides: {
          quotesLastFetched: Date.now(),
          quoteRequest: {
            srcChainId: CHAIN_IDS.MONAD,
            srcTokenAmount: '80000000000000000000',
            gasIncluded7702: true,
          },
        },
        metamaskStateOverrides: {
          ...mockNetworkState({ chainId: CHAIN_IDS.MONAD }),
        },
        featureFlagOverrides: {
          bridgeConfig: {
            chainRanking: [{ chainId: 'eip155:143' }],
          },
          gasFeesSponsoredNetwork: { [CHAIN_IDS.MONAD]: true },
        },
      });
      const result = getValidationErrors(state);

      // 100 - 80 = 20 MON remaining, which is >= 10 MON reserve
      expect(result.isInsufficientNativeReserve).toBe(false);
    });

    it('returns isInsufficientNativeReserve=true on Bitcoin when native balance after trade leaves less than 3000 sats', () => {
      const state = createBtcBridgeState({
        fromTokenInputValue: '0.999995',
        fromNativeBalance: '1',
        srcTokenAmount: '99999500',
      });
      const result = getValidationErrors(state);

      // 1 - 0.999995 = 0.000005 BTC, which is < 0.00003 BTC reserve
      expect(result.isInsufficientNativeReserve).toBe(true);
    });

    it('returns isInsufficientNativeReserve=false on Bitcoin when native balance after trade leaves 3000 sats', () => {
      const state = createBtcBridgeState({
        fromTokenInputValue: '0.99997',
        fromNativeBalance: '1',
        srcTokenAmount: '99997000',
      });
      const result = getValidationErrors(state);

      expect(result.isInsufficientNativeReserve).toBe(false);
    });

    it('keeps the BTC quote request reserve error independent of quote fee data', () => {
      const stateWithSmallQuoteFee = createBtcBridgeState({
        fromTokenInputValue: '0.99997',
        fromNativeBalance: '1',
        nonEvmFeesInNative: '0.00000001',
        srcTokenAmount: '99997000',
      });
      const stateWithLargeQuoteFee = createBtcBridgeState({
        fromTokenInputValue: '0.99997',
        fromNativeBalance: '1',
        nonEvmFeesInNative: '0.00002',
        srcTokenAmount: '99997000',
      });

      expect(
        getInsufficientNativeReserveError(stateWithSmallQuoteFee),
      ).toBeUndefined();
      expect(
        getInsufficientNativeReserveError(stateWithLargeQuoteFee),
      ).toBeUndefined();
      expect(getQuoteRequestInsufficientBal(stateWithSmallQuoteFee)).toBe(
        false,
      );
      expect(getQuoteRequestInsufficientBal(stateWithLargeQuoteFee)).toBe(
        false,
      );
    });

    it('returns isInsufficientNativeReserve=true and isInsufficientGasForQuote=false on Bitcoin when the quote fee is payable but the reserve would be depleted', () => {
      const state = createBtcBridgeState({
        fromTokenInputValue: '0.99997',
        fromNativeBalance: '1',
        nonEvmFeesInNative: '0.00000001',
        srcTokenAmount: '99997000',
      });
      const result = getValidationErrors(state);
      const nativeReserveError =
        getActiveQuoteInsufficientNativeReserveError(state);

      const { activeQuote } = getBridgeQuotes(state);
      expect(activeQuote?.totalNetworkFee).toMatchInlineSnapshot(`
        {
          "amount": "0.00000001",
          "usd": undefined,
          "valueInCurrency": "0.00091238",
        }
      `);
      expect(activeQuote?.quote?.feeData?.network).toMatchInlineSnapshot(`
        [
          {
            "amount": "1",
            "asset": {
              "assetId": "bip122:000000000019d6689c085ae165831e93/slip44:0",
              "decimals": 8,
              "name": "Bitcoin",
              "symbol": "BTC",
            },
            "normalizedAmount": "0.00000001",
            "usd": undefined,
            "valueInCurrency": "0.00091238",
          },
        ]
      `);
      const totalNetworkFee = sumAmounts(activeQuote?.quote?.feeData?.network);
      expect(totalNetworkFee?.normalizedAmount).toStrictEqual('0.00000001');
      expect(nativeReserveError?.maxSwappableNativeBalance).toStrictEqual(
        '0.99996999',
      );
      expect(result.isInsufficientNativeReserve).toBe(true);
      expect(result.isInsufficientGasForQuote).toBe(false);
    });

    it('uses a quote-carried reserve instead of the chain fallback', () => {
      const state = createBtcBridgeState({
        fromTokenInputValue: '0.9',
        fromNativeBalance: '1',
        nonEvmFeesInNative: '0.00000001',
        quoteNativeReserve: '0.1',
        srcTokenAmount: '90000000',
      });

      const error = getActiveQuoteInsufficientNativeReserveError(state);

      expect(error?.minimumNativeBalanceToBeKeptInAccount).toBe('0.1');
      expect(error?.maxSwappableNativeBalance).toBe('0.89999999');
    });

    describe('with a quote-carried reserve on Stellar', () => {
      const native = getNativeAssetForChainId(ChainId.STELLAR);
      const usdcAssetId =
        'stellar:pubnet/credit_alphanum4:USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN' as const;
      const buildQuote = (srcAssetId: string, srcAmount: string) =>
        ({
          quote: {
            src: {
              normalizedAmount: srcAmount,
              asset: { assetId: srcAssetId },
            },
            feeData: {
              network: [
                { amount: '100', normalizedAmount: '0.00001', asset: native },
              ],
              reserve: [
                {
                  amount: '15000000',
                  normalizedAmount: '1.5',
                  asset: native,
                },
              ],
            },
          },
        }) as unknown as QuoteResponse;
      const getReserveError = (
        nativeBalance: string,
        srcAmount: string,
      ): ReturnType<typeof getActiveQuoteInsufficientNativeReserveError> =>
        getActiveQuoteInsufficientNativeReserveError.resultFunc(
          undefined,
          toBridgeToken(native),
          nativeBalance,
          srcAmount,
          {
            activeQuote: buildQuote(native.assetId, srcAmount),
          } as Parameters<
            typeof getActiveQuoteInsufficientNativeReserveError.resultFunc
          >[4],
        );
      const isInsufficientGasForQuote = (
        srcAssetId: string,
        nativeBalance: string,
        srcAmount: string,
        fromTokenBalance = nativeBalance,
      ) =>
        computeQuoteValidationErrors(buildQuote(srcAssetId, srcAmount), {
          priceImpactThresholds: { warning: 0.05, error: 0.25 },
          isHardwareWalletAccount: false,
          minimumBalanceForRentExemptionInLamports: null,
          fromTokenInputValue: srcAmount,
          validatedSrcAmount: srcAmount,
          nativeBalance,
          fromTokenBalance,
          balances: { [native.assetId]: nativeBalance, [usdcAssetId]: '100' },
        }).isInsufficientGasForQuote;

      it('shows the reserve banner for a native source', () => {
        expect(getReserveError('10', '9')).toStrictEqual({
          minimumNativeBalanceToBeKeptInAccount: '1.5',
          maxSwappableNativeBalance: '8.49999',
        });
      });

      it('does not flag insufficient gas for a native source that only misses the reserve', () => {
        // 10 covers fee 0.00001 + sent 9; reserve 1.5 stays on the banner path
        expect(isInsufficientGasForQuote(native.assetId, '10', '9')).toBe(
          false,
        );
      });

      it('shows the reserve banner when the balance cannot cover the reserve', () => {
        expect(getReserveError('1', '0.2')).toStrictEqual({
          minimumNativeBalanceToBeKeptInAccount: '1.5',
          maxSwappableNativeBalance: '0',
        });
      });

      it('flags insufficient gas for a token source that cannot cover fee + reserve', () => {
        expect(isInsufficientGasForQuote(usdcAssetId, '0.4', '10', '100')).toBe(
          true,
        );
        expect(isInsufficientGasForQuote(usdcAssetId, '2', '10', '100')).toBe(
          false,
        );
      });
    });

    it('returns isInsufficientGasForQuote=true and isInsufficientNativeReserve=false on Bitcoin when the quote fee cannot be paid', () => {
      const state = createBtcBridgeState({
        fromTokenInputValue: '0.99997',
        fromNativeBalance: '1',
        nonEvmFeesInNative: '0.000031',
        srcTokenAmount: '99997000',
      });
      const result = getValidationErrors(state);

      expect(result.isInsufficientNativeReserve).toBe(false);
      expect(result.isInsufficientGasForQuote).toBe(true);
    });

    it('returns isInsufficientNativeReserve=false on Solana even when trying to use full balance', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          toToken: toBridgeToken(getNativeAssetForChainId('0x1')),
          fromToken: {
            decimals: 9,
            address: zeroAddress(),
            chainId: formatChainIdToCaip(ChainId.SOLANA),
            assetId: getNativeAssetForChainId(ChainId.SOLANA).assetId,
          },
          fromTokenInputValue: '1000000000',
          fromNativeBalance: '1000000000',
        },
        bridgeStateOverrides: {
          minimumBalanceForRentExemptionInLamports: '1000000000',
          quotesLastFetched: Date.now(),
          quoteRequest: {
            srcChainId: ChainId.SOLANA,
          },
        },
        metamaskStateOverrides: {
          ...mockNetworkState({ chainId: CHAIN_IDS.MONAD }),
        },
        featureFlagOverrides: {
          bridgeConfig: {
            chainRanking: [{ chainId: 'eip155:143' }],
          },
          gasFeesSponsoredNetwork: { [CHAIN_IDS.MONAD]: true },
        },
      });
      const result = getValidationErrors(state);

      // We don't apply such logic in Solana because this is handled by another validator
      expect(result.isInsufficientNativeReserve).toBe(false);
    });

    describe('isDestAssetRequireActivate', () => {
      const STELLAR_USDC_ASSET_ID =
        'stellar:pubnet/asset:USDC-GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN';

      const stellarUsdcToken = toBridgeToken({
        symbol: 'USDC',
        decimals: 7,
        assetId: STELLAR_USDC_ASSET_ID,
        name: 'USDC',
      });

      const createCrossChainToStellarState = (
        overrides: {
          destWalletAddress?: string;
          fromToken?: ReturnType<typeof toBridgeToken>;
          metamaskStateOverrides?: Record<string, unknown>;
        } = {},
      ) =>
        createBridgeMockStore({
          bridgeSliceOverrides: {
            fromToken:
              overrides.fromToken ??
              toBridgeToken(getNativeAssetForChainId(CHAIN_IDS.MAINNET)),
            toToken: stellarUsdcToken,
          },
          bridgeStateOverrides: {
            quoteRequest: {
              destWalletAddress:
                overrides.destWalletAddress ??
                MOCK_ACCOUNT_STELLAR_PUBNET.address,
            },
          },
          metamaskStateOverrides: {
            internalAccounts: {
              accounts: {
                [MOCK_ACCOUNT_STELLAR_PUBNET.id]: MOCK_ACCOUNT_STELLAR_PUBNET,
              },
            },
            ...overrides.metamaskStateOverrides,
          },
        });

      afterEach(() => {
        jest.restoreAllMocks();
      });

      it('returns true for cross-chain destinations that require Stellar trustline activation on the dest account', () => {
        const requireActivateSpy = jest
          .spyOn(stellarAssetsSelectors, 'getIsAssetRequireActivate')
          .mockReturnValue(true);

        const state = createCrossChainToStellarState();

        expect(
          getValidationErrors(state as never).isDestAssetRequireActivate,
        ).toBe(true);
        expect(requireActivateSpy).toHaveBeenCalledWith(
          expect.anything(),
          expect.objectContaining({
            assetId: STELLAR_USDC_ASSET_ID,
            accountId: MOCK_ACCOUNT_STELLAR_PUBNET.id,
          }),
        );
      });

      it('returns false for same-chain Stellar swaps even when activation is required', () => {
        jest
          .spyOn(stellarAssetsSelectors, 'getIsAssetRequireActivate')
          .mockReturnValue(true);

        const state = createCrossChainToStellarState({
          fromToken: toBridgeToken(
            getNativeAssetForChainId(MultichainNetworks.STELLAR),
          ),
        });

        expect(
          getValidationErrors(state as never).isDestAssetRequireActivate,
        ).toBe(false);
      });

      it('returns false when the destination does not require activation', () => {
        jest
          .spyOn(stellarAssetsSelectors, 'getIsAssetRequireActivate')
          .mockReturnValue(false);

        const state = createCrossChainToStellarState();

        expect(
          getValidationErrors(state as never).isDestAssetRequireActivate,
        ).toBe(false);
      });

      it('returns false when destWalletAddress is missing', () => {
        jest
          .spyOn(stellarAssetsSelectors, 'getIsAssetRequireActivate')
          .mockReturnValue(true);

        const state = createBridgeMockStore({
          bridgeSliceOverrides: {
            fromToken: toBridgeToken(
              getNativeAssetForChainId(CHAIN_IDS.MAINNET),
            ),
            toToken: stellarUsdcToken,
          },
          bridgeStateOverrides: {
            quoteRequest: {
              destWalletAddress: undefined,
            },
          },
        });

        expect(
          getValidationErrors(state as never).isDestAssetRequireActivate,
        ).toBe(false);
      });

      it('returns false for an external destWalletAddress with no internal account', () => {
        const requireActivateSpy = jest
          .spyOn(stellarAssetsSelectors, 'getIsAssetRequireActivate')
          .mockReturnValue(true);

        const state = createCrossChainToStellarState({
          destWalletAddress:
            'GDEXTERNALDESTADDR000000000000000000000000000000000000000',
        });

        expect(
          getValidationErrors(state as never).isDestAssetRequireActivate,
        ).toBe(false);
        expect(requireActivateSpy).not.toHaveBeenCalled();
      });

      it('checks trustline for the destination account, not the selected account', () => {
        const OTHER_STELLAR_ACCOUNT = {
          ...MOCK_ACCOUNT_STELLAR_PUBNET,
          id: 'other-stellar-account-id',
          address: 'GBOTHERSTELLARACCOUNT00000000000000000000000000000000000',
        };

        const requireActivateSpy = jest
          .spyOn(stellarAssetsSelectors, 'getIsAssetRequireActivate')
          .mockReturnValue(true);

        const state = createBridgeMockStore({
          bridgeSliceOverrides: {
            fromToken: toBridgeToken(
              getNativeAssetForChainId(CHAIN_IDS.MAINNET),
            ),
            toToken: stellarUsdcToken,
          },
          bridgeStateOverrides: {
            quoteRequest: {
              destWalletAddress: OTHER_STELLAR_ACCOUNT.address,
            },
          },
          metamaskStateOverrides: {
            internalAccounts: {
              selectedAccount: MOCK_ACCOUNT_STELLAR_PUBNET.id,
              accounts: {
                [MOCK_ACCOUNT_STELLAR_PUBNET.id]: MOCK_ACCOUNT_STELLAR_PUBNET,
                [OTHER_STELLAR_ACCOUNT.id]: OTHER_STELLAR_ACCOUNT,
              },
            },
          },
        });

        expect(
          getValidationErrors(state as never).isDestAssetRequireActivate,
        ).toBe(true);
        expect(requireActivateSpy).toHaveBeenCalledWith(
          expect.anything(),
          expect.objectContaining({
            accountId: OTHER_STELLAR_ACCOUNT.id,
          }),
        );
        expect(requireActivateSpy).not.toHaveBeenCalledWith(
          expect.anything(),
          expect.objectContaining({
            accountId: MOCK_ACCOUNT_STELLAR_PUBNET.id,
          }),
        );
      });
    });

    it('returns isTxAlertPresent=true when a tx alert is set', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: { txAlert: { message: 'test alert' } },
      });
      expect(getValidationErrors(state).isTxAlertPresent).toBe(true);
    });

    it('returns isTxAlertLoading=true when txAlertStatus is loading', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: { txAlertStatus: RequestStatus.LOADING },
      });
      expect(getValidationErrors(state).isTxAlertLoading).toBe(true);
    });

    it('returns isNoQuotesAvailable=true when quoteStreamComplete.hasQuotes is false', () => {
      const state = createBridgeMockStore({
        bridgeStateOverrides: {
          quotes: [],
          quoteStreamComplete: { hasQuotes: false, quoteCount: 0 },
        },
      });
      expect(getValidationErrors(state).isNoQuotesAvailable).toBe(true);
    });

    it('returns isStockMarketClosed=true when dest stock market is closed', () => {
      const now = Date.now();
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {},
          rwaTokensEnabled: true,
        } as never,
        bridgeSliceOverrides: {
          toToken: toBridgeToken({
            decimals: 18,
            assetId: 'eip155:1/erc20:0xstock',
            symbol: 'AAPL',
            name: 'Apple',
            rwaData: {
              instrumentType: 'stock',
              market: {
                nextOpen: new Date(now + 100000).toISOString(),
                nextClose: new Date(now + 200000).toISOString(),
              },
            },
          }),
        },
      });
      const result = getValidationErrors(state as never, now);
      expect(result.isStockMarketClosed).toBe(true);
      expect(result.isInOffHoursTrading).toBe(false);
    });

    it('returns isInOffHoursTrading=true when dest stock is in off-hours', () => {
      const now = Date.now();
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {},
          rwaTokensEnabled: true,
        } as never,
        bridgeSliceOverrides: {
          toToken: toBridgeToken({
            decimals: 18,
            assetId: 'eip155:1/erc20:0xstock',
            symbol: 'AAPL',
            name: 'Apple',
            rwaData: {
              instrumentType: 'stock',
              market: {
                nextOpen: new Date(now + 100000).toISOString(),
                nextClose: new Date(now + 200000).toISOString(),
              },
              offhours: {
                nextOpen: new Date(now - 50000).toISOString(),
                nextClose: new Date(now + 50000).toISOString(),
              },
            },
          }),
        },
      });
      const result = getValidationErrors(state as never, now);
      expect(result.isInOffHoursTrading).toBe(true);
      expect(result.isStockMarketClosed).toBe(false);
    });
  });

  describe('computeQuoteValidationErrors', () => {
    const solAsset = getNativeAssetForChainId(ChainId.SOLANA);
    const fromToken = toBridgeToken(solAsset);
    const LAMPORT_RESERVE = '890880';
    const solQuote = {
      chainId: formatChainIdToCaip(ChainId.SOLANA),
      quote: {
        src: {
          amount: '400000000',
          normalizedAmount: '0.4',
          asset: solAsset,
        },
        feeData: {
          network: [
            {
              amount: '5000',
              normalizedAmount: '0.000005',
              asset: solAsset,
            },
          ],
        },
      },
    } as unknown as QuoteResponse;

    const computeSolanaErrors = (
      nativeBalance: string,
      minimumBalanceForRentExemptionInLamports: string | null,
    ) =>
      computeQuoteValidationErrors(solQuote, {
        priceImpactThresholds: { warning: 0.05, error: 0.25 },
        isHardwareWalletAccount: false,
        minimumBalanceForRentExemptionInLamports,
        fromToken,
        fromTokenInputValue: '0.4',
        validatedSrcAmount: '0.4',
        nativeBalance,
        fromTokenBalance: nativeBalance,
        balances: { [solAsset.assetId]: nativeBalance },
      });

    it('includes Solana rent-exemption in the post-quote gas check', () => {
      expect(
        computeSolanaErrors('0.4005', null).isInsufficientGasForQuote,
      ).toBe(false);
      expect(
        computeSolanaErrors('0.4005', LAMPORT_RESERVE)
          .isInsufficientGasForQuote,
      ).toBe(true);
    });
  });

  describe('getIsDestSameAsActiveAccount', () => {
    const STELLAR_USDC_ASSET_ID =
      'stellar:pubnet/asset:USDC-GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN';

    const stellarUsdcToken = toBridgeToken({
      symbol: 'USDC',
      decimals: 7,
      assetId: STELLAR_USDC_ASSET_ID,
      name: 'USDC',
    });

    it('defaults to true when destWalletAddress is missing', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          toToken: stellarUsdcToken,
        },
      });

      expect(getIsDestSameAsActiveAccount(state as never)).toBe(true);
    });

    it('returns false when destWalletAddress is not the active dest-chain account', () => {
      const OTHER_STELLAR_ACCOUNT = {
        ...MOCK_ACCOUNT_STELLAR_PUBNET,
        id: 'other-stellar-account-id',
        address: 'GBOTHERSTELLARACCOUNT00000000000000000000000000000000000',
        metadata: {
          ...MOCK_ACCOUNT_STELLAR_PUBNET.metadata,
          name: 'Other Stellar',
        },
      };

      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          toToken: stellarUsdcToken,
        },
        bridgeStateOverrides: {
          quoteRequest: {
            destWalletAddress: OTHER_STELLAR_ACCOUNT.address,
          },
        },
        metamaskStateOverrides: {
          internalAccounts: {
            selectedAccount: MOCK_EVM_ACCOUNT.id,
            accounts: {
              [MOCK_ACCOUNT_STELLAR_PUBNET.id]: MOCK_ACCOUNT_STELLAR_PUBNET,
              [OTHER_STELLAR_ACCOUNT.id]: OTHER_STELLAR_ACCOUNT,
            },
          },
        },
      });

      expect(getIsDestSameAsActiveAccount(state as never)).toBe(false);
      expect(getDestAccountDisplayName(state as never)).toBe('Other Stellar');
    });
  });

  describe('getFromTokenBalance', () => {
    it('returns the balance of a Solana token', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            chainRanking: [{ chainId: MultichainNetworks.SOLANA }],
          },
        },
        metamaskStateOverrides: {
          internalAccounts: {
            selectedAccount: MOCK_SOLANA_ACCOUNT.id,
          },
          ...solNativeUnifiedState('2'),
        },
      });

      const result = getFromTokenBalance(state);
      expect(result).toBe('2');
    });

    it('returns the balance of an EVM fromToken token', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          fromToken: {
            address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
            decimals: 6,
            chainId: toEvmCaipChainId(CHAIN_IDS.MAINNET),
          },
          fromTokenBalance: '2000000',
        },
      });
      const result = getFromTokenBalance(state);
      expect(result).toBe('2');
    });
  });

  describe('getFromBalances', () => {
    it('overlays from-token and native amounts onto assetsBalance', () => {
      const native = getNativeAssetForChainId(CHAIN_IDS.MAINNET);
      const fromToken = toBridgeToken({
        ...native,
        assetId: toAssetId(
          '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
          'eip155:1',
        ) as CaipAssetType,
        symbol: 'USDC',
        name: 'USD Coin',
        decimals: 6,
      });

      expect(
        getFromBalances.resultFunc('1.5', '2.5', fromToken, {
          [native.assetId]: { amount: '0.1' },
          [fromToken.assetId]: { amount: '0.2' },
          'eip155:1/erc20:0xabc': { amount: '10' },
        }),
      ).toStrictEqual({
        [native.assetId]: '1.5',
        [fromToken.assetId]: '2.5',
        'eip155:1/erc20:0xabc': '10',
      });
    });

    it('overlays native last when fromToken is the native asset', () => {
      const native = getNativeAssetForChainId(CHAIN_IDS.MAINNET);
      const fromToken = toBridgeToken(native);

      expect(
        getFromBalances.resultFunc('1', '2', fromToken, {
          [native.assetId]: { amount: '0.1' },
        }),
      ).toStrictEqual({
        [native.assetId]: '1',
      });
    });

    it('falls back to assetsBalance or 0 when overlay balances are missing', () => {
      const native = getNativeAssetForChainId(CHAIN_IDS.MAINNET);
      const fromToken = toBridgeToken(native);

      expect(
        getFromBalances.resultFunc(null, null, fromToken, {
          [native.assetId]: { amount: '9' },
        }),
      ).toStrictEqual({
        [native.assetId]: '9',
      });

      expect(
        getFromBalances.resultFunc(null, null, fromToken, {}),
      ).toStrictEqual({
        [native.assetId]: '0',
      });
    });

    it('includes Tron bandwidth from assetsBalance', () => {
      const tronAsset = getNativeAssetForChainId(ChainId.TRON);
      const bandwidthAsset = getTronBandwidthAsset();
      const state = createTronBandwidthFeeState({ bandwidthBalance: '300' });

      expect(getFromBalances(state)).toStrictEqual({
        [tronAsset.assetId]: '100',
        [bandwidthAsset.assetId]: '300',
      });
    });

    it('includes Tron energy and bandwidth from native balance metadata', () => {
      const tronAsset = getNativeAssetForChainId(ChainId.TRON);
      const bandwidthAsset = getTronBandwidthAsset();
      const fromToken = toBridgeToken(tronAsset);
      const chainId = tronAsset.assetId.slice(
        0,
        tronAsset.assetId.lastIndexOf('/'),
      );

      expect(
        getFromBalances.resultFunc('100', '100', fromToken, {
          [tronAsset.assetId]: {
            amount: '9',
            metadata: {
              bandwidth: { available: '300', limit: '600' },
              energy: { available: '50', limit: '100' },
            },
          },
        }),
      ).toStrictEqual({
        [tronAsset.assetId]: '100',
        [bandwidthAsset.assetId]: '300',
        [`${chainId}/${TRON_SPECIAL_ASSET_CAIP_TYPES.ENERGY}`]: '50',
      });
    });

    it('prefers Tron resource amounts from metadata over special-asset balances', () => {
      const tronAsset = getNativeAssetForChainId(ChainId.TRON);
      const bandwidthAsset = getTronBandwidthAsset();
      const fromToken = toBridgeToken(tronAsset);

      expect(
        getFromBalances.resultFunc('100', '100', fromToken, {
          [tronAsset.assetId]: {
            amount: '9',
            metadata: {
              bandwidth: { available: '300', limit: '600' },
            },
          },
          [bandwidthAsset.assetId]: { amount: '50' },
        }),
      ).toStrictEqual({
        [tronAsset.assetId]: '100',
        [bandwidthAsset.assetId]: '300',
      });
    });
  });

  describe('getFromAccount', () => {
    it('returns the selected Solana account', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            chainRanking: [{ chainId: MultichainNetworks.SOLANA }],
          },
        },
        metamaskStateOverrides: {
          internalAccounts: {
            selectedAccount: MOCK_SOLANA_ACCOUNT.id,
          },
          ...solNativeUnifiedState('2'),
        },
      });

      const result = getFromAccount(state);
      expect(result).toMatchObject({
        id: MOCK_SOLANA_ACCOUNT.id,
        type: SolAccountType.DataAccount,
        address: MOCK_SOLANA_ACCOUNT.address,
      });
    });

    it('returns the selected EVM account', () => {
      const state = createBridgeMockStore({});
      const result = getFromAccount(state);
      expect(result).toStrictEqual(
        expect.objectContaining({
          id: MOCK_EVM_ACCOUNT.id,
          address: MOCK_EVM_ACCOUNT.address,
        }),
      );
    });

    it('returns the selected internal account if accountGroup does not have account for scope', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            chains: {
              [CHAIN_IDS.MAINNET]: {
                isActiveSrc: true,
                isActiveDest: true,
              },
              [ChainId.SOLANA]: {
                isActiveSrc: true,
                isActiveDest: true,
              },
            },
            chainRanking: [
              { chainId: MultichainNetworks.SOLANA },
              { chainId: formatChainIdToCaip(ChainId.ETH) },
            ],
          },
        },
        bridgeSliceOverrides: {
          fromToken: toBridgeToken(getNativeAssetForChainId(ChainId.ETH)),
        },
        metamaskStateOverrides: {
          internalAccounts: {
            selectedAccount: MOCK_EVM_ACCOUNT.id,
          },
          // This account group only has 1 Solana account
          selectedAccountGroup: 'entropy:01K2FF18CTTXJYD34R78X4N1N1/2',
        },
      });

      expect(getFromChain(state)).toStrictEqual(
        expect.objectContaining({
          chainId: 'eip155:1',
        }),
      );
      const result = getFromAccount(state);
      expect(result).toMatchObject({
        address: MOCK_EVM_ACCOUNT.address,
        id: MOCK_EVM_ACCOUNT.id,
        type: 'eip155:eoa',
      });
    });
  });

  describe('getFromTokenConversionRate', () => {
    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('returns default exchange rates when fromChain or fromToken is missing', () => {
      const state = createBridgeMockStore({
        metamaskStateOverrides: {
          assetsPrice: {},
          currencyRates: {},
          marketData: {},
        },
        bridgeSliceOverrides: {
          fromTokenExchangeRate: 1.0,
        },
      });

      const result = getFromTokenConversionRate(state);
      expect(result).toStrictEqual({
        valueInCurrency: null,
        usd: null,
      });
    });

    it('handles EVM tokens correctly', () => {
      const state = createBridgeMockStore({
        metamaskStateOverrides: {
          assetsInfo: {
            [ETH_NATIVE]: {
              type: 'native',
              decimals: 18,
              symbol: 'ETH',
            },
            [USDC_MAINNET]: {
              type: 'erc20',
              decimals: 6,
              symbol: 'USDC',
              name: 'USD',
            },
          },
          assetsPrice: {
            [ETH_NATIVE]: fungibleAssetPrice(1500, 2000),
            // marketData price was in native ETH; assetsPrice stores fiat
            [USDC_MAINNET]: fungibleAssetPrice(1.2 * 1500, 1.2 * 2000),
          },
          ...mockNetworkState({ chainId: '0x1' }),
        },
        bridgeSliceOverrides: {
          fromToken: toBridgeToken({
            decimals: 6,
            symbol: 'USDC',
            name: 'USD',
            assetId: USDC_MAINNET,
          }),
        },
      });

      const result = getFromTokenConversionRate(state);
      expect(result).toStrictEqual({
        valueInCurrency: 1800,
        usd: 2400,
      });
    });

    it('handles native EVM tokens correctly', () => {
      const state = createBridgeMockStore({
        metamaskStateOverrides: {
          assetsInfo: {
            [ETH_NATIVE]: {
              type: 'native',
              decimals: 18,
              symbol: 'ETH',
            },
          },
          assetsPrice: {
            [ETH_NATIVE]: fungibleAssetPrice(2000, 2000),
          },
          ...mockNetworkState({ chainId: '0x1' }),
        },
        bridgeSliceOverrides: {
          fromToken: toBridgeToken(getNativeAssetForChainId(1)),
        },
      });

      const result = getFromTokenConversionRate(state);
      expect(result).toStrictEqual({
        valueInCurrency: 2000,
        usd: 2000,
      });
    });

    it('handles Solana tokens correctly', () => {
      const solNativeAssetId = getNativeAssetForChainId(
        MultichainNetworks.SOLANA,
      )?.assetId as string;
      const state = createBridgeMockStore({
        metamaskStateOverrides: {
          internalAccounts: {
            selectedAccount: 'account-1',
            accounts: {
              'account-1': {
                address: '8jKM7u4xsyvDpnqL5DQMVrh8AXxZKJPKJw5QsM7KEF8K',
                type: SolAccountType.DataAccount,
                scopes: [SolScope.Mainnet],
              },
            },
          },
          selectedMultichainNetworkChainId: formatChainIdToCaip(ChainId.SOLANA),
          assetsInfo: {
            [solNativeAssetId]: {
              type: 'native',
              symbol: 'SOL',
              decimals: 9,
              name: 'Solana',
            },
            [SOL_USDC]: {
              type: 'spl',
              symbol: 'USDC',
              decimals: 6,
              name: 'USD',
            },
          },
          assetsPrice: {
            [solNativeAssetId]: fungibleAssetPrice(1.99, 1.4),
            [SOL_USDC]: fungibleAssetPrice(2.1),
          },
        },
        bridgeSliceOverrides: {
          fromTokenExchangeRate: 2.0,
          fromToken: toBridgeToken({
            decimals: 6,
            assetId: SOL_USDC,
            symbol: 'USDC',
            name: 'USD',
          }),
        },
        featureFlagOverrides: {
          bridgeConfig: {
            chainRanking: [{ chainId: formatChainIdToCaip(ChainId.SOLANA) }],
          },
        },
      });

      const result = getFromTokenConversionRate(state);
      expect(result).toStrictEqual({
        usd: 1.4070351758793969,
        valueInCurrency: 2,
      });
    });

    it('handles Solana native tokens correctly', () => {
      const solNativeAssetId = getNativeAssetForChainId(
        MultichainNetworks.SOLANA,
      )?.assetId as string;
      const state = createBridgeMockStore({
        metamaskStateOverrides: {
          internalAccounts: {
            selectedAccount: 'account-1',
            accounts: {
              'account-1': {
                address: '8jKM7u4xsyvDpnqL5DQMVrh8AXxZKJPKJw5QsM7KEF8K',
                type: SolAccountType.DataAccount,
                scopes: [SolScope.Mainnet],
              },
            },
          },
          ...mockNetworkState({ chainId: '0x1' }),
          assetsInfo: {
            [solNativeAssetId]: {
              type: 'native',
              symbol: 'SOL',
              decimals: 9,
              name: 'Solana',
            },
          },
          assetsPrice: {
            [solNativeAssetId]: fungibleAssetPrice(1.55, 1.4),
          },
        },
        bridgeSliceOverrides: {
          fromTokenExchangeRate: 1.5,
          fromToken: toBridgeToken(getNativeAssetForChainId(ChainId.SOLANA)),
        },
        featureFlagOverrides: {
          bridgeConfig: {
            chainRanking: [{ chainId: formatChainIdToCaip(ChainId.SOLANA) }],
          },
        },
      });

      const result = getFromTokenConversionRate(state);
      expect(result).toStrictEqual({
        usd: 1.354838709677419,
        valueInCurrency: 1.5,
      });
    });
  });

  describe('getSlippage', () => {
    it('returns slippage from bridge state', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: { slippage: 0.5 },
      });
      expect(getSlippage(state)).toBe(0.5);
    });
  });

  describe('getQuoteRequest', () => {
    it('returns quoteRequest from metamask state', () => {
      const state = createBridgeMockStore({
        bridgeStateOverrides: {
          quoteRequest: {
            srcChainId: ChainId.ETH,
            destChainId: ChainId.SOLANA,
            srcTokenAddress: zeroAddress(),
            destTokenAddress: zeroAddress(),
          },
        },
      });
      const result = getQuoteRequest(state);
      expect(result).toStrictEqual(
        expect.objectContaining({
          srcChainId: ChainId.ETH,
          destChainId: ChainId.SOLANA,
        }),
      );
    });
  });

  describe('getBridgeSortOrder', () => {
    it('returns sortOrder from bridge state', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: { sortOrder: SortOrder.ETA_ASC },
      });
      expect(getBridgeSortOrder(state)).toBe(SortOrder.ETA_ASC);
    });

    it('returns default sort order', () => {
      const state = createBridgeMockStore({});
      expect(getBridgeSortOrder(state)).toBe('cost_ascending');
    });
  });

  describe('getTxAlerts', () => {
    it('returns txAlert from bridge state', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: { txAlert: { message: 'test alert' } },
      });
      expect(getTxAlerts(state)).toStrictEqual({
        message: 'test alert',
      });
    });

    it('returns undefined when no txAlert', () => {
      const state = createBridgeMockStore({});
      expect(getTxAlerts(state)).toBeUndefined();
    });
  });

  describe('getWasTxDeclined', () => {
    it('returns true when tx was declined', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: { wasTxDeclined: true },
      });
      expect(getWasTxDeclined(state)).toBe(true);
    });

    it('returns false when tx was not declined', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: { wasTxDeclined: false },
      });
      expect(getWasTxDeclined(state)).toBe(false);
    });
  });

  describe('getPriceImpactThresholds', () => {
    it('returns thresholds from feature flags', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {},
        },
      });
      const result = getPriceImpactThresholds(state);
      expect(result).toStrictEqual(
        expect.objectContaining({
          warning: 0.055,
          error: 0.251,
          gasless: 0.055,
          normal: 0.055,
        }),
      );
    });

    it('includes warning and error thresholds from config', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {},
        },
      });
      const result = getPriceImpactThresholds(state);
      expect(result).toHaveProperty('warning');
      expect(result).toHaveProperty('error');
      expect(typeof result.warning).toBe('number');
      expect(typeof result.error).toBe('number');
      expect(result.error).toBeGreaterThan(result.warning);
    });
  });

  describe('getTopAssetsFromFeatureFlags', () => {
    it('returns undefined when chainId is not provided', () => {
      const state = createBridgeMockStore({});
      expect(getTopAssetsFromFeatureFlags(state, undefined)).toBeUndefined();
    });

    it('returns topAssets for a given chainId', () => {
      const topAssets = ['asset1', 'asset2'];
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            chains: {
              'eip155:1': {
                isActiveSrc: true,
                isActiveDest: true,
                topAssets,
              },
            },
          },
        },
      });
      const result = getTopAssetsFromFeatureFlags(state, 'eip155:1');
      expect(result).toStrictEqual(topAssets);
    });

    it('returns undefined for a chain without topAssets', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            chains: {
              'eip155:1': {
                isActiveSrc: true,
                isActiveDest: true,
              },
            },
          },
        },
      });
      const result = getTopAssetsFromFeatureFlags(state, 'eip155:1');
      expect(result).toBeUndefined();
    });
  });

  describe('getBip44DefaultPairsConfig', () => {
    it('returns bip44DefaultPairs from feature flags', () => {
      const state = createBridgeMockStore({});
      const result = getBip44DefaultPairsConfig(state);
      expect(result).toStrictEqual(
        expect.objectContaining({
          bip122: expect.any(Object),
          eip155: expect.any(Object),
          solana: expect.any(Object),
        }),
      );
    });
  });

  describe('getQuoteRefreshRate', () => {
    it('returns chain-specific refresh rate when available', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            refreshRate: 5000,
            chains: {
              'eip155:1': {
                isActiveSrc: true,
                isActiveDest: true,
                refreshRate: 10000,
              },
            },
          },
        },
      });
      const result = getQuoteRefreshRate(state);
      expect(result).toBe(10000);
    });

    it('returns default refresh rate when chain-specific rate is not available', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            refreshRate: 7000,
          },
        },
      });
      const result = getQuoteRefreshRate(state);
      expect(result).toBe(7000);
    });
  });

  describe('selectNoFeeAssets', () => {
    it('returns empty array when no chainId is provided', () => {
      const state = createBridgeMockStore({});
      expect(selectNoFeeAssets(state, undefined)).toStrictEqual([]);
    });

    it('returns noFeeAssets for a given chainId', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            chains: {
              'eip155:1': {
                isActiveSrc: true,
                isActiveDest: true,
                noFeeAssets: ['asset1', 'asset2'],
              },
            },
          },
        },
      });
      const result = selectNoFeeAssets(state, 'eip155:1');
      expect(result).toStrictEqual(['asset1', 'asset2']);
    });

    it('returns empty array when chain has no noFeeAssets', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            chains: {
              'eip155:1': {
                isActiveSrc: true,
                isActiveDest: true,
              },
            },
          },
        },
      });
      const result = selectNoFeeAssets(state, 'eip155:1');
      expect(result).toStrictEqual([]);
    });
  });

  describe('getLastSelectedChainId', () => {
    it('returns top chain from ranking when multiple networks are enabled', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            chainRanking: [
              { chainId: formatChainIdToCaip(ChainId.ETH) },
              { chainId: formatChainIdToCaip(ChainId.LINEA) },
            ],
          },
        },
      });
      const result = getLastSelectedChainId(state);
      expect(result).toBe('eip155:1');
    });
  });

  describe('getIsToOrFromNonEvm', () => {
    it('returns true when from is EVM and to is Solana', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            chainRanking: [
              { chainId: formatChainIdToCaip(ChainId.ETH) },
              { chainId: MultichainNetworks.SOLANA },
            ],
          },
        },
        bridgeSliceOverrides: {
          fromToken: toBridgeToken(getNativeAssetForChainId(ChainId.ETH)),
          toToken: toBridgeToken(getNativeAssetForChainId(ChainId.SOLANA)),
        },
      });
      const result = getIsToOrFromNonEvm(state);
      expect(result).toBe(true);
    });

    it('returns false when both are EVM', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            chainRanking: [
              { chainId: formatChainIdToCaip(ChainId.ETH) },
              { chainId: formatChainIdToCaip(ChainId.LINEA) },
            ],
          },
        },
        bridgeSliceOverrides: {
          fromToken: toBridgeToken(getNativeAssetForChainId(ChainId.ETH)),
          toToken: toBridgeToken(getNativeAssetForChainId('0xe708')),
        },
      });
      const result = getIsToOrFromNonEvm(state);
      expect(result).toBe(false);
    });

    it('returns false when toChain is not set', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            chainRanking: [],
          },
        },
        bridgeSliceOverrides: {
          fromToken: toBridgeToken(getNativeAssetForChainId(ChainId.ETH)),
          toToken: null,
        },
      });
      const result = getIsToOrFromNonEvm(state);
      expect(result).toBe(false);
    });
  });

  describe('getIsSolanaSwap', () => {
    it('returns true when both from and to are Solana', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            chainRanking: [{ chainId: MultichainNetworks.SOLANA }],
          },
        },
        bridgeSliceOverrides: {
          fromToken: toBridgeToken(getNativeAssetForChainId(ChainId.SOLANA)),
          toToken: toBridgeToken({
            decimals: 6,
            assetId:
              'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
            symbol: 'USDC',
            name: 'USD Coin',
          }),
        },
        metamaskStateOverrides: {
          internalAccounts: {
            selectedAccount: MOCK_SOLANA_ACCOUNT.id,
          },
          ...solNativeUnifiedState('2'),
        },
      });
      const result = getIsSolanaSwap(state);
      expect(result).toBe(true);
    });

    it('returns false when from is Solana and to is EVM', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            chainRanking: [
              { chainId: MultichainNetworks.SOLANA },
              { chainId: formatChainIdToCaip(ChainId.ETH) },
            ],
          },
        },
        bridgeSliceOverrides: {
          fromToken: toBridgeToken(getNativeAssetForChainId(ChainId.SOLANA)),
          toToken: toBridgeToken(getNativeAssetForChainId(ChainId.ETH)),
        },
        metamaskStateOverrides: {
          internalAccounts: {
            selectedAccount: MOCK_SOLANA_ACCOUNT.id,
          },
          ...solNativeUnifiedState('2'),
        },
      });
      const result = getIsSolanaSwap(state);
      expect(result).toBe(false);
    });

    it('returns false when both are EVM chains', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            chainRanking: [
              { chainId: formatChainIdToCaip(ChainId.ETH) },
              { chainId: formatChainIdToCaip(ChainId.LINEA) },
            ],
          },
        },
        bridgeSliceOverrides: {
          fromToken: toBridgeToken(getNativeAssetForChainId(ChainId.ETH)),
          toToken: toBridgeToken(getNativeAssetForChainId('0xe708')),
        },
      });
      const result = getIsSolanaSwap(state);
      expect(result).toBe(false);
    });
  });

  describe('getIsRWASwap', () => {
    const mockRWAToken = () =>
      toBridgeToken({
        decimals: 18,
        assetId: 'eip155:1/erc20:0xstock',
        symbol: 'AAPL',
        name: 'Apple',
        rwaData: {
          instrumentType: 'stock',
          market: {
            nextOpen: new Date(Date.now() + 100_000).toISOString(),
            nextClose: new Date(Date.now() + 200_000).toISOString(),
          },
        },
      });

    it('returns false when feature flag is disabled regardless of token rwaData', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {},
          rwaTokensEnabled: false,
        } as never,
        bridgeSliceOverrides: { fromToken: mockRWAToken() },
      });
      const result = getIsRWASwap(state as never);
      expect(result).toBe(false);
    });

    it('returns false when feature flag is enabled but neither token has rwaData', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {},
          rwaTokensEnabled: true,
        } as never,
        bridgeSliceOverrides: {
          fromToken: toBridgeToken(getNativeAssetForChainId(ChainId.ETH)),
          toToken: toBridgeToken(getNativeAssetForChainId(ChainId.ETH)),
        },
      });
      const result = getIsRWASwap(state as never);
      expect(result).toBe(false);
    });

    it('returns true when feature flag is enabled and fromToken is an RWA token', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {},
          rwaTokensEnabled: true,
        } as never,
        bridgeSliceOverrides: {
          fromToken: mockRWAToken(),
          toToken: toBridgeToken(getNativeAssetForChainId(ChainId.ETH)),
        },
      });
      const result = getIsRWASwap(state as never);
      expect(result).toBe(true);
    });

    it('returns true when feature flag is enabled and toToken is an RWA token', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {},
          rwaTokensEnabled: true,
        } as never,
        bridgeSliceOverrides: {
          fromToken: toBridgeToken(getNativeAssetForChainId(ChainId.ETH)),
          toToken: mockRWAToken(),
        },
      });
      const result = getIsRWASwap(state as never);
      expect(result).toBe(true);
    });

    it('returns false when tokens are on different chains even if one is an RWA token', () => {
      const crossChainRWAToken = toBridgeToken({
        decimals: 18,
        assetId: 'eip155:56/erc20:0xstock',
        symbol: 'AAPL',
        name: 'Apple',
        rwaData: {
          instrumentType: 'stock',
          market: {
            nextOpen: new Date(Date.now() + 100_000).toISOString(),
            nextClose: new Date(Date.now() + 200_000).toISOString(),
          },
        },
      });
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {},
          rwaTokensEnabled: true,
        } as never,
        bridgeSliceOverrides: {
          fromToken: mockRWAToken(),
          toToken: crossChainRWAToken,
        },
      });
      const result = getIsRWASwap(state as never);
      expect(result).toBe(false);
    });

    it('returns true when both tokens are on the same chain but chainIds use different formats (hex vs CAIP)', () => {
      // fromToken uses hex chainId ('0x1'), toToken uses CAIP ('eip155:1').
      // Raw string comparison would treat these as different chains and return false,
      // but isCrossChain() normalises both to 'eip155:1' so they are the same chain.
      const hexChainRWAToken = toBridgeToken({
        decimals: 18,
        assetId: 'eip155:1/erc20:0xstock',
        symbol: 'AAPL',
        name: 'Apple',
        rwaData: {
          instrumentType: 'stock',
          market: {
            nextOpen: new Date(Date.now() + 100_000).toISOString(),
            nextClose: new Date(Date.now() + 200_000).toISOString(),
          },
        },
      });
      // Override chainId to hex after construction to simulate mixed-format input
      const hexChainRWATokenWithHexChainId = {
        ...hexChainRWAToken,
        chainId: '0x1' as never,
      };
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {},
          rwaTokensEnabled: true,
        } as never,
        bridgeSliceOverrides: {
          fromToken: hexChainRWATokenWithHexChainId,
          toToken: toBridgeToken(getNativeAssetForChainId(ChainId.ETH)),
        },
      });
      const result = getIsRWASwap(state as never);
      expect(result).toBe(true);
    });
  });

  describe('getIsStxEnabled', () => {
    it('returns true when smart transactions are enabled for the from chain', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {},
          smartTransactionsNetworks: {
            [CHAIN_IDS.MAINNET]: {
              extensionActive: true,
            },
          },
        },
        metamaskStateOverrides: {
          ...mockNetworkState({
            id: 'network-configuration-id-1',
            chainId: CHAIN_IDS.MAINNET,
            rpcUrl: 'https://mainnet.infura.io/v3/',
          }),
          accounts: {
            '0x0dcd5d886577d5081b0c52e242ef29e70be3e7bc': {
              address: '0x0dcd5d886577d5081b0c52e242ef29e70be3e7bc',
              balance: '0x15f6f0b9d4f8d000',
            },
          },
          preferences: {
            smartTransactionsOptInStatus: true,
          },
          smartTransactionsState: {
            liveness: true,
            livenessByChainId: {
              '0x1': true,
            },
          },
        },
      });
      const result = getIsStxEnabled(state);
      expect(result).toBe(true);
    });

    it('returns false when from chain is non-EVM', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            chainRanking: [{ chainId: MultichainNetworks.SOLANA }],
          },
        },
        metamaskStateOverrides: {
          internalAccounts: {
            selectedAccount: MOCK_SOLANA_ACCOUNT.id,
          },
          ...solNativeUnifiedState('2'),
          preferences: {
            smartTransactionsOptInStatus: true,
          },
        },
      });
      const result = getIsStxEnabled(state);
      expect(result).toBe(false);
    });
  });

  describe('getAccountGroupNameByInternalAccount', () => {
    it('returns group name for an account in a group', () => {
      const state = createBridgeMockStore({});
      const result = getAccountGroupNameByInternalAccount(
        state as never,
        MOCK_EVM_ACCOUNT as never,
      );
      expect(result).toBe('Account 1');
    });

    it('returns null when account is null', () => {
      const state = createBridgeMockStore({});
      const result = getAccountGroupNameByInternalAccount(state as never, null);
      expect(result).toBeNull();
    });

    it('returns account name when account is not found in any group', () => {
      const state = createBridgeMockStore({});
      const unknownAccount = {
        id: 'unknown-id',
        metadata: { name: 'Fallback Name' },
      };
      const result = getAccountGroupNameByInternalAccount(
        state as never,
        unknownAccount as never,
      );
      expect(result).toBe('Fallback Name');
    });
  });

  describe('getToAccounts', () => {
    it('returns accounts for the toChain', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            chainRanking: [{ chainId: formatChainIdToCaip(ChainId.ETH) }],
          },
        },
        bridgeSliceOverrides: {
          toToken: toBridgeToken(getNativeAssetForChainId(ChainId.ETH)),
        },
      });
      const result = getToAccounts(state);
      expect(result.length).toBeGreaterThan(0);
      expect(result[0]).toStrictEqual(
        expect.objectContaining({
          address: expect.any(String),
          isExternal: false,
        }),
      );
    });

    it('returns empty array when toChainId is not set', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {
            chainRanking: [],
          },
        },
        bridgeSliceOverrides: {
          toToken: null,
        },
      });
      const result = getToAccounts(state);
      expect(result).toStrictEqual(
        expect.arrayContaining([
          expect.objectContaining({
            isExternal: false,
          }),
        ]),
      );
    });
  });

  describe('getHardwareWalletName', () => {
    it('returns Ledger for ledger hardware wallet', () => {
      const state = createBridgeMockStore({
        metamaskStateOverrides: {
          internalAccounts: {
            selectedAccount: MOCK_LEDGER_ACCOUNT.id,
          },
        },
      });
      const result = getHardwareWalletName(state);
      expect(result).toBe('Ledger');
    });

    it('returns undefined for non-hardware wallet', () => {
      const state = createBridgeMockStore({});
      const result = getHardwareWalletName(state);
      expect(result).toBeUndefined();
    });
  });

  describe('getFromTokenBalanceInUsd', () => {
    it('returns USD value of from token balance', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          fromToken: toBridgeToken(getNativeAssetForChainId(ChainId.ETH)),
          fromTokenBalance: '1000000000000000000',
        },
        metamaskStateOverrides: {
          assetsInfo: {
            [ETH_NATIVE]: {
              type: 'native',
              decimals: 18,
              symbol: 'ETH',
            },
          },
          assetsPrice: {
            [ETH_NATIVE]: fungibleAssetPrice(2000, 2000),
          },
        },
      });
      const result = getFromTokenBalanceInUsd(state);
      expect(result).toBe(2000);
    });

    it('returns 0 when balance is null', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          fromToken: toBridgeToken(getNativeAssetForChainId(ChainId.ETH)),
          fromTokenBalance: null,
        },
        metamaskStateOverrides: {
          assetsPrice: {},
          currencyRates: {},
          marketData: {},
        },
      });
      const result = getFromTokenBalanceInUsd(state);
      expect(result).toBe(0);
    });
  });

  describe('getFromAmountInCurrency', () => {
    it('returns currency value when conversion rate is available', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          fromToken: toBridgeToken(getNativeAssetForChainId(ChainId.ETH)),
          fromTokenInputValue: '1',
        },
        metamaskStateOverrides: {
          assetsInfo: {
            [ETH_NATIVE]: {
              type: 'native',
              decimals: 18,
              symbol: 'ETH',
            },
          },
          assetsPrice: {
            [ETH_NATIVE]: fungibleAssetPrice(2000, 2000),
          },
        },
      });
      const result = getFromAmountInCurrency(state);
      expect(result.valueInCurrency.toNumber()).toBe(2000);
      expect(result.usd.toNumber()).toBe(2000);
    });

    it('returns zero when no conversion rate is available', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          fromToken: toBridgeToken(getNativeAssetForChainId(ChainId.ETH)),
          fromTokenInputValue: '1',
        },
        metamaskStateOverrides: {
          assetsPrice: {},
          currencyRates: {},
          marketData: {},
        },
      });
      const result = getFromAmountInCurrency(state);
      expect(result.valueInCurrency.toNumber()).toBe(0);
      expect(result.usd.toNumber()).toBe(0);
    });

    it('returns zero when no input value', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          fromToken: toBridgeToken(getNativeAssetForChainId(ChainId.ETH)),
          fromTokenInputValue: null,
        },
      });
      const result = getFromAmountInCurrency(state);
      expect(result.valueInCurrency.toNumber()).toBe(0);
    });
  });

  describe('getValidatedFromValue', () => {
    it('returns validated value for a token with decimals', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          fromToken: toBridgeToken(getNativeAssetForChainId(ChainId.ETH)),
          fromTokenInputValue: '1.5',
        },
      });
      const result = getValidatedFromValue(state);
      expect(result).toBe('1500000000000000000');
    });

    it('returns undefined when no input value', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          fromTokenInputValue: null,
        },
      });
      const result = getValidatedFromValue(state);
      expect(result).toBeUndefined();
    });

    it('handles small decimal values', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          fromToken: {
            decimals: 6,
            address: '0x123',
            chainId: 'eip155:1',
            assetId: 'eip155:1/erc20:0x123',
          },
          fromTokenInputValue: '0.001',
        },
      });
      const result = getValidatedFromValue(state);
      expect(result).toBe('1000');
    });
  });

  describe('getPriceImpact', () => {
    it('returns price impact as a number', () => {
      const state = createBridgeMockStore({
        bridgeStateOverrides: {
          quotes: mockBridgeQuotesNativeErc20.map((quote) => ({
            ...quote,
            quote: {
              ...quote.quote,
              priceData: {
                ...quote.quote.priceData,
                priceImpact: {
                  ...(quote.quote.priceData?.priceImpact ?? {}),
                  amount: '0.15',
                },
              },
            },
          })),
        },
      });
      const result = getPriceImpact(state);
      expect(result).toBe(0.15);
    });

    it('returns null when no active quote', () => {
      const state = createBridgeMockStore({
        bridgeStateOverrides: { quotes: [] },
      });
      const result = getPriceImpact(state);
      expect(result).toBeNull();
    });

    it('returns null when priceImpact is NaN', () => {
      const state = createBridgeMockStore({
        bridgeStateOverrides: {
          quotes: mockBridgeQuotesNativeErc20.map((quote) => ({
            ...quote,
            quote: {
              ...quote.quote,
              priceData: { ...quote.quote.priceData, priceImpact: undefined },
            },
          })),
        },
      });
      const result = getPriceImpact(state);
      expect(result).toBeNull();
    });
  });

  describe('getIsStockMarketClosed', () => {
    it('returns false when RWA is not enabled', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {},
        },
      });
      const result = getIsStockMarketClosed(state, Date.now());
      expect(result).toBe(false);
    });

    it('returns false when tokens have no rwaData', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {},
          rwaTokensEnabled: true,
        } as never,
      });
      const result = getIsStockMarketClosed(state, Date.now());
      expect(result).toBe(false);
    });

    it('returns true when stock RWA token market is closed', () => {
      const now = Date.now();
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {},
          rwaTokensEnabled: true,
        } as never,
        bridgeSliceOverrides: {
          fromToken: toBridgeToken({
            decimals: 18,
            assetId: 'eip155:1/erc20:0xstock',
            symbol: 'AAPL',
            name: 'Apple',
            rwaData: {
              instrumentType: 'stock',
              market: {
                nextOpen: new Date(now + 100000).toISOString(),
                nextClose: new Date(now + 200000).toISOString(),
              },
            },
          }),
        },
      });
      const result = getIsStockMarketClosed(state, now);
      expect(result).toBe(true);
    });

    it('returns false when regular market is closed but off-hours trading is open', () => {
      const now = Date.now();
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {},
          rwaTokensEnabled: true,
        } as never,
        bridgeSliceOverrides: {
          fromToken: toBridgeToken({
            decimals: 18,
            assetId: 'eip155:1/erc20:0xstock',
            symbol: 'AAPL',
            name: 'Apple',
            rwaData: {
              instrumentType: 'stock',
              market: {
                nextOpen: new Date(now + 100000).toISOString(),
                nextClose: new Date(now + 200000).toISOString(),
              },
              offhours: {
                nextOpen: new Date(now - 50000).toISOString(),
                nextClose: new Date(now + 50000).toISOString(),
              },
            },
          }),
        },
      });
      expect(getIsStockMarketClosed(state as never, now)).toBe(false);
      expect(getIsInOffHoursTrading(state as never, now)).toBe(true);
    });
  });

  describe('getIsInOffHoursTrading', () => {
    it('returns false when RWA is not enabled', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {},
        },
      });
      const result = getIsInOffHoursTrading(state as never, Date.now());
      expect(result).toBe(false);
    });

    it('returns false when tokens have no rwaData', () => {
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {},
          rwaTokensEnabled: true,
        } as never,
      });
      const result = getIsInOffHoursTrading(state as never, Date.now());
      expect(result).toBe(false);
    });

    it('returns true when fromToken is a stock in off-hours window', () => {
      const now = Date.now();
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {},
          rwaTokensEnabled: true,
        } as never,
        bridgeSliceOverrides: {
          fromToken: toBridgeToken({
            decimals: 18,
            assetId: 'eip155:1/erc20:0xstock',
            symbol: 'AAPL',
            name: 'Apple',
            rwaData: {
              instrumentType: 'stock',
              market: {
                nextOpen: new Date(now + 100000).toISOString(),
                nextClose: new Date(now + 200000).toISOString(),
              },
              offhours: {
                nextOpen: new Date(now - 50000).toISOString(),
                nextClose: new Date(now + 50000).toISOString(),
              },
            },
          }),
        },
      });
      const result = getIsInOffHoursTrading(state as never, now);
      expect(result).toBe(true);
    });

    it('returns false when stock token has no offhours data', () => {
      const now = Date.now();
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {},
          rwaTokensEnabled: true,
        } as never,
        bridgeSliceOverrides: {
          fromToken: toBridgeToken({
            decimals: 18,
            assetId: 'eip155:1/erc20:0xstock',
            symbol: 'AAPL',
            name: 'Apple',
            rwaData: {
              instrumentType: 'stock',
              market: {
                nextOpen: new Date(now + 100000).toISOString(),
                nextClose: new Date(now + 200000).toISOString(),
              },
            },
          }),
        },
      });
      const result = getIsInOffHoursTrading(state as never, now);
      expect(result).toBe(false);
    });

    it('returns false when one stock leg is in off-hours and the other is fully closed', () => {
      const now = Date.now();
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {},
          rwaTokensEnabled: true,
        } as never,
        bridgeSliceOverrides: {
          fromToken: toBridgeToken({
            decimals: 18,
            assetId: 'eip155:1/erc20:0xstock-aapl',
            symbol: 'AAPL',
            name: 'Apple',
            rwaData: {
              instrumentType: 'stock',
              market: {
                nextOpen: new Date(now + 100000).toISOString(),
                nextClose: new Date(now + 200000).toISOString(),
              },
              offhours: {
                nextOpen: new Date(now - 50000).toISOString(),
                nextClose: new Date(now + 50000).toISOString(),
              },
            },
          }),
          toToken: toBridgeToken({
            decimals: 18,
            assetId: 'eip155:1/erc20:0xstock-tsla',
            symbol: 'TSLA',
            name: 'Tesla',
            rwaData: {
              instrumentType: 'stock',
              market: {
                nextOpen: new Date(now + 100000).toISOString(),
                nextClose: new Date(now + 200000).toISOString(),
              },
            },
          }),
        },
      });
      expect(getIsStockMarketClosed(state as never, now)).toBe(true);
      expect(getIsInOffHoursTrading(state as never, now)).toBe(false);
    });
  });

  describe('getWarningLabels', () => {
    it('returns empty array when no warnings', () => {
      const state = createBridgeMockStore({
        bridgeStateOverrides: { quotes: [] },
      });
      const result = getWarningLabels(state);
      expect(result).toStrictEqual([]);
    });

    it('returns no_quotes when no quotes are available', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          toToken: toBridgeToken(getNativeAssetForChainId('0x1')),
          fromTokenInputValue: '.000000000000001000',
        },
        bridgeStateOverrides: {
          quoteRequest: {
            srcTokenAmount: '1000',
            srcChainId: CHAIN_IDS.MAINNET,
            destChainId: CHAIN_IDS.MAINNET,
            srcTokenAddress: zeroAddress(),
            walletAddress: MOCK_EVM_ACCOUNT.address,
            destTokenAddress: '0xaca92e438df0b2401ff60da7e4337b687a2435da',
          },
          quotes: [],
          quotesLastFetched: Date.now(),
          quotesRefreshCount: 1,
        },
      });
      const result = getWarningLabels(state);
      expect(result).toContain('no_quotes');
    });

    it('returns insufficient_balance when balance is insufficient', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          toToken: toBridgeToken(getNativeAssetForChainId('0x1')),
          fromToken: {
            decimals: 6,
            address: zeroAddress(),
            chainId: formatChainIdToCaip(CHAIN_IDS.MAINNET),
            assetId: getNativeAssetForChainId(CHAIN_IDS.MAINNET).assetId,
          },
          fromTokenInputValue: '1000',
          fromTokenBalance: '990',
        },
        bridgeStateOverrides: {
          quotesLastFetched: Date.now(),
        },
      });
      const result = getWarningLabels(state);
      expect(result).toContain('insufficient_balance');
    });

    it('returns tx_alert when txAlert is present', () => {
      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          toToken: toBridgeToken(getNativeAssetForChainId('0x1')),
          fromToken: toBridgeToken(getNativeAssetForChainId(ChainId.ETH)),
          fromTokenInputValue: '0.001',
          txAlert: { message: 'test alert' },
        },
        bridgeStateOverrides: {
          quotes: [],
        },
      });
      const result = getWarningLabels(state);
      expect(result).toContain('tx_alert');
    });

    it('returns network_fee_unavailable when BTC network fee is unavailable', () => {
      const state = createBtcZeroNetworkFeeQuoteState();
      const result = getWarningLabels(state);

      expect(result).toContain('network_fee_unavailable');
    });

    it('returns network_fee_unavailable when Tron network fee is unavailable', () => {
      const state = createTronZeroNetworkFeeQuoteState();
      const result = getWarningLabels(state);

      expect(result).toContain('network_fee_unavailable');
    });

    it('returns insufficient_native_reserve when Bitcoin reserve would be depleted', () => {
      const state = createBtcBridgeState({
        fromTokenInputValue: '0.999995',
        fromNativeBalance: '1',
        srcTokenAmount: '99999500',
      });
      const result = getWarningLabels(state);

      expect(result).toContain('insufficient_native_reserve');
    });

    it('returns price_impact when price impact exceeds warning threshold', () => {
      const state = createBridgeMockStore({
        bridgeStateOverrides: {
          quotes: mockBridgeQuotesNativeErc20.map((quote) => ({
            ...quote,
            quote: {
              ...quote.quote,
              priceData: {
                ...quote.quote.priceData,
                priceImpact: {
                  ...(quote.quote.priceData?.priceImpact ?? {}),
                  amount: '0.07',
                },
              },
            },
          })),
          quoteRequest: {
            srcChainId: 10,
            srcTokenAddress: zeroAddress(),
            destChainId: '0x89',
            destTokenAddress: zeroAddress(),
          },
        },
      });
      const result = getWarningLabels(state);
      expect(result).toContain('price_impact');
    });

    it('returns dest_asset_require_activate when destination Stellar trustline is required', () => {
      jest
        .spyOn(stellarAssetsSelectors, 'getIsAssetRequireActivate')
        .mockReturnValue(true);

      const state = createBridgeMockStore({
        bridgeSliceOverrides: {
          fromToken: toBridgeToken(getNativeAssetForChainId(CHAIN_IDS.MAINNET)),
          toToken: toBridgeToken({
            symbol: 'USDC',
            decimals: 7,
            assetId:
              'stellar:pubnet/asset:USDC-GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN',
            name: 'USDC',
          }),
        },
        bridgeStateOverrides: {
          quoteRequest: {
            destWalletAddress: MOCK_ACCOUNT_STELLAR_PUBNET.address,
          },
        },
        metamaskStateOverrides: {
          internalAccounts: {
            accounts: {
              [MOCK_ACCOUNT_STELLAR_PUBNET.id]: MOCK_ACCOUNT_STELLAR_PUBNET,
            },
          },
        },
      });

      try {
        expect(getWarningLabels(state as never)).toContain(
          'dest_asset_require_activate',
        );
      } finally {
        jest.restoreAllMocks();
      }
    });

    it('returns off_hours without market_closed when off-hours trading is open', () => {
      const now = Date.now();
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {},
          rwaTokensEnabled: true,
        } as never,
        bridgeSliceOverrides: {
          fromToken: toBridgeToken({
            decimals: 18,
            assetId: 'eip155:1/erc20:0xstock',
            symbol: 'AAPL',
            name: 'Apple',
            rwaData: {
              instrumentType: 'stock',
              market: {
                nextOpen: new Date(now + 100000).toISOString(),
                nextClose: new Date(now + 200000).toISOString(),
              },
              offhours: {
                nextOpen: new Date(now - 50000).toISOString(),
                nextClose: new Date(now + 50000).toISOString(),
              },
            },
          }),
        },
      });
      const result = getWarningLabels(state as never, now);
      expect(result).toContain('off_hours');
      expect(result).not.toContain('market_closed');
    });

    it('returns market_closed without off_hours when one stock is off-hours and the other is fully closed', () => {
      const now = Date.now();
      const state = createBridgeMockStore({
        featureFlagOverrides: {
          bridgeConfig: {},
          rwaTokensEnabled: true,
        } as never,
        bridgeSliceOverrides: {
          fromToken: toBridgeToken({
            decimals: 18,
            assetId: 'eip155:1/erc20:0xstock-aapl',
            symbol: 'AAPL',
            name: 'Apple',
            rwaData: {
              instrumentType: 'stock',
              market: {
                nextOpen: new Date(now + 100000).toISOString(),
                nextClose: new Date(now + 200000).toISOString(),
              },
              offhours: {
                nextOpen: new Date(now - 50000).toISOString(),
                nextClose: new Date(now + 50000).toISOString(),
              },
            },
          }),
          toToken: toBridgeToken({
            decimals: 18,
            assetId: 'eip155:1/erc20:0xstock-tsla',
            symbol: 'TSLA',
            name: 'Tesla',
            rwaData: {
              instrumentType: 'stock',
              market: {
                nextOpen: new Date(now + 100000).toISOString(),
                nextClose: new Date(now + 200000).toISOString(),
              },
            },
          }),
        },
      });
      const result = getWarningLabels(state as never, now);
      expect(result).toContain('market_closed');
      expect(result).not.toContain('off_hours');
    });
  });

  describe('getIsQuoteExpired', () => {
    it('delegates to selectIsQuoteExpired', () => {
      const state = createBridgeMockStore({
        bridgeStateOverrides: {
          quotes: [],
        },
      });
      const result = getValidationErrors(state, Date.now());
      expect(result.isQuoteExpired).toBe(
        selectIsQuoteExpired(state.metamask, {}, Date.now()),
      );
    });
  });

  describe('getBridgeUnavailableQuoteReason', () => {
    it('returns noOptionsAvailableMessage when quoteStreamComplete is null', () => {
      const state = createBridgeMockStore({
        bridgeStateOverrides: {
          quoteStreamComplete: null,
        },
      });
      const result = getBridgeUnavailableQuoteReason(state);
      expect(result).toBe('noOptionsAvailableMessage');
    });

    it('returns noOptionsAvailableMessage when quoteStreamComplete has no reason', () => {
      const state = createBridgeMockStore({
        bridgeStateOverrides: {
          quoteStreamComplete: {
            quoteCount: 0,
            hasQuotes: false,
          },
        },
      });
      const result = getBridgeUnavailableQuoteReason(state);
      expect(result).toBe('noOptionsAvailableMessage');
    });

    it('returns bridgeQuoteStreamCompleteAmountTooHigh for AMOUNT_TOO_HIGH reason', () => {
      const state = createBridgeMockStore({
        bridgeStateOverrides: {
          quoteStreamComplete: {
            quoteCount: 0,
            hasQuotes: false,
            reason: QuoteStreamCompleteReason.AMOUNT_TOO_HIGH,
          },
        },
      });
      const result = getBridgeUnavailableQuoteReason(state);
      expect(result).toBe('bridgeQuoteStreamCompleteAmountTooHigh');
    });

    it('returns bridgeQuoteStreamCompleteAmountTooLow for AMOUNT_TOO_LOW reason', () => {
      const state = createBridgeMockStore({
        bridgeStateOverrides: {
          quoteStreamComplete: {
            quoteCount: 0,
            hasQuotes: false,
            reason: QuoteStreamCompleteReason.AMOUNT_TOO_LOW,
          },
        },
      });
      const result = getBridgeUnavailableQuoteReason(state);
      expect(result).toBe('bridgeQuoteStreamCompleteAmountTooLow');
    });

    it('returns bridgeQuoteStreamCompleteRetry for RETRY reason', () => {
      const state = createBridgeMockStore({
        bridgeStateOverrides: {
          quoteStreamComplete: {
            quoteCount: 0,
            hasQuotes: false,
            reason: QuoteStreamCompleteReason.RETRY,
          },
        },
      });
      const result = getBridgeUnavailableQuoteReason(state);
      expect(result).toBe('bridgeQuoteStreamCompleteRetry');
    });

    it('returns bridgeQuoteStreamCompleteTokenNotSupported for TOKEN_NOT_SUPPORTED reason', () => {
      const state = createBridgeMockStore({
        bridgeStateOverrides: {
          quoteStreamComplete: {
            quoteCount: 0,
            hasQuotes: false,
            reason: QuoteStreamCompleteReason.TOKEN_NOT_SUPPORTED,
          },
        },
      });
      const result = getBridgeUnavailableQuoteReason(state);
      expect(result).toBe('bridgeQuoteStreamCompleteTokenNotSupported');
    });

    it('returns noOptionsAvailableMessage when quoteStreamComplete has quotes', () => {
      const state = createBridgeMockStore({
        bridgeStateOverrides: {
          quoteStreamComplete: {
            quoteCount: 2,
            hasQuotes: true,
          },
        },
      });
      const result = getBridgeUnavailableQuoteReason(state);
      expect(result).toBe('noOptionsAvailableMessage');
    });
  });

  describe('resolveMinimumBalanceToKeep', () => {
    const LAMPORT_RESERVE = '890880';

    it('returns the SOL rent-exemption reserve for a Solana chain id', () => {
      expect(
        resolveMinimumBalanceToKeep(SolScope.Mainnet, LAMPORT_RESERVE),
      ).toStrictEqual({
        amount: LAMPORT_RESERVE,
        normalizedAmount: '0.00089088',
        asset: getNativeAssetForChainId(SolScope.Mainnet),
      });
    });

    it('returns undefined for a non-Solana EVM chain id', () => {
      expect(
        resolveMinimumBalanceToKeep(CHAIN_IDS.MAINNET, LAMPORT_RESERVE),
      ).toBe(undefined);
    });

    it('returns undefined for a non-Solana non-EVM (Bitcoin) chain id', () => {
      expect(
        resolveMinimumBalanceToKeep(
          MultichainNetworks.BITCOIN,
          LAMPORT_RESERVE,
        ),
      ).toBe(undefined);
    });

    it('returns undefined when the chain id is undefined', () => {
      expect(resolveMinimumBalanceToKeep(undefined, LAMPORT_RESERVE)).toBe(
        undefined,
      );
    });
  });
});
