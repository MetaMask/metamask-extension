import { renderHook } from '@testing-library/react';
import BigNumber from 'bignumber.js';
import { useMoneyAccountBalance } from '../money/useMoneyAccountBalance';
import { useMoneyAccountInfo } from '../money/useMoneyAccountInfo';
import {
  getIsMoneySliceVisible,
  getMoneySliceStatus,
  useMoneySlice,
} from './useMoneySlice';

jest.mock('../money/useMoneyAccountBalance');
jest.mock('../money/useMoneyAccountInfo');

const mockUseMoneyAccountBalance = jest.mocked(useMoneyAccountBalance);
const mockUseMoneyAccountInfo = jest.mocked(useMoneyAccountInfo);

const identity = (amount: number) => amount;

describe('useMoneySlice', () => {
  const arrange = ({
    isMoneyAccountFeatureEnabled = true,
    hasMoneyAccount = true,
    tokenTotal = new BigNumber(250) as BigNumber | undefined,
    isBalanceLoading = false,
    isBalanceFetchError = false,
    apyPercent = 4.5 as number | undefined,
    isApyLoading = false,
  } = {}) => {
    mockUseMoneyAccountInfo.mockReturnValue({
      isMoneyAccountFeatureEnabled,
      hasMoneyAccount,
      primaryMoneyAccount: hasMoneyAccount ? { address: '0x1' } : undefined,
    });
    mockUseMoneyAccountBalance.mockReturnValue({
      tokenTotal,
      isBalanceLoading,
      isBalanceFetchError,
      apyPercent,
      isApyLoading,
    } as ReturnType<typeof useMoneyAccountBalance>);
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns the converted balance and the APY when ready', () => {
    arrange();

    const { result } = renderHook(() => useMoneySlice((usd) => usd * 0.9));

    expect(result.current).toEqual({
      key: 'money',
      isVisible: true,
      valueFiat: 225,
      status: 'ready',
      apyPercent: 4.5,
      apyLoading: false,
    });
  });

  it('only fetches the balance when the Money feature is enabled', () => {
    arrange({ isMoneyAccountFeatureEnabled: false, hasMoneyAccount: false });

    renderHook(() => useMoneySlice(identity));

    expect(mockUseMoneyAccountBalance).toHaveBeenCalledWith({
      enabled: false,
    });
  });

  it('is hidden and ineligible without a Money account', () => {
    arrange({ hasMoneyAccount: false });

    const { result } = renderHook(() => useMoneySlice(identity));

    expect(result.current.isVisible).toBe(false);
    expect(result.current.status).toBe('ineligible');
    expect(result.current.apyPercent).toBeUndefined();
  });

  it('is loading while the balance loads', () => {
    arrange({ isBalanceLoading: true, tokenTotal: undefined });

    const { result } = renderHook(() => useMoneySlice(identity));

    expect(result.current.status).toBe('loading');
    expect(result.current.valueFiat).toBe(0);
  });

  it('errors when the balance fails to load', () => {
    arrange({ isBalanceFetchError: true, tokenTotal: undefined });

    const { result } = renderHook(() => useMoneySlice(identity));

    expect(result.current.status).toBe('error');
  });

  it('errors when the balance cannot be converted into the user currency', () => {
    arrange();

    const { result } = renderHook(() => useMoneySlice(() => undefined));

    expect(result.current.status).toBe('error');
    expect(result.current.valueFiat).toBe(0);
  });

  it('withholds the APY while it loads', () => {
    arrange({ isApyLoading: true });

    const { result } = renderHook(() => useMoneySlice(identity));

    expect(result.current.apyLoading).toBe(true);
    expect(result.current.apyPercent).toBeUndefined();
  });
});

const MONEY_READY_INPUT = {
  isMoneyAccountVisible: true,
  hasMoneyAccount: true,
  isBalanceLoading: false,
  isBalanceFetchError: false,
  hasTokenTotal: true,
};

describe('getIsMoneySliceVisible', () => {
  it('is visible when Money is available', () => {
    expect(
      getIsMoneySliceVisible({
        isMoneyAccountAvailable: true,
        isMoneyAccountFeatureEnabled: false,
        hasMoneyAccount: false,
        hasNonZeroBalance: false,
      }),
    ).toBe(true);
  });

  it('keeps an existing non-zero balance visible when Money is unavailable', () => {
    expect(
      getIsMoneySliceVisible({
        isMoneyAccountAvailable: false,
        isMoneyAccountFeatureEnabled: true,
        hasMoneyAccount: true,
        hasNonZeroBalance: true,
      }),
    ).toBe(true);
  });

  it('is hidden when Money is unavailable and the balance is zero', () => {
    expect(
      getIsMoneySliceVisible({
        isMoneyAccountAvailable: false,
        isMoneyAccountFeatureEnabled: true,
        hasMoneyAccount: true,
        hasNonZeroBalance: false,
      }),
    ).toBe(false);
  });

  it('is hidden when the feature is off even with a balance', () => {
    expect(
      getIsMoneySliceVisible({
        isMoneyAccountAvailable: false,
        isMoneyAccountFeatureEnabled: false,
        hasMoneyAccount: true,
        hasNonZeroBalance: true,
      }),
    ).toBe(false);
  });
});

describe('getMoneySliceStatus', () => {
  it('requires Money visibility and an existing account', () => {
    expect(
      getMoneySliceStatus({ ...MONEY_READY_INPUT, hasMoneyAccount: false }),
    ).toBe('ineligible');
    expect(
      getMoneySliceStatus({
        ...MONEY_READY_INPUT,
        isMoneyAccountVisible: false,
      }),
    ).toBe('ineligible');
  });

  it('distinguishes loading, error, and a canonical ready value', () => {
    expect(
      getMoneySliceStatus({ ...MONEY_READY_INPUT, isBalanceLoading: true }),
    ).toBe('loading');
    expect(
      getMoneySliceStatus({ ...MONEY_READY_INPUT, hasTokenTotal: false }),
    ).toBe('loading');
    expect(
      getMoneySliceStatus({ ...MONEY_READY_INPUT, isBalanceFetchError: true }),
    ).toBe('error');
    expect(getMoneySliceStatus(MONEY_READY_INPUT)).toBe('ready');
  });
});
