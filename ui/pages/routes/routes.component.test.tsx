import React, { type ReactElement, type ReactNode } from 'react';
import { Provider } from 'react-redux';
import {
  createMemoryRouter,
  matchRoutes,
  Navigate,
  RouterProvider,
  type RouteObject,
} from 'react-router-dom';
import { act, render as rtlRender, screen } from '@testing-library/react';
import configureMockStore from 'redux-mock-store';
import thunk from 'redux-thunk';
import {
  CONFIRMATION_V_NEXT_ROUTE,
  CROSS_CHAIN_SWAP_ROUTE,
  DEFAULT_ROUTE,
  DISCOVER_SEARCH_ROUTE,
  HARDWARE_WALLET_SIGNATURES_ROUTE,
  MFA_FLOW_ROUTE,
  RAMPS_BUY_INTERSTITIAL_ROUTE,
  TOKEN_MANAGEMENT_ROUTE,
} from '../../helpers/constants/routes';
import { renderWithProvider } from '../../../test/lib/render-helpers-navigate';
import mockSendState from '../../../test/data/mock-send-state.json';
import mockState from '../../../test/data/mock-state.json';
import { useIsOriginalNativeTokenSymbol } from '../../hooks/useIsOriginalNativeTokenSymbol';
import { CHAIN_IDS } from '../../../shared/constants/network';
import { mockNetworkState } from '../../../test/stub/networks';
import useMultiPolling from '../../hooks/useMultiPolling';
import { LegacyLayout } from '../../layouts/legacy-layout';
import { RequireAuthenticated } from '../../layouts/require-authenticated';
import RequireBasicFunctionality from '../../helpers/higher-order-components/require-basic-functionality/require-basic-functionality';
import { RouteMessengerProvider } from '../../contexts/route-messenger';
import { eagerRouteBrand, mmLazyBrand } from '../../helpers/utils/mm-lazy';
import { contactsRoutes } from '../contacts/contacts-router';
import { GlobalMenuRouteTransition } from './global-menu-route-transition';
import { ROUTE_PAGES } from './routes.component';
import Routes, {
  routeConfig,
  TokenManagementFeatureRoute,
  PageNotFound,
} from '.';

const middlewares = [thunk];

// `routeConfig` is inferred from mixed literals, so it is read here as the router's `RouteObject[]`.
const routes = routeConfig as RouteObject[];

const mockShowNetworkDropdown = jest.fn();
const mockHideNetworkDropdown = jest.fn();
const mockFetchWithCache = jest.fn();

jest.mock('webextension-polyfill', () => ({
  runtime: {
    onMessage: {
      addListener: jest.fn(),
      removeListener: jest.fn(),
    },
    // eslint-disable-next-line @typescript-eslint/naming-convention
    getManifest: () => ({ manifest_version: 2 }),
  },
}));

jest.mock('../../store/actions', () => ({
  ...jest.requireActual('../../store/actions'),
  getGasFeeTimeEstimate: jest.fn().mockImplementation(() => Promise.resolve()),
  gasFeeStartPollingByNetworkClientId: jest
    .fn()
    .mockResolvedValue('pollingToken'),
  gasFeeStopPollingByPollingToken: jest.fn(),
  getNetworkConfigurationByNetworkClientId: jest
    .fn()
    .mockResolvedValue({ chainId: '0x5' }),
  showNetworkDropdown: () => mockShowNetworkDropdown,
  hideNetworkDropdown: () => mockHideNetworkDropdown,
  setTokenNetworkFilter: jest.fn(),
}));

// Mock the dispatch function
const mockDispatch = jest.fn();

jest.mock('react-redux', () => {
  const actual = jest.requireActual('react-redux');
  return {
    ...actual,
    useDispatch: () => mockDispatch,
  };
});

jest.mock('../../ducks/domains', () => ({
  ...jest.requireActual('../../ducks/domains'),
  initializeDomainSlice: () => ({ type: 'XXX' }),
}));

jest.mock('../../hooks/useIsOriginalNativeTokenSymbol', () => {
  return {
    useIsOriginalNativeTokenSymbol: jest.fn(),
  };
});

jest.mock('../token-management/index.ts', () => ({
  // eslint-disable-next-line @typescript-eslint/naming-convention
  __esModule: true,
  default: () => <div data-testid="token-management-route" />,
}));

