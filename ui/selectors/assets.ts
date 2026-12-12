import {
  AssetListState,
  DeFiPositionsControllerState,
  MultichainAssetsControllerState,
  selectAllAssets,
  selectAssetsBySelectedAccountGroup,
  type AccountGroupAssets,
  type Asset,
  type TokenBalancesControllerState,
  type TokenRatesControllerState,
  type MultichainBalancesControllerState,
  type TokensControllerState,
  type CurrencyRateState,
  type BalanceChangePeriod,
  type BalanceChangeResult,
  type AccountTrackerControllerState,
} from '@metamask/assets-controllers';
import type { AccountGroupId } from '@metamask/account-api';
import {
  AssetsControllerState,
  calculateBalanceChangeForAccountGroup as calculateBalanceChangeForAccountGroupFromUnified,
  calculateBalanceForAllWallets as calculateBalanceForAllWalletsFromUnified,
  getAccountGroupLoadingStatus,
  getAggregatedBalanceForAccount,
  getDefaultAssetsControllerState,
  getIsAssetsBackgroundLoadingForSelectedAccountGroup,
  getIsAssetsLoadingForSelectedAccountGroup,
  type AccountGroupBalance,
  type EnabledNetworkMap,
} from '@metamask/assets-controller';
import { CaipAssetId, isEvmAccountType } from '@metamask/keyring-api';
import { toHex } from '@metamask/controller-utils';
import {
  CaipAssetType,
  CaipChainId,
  Hex,
  KnownCaipNamespace,
  hasProperty,
  isCaipAssetType,
  isObject,
  isStrictHexString,
  parseCaipAssetType,
  parseCaipChainId,
} from '@metamask/utils';
import { BigNumber } from 'bignumber.js';
import { groupBy } from 'lodash';
import { InternalAccount } from '@metamask/keyring-internal-api';
import { createSelector } from 'reselect';
import {
  getDefaultAccountTreeControllerState,
  type AccountTreeControllerState,
} from '@metamask/account-tree-controller';
import type { AccountsControllerState } from '@metamask/accounts-controller';
import { NetworkEnablementControllerState } from '@metamask/network-enablement-controller';
import type { RemoteFeatureFlagControllerState } from '@metamask/remote-feature-flag-controller';
import { TEST_CHAINS } from '../../shared/constants/network';
import {
  createDeepEqualSelector,
  createParameterizedSelector,
  createShallowEqualSelector,
} from '../../shared/lib/selectors/selector-creators';
import { Token, TokenWithFiatAmount } from '../components/app/assets/types';
import { calculateTokenBalance } from '../components/app/assets/util/calculateTokenBalance';
import { calculateTokenFiatAmount } from '../components/app/assets/util/calculateTokenFiatAmount';
import {
  getTokenBalances,
  getCurrentCurrency,
} from '../ducks/metamask/metamask';
import { findAssetByAddress } from '../pages/asset/util';
import {
  isEvmChainId,
  isNativeCaipAssetId,
  toAssetId,
} from '../../shared/lib/asset-utils';
import type { ResolvedAssetRoute } from '../../shared/lib/asset-route';
import { isEmptyHexString } from '../../shared/lib/hexstring-utils';
import { isZeroAmount } from '../helpers/utils/number-utils';
import {
  getNonTestNetworks,
  NetworkState,
} from '../../shared/lib/selectors/networks';
import {
  getAccountTrackerControllerAccountsByChainId,
  getCurrencyRateControllerCurrencyRates,
  getCurrencyRateControllerCurrentCurrency,
  getMultiChainAssetsControllerAccountsAssets,
  getMultiChainAssetsControllerAllIgnoredAssets,
  getMultiChainAssetsControllerAssetsMetadata,
  getMultichainAssetsRatesControllerConversionRates,
  getMultiChainBalancesControllerBalances,
  getTokenBalancesControllerTokenBalances,
  getTokenRatesControllerMarketData,
  getTokensControllerAllIgnoredTokens,
  getTokensControllerAllTokens,
} from '../../shared/lib/selectors/assets-migration';
import { getValueFromWeiHex } from '../../shared/lib/conversion.utils';
import { getSelectedInternalAccount } from '../../shared/lib/selectors/accounts';
import { getPreferences } from '../../shared/lib/selectors/preferences';
import {
  augmentAssetControllersState,
  filterExcludedAssets,
  filterExcludedTokenBalances,
  filterExcludedAssetList,
} from '../components/app/assets/enablement/networks-customization';
import type { MetaMaskReduxState } from '../store/store';
import { getAccountIdByAddress } from './accounts';
import { getMultichainBalances, RatesState } from './multichain';
import { EMPTY_OBJECT } from './shared';
import {
  getAllTokens,
  getCurrencyRates,
  getCurrentNetwork,
  getIsTokenNetworkFilterEqualCurrentNetwork,
  getMarketData,
  getNativeTokenCachedBalanceByChainIdSelector,
  getSelectedAccountTokensAcrossChains,
  getTokensAcrossChainsByAccountAddressSelector,
  getEnabledNetworks,
  getMetaMaskCachedBalances,
  getUSDConversionRate,
} from './selectors';
import {
  getAllEnabledNetworksForAllNamespaces,
  getSelectedMultichainNetworkConfiguration,
  MultichainNetworkControllerState,
} from './multichain/networks';
import {
  getInternalAccountBySelectedAccountGroupAndCaip,
  getInternalAccountsFromGroupById,
  getSelectedAccountGroup,
} from './multichain-accounts/account-tree';
import type { MultichainAccountsState } from './multichain-accounts/account-tree.types';

export type AssetsState = {
  metamask: MultichainAssetsControllerState &
    Pick<
      AssetsControllerState,
      'assetsInfo' | 'assetsBalance' | 'customAssets' | 'assetPreferences'
    >;
};

export type AssetsRatesState = {
  metamask: Pick<AssetsControllerState, 'assetsPrice'>;
};

export type DefiState = {
  metamask: DeFiPositionsControllerState;
};

// Type for the main Redux state that includes all controller states needed for balance calculations
export type BalanceCalculationState = {
  metamask: AccountTreeControllerState &
    AccountsControllerState &
    Pick<TokenBalancesControllerState, 'tokenBalances'> &
    TokenRatesControllerState &
    MultichainBalancesControllerState &
    TokensControllerState &
    CurrencyRateState &
    MultichainAssetsControllerState &
    Pick<AccountTrackerControllerState, 'accountsByChainId'> &
    NetworkEnablementControllerState &
    RemoteFeatureFlagControllerState &
    AssetsControllerState &
    MultichainNetworkControllerState['metamask'] &
    RatesState['metamask'] & {
      networkConfigurationsByChainId: NetworkState['metamask']['networkConfigurationsByChainId'];
      snaps: Record<string, { enabled: boolean }>;
    };
};

export { getMultiChainAssetsControllerAccountsAssets as getAccountAssets };

export { getMultiChainAssetsControllerAssetsMetadata as getAssetsMetadata };

const defaultState = getDefaultAssetsControllerState();

/**
 * Returns the assets info (AssetsController state).
 *
 * @param state - Redux state object.
 * @param state.metamask - MetaMask slice.
 * @returns Assets info map or empty object.
 */
export function getAssetsInfo(state: { metamask?: AssetsControllerState }) {
  return state.metamask?.assetsInfo ?? defaultState.assetsInfo;
}

/**
 * Returns the assets balance (AssetsController state).
 *
 * @param state - Redux state object.
 * @param state.metamask - MetaMask slice.
 * @returns Assets balance map or empty object.
 */
export function getAssetsBalance(state: { metamask?: AssetsControllerState }) {
  return state.metamask?.assetsBalance ?? defaultState.assetsBalance;
}

type AssetsBalanceLookupState = MultichainAccountsState & {
  metamask?: AssetsControllerState;
};

const selectSelectedAccountGroupAccountsIds = createShallowEqualSelector(
  (state: AssetsBalanceLookupState) =>
    getInternalAccountsFromGroupById(state, getSelectedAccountGroup(state)),
  (accounts: InternalAccount[]) => accounts.map((account) => account.id),
);

/**
 * Whether any account in the selected account group has a balance entry for the
 * given asset, i.e. whether the wallet owns the asset rather than merely
 * knowing about it.
 *
 * @param _state - Redux state object.
 * @param assetId - CAIP asset id to look up.
 * @returns `true` when the asset has a balance entry in the group.
 */
