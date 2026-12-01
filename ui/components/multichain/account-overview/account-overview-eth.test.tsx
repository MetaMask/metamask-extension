import React from 'react';
import mockState from '../../../../test/data/mock-state.json';
import configureStore from '../../../store/store';
import { renderWithProvider } from '../../../../test/lib/render-helpers-navigate';
import { createMockRouteMessenger } from '../../../../test/lib/mock-route-messenger';
import { setBackgroundConnection } from '../../../store/background-connection';
import { CHAIN_IDS } from '../../../../shared/constants/network';
import {
  AccountOverviewEth,
  AccountOverviewEthProps,
} from './account-overview-eth';

jest.mock('../../app/money/money-account-balance', () => ({
  MoneyAccountBalance: () => <div data-testid="money-account-balance-card" />,
}));

jest.mock('../../../store/actions', () => {
  return {
    ...jest.requireActual('../../../store/actions'),
    setTokenNetworkFilter: jest.fn(),
    updateSlides: jest.fn(),
    removeSlide: jest.fn(),
  };
});

jest.mock('../../../hooks/musd/useMusdGeoBlocking', () => ({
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

// Mock the dispatch function
const mockDispatch = jest.fn();

jest.mock('react-redux', () => {
  const actual = jest.requireActual('react-redux');
  return {
    ...actual,
    useDispatch: () => mockDispatch,
  };
});

const render = (
  props: AccountOverviewEthProps,
  stateOverrides: Record<string, unknown> = {},
  pathname = '/',
) => {
  const store = configureStore({
    activeTab: mockState.activeTab,
    metamask: {
      ...mockState.metamask,
      useExternalServices: true,
      remoteFeatureFlags: { assetsDefiPositionsEnabled: true }, // this to be removed when the feature flag is removed
      preferences: {
        ...mockState.metamask.preferences,
        tokenNetworkFilter: {
          [CHAIN_IDS.MAINNET]: true,
          [CHAIN_IDS.LINEA_MAINNET]: true,
        },
      },
      ...stateOverrides,
    },
  });

  return renderWithProvider(
    <AccountOverviewEth {...props} />,
    store,
    pathname,
    undefined,
    undefined,
    undefined,
    createMockRouteMessenger(),
  );
};

describe('AccountOverviewEth', () => {
  beforeEach(() => {
    setBackgroundConnection({} as never);
  });

  it('shows the token, nft, and defi tabs', () => {
    const { queryByTestId } = render({
      setBasicFunctionalityModalOpen: jest.fn(),
      onSupportLinkClick: jest.fn(),
    });

    expect(queryByTestId('account-overview__asset-tab')).toBeInTheDocument();
    expect(queryByTestId('account-overview__nfts-tab')).toBeInTheDocument();
    expect(queryByTestId('account-overview__defi-tab')).toBeInTheDocument();
  });

  it('hides the DeFi tab when Basic Functionality is off', () => {
    const { queryByTestId } = render(
      {
        setBasicFunctionalityModalOpen: jest.fn(),
        onSupportLinkClick: jest.fn(),
      },
      {
        useExternalServices: false,
      },
    );

    expect(queryByTestId('account-overview__asset-tab')).toBeInTheDocument();
    expect(queryByTestId('account-overview__nfts-tab')).toBeInTheDocument();
    expect(queryByTestId('account-overview__defi-tab')).not.toBeInTheDocument();
  });

  it('hides the DeFi tab when DeFi positions are disabled', () => {
    const { queryByTestId } = render(
      {
        setBasicFunctionalityModalOpen: jest.fn(),
        onSupportLinkClick: jest.fn(),
      },
      {
        remoteFeatureFlags: {
          assetsDefiPositionsEnabled: false,
        },
      },
    );

    expect(queryByTestId('account-overview__asset-tab')).toBeInTheDocument();
    expect(queryByTestId('account-overview__nfts-tab')).toBeInTheDocument();
    expect(queryByTestId('account-overview__defi-tab')).not.toBeInTheDocument();
  });

  it('shows the standalone Money balance card when the balance breakdown is off', () => {
    const { queryByTestId } = render({
      setBasicFunctionalityModalOpen: jest.fn(),
      onSupportLinkClick: jest.fn(),
    });

    expect(queryByTestId('money-account-balance-card')).toBeInTheDocument();
  });

  it('replaces the Money balance card with the balance breakdown when it is on', () => {
    const { queryByTestId } = render(
      {
        setBasicFunctionalityModalOpen: jest.fn(),
        onSupportLinkClick: jest.fn(),
      },
      {
        remoteFeatureFlags: {
          assetsDefiPositionsEnabled: true,
          homepageBalanceBreakdownEnabled: true,
        },
      },
    );

    expect(queryByTestId('money-account-balance-card')).not.toBeInTheDocument();
    expect(queryByTestId('eth-overview__primary-currency')).toBeInTheDocument();
  });
});
