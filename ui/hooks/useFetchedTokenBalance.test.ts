import { waitFor } from '@testing-library/react';
import { renderHookWithProvider } from '../../test/lib/render-helpers-navigate';
import mockState from '../../test/data/mock-state.json';
import {
  findNetworkClientIdByChainId,
  getERC20BalanceOf,
  getERC20TokenDecimals,
} from '../store/actions';
import { useFetchedTokenBalance } from './useFetchedTokenBalance';

jest.mock('../store/actions', () => ({
  ...jest.requireActual('../store/actions'),
  findNetworkClientIdByChainId: jest.fn(),
  getERC20BalanceOf: jest.fn(),
  getERC20TokenDecimals: jest.fn(),
}));

const TOKEN_ADDRESS = '0x6B175474E89094C44Da98b954EedeAC495271d0F';

describe('useFetchedTokenBalance', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    jest.mocked(findNetworkClientIdByChainId).mockResolvedValue('client-id');
  });

  it('returns the formatted balance for the selected network', async () => {
    // 1.5 * 10^18
    jest.mocked(getERC20BalanceOf).mockResolvedValue('14d1120d7b160000');

    const { result } = renderHookWithProvider(
      () => useFetchedTokenBalance({ address: TOKEN_ADDRESS, decimals: 18 }),
      mockState,
    );

    expect(result.current).toStrictEqual({ balance: undefined, error: false });
    await waitFor(() => expect(result.current.balance).toBe('1.5'));
    expect(getERC20BalanceOf).toHaveBeenCalledWith(
      TOKEN_ADDRESS,
      expect.any(String),
      'client-id',
    );
    expect(getERC20TokenDecimals).not.toHaveBeenCalled();
  });

  it('parses a structured-cloned BN balance', async () => {
    // 1.5 * 10^18 as the plain fields of a bn.js instance.
    jest.mocked(getERC20BalanceOf).mockResolvedValue({
      words: [51773440, 4490078, 333],
      length: 3,
      negative: 0,
    });

    const { result } = renderHookWithProvider(
      () => useFetchedTokenBalance({ address: TOKEN_ADDRESS, decimals: 18 }),
      mockState,
    );

    await waitFor(() => expect(result.current.balance).toBe('1.5'));
  });

  it('queries the network client of the given chain', async () => {
    jest.mocked(getERC20BalanceOf).mockResolvedValue('989680');
    jest.mocked(getERC20TokenDecimals).mockResolvedValue('6');

    const { result } = renderHookWithProvider(
      () => useFetchedTokenBalance({ address: TOKEN_ADDRESS, chainId: '0x89' }),
      mockState,
    );

    await waitFor(() => expect(result.current.balance).toBe('10'));
    expect(findNetworkClientIdByChainId).toHaveBeenCalledWith('0x89');
    expect(getERC20TokenDecimals).toHaveBeenCalledWith(
      TOKEN_ADDRESS,
      'client-id',
    );
  });

  it('returns an error when the request fails', async () => {
    jest.mocked(getERC20BalanceOf).mockRejectedValue(new Error('rpc down'));

    const { result } = renderHookWithProvider(
      () => useFetchedTokenBalance({ address: TOKEN_ADDRESS, decimals: 18 }),
      mockState,
    );

    await waitFor(() => expect(result.current.error).toBe(true));
    expect(result.current.balance).toBeUndefined();
  });
});