// React 18 can defer React.lazy resolution in CI; resolve token-management synchronously.
jest.mock('../../helpers/utils/mm-lazy', () => {
  const actualMmLazy = jest.requireActual('../../helpers/utils/mm-lazy');

  return {
    ...actualMmLazy,
    mmLazy: (importFn: () => Promise<unknown>) => {
      if (importFn.toString().includes('token-management')) {
        const { default: TokenManagementMock } = jest.requireMock(
          '../token-management/index.ts',
        );
        return Object.assign(TokenManagementMock, {
          [actualMmLazy.mmLazyBrand]: true,
        });
      }

      return actualMmLazy.mmLazy(importFn);
    },
  };
});

jest.mock(
  '../../components/app/metamask-template-renderer/safe-component-list',
);

jest.mock(
  '../../../shared/lib/fetch-with-cache',
  () => () => mockFetchWithCache,
);

jest.mock('../../hooks/musd', () => ({
  useMusdCtaVisibility: () => ({
    shouldShowTokenListItemCta: jest.fn().mockReturnValue(false),
    shouldShowAssetOverviewCta: jest.fn().mockReturnValue(false),
    isTokenWithCta: jest.fn().mockReturnValue(false),
    getCtaKey: jest.fn().mockReturnValue(''),
    isGeoBlocked: false,
    isGeoBlockingLoading: false,
  }),
  useMusdBalance: () => ({
    hasMusdBalance: false,
    totalMusdBalance: '0',
    musdBalancesByChain: {},
    isLoading: false,
  }),
  useMusdNetworkFilter: () => ({
    isPopularNetworksFilterActive: false,
    selectedChainId: null,
    enabledChainIds: [],
  }),
  useMusdConversionTokens: () => ({
    tokens: [],
    isLoading: false,
  }),
  useMusdConversion: () => ({
    startConversionFlow: jest.fn(),
    educationSeen: false,
  }),
  useMusdGeoBlocking: () => ({
    isBlocked: false,
    userCountry: 'US',
    isLoading: false,
    error: null,
    blockedRegions: [],
    blockedMessage: null,
    refreshGeolocation: jest.fn(),
  }),
  useMusdConversionToastStatus: () => ({
    shouldShowToast: false,
    toastMessage: null,
    dismissToast: jest.fn(),
  }),
  useCanBuyMusd: () => ({
    canBuyMusd: false,
  }),
  useCustomAmount: () => ({
    customAmount: null,
    setCustomAmount: jest.fn(),
  }),
  isTokenInWildcardList: jest.fn().mockReturnValue(false),
  checkTokenAllowed: jest.fn().mockReturnValue(false),
}));

