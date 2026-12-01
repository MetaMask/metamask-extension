import { renderHook } from '@testing-library/react';
import { useSelector } from 'react-redux';
import { useAccountGroupLiveTotal } from '../assets/use-account-group-live-total';
import { useAssetsHaveLoaded } from '../../components/app/assets/hooks/useAssetsHaveLoaded';
import { useTokensSlice } from './useTokensSlice';

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
}));
jest.mock('../assets/use-account-group-live-total');
jest.mock('../../components/app/assets/hooks/useAssetsHaveLoaded');

const mockUseSelector = jest.mocked(useSelector);
const mockUseAccountGroupLiveTotal = jest.mocked(useAccountGroupLiveTotal);
const mockUseAssetsHaveLoaded = jest.mocked(useAssetsHaveLoaded);

describe('useTokensSlice', () => {
  const arrange = ({
    total = 1000 as number | undefined,
    hasBalance = true,
    assetsHaveLoaded = true,
    balanceChange = {
      amountChangeInUserCurrency: 25,
      percentChange: 2.5,
    } as { amountChangeInUserCurrency: number; percentChange: number } | null,
  } = {}) => {
    mockUseAccountGroupLiveTotal.mockReturnValue({
      total,
      currency: 'usd',
      hasBalance,
    });
    mockUseAssetsHaveLoaded.mockReturnValue(assetsHaveLoaded);
    mockUseSelector.mockReturnValue(balanceChange);
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns the live total and the 1d change as a fraction when ready', () => {
    arrange();

    const { result } = renderHook(() => useTokensSlice());

    expect(result.current).toEqual({
      key: 'tokens',
      isVisible: true,
      valueFiat: 1000,
      delta: { amount: 25, percent: 0.025 },
      status: 'ready',
    });
  });

  it('is loading while assets have not loaded', () => {
    arrange({ assetsHaveLoaded: false });

    const { result } = renderHook(() => useTokensSlice());

    expect(result.current.status).toBe('loading');
    expect(result.current.valueFiat).toBe(0);
    expect(result.current.delta).toBeUndefined();
  });

  it('is loading without an account group balance', () => {
    arrange({ hasBalance: false, total: undefined });

    const { result } = renderHook(() => useTokensSlice());

    expect(result.current.status).toBe('loading');
  });

  it('has no delta when the balance change is unavailable', () => {
    arrange({ balanceChange: null });

    const { result } = renderHook(() => useTokensSlice());

    expect(result.current.status).toBe('ready');
    expect(result.current.delta).toBeUndefined();
  });
});
