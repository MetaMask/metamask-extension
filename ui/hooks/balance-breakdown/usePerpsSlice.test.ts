import { renderHook } from '@testing-library/react';
import { useSelector } from 'react-redux';
import type { AccountState } from '@metamask/perps-controller';
import { usePerpsLiveAccount } from '../perps/stream/usePerpsLiveAccount';
import { getIsPerpsExperienceAvailable } from '../../selectors/perps/feature-flags';
import { getUseExternalServices } from '../../selectors';
import {
  selectPerpsActiveProvider,
  selectPerpsInitializationState,
  selectPerpsPerpsBalances,
} from '../../selectors/perps-controller';
import { usePerpsSlice } from './usePerpsSlice';

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
}));
jest.mock('../perps/stream/usePerpsLiveAccount');

const mockUseSelector = jest.mocked(useSelector);
const mockUsePerpsLiveAccount = jest.mocked(usePerpsLiveAccount);

const identity = (amount: number) => amount;

describe('usePerpsSlice', () => {
  const arrange = ({
    isPerpsAvailable = true,
    useExternalServices = true,
    initializationState = 'initialized',
    perpsBalances = {
      hyperliquid: { accountValue1dAgo: '800' },
    } as Record<string, { accountValue1dAgo?: string }>,
    account = { totalBalance: '1000' } as Partial<AccountState> | null,
    isInitialLoading = false,
  } = {}) => {
    mockUseSelector.mockImplementation((selector) => {
      switch (selector) {
        case getIsPerpsExperienceAvailable:
          return isPerpsAvailable;
        case getUseExternalServices:
          return useExternalServices;
        case selectPerpsPerpsBalances:
          return perpsBalances;
        case selectPerpsActiveProvider:
          return 'hyperliquid';
        case selectPerpsInitializationState:
          return initializationState;
        default:
          throw new Error('Unexpected selector');
      }
    });
    mockUsePerpsLiveAccount.mockReturnValue({
      account: account as AccountState | null,
      isInitialLoading,
    });
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns the converted total and the 1-day-ago value when ready', () => {
    arrange();

    const { result } = renderHook(() => usePerpsSlice((usd) => usd * 2));

    expect(result.current).toEqual({
      key: 'perps',
      isVisible: true,
      valueFiat: 2000,
      status: 'ready',
      value1dAgoFiat: 1600,
    });
  });

  it('is hidden and ineligible when Perps is unavailable', () => {
    arrange({ isPerpsAvailable: false });

    const { result } = renderHook(() => usePerpsSlice(identity));

    expect(result.current.isVisible).toBe(false);
    expect(result.current.status).toBe('ineligible');
  });

  it('is hidden and ineligible when basic functionality is off', () => {
    arrange({ useExternalServices: false });

    const { result } = renderHook(() => usePerpsSlice(identity));

    expect(result.current.status).toBe('ineligible');
  });

  it('is loading until the account arrives', () => {
    arrange({ account: null, isInitialLoading: true });

    const { result } = renderHook(() => usePerpsSlice(identity));

    expect(result.current.status).toBe('loading');
    expect(result.current.valueFiat).toBe(0);
  });

  it('errors when initialization failed and there is no account', () => {
    arrange({ account: null, initializationState: 'failed' });

    const { result } = renderHook(() => usePerpsSlice(identity));

    expect(result.current.status).toBe('error');
  });

  it('errors when the total cannot be converted', () => {
    arrange();

    const { result } = renderHook(() => usePerpsSlice(() => undefined));

    expect(result.current.status).toBe('error');
  });

  it('has no 1-day-ago value when the baseline is missing', () => {
    arrange({ perpsBalances: {} });

    const { result } = renderHook(() => usePerpsSlice(identity));

    expect(result.current.status).toBe('ready');
    expect(result.current.value1dAgoFiat).toBeUndefined();
  });

  it('has no 1-day-ago value when the baseline is not a number', () => {
    arrange({ perpsBalances: { hyperliquid: { accountValue1dAgo: 'NaN' } } });

    const { result } = renderHook(() => usePerpsSlice(identity));

    expect(result.current.value1dAgoFiat).toBeUndefined();
  });

  it('treats an unparsable total as zero, like mobile', () => {
    arrange({ account: { totalBalance: '--' } });

    const { result } = renderHook(() => usePerpsSlice(identity));

    expect(result.current.status).toBe('ready');
    expect(result.current.valueFiat).toBe(0);
  });

  it('reads the baseline only from available venues of an aggregated account', () => {
    arrange({
      account: {
        totalBalance: '1000',
        providerStates: {
          hyperliquid: { status: 'available' },
          lighter: { status: 'unavailable' },
        },
      } as unknown as Partial<AccountState>,
      perpsBalances: {
        hyperliquid: { accountValue1dAgo: '700' },
      },
    });

    const { result } = renderHook(() => usePerpsSlice(identity));

    expect(result.current.value1dAgoFiat).toBe(700);
  });
});