export const selectIsAssetInAssetsBalance = createParameterizedSelector(100)(
  [
    getAssetsBalance,
    selectSelectedAccountGroupAccountsIds,
    (_state: unknown, assetId?: CaipAssetType) => assetId?.toLowerCase(),
  ],
  (assetsBalance, accountIds, assetIdLower) =>
    Boolean(assetIdLower) &&
    accountIds.some((accountId) =>
      Object.keys(assetsBalance[accountId] ?? {}).some(
        (key) => key.toLowerCase() === assetIdLower,
      ),
    ),
);

/**
 * Returns the assets price (AssetsController state).
 *
 * @param state - Redux state object.
 * @param state.metamask - MetaMask slice.
 * @returns Assets price map or empty object.
 */
export function getAssetsPrice(state: { metamask?: AssetsControllerState }) {
  return state.metamask?.assetsPrice ?? defaultState.assetsPrice;
}

/**
 * Returns the asset preferences (AssetsController state).
 *
 * @param state - Redux state object.
 * @param state.metamask - MetaMask slice.
 * @returns Asset preferences map or empty object.
 */
export function getAssetPreferences(state: {
  metamask?: AssetsControllerState;
}) {
  return state.metamask?.assetPreferences ?? defaultState.assetPreferences;
}

/**
 * Returns the custom assets (AssetsController state).
 *
 * @param state - Redux state object.
 * @param state.metamask - MetaMask slice.
 * @returns Custom assets map or empty object.
 */
export function getCustomAssets(state: { metamask?: AssetsControllerState }) {
  return state.metamask?.customAssets ?? defaultState.customAssets;
}

export function getSelectedCurrency(state: {
  metamask?: AssetsControllerState;
}) {
  return state.metamask?.selectedCurrency ?? defaultState.selectedCurrency;
}

/**
 * Returns the per-account first-load status from AssetsController state.
 *
 * @param state - Redux state object.
 * @param state.metamask - MetaMask slice.
 * @returns Loading status by account id, or undefined when no fetch has started.
 */
export function getAssetsLoadingStatus(state: {
  metamask?: Pick<AssetsControllerState, 'assetsLoadingStatus'>;
}) {
  return state.metamask?.assetsLoadingStatus;
}

/**
 * Returns the per-account background-load status from AssetsController state.
 *
 * @param state - Redux state object.
 * @param state.metamask - MetaMask slice.
 * @returns Background loading status by account id, or undefined when no fetch has started.
 */
export function getAssetsBackgroundLoadingStatus(state: {
  metamask?: Pick<AssetsControllerState, 'assetsBackgroundLoadingStatus'>;
}) {
  return state.metamask?.assetsBackgroundLoadingStatus;
}

/**
 * Account ids that belong to a group, read from the account tree.
 *
 * @param accountTreeState - AccountTreeController state.
 * @param groupId - Account group id.
 * @returns Account ids in the group.
 */
function getAccountIdsForGroup(
  accountTreeState: AccountTreeControllerState,
  groupId: string,
): string[] {
  const wallets = accountTreeState.accountTree?.wallets ?? {};
  for (const wallet of Object.values(wallets)) {
    const group = wallet?.groups?.[groupId as keyof typeof wallet.groups];
    if (group?.accounts) {
      return [...group.accounts];
    }
  }
  return [];
}

/**
 * Calculate aggregated fiat balance for a single account group from unified
 * AssetsController state.
 *
 * @param assetsControllerState - AssetsController state slice.
 * @param accountTreeState - AccountTreeController state.
 * @param groupId - Account group id.
 * @param enabledNetworkMap - Enabled networks map.
 * @returns Account group balance entry.
 */
export function getUnifiedBalanceForAccountGroup(
  assetsControllerState: AssetsControllerState,
  accountTreeState: AccountTreeControllerState,
  groupId: string,
  enabledNetworkMap: EnabledNetworkMap,
): AccountGroupBalance {
  const userCurrency = assetsControllerState.selectedCurrency ?? 'usd';
  const walletId = groupId.split('/')[0];
  const accountIds = getAccountIdsForGroup(accountTreeState, groupId);

  if (accountIds.length === 0) {
    return {
      walletId,
      groupId,
      totalBalanceInUserCurrency: 0,
      userCurrency,
    };
  }

  // `getAggregatedBalanceForAccount` resolves accounts from `accountIds`; the
  // selected-account argument is only a placeholder.
  const placeholderAccount = { id: accountIds[0] } as InternalAccount;
  const { totalBalanceInFiat = 0 } = getAggregatedBalanceForAccount(
    assetsControllerState,
    placeholderAccount,
    enabledNetworkMap,
    undefined,
    accountIds,
  );

  return {
    walletId,
    groupId,
    totalBalanceInUserCurrency: totalBalanceInFiat,
    userCurrency,
  };
}

/**
 * Gets non-EVM accounts assets rates.
 *
 * @param state - Redux state object.
 * @returns An object containing non-EVM assets per accounts.
 */
export { getMultichainAssetsRatesControllerConversionRates as getAssetsRates };

/**
 * Gets DeFi positions
 *
 * @param state - Redux state object.
 * @returns An object containing defi positions for all accounts
 */
export function getDefiPositions(
  state: DefiState,
): DeFiPositionsControllerState['allDeFiPositions'] {
  return state?.metamask?.allDeFiPositions;
}

/**
 * @deprecated use selectBalanceByAccountGroup instead
 */
export const getTokenBalancesEvm = createSelector(
  getTokensAcrossChainsByAccountAddressSelector,
  getNativeTokenCachedBalanceByChainIdSelector,
  getTokenBalances,
  (_state, accountAddress) => accountAddress,
  getMarketData,
  getCurrencyRates,
  getPreferences,
  getIsTokenNetworkFilterEqualCurrentNetwork,
  getCurrentNetwork,
  (
    selectedAccountTokensChains,
    nativeBalances,
    tokenBalances,
    selectedAccountAddress,
    marketData,
    currencyRates,
    preferences,
    isOnCurrentNetwork,
    currentNetwork,
  ) => {
    const { hideZeroBalanceTokens } = preferences;
    const selectedAccountTokenBalancesAcrossChains =
      tokenBalances[selectedAccountAddress];

    // we need to filter Testnets
    const isTestNetwork = TEST_CHAINS.includes(currentNetwork.chainId);
    const filteredAccountTokensChains = Object.fromEntries(
      Object.entries(selectedAccountTokensChains).filter(([chainId]) =>
        isTestNetwork
          ? TEST_CHAINS.includes(chainId as (typeof TEST_CHAINS)[number])
          : !TEST_CHAINS.includes(chainId as (typeof TEST_CHAINS)[number]),
      ),
    );
    const tokensWithBalance: TokenWithFiatAmount[] = [];
    Object.entries(filteredAccountTokensChains).forEach(
      ([stringChainKey, tokens]) => {
        const chainId = stringChainKey as Hex;
        const tokenList = tokens as Token[];
        tokenList.forEach((token: Token) => {
          const { isNative, address, decimals } = token;

          const balance =
            calculateTokenBalance({
              isNative,
              chainId,
              address: address as Hex,
              decimals,
              nativeBalances,
              selectedAccountTokenBalancesAcrossChains,
            }) || '0';

          const tokenFiatAmount = calculateTokenFiatAmount({
            token,
            chainId,
            balance,
            marketData,
            currencyRates,
          });

          // Respect the "hide zero balance" setting (when true):
          // - Native tokens should always display with zero balance when on the current network filter.
          // - Native tokens should not display with zero balance when on all networks filter
          // - ERC20 tokens with zero balances should respect the setting on both the current and all networks.

          // Respect the "hide zero balance" setting (when false):
          // - Native tokens should always display with zero balance when on the current network filter.
          // - Native tokens should always display with zero balance when on all networks filter
          // - ERC20 tokens always display with zero balance on both the current and all networks filter.
          if (
            !hideZeroBalanceTokens ||
            balance !== '0' ||
            (token.isNative && isOnCurrentNetwork)
          ) {
            // title is used for sorting. We override native ETH to Ethereum
            let title;
            if (token.isNative) {
              title = token.symbol === 'ETH' ? 'Ethereum' : token.symbol;
            } else {
              title = token.name || token.symbol;
            }

            tokensWithBalance.push({
              ...token,
              address: token.address as CaipAssetType,
              assetId: token.assetId as CaipAssetType | undefined,
              balance,
              tokenFiatAmount,
              chainId: chainId as CaipChainId,
              string: String(balance),
              secondary: 0,
              title,
            });
          }
        });
      },
    );
    return filterExcludedAssetList(tokensWithBalance);
  },
);

