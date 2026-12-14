import { it } from '@jest/globals';
import React from 'react';
import { render, screen } from '@testing-library/react';
import { useSelector } from 'react-redux';
import { getIsBrazeBannerHomeEnabled } from '#ui/selectors/braze';
import { AccountOverviewLayout } from './account-overview-layout';

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}));

jest.mock('#ui/hooks/useTraceCoordinator', () => ({
  TraceCoordinator: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock('../../app/network-connection-banner', () => ({
  NetworkConnectionBanner: () => null,
}));

jest.mock('../../app/money/money-account-balance', () => ({
  MoneyAccountBalance: () => null,
}));

jest.mock('../../app/assets/hooks/useAssetsHaveLoaded', () => ({
  AssetsHaveLoadedProvider: ({ children }: { children: React.ReactNode }) =>
    children,
}));

jest.mock('./account-overview-tabs', () => ({
  AccountOverviewTabs: () => null,
}));

jest.mock('./carousel', () => ({
  Carousel: () => <div data-testid="mock-carousel" />,
}));

jest.mock('../braze-banner', () => ({
  BrazeBanner: () => <div data-testid="mock-braze-banner" />,
}));

describe('AccountOverviewLayout', () => {
  it('renders Carousel when Braze home banner is disabled', () => {
    jest
      .mocked(useSelector)
      .mockImplementation((selector) =>
        selector === getIsBrazeBannerHomeEnabled ? false : undefined,
      );

    render(
      <AccountOverviewLayout
        setBasicFunctionalityModalOpen={jest.fn()}
        onSupportLinkClick={jest.fn()}
      >
        <div />
      </AccountOverviewLayout>,
    );

    expect(screen.getByTestId('mock-carousel')).toBeInTheDocument();
    expect(screen.queryByTestId('mock-braze-banner')).not.toBeInTheDocument();
  });

  it('renders BrazeBanner instead of Carousel when enabled', () => {
    jest
      .mocked(useSelector)
      .mockImplementation((selector) =>
        selector === getIsBrazeBannerHomeEnabled ? true : undefined,
      );

    render(
      <AccountOverviewLayout
        setBasicFunctionalityModalOpen={jest.fn()}
        onSupportLinkClick={jest.fn()}
      >
        <div />
      </AccountOverviewLayout>,
    );

    expect(screen.getByTestId('mock-braze-banner')).toBeInTheDocument();
    expect(screen.queryByTestId('mock-carousel')).not.toBeInTheDocument();
  });
});
