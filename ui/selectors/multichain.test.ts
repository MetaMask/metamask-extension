import type { AssetsControllerState } from '@metamask/assets-controller';
import { Cryptocurrency } from '@metamask/assets-controllers';
import { RpcEndpointType } from '@metamask/network-controller';
import { Hex } from '@metamask/byte-utils';
import { InternalAccount } from '@metamask/keyring-internal-api';
import { BtcScope, SolScope, TrxScope, XlmScope } from '@metamask/keyring-api';
import {
  type SupportedCaipChainId,
  AVAILABLE_MULTICHAIN_NETWORK_CONFIGURATIONS,
  MULTICHAIN_NETWORK_TICKER,
} from '@metamask/multichain-network-controller';
import * as metamaskBaseSelectors from '../ducks/metamask/base-selectors';
import {
  getCurrentCurrency,
  getNativeCurrency,
} from '../ducks/metamask/metamask';
import {
  MULTICHAIN_NETWORK_TO_NICKNAME,
  MULTICHAIN_TOKEN_IMAGE_MAP,
  MultichainNetworks,
} from '../../shared/constants/multichain/networks';
import {
  MOCK_ACCOUNTS,
  MOCK_ACCOUNT_EOA,
  MOCK_ACCOUNT_BIP122_P2WPKH,
  MOCK_ACCOUNT_BIP122_P2WPKH_TESTNET,
  MOCK_ACCOUNT_TRON_MAINNET,
  MOCK_ACCOUNT_TRON_NILE,
  MOCK_ACCOUNT_TRON_SHASTA,
  MOCK_ACCOUNT_SOLANA_MAINNET,
  MOCK_ACCOUNT_STELLAR_PUBNET,
  MOCK_ACCOUNT_ID_BY_ADDRESS,
} from '../../test/data/mock-accounts';
import {
  CHAIN_IDS,
  ETH_TOKEN_IMAGE_URL,
  MAINNET_DISPLAY_NAME,
} from '../../shared/constants/network';
import { MultichainNativeAssets } from '../../shared/constants/multichain/assets';
import * as utilModule from '../../shared/lib/asset-conversion-rates';
import { mockNetworkState } from '../../test/stub/networks';
import { getProviderConfig } from '../../shared/lib/selectors/networks';
import type { MetaMaskReduxState } from '../store/store';
import { AccountsState } from '../../shared/lib/selectors/accounts';
import {
  MultichainState,
  getMultichainCurrentChainId,
  getMultichainCurrentCurrency,
  getMultichainCurrentNetwork,
  getMultichainDefaultToken,
  getMultichainIsEvm,
  getMultichainIsMainnet,
  getMultichainNativeCurrency,
  getMultichainNetwork,
  getMultichainProviderConfig,
  getMultichainSelectedAccountCachedBalance,
  getMultichainShouldShowFiat,
  getMultichainIsBitcoin,
  getMultichainIsTron,
  getMultichainSelectedAccountCachedBalanceIsZero,
  getMultichainIsTestnet,
  getMultichainNetworkConfigurationsByChainId,
  getMultichainIsSolana,
  getMultichainCurrencyImage,
  isChainIdMainnet,
  getImageForChainId,
  getMultichainConversionRate,
  makeGetMultichainShouldShowFiatByChainId,
  getLastSelectedNonEvmAccount,
  getLastSelectedSolanaAccount,
} from './multichain';
import {
  getNativeCurrencyImage,
  getSelectedAccountCachedBalance,
  getShouldShowFiat,
} from '.';

/**
 * Multichain selector fixtures seed unified AssetsController fields
 * (`assetsBalance`, `assetsInfo`, `assetsPrice`, `selectedCurrency`) that are
 * not yet on `FlattenedBackgroundStateProxy`, while `MultichainState` still
 * requires some legacy controller slices. Compose both explicitly for typed
 * fixtures.
 *
 * Override the global jest setup mock so migration selectors resolve those
 * unified fields instead of legacy controller slices.
 */
jest.mock('../../shared/lib/assets-unify-state/remote-feature-flag', () => ({
  ...jest.requireActual(
    '../../shared/lib/assets-unify-state/remote-feature-flag',
  ),
  isAssetsUnifyStateFeatureEnabled: () => true,
}));

type TestState = MultichainState &
  AccountsState & {
    metamask: MultichainState['metamask'] &
      Pick<
        AssetsControllerState,
        'assetsBalance' | 'assetsInfo' | 'assetsPrice' | 'selectedCurrency'
      > &
      Pick<
        MetaMaskReduxState['metamask'],
        | 'preferences'
        | 'networkConfigurationsByChainId'
        | 'currencyRates'
        | 'completedOnboarding'
        | 'selectedNetworkClientId'
        | 'remoteFeatureFlags'
      >;
  };

const ETH_NATIVE_ASSET_ID = 'eip155:1/slip44:60';