/**
 * @deprecated use getAllAssets instead
 */
export const getMultiChainAssets = createSelector(
  (_state, selectedAccount) => selectedAccount,
  getMultichainBalances,
  getMultiChainAssetsControllerAccountsAssets,
  getMultiChainAssetsControllerAssetsMetadata,
  getMultichainAssetsRatesControllerConversionRates,
  getPreferences,
  (
    selectedAccountAddress,
    multichainBalances,
    accountAssets,
    assetsMetadata,
    assetRates,
    preferences,
  ) => {
    const { hideZeroBalanceTokens } = preferences;
    const assetIds = accountAssets?.[selectedAccountAddress.id] || [];
    const balances = multichainBalances?.[selectedAccountAddress.id];

    const allAssets: TokenWithFiatAmount[] = [];
    assetIds.forEach((assetId: CaipAssetId) => {
      const { chainId } = parseCaipAssetType(assetId);
      const isNative = isNativeCaipAssetId(assetId);
      const balance = balances?.[assetId] || { amount: '0', unit: '' };
      const rate = assetRates?.[assetId]?.rate;

      const balanceInFiat = rate
        ? new BigNumber(balance.amount).times(rate).toNumber()
        : null;

      const assetMetadataFallback = {
        name: balance.unit,
        symbol: balance.unit || '',
        fungible: true,
        units: [{ name: assetId, symbol: balance.unit || '', decimals: 0 }],
      };

      const metadata = assetsMetadata[assetId] || assetMetadataFallback;
      const decimals = metadata.units[0]?.decimals || 0;
      if (!hideZeroBalanceTokens || balance.amount !== '0' || isNative) {
        allAssets.push({
          title: metadata.name,
          address: assetId,
          symbol: metadata.symbol,
          image: metadata.iconUrl,
          decimals,
          chainId,
          isNative,
          balance: balance.amount,
          secondary: balanceInFiat,
          string: '',
          tokenFiatAmount: balanceInFiat,
          isStakeable: false,
        });
      }
    });

    return allAssets;
  },
);

/**
 * Gets a {@link Token} (EVM or Multichain) owned by the passed account by address and chainId.
 *
 * @deprecated use getAllAssets instead
 * @param state - Redux state object
 * @param tokenAddress - Token address (Hex for EVM, or CaipAssetType for non-EVM)
 * @param chainId - Chain ID (Hex for EVM, or CaipChainId for non-EVM)
 * @param internalAccount - The account holding the token to search for
 * @returns Token object
 */
export const getTokenByAccountAndAddressAndChainId =
  createParameterizedSelector(100)(
    (state) => state,
    (_state, account: InternalAccount | undefined) => account,
    (
      _state,
      _account: InternalAccount | undefined,
      tokenAddress: Hex | CaipAssetType | string | undefined,
    ) => tokenAddress,
    (
      _state,
      _account: InternalAccount | undefined,
      _tokenAddress: Hex | CaipAssetType | string | undefined,
      _chainId: Hex | CaipChainId,
    ) => _chainId,
    (
      state,
      account: InternalAccount | undefined,
      tokenAddress: Hex | CaipAssetType | string | undefined,
      chainId: Hex | CaipChainId,
    ) => {
      const isEvm = isEvmChainId(chainId);
      if (!tokenAddress && !isEvm) {
        return null;
      }

      const accountToUse =
        account ??
        (isEvm
          ? getSelectedInternalAccount(state)
          : getInternalAccountBySelectedAccountGroupAndCaip(
              state,
              chainId as CaipChainId,
            ));

      if (!accountToUse) {
        return null;
      }

      const assetsToSearch = isEvm
        ? (getSelectedAccountTokensAcrossChains(state) as Record<
            Hex,
            TokenWithFiatAmount[]
          >)
        : (groupBy(
            getMultiChainAssets(state, accountToUse),
            'chainId',
          ) as Record<CaipChainId, TokenWithFiatAmount[]>);

      const result = findAssetByAddress(assetsToSearch, tokenAddress, chainId);

      return result;
    },
  );

const zeroBalanceAssetFallback = { amount: 0, unit: '' };

/**
 * @deprecated use selectBalanceByAccountGroup instead
 */
export const getMultichainAggregatedBalance = createSelector(
  (_state, selectedAccount) => selectedAccount,
  getMultichainBalances,
  getMultiChainAssetsControllerAccountsAssets,
  getMultichainAssetsRatesControllerConversionRates,
  (selectedAccountAddress, multichainBalances, accountAssets, assetRates) => {
    const { id } = selectedAccountAddress ?? {};
    const assetIds = id ? accountAssets?.[id] || [] : [];
    const balances = id ? multichainBalances?.[id] : {};

    let aggregatedBalance = new BigNumber(0);

    assetIds.forEach((assetId: CaipAssetId) => {
      const balance = balances?.[assetId] || zeroBalanceAssetFallback;
      const rate = assetRates?.[assetId]?.rate || '0';
      const balanceInFiat = new BigNumber(balance.amount).times(rate);

      aggregatedBalance = aggregatedBalance.plus(balanceInFiat);
    });

    return aggregatedBalance.toNumber();
  },
);

export const getHistoricalMultichainAggregatedBalance = createDeepEqualSelector(
  (_state, selectedAccount: { id: string }) => selectedAccount,
  getMultichainBalances,
  getMultiChainAssetsControllerAccountsAssets,
  getMultichainAssetsRatesControllerConversionRates,
  (
    selectedAccountAddress: { id: string },
    multichainBalances: Record<
      string,
      Record<string, { amount: string; unit: string }>
    >,
    accountAssets: Record<string, string[]>,
    assetRates: ReturnType<
      typeof getMultichainAssetsRatesControllerConversionRates
    >,
  ) => {
    const assetIds = accountAssets?.[selectedAccountAddress.id] || [];
    const balances = multichainBalances?.[selectedAccountAddress.id];

    // Initialize historical balances object with zeros
    const historicalBalances = {
      PT1H: { balance: 0, percentChange: 0, amountChange: 0 },
      P1D: { balance: 0, percentChange: 0, amountChange: 0 },
      P7D: { balance: 0, percentChange: 0, amountChange: 0 },
      P14D: { balance: 0, percentChange: 0, amountChange: 0 },
      P30D: { balance: 0, percentChange: 0, amountChange: 0 },
      P200D: { balance: 0, percentChange: 0, amountChange: 0 },
      P1Y: { balance: 0, percentChange: 0, amountChange: 0 },
    };
    type HistoricalBalances = typeof historicalBalances;

    // Track total current balance for calculating overall percent changes
    let totalCurrentBalance = new BigNumber(0);

    assetIds.forEach((assetId: string) => {
      const balance = balances?.[assetId] || zeroBalanceAssetFallback;
      const assetRate = assetRates?.[assetId as keyof typeof assetRates];

      if (!assetRate?.marketData?.pricePercentChange) {
        return;
      }

      if (assetRate.rate) {
        const { pricePercentChange } = assetRate.marketData;
        // Calculate current balance in fiat
        const currentBalanceInFiat = new BigNumber(balance.amount).times(
          assetRate.rate || '0',
        );

        // Add to total current balance
        totalCurrentBalance = totalCurrentBalance.plus(currentBalanceInFiat);

        // For each time period, reconstruct the historical balance for that period, based on current balance and percent change
        Object.entries(pricePercentChange).forEach(
          ([period, percentChange]) => {
            if (period in historicalBalances) {
              // Calculate historical balance by adjusting current balance by the percent change
              const historicalBalance = currentBalanceInFiat
                .div(Number((1 + (percentChange as number) / 100).toFixed(8)))
                .toNumber();

              // aggregated the historical balance for that period with the running balance from the other balance
              historicalBalances[period as keyof HistoricalBalances].balance +=
                historicalBalance;
            }
          },
        );
      }
    });

    // Calculate overall percent and amount change for each historical period
    const totalCurrentBalanceNum = totalCurrentBalance.toNumber();

    Object.entries(historicalBalances).forEach(([_period, data]) => {
      if (totalCurrentBalanceNum !== 0) {
        // Calculate amount change (current - historical)
        const amountChange = totalCurrentBalanceNum - data.balance;

        // Calculate percent change relative to historical balance
        const percentChange = (amountChange / data.balance) * 100;

        // Round to 8 decimal places for precision
        data.amountChange = Number(amountChange.toFixed(8));
        data.percentChange = Number(percentChange.toFixed(8));
      }
    });

    return historicalBalances;
  },
);

