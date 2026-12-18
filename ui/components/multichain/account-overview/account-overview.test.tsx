import React from 'react';
import { render, screen } from '@testing-library/react';
import { useSelector } from 'react-redux';
import { XrpAccountType } from '@metamask/keyring-api';
import { AccountOverview, AccountOverviewProps } from './account-overview';

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}));

jest.mock('./account-overview-eth', () => ({
  AccountOverviewEth: () => <div data-testid="account-overview-eth" />,
}));

jest.mock('./account-overview-non-evm', () => ({
  AccountOverviewNonEvm: () => <div data-testid="account-overview-non-evm" />,
}));

jest.mock('./account-overview-unknown', () => ({
  AccountOverviewUnknown: () => <div data-testid="account-overview-unknown" />,
}));

const mockUseSelector = useSelector as jest.MockedFunction<typeof useSelector>;

const renderWithAccountType = (type: string) => {
  mockUseSelector.mockReturnValue({ type });
  return render(<AccountOverview {...({} as AccountOverviewProps)} />);
};

describe('AccountOverview', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders the non-EVM overview for an XRP Ledger account', () => {
    renderWithAccountType(XrpAccountType.Account);

    expect(screen.getByTestId('account-overview-non-evm')).toBeInTheDocument();
  });

  it('renders the unknown overview for an unsupported account type', () => {
    renderWithAccountType('unsupported:account');

    expect(screen.getByTestId('account-overview-unknown')).toBeInTheDocument();
  });
});
