import React from 'react';
import configureMockStore from 'redux-mock-store';
import thunk from 'redux-thunk';
import { fireEvent, waitFor } from '@testing-library/react';
import {
  BtcScope,
  EthAccountType,
  EthScope,
  SolScope,
} from '@metamask/keyring-api';
import nock from 'nock';
import { toChecksumHexAddress } from '@metamask/controller-utils';
import {
  CHAIN_IDS,
  MAINNET_DISPLAY_NAME,
} from '../../../../shared/constants/network';
import { renderWithProvider as renderWithBaseProvider } from '../../../../test/lib/render-helpers-navigate';
import { createMockRouteMessenger } from '../../../../test/lib/mock-route-messenger';
import { KeyringType } from '../../../../shared/constants/keyring';
import { AssetType } from '../../../../shared/constants/transaction';
import { ETH_EOA_METHODS } from '../../../../shared/constants/eth-methods';
import { setBackgroundConnection } from '../../../store/background-connection';
import {
  mockNetworkState,
  mockMultichainNetworkState,
} from '../../../../test/stub/networks';
import useMultiPolling from '../../../hooks/useMultiPolling';
import { getAssetsBySelectedAccountGroup } from '../../../selectors/assets';
import { MUSD_TOKEN_ADDRESS } from '../../../components/app/musd/constants';
import { enLocale as messages } from '../../../../test/lib/i18n-helpers';
import {
  MOCK_ACCOUNT_BIP122_P2WPKH,
  MOCK_ACCOUNT_SOLANA_MAINNET,
  MOCK_ACCOUNT_STELLAR_PUBNET,
} from '../../../../test/data/mock-accounts';
import type { Asset } from '../types/asset';
import {
  useMoneyAssetOverviewBalanceCta,
  useMoneyEarnBanner,
} from '../../../hooks/money/use-money-asset-overview-ctas';
import AssetPage from './asset-page';

const mockUseMoneyEarnBanner = jest.mocked(useMoneyEarnBanner);
const mockUseMoneyAssetOverviewBalanceCta = jest.mocked(
  useMoneyAssetOverviewBalanceCta,
);
const mockOnStartEarning = jest.fn();
const mockOnProjectionTooltipOpen = jest.fn();

const renderWithProvider = (
  component: React.ReactElement,
  store: unknown,
  pathname = '/',
) =>
  renderWithBaseProvider(
    component,
    store,
    pathname,
    undefined,
    undefined,
    undefined,
    createMockRouteMessenger(),
  );

jest.mock('../../../hooks/useAnalytics', () => {
  const { createEventBuilder } = jest.requireActual(
    '../../../../shared/lib/analytics/create-event-builder',
  );

  return {
    useAnalytics: () => ({
      trackEvent: jest.fn(),
      createEventBuilder,
    }),
  };
});

jest.mock('../../../hooks/musd/useMusdGeoBlocking', () => ({
  ...jest.requireActual('../../../hooks/musd/useMusdGeoBlocking'),
  useMusdGeoBlocking: () => ({
    isBlocked: false,
    userCountry: 'US',
    isLoading: false,
    error: null,
    blockedRegions: [],
    blockedMessage: null,
    refreshGeolocation: jest.fn(),
  }),
}));

jest.mock('../../../store/actions', () => ({
  ...jest.requireActual('../../../store/actions'),
}));

jest.mock('../../../store/controller-actions/transaction-controller');

const mockUseAssetPerpsMarket = jest.fn(
  (): { market: { name: string } | undefined; isLoading: boolean } => ({
    market: undefined,
    isLoading: false,
  }),
);
jest.mock('../hooks/useAssetPerpsMarket', () => ({
  useAssetPerpsMarket: (symbol: string, options?: { isRwa?: boolean }) =>
    (mockUseAssetPerpsMarket as jest.Mock)(symbol, options),
}));

type MockTokenAssetQueryResult = {
  data?: { rwaData?: { ticker: string } } | null;
};
const mockUseTokenAssetQuery = jest.fn(
  (): MockTokenAssetQueryResult => ({
    data: null,
  }),
);
jest.mock('../../../hooks/token-asset/useTokenAssetQuery', () => ({
  useTokenAssetQuery: (props: { enabled?: boolean }) =>
    (mockUseTokenAssetQuery as jest.Mock)(props),
}));

const mockUsePerpsPositionForAsset = jest.fn(() => ({
  position: undefined,
  isLoading: false,
}));
jest.mock('../../../hooks/perps/usePerpsPositionForAsset', () => ({
  usePerpsPositionForAsset: () => mockUsePerpsPositionForAsset(),
}));

jest.mock('../../../components/app/perps/perps-view-stream-boundary', () => ({
  PerpsViewStreamBoundary: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
}));

// The Perps row and position card have their own suites; here we only assert
// that the asset page mounts them for the native path with the matched market.
jest.mock('../../../components/app/perps/perps-trade-buttons', () => ({
  PerpsTradeButtons: ({ marketSymbol }: { marketSymbol: string }) => (
    <div data-testid="perps-trade-buttons" data-market={marketSymbol} />
  ),
}));

jest.mock('./asset-perps-position-section', () => ({
  AssetPerpsPositionSection: ({ marketSymbol }: { marketSymbol: string }) => (
    <div
      data-testid="asset-perps-position-section"
      data-market={marketSymbol}
    />
  ),
}));

// Mock the price chart
jest.mock('react-chartjs-2', () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  Line: require('react').forwardRef(() => null),
}));

// Mock BUYABLE_CHAINS_MAP
jest.mock('../../../../shared/constants/network', () => ({
  ...jest.requireActual('../../../../shared/constants/network'),
  BUYABLE_CHAINS_MAP: {
    // MAINNET
    '0x1': {
      nativeCurrency: 'ETH',
      network: 'ethereum',
    },
    // POLYGON
    '0x89': {
      nativeCurrency: 'MATIC',
      network: 'polygon',
    },
  },
}));