/**
 * Gets the CAIP asset type of the native token of the current network.
 *
 * @param state - Redux state object
 * @param selectedAccount - Selected account
 * @returns CAIP asset type of the native token, or undefined if no native token is found
 */
export const getMultichainNativeAssetType = createSelector(
  getSelectedInternalAccount,
  getMultiChainAssetsControllerAccountsAssets,
  getSelectedMultichainNetworkConfiguration,
  (selectedAccount, accountAssets, currentNetwork) => {
    const assetTypes = accountAssets?.[selectedAccount.id] || [];
    const nativeAssetType = assetTypes.find((assetType) => {
      const { chainId } = parseCaipAssetType(assetType);
      return (
        chainId === currentNetwork.chainId && isNativeCaipAssetId(assetType)
      );
    });

    return nativeAssetType;
  },
);

/**
 * Gets the balance of the native token of the current network for the selected account.
 *
 * @deprecated use selectBalanceByAccountGroup instead
 * @param state - Redux state object
 * @param selectedAccount - Selected account
 * @returns Balance of the native token, or fallbacks to { amount: 0, unit: '' } if no native token is found
 */
export const getMultichainNativeTokenBalance = createSelector(
  (_state, selectedAccount) => selectedAccount,
  getMultichainBalances,
  getMultichainNativeAssetType,
  (selectedAccountAddress, multichainBalances, nativeAssetType) => {
    if (!selectedAccountAddress) {
      return zeroBalanceAssetFallback;
    }

    const balances = multichainBalances?.[selectedAccountAddress.id];

    if (!nativeAssetType || !balances?.[nativeAssetType]) {
      return zeroBalanceAssetFallback;
    }

    return balances[nativeAssetType];
  },
);

// Aggregated balance selectors using core pure function
/**
 * Returns the `metamask` slice with a safe empty fallback.
 *
 * @param state - Redux state used by balance selectors.
 * @returns The `metamask` slice or an empty object.
 */
const getMetamaskState = (state: BalanceCalculationState) =>
  state.metamask ?? EMPTY_OBJECT;

const defaultAccountTreeState = getDefaultAccountTreeControllerState();

// Renamed for clarity
/**
 * Derives the minimal Account Tree payload needed by core balance functions.
 * Provides stable empty fallbacks for memoization resilience.
 *
 * @param state
 */
const selectAccountTreeStateForBalances = createDeepEqualSelector(
  [
    (state: BalanceCalculationState) => getMetamaskState(state).accountTree,

    (state: BalanceCalculationState) =>
      getMetamaskState(state).selectedAccountGroup,

    (state: BalanceCalculationState) =>
      getMetamaskState(state).isAccountTreeSyncingInProgress,

    (state: BalanceCalculationState) =>
      getMetamaskState(state).hasAccountTreeSyncingSyncedAtLeastOnce,

    (state: BalanceCalculationState) =>
      getMetamaskState(state).accountGroupsMetadata,

    (state: BalanceCalculationState) =>
      getMetamaskState(state).accountWalletsMetadata,
  ],
  (
    accountTree,
    selectedAccountGroup,
    isAccountTreeSyncingInProgress,
    hasAccountTreeSyncingSyncedAtLeastOnce,
    accountGroupsMetadata,
    accountWalletsMetadata,
  ): AccountTreeControllerState => ({
    accountTree: accountTree ?? defaultAccountTreeState.accountTree,
    selectedAccountGroup:
      selectedAccountGroup ?? defaultAccountTreeState.selectedAccountGroup,
    isAccountTreeSyncingInProgress:
      isAccountTreeSyncingInProgress ??
      defaultAccountTreeState.isAccountTreeSyncingInProgress,
    hasAccountTreeSyncingSyncedAtLeastOnce:
      hasAccountTreeSyncingSyncedAtLeastOnce ??
      defaultAccountTreeState.hasAccountTreeSyncingSyncedAtLeastOnce,
    accountGroupsMetadata:
      accountGroupsMetadata ?? defaultAccountTreeState.accountGroupsMetadata,
    accountWalletsMetadata:
      accountWalletsMetadata ?? defaultAccountTreeState.accountWalletsMetadata,
  }),
);

/**
 * Picks internal accounts with defaults in the shape expected by core.
 *
 * @param state
 */
const selectAccountsStateForBalances = createSelector(
  [
    (state: BalanceCalculationState) =>
      getMetamaskState(state).internalAccounts,
    (state: BalanceCalculationState) => getAccountIdByAddress(state),
  ],
  (internalAccounts, accountIdByAddress) => ({
    internalAccounts: internalAccounts ?? { accounts: {}, selectedAccount: '' },
    accountIdByAddress: accountIdByAddress ?? {},
  }),
);

/**
 * Wraps token balances for core balance computations.
 */
const selectTokenBalancesStateForBalances = createSelector(
  [getTokenBalances],
  (tokenBalances) => ({
    tokenBalances: filterExcludedTokenBalances(tokenBalances),
  }),
);

/**
 * Exposes market data (rates) for core balance computations.
 */
const selectTokenRatesStateForBalances = createSelector(
  [getMarketData],
  (marketData) => ({
    marketData,
  }),
);

/**
 * Provides conversion rates for legacy balance computations.
 * `historicalPrices` is always empty: MultichainAssetsRatesController was
 * removed and chart/history data is fetched via the Price API instead.
 */
const selectMultichainRatesStateForBalances = createSelector(
  [getMultichainAssetsRatesControllerConversionRates],
  (conversionRates) => ({
    conversionRates: conversionRates ?? EMPTY_OBJECT,
    historicalPrices: EMPTY_OBJECT,
  }),
);

/**
 * Wraps multichain balances for core balance computations.
 */
const selectMultichainBalancesStateForBalances = createSelector(
  [getMultichainBalances],
  (balances) => ({ balances }),
);

/**
 * Wraps multichain assets for core balance computations.
 */
const selectMultichainAssetsStateForBalances = createSelector(
  [
    getMultiChainAssetsControllerAccountsAssets,
    getMultiChainAssetsControllerAssetsMetadata,
    getMultiChainAssetsControllerAllIgnoredAssets,
  ],
  (accountsAssets, assetsMetadata, allIgnoredAssets) => ({
    accountsAssets,
    assetsMetadata,
    allIgnoredAssets,
  }),
);

/**
 * Normalizes tokens state and supplies explicit empty maps for optional pieces.
 *
 * @param state - Redux state providing `metamask.allTokens`.
 */
const selectTokensStateForBalances = createSelector(
  [getTokensControllerAllTokens],
  (allTokens) => ({
    allTokens: allTokens ?? EMPTY_OBJECT,
    allIgnoredTokens: EMPTY_OBJECT,
    allDetectedTokens: EMPTY_OBJECT,
  }),
);

/**
 * Exposes current user currency and currency rates with safe defaults.
 */
const selectCurrencyRateStateForBalances = createSelector(
  [getCurrentCurrency, getCurrencyRates],
  (currentCurrency, currencyRates) => ({
    currentCurrency: currentCurrency ?? 'usd',
    currencyRates: currencyRates ?? EMPTY_OBJECT,
  }),
);

/**
 * Reconstruct AssetsController from flattened state
 */
const selectAssetsControllerStateForBalances = createSelector(
  [
    getAssetsInfo,
    getAssetsBalance,
    getAssetsPrice,
    getAssetPreferences,
    getCustomAssets,
    getSelectedCurrency,
  ],
  (
    assetsInfo,
    assetsBalance,
    assetsPrice,
    assetPreferences,
    customAssets,
    selectedCurrency,
  ): AssetsControllerState => ({
    assetsInfo,
    assetsBalance,
    assetsPrice,
    assetPreferences,
    customAssets,
    selectedCurrency,
  }),
);

/**
 * Aggregates balances for all wallets and groups from unified AssetsController
 * state via `@metamask/assets-controller` `calculateBalanceForAllWallets`.
 *
 * @param state - Redux state from which the required slices are derived.
 * @returns Aggregated balances structure for all wallets and groups.
 */
export const selectBalanceForAllWallets = createDeepEqualSelector(
  [
    selectAssetsControllerStateForBalances,
    selectAccountTreeStateForBalances,
    getEnabledNetworks,
  ],
  (assetsControllerState, accountTreeState, enabledNetworkMap) =>
    calculateBalanceForAllWalletsFromUnified(
      augmentAssetControllersState(assetsControllerState),
      accountTreeState,
      enabledNetworkMap,
    ),
);

/**
 * Computes balance change for the currently selected account group.
 * Returns null when no group is selected.
 *
 * @param period - Balance change period.
 */
