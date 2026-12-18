import {
  parseCaipAssetType,
  type CaipAssetType,
  KnownCaipNamespace,
} from '@metamask/utils';
import { Hex, bigIntToHex } from '@metamask/byte-utils';
import { toChecksumHexAddress } from '@metamask/controller-utils';
import {
  AssetBalance,
  AssetMetadata,
  AssetsControllerState,
  FungibleAssetPrice,
} from '@metamask/assets-controller';
import {
  AccountTrackerControllerState,
  MultichainAssetsControllerState,
  MultichainBalancesControllerState,
  getNativeTokenAddress,
  Token,
  TokenBalancesControllerState,
  TokensControllerState,
  MultichainAssetsRatesControllerState,
  CurrencyRateState,
  MarketDataDetails,
  TokenRatesControllerState,
  RatesControllerState,
} from '@metamask/assets-controllers';
import { AccountsControllerState } from '@metamask/accounts-controller';
import { isEvmAccountType } from '@metamask/keyring-api';
import { NetworkState } from '@metamask/network-controller';
import { decimalToPrefixedHex } from '../conversion.utils';
import { AssetType } from '../../constants/transaction';
import { augmentTempoCurrencyRates } from '../assets/enablement/tempo';
import { createDeepEqualSelector } from './selector-creators';

// Old state controllers and fields status
//
// AccountTrackerController
// accountsByChainId: DONE (via AssetsController when unify enabled; controller removed)
//
// TokensController
// allTokens: DONE (via AssetsController; controller removed)
// allIgnoredTokens: DONE (via AssetsController; controller removed)
// allDetectedTokens: DONE (Not being used; controller removed)
//
// TokenBalancesController
// tokenBalances: DONE (via AssetsController when unify enabled; controller removed)
//
// CurrencyRateController
// currencyRates: DONE (via AssetsController.assetsPrice when unify enabled; controller removed)
// currentCurrency: DONE (via AssetsController.selectedCurrency when unify enabled; controller removed)
//
// TokenRatesController
// marketData: DONE (via AssetsController.assetsPrice when unify enabled; controller removed)
//
// MultichainAssetsController
// accountsAssets: DONE
// assetsMetadata: DONE
// allIgnoredAssets: DONE
//
// MultichainBalancesController
// balances: unused (controller removed)
//
// MultichainAssetsRatesController
// conversionRates: DONE (via AssetsController.assetsPrice when unify enabled)
// historicalPrices: unused (controller removed; charts use Price API)
//
// RatesController
// rates: DONE
//
// TokenListController
// tokensChainsCache: unused (controller removed)
//
// TokenDetectionController
// (no persisted state; controller removed — detection via AssetsController)

// This utility type makes the selector forceably require just the state that was originally required
// For selectors with custom state input, this prevents their input type from requiring additional state that will not be needed after the migration
type ControllerStateSelector<
  InputState extends Record<string, unknown>,
  ResultField extends keyof InputState,
> = (state: {
  metamask: Pick<InputState, ResultField>;
}) => InputState[ResultField];

type StateSelector<InputState, Result> = (state: {
  metamask: InputState;
}) => Result;

type TokenBalances = TokenBalancesControllerState['tokenBalances'];
type AssetsInfo = AssetsControllerState['assetsInfo'];
type InternalAccountsById =
  AccountsControllerState['internalAccounts']['accounts'];

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

/**
 * Returns the address of the given account if it is an EVM account.
 *
 * @param internalAccountsById - The internal accounts keyed by account ID.
 * @param accountId - The ID of the account to look up.
 * @returns The account address, or undefined if the account is missing or not EVM.
 */
function getEvmAccountAddress(
  internalAccountsById: InternalAccountsById,
  accountId: string,
): Hex | undefined {
  const internalAccount = internalAccountsById[accountId];
  if (!internalAccount || !isEvmAccountType(internalAccount.type)) {
    return undefined;
  }
  return internalAccount.address as Hex;
}

/**
 * Resolves the TokenBalancesController keys (hex chain ID and checksummed
 * token address) for an EVM asset.
 *
 * @param assetId - The CAIP asset ID.
 * @param isNative - Whether the asset is the chain's native asset.
 * @returns The hex chain ID and asset address, or undefined if not an EVM asset.
 */