jest.mock('../../../hooks/musd', () => {
  const actual = jest.requireActual<typeof import('../../../hooks/musd')>(
    '../../../hooks/musd',
  );
  return {
    ...actual,
    useMusdCtaVisibility: () => ({
      shouldShowTokenListItemCta: jest.fn().mockReturnValue(false),
      shouldShowAssetOverviewCta: jest.fn().mockReturnValue(false),
    }),
    useMusdBalance: () => ({
      hasMusdBalance: false,
    }),
    useMusdConversionTokens: () => ({
      tokens: [],
    }),
    useMusdConversion: () => ({
      startConversionFlow: jest.fn().mockResolvedValue(undefined),
    }),
  };
});
jest.mock('../../../hooks/money/use-money-asset-overview-ctas', () => ({
  ...jest.requireActual('../../../hooks/money/use-money-asset-overview-ctas'),
  useMoneyEarnBanner: jest.fn(),
  useMoneyAssetOverviewBalanceCta: jest.fn(),
}));

jest.mock('../../activity/activity-list', () => ({
  ActivityList: () => <div data-testid="mock-activity-list" />,
}));

const mockUseParams = jest.fn((): Record<string, string | undefined> => ({}));

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useParams: () => mockUseParams(),
}));

jest.mock('../../../hooks/useMultiPolling', () => ({
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('../../../hooks/useTokenSecurityData', () => ({
  useTokenSecurityData: jest.fn(() => ({
    securityData: null,
    isLoading: false,
    error: null,
  })),
}));

const mockOpenBuyCryptoInPdapp = jest.fn();
jest.mock('../../../hooks/ramps/useRamps/useRamps', () => ({
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  __esModule: true,
  default: jest.fn(() => ({
    openBuyCryptoInPdapp: mockOpenBuyCryptoInPdapp,
  })),
}));

const mockGoToBuy = jest.fn().mockResolvedValue('native');
jest.mock('../../../hooks/ramps/useRampsNavigation/useRampsNavigation', () => ({
  // TODO: Fix in https://github.com/MetaMask/metamask-extension/issues/31860
  // eslint-disable-next-line @typescript-eslint/naming-convention
  __esModule: true,
  default: jest.fn(() => ({
    goToBuy: mockGoToBuy,
  })),
}));

const selectedAccountAddress = 'cf8dace4-9439-4bd4-b3a8-88c821c8fcb3';

const DEFAULT_ASSETS_BY_SELECTED_ACCOUNT_GROUP = {
  '0x1': [
    {
      assetId: '0x0000000000000000000000000000000000000000',
      rawBalance: '0x0',
      balance: '0',
      fiat: {
        balance: 0,
      },
    },
    {
      assetId: '0x309375769E79382beFDEc5bdab51063AeBDC4936',
      rawBalance: '0x0',
      balance: '0',
      fiat: {
        balance: 0,
      },
    },
    {
      assetId: '0xe4246B1Ac0Ba6839d9efA41a8A30AE3007185f55',
      rawBalance: '0x0',
      balance: '0',
      fiat: {
        balance: 0,
      },
    },
    {
      assetId: '0xacA92E438df0B2401fF60dA7E4337B687a2435DA',
      rawBalance: '0x0',
      balance: '0',
      fiat: {
        balance: 0,
      },
    },
  ],
};

const ARC_USDC_ASSETS_BY_SELECTED_ACCOUNT_GROUP = {
  [CHAIN_IDS.ARC]: [
    {
      assetId: '0x0000000000000000000000000000000000000000',
      isNative: true,
      rawBalance: '0x75bcd15',
      balance: '123.456789',
      fiat: { balance: 123.456789 },
    },
  ],
};

jest.mock('../../../selectors/assets', () => ({
  ...jest.requireActual('../../../selectors/assets'),
  getAssetsBySelectedAccountGroup: jest.fn(),
}));

describe('AssetPage', () => {
  const mockStore = {
    localeMessages: {
      currentLocale: 'en',
    },
    appState: {
      confirmationExchangeRates: {},
    },
    confirmTransaction: {
      txData: {},
    },
    metamask: {
      ...mockMultichainNetworkState(),
      txHistory: {},
      remoteFeatureFlags: {
        batchSell: { enabled: true },
        bridgeConfig: {
          support: true,
        },
      },
      tokenList: {},
      selectedCurrency: 'usd',
      accounts: {},
      ...mockNetworkState({ chainId: CHAIN_IDS.MAINNET }),
      // Native asset page uses symbol TEST; token marketData uses network nativeCurrency ETH.
      assetsInfo: {
        'eip155:1/slip44:60': {
          type: 'native',
          decimals: 18,
          symbol: 'TEST',
        },
        'eip155:10/slip44:60': {
          type: 'native',
          decimals: 18,
          symbol: 'ETH',
        },
      },
      assetsPrice: {
        'eip155:1/slip44:60': {
          assetPriceType: 'fungible',
          price: 123,
          usdPrice: 123,
          lastUpdated: 0,
        },
        'eip155:10/slip44:60': {
          assetPriceType: 'fungible',
          price: 123,
          usdPrice: 123,
          lastUpdated: 0,
        },
      },
      assetsBalance: {
        [selectedAccountAddress]: {
          'eip155:1/slip44:60': { amount: '0' },
        },
      },
      useCurrencyRateCheck: true,
      preferences: {},
      enabledNetworkMap: {
        eip155: {},
      },
      selectedAccountGroup: 'entropy:01JKAF3DSGM3AB87EM9N0K41AJ/0',
      accountTree: {
        wallets: {
          'entropy:01JKAF3DSGM3AB87EM9N0K41AJ': {
            id: 'entropy:01JKAF3DSGM3AB87EM9N0K41AJ',
            type: 'entropy',
            groups: {
              'entropy:01JKAF3DSGM3AB87EM9N0K41AJ/0': {
                id: 'entropy:01JKAF3DSGM3AB87EM9N0K41AJ/0',
                type: 'multichain-account',
                accounts: [selectedAccountAddress],
                metadata: {
                  name: 'Account 1',
                  entropy: {
                    groupIndex: 0,
                  },
                  hidden: false,
                  pinned: false,
                  lastSelected: 0,
                },
              },
            },
            metadata: {
              name: 'Wallet 1',
              entropy: {
                id: '01JKAF3DSGM3AB87EM9N0K41AJ',
              },
            },
          },
        },
      },
      internalAccounts: {
        accounts: {
          [selectedAccountAddress]: {
            address: selectedAccountAddress,
            id: selectedAccountAddress,
            metadata: {
              name: 'Test Account',
              keyring: {
                type: 'HD Key Tree',
              },
            },
            options: {},
            methods: ETH_EOA_METHODS,
            type: EthAccountType.Eoa,
            scopes: [EthScope.Eoa],
          },
        },
        selectedAccount: selectedAccountAddress,
      },
      keyrings: [
        {
          type: KeyringType.hdKeyTree,
          accounts: ['0x1', '0x2'],
        },
        {
          type: KeyringType.ledger,
          accounts: [],
        },
      ],
      accountsAssets: {},
      useExternalServices: true,
    },
  };

  const store = configureMockStore([thunk])(mockStore);

  let openTabSpy: jest.SpyInstance;

  beforeAll(() => {
    jest.clearAllMocks();
    Object.defineProperty(global, 'platform', {
      value: {
        openTab: jest.fn(),
      },
    });
    openTabSpy = jest.spyOn(global.platform, 'openTab');
    setBackgroundConnection({
      messengerCall: jest.fn((actionType: string) => {
        if (actionType === 'AuthenticationController:getBearerToken') {
          return Promise.resolve('mock-bearer-token');
        }
        return Promise.resolve(undefined);
      }),
    } as never);
  });

  beforeEach(() => {
    openTabSpy.mockClear();

    nock('https://price.api.cx.metamask.io')
      .get(/\/v3\/historical-prices\//u)
      .query(true)
      .reply(200, {})
      .persist();

    // Mocking Date.now would not be sufficient, since it would render differently
    // depending on the machine's timezone. Mock the formatter instead.
    jest.spyOn(Intl, 'DateTimeFormat').mockImplementation(() => {
      return {
        format: () => 'Jun 9, 8:10 PM',
        resolvedOptions: jest.fn(),
        formatToParts: jest.fn(),
        formatRange: jest.fn(),
        formatRangeToParts: jest.fn(),
      };
    });
    // Clear previous mock implementations
    (useMultiPolling as jest.Mock).mockClear();

    mockUseParams.mockReturnValue({});

    mockUseMoneyEarnBanner.mockReturnValue({
      isVisible: false,
      isCtaDisabled: false,
      apyPercentFormatted: undefined,
      onBannerClick: jest.fn(),
      onCtaClick: jest.fn(),
      onDismiss: jest.fn(),
    });
    mockUseMoneyAssetOverviewBalanceCta.mockReturnValue({
      display: undefined,
      isStartEarningDisabled: false,
      isLoading: false,
      onStartEarning: mockOnStartEarning,
      onProjectionTooltipOpen: mockOnProjectionTooltipOpen,
    });

    mockUseAssetPerpsMarket.mockReturnValue({
      market: undefined,
      isLoading: false,
    });
    mockUsePerpsPositionForAsset.mockReturnValue({
      position: undefined,
      isLoading: false,
    });
    mockUseTokenAssetQuery.mockReturnValue({ data: null });

    // Return a stable (same-reference) default so Reselect's input stability
    // check does not trigger a warning when getAsset calls this selector twice.
    (getAssetsBySelectedAccountGroup as unknown as jest.Mock).mockReturnValue(
      DEFAULT_ASSETS_BY_SELECTED_ACCOUNT_GROUP,
    );

    // Mock implementation for useMultiPolling
    (useMultiPolling as jest.Mock).mockImplementation(({ input }) => {
      // Mock startPolling and stopPollingByPollingToken for each input
      const startPolling = jest.fn().mockResolvedValue('mockPollingToken');
      const stopPollingByPollingToken = jest.fn();

      input.forEach((inputItem: string) => {
        const key = JSON.stringify(inputItem);
        // Simulate returning a unique token for each input
        startPolling.mockResolvedValueOnce(`mockToken-${key}`);
      });

      return { startPolling, stopPollingByPollingToken };
    });
  });

  afterEach(() => {
    store.clearActions();
    jest.restoreAllMocks();
    nock.cleanAll();
  });

  const native = {
    type: AssetType.native,
    chainId: '0x1',
    symbol: 'TEST',
    image: '',
    isOriginalNativeSymbol: true,
    balance: {
      value: '0',
      display: '0',
      fiat: '',
    },
    decimals: 18,
  } as const;

  const token = {
    type: AssetType.token,
    chainId: '0x1',
    address: '0xF0906D83c5a0bD6b74bC9b62D7D9F2014c6525C0',
    symbol: 'TEST',
    decimals: 18,
    image: '',
    balance: {
      value: '0',
      display: '0',
      fiat: '',
    },
  } as const;

  it('renders token decimals with a dedicated test id', () => {
    const { getByTestId } = renderWithProvider(
      <AssetPage asset={token} optionsButton={null} />,
      store,
    );

    expect(getByTestId('asset-token-decimals')).toHaveTextContent('18');
  });

  it('should not show a modal when token passed in props is not an ERC721', () => {
    renderWithProvider(<AssetPage asset={token} optionsButton={null} />, store);
    const actions = store.getActions();
    expect(actions).toHaveLength(0);
  });

  it('should show ConvertTokenToNFT modal when token passed in props is an ERC721', () => {
    renderWithProvider(
      <AssetPage asset={{ ...token, isERC721: true }} optionsButton={null} />,
      store,
    );
    const actions = store.getActions();
    expect(actions).toHaveLength(1);
    expect(actions[0].type).toBe('UI_MODAL_OPEN');
    expect(actions[0].payload).toStrictEqual({
      name: 'CONVERT_TOKEN_TO_NFT',
      tokenAddress: token.address,
    });
  });

  it('should enable the buy button on supported chains', () => {
    const { queryByTestId } = renderWithProvider(
      <AssetPage asset={token} optionsButton={null} />,
      store,
    );
    const buyButton = queryByTestId('token-overview-buy');
    expect(buyButton).toBeInTheDocument();
    expect(buyButton).toBeEnabled();
  });

  it('keeps the buy button enabled on unsupported chains', () => {
    const { queryByTestId } = renderWithProvider(
      <AssetPage asset={token} optionsButton={null} />,
      configureMockStore([thunk])({
        ...mockStore,
        metamask: {
          ...mockStore.metamask,
          ...mockNetworkState({ chainId: CHAIN_IDS.SEPOLIA }),
        },
      }),
    );
    const buyButton = queryByTestId('token-overview-buy');
    expect(buyButton).toBeInTheDocument();
    expect(buyButton).toBeEnabled();
  });

  it('opens the in-extension buy flow when clicking the buy button', async () => {
    const mockedStoreWithBuyableChainId = {
      ...mockStore,
      metamask: {
        ...mockStore.metamask,
        ...mockNetworkState({ chainId: CHAIN_IDS.POLYGON }),
      },
    };
    const mockedStore = configureMockStore([thunk])(
      mockedStoreWithBuyableChainId,
    );

    const { queryByTestId } = renderWithProvider(
      <AssetPage asset={token} optionsButton={null} />,
      mockedStore,
    );
    const buyButton = queryByTestId('token-overview-buy');
    expect(buyButton).toBeInTheDocument();
    expect(buyButton).not.toBeDisabled();

    fireEvent.click(buyButton as HTMLElement);
    expect(mockGoToBuy).toHaveBeenCalledTimes(1);
  });

  it('hides the Send button when token balance is zero', () => {
    const { queryByTestId } = renderWithProvider(
      <AssetPage asset={token} optionsButton={null} />,
      store,
    );

    expect(queryByTestId('eth-overview-send')).not.toBeInTheDocument();
  });

  it('shows the Send button when token balance is greater than zero', () => {
    // Use mockReturnValue (not mockReturnValueOnce) so that Reselect's input
    // stability check — which calls the selector twice — always gets the same
    // reference.  The outer beforeEach will reset this for the next test.
    (getAssetsBySelectedAccountGroup as unknown as jest.Mock).mockReturnValue({
      '0x1': [
        {
          assetId: '0x0000000000000000000000000000000000000000',
          rawBalance: '0x0',
          balance: '0',
          fiat: { balance: 0 },
        },
        {
          assetId: token.address,
          rawBalance: '0x1',
          balance: '1',
          fiat: { balance: 0 },
        },
      ],
    });

    const { queryByTestId } = renderWithProvider(
      <AssetPage asset={token} optionsButton={null} />,
      store,
    );

    expect(queryByTestId('eth-overview-send')).toBeInTheDocument();
  });

  it('uses the Arc native balance on the ERC20 USDC token page', () => {
    (getAssetsBySelectedAccountGroup as unknown as jest.Mock).mockReturnValue(
      ARC_USDC_ASSETS_BY_SELECTED_ACCOUNT_GROUP,
    );

    const { queryByTestId } = renderWithProvider(
      <AssetPage
        asset={{
          ...token,
          chainId: CHAIN_IDS.ARC,
          address: '0x3600000000000000000000000000000000000000',
          symbol: 'USDC',
          decimals: 6,
        }}
        optionsButton={null}
      />,
      store,
    );

    expect(queryByTestId('eth-overview-send')).toBeInTheDocument();
  });

  it('should show the Swap button if chain id is supported', async () => {
    const { queryByTestId } = renderWithProvider(
      <AssetPage asset={token} optionsButton={null} />,
      store,
    );
    const swapButton = queryByTestId('token-overview-swap');
    expect(swapButton).toBeInTheDocument();
    expect(swapButton).not.toBeDisabled();
  });

  it('should render Swap button on testnet chains', async () => {
    const { queryByTestId } = renderWithProvider(
      <AssetPage asset={token} optionsButton={null} />,
      configureMockStore([thunk])({
        ...mockStore,
        metamask: {
          ...mockStore.metamask,
          ...mockNetworkState({ chainId: CHAIN_IDS.SEPOLIA }),
        },
      }),
    );
    const swapButton = queryByTestId('token-overview-swap');
    expect(swapButton).toBeInTheDocument();
    expect(swapButton).not.toBeDisabled();
  });

  it('should render the network name', async () => {
    const mockedStore = configureMockStore([thunk])(mockStore);

    const { queryByTestId } = renderWithProvider(
      <AssetPage asset={token} optionsButton={null} />,
      mockedStore,
    );
    const networkNode = queryByTestId('asset-network');
    expect(networkNode).toBeInTheDocument();
    expect(networkNode?.textContent).toBe(MAINNET_DISPLAY_NAME);
  });

  it('should render a native asset', () => {
    const { getByTestId } = renderWithProvider(
      <AssetPage asset={native} optionsButton={null} />,
      store,
      '/0x1',
    );
    expect(getByTestId('asset-name')).toHaveTextContent(native.symbol);
  });

  it('renders the token name with the ticker and compact address under it', () => {
    const { getByTestId, queryByTestId } = renderWithProvider(
      <AssetPage
        asset={{ ...token, name: 'Test Token' }}
        optionsButton={null}
      />,
      store,
    );

    expect(getByTestId('asset-name')).toHaveTextContent('Test Token');
    expect(getByTestId('asset-page-header-ticker')).toHaveTextContent('TEST');
    expect(getByTestId('asset-page-header-address')).toHaveTextContent(
      '0x..25C0',
    );
    expect(queryByTestId('asset-page-header-subtitle')).toBeInTheDocument();
  });

  describe('Perps actions on the native asset page', () => {
    const renderNative = () =>
      renderWithProvider(
        <AssetPage asset={native} optionsButton={null} />,
        store,
        '/0x1',
      );

    it('holds a skeleton while the market lookup is in flight', () => {
      mockUseAssetPerpsMarket.mockReturnValue({
        market: undefined,
        isLoading: true,
      });

      const { queryByTestId } = renderNative();

      expect(queryByTestId('asset-perps-actions-skeleton')).toBeInTheDocument();
      expect(queryByTestId('coin-overview-buy')).not.toBeInTheDocument();
      expect(queryByTestId('coin-overview-swap')).not.toBeInTheDocument();
      expect(queryByTestId('perps-trade-buttons')).not.toBeInTheDocument();
    });

    it('holds a skeleton while the position lookup for a matched market is in flight', () => {
      mockUseAssetPerpsMarket.mockReturnValue({
        market: { name: 'ETH' },
        isLoading: false,
      });
      mockUsePerpsPositionForAsset.mockReturnValue({
        position: undefined,
        isLoading: true,
      });

      const { queryByTestId } = renderNative();

      expect(queryByTestId('asset-perps-actions-skeleton')).toBeInTheDocument();
      expect(queryByTestId('perps-trade-buttons')).not.toBeInTheDocument();
    });

    it('renders the Perps row when position loading settled with none', () => {
      mockUseAssetPerpsMarket.mockReturnValue({
        market: { name: 'ETH' },
        isLoading: false,
      });
      mockUsePerpsPositionForAsset.mockReturnValue({
        position: undefined,
        isLoading: false,
      });

      const { queryByTestId } = renderNative();

      expect(
        queryByTestId('asset-perps-actions-skeleton'),
      ).not.toBeInTheDocument();
      expect(queryByTestId('perps-trade-buttons')).toHaveAttribute(
        'data-market',
        'ETH',
      );
    });

    it('renders the Perps row and the open position section once the lookups resolve', () => {
      mockUseAssetPerpsMarket.mockReturnValue({
        market: { name: 'ETH' },
        isLoading: false,
      });

      const { queryByTestId } = renderNative();

      expect(
        queryByTestId('asset-perps-actions-skeleton'),
      ).not.toBeInTheDocument();
      expect(queryByTestId('perps-trade-buttons')).toHaveAttribute(
        'data-market',
        'ETH',
      );
      expect(queryByTestId('asset-perps-position-section')).toHaveAttribute(
        'data-market',
        'ETH',
      );
      expect(queryByTestId('coin-overview-buy')).not.toBeInTheDocument();
      expect(queryByTestId('coin-overview-swap')).not.toBeInTheDocument();
    });

    it('renders Receive rather than Send for a zero-balance native Perps asset', () => {
      mockUseAssetPerpsMarket.mockReturnValue({
        market: { name: 'ETH' },
        isLoading: false,
      });

      const { queryByTestId } = renderNative();

      expect(queryByTestId('coin-overview-receive')).toBeInTheDocument();
      expect(queryByTestId('coin-overview-send')).not.toBeInTheDocument();
    });

    it('keeps the standard row and no position section when the asset has no market', () => {
      const { queryByTestId } = renderNative();

      expect(
        queryByTestId('asset-perps-actions-skeleton'),
      ).not.toBeInTheDocument();
      expect(queryByTestId('perps-trade-buttons')).not.toBeInTheDocument();
      expect(
        queryByTestId('asset-perps-position-section'),
      ).not.toBeInTheDocument();
      expect(queryByTestId('coin-overview-buy')).toBeInTheDocument();
    });
  });

  describe('Perps actions on an RWA token asset page', () => {
    const msft = {
      ...token,
      address: '0xe93237c50d904957cf27e7b1133b510c669c2e74',
      symbol: 'MSFT',
    };

    it('looks the market up by the token API rwaData ticker', () => {
      mockUseTokenAssetQuery.mockReturnValue({
        data: { rwaData: { ticker: 'MSFT' } },
      });
      mockUseAssetPerpsMarket.mockReturnValue({
        market: { name: 'xyz:MSFT' },
        isLoading: false,
      });

      const { queryByTestId } = renderWithProvider(
        <AssetPage asset={msft} optionsButton={null} />,
        store,
      );

      expect(mockUseAssetPerpsMarket).toHaveBeenCalledWith('MSFT', {
        isRwa: true,
      });
      expect(queryByTestId('perps-trade-buttons')).toHaveAttribute(
        'data-market',
        'xyz:MSFT',
      );
    });

    it('does not fetch rwaData when external services are off', () => {
      renderWithProvider(
        <AssetPage asset={msft} optionsButton={null} />,
        configureMockStore([thunk])({
          ...mockStore,
          metamask: { ...mockStore.metamask, useExternalServices: false },
        }),
      );

      expect(mockUseTokenAssetQuery).toHaveBeenCalledWith(
        expect.objectContaining({ enabled: false }),
      );
    });
  });

  it('should render an ERC20 asset without prices', async () => {
    const address = '0x309375769E79382beFDEc5bdab51063AeBDC4936';
    const assetId = `eip155:1/erc20:${address}`;

    const { queryByTestId } = renderWithProvider(
      <AssetPage asset={{ ...token, address }} optionsButton={null} />,
      configureMockStore([thunk])({
        ...mockStore,
        metamask: {
          ...mockStore.metamask,
          assetsInfo: {
            ...mockStore.metamask.assetsInfo,
            [assetId]: {
              type: 'erc20',
              decimals: 18,
              symbol: 'TEST',
            },
          },
          assetsPrice: {
            ...mockStore.metamask.assetsPrice,
            [assetId]: {
              assetPriceType: 'fungible',
              // price in native * native rate
              price: 123 * 123,
              lastUpdated: 0,
            },
          },
        },
      }),
    );

    // Verify loading finishes and we show the empty state (API returned no prices)
    await waitFor(() => {
      const chart = queryByTestId('asset-chart-empty-state');
      expect(chart).toBeInTheDocument();
    });
  });

  it('should render an ERC20 token with prices', async () => {
    const address = '0xe4246B1Ac0Ba6839d9efA41a8A30AE3007185f55';
    const assetId = `eip155:1/erc20:${address}`;
    const marketCap = 456;
    const ethRate = 123;

    // Mock price history (v3 CAIP path; address must match checksummed segment from useHistoricalPrices)
    nock('https://price.api.cx.metamask.io')
      .get(
        `/v3/historical-prices/eip155:1/erc20:${toChecksumHexAddress(address)}`,
      )
      .query(true)
      .reply(200, { prices: [[1, 1]] });

    const { queryByTestId, container } = renderWithProvider(
      <AssetPage asset={{ ...token, address }} optionsButton={null} />,
      configureMockStore([thunk])({
        ...mockStore,
        metamask: {
          ...mockStore.metamask,
          assetsInfo: {
            ...mockStore.metamask.assetsInfo,
            [assetId]: {
              type: 'erc20',
              decimals: 18,
              symbol: 'TEST',
            },
          },
          assetsPrice: {
            ...mockStore.metamask.assetsPrice,
            [assetId]: {
              assetPriceType: 'fungible',
              price: 123 * ethRate,
              marketCap: marketCap * ethRate,
              lastUpdated: 0,
            },
          },
        },
      }),
      '/0x1/0xe4246B1Ac0Ba6839d9efA41a8A30AE3007185f55',
    );

    // Verify chart is rendered
    await waitFor(() => {
      const chart = queryByTestId('asset-price-chart');
      expect(chart).toBeInTheDocument();
    });

    // Verify market data is rendered
    const marketCapElement = queryByTestId('asset-market-cap');
    expect(marketCapElement).toHaveTextContent('$56.09K');
  });

  describe('Money earn CTAs', () => {
    it('does not render the Money earn CTAs when ineligible', () => {
      const { queryByTestId, getByTestId } = renderWithProvider(
        <AssetPage asset={token} optionsButton={null} />,
        store,
      );

      expect(queryByTestId('money-earn-banner')).not.toBeInTheDocument();
      expect(
        queryByTestId('money-asset-overview-balance-cta-description'),
      ).not.toBeInTheDocument();
      expect(
        queryByTestId('money-asset-overview-balance-cta-start-earning'),
      ).not.toBeInTheDocument();
      expect(getByTestId('asset-name')).toBeInTheDocument();
    });

    it('evaluates eligibility for the page token', () => {
      renderWithProvider(
        <AssetPage asset={token} optionsButton={null} />,
        store,
      );

      const expectedToken = expect.objectContaining({
        address: toChecksumHexAddress(token.address),
        chainId: token.chainId,
        symbol: token.symbol,
      });
      expect(mockUseMoneyEarnBanner).toHaveBeenCalledWith(expectedToken);
      expect(mockUseMoneyAssetOverviewBalanceCta).toHaveBeenCalledWith(
        expectedToken,
        { enabled: true },
      );
    });

    it('renders the earn banner when eligible', () => {
      mockUseMoneyEarnBanner.mockReturnValue({
        isVisible: true,
        isCtaDisabled: false,
        apyPercentFormatted: '6%',
        onBannerClick: jest.fn(),
        onCtaClick: jest.fn(),
        onDismiss: jest.fn(),
      });

      const { getByTestId } = renderWithProvider(
        <AssetPage asset={token} optionsButton={null} />,
        store,
      );

      expect(getByTestId('money-earn-banner-title')).toHaveTextContent(
        messages.moneyEarnApyTitle.message.replace('$1', '6%'),
      );
    });

    it('renders the earn banner above an unchanged balance section for an aToken', () => {
      const aToken = {
        ...token,
        address: '0x98C23E9d8f34FEFb1B7BD6a91B7FF122F4e16F5c',
        symbol: 'AUSDC',
        decimals: 6,
      } as const;
      mockUseMoneyEarnBanner.mockReturnValue({
        isVisible: true,
        isCtaDisabled: false,
        apyPercentFormatted: '6%',
        onBannerClick: jest.fn(),
        onCtaClick: jest.fn(),
        onDismiss: jest.fn(),
      });

      const { getByTestId, getByText } = renderWithProvider(
        <AssetPage asset={aToken} optionsButton={null} />,
        store,
      );

      expect(mockUseMoneyEarnBanner).toHaveBeenCalledWith(
        expect.objectContaining({
          address: toChecksumHexAddress(aToken.address),
          chainId: aToken.chainId,
          symbol: 'AUSDC',
        }),
      );
      expect(getByTestId('money-earn-banner-source-image')).toHaveAttribute(
        'src',
        './images/money-earn-banner-ausdc.png',
      );
      expect(getByTestId('money-earn-banner-cta')).toHaveTextContent(
        messages.moneyEarnBannerCta.message.replace('$1', 'AUSDC'),
      );

      const yourBalanceHeading = getByText(messages.yourBalance.message);
      expect(
        getByTestId('money-earn-banner').compareDocumentPosition(
          yourBalanceHeading,
        ),
      ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      expect(getByTestId('asset-token-decimals')).toHaveTextContent('6');
    });

    it('renders placeholders while the APY loads', () => {
      mockUseMoneyAssetOverviewBalanceCta.mockReturnValue({
        display: undefined,
        isStartEarningDisabled: false,
        isLoading: true,
        onStartEarning: mockOnStartEarning,
        onProjectionTooltipOpen: mockOnProjectionTooltipOpen,
      });

      const { getByTestId, queryByTestId } = renderWithProvider(
        <AssetPage asset={token} optionsButton={null} />,
        store,
      );

      expect(
        getByTestId('money-asset-overview-balance-cta-description-skeleton'),
      ).toBeInTheDocument();
      expect(
        getByTestId('money-asset-overview-balance-cta-start-earning-skeleton'),
      ).toBeInTheDocument();
      expect(
        queryByTestId('money-asset-overview-balance-cta-start-earning'),
      ).not.toBeInTheDocument();
      expect(
        queryByTestId('money-asset-overview-balance-cta-apy'),
      ).not.toBeInTheDocument();
    });

    it('renders the balance earn section when eligible', () => {
      mockUseMoneyAssetOverviewBalanceCta.mockReturnValue({
        display: {
          apyPercent: 6.2,
          apyPercentFormatted: '6.2%',
          projectedEarningsFormatted: '+$74.34',
        },
        isStartEarningDisabled: false,
        isLoading: false,
        onStartEarning: mockOnStartEarning,
        onProjectionTooltipOpen: mockOnProjectionTooltipOpen,
      });

      const { getByTestId } = renderWithProvider(
        <AssetPage asset={token} optionsButton={null} />,
        store,
      );

      expect(
        getByTestId('money-asset-overview-balance-cta-description'),
      ).toHaveTextContent(
        messages.moneyEarnBalanceDescription.message
          .replace('$1', 'TEST')
          .replace('$2', '+$74.34'),
      );
      expect(
        getByTestId('money-asset-overview-balance-cta-apy'),
      ).toHaveTextContent(messages.moneyEarnApy.message.replace('$1', '6.2%'));

      fireEvent.click(
        getByTestId('money-asset-overview-balance-cta-start-earning'),
      );

      expect(mockOnStartEarning).toHaveBeenCalledTimes(1);
    });
  });

  describe('mUSD asset page feature flags', () => {
    const musdToken = {
      type: AssetType.token,
      chainId: CHAIN_IDS.MAINNET,
      address: '0xacA92E438df0B2401fF60dA7E4337B687a2435DA',
      symbol: 'MUSD',
      decimals: 6,
      image: '',
      balance: {
        value: '0',
        display: '0',
        fiat: '',
      },
    } as const;

    const musdRemoteFlags = (overrides: {
      earnMusdConversionFlowEnabled?: boolean;
    }) => ({
      bridgeConfig: {
        support: true,
      },
      earnMusdConversionFlowEnabled: true,
      ...overrides,
    });

    it('falls back to standard balance layout when conversion flow is off', () => {
      const { queryByTestId, getByText } = renderWithProvider(
        <AssetPage asset={musdToken} optionsButton={null} />,
        configureMockStore([thunk])({
          ...mockStore,
          metamask: {
            ...mockStore.metamask,
            remoteFeatureFlags: musdRemoteFlags({
              earnMusdConversionFlowEnabled: false,
            }),
          },
        }),
      );

      expect(getByText(messages.yourBalance.message)).toBeInTheDocument();
      expect(queryByTestId('musd-position-section')).not.toBeInTheDocument();
    });

    it('renders the position section when the conversion flow is on', () => {
      const { queryByTestId } = renderWithProvider(
        <AssetPage asset={musdToken} optionsButton={null} />,
        configureMockStore([thunk])({
          ...mockStore,
          metamask: {
            ...mockStore.metamask,
            remoteFeatureFlags: musdRemoteFlags({}),
          },
        }),
      );

      expect(queryByTestId('musd-position-section')).toBeInTheDocument();
    });

    it('disables the Money balance CTA when the position replaces the balance section', () => {
      renderWithProvider(
        <AssetPage asset={musdToken} optionsButton={null} />,
        configureMockStore([thunk])({
          ...mockStore,
          metamask: {
            ...mockStore.metamask,
            remoteFeatureFlags: musdRemoteFlags({}),
          },
        }),
      );

      expect(mockUseMoneyAssetOverviewBalanceCta).toHaveBeenLastCalledWith(
        expect.anything(),
        { enabled: false },
      );
    });
  });

  describe('route CAIP asset id', () => {
    const stellarChainId = 'stellar:pubnet';
    const stellarUsdcAssetId =
      'stellar:pubnet/asset:USDC-GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN';
    const stellarXlmAssetId = 'stellar:pubnet/slip44:148';
    const walletId = 'entropy:01JKAF3DSGM3AB87EM9N0K41AJ';
    const groupId = 'entropy:01JKAF3DSGM3AB87EM9N0K41AJ/0';

    const createStellarAssetPageStore = (
      assetsBalance: Record<string, Record<string, unknown>> = {},
    ) => {
      const wallet = mockStore.metamask.accountTree.wallets[walletId];

      return configureMockStore([thunk])({
        ...mockStore,
        metamask: {
          ...mockStore.metamask,
          assetsInfo: {
            ...mockStore.metamask.assetsInfo,
            [stellarXlmAssetId]: {
              type: 'native',
              decimals: 7,
              symbol: 'XLM',
            },
          },
          assetsBalance,
          accountTree: {
            wallets: {
              [walletId]: {
                ...wallet,
                groups: {
                  ...wallet.groups,
                  [groupId]: {
                    ...wallet.groups[groupId],
                    accounts: [
                      selectedAccountAddress,
                      MOCK_ACCOUNT_STELLAR_PUBNET.id,
                    ],
                  },
                },
              },
            },
          },
          internalAccounts: {
            ...mockStore.metamask.internalAccounts,
            accounts: {
              ...mockStore.metamask.internalAccounts.accounts,
              [MOCK_ACCOUNT_STELLAR_PUBNET.id]: MOCK_ACCOUNT_STELLAR_PUBNET,
            },
          },
        },
      });
    };

    beforeEach(() => {
      // No account-group asset, so bip44Asset and assetId cannot supply the id.
      (getAssetsBySelectedAccountGroup as unknown as jest.Mock).mockReturnValue(
        {},
      );
    });

    it('shows the activate card when the route CAIP asset id requires activation', () => {
      mockUseParams.mockReturnValue({
        chainId: stellarChainId,
        asset: stellarUsdcAssetId,
      });

      const { getByTestId } = renderWithProvider(
        <AssetPage
          asset={
            {
              type: AssetType.token,
              chainId: stellarChainId,
              address: stellarUsdcAssetId,
              symbol: 'USDC',
              decimals: 7,
              image: '',
            } as unknown as Asset
          }
          optionsButton={null}
        />,
        createStellarAssetPageStore(),
      );

      expect(getByTestId('asset-activate-card')).toBeInTheDocument();
    });

    it('shows the XLM spendable balance when the route CAIP asset id is native XLM', () => {
      mockUseParams.mockReturnValue({
        chainId: stellarChainId,
        asset: stellarXlmAssetId,
      });

      const { getByTestId } = renderWithProvider(
        <AssetPage
          asset={
            {
              type: AssetType.native,
              chainId: stellarChainId,
              symbol: 'XLM',
              image: '',
              isOriginalNativeSymbol: true,
              decimals: 7,
            } as unknown as Asset
          }
          optionsButton={null}
        />,
        createStellarAssetPageStore({
          [MOCK_ACCOUNT_STELLAR_PUBNET.id]: {
            [stellarXlmAssetId]: {
              amount: '10',
              metadata: {
                minimumReserveBalance: '25000000',
                spendableBalance: '75000000',
              },
            },
          },
        }),
      );

      expect(getByTestId('spendable-balance-section')).toBeInTheDocument();
      expect(
        getByTestId('spendable-balance-spendable-balance'),
      ).toHaveTextContent('7.5 XLM');
    });
  });

  describe('non-EVM native asset balance', () => {
    const btcNativeAssetId = `${BtcScope.Mainnet}/slip44:0`;
    const solNativeAssetId = `${SolScope.Mainnet}/slip44:501`;
    const walletId = 'entropy:01JKAF3DSGM3AB87EM9N0K41AJ';
    const groupId = 'entropy:01JKAF3DSGM3AB87EM9N0K41AJ/0';

    const btcNative = {
      type: AssetType.native,
      chainId: BtcScope.Mainnet,
      symbol: 'BTC',
      image: '',
      isOriginalNativeSymbol: true,
      decimals: 8,
    } as unknown as Asset;

    // Selected account and network point at Solana while viewing the BTC page.
    const createSolanaSelectedStore = () => {
      const wallet = mockStore.metamask.accountTree.wallets[walletId];

      return configureMockStore([thunk])({
        ...mockStore,
        metamask: {
          ...mockStore.metamask,
          isEvmSelected: false,
          selectedMultichainNetworkChainId: SolScope.Mainnet,
          // Legacy (MultichainAssetsController) and unified (AssetsController)
          // shapes, so the test holds regardless of the assets-unify flag.
          accountsAssets: {
            [MOCK_ACCOUNT_SOLANA_MAINNET.id]: [solNativeAssetId],
            [MOCK_ACCOUNT_BIP122_P2WPKH.id]: [btcNativeAssetId],
          },
          assetsBalance: {
            ...mockStore.metamask.assetsBalance,
            [MOCK_ACCOUNT_SOLANA_MAINNET.id]: {
              [solNativeAssetId]: { amount: '1' },
            },
            [MOCK_ACCOUNT_BIP122_P2WPKH.id]: {
              [btcNativeAssetId]: { amount: '0.005' },
            },
          },
          accountTree: {
            wallets: {
              [walletId]: {
                ...wallet,
                groups: {
                  ...wallet.groups,
                  [groupId]: {
                    ...wallet.groups[groupId],
                    accounts: [
                      selectedAccountAddress,
                      MOCK_ACCOUNT_BIP122_P2WPKH.id,
                      MOCK_ACCOUNT_SOLANA_MAINNET.id,
                    ],
                  },
                },
              },
            },
          },
          internalAccounts: {
            accounts: {
              ...mockStore.metamask.internalAccounts.accounts,
              [MOCK_ACCOUNT_BIP122_P2WPKH.id]: MOCK_ACCOUNT_BIP122_P2WPKH,
              [MOCK_ACCOUNT_SOLANA_MAINNET.id]: MOCK_ACCOUNT_SOLANA_MAINNET,
            },
            selectedAccount: MOCK_ACCOUNT_SOLANA_MAINNET.id,
          },
        },
      });
    };

    beforeEach(() => {
      (getAssetsBySelectedAccountGroup as unknown as jest.Mock).mockReturnValue(
        {
          [BtcScope.Mainnet]: [
            {
              assetId: btcNativeAssetId,
              chainId: BtcScope.Mainnet,
              isNative: true,
              symbol: 'BTC',
              decimals: 8,
              rawBalance: '0x7a120',
              balance: '0.005',
              fiat: { balance: 1.58 },
            },
          ],
        },
      );
    });

    it('shows the BTC balance when a different non-EVM network is globally selected', () => {
      mockUseParams.mockReturnValue({
        chainId: BtcScope.Mainnet,
        asset: btcNativeAssetId,
      });

      const { getByTestId } = renderWithProvider(
        <AssetPage asset={btcNative} optionsButton={null} />,
        createSolanaSelectedStore(),
      );

      expect(getByTestId('multichain-token-list-item-value')).toHaveTextContent(
        '0.005',
      );
    });

    it('falls back to the chain native asset when the route has no CAIP asset id', () => {
      mockUseParams.mockReturnValue({});

      const { getByTestId } = renderWithProvider(
        <AssetPage asset={btcNative} optionsButton={null} />,
        createSolanaSelectedStore(),
      );

      expect(getByTestId('multichain-token-list-item-value')).toHaveTextContent(
        '0.005',
      );
    });
  });
});