export const selectBalanceChangeBySelectedAccountGroup = (
  period: BalanceChangePeriod,
) =>
  createSelector(
    [
      selectAssetsControllerStateForBalances,
      selectAccountTreeStateForBalances,
      getEnabledNetworks,
    ],
    (
      assetsControllerState,
      accountTreeState,
      enabledNetworkMap,
    ): BalanceChangeResult | null => {
      const groupId = accountTreeState?.selectedAccountGroup;
      if (!groupId) {
        return null;
      }
      return calculateBalanceChangeForAccountGroupFromUnified(
        augmentAssetControllersState(assetsControllerState),
        accountTreeState,
        groupId,
        period,
        enabledNetworkMap,
      );
    },
  );

/**
 * Creates an enabledNetworkMap from all non-test networks for balance calculations.
 * This selector combines EVM and non-EVM mainnet networks (excluding testnets and custom testnets)
 * and formats them into the enabledNetworkMap structure expected by calculateBalanceForAllWallets.
 *
 * @param state - Redux state containing network configurations.
 * @returns EnabledNetworkMap with all non-test networks enabled across all namespaces.
 */
const selectAllMainnetNetworksEnabledMap = createSelector(
  [getNonTestNetworks],
  (nonTestNetworks) => {
    const enabledNetworkMap: Record<string, Record<string, boolean>> = {};

    nonTestNetworks.forEach((network) => {
      const { caipChainId } = network;
      const { namespace, reference } = parseCaipChainId(caipChainId);

      if (!enabledNetworkMap[namespace]) {
        enabledNetworkMap[namespace] = {};
      }

      // Fix: Convert reference to proper format for calculateBalanceForAllWallets
      if (namespace === KnownCaipNamespace.Eip155) {
        // For EVM chains, use hex format (e.g., "1" → "0x1")
        const chainIdHex = toHex(reference);
        enabledNetworkMap[namespace][chainIdHex] = true;
      } else {
        // For non-EVM chains, use full CAIP chainId as key
        enabledNetworkMap[namespace][caipChainId] = true;
      }
    });

    return enabledNetworkMap;
  },
);

/**
 * Safely extracts a balance value from an object with a fallback default.
 * Uses @metamask/utils hasProperty for robust property checking.
 *
 * @param obj - The object to extract the balance from
 * @param prop - The property name containing the balance
 * @param defaultValue - The default value to return if extraction fails
 * @returns The balance value or the default value
 */
function getBalanceOrDefault(
  obj: unknown,
  prop: string,
  defaultValue: string,
): string {
  return isObject(obj) &&
    hasProperty(obj, prop) &&
    typeof obj[prop] === 'string'
    ? (obj[prop] as string)
    : defaultValue;
}

/**
 * Determines whether the selected account group has any tokens (native or non-native).
 * This determines whether to show the balance UI or the "Fund Your Wallet" empty state.
 *
 * Checks for:
 * - Native token balances (ETH, MATIC, SOL, BTC, etc.)
 * - Non-native token balances (ERC-20, SPL tokens, etc.)
 *
 * Without tokens, users cannot transact, so we show the empty state to prompt funding.
 *
 * @param state - Redux state containing account tree, balances, and assets.
 * @returns true if the account group has any non-zero token balances, false otherwise.
 */
export const selectAccountGroupBalanceForEmptyState = createSelector(
  [
    selectAccountTreeStateForBalances,
    selectAccountsStateForBalances,
    selectTokenBalancesStateForBalances,
    selectMultichainBalancesStateForBalances,
    selectAllMainnetNetworksEnabledMap,
    getAccountTrackerControllerAccountsByChainId,
  ],
  (
    accountTreeState,
    accountsState,
    tokenBalancesState,
    multichainBalancesState,
    allMainnetNetworksMap,
    accountsByChainId,
  ): boolean => {
    const selectedGroupId = accountTreeState?.selectedAccountGroup;
    if (!selectedGroupId) {
      return false;
    }

    // Get accounts in the selected group from accountTreeState
    const accountTree = accountTreeState?.accountTree;
    if (!accountTree?.wallets) {
      return false;
    }

    // Find the group in the account tree to get account IDs
    let groupAccountIds: string[] = [];
    for (const treeWallet of Object.values(accountTree.wallets)) {
      if (treeWallet.groups[selectedGroupId]) {
        groupAccountIds = treeWallet.groups[selectedGroupId].accounts || [];
        break;
      }
    }

    if (groupAccountIds.length === 0) {
      return false;
    }

    // Create a set for faster lookups
    const groupAccountIdsSet = new Set(groupAccountIds);
    const groupAddresses = new Set<string>();

    // Extract addresses from accountsState for accounts in this group
    Object.entries(accountsState.internalAccounts?.accounts || {}).forEach(
      ([accountId, account]) => {
        if (groupAccountIdsSet.has(accountId) && account?.address) {
          groupAddresses.add(account.address.toLowerCase());
        }
      },
    );

    // Get mainnet EVM and non-EVM chain IDs for filtering
    const mainnetEvmChainIds = new Set(
      Object.keys(allMainnetNetworksMap?.eip155 || {}),
    );
    const mainnetNonEvmChainIds = new Set(
      [
        KnownCaipNamespace.Solana,
        KnownCaipNamespace.Bip122,
        KnownCaipNamespace.Stellar,
        KnownCaipNamespace.Tron,
      ].flatMap((namespace) =>
        Object.keys(allMainnetNetworksMap?.[namespace] || {}),
      ),
    );

    // Check EVM native token balances from accountsByChainId (only for accounts in this group and mainnet chains)
    const hasEvmBalance = Object.entries(accountsByChainId || {}).some(
      ([chainId, chainAccounts]) => {
        // Only check mainnet chains
        if (!mainnetEvmChainIds.has(chainId)) {
          return false;
        }
        if (!isObject(chainAccounts)) {
          return false;
        }
        return Object.entries(chainAccounts).some(([address, account]) => {
          // Only check accounts that belong to the selected group
          if (!groupAddresses.has(address.toLowerCase())) {
            return false;
          }
          if (!isObject(account)) {
            return false;
          }
          const balanceValue = getBalanceOrDefault(account, 'balance', '0x0');
          // Use isEmptyHexString to properly handle all hex zero formats (0x0, 0x, etc.)
          return !isEmptyHexString(balanceValue);
        });
      },
    );

    // Check multichain balances for any non-zero non-EVM native token balances (only for accounts in this group and mainnet chains)
    const hasNonEvmBalance = Object.entries(
      multichainBalancesState?.balances || {},
    ).some(([accountId, accountBalances]) => {
      // Only check accounts that belong to the selected group
      if (!groupAccountIdsSet.has(accountId)) {
        return false;
      }
      if (!isObject(accountBalances)) {
        return false;
      }
      return Object.entries(accountBalances).some(([assetId, balanceData]) => {
        // Extract chainId from the asset ID (format: "chainId/assetType")
        const chainId = assetId.split('/')[0];
        // Only check mainnet chains
        if (!mainnetNonEvmChainIds.has(chainId)) {
          return false;
        }
        if (!isObject(balanceData)) {
          return false;
        }
        const balanceValue = getBalanceOrDefault(balanceData, 'amount', '0');
        // Use isZeroAmount to properly handle decimal zeros like "0.0", "0.00", etc.
        return !isZeroAmount(balanceValue);
      });
    });

    // Check ERC-20 token balances (only for accounts in this group and mainnet chains)
    const hasErc20Tokens = Object.entries(
      tokenBalancesState?.tokenBalances || {},
    ).some(([address, accountTokenBalances]) => {
      // Only check accounts that belong to the selected group
      if (!groupAddresses.has(address.toLowerCase())) {
        return false;
      }
      if (!isObject(accountTokenBalances)) {
        return false;
      }
      // Check all chains for this account
      return Object.entries(accountTokenBalances).some(
        ([chainId, chainBalances]) => {
          // Only check mainnet chains
          if (!mainnetEvmChainIds.has(chainId)) {
            return false;
          }
          if (!isObject(chainBalances)) {
            return false;
          }
          // Check all tokens on this chain
          return Object.values(chainBalances).some((balance) => {
            if (typeof balance !== 'string') {
              return false;
            }
            // Use isEmptyHexString to check if token balance is non-zero (0x0, 0x, etc.)
            return !isEmptyHexString(balance);
          });
        },
      );
    });

    return hasEvmBalance || hasNonEvmBalance || hasErc20Tokens;
  },
);