function getEvmTokenBalanceKeys(
  assetId: CaipAssetType,
  isNative: boolean,
): { hexChainId: Hex; assetAddress: Hex } | undefined {
  const assetType = parseCaipAssetType(assetId);
  if (assetType.chain.namespace !== KnownCaipNamespace.Eip155) {
    return undefined;
  }

  return {
    hexChainId: decimalToPrefixedHex(assetType.chain.reference),
    assetAddress: toChecksumHexAddress(
      // TokenBalancesController always uses zero address for native tokens
      isNative ? ZERO_ADDRESS : assetType.assetReference,
    ) as Hex,
  };
}

/**
 * Adds the balances of an account's known EVM assets to its token balances.
 *
 * @param accountTokenBalances - The token balances of the account, mutated in place.
 * @param assetsInfo - The asset metadata keyed by asset ID.
 * @param assetBalances - The account's balances keyed by asset ID.
 */
function addAccountAssetBalances(
  accountTokenBalances: TokenBalances[Hex],
  assetsInfo: AssetsInfo,
  assetBalances: Record<string, AssetBalance>,
): void {
  for (const [assetId, assetBalance] of Object.entries(assetBalances) as [
    CaipAssetType,
    AssetBalance,
  ][]) {
    const metadata = assetsInfo[assetId];
    if (!metadata) {
      continue;
    }

    const keys = getEvmTokenBalanceKeys(assetId, metadata.type === 'native');
    if (!keys) {
      continue;
    }

    const { hexChainId, assetAddress } = keys;
    accountTokenBalances[hexChainId] ??= {};
    accountTokenBalances[hexChainId][assetAddress] =
      // TODO: Use raw value from state when available
      parseBalanceWithDecimals(assetBalance.amount, metadata.decimals);
  }
}

/**
 * Adds a zero-balance placeholder for each custom EVM token that has metadata
 * but no balance (or existing token balance entry) yet.
 *
 * @param accountTokenBalances - The token balances of the account, mutated in place.
 * @param assetsInfo - The asset metadata keyed by asset ID.
 * @param accountBalances - The account's balances keyed by asset ID.
 * @param customAssetIds - The IDs of the account's custom assets.
 */
function addCustomAssetPlaceholders(
  accountTokenBalances: TokenBalances[Hex],
  assetsInfo: AssetsInfo,
  accountBalances: Record<string, AssetBalance>,
  customAssetIds: CaipAssetType[],
): void {
  for (const assetId of customAssetIds) {
    const metadata = assetsInfo[assetId];
    if (accountBalances[assetId] || !metadata || metadata.type === 'native') {
      continue;
    }

    const keys = getEvmTokenBalanceKeys(assetId, false);
    if (!keys) {
      continue;
    }

    const { hexChainId, assetAddress } = keys;
    if (!accountTokenBalances[hexChainId]?.[assetAddress]) {
      accountTokenBalances[hexChainId] ??= {};
      accountTokenBalances[hexChainId][assetAddress] = parseBalanceWithDecimals(
        '0',
        metadata.decimals,
      );
    }
  }
}
// ChainId (hex) -> AccountAddress (hex checksummed) -> Balance (hex)
export const getAccountTrackerControllerAccountsByChainId =
  createDeepEqualSelector(
    [
      (state: { metamask: Pick<AssetsControllerState, 'assetsBalance'> }) =>
        state.metamask?.assetsBalance ?? {},
      (state: { metamask: Pick<AssetsControllerState, 'assetsInfo'> }) =>
        state.metamask?.assetsInfo ?? {},
      (state: {
        metamask: Pick<AccountsControllerState, 'internalAccounts'>;
      }) => state.metamask?.internalAccounts?.accounts ?? {},
    ],
    (assetsBalance, assetsInfo, internalAccountsById) => {
      const result: AccountTrackerControllerState['accountsByChainId'] = {};

      for (const [accountId, accountBalances] of Object.entries(
        assetsBalance,
      )) {
        const internalAccount = internalAccountsById[accountId];
        if (!internalAccount || !isEvmAccountType(internalAccount.type)) {
          continue;
        }

        const checksummedAddress = toChecksumHexAddress(
          internalAccount.address,
        );

        for (const [assetId, balanceData] of Object.entries(
          accountBalances,
        ) as [CaipAssetType, AssetBalance][]) {
          const metadata = assetsInfo[assetId];
          if (metadata?.type !== 'native') {
            continue;
          }

          const { chain: parsedChain } = parseCaipAssetType(assetId);

          if (parsedChain.namespace !== KnownCaipNamespace.Eip155) {
            continue;
          }

          const hexChainId = decimalToPrefixedHex(parsedChain.reference);
          const amount = balanceData?.amount ?? '0';

          result[hexChainId] ??= {};
          result[hexChainId][checksummedAddress] = {
            // TODO: Use raw value from state when available
            balance: parseBalanceWithDecimals(amount, metadata.decimals),
          };
        }
      }

      return result;
    },
  ) as unknown as ControllerStateSelector<
    AccountTrackerControllerState,
    'accountsByChainId'
  >;