function getEvmState(chainId: Hex = CHAIN_IDS.MAINNET): TestState {
  return {
    metamask: {
      preferences: {
        showFiatInTestnets: false,
      } as MetaMaskReduxState['metamask']['preferences'],
      ...mockNetworkState({ chainId }),
      selectedCurrency: 'eth',
      currencyRates: {
        ETH: {
          conversionRate: null,
          conversionDate: null,
          usdConversionRate: null,
        },
      },
      completedOnboarding: true,
      internalAccounts: {
        selectedAccount: MOCK_ACCOUNT_EOA.id,
        accounts: MOCK_ACCOUNTS,
      },
      accountIdByAddress: MOCK_ACCOUNT_ID_BY_ADDRESS,
      assetsBalance: {
        [MOCK_ACCOUNT_EOA.id]: {
          [ETH_NATIVE_ASSET_ID]: {
            amount: '0.000000000000000003',
          },
        },
        [MOCK_ACCOUNT_BIP122_P2WPKH.id]: {
          [MultichainNativeAssets.BITCOIN]: {
            amount: '1.00000000',
          },
        },
        [MOCK_ACCOUNT_BIP122_P2WPKH_TESTNET.id]: {
          [MultichainNativeAssets.BITCOIN_TESTNET]: {
            amount: '2.00000000',
          },
        },
        [MOCK_ACCOUNT_TRON_MAINNET.id]: {
          [MultichainNativeAssets.TRON]: {
            amount: '100.000000',
          },
        },
        [MOCK_ACCOUNT_TRON_NILE.id]: {
          [MultichainNativeAssets.TRON_NILE]: {
            amount: '200.000000',
          },
        },
        [MOCK_ACCOUNT_TRON_SHASTA.id]: {
          [MultichainNativeAssets.TRON_SHASTA]: {
            amount: '150.000000',
          },
        },
        [MOCK_ACCOUNT_STELLAR_PUBNET.id]: {
          [MultichainNativeAssets.STELLAR]: {
            amount: '42.0000000',
          },
        },
      },
      assetsInfo: {
        [ETH_NATIVE_ASSET_ID]: {
          type: 'native',
          decimals: 18,
          symbol: 'ETH',
          name: 'Ether',
        },
        [MultichainNativeAssets.BITCOIN]: {
          type: 'native',
          decimals: 8,
          symbol: 'BTC',
          name: 'Bitcoin',
        },
        [MultichainNativeAssets.BITCOIN_TESTNET]: {
          type: 'native',
          decimals: 8,
          symbol: 'BTC',
          name: 'Bitcoin',
        },
        [MultichainNativeAssets.TRON]: {
          type: 'native',
          decimals: 6,
          symbol: 'TRX',
          name: 'Tron',
        },
        [MultichainNativeAssets.TRON_NILE]: {
          type: 'native',
          decimals: 6,
          symbol: 'TRX',
          name: 'Tron',
        },
        [MultichainNativeAssets.TRON_SHASTA]: {
          type: 'native',
          decimals: 6,
          symbol: 'TRX',
          name: 'Tron',
        },
        [MultichainNativeAssets.STELLAR]: {
          type: 'native',
          decimals: 7,
          symbol: 'XLM',
          name: 'Stellar',
        },
      },
      nonEvmTransactions: {
        [MOCK_ACCOUNT_BIP122_P2WPKH.id]: {
          [BtcScope.Mainnet]: {
            transactions: [],
            next: null,
            lastUpdated: 0,
          },
        },
      },
      fiatCurrency: 'usd',
      cryptocurrencies: [Cryptocurrency.Btc],
      rates: {
        btc: {
          conversionDate: 0,
          conversionRate: 100000,
        },
        trx: {
          conversionDate: 0,
          conversionRate: 0.08,
        },
      },
      // Legacy MultichainBalancesController slice still required by MultichainState.
      // Runtime selectors under test read unified `assetsBalance` instead.
      balances: {},
      // Unified AssetsController price map; conversion rates are derived from this.
      assetsPrice: {},
      assetsMetadata: {},
      accountsAssets: {},
      allIgnoredAssets: {},
      isEvmSelected: false,
      multichainNetworkConfigurationsByChainId: {
        ...AVAILABLE_MULTICHAIN_NETWORK_CONFIGURATIONS,
      },
      selectedMultichainNetworkChainId: BtcScope.Mainnet,
      networksWithTransactionActivity: {},
      remoteFeatureFlags: {},
    },
  } as TestState;
}

function getNonEvmState(
  account = MOCK_ACCOUNT_BIP122_P2WPKH,
  selectedChainId: SupportedCaipChainId = BtcScope.Mainnet,
): TestState {
  return {
    metamask: {
      ...getEvmState().metamask,
      internalAccounts: {
        selectedAccount: account.id,
        accounts: MOCK_ACCOUNTS,
      },
      selectedMultichainNetworkChainId: selectedChainId,
    },
  } as TestState;
}

function getTronState(
  account = MOCK_ACCOUNT_TRON_MAINNET,
  selectedChainId: SupportedCaipChainId = TrxScope.Mainnet,
): TestState {
  return {
    metamask: {
      ...getEvmState().metamask,
      internalAccounts: {
        selectedAccount: account.id,
        accounts: {
          ...MOCK_ACCOUNTS,
          [MOCK_ACCOUNT_TRON_MAINNET.id]: MOCK_ACCOUNT_TRON_MAINNET,
          [MOCK_ACCOUNT_TRON_NILE.id]: MOCK_ACCOUNT_TRON_NILE,
          [MOCK_ACCOUNT_TRON_SHASTA.id]: MOCK_ACCOUNT_TRON_SHASTA,
        },
      },
      selectedMultichainNetworkChainId: selectedChainId,
    },
  } as TestState;
}

function getStellarState(
  account = MOCK_ACCOUNT_STELLAR_PUBNET,
  selectedChainId: SupportedCaipChainId = XlmScope.Pubnet,
): TestState {
  return {
    metamask: {
      ...getEvmState().metamask,
      internalAccounts: {
        selectedAccount: account.id,
        accounts: {
          ...MOCK_ACCOUNTS,
          [MOCK_ACCOUNT_STELLAR_PUBNET.id]: MOCK_ACCOUNT_STELLAR_PUBNET,
        },
      },
      selectedMultichainNetworkChainId: selectedChainId,
    },
  } as TestState;
}

function getSolanaState(
  account = MOCK_ACCOUNT_SOLANA_MAINNET,
  selectedChainId: SupportedCaipChainId = SolScope.Mainnet,
): TestState {
  return {
    metamask: {
      ...getEvmState().metamask,
      internalAccounts: {
        selectedAccount: account.id,
        accounts: MOCK_ACCOUNTS,
      },
      selectedMultichainNetworkChainId: selectedChainId,
    },
  } as TestState;
}