/**
 * Determines whether balance data has loaded for the selected account group.
 * A missing balance record means the wallet can still be hydrating, so the UI
 * should avoid showing the zero-balance empty state until a zero is confirmed.
 *
 * @param state - Redux state containing account tree, accounts, and balances.
 * @returns true if the account group has at least one mainnet balance record.
 */
export const selectAccountGroupBalanceIsLoadedForEmptyState = createSelector(
  [
    selectAccountTreeStateForBalances,
    selectAccountsStateForBalances,
    selectMultichainBalancesStateForBalances,
    selectAllMainnetNetworksEnabledMap,
    getAccountTrackerControllerAccountsByChainId,
  ],
  (
    accountTreeState,
    accountsState,
    multichainBalancesState,
    allMainnetNetworksMap,
    accountsByChainId,
  ): boolean => {
    const selectedGroupId = accountTreeState?.selectedAccountGroup;
    if (!selectedGroupId) {
      return false;
    }

    const accountTree = accountTreeState?.accountTree;
    if (!accountTree?.wallets) {
      return false;
    }

    let groupAccountIds: string[] = [];
    for (const treeWallet of Object.values(accountTree.wallets)) {
      if (treeWallet.groups[selectedGroupId]) {
        groupAccountIds = treeWallet.groups[selectedGroupId].accounts || [];
        break;
      }
    }

    if (groupAccountIds.length === 0) {
      return false;
    }

    const groupAccountIdsSet = new Set(groupAccountIds);
    const groupEvmAddresses = new Set<string>();
    const groupNonEvmAccountIds = new Set<string>();

    Object.entries(accountsState.internalAccounts?.accounts || {}).forEach(
      ([accountId, account]) => {
        if (!groupAccountIdsSet.has(accountId)) {
          return;
        }

        if (isEvmAccountType(account.type) && account.address) {
          groupEvmAddresses.add(account.address.toLowerCase());
          return;
        }

        groupNonEvmAccountIds.add(accountId);
      },
    );

    const mainnetEvmChainIds = new Set(
      Object.keys(allMainnetNetworksMap?.eip155 || {}),
    );
    const mainnetNonEvmChainIds = new Set(
      [
        KnownCaipNamespace.Solana,
        KnownCaipNamespace.Bip122,
        KnownCaipNamespace.Stellar,
        KnownCaipNamespace.Tron,
      ].flatMap((namespace) =>
        Object.keys(allMainnetNetworksMap?.[namespace] || {}),
      ),
    );

    const hasLoadedEvmBalance = Object.entries(accountsByChainId || {}).some(
      ([chainId, chainAccounts]) => {
        if (!mainnetEvmChainIds.has(chainId) || !isObject(chainAccounts)) {
          return false;
        }

        return Object.keys(chainAccounts).some((address) =>
          groupEvmAddresses.has(address.toLowerCase()),
        );
      },
    );

    const hasLoadedNonEvmBalance = Object.entries(
      multichainBalancesState?.balances || {},
    ).some(([accountId, accountBalances]) => {
      if (!groupNonEvmAccountIds.has(accountId) || !isObject(accountBalances)) {
        return false;
      }

      return Object.keys(accountBalances).some((assetId) => {
        const chainId = assetId.split('/')[0];
        return mainnetNonEvmChainIds.has(chainId);
      });
    });

    return hasLoadedEvmBalance || hasLoadedNonEvmBalance;
  },
);

/**
 * Whether AssetsController is still running the first asset load for any
 * account in the selected account group. Later refreshes are not tracked, so
 * this only covers the initial load after an account is added or unlocked.
 *
 * @param state - Redux state containing the account tree and AssetsController state.
 * @returns True while the selected account group's first load is in progress.
 */
export const selectIsAssetsLoadingForSelectedAccountGroup = createSelector(
  [getAssetsLoadingStatus, selectAccountTreeStateForBalances],
  (assetsLoadingStatus, accountTreeState): boolean =>
    getIsAssetsLoadingForSelectedAccountGroup(
      { assetsLoadingStatus },
      accountTreeState,
    ),
);

/**
 * Whether the selected account group's complete asset load has settled.
 *
 * An absent status means the first load has not started yet. Treating that as
 * loaded briefly exposes placeholder zero balances before the controller marks
 * the accounts as loading. The account tree and background phase must also
 * settle because SRP import discovers accounts asynchronously and the
 * background phase supplies the remaining RPC/Snap assets, metadata, prices,
 * and warnings.
 *
 * @param state - Redux state containing the account tree and AssetsController state.
 * @returns True once the initial and background loads have settled.
 */
export const selectAssetsHaveLoadedForSelectedAccountGroup = createSelector(
  [
    getAssetsLoadingStatus,
    getAssetsBackgroundLoadingStatus,
    selectAccountTreeStateForBalances,
  ],
  (
    assetsLoadingStatus,
    assetsBackgroundLoadingStatus,
    accountTreeState,
  ): boolean => {
    const selectedGroupId = accountTreeState.selectedAccountGroup;
    if (!selectedGroupId || accountTreeState.isAccountTreeSyncingInProgress) {
      return false;
    }

    const statuses = Object.values(
      getAccountGroupLoadingStatus(
        { assetsLoadingStatus },
        accountTreeState,
        selectedGroupId,
      ),
    );

    const initialLoadHasSettled =
      statuses.length > 0 && statuses.every((status) => status === 'loaded');
    const backgroundLoadIsRunning =
      getIsAssetsBackgroundLoadingForSelectedAccountGroup(
        { assetsBackgroundLoadingStatus },
        accountTreeState,
      );

    return initialLoadHasSettled && !backgroundLoadIsRunning;
  },
);

/**
 * Selects the selected account group's balance entry from the aggregated
 * balances output, returning a minimal fallback when not present.
 *
 * @param state - Redux state used to read selection and aggregated balances.
 */
export const selectBalanceBySelectedAccountGroup = createSelector(
  [selectAccountTreeStateForBalances, selectBalanceForAllWallets],
  (accountTreeState, allBalances) => {
    const selectedGroupId = accountTreeState?.selectedAccountGroup;
    if (!selectedGroupId) {
      return null;
    }
    const walletId = selectedGroupId.split('/')[0];
    const wallet = allBalances.wallets[walletId] ?? null;
    const { userCurrency } = allBalances;
    if (!wallet?.groups[selectedGroupId]) {
      return {
        walletId,
        groupId: selectedGroupId,
        totalBalanceInUserCurrency: 0,
        userCurrency,
      };
    }
    return wallet.groups[selectedGroupId];
  },
);

/**
 * Aggregated fiat balance for the selected account group from unified
 * AssetsController state.
 *
 * @param state - Redux state object.
 * @returns Account group balance or null when no group is selected.
 */
export const selectUnifiedBalanceBySelectedAccountGroup = createSelector(
  [
    selectAssetsControllerStateForBalances,
    selectAccountTreeStateForBalances,
    getEnabledNetworks,
  ],
  (assetsControllerState, accountTreeState, enabledNetworkMap) => {
    const selectedGroupId = accountTreeState?.selectedAccountGroup;
    if (!selectedGroupId) {
      return null;
    }

    return getUnifiedBalanceForAccountGroup(
      augmentAssetControllersState(assetsControllerState),
      accountTreeState,
      selectedGroupId,
      enabledNetworkMap,
    );
  },
);

/**
 * Returns a function that computes the selected account group's unified
 * balance for any set of enabled networks. Same calculation as
 * {@link selectUnifiedBalanceBySelectedAccountGroup}, for a given network map.
 *
 * @param state - Redux state object.
 * @returns A function from an enabled network map to the group balance, or
 * null when no group is selected.
 */
export const selectUnifiedBalanceGetterBySelectedAccountGroup = createSelector(
  [selectAssetsControllerStateForBalances, selectAccountTreeStateForBalances],
  (assetsControllerState, accountTreeState) =>
    (enabledNetworkMap: EnabledNetworkMap) => {
      const selectedGroupId = accountTreeState?.selectedAccountGroup;
      if (!selectedGroupId) {
        return null;
      }

      return getUnifiedBalanceForAccountGroup(
        augmentAssetControllersState(assetsControllerState),
        accountTreeState,
        selectedGroupId,
        enabledNetworkMap,
      );
    },
);

export const selectBalanceByAccountGroup = (groupId: string) =>
  createSelector([selectBalanceForAllWallets], (allBalances) => {
    const walletId = groupId.split('/')[0];
    const wallet = allBalances.wallets[walletId] ?? null;
    const { userCurrency } = allBalances;
    if (!wallet?.groups[groupId]) {
      return {
        walletId,
        groupId,
        totalBalanceInUserCurrency: 0,
        userCurrency,
      };
    }
    return wallet.groups[groupId];
  });