// ChainId (hex) -> AccountAddress (hex lowercase) -> Array of Tokens
export const getTokensControllerAllTokens = createDeepEqualSelector(
  [
    (state: { metamask: Pick<AssetsControllerState, 'assetsInfo'> }) =>
      state.metamask?.assetsInfo ?? {},
    (state: { metamask: Pick<AssetsControllerState, 'assetsBalance'> }) =>
      state.metamask?.assetsBalance ?? {},
    (state: { metamask: Pick<AssetsControllerState, 'customAssets'> }) =>
      state.metamask?.customAssets ?? {},
    (state: { metamask: Pick<AccountsControllerState, 'internalAccounts'> }) =>
      state.metamask?.internalAccounts?.accounts ?? {},
  ],
  (assetsInfo, assetsBalance, customAssets, internalAccountsById) => {
    const result: TokensControllerState['allTokens'] = {};

    // Merge assetsBalance and customAssets: accountId -> assetId[]
    const allAssets = Object.fromEntries(
      [
        ...new Set([
          ...Object.keys(assetsBalance),
          ...Object.keys(customAssets),
        ]),
      ].map((accountId) => {
        const fromBalance = Object.keys(assetsBalance[accountId] ?? {});
        const fromCustom = customAssets[accountId] ?? [];
        return [
          accountId,
          [...new Set([...fromBalance, ...fromCustom])] as CaipAssetType[],
        ];
      }),
    );

    for (const [accountId, assetIds] of Object.entries(allAssets)) {
      const internalAccount = internalAccountsById[accountId];
      if (!internalAccount || !isEvmAccountType(internalAccount.type)) {
        continue;
      }

      for (const assetId of assetIds) {
        const metadata = assetsInfo[assetId];
        if (!metadata || metadata.type === 'native') {
          continue;
        }

        const assetType = parseCaipAssetType(assetId);

        if (assetType.chain.namespace !== KnownCaipNamespace.Eip155) {
          continue;
        }

        const hexChainId = decimalToPrefixedHex(assetType.chain.reference);
        const assetAddress = toChecksumHexAddress(assetType.assetReference);

        const token: Token = {
          address: assetAddress,
          symbol: metadata.symbol,
          decimals: metadata.decimals,
          name: metadata.name,
          image: metadata.image,
        };

        result[hexChainId] ??= {};
        result[hexChainId][internalAccount.address] ??= [];
        result[hexChainId][internalAccount.address].push(token);
      }
    }

    return result;
  },
) as unknown as ControllerStateSelector<TokensControllerState, 'allTokens'>;