describe('Multichain Selectors', () => {
  describe('getMultichainNetwork', () => {
    it('returns an EVM network provider if account is EVM', () => {
      const state = getEvmState();

      const network = getMultichainNetwork(state);
      expect(network.isEvmNetwork).toBe(true);
    });

    it('returns an non-EVM network provider if account is non-EVM', () => {
      const state = getNonEvmState();

      const network = getMultichainNetwork(state);
      expect(network.isEvmNetwork).toBe(false);
    });

    it('returns a Tron network provider if account is Tron', () => {
      const state = getTronState(MOCK_ACCOUNT_TRON_MAINNET);

      const network = getMultichainNetwork(state);
      expect(network.isEvmNetwork).toBe(false);
      expect(network.chainId).toBe(TrxScope.Mainnet);
      expect(network.network.ticker).toBe('TRX');
    });

    it('returns an EVM network provider if user is not onboarded', () => {
      const state = getEvmState();
      state.metamask.completedOnboarding = false;
      state.metamask.internalAccounts.selectedAccount = '';

      const network = getMultichainNetwork(state);
      expect(network.isEvmNetwork).toBe(true);
    });

    it('returns a EVM network with the correct network image', () => {
      const state = getEvmState();

      const network = getMultichainNetwork(state);
      expect(network.network.rpcPrefs?.imageUrl).toBe(ETH_TOKEN_IMAGE_URL);
    });

    it('returns a nickname for default networks', () => {
      const state = getEvmState();

      const network = getMultichainNetwork(state);
      expect(network.nickname).toBe(MAINNET_DISPLAY_NAME);
    });

    it('returns rpcUrl as its nickname if its not defined', () => {
      const mockNetworkRpc = 'https://mock-rpc.com';
      const mockNetwork = {
        ticker: 'MOCK',
        chainId: '0x123123123',
        rpcUrl: mockNetworkRpc,
        // `nickname` is undefined here
      } as const;

      const state = {
        ...getEvmState(),
        metamask: {
          ...getEvmState().metamask,
          ...mockNetworkState(mockNetwork),
        },
      };

      const network = getMultichainNetwork(state);
      expect(network.nickname).toBe(network.network.rpcUrl);
      expect(network.nickname).toBe(mockNetworkRpc);
    });

    it('prioritizes account scopes over selectedMultichainNetworkChainId for non-EVM networks', () => {
      // Create a Bitcoin account with Bitcoin scope
      const bitcoinAccount = MOCK_ACCOUNT_BIP122_P2WPKH;
      const state = getNonEvmState(bitcoinAccount, BtcScope.Mainnet);

      // Set selectedMultichainNetworkChainId to Solana (different from account scope)
      state.metamask.selectedMultichainNetworkChainId = SolScope.Mainnet;

      const network = getMultichainNetwork(state);

      // Should return Bitcoin network based on account scope, not Solana from selectedChainId
      expect(network.isEvmNetwork).toBe(false);
      expect(network.chainId).toBe(MultichainNetworks.BITCOIN);
      expect(network.nickname).toBe('Bitcoin');
    });

    it('falls back to selectedMultichainNetworkChainId when account has no matching scopes', () => {
      // Create a state with a Bitcoin account but no matching provider configs
      const state = getNonEvmState(
        MOCK_ACCOUNT_BIP122_P2WPKH,
        SolScope.Mainnet,
      );

      // Modify the account to have no scopes that match available providers
      const modifiedAccount = {
        ...MOCK_ACCOUNT_BIP122_P2WPKH,
        scopes: ['bip122:nonexistent-network' as `${string}:${string}`],
      };
      state.metamask.internalAccounts.accounts = {
        ...state.metamask.internalAccounts.accounts,
        [modifiedAccount.id]: modifiedAccount,
      };

      const network = getMultichainNetwork(state);

      // Should fall back to selectedMultichainNetworkChainId (Solana)
      expect(network.isEvmNetwork).toBe(false);
      expect(network.chainId).toBe(MultichainNetworks.SOLANA);
      expect(network.nickname).toBe('Solana');
    });

    it('uses address compatibility as final fallback', () => {
      // Create a state where neither scopes nor selectedChainId match
      const state = getNonEvmState(MOCK_ACCOUNT_BIP122_P2WPKH);

      // Set selectedMultichainNetworkChainId to null and modify account scopes
      // @ts-expect-error - Testing null case for fallback behavior
      state.metamask.selectedMultichainNetworkChainId = null;
      const modifiedAccount = {
        ...MOCK_ACCOUNT_BIP122_P2WPKH,
        scopes: ['bip122:nonexistent-network' as `${string}:${string}`],
      };
      state.metamask.internalAccounts.accounts = {
        ...state.metamask.internalAccounts.accounts,
        [modifiedAccount.id]: modifiedAccount,
      };

      const network = getMultichainNetwork(state);

      // Should fall back to address compatibility (Bitcoin for Bitcoin address)
      expect(network.isEvmNetwork).toBe(false);
      expect(network.chainId).toBe(MultichainNetworks.BITCOIN);
      expect(network.nickname).toBe('Bitcoin');
    });
  });

  describe('getMultichainIsEvm', () => {
    it('returns true if selected account is EVM compatible', () => {
      const state = getEvmState();

      expect(getMultichainIsEvm(state)).toBe(true);
    });

    it('returns false if selected account is not EVM compatible', () => {
      const state = getNonEvmState();

      expect(getMultichainIsEvm(state)).toBe(false);
    });
  });

  describe('getMultichain{ProviderConfig,CurrentNetwork}', () => {
    it('returns a ProviderConfig if account is EVM', () => {
      const state = getEvmState();

      const evmMainnetNetwork = getProviderConfig(state);
      const multichainProviderConfig = getMultichainProviderConfig(state);
      delete multichainProviderConfig?.rpcPrefs?.imageUrl;
      expect(multichainProviderConfig).toStrictEqual(evmMainnetNetwork);
    });

    it('returns a MultichainProviderConfig if account is non-EVM (bip122:*)', () => {
      const state = getNonEvmState();

      expect(getMultichainProviderConfig(state)).toEqual(
        expect.objectContaining({
          chainId: MultichainNetworks.BITCOIN,
          ticker: 'BTC',
          nickname: MULTICHAIN_NETWORK_TO_NICKNAME[MultichainNetworks.BITCOIN],
          rpcPrefs: expect.objectContaining({
            imageUrl: MULTICHAIN_TOKEN_IMAGE_MAP[MultichainNetworks.BITCOIN],
          }),
        }),
      );
    });

    it('returns a MultichainProviderConfig if account is Tron', () => {
      const state = getTronState(MOCK_ACCOUNT_TRON_MAINNET);

      expect(getMultichainProviderConfig(state)).toEqual(
        expect.objectContaining({
          chainId: MultichainNetworks.TRON,
          ticker: 'TRX',
          nickname: MULTICHAIN_NETWORK_TO_NICKNAME[MultichainNetworks.TRON],
          rpcPrefs: expect.objectContaining({
            imageUrl: MULTICHAIN_TOKEN_IMAGE_MAP[MultichainNetworks.TRON],
          }),
        }),
      );
    });

    it('getMultichainCurrentNetwork matches getMultichainProviderConfig for EVM and non-EVM', () => {
      const evm = getEvmState();
      expect(getMultichainCurrentNetwork(evm)).toBe(
        getMultichainProviderConfig(evm),
      );

      const nonEvm = getNonEvmState();
      expect(getMultichainCurrentNetwork(nonEvm)).toBe(
        getMultichainProviderConfig(nonEvm),
      );
    });
  });

  describe('getMultichainNativeCurrency', () => {
    it('returns same native currency if account is EVM', () => {
      const state = getEvmState();

      expect(getMultichainNativeCurrency(state)).toBe(getNativeCurrency(state));
    });

    it('returns MultichainProviderConfig.ticker if account is non-EVM (bip122:*)', () => {
      const state = getNonEvmState();

      expect(getMultichainNativeCurrency(state)).toBe('BTC');
    });

    it('returns TRX if account is Tron', () => {
      const state = getTronState(MOCK_ACCOUNT_TRON_MAINNET);

      expect(getMultichainNativeCurrency(state)).toBe('TRX');
    });
  });

  describe('getMultichainCurrentCurrency', () => {
    it('returns same currency currency if account is EVM', () => {
      const state = getEvmState();

      expect(getMultichainCurrentCurrency(state)).toBe(
        getCurrentCurrency(state),
      );
    });

    // @ts-expect-error This is missing from the Mocha type definitions
    it.each(['usd', 'eth'] as const)(
      "returns current currency '%s' if account is EVM",
      (currency: 'usd' | 'eth') => {
        const state = getEvmState();

        state.metamask.selectedCurrency = currency;
        expect(getCurrentCurrency(state)).toBe(currency);
        expect(getMultichainCurrentCurrency(state)).toBe(currency);
      },
    );

    // @ts-expect-error This is missing from the Mocha type definitions
    it.each(['usd', 'btc'] as const)(
      "returns current currency '%s' if account is non-EVM",
      (currency: 'usd' | 'btc') => {
        const state = getNonEvmState();

        state.metamask.selectedCurrency = currency;
        expect(getCurrentCurrency(state)).toBe(currency);
        expect(getMultichainCurrentCurrency(state)).toBe(currency);
      },
    );
  });

  describe('getMultichainShouldShowFiat', () => {
    it('returns same value as getShouldShowFiat if account is EVM', () => {
      const state = getEvmState();

      expect(getMultichainShouldShowFiat(state)).toBe(getShouldShowFiat(state));
    });

    it('delegates to getShouldShowFiat with chainId when account is EVM', () => {
      const state = getEvmState();
      expect(
        getMultichainShouldShowFiat(state, undefined, CHAIN_IDS.MAINNET),
      ).toBe(getShouldShowFiat(state, CHAIN_IDS.MAINNET));
    });

    it('returns true if account is non-EVM and setting currencyRateCheck is true', () => {
      const state = {
        metamask: {
          ...getNonEvmState().metamask,
          useCurrencyRateCheck: true,
        },
      };
      expect(getMultichainShouldShowFiat(state)).toBe(true);
    });
    it('returns false if account is non-EVM and setting currencyRateCheck is false', () => {
      const state = {
        ...getNonEvmState(),
        metamask: {
          ...getNonEvmState().metamask,
          useCurrencyRateCheck: false,
        },
      };

      expect(getMultichainShouldShowFiat(state)).toBe(false);
    });

    it('returns true for non-EVM testnet when currency rate check and show fiat in testnets are enabled', () => {
      const base = getTronState(MOCK_ACCOUNT_TRON_NILE, TrxScope.Nile);
      const state = {
        metamask: {
          ...base.metamask,
          useCurrencyRateCheck: true,
          preferences: {
            ...base.metamask.preferences,
            showFiatInTestnets: true,
          },
        },
      };
      expect(getMultichainShouldShowFiat(state)).toBe(true);
    });

    it('returns false for non-EVM testnet when show fiat in testnets is disabled', () => {
      const base = getTronState(MOCK_ACCOUNT_TRON_NILE, TrxScope.Nile);
      const state = {
        metamask: {
          ...base.metamask,
          useCurrencyRateCheck: true,
          preferences: {
            ...base.metamask.preferences,
            showFiatInTestnets: false,
          },
        },
      };
      expect(getMultichainShouldShowFiat(state)).toBe(false);
    });
  });

  describe('getMultichainDefaultToken', () => {
    it('returns ETH if account is EVM', () => {
      const state = getEvmState();

      expect(getMultichainDefaultToken(state)).toEqual({
        symbol: 'ETH',
      });
    });

    it('returns BTC if account is non-EVM (bip122:*)', () => {
      const state = getNonEvmState();

      expect(getMultichainDefaultToken(state)).toEqual({
        symbol: 'BTC',
      });
    });

    it('returns TRX if account is Tron', () => {
      const state = getTronState(MOCK_ACCOUNT_TRON_MAINNET);

      expect(getMultichainDefaultToken(state)).toEqual({
        symbol: 'TRX',
      });
    });
  });

  describe('getMultichainCurrentChainId', () => {
    it('returns current chain ID if account is EVM (mainnet)', () => {
      const state = getEvmState();

      expect(getMultichainCurrentChainId(state)).toEqual(CHAIN_IDS.MAINNET);
    });

    it('returns current chain ID if account is EVM (other)', () => {
      const state = getEvmState(CHAIN_IDS.SEPOLIA);
      expect(getMultichainCurrentChainId(state)).toEqual(CHAIN_IDS.SEPOLIA);
    });

    it('returns current chain ID if account is non-EVM (bip122:<mainnet>)', () => {
      const state = getNonEvmState();

      expect(getMultichainCurrentChainId(state)).toEqual(
        MultichainNetworks.BITCOIN,
      );
    });

    it('returns current chain ID if account is Tron mainnet', () => {
      const state = getTronState(MOCK_ACCOUNT_TRON_MAINNET);

      expect(getMultichainCurrentChainId(state)).toEqual(
        MultichainNetworks.TRON,
      );
    });

    it('returns current chain ID if account is Tron Nile testnet', () => {
      const state = getTronState(MOCK_ACCOUNT_TRON_NILE, TrxScope.Nile);

      expect(getMultichainCurrentChainId(state)).toEqual(
        MultichainNetworks.TRON_NILE,
      );
    });

    it('returns current chain ID if account is Tron Shasta testnet', () => {
      const state = getTronState(MOCK_ACCOUNT_TRON_SHASTA, TrxScope.Shasta);

      expect(getMultichainCurrentChainId(state)).toEqual(
        MultichainNetworks.TRON_SHASTA,
      );
    });

    // No test for testnet with non-EVM for now, as we only support mainnet network providers!
  });

  describe('getMultichainIsMainnet', () => {
    it('returns true if account is EVM (mainnet)', () => {
      const state = getEvmState();

      expect(getMultichainIsMainnet(state)).toBe(true);
    });

    it('returns false if account is EVM (testnet)', () => {
      const state = getEvmState(CHAIN_IDS.SEPOLIA);
      expect(getMultichainIsMainnet(state)).toBe(false);
    });

    // @ts-expect-error This is missing from the Mocha type definitions
    it.each([
      { isMainnet: true, account: MOCK_ACCOUNT_BIP122_P2WPKH },
      { isMainnet: false, account: MOCK_ACCOUNT_BIP122_P2WPKH_TESTNET },
    ])(
      'returns $isMainnet if non-EVM account address "$account.address" is compatible with mainnet',
      ({
        isMainnet,
        account,
      }: {
        isMainnet: boolean;
        account: InternalAccount;
      }) => {
        const state = getNonEvmState(account);

        expect(getMultichainIsMainnet(state)).toBe(isMainnet);
      },
    );

    it('returns true if Tron account is on mainnet', () => {
      const state = getTronState(MOCK_ACCOUNT_TRON_MAINNET);
      expect(getMultichainIsMainnet(state)).toBe(true);
    });

    it('returns false if Tron account is on Nile testnet', () => {
      const state = getTronState(MOCK_ACCOUNT_TRON_NILE, TrxScope.Nile);
      expect(getMultichainIsMainnet(state)).toBe(false);
    });

    it('returns false if Tron account is on Shasta testnet', () => {
      const state = getTronState(MOCK_ACCOUNT_TRON_SHASTA, TrxScope.Shasta);
      expect(getMultichainIsMainnet(state)).toBe(false);
    });

    it('returns false when non-EVM account type has no mainnet mapping', () => {
      const base = getSolanaState();
      const accountWithUnknownType: InternalAccount = {
        ...MOCK_ACCOUNT_SOLANA_MAINNET,
        type: 'unknown:no-mainnet-map' as InternalAccount['type'],
      };
      const state: TestState = {
        metamask: {
          ...base.metamask,
          internalAccounts: {
            ...base.metamask.internalAccounts,
            accounts: {
              ...base.metamask.internalAccounts.accounts,
              [MOCK_ACCOUNT_SOLANA_MAINNET.id]: accountWithUnknownType,
            },
          },
        },
      };
      expect(getMultichainIsMainnet(state)).toBe(false);
    });
  });

  describe('getMultichainIsTestnet', () => {
    it('returns false if account is EVM (mainnet)', () => {
      const state = getEvmState();

      expect(getMultichainIsTestnet(state)).toBe(false);
    });

    // @ts-expect-error This is missing from the Mocha type definitions
    it.each([CHAIN_IDS.SEPOLIA, CHAIN_IDS.LINEA_SEPOLIA])(
      'returns true if account is EVM (testnet): %s',
      (chainId: Hex) => {
        const state = getEvmState(chainId);
        expect(getMultichainIsTestnet(state)).toBe(true);
      },
    );

    // @ts-expect-error This is missing from the Mocha type definitions
    it.each([
      { isTestnet: false, account: MOCK_ACCOUNT_BIP122_P2WPKH },
      { isTestnet: true, account: MOCK_ACCOUNT_BIP122_P2WPKH_TESTNET },
    ])(
      'returns $isTestnet if non-EVM account address "$account.address" is compatible with mainnet',
      ({
        isTestnet,
        account,
      }: {
        isTestnet: boolean;
        account: InternalAccount;
      }) => {
        const state = getNonEvmState(account);

        expect(getMultichainIsTestnet(state)).toBe(isTestnet);
      },
    );

    it('returns false for Tron mainnet account (expected behavior)', () => {
      const state = getTronState(MOCK_ACCOUNT_TRON_MAINNET);
      expect(getMultichainIsTestnet(state)).toBe(false);
    });

    it('returns true for Tron Nile testnet account', () => {
      const state = getTronState(MOCK_ACCOUNT_TRON_NILE, TrxScope.Nile);
      expect(getMultichainIsTestnet(state)).toBe(true);
    });

    it('returns true for Tron Shasta testnet account', () => {
      const state = getTronState(MOCK_ACCOUNT_TRON_SHASTA, TrxScope.Shasta);
      expect(getMultichainIsTestnet(state)).toBe(true);
    });

    it('returns false for Stellar pubnet account (expected behavior)', () => {
      const state = getStellarState(
        MOCK_ACCOUNT_STELLAR_PUBNET,
        XlmScope.Pubnet,
      );
      expect(getMultichainIsTestnet(state)).toBe(false);
    });
  });

  describe('getMultichainSelectedAccountCachedBalance', () => {
    it('returns cached balance if account is EVM', () => {
      const state = getEvmState();

      expect(getMultichainSelectedAccountCachedBalance(state)).toBe(
        getSelectedAccountCachedBalance(state),
      );
    });

    // @ts-expect-error This is missing from the Mocha type definitions
    it.each([
      {
        network: 'mainnet',
        account: MOCK_ACCOUNT_BIP122_P2WPKH,
        asset: MultichainNativeAssets.BITCOIN,
        chainId: BtcScope.Mainnet,
      },
      {
        network: 'testnet',
        account: MOCK_ACCOUNT_BIP122_P2WPKH_TESTNET,
        asset: MultichainNativeAssets.BITCOIN_TESTNET,
        chainId: BtcScope.Testnet,
      },
    ] as const)(
      'returns cached balance if account is non-EVM: $network',
      ({
        account,
        asset,
        chainId,
      }: {
        account: InternalAccount;
        asset: MultichainNativeAssets;
        chainId: SupportedCaipChainId;
      }) => {
        const state = getNonEvmState(account, chainId);
        const balance = state.metamask.assetsBalance[account.id][asset].amount;

        state.metamask.internalAccounts.selectedAccount = account.id;
        expect(getMultichainSelectedAccountCachedBalance(state)).toBe(balance);
      },
    );

    // @ts-expect-error This is missing from the Mocha type definitions
    it.each([
      {
        network: 'Tron mainnet',
        account: MOCK_ACCOUNT_TRON_MAINNET,
        asset: MultichainNativeAssets.TRON,
        chainId: TrxScope.Mainnet,
      },
      {
        network: 'Tron Nile',
        account: MOCK_ACCOUNT_TRON_NILE,
        asset: MultichainNativeAssets.TRON_NILE,
        chainId: TrxScope.Nile,
      },
      {
        network: 'Tron Shasta',
        account: MOCK_ACCOUNT_TRON_SHASTA,
        asset: MultichainNativeAssets.TRON_SHASTA,
        chainId: TrxScope.Shasta,
      },
    ] as const)(
      'returns cached balance if account is Tron: $network',
      ({
        account,
        asset,
        chainId,
      }: {
        account: InternalAccount;
        asset: MultichainNativeAssets;
        chainId: SupportedCaipChainId;
      }) => {
        const state = getTronState(account, chainId);
        const balance = state.metamask.assetsBalance[account.id][asset].amount;

        state.metamask.internalAccounts.selectedAccount = account.id;
        expect(getMultichainSelectedAccountCachedBalance(state)).toBe(balance);
      },
    );

    describe('non-EVM balance edge cases', () => {
      afterEach(() => {
        jest.restoreAllMocks();
      });

      it('returns 0 and warns when chain has no native asset mapping', () => {
        const warnSpy = jest.spyOn(console, 'warn').mockImplementation();
        const state = getNonEvmState();
        state.metamask.selectedMultichainNetworkChainId =
          'solana:not-in-asset-map' as SupportedCaipChainId;
        state.metamask.internalAccounts.selectedAccount =
          MOCK_ACCOUNT_BIP122_P2WPKH.id;
        expect(getMultichainSelectedAccountCachedBalance(state)).toBe(0);
        expect(warnSpy).toHaveBeenCalledWith(
          'Could not find asset type for chainId:',
          'solana:not-in-asset-map',
        );
      });

      it('returns 0 and warns when balances omit the selected account', () => {
        const warnSpy = jest.spyOn(console, 'warn').mockImplementation();
        const state = getNonEvmState();
        state.metamask.assetsBalance = {};
        state.metamask.internalAccounts.selectedAccount =
          MOCK_ACCOUNT_BIP122_P2WPKH.id;
        expect(getMultichainSelectedAccountCachedBalance(state)).toBe(0);
        expect(warnSpy).toHaveBeenCalledWith(
          'Could not find balances for account:',
          expect.anything(),
        );
      });

      it('returns 0 and warns when account balance omits the native asset', () => {
        const warnSpy = jest.spyOn(console, 'warn').mockImplementation();
        const state = getNonEvmState();
        const accountId = MOCK_ACCOUNT_BIP122_P2WPKH.id;
        state.metamask.assetsBalance = {
          [accountId]: {},
        };
        state.metamask.internalAccounts.selectedAccount = accountId;
        expect(getMultichainSelectedAccountCachedBalance(state)).toBe(0);
        expect(warnSpy).toHaveBeenCalledWith(
          'Could not find balance for asset:',
          MultichainNativeAssets.BITCOIN,
        );
      });
    });

    // @ts-expect-error This is missing from the Mocha type definitions
    it.each([
      {
        network: 'Stellar pubnet',
        account: MOCK_ACCOUNT_STELLAR_PUBNET,
        asset: MultichainNativeAssets.STELLAR,
        chainId: XlmScope.Pubnet,
      },
    ] as const)(
      'returns cached balance if account is Stellar: $network',
      ({
        account,
        asset,
        chainId,
      }: {
        account: InternalAccount;
        asset: MultichainNativeAssets;
        chainId: SupportedCaipChainId;
      }) => {
        const state = getStellarState(account, chainId);
        const balance = state.metamask.assetsBalance[account.id][asset].amount;

        state.metamask.internalAccounts.selectedAccount = account.id;
        expect(getMultichainSelectedAccountCachedBalance(state)).toBe(balance);
      },
    );
  });

  describe('getMultichainIsBitcoin', () => {
    it('returns false if account is EVM', () => {
      const state = getEvmState();
      expect(getMultichainIsBitcoin(state)).toBe(false);
    });

    it('returns true if account is BTC', () => {
      const state = getNonEvmState(MOCK_ACCOUNT_BIP122_P2WPKH);
      expect(getMultichainIsBitcoin(state)).toBe(true);
    });
  });

  describe('getMultichainSelectedAccountCachedBalanceIsZero', () => {
    it('returns true if the selected EVM account has a zero balance', () => {
      const state = getEvmState();
      state.metamask.assetsBalance[MOCK_ACCOUNT_EOA.id][
        ETH_NATIVE_ASSET_ID
      ].amount = '0';
      expect(getMultichainSelectedAccountCachedBalanceIsZero(state)).toBe(true);
    });

    it('returns false if the selected EVM account has a non-zero balance', () => {
      const state = getEvmState();
      state.metamask.assetsBalance[MOCK_ACCOUNT_EOA.id][
        ETH_NATIVE_ASSET_ID
      ].amount = '0.000000000000000003';
      expect(getMultichainSelectedAccountCachedBalanceIsZero(state)).toBe(
        false,
      );
    });

    it('returns true if the selected non-EVM account has a zero balance', () => {
      const state = getNonEvmState(MOCK_ACCOUNT_BIP122_P2WPKH);
      state.metamask.assetsBalance[MOCK_ACCOUNT_BIP122_P2WPKH.id][
        MultichainNativeAssets.BITCOIN
      ].amount = '0.00000000';
      expect(getMultichainSelectedAccountCachedBalanceIsZero(state)).toBe(true);
    });

    it('returns false if the selected non-EVM account has a non-zero balance', () => {
      const state = getNonEvmState(MOCK_ACCOUNT_BIP122_P2WPKH);
      state.metamask.assetsBalance[MOCK_ACCOUNT_BIP122_P2WPKH.id][
        MultichainNativeAssets.BITCOIN
      ].amount = '1.00000000';
      expect(getMultichainSelectedAccountCachedBalanceIsZero(state)).toBe(
        false,
      );
    });
  });

  describe('getMultichainIsTron', () => {
    it('returns false if account is EVM', () => {
      const state = getEvmState();
      expect(getMultichainIsTron(state)).toBe(false);
    });

    it('returns false if account is Bitcoin', () => {
      const state = getNonEvmState(MOCK_ACCOUNT_BIP122_P2WPKH);
      expect(getMultichainIsTron(state)).toBe(false);
    });

    it('returns true if account is Tron mainnet', () => {
      const state = getTronState(MOCK_ACCOUNT_TRON_MAINNET);
      expect(getMultichainIsTron(state)).toBe(true);
    });

    it('returns true if account is Tron Nile testnet', () => {
      const state = getTronState(MOCK_ACCOUNT_TRON_NILE, TrxScope.Nile);
      expect(getMultichainIsTron(state)).toBe(true);
    });

    it('returns true if account is Tron Shasta testnet', () => {
      const state = getTronState(MOCK_ACCOUNT_TRON_SHASTA, TrxScope.Shasta);
      expect(getMultichainIsTron(state)).toBe(true);
    });
  });

  describe('getMultichainIsSolana', () => {
    it('returns false if account is EVM', () => {
      expect(getMultichainIsSolana(getEvmState())).toBe(false);
    });

    it('returns false if account is Bitcoin', () => {
      expect(getMultichainIsSolana(getNonEvmState())).toBe(false);
    });

    it('returns true if account is Solana mainnet', () => {
      expect(getMultichainIsSolana(getSolanaState())).toBe(true);
    });
  });

  describe('getMultichainCurrencyImage', () => {
    it('matches native currency image when account is EVM', () => {
      const state = getEvmState();
      expect(getMultichainCurrencyImage(state)).toBe(
        getNativeCurrencyImage(state),
      );
    });

    it('returns provider rpcPrefs image URL when account is non-EVM', () => {
      const state = getNonEvmState();
      expect(getMultichainCurrencyImage(state)).toBe(
        MULTICHAIN_TOKEN_IMAGE_MAP[MultichainNetworks.BITCOIN],
      );
    });
  });

  describe('isChainIdMainnet', () => {
    it('returns true only for Ethereum mainnet chain id', () => {
      expect(isChainIdMainnet(CHAIN_IDS.MAINNET)).toBe(true);
      expect(isChainIdMainnet(CHAIN_IDS.SEPOLIA)).toBe(false);
    });
  });

  describe('getImageForChainId', () => {
    it('returns an image URL for a known EVM chain id', () => {
      expect(getImageForChainId(CHAIN_IDS.MAINNET)).toBe(ETH_TOKEN_IMAGE_URL);
    });

    it('returns an image URL for a known EVM CAIP chain id', () => {
      expect(getImageForChainId('eip155:1')).toBe(ETH_TOKEN_IMAGE_URL);
    });

    it('returns undefined for an unknown chain id', () => {
      expect(getImageForChainId('unknown:chain')).toBeUndefined();
    });
  });

  describe('getMultichainConversionRate', () => {
    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('uses the EVM conversion rate path when account is EVM', () => {
      const state = getEvmState();
      expect(getMultichainConversionRate(state)).toBe(
        getMultichainConversionRate(state, MOCK_ACCOUNT_EOA),
      );
    });

    it('returns numeric conversion rate for EVM when getConversionRate returns a number', () => {
      jest
        .spyOn(metamaskBaseSelectors, 'getConversionRate')
        .mockReturnValue(3100.75);
      expect(getMultichainConversionRate(getEvmState())).toBe(3100.75);
    });

    it('returns numeric conversion rate for EVM when getConversionRate returns a numeric string', () => {
      jest
        .spyOn(metamaskBaseSelectors, 'getConversionRate')
        .mockImplementation(() => '2100.25' as never);
      expect(getMultichainConversionRate(getEvmState())).toBe(2100.25);
    });

    it('returns undefined when EVM conversion rate is undefined', () => {
      jest
        .spyOn(metamaskBaseSelectors, 'getConversionRate')
        .mockReturnValue(undefined);
      expect(getMultichainConversionRate(getEvmState())).toBeUndefined();
    });

    it('returns undefined when EVM conversion rate is null', () => {
      jest
        .spyOn(metamaskBaseSelectors, 'getConversionRate')
        .mockImplementation(() => null as never);
      expect(getMultichainConversionRate(getEvmState())).toBeUndefined();
    });

    it('resolves a conversion rate for Tron using non-EVM rates', () => {
      const state = getTronState(MOCK_ACCOUNT_TRON_MAINNET);
      const rate = getMultichainConversionRate(state);
      expect(rate === undefined || typeof rate === 'number').toBe(true);
    });

    it('returns undefined when non-EVM conversion result omits a rate', () => {
      jest
        .spyOn(utilModule, 'getConversionRatesForNativeAsset')
        .mockReturnValue({} as never);
      expect(
        getMultichainConversionRate(getTronState(MOCK_ACCOUNT_TRON_MAINNET)),
      ).toBeUndefined();
    });

    it('returns undefined when non-EVM conversion rate is null', () => {
      jest
        .spyOn(utilModule, 'getConversionRatesForNativeAsset')
        .mockReturnValue({ rate: null } as never);
      expect(
        getMultichainConversionRate(getTronState(MOCK_ACCOUNT_TRON_MAINNET)),
      ).toBeUndefined();
    });

    it('parses a string conversion rate for non-EVM', () => {
      jest
        .spyOn(utilModule, 'getConversionRatesForNativeAsset')
        .mockReturnValue({ rate: '0.42' } as never);
      expect(
        getMultichainConversionRate(getTronState(MOCK_ACCOUNT_TRON_MAINNET)),
      ).toBe(0.42);
    });

    it('returns numeric conversion rate for non-EVM when rate is already a number', () => {
      jest
        .spyOn(utilModule, 'getConversionRatesForNativeAsset')
        .mockReturnValue({ rate: 7.25 } as never);
      expect(
        getMultichainConversionRate(getTronState(MOCK_ACCOUNT_TRON_MAINNET)),
      ).toBe(7.25);
    });
  });

  describe('makeGetMultichainShouldShowFiatByChainId', () => {
    it('delegates to getMultichainShouldShowFiat with the bound chain id', () => {
      const state = getEvmState();
      const byChain = makeGetMultichainShouldShowFiatByChainId(
        CHAIN_IDS.MAINNET,
      );
      expect(byChain(state)).toBe(
        getMultichainShouldShowFiat(state, undefined, CHAIN_IDS.MAINNET),
      );
    });
  });

  describe('getLastSelectedNonEvmAccount', () => {
    it('returns the non-EVM account with the highest lastSelected', () => {
      expect(getLastSelectedNonEvmAccount(getEvmState())).toStrictEqual(
        MOCK_ACCOUNT_SOLANA_MAINNET,
      );
    });

    it('returns undefined when every account is EVM', () => {
      const state: TestState = {
        metamask: {
          ...getEvmState().metamask,
          internalAccounts: {
            selectedAccount: MOCK_ACCOUNT_EOA.id,
            accounts: { [MOCK_ACCOUNT_EOA.id]: MOCK_ACCOUNT_EOA },
          },
        },
      };
      expect(getLastSelectedNonEvmAccount(state)).toBeUndefined();
    });

    it('picks the non-EVM account with the greater lastSelected when multiple exist', () => {
      const tronWins: InternalAccount = {
        ...MOCK_ACCOUNT_TRON_MAINNET,
        metadata: {
          ...MOCK_ACCOUNT_TRON_MAINNET.metadata,
          lastSelected: 9_000_000_000_000,
        },
      };
      const btcOlder: InternalAccount = {
        ...MOCK_ACCOUNT_BIP122_P2WPKH,
        metadata: {
          ...MOCK_ACCOUNT_BIP122_P2WPKH.metadata,
          lastSelected: 1,
        },
      };
      const state: TestState = {
        metamask: {
          ...getEvmState().metamask,
          internalAccounts: {
            selectedAccount: MOCK_ACCOUNT_EOA.id,
            accounts: {
              [MOCK_ACCOUNT_EOA.id]: MOCK_ACCOUNT_EOA,
              [btcOlder.id]: btcOlder,
              [tronWins.id]: tronWins,
            },
          },
        },
      };
      expect(getLastSelectedNonEvmAccount(state)).toStrictEqual(tronWins);
    });
  });

  describe('getLastSelectedSolanaAccount', () => {
    it('returns the Solana account with the highest lastSelected', () => {
      expect(getLastSelectedSolanaAccount(getEvmState())).toStrictEqual(
        MOCK_ACCOUNT_SOLANA_MAINNET,
      );
    });

    it('returns undefined when there is no Solana account', () => {
      const state: TestState = {
        metamask: {
          ...getEvmState().metamask,
          internalAccounts: {
            selectedAccount: MOCK_ACCOUNT_EOA.id,
            accounts: { [MOCK_ACCOUNT_EOA.id]: MOCK_ACCOUNT_EOA },
          },
        },
      };
      expect(getLastSelectedSolanaAccount(state)).toBeUndefined();
    });

    it('picks the Solana account with the greater lastSelected when multiple exist', () => {
      const solanaOlder: InternalAccount = {
        ...MOCK_ACCOUNT_SOLANA_MAINNET,
        id: '11111111-1111-1111-1111-111111111111',
        address: 'So11111111111111111111111111111111111111112',
        metadata: {
          ...MOCK_ACCOUNT_SOLANA_MAINNET.metadata,
          lastSelected: 100,
        },
      };
      const solanaNewer: InternalAccount = {
        ...MOCK_ACCOUNT_SOLANA_MAINNET,
        id: '22222222-2222-2222-2222-222222222222',
        address: 'So22222222222222222222222222222222222222222',
        metadata: {
          ...MOCK_ACCOUNT_SOLANA_MAINNET.metadata,
          lastSelected: 9_000_000_000_000,
        },
      };
      const state: TestState = {
        metamask: {
          ...getEvmState().metamask,
          internalAccounts: {
            selectedAccount: MOCK_ACCOUNT_EOA.id,
            accounts: {
              [MOCK_ACCOUNT_EOA.id]: MOCK_ACCOUNT_EOA,
              [solanaOlder.id]: solanaOlder,
              [solanaNewer.id]: solanaNewer,
            },
          },
        },
      };
      expect(getLastSelectedSolanaAccount(state)).toStrictEqual(solanaNewer);
    });
  });

  describe('getMultichainNetworkConfigurationsByChainId', () => {
    const SYNTHETIC_MULTICHAIN_CHAIN_IDS = [
      MultichainNetworks.SOLANA,
      MultichainNetworks.BITCOIN,
      MultichainNetworks.BITCOIN_TESTNET,
      MultichainNetworks.BITCOIN_SIGNET,
      MultichainNetworks.TRON,
      MultichainNetworks.TRON_NILE,
      MultichainNetworks.TRON_SHASTA,
    ] as const;

    it('merges EVM network configurations with non-EVM multichain entries', () => {
      const state = getEvmState();
      const configs = getMultichainNetworkConfigurationsByChainId(state);

      expect(configs[CHAIN_IDS.MAINNET]).toBeDefined();
      expect(configs[MultichainNetworks.SOLANA]).toMatchObject({
        nativeCurrency: MULTICHAIN_NETWORK_TICKER[MultichainNetworks.SOLANA],
        chainId: MultichainNetworks.SOLANA,
      });
      expect(configs[MultichainNetworks.BITCOIN]).toMatchObject({
        nativeCurrency: MULTICHAIN_NETWORK_TICKER[MultichainNetworks.BITCOIN],
      });
      expect(configs[MultichainNetworks.TRON]).toMatchObject({
        nativeCurrency: MULTICHAIN_NETWORK_TICKER[MultichainNetworks.TRON],
      });
      expect(configs[MultichainNetworks.TRON_SHASTA]).toMatchObject({
        nativeCurrency:
          MULTICHAIN_NETWORK_TICKER[MultichainNetworks.TRON_SHASTA],
      });
      expect(configs[MultichainNetworks.BITCOIN_TESTNET]).toMatchObject({
        nativeCurrency:
          MULTICHAIN_NETWORK_TICKER[MultichainNetworks.BITCOIN_TESTNET],
      });
      expect(configs[MultichainNetworks.BITCOIN_SIGNET]).toMatchObject({
        nativeCurrency:
          MULTICHAIN_NETWORK_TICKER[MultichainNetworks.BITCOIN_SIGNET],
      });
      expect(configs[MultichainNetworks.TRON_NILE]).toMatchObject({
        nativeCurrency: MULTICHAIN_NETWORK_TICKER[MultichainNetworks.TRON_NILE],
      });
    });

    it('uses display names from multichain-network-controller for every synthetic non-EVM network', () => {
      const configs =
        getMultichainNetworkConfigurationsByChainId(getEvmState());

      for (const chainId of SYNTHETIC_MULTICHAIN_CHAIN_IDS) {
        expect(configs[chainId].name).toBe(
          AVAILABLE_MULTICHAIN_NETWORK_CONFIGURATIONS[chainId].name,
        );
      }
    });

    it('returns the same reference when called repeatedly with the same state', () => {
      const state = getEvmState();
      const first = getMultichainNetworkConfigurationsByChainId(state);
      const second = getMultichainNetworkConfigurationsByChainId(state);
      expect(second).toBe(first);
    });

    it('returns the same merged reference when networkConfigurationsByChainId is deep-equal', () => {
      const state = getEvmState();
      const before = getMultichainNetworkConfigurationsByChainId(state);

      const modifiedState: TestState = {
        ...state,
        metamask: {
          ...state.metamask,
          networkConfigurationsByChainId: {
            ...state.metamask.networkConfigurationsByChainId,
          },
        },
      };

      const after = getMultichainNetworkConfigurationsByChainId(modifiedState);
      expect(after).toBe(before);
    });

    it('returns a new reference when an EVM network configuration changes', () => {
      const state = getEvmState();
      const before = getMultichainNetworkConfigurationsByChainId(state);

      const mainnetConfig =
        state.metamask.networkConfigurationsByChainId[CHAIN_IDS.MAINNET];
      const modifiedState: TestState = {
        ...state,
        metamask: {
          ...state.metamask,
          networkConfigurationsByChainId: {
            ...state.metamask.networkConfigurationsByChainId,
            [CHAIN_IDS.MAINNET]: {
              ...mainnetConfig,
              name: 'Ethereum Mainnet Modified',
            },
          },
        },
      };

      const after = getMultichainNetworkConfigurationsByChainId(modifiedState);
      expect(after).not.toBe(before);
      expect(after[CHAIN_IDS.MAINNET].name).toBe('Ethereum Mainnet Modified');
    });

    it('still exposes synthetic multichain networks when there are no EVM network configurations', () => {
      const base = getEvmState();
      const state: TestState = {
        ...base,
        metamask: {
          ...base.metamask,
          networkConfigurationsByChainId: {},
        },
      };

      const configs = getMultichainNetworkConfigurationsByChainId(state);

      expect(configs[CHAIN_IDS.MAINNET]).toBeUndefined();
      expect(configs[MultichainNetworks.SOLANA]).toMatchObject({
        nativeCurrency: MULTICHAIN_NETWORK_TICKER[MultichainNetworks.SOLANA],
        chainId: MultichainNetworks.SOLANA,
      });
      expect(configs[MultichainNetworks.TRON]).toMatchObject({
        nativeCurrency: MULTICHAIN_NETWORK_TICKER[MultichainNetworks.TRON],
      });
    });

    it('uses placeholder RPC metadata for every synthetic non-EVM network', () => {
      const configs =
        getMultichainNetworkConfigurationsByChainId(getEvmState());

      const placeholderEndpoint = {
        url: '',
        type: RpcEndpointType.Custom,
        networkClientId: '',
      };

      for (const chainId of SYNTHETIC_MULTICHAIN_CHAIN_IDS) {
        const row = configs[chainId];
        expect(row.blockExplorerUrls).toStrictEqual([]);
        expect(row.defaultRpcEndpointIndex).toBe(0);
        expect(row.rpcEndpoints).toStrictEqual([placeholderEndpoint]);
      }
    });

    it('uses MULTICHAIN_NETWORK_TICKER for synthetic non-EVM merged rows', () => {
      const configs =
        getMultichainNetworkConfigurationsByChainId(getEvmState());

      for (const chainId of SYNTHETIC_MULTICHAIN_CHAIN_IDS) {
        expect(configs[chainId].nativeCurrency).toBe(
          MULTICHAIN_NETWORK_TICKER[chainId],
        );
      }
    });
  });
});