/**
 * Returns a summary for a wallet's balance and its groups, with zeroed fallback
 * when the wallet entry does not exist in the aggregated output.
 *
 * @param walletId - Wallet identifier.
 */
export const selectBalanceByWallet = (walletId: string) =>
  createSelector([selectBalanceForAllWallets], (allBalances) => {
    const wallet = allBalances.wallets[walletId] ?? null;
    const { userCurrency } = allBalances;

    if (!wallet) {
      return {
        walletId,
        totalBalanceInUserCurrency: 0,
        userCurrency,
        groups: {},
      };
    }

    return {
      walletId,
      totalBalanceInUserCurrency: wallet.totalBalanceInUserCurrency,
      userCurrency,
      groups: wallet.groups,
    };
  });

const getStateForAssetSelector = createSelector(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- There is no type for the root state
  (state: any) => state.metamask,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- There is no type for the root state
  (metamask: any) => {
    const initialState = {
      selectedAccountGroup: metamask.selectedAccountGroup,
      accountTree: metamask.accountTree,
      internalAccounts: metamask.internalAccounts,
      allTokens: getTokensControllerAllTokens({ metamask }),
      allIgnoredTokens: getTokensControllerAllIgnoredTokens({ metamask }),
      tokenBalances: getTokenBalancesControllerTokenBalances({ metamask }),
      marketData: getTokenRatesControllerMarketData({ metamask }),
      currencyRates: getCurrencyRateControllerCurrencyRates({ metamask }),
      currentCurrency: getCurrencyRateControllerCurrentCurrency({ metamask }),
      networkConfigurationsByChainId: metamask.networkConfigurationsByChainId,
      accountsByChainId: getAccountTrackerControllerAccountsByChainId({
        metamask,
      }),
    };

    const multichainState = {
      accountsAssets: getMultiChainAssetsControllerAccountsAssets({ metamask }),
      assetsMetadata: getMultiChainAssetsControllerAssetsMetadata({ metamask }),
      allIgnoredAssets: getMultiChainAssetsControllerAllIgnoredAssets({
        metamask,
      }),
      balances: getMultiChainBalancesControllerBalances({ metamask }),
      conversionRates: getMultichainAssetsRatesControllerConversionRates({
        metamask,
      }),
    };

    return {
      ...initialState,
      ...multichainState,
    } as AssetListState;
  },
);

export const getAssetsBySelectedAccountGroup = createDeepEqualSelector(
  getStateForAssetSelector,
  (assetListState: AssetListState) =>
    filterExcludedAssets(selectAssetsBySelectedAccountGroup(assetListState)),
);

/**
 * Assets for the selected account group, filtered to enabled networks only.
 * The polled total only covers enabled networks, so the live delta must too,
 * or moves on hidden networks drift the total from the network pill.
 */
export const getEnabledAssetsBySelectedAccountGroup = createSelector(
  [getAssetsBySelectedAccountGroup, getAllEnabledNetworksForAllNamespaces],
  (assetsByChain, enabledChainIds): Asset[] => {
    return Object.entries(assetsByChain ?? {})
      .filter(([chainId]) => enabledChainIds.includes(chainId))
      .flatMap(([, chainAssets]) => chainAssets);
  },
);

export const getSelectedAccountGroupNetworkGenerationKey = createSelector(
  [getSelectedAccountGroup, getAllEnabledNetworksForAllNamespaces],
  (selectedAccountGroup, allEnabledNetworksForAllNamespaces) =>
    selectedAccountGroup
      ? `${selectedAccountGroup}:${[...allEnabledNetworksForAllNamespaces]
          .sort()
          .join(',')}`
      : undefined,
);

export const getAssetsBySelectedAccountGroupIncludingHidden =
  createDeepEqualSelector(
    getStateForAssetSelector,
    (assetListState: AssetListState) =>
      filterExcludedAssets(
        selectAssetsBySelectedAccountGroup({
          ...assetListState,
          allIgnoredTokens: EMPTY_OBJECT,
          allIgnoredAssets: EMPTY_OBJECT,
        }),
      ),
  );

const EMPTY_ACCOUNT_GROUP_ASSETS: AccountGroupAssets = {};

const selectAllAssetsGrouped = createSelector(
  getStateForAssetSelector,
  (assetListState: AssetListState) => selectAllAssets(assetListState),
);

const EMPTY_ASSETS_BY_GROUP: Record<string, AccountGroupAssets> = {};

/**
 * Assets for every account group, with excluded homonym tokens removed.
 * Sidebar totals add a streamed-price delta computed from these rows.
 *
 * @returns Per-group, per-chain asset rows.
 */
export const getAssetsByAllAccountGroups = createDeepEqualSelector(
  selectAllAssetsGrouped,
  (allAssets): Record<string, AccountGroupAssets> => {
    if (!allAssets || typeof allAssets !== 'object') {
      return EMPTY_ASSETS_BY_GROUP;
    }

    const filtered: Record<string, AccountGroupAssets> = {};
    for (const [groupId, assets] of Object.entries(
      allAssets as Record<string, AccountGroupAssets>,
    )) {
      filtered[groupId] = filterExcludedAssets(
        assets ?? EMPTY_ACCOUNT_GROUP_ASSETS,
      );
    }
    return filtered;
  },
);

/**
 * Assets by account group, with the selected group using the same asset rows
 * as the header total. Other groups use their own rows, so an account you are
 * not viewing still moves when one of its assets ticks.
 */
export const getAssetsByAccountGroupForLiveTotals = createSelector(
  [
    getAssetsByAllAccountGroups,
    getSelectedAccountGroup,
    getAssetsBySelectedAccountGroup,
  ],
  (assetsByGroup, selectedGroupId, selectedGroupAssets) => {
    return selectedGroupId
      ? { ...assetsByGroup, [selectedGroupId]: selectedGroupAssets }
      : assetsByGroup;
  },
);

/**
 * All state needed by useAccountGroupLiveTotal: enabled assets, polled balance,
 * currency, and hasBalance flag. The hook only needs to read this selector and
 * apply the live price delta.
 */
export const getAccountGroupLiveTotalState = createSelector(
  [
    getEnabledAssetsBySelectedAccountGroup,
    selectUnifiedBalanceBySelectedAccountGroup,
  ],
  (assets, selectedGroupBalance) => ({
    assets,
    polledTotal: selectedGroupBalance?.totalBalanceInUserCurrency,
    currency: selectedGroupBalance?.userCurrency,
    hasBalance:
      selectedGroupBalance !== null && selectedGroupBalance !== undefined,
  }),
);

const selectAllAssetsGroupedIncludingHidden = createSelector(
  getStateForAssetSelector,
  (assetListState: AssetListState) =>
    selectAllAssets({
      ...assetListState,
      allIgnoredTokens: EMPTY_OBJECT,
      allIgnoredAssets: EMPTY_OBJECT,
    }),
);

/**
 * Assets for a specific account group. Used when a confirmation has an
 * `accountOverride` so the Pay-with list reflects that account's holdings
 * instead of the globally selected account group.
 *
 * Memoized so `filterExcludedAssets` (which allocates a new object whenever
 * Arc/Stable chain keys are present) does not return a fresh reference on
 * every call — that would infinite-re-render consumers using inline
 * `useSelector` (e.g. Add funds with a From override).
 *
 * @param state - Redux state.
 * @param accountGroupId - Account group to resolve assets for.
 * @param options - Selector options.
 * @param options.includeHidden - When true, include hidden/ignored tokens.
 * @returns Per-chain assets for the group, or an empty map when unset.
 */
export const getAssetsByAccountGroupId = createSelector(
  [
    (
      state: MetaMaskReduxState,
      accountGroupId: AccountGroupId | undefined,
      options: { includeHidden?: boolean } = {},
    ) => {
      if (!accountGroupId) {
        return EMPTY_ACCOUNT_GROUP_ASSETS;
      }

      const allAssets = options.includeHidden
        ? selectAllAssetsGroupedIncludingHidden(state)
        : selectAllAssetsGrouped(state);

      return allAssets[accountGroupId] ?? EMPTY_ACCOUNT_GROUP_ASSETS;
    },
  ],
  (groupAssets): AccountGroupAssets => filterExcludedAssets(groupAssets),
  {
    devModeChecks: {
      // filterExcludedAssets returns its input when no Arc/Stable chains need
      // stripping; that identity return is intentional for referential stability.
      identityFunctionCheck: 'never',
    },
  },
);