// ChainId (hex) -> AccountAddress (hex lowercase) -> Array of TokenAddress (hex lowercase)
export const getTokensControllerAllIgnoredTokens = createDeepEqualSelector(
  [
    (state: { metamask: Pick<AssetsControllerState, 'assetPreferences'> }) =>
      state.metamask?.assetPreferences ?? {},
    (state: { metamask: Pick<AccountsControllerState, 'internalAccounts'> }) =>
      state.metamask?.internalAccounts?.accounts ?? {},
  ],
  (assetPreferences, internalAccountsById) => {
    const result: TokensControllerState['allIgnoredTokens'] = {};

    for (const [assetId, { hidden }] of Object.entries(assetPreferences)) {
      if (!hidden) {
        continue;
      }

      const assetType = parseCaipAssetType(assetId as CaipAssetType);
      if (assetType.chain.namespace !== KnownCaipNamespace.Eip155) {
        continue;
      }

      const hexChainId = decimalToPrefixedHex(assetType.chain.reference);

      // The asset is hidden for all EVM accounts
      for (const internalAccount of Object.values(internalAccountsById)) {
        if (!isEvmAccountType(internalAccount.type)) {
          continue;
        }

        result[hexChainId] ??= {};
        result[hexChainId][internalAccount.address] ??= [];
        result[hexChainId][internalAccount.address].push(
          assetType.assetReference,
        );
      }
    }

    return result;
  },
) as unknown as ControllerStateSelector<
  TokensControllerState,
  'allIgnoredTokens'
>;

// AcountAddress (hex lowercase) -> ChainId (hex) -> TokenAddress (hex checksummed) -> Balance (hex)
export const getTokenBalancesControllerTokenBalances = createDeepEqualSelector(
  [
    (state: { metamask: Pick<AssetsControllerState, 'assetsInfo'> }) =>
      state.metamask?.assetsInfo ?? {},
    (state: { metamask: Pick<AssetsControllerState, 'assetsBalance'> }) =>
      state.metamask?.assetsBalance ?? {},
    (state: { metamask: Pick<AssetsControllerState, 'customAssets'> }) =>
      state.metamask?.customAssets ?? {},
    (state: { metamask: Pick<AccountsControllerState, 'internalAccounts'> }) =>
      state.metamask?.internalAccounts?.accounts ?? {},
  ],
  (assetsInfo, assetsBalance, customAssets, internalAccountsById) => {
    const result: TokenBalances = {};

    for (const [accountId, chainIdBalances] of Object.entries(assetsBalance)) {
      const accountAddress = getEvmAccountAddress(
        internalAccountsById,
        accountId,
      );
      if (!accountAddress) {
        continue;
      }

      result[accountAddress] ??= {};
      addAccountAssetBalances(
        result[accountAddress],
        assetsInfo,
        chainIdBalances,
      );
    }

    // Custom EVM tokens may have metadata (assetsInfo) but no balance
    // in assetsBalance yet (the async fetch hasn't completed).  Add a
    // zero-balance placeholder so selectAllEvmAssets doesn't filter them out.
    for (const [accountId, assetIds] of Object.entries(customAssets)) {
      const accountAddress = getEvmAccountAddress(
        internalAccountsById,
        accountId,
      );
      if (!accountAddress) {
        continue;
      }

      result[accountAddress] ??= {};
      addCustomAssetPlaceholders(
        result[accountAddress],
        assetsInfo,
        assetsBalance[accountId] ?? {},
        assetIds,
      );
    }

    return result;
  },
) as unknown as ControllerStateSelector<
  TokenBalancesControllerState,
  'tokenBalances'
>;

// AccountId -> Array of AssetIds
export const getMultiChainAssetsControllerAccountsAssets =
  createDeepEqualSelector(
    [
      (state: { metamask: Pick<AssetsControllerState, 'assetsBalance'> }) =>
        state.metamask?.assetsBalance ?? {},
      (state: { metamask: Pick<AssetsControllerState, 'customAssets'> }) =>
        state.metamask?.customAssets ?? {},
      (state: {
        metamask: Pick<AccountsControllerState, 'internalAccounts'>;
      }) => state.metamask?.internalAccounts?.accounts ?? {},
    ],
    (assetsBalance, customAssets, internalAccountsById) => {
      const result: MultichainAssetsControllerState['accountsAssets'] = {};

      // Merge assetsBalance and customAssets: accountId -> assetId[]
      const allAssets = Object.fromEntries(
        [
          ...new Set([
            ...Object.keys(assetsBalance),
            ...Object.keys(customAssets),
          ]),
        ].map((accountId) => {
          const fromBalance = Object.keys(assetsBalance[accountId] ?? {});
          const fromCustom = customAssets[accountId] ?? [];
          return [
            accountId,
            [...new Set([...fromBalance, ...fromCustom])] as CaipAssetType[],
          ];
        }),
      );

      for (const [accountId, assetIds] of Object.entries(allAssets)) {
        const internalAccount = internalAccountsById[accountId];
        if (!internalAccount || isEvmAccountType(internalAccount.type)) {
          continue;
        }

        result[accountId] = [];

        for (const assetId of assetIds) {
          const assetType = parseCaipAssetType(assetId);
          if (assetType.chain.namespace === KnownCaipNamespace.Eip155) {
            continue;
          }

          result[accountId].push(assetId);
        }
      }

      return result;
    },
  ) as unknown as ControllerStateSelector<
    MultichainAssetsControllerState,
    'accountsAssets'
  >;