jest.mock('../../hooks/useMultiPolling', () => ({
  // eslint-disable-next-line @typescript-eslint/naming-convention
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('../../contexts/shield/shield-subscription', () => ({
  ...jest.requireActual('../../contexts/shield/shield-subscription'),
  useShieldSubscriptionContext: () => ({
    evaluateCohortEligibility: jest.fn(),
  }),
}));

const mockIntersectionObserver = jest.fn();
mockIntersectionObserver.mockReturnValue({
  observe: () => null,
  unobserve: () => null,
  disconnect: () => null,
});
window.IntersectionObserver = mockIntersectionObserver;

type TestState = Record<string, unknown>;

const render = (pathname?: string, state?: TestState) => {
  const store = configureMockStore(middlewares)({
    ...mockSendState,
    ...state,
  });

  return renderWithProvider(<Routes />, store, pathname);
};

// Root-mounted overlays are lazy-loaded, so let their chunks resolve inside act.
const renderSettled = async (pathname?: string, state?: TestState) => {
  const result = render(pathname, state);
  await act(async () => undefined);
  return result;
};

describe('Routes Component', () => {
  jest.mocked(useIsOriginalNativeTokenSymbol).mockImplementation(() => true);

  beforeEach(() => {
    // Clear previous mock implementations
    jest.mocked(useMultiPolling).mockClear();

    // Mock implementation for useMultiPolling
    jest.mocked(useMultiPolling).mockImplementation(({ input }) => {
      // Mock startPolling and stopPollingByPollingToken for each input
      const startPolling = jest.fn().mockResolvedValue('mockPollingToken');
      const stopPollingByPollingToken = jest.fn();

      input.forEach((inputItem) => {
        const key = JSON.stringify(inputItem);
        // Simulate returning a unique token for each input
        startPolling.mockResolvedValueOnce(`mockToken-${key}`);
      });

      return { startPolling, stopPollingByPollingToken };
    });
  });

  afterEach(() => {
    mockShowNetworkDropdown.mockClear();
    mockHideNetworkDropdown.mockClear();
  });

  it('shows the missing-page screen for unknown routes', () => {
    const fallbackRoute = matchRoutes(routes, '/unknown-route')?.at(-1)?.route;
    expect(fallbackRoute).toMatchObject({
      path: '*',
      element: expect.objectContaining({
        type: PageNotFound,
      }),
    });
  });

  it('registers the hardware wallet signing page outside guarded swap routes', () => {
    const path = `${CROSS_CHAIN_SWAP_ROUTE}${HARDWARE_WALLET_SIGNATURES_ROUTE}`;
    const matches = matchRoutes(routes, path);

    expect(matches?.map(({ route }) => route.path)).toStrictEqual([
      undefined,
      path,
    ]);
    expect((matches?.[0].route.element as ReactElement).type).toBe(
      RequireAuthenticated,
    );
  });

  it('registers the MFA flow page where a locked wallet can reach it', () => {
    const matches = matchRoutes(routes, MFA_FLOW_ROUTE);

    expect(matches?.map(({ route }) => route.path)).toStrictEqual([
      undefined,
      MFA_FLOW_ROUTE,
    ]);
    expect((matches?.[0].route.element as ReactElement).type).toBe(
      LegacyLayout,
    );
  });

  it('guards discover search with basic functionality', () => {
    const matches = matchRoutes(routes, DISCOVER_SEARCH_ROUTE);

    expect(matches?.map(({ route }) => route.path)).toStrictEqual([
      undefined,
      undefined,
      DISCOVER_SEARCH_ROUTE,
    ]);
    expect((matches?.[0].route.element as ReactElement).type).toBe(
      RequireAuthenticated,
    );
    expect((matches?.[1].route.element as ReactElement).type).toBe(
      RequireBasicFunctionality,
    );
  });

  it('puts the buy interstitial route behind the basic functionality guard', () => {
    const matches = matchRoutes(routes, RAMPS_BUY_INTERSTITIAL_ROUTE);

    expect(matches?.map(({ route }) => route.path)).toStrictEqual([
      undefined,
      undefined,
      RAMPS_BUY_INTERSTITIAL_ROUTE,
    ]);
    expect((matches?.[0].route.element as ReactElement).type).toBe(
      RequireAuthenticated,
    );
    expect((matches?.[1].route.element as ReactElement).type).toBe(
      RequireBasicFunctionality,
    );
  });

  describe('render during send flow', () => {
    it('should render when send transaction is not active', async () => {
      const state = {
        ...mockSendState,
        metamask: {
          ...mockSendState.metamask,
          swapsState: {
            ...mockSendState.metamask.swapsState,
            swapsFeatureIsLive: true,
          },
          accountsByChainId: {},
          pendingApprovals: {},
          approvalFlows: [],
          announcements: {},
          ...mockNetworkState({ chainId: CHAIN_IDS.MAINNET }),
          newPrivacyPolicyToastShownDate: new Date('0'),
          preferences: {
            defaultAddressScope: 'eip155',
            tokenSortConfig: {
              key: 'token-sort-key',
              order: 'dsc',
              sortCallback: 'stringNumeric',
            },
          },
          enabledNetworkMap: {
            eip155: {
              [CHAIN_IDS.MAINNET]: true,
            },
          },
          tokenBalances: {
            '0x0dcd5d886577d5081b0c52e242ef29e70be3e7bc': {
              '0x1': {
                '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48': '0xbdbd',
                '0x0bc529c00C6401aEF6D220BE8C6Ea1667F6Ad93e': '0x501b4176a64d6',
              },
            },
          },
          permissionHistory: {
            'https://metamask.github.io': {
              // eslint-disable-next-line @typescript-eslint/naming-convention
              eth_accounts: {
                accounts: [
                  'eip155:1:0x0dcd5d886577d5081b0c52e242ef29e70be3e7bc',
                ],
              },
            },
          },
        },
        localeMessages: {
          currentLocale: 'en',
        },
      };
      const { container } = await renderSettled(undefined, state);
      expect(container.querySelector('.app')).toBeInTheDocument();
    });
  });

  it('renders token management route when the legacy feature flag is disabled', async () => {
    const store = configureMockStore(middlewares)({
      ...mockState,
      metamask: {
        ...mockState.metamask,
        remoteFeatureFlags: {
          ...mockState.metamask.remoteFeatureFlags,
          extensionUxTokenManagementFilter: { enabled: false },
        },
      },
    });
    const router = createMemoryRouter(
      [
        {
          path: TOKEN_MANAGEMENT_ROUTE,
          element: <TokenManagementFeatureRoute />,
        },
      ],
      { initialEntries: [TOKEN_MANAGEMENT_ROUTE] },
    );

    rtlRender(
      <Provider store={store}>
        <React.Suspense fallback={null}>
          <RouterProvider
            router={router}
            // eslint-disable-next-line @typescript-eslint/naming-convention
            future={{ v7_startTransition: true }}
          />
        </React.Suspense>
      </Provider>,
    );

    expect(
      await screen.findByTestId('token-management-route'),
    ).toBeInTheDocument();
  });
});

describe('page routes', () => {
  // The only components a page may be wrapped in; add a new route wrapper here.
  const WRAPPERS = [RouteMessengerProvider, GlobalMenuRouteTransition];

  // Wrappers add context or animation around a page; the page is their child.
  const unwrap = (element: ReactElement): ReactElement =>
    WRAPPERS.some((wrapper) => wrapper === element.type)
      ? unwrap(
          (element.props as { children: ReactNode }).children as ReactElement,
        )
      : element;

  const collectPageLeaves = (children: RouteObject[]): ReactElement[] =>
    children.flatMap((route) => {
      if (!route.children) {
        return [unwrap(route.element as ReactElement)];
      }
      // The contacts pages are declared in their own module, outside `ROUTE_PAGES`.
      return route.children === contactsRoutes
        ? []
        : collectPageLeaves(route.children);
    });

  it('renders a component from `ROUTE_PAGES` in every page leaf', () => {
    const pages = new Set<unknown>(Object.values(ROUTE_PAGES));
    const leaves = collectPageLeaves(routes).filter(
      ({ type }) => type !== Navigate,
    );

    expect(leaves.length).toBeGreaterThan(50);
    expect(leaves.filter(({ type }) => !pages.has(type))).toStrictEqual([]);
  });

  it('brands every `ROUTE_PAGES` entry as lazy or as eager with a reason', () => {
    const unbranded = Object.entries(ROUTE_PAGES)
      .filter(([, page]) => {
        const brands: { [mmLazyBrand]?: unknown; [eagerRouteBrand]?: unknown } =
          page;
        const reason = brands[eagerRouteBrand];
        return (
          brands[mmLazyBrand] !== true &&
          !(typeof reason === 'string' && reason.length > 0)
        );
      })
      .map(([name]) => name);

    expect(unbranded).toStrictEqual([]);
  });
});

describe('toast display', () => {
  const getToastDisplayTestState = (date: Date) => ({
    ...mockState,
    rewards: {
      rewardsModalOpen: false,
    },
    metamask: {
      ...mockState.metamask,
      allTokens: {},
      announcements: {},
      approvalFlows: [],
      completedOnboarding: true,
      pendingApprovals: {},
      pendingApprovalCount: 0,
      preferences: {
        defaultAddressScope: 'eip155',
        tokenSortConfig: {
          key: 'token-sort-key',
          order: 'dsc',
          sortCallback: 'stringNumeric',
        },
        tokenNetworkFilter: {
          [CHAIN_IDS.MAINNET]: true,
          [CHAIN_IDS.LINEA_MAINNET]: true,
        },
      },
      tokenBalances: {},
      marketData: {},
      balances: {},
      currencyRates: {},
      conversionRates: {},
      accountsAssets: {},
      assetsMetadata: {},
      allIgnoredAssets: {},
      swapsState: { swapsFeatureIsLive: true },
      newPrivacyPolicyToastShownDate: date,
    },
  });

  it('renders toastContainer on default route', async () => {
    await renderSettled(
      DEFAULT_ROUTE,
      getToastDisplayTestState(new Date('9999')),
    );
    const toastContainer = document.querySelector('.toasts-container');
    expect(toastContainer).toBeInTheDocument();
  });

  // The container is always mounted outside the home/perps/settings screens so
  // the Basic Functionality migration toast can surface on confirmation routes,
  // but it stays empty while no toast is scheduled.
  it('renders an bft toastContainer on confirmation route', async () => {
    await renderSettled(
      CONFIRMATION_V_NEXT_ROUTE,
      getToastDisplayTestState(new Date(0)),
    );
    const toastContainer = document.querySelector('.toasts-container');

    expect(toastContainer).toBeInTheDocument();
    expect(toastContainer).toBeEmptyDOMElement();
  });
});
