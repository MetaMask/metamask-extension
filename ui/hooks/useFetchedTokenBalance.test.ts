import { waitFor } from '@testing-library/react';
import { renderHookWithProvider } from '../../test/lib/render-helpers-navigate';
import mockState from '../../test/data/mock-state.json';
import {
  getTokenStandardAndDetails,
  getTokenStandardAndDetailsByChain,
} from '../store/actions';
import { useFetchedTokenBalance } from './useFetchedTokenBalance';

jest.mock('../store/actions', () => ({
  ...jest.requireActual('../store/actions'),
  getTokenStandardAndDetails: jest.fn(),
  getTokenStandardAndDetailsByChain: jest.fn(),
}));

const TOKEN_ADDRESS = '0x6B175474E89094C44Da98b954EedeAC495271d0F';

describe('useFetchedTokenBalance', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('returns the formatted balance using the selected network', async () => {
    jest
      .mocked(getTokenStandardAndDetails)
      .mockResolvedValue({ balance: '1500000000000000000' } as never);

    const { result } = renderHookWithProvider(
      () => useFetchedTokenBalance({ address: TOKEN_ADDRESS, decimals: 18 }),
      mockState,
    );

    expect(result.current).toStrictEqual({ balance: undefined, error: false });
    await waitFor(() => expect(result.current.balance).toBe('1.5'));
    expect(getTokenStandardAndDetailsByChain).not.toHaveBeenCalled();
  });

  it('queries the given chain when a chainId is provided', async () => {
    jest
      .mocked(getTokenStandardAndDetailsByChain)
      .mockResolvedValue({ balance: '10000000', decimals: '6' } as never);

    const { result } = renderHookWithProvider(
      () => useFetchedTokenBalance({ address: TOKEN_ADDRESS, chainId: '0x89' }),
      mockState,
    );

    await waitFor(() => expect(result.current.balance).toBe('10'));
    expect(getTokenStandardAndDetailsByChain).toHaveBeenCalledWith(
      TOKEN_ADDRESS,
      expect.any(String),
      undefined,
      '0x89',
    );
  });

  it('returns an error when the request fails', async () => {
    jest
      .mocked(getTokenStandardAndDetails)
      .mockRejectedValue(new Error('rpc down'));

    const { result } = renderHookWithProvider(
      () => useFetchedTokenBalance({ address: TOKEN_ADDRESS, decimals: 18 }),
      mockState,
    );

    await waitFor(() => expect(result.current.error).toBe(true));
    expect(result.current.balance).toBeUndefined();
  });
});