// TODO There are issues with the new image url not matching the one in assetsMetadata iconUrl
// AssetId -> AssetMetadata
export const getMultiChainAssetsControllerAssetsMetadata =
  createDeepEqualSelector(
    [
      (state: { metamask: Pick<AssetsControllerState, 'assetsInfo'> }) =>
        state.metamask?.assetsInfo ?? {},
    ],
    (assetsInfo) => {
      const result: MultichainAssetsControllerState['assetsMetadata'] = {};

      for (const [assetId, metadata] of Object.entries(assetsInfo)) {
        const assetType = parseCaipAssetType(assetId as CaipAssetType);
        if (assetType.chain.namespace === KnownCaipNamespace.Eip155) {
          continue;
        }

        result[assetId as CaipAssetType] = {
          fungible: true,
          iconUrl: metadata.image ?? '',
          units: [
            {
              decimals: metadata.decimals,
              symbol: metadata.symbol,
              name: metadata.name,
            },
          ],
          symbol: metadata.symbol,
          name: metadata.name,
        };
      }

      return result;
    },
  ) as unknown as ControllerStateSelector<
    MultichainAssetsControllerState,
    'assetsMetadata'
  >;

// AccountId -> Array of AssetIds
export const getMultiChainAssetsControllerAllIgnoredAssets =
  createDeepEqualSelector(
    [
      (state: { metamask: Pick<AssetsControllerState, 'assetPreferences'> }) =>
        state.metamask?.assetPreferences ?? {},
      (state: {
        metamask: Pick<AccountsControllerState, 'internalAccounts'>;
      }) => state.metamask?.internalAccounts?.accounts ?? {},
    ],
    (assetPreferences, internalAccountsById) => {
      const result: MultichainAssetsControllerState['allIgnoredAssets'] = {};

      for (const accountId of Object.keys(internalAccountsById)) {
        const internalAccount = internalAccountsById[accountId];
        if (!internalAccount || isEvmAccountType(internalAccount.type)) {
          continue;
        }

        result[accountId] = [];

        for (const [assetId, { hidden }] of Object.entries(assetPreferences)) {
          if (!hidden) {
            continue;
          }

          const assetType = parseCaipAssetType(assetId as CaipAssetType);
          if (assetType.chain.namespace === KnownCaipNamespace.Eip155) {
            continue;
          }

          result[accountId].push(assetId as CaipAssetType);
        }
      }

      return result;
    },
  ) as unknown as ControllerStateSelector<
    MultichainAssetsControllerState,
    'allIgnoredAssets'
  >;

// AccountId -> AssetId -> Balance (amount + unit)
export const getMultiChainBalancesControllerBalances = createDeepEqualSelector(
  [
    (state: { metamask: Pick<AssetsControllerState, 'assetsBalance'> }) =>
      state.metamask?.assetsBalance ?? {},
    (state: { metamask: Pick<AssetsControllerState, 'assetsInfo'> }) =>
      state.metamask?.assetsInfo ?? {},
    (state: { metamask: Pick<AccountsControllerState, 'internalAccounts'> }) =>
      state.metamask?.internalAccounts?.accounts ?? {},
  ],
  (assetsBalance, assetsInfo, internalAccountsById) => {
    const result: MultichainBalancesControllerState['balances'] = {};

    for (const [accountId, chainIdBalances] of Object.entries(assetsBalance)) {
      const internalAccount = internalAccountsById[accountId];
      if (!internalAccount || isEvmAccountType(internalAccount.type)) {
        continue;
      }

      result[accountId] = {};

      for (const [assetId, balance] of Object.entries(chainIdBalances) as [
        CaipAssetType,
        AssetBalance,
      ][]) {
        const assetType = parseCaipAssetType(assetId);
        const metadata = assetsInfo[assetId];

        if (
          !metadata ||
          assetType.chain.namespace === KnownCaipNamespace.Eip155
        ) {
          continue;
        }

        result[accountId][assetId] = {
          amount: balance.amount,
          unit: metadata.symbol,
        };
      }
    }

    return result;
  },
) as unknown as ControllerStateSelector<
  MultichainBalancesControllerState,
  'balances'