export const selectAccountSupportsEnabledNetworks = createSelector(
  [getSelectedInternalAccount, getAllEnabledNetworksForAllNamespaces],
  (selectedAccount, enabledNetworks) => {
    if (!selectedAccount || enabledNetworks.length === 0) {
      return true;
    }

    if (isEvmAccountType(selectedAccount.type)) {
      return enabledNetworks.some((chainId) =>
        isEvmChainId(chainId as Hex | CaipChainId),
      );
    }

    const accountScopes = selectedAccount.scopes || [];
    return enabledNetworks.some((chainId) =>
      accountScopes.includes(chainId as CaipChainId),
    );
  },
);

export const getAssetsBySelectedAccountGroupWithTronSpecialAssets =
  createSelector(getStateForAssetSelector, (assetListState: AssetListState) =>
    selectAssetsBySelectedAccountGroup(assetListState, {
      filterTronStakedTokens: false,
    }),
  );

export const getAsset = createSelector(
  [
    getAssetsBySelectedAccountGroup,
    (_, assetId: string, _chainId: Hex | CaipChainId) => assetId,
    (_, _assetId: string, chainId: Hex | CaipChainId) => chainId,
  ],
  (assetsBySelectedAccountGroup, assetId, chainId) => {
    const chainAssets = assetsBySelectedAccountGroup[chainId];

    return chainAssets?.find((item) => item.assetId === assetId);
  },
);

const getChainIdsForAssetRouteLookup = (
  chainId: Hex | CaipChainId | undefined,
  assetId: CaipAssetType,
): (Hex | CaipChainId)[] => {
  if (!isCaipAssetType(assetId)) {
    return chainId ? [chainId] : [];
  }

  try {
    const { chainId: caipChainId, chain } = parseCaipAssetType(assetId);
    const hexChainId = toHex(chain.reference) as Hex;

    return [
      ...new Set(
        [chainId, caipChainId, hexChainId].filter(
          (id): id is Hex | CaipChainId => id !== undefined,
        ),
      ),
    ];
  } catch {
    return chainId ? [chainId] : [];
  }
};

type RouteAssetMatchItem = {
  assetId?: string;
  address?: string;
  chainId?: string;
  isNative?: boolean;
};

const assetIdsMatch = (
  itemAssetId: string | undefined,
  routeAssetId: CaipAssetType,
): boolean => {
  if (!itemAssetId) {
    return false;
  }

  if (itemAssetId === routeAssetId) {
    return true;
  }

  if (itemAssetId.toLowerCase() === routeAssetId.toLowerCase()) {
    return true;
  }

  if (!isCaipAssetType(itemAssetId)) {
    return false;
  }

  try {
    const itemParsed = parseCaipAssetType(itemAssetId);
    const routeParsed = parseCaipAssetType(routeAssetId);

    return (
      itemParsed.chainId === routeParsed.chainId &&
      itemParsed.assetNamespace === routeParsed.assetNamespace &&
      itemParsed.assetReference.toLowerCase() ===
        routeParsed.assetReference.toLowerCase()
    );
  } catch {
    return false;
  }
};

const itemMatchesRouteAsset = (
  item: RouteAssetMatchItem,
  routeAssetId: CaipAssetType,
  decodedAsset?: string,
): boolean => {
  if (assetIdsMatch(item.assetId, routeAssetId)) {
    return true;
  }

  if (
    decodedAsset &&
    item.address?.toLowerCase() === decodedAsset.toLowerCase()
  ) {
    return true;
  }

  if (
    decodedAsset &&
    item.assetId &&
    !isCaipAssetType(item.assetId) &&
    item.assetId.toLowerCase() === decodedAsset.toLowerCase()
  ) {
    return true;
  }

  if (item.address && item.chainId) {
    const itemRouteAssetId = toAssetId(
      item.address,
      item.chainId as Hex | CaipChainId,
    );
    if (itemRouteAssetId && assetIdsMatch(itemRouteAssetId, routeAssetId)) {
      return true;
    }
  }

  return false;
};

const getEvmHexChainIdForLookup = (
  chainId: Hex | CaipChainId | undefined,
  assetId?: CaipAssetType,
): Hex | CaipChainId | undefined => {
  if (!chainId) {
    return undefined;
  }

  if (isStrictHexString(chainId)) {
    return chainId;
  }

  if (assetId && isCaipAssetType(assetId)) {
    try {
      const { chain } = parseCaipAssetType(assetId);
      return toHex(chain.reference) as Hex;
    } catch {
      return chainId;
    }
  }

  if (isEvmChainId(chainId)) {
    try {
      const { reference } = parseCaipChainId(chainId as CaipChainId);
      return toHex(reference) as Hex;
    } catch {
      return chainId;
    }
  }

  return chainId;
};

/**
 * Resolves a fungible asset from a CAIP-19 asset route for the asset details page.
 * @param state
 * @param options0
 * @param options0.assetId
 * @param options0.chainId
 * @param options0.decodedAsset
 */
export const getFungibleAssetForRoute = (
  state: Parameters<typeof getAssetsBySelectedAccountGroup>[0],
  {
    assetId,
    chainId,
    decodedAsset,
  }: Pick<ResolvedAssetRoute, 'assetId' | 'chainId' | 'decodedAsset'>,
): TokenWithFiatAmount | Token | null | undefined => {
  if (assetId && isCaipAssetType(assetId)) {
    try {
      const assetsByGroup = getAssetsBySelectedAccountGroup(state);
      const chainIdsToTry = getChainIdsForAssetRouteLookup(chainId, assetId);

      for (const id of chainIdsToTry) {
        const match = assetsByGroup[id as string]?.find((item) =>
          itemMatchesRouteAsset(item, assetId, decodedAsset),
        );
        if (match) {
          return match as unknown as TokenWithFiatAmount;
        }
      }

      if (isNativeCaipAssetId(assetId)) {
        for (const id of chainIdsToTry) {
          const nativeAsset = assetsByGroup[id as string]?.find(
            (item) => item.isNative,
          );
          if (nativeAsset) {
            return nativeAsset as unknown as TokenWithFiatAmount;
          }
        }
      }

      const flatMatch = Object.values(assetsByGroup)
        .flat()
        .find((item) => itemMatchesRouteAsset(item, assetId, decodedAsset));

      if (flatMatch) {
        return flatMatch as unknown as TokenWithFiatAmount;
      }

      // Native assets may be keyed by zero address while the route uses slip44.
      if (isNativeCaipAssetId(assetId)) {
        const nativeFlatMatch = Object.values(assetsByGroup)
          .flat()
          .find(
            (item) =>
              item.isNative &&
              chainIdsToTry.includes(item.chainId as Hex | CaipChainId),
          );

        if (nativeFlatMatch) {
          return nativeFlatMatch as unknown as TokenWithFiatAmount;
        }
      }
    } catch {
      // Fall through to legacy lookup below.
    }
  }

  if (!chainId) {
    return null;
  }

  return getTokenByAccountAndAddressAndChainId(
    state,
    undefined,
    decodedAsset,
    getEvmHexChainIdForLookup(chainId, assetId) ?? chainId,
  );
};

export const selectSingleTokenByAddressAndChainId = createSelector(
  getAllTokens,
  (_state, tokenAddress: Hex) => tokenAddress,
  (_state, _tokenAddress: Hex, chainId: Hex) => chainId,
  (allTokens, tokenAddress, chainId) => {
    const chainTokens = Object.values(
      allTokens[chainId] ?? {},
    ).flat() as Token[];

    return chainTokens.find(
      (token) => token.address.toLowerCase() === tokenAddress.toLowerCase(),
    );
  },
);

// Native USD balance of the selected EVM account, as a decimal string ("8.90").
// Same number as `useAccountTotalFiatBalance(account, _, true)`. Token balances
// are omitted because `useTokenTracker` reports 0 for every token. Read it with
// `store.getState()` so balance and rate updates do not re-render the caller.
export function getSelectedEvmAccountUsdBalance(state: MetaMaskReduxState) {
  const account = getInternalAccountBySelectedAccountGroupAndCaip(
    state,
    'eip155:1',
  );
  const cachedBalances = getMetaMaskCachedBalances(state) as Record<
    string,
    string
  >;
  const balance = account ? (cachedBalances?.[account.address] ?? 0) : 0;

  return getValueFromWeiHex({
    value: balance,
    toCurrency: 'usd',
    conversionRate: getUSDConversionRate(state) ?? undefined,
    numberOfDecimals: 2,
  });
}
