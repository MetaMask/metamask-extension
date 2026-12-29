import React from 'react';
import { waitFor } from '@testing-library/react';
import { renderWithProvider } from '../../../../test/lib/render-helpers-navigate';
import configureStore from '../../../store/store';
import mockState from '../../../../test/data/mock-state.json';
import {
  findNetworkClientIdByChainId,
  getERC20BalanceOf,
} from '../../../store/actions';
// eslint-disable-next-line import-x/no-restricted-paths
import messages from '../../../../app/_locales/en/messages.json';
import TokenBalance from './token-balance';

jest.mock('../../../store/actions', () => ({
  ...jest.requireActual('../../../store/actions'),
  findNetworkClientIdByChainId: jest.fn(),
  getERC20BalanceOf: jest.fn(),
}));

const token = {
  address: '0x6B175474E89094C44Da98b954EedeAC495271d0F',
  decimals: 18,
  symbol: 'DAI',
};

describe('TokenBalance', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    jest.mocked(findNetworkClientIdByChainId).mockResolvedValue('client-id');
  });

  it('renders the fetched balance with the token symbol', async () => {
    jest.mocked(getERC20BalanceOf).mockResolvedValue('14d1120d7b160000');

    const { findByText } = renderWithProvider(
      <TokenBalance token={token} />,
      configureStore(mockState),
    );

    expect(await findByText('1.5')).toBeInTheDocument();
    expect(await findByText('DAI')).toBeInTheDocument();
  });

  it('renders a fallback when the balance cannot be fetched', async () => {
    jest.mocked(getERC20BalanceOf).mockRejectedValue(new Error('rpc down'));

    const { findByText, queryByText } = renderWithProvider(
      <TokenBalance token={token} />,
      configureStore(mockState),
    );

    expect(
      await findByText(messages.balanceUnavailable.message),
    ).toBeInTheDocument();
    await waitFor(() => expect(queryByText('DAI')).not.toBeInTheDocument());
  });
});