>;

export const getCurrencyRateControllerCurrentCurrency = ((state: {
  metamask: AssetsControllerState;
}) =>
  // CurrencyRateController no longer seeds currentCurrency. Callers such as
  // Settings assume this is a string.
  state.metamask?.selectedCurrency ?? 'usd') as unknown as StateSelector<
  Pick<AssetsControllerState, 'selectedCurrency'>,
  CurrencyRateState['currentCurrency']
>;

// Native Symbol -> Rates (conversionRate, usdConversionRate, conversionDate)
export const getCurrencyRateControllerCurrencyRates = createDeepEqualSelector(
  [
    (state: { metamask: AssetsControllerState }) =>
      state.metamask?.assetsInfo ?? {},
    (state: { metamask: AssetsControllerState }) =>
      state.metamask?.assetsPrice ?? {},
  ],
  (assetsInfo, assetsPrice) => {
    const result: CurrencyRateState['currencyRates'] = {};

    // Sorting just to ensure that we process mainnet (eip155:1) first
    for (const [assetId, metadata] of (
      Object.entries(assetsInfo) as [CaipAssetType, AssetMetadata][]
    ).toSorted((a, b) => a[0].localeCompare(b[0]))) {
      // Skip if we already have an entry for this symbol
      if (result[metadata.symbol]) {
        continue;
      }

      const assetType = parseCaipAssetType(assetId);

      // Skip if not a native asset or not evm
      if (
        metadata.type !== 'native' ||
        assetType.chain.namespace !== KnownCaipNamespace.Eip155
      ) {
        continue;
      }

      const price = assetsPrice[assetId];

      if (price?.assetPriceType !== 'fungible') {
        continue;
      }

      result[metadata.symbol] = {
        conversionDate: price.lastUpdated / 1000,
        conversionRate: price.price,
        usdConversionRate: price.usdPrice,
      };
    }

    return augmentTempoCurrencyRates(result, assetsPrice);
  },
) as unknown as ControllerStateSelector<CurrencyRateState, 'currencyRates'>;

// ChainId (hex) -> TokenAddress (hex checksummed) -> MarketData
export const getTokenRatesControllerMarketData = createDeepEqualSelector(
  [
    (state: { metamask: AssetsControllerState }) =>
      state.metamask?.assetsPrice ?? {},
    (state: { metamask: AssetsControllerState }) =>
      state.metamask?.assetsInfo ?? {},
    getCurrencyRateControllerCurrencyRates,
    (state: { metamask: NetworkState }) =>
      state.metamask?.networkConfigurationsByChainId ?? {},
  ],
  (assetsPrice, assetsInfo, currencyRates, networkConfigurationsByChainId) => {
    const result: TokenRatesControllerState['marketData'] = {};

    for (const [assetId, price] of Object.entries(assetsPrice) as [
      CaipAssetType,
      FungibleAssetPrice, // TODO: A type discriminator to AssetPrice is needed to be added to avoid this cast, but it is safe for now
    ][]) {
      const assetType = parseCaipAssetType(assetId);

      if (assetType.chain.namespace !== KnownCaipNamespace.Eip155) {
        continue;
      }

      const metadata = assetsInfo[assetId];
      if (!metadata) {
        continue;
      }

      const hexChainId = decimalToPrefixedHex(assetType.chain.reference);
      const nativeAssetSymbol =
        networkConfigurationsByChainId[hexChainId]?.nativeCurrency ??
        AssetType.native;

      const assetAddress = toChecksumHexAddress(
        metadata.type === 'native'
          ? getNativeTokenAddress(hexChainId)
          : assetType.assetReference,
      ) as Hex;

      const nativeCurrencyRate =
        currencyRates[nativeAssetSymbol]?.conversionRate;
      if (!nativeCurrencyRate) {
        continue;
      }

      const convertToNativeCurrency = (amount: number | undefined) => {
        return amount === undefined ? undefined : amount / nativeCurrencyRate;
      };

      result[hexChainId] ??= {};
      result[hexChainId][assetAddress] = {
        id: price.id,
        price: convertToNativeCurrency(price.price),
        marketCap: convertToNativeCurrency(price.marketCap),
        allTimeHigh: convertToNativeCurrency(price.allTimeHigh),
        allTimeLow: convertToNativeCurrency(price.allTimeLow),
        totalVolume: convertToNativeCurrency(price.totalVolume),
        high1d: convertToNativeCurrency(price.high1d),
        low1d: convertToNativeCurrency(price.low1d),
        circulatingSupply: price.circulatingSupply,
        dilutedMarketCap: convertToNativeCurrency(price.dilutedMarketCap),
        marketCapPercentChange1d: price.marketCapPercentChange1d,
        priceChange1d: price.priceChange1d,
        pricePercentChange1h: price.pricePercentChange1h,
        pricePercentChange1d: price.pricePercentChange1d,
        pricePercentChange7d: price.pricePercentChange7d,
        pricePercentChange14d: price.pricePercentChange14d,
        pricePercentChange30d: price.pricePercentChange30d,
        pricePercentChange200d: price.pricePercentChange200d,
        pricePercentChange1y: price.pricePercentChange1y,
        chainId: hexChainId,
        tokenAddress: assetAddress,
        assetId,
        currency: nativeAssetSymbol,
      } as MarketDataDetails;
    }

    return result;
  },
) as unknown as ControllerStateSelector<
  TokenRatesControllerState,
  'marketData'
>;

export const getMultichainAssetsRatesControllerConversionRates =
  createDeepEqualSelector(
    [
      (state: { metamask: AssetsControllerState }) =>
        state.metamask.assetsPrice ?? {},
    ],
    (assetsPrice) => {
      const result: MultichainAssetsRatesControllerState['conversionRates'] =
        {};

      for (const [assetId, assetPrice] of Object.entries(assetsPrice) as [
        CaipAssetType,
        FungibleAssetPrice, // TODO: A type discriminator to AssetPrice is needed to be added to avoid this cast, but it is safe for now
      ][]) {
        const assetType = parseCaipAssetType(assetId);
        if (assetType.chain.namespace === KnownCaipNamespace.Eip155) {
          continue;
        }

        result[assetId] = {
          rate: `${assetPrice.price}`,
          conversionTime: assetPrice.lastUpdated,
          expirationTime: undefined,
          marketData: {
            fungible: true,
            allTimeHigh: Number.isFinite(assetPrice.allTimeHigh)
              ? `${assetPrice.allTimeHigh}`
              : undefined,
            allTimeLow: Number.isFinite(assetPrice.allTimeLow)
              ? `${assetPrice.allTimeLow}`
              : undefined,
            circulatingSupply: Number.isFinite(assetPrice.circulatingSupply)
              ? `${assetPrice.circulatingSupply}`
              : undefined,
            marketCap: Number.isFinite(assetPrice.marketCap)
              ? `${assetPrice.marketCap}`
              : undefined,
            totalVolume: Number.isFinite(assetPrice.totalVolume)
              ? `${assetPrice.totalVolume}`
              : undefined,
            pricePercentChange: {
              PT1H: assetPrice.pricePercentChange1h as number,
              P1D: assetPrice.pricePercentChange1d as number,
              P7D: assetPrice.pricePercentChange7d as number,
              P14D: assetPrice.pricePercentChange14d as number,
              P30D: assetPrice.pricePercentChange30d as number,
              P200D: assetPrice.pricePercentChange200d as number,
              P1Y: assetPrice.pricePercentChange1y as number,
            },
          },
        };
      }

      return result;
    },
  ) as unknown as StateSelector<
    Pick<AssetsControllerState, 'assetsPrice'>,
    MultichainAssetsRatesControllerState['conversionRates']
  >;

export const getRatesControllerRates = createDeepEqualSelector(
  [
    (state: { metamask: AssetsControllerState }) =>
      state.metamask?.assetsInfo ?? {},
    (state: { metamask: AssetsControllerState }) =>
      state.metamask?.assetsPrice ?? {},
  ],
  (assetsInfo, assetsPrice) => {
    const result: RatesControllerState['rates'] = {};

    for (const [assetId, metadata] of Object.entries(assetsInfo) as [
      CaipAssetType,
      AssetMetadata,
    ][]) {
      const symbol = metadata.symbol?.toLowerCase();

      // Skip if we already have an entry for this symbol
      if (result[symbol]) {
        continue;
      }

      const assetType = parseCaipAssetType(assetId);
      const price = assetsPrice[assetId];

      // Skip if not a native asset, if evm or if not fungible
      if (
        metadata.type !== 'native' ||
        assetType.chain.namespace === KnownCaipNamespace.Eip155 ||
        price?.assetPriceType !== 'fungible'
      ) {
        continue;
      }

      result[symbol] = {
        conversionDate: price.lastUpdated,
        conversionRate: price.price,
        usdConversionRate: price.usdPrice,
      };
    }

    return result;
  },
) as unknown as ControllerStateSelector<RatesControllerState, 'rates'>;

export const getRatesControllerFiatCurrency = ((state: {
  metamask: AssetsControllerState;
}) => state.metamask.selectedCurrency) as unknown as StateSelector<
  Pick<AssetsControllerState, 'selectedCurrency'>,
  RatesControllerState['fiatCurrency']
>;

/**
 * Converts a scientific notation balance string (e.g. "1e-18") to its raw
 * base-unit bigint representation given the token's decimal precision.
 * Sub-unit values are truncated toward zero (e.g. "1e-19" with 18 decimals
 * yields 0n). Returns 0n for any string that is not valid scientific notation.
 *
 * @param balanceString - The balance in scientific notation (e.g. "1e-18").
 * @param decimals - The token's decimal precision.
 * @returns The raw base-unit value as a bigint.
 */
function parseScientificNotationBalance(
  balanceString: string,
  decimals: number,
): bigint {
  const match = balanceString.match(/^([+-]?\d+(?:\.\d+)?)[eE]([+-]?\d+)$/u);
  if (!match) {
    return 0n;
  }

  const [, coefficient, rawExponent] = match;
  const exponent = parseInt(rawExponent, 10);
  const isNegative = coefficient.startsWith('-');
  const absCoefficient = coefficient.replace(/^[+-]/u, '');
  const [coefInt, coefFrac = ''] = absCoefficient.split('.');
  const coefDigits = coefInt + coefFrac;
  const finalExponent = exponent + decimals - coefFrac.length;

  let result: bigint;
  if (finalExponent >= 0) {
    result = BigInt(coefDigits) * 10n ** BigInt(finalExponent);
  } else {
    // Fractional base units are truncated by keeping only the leading digits.
    const digitsToKeep = coefDigits.length + finalExponent;
    result = digitsToKeep <= 0 ? 0n : BigInt(coefDigits.slice(0, digitsToKeep));
  }

  return isNegative ? -result : result;
}

function parseBalanceWithDecimals(
  balanceString: string,
  decimals: number,
): Hex {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 255) {
    return '0x0';
  }

  // Scientific notation (e.g. "1e-18") cannot be split on "." correctly —
  // handle it separately before the normal fixed-point path.
  if (balanceString.includes('e') || balanceString.includes('E')) {
    const raw = parseScientificNotationBalance(balanceString, decimals);
    return bigIntToHex(raw < 0n ? 0n : raw);
  }

  const [integerPart, fractionalPart = ''] = balanceString.split('.');

  if (decimals === 0) {
    return bigIntToHex(BigInt(integerPart));
  }

  if (fractionalPart.length >= decimals) {
    return bigIntToHex(
      BigInt(`${integerPart}${fractionalPart.slice(0, decimals)}`),
    );
  }

  return bigIntToHex(
    BigInt(
      `${integerPart}${fractionalPart}${'0'.repeat(decimals - fractionalPart.length)}`,
    ),
  );
}
