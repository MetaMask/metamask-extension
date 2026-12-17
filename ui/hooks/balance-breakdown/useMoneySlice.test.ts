import { renderHook } from '@testing-library/react';
import BigNumber from 'bignumber.js';
import { useMoneyAccountBalance } from '../money/useMoneyAccountBalance';
import { useMoneyAccountInfo } from '../money/useMoneyAccountInfo';
import { useMoneyVaultApy } from '../money/useMoneyVaultApy';
import { getMoneySliceStatus, useMoneySlice } from './useMoneySlice';

jest.mock('../money/useMoneyAccountBalance');
jest.mock('../money/useMoneyAccountInfo');
jest.mock('../money/useMoneyVaultApy');

const mockUseMoneyAccountBalance = jest.mocked(useMoneyAccountBalance);
const mockUseMoneyAccountInfo = jest.mocked(useMoneyAccountInfo);
const mockUseMoneyVaultApy = jest.mocked(useMoneyVaultApy);

const identity = (amount: number) => amount;

describe('useMoneySlice', () => {
  const arrange = ({
    isMoneyAccountFeatureEnabled = true,
    hasMoneyAccount = true,
    isGeoIneligible = false,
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
      isGeoIneligible,
    });
    mockUseMoneyAccountBalance.mockReturnValue({
      tokenTotal,
      isBalanceLoading,
      isBalanceFetchError,
    } as ReturnType<typeof useMoneyAccountBalance>);
    mockUseMoneyVaultApy.mockReturnValue({
      apyPercent,
      isApyLoading,
    } as ReturnType<typeof useMoneyVaultApy>);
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
      isGeoIneligible: false,
    });
  });

  it('only fetches the balance when the Money feature is enabled', () => {
    arrange({ isMoneyAccountFeatureEnabled: false, hasMoneyAccount: false });

    renderHook(() => useMoneySlice(identity));

    expect(mockUseMoneyAccountBalance).toHaveBeenCalledWith({
      enabled: false,
    });
    expect(mockUseMoneyVaultApy).toHaveBeenCalledWith({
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

  it('shows the row for geo-blocked users with a non-zero balance', () => {
    // hasMoneyAccount is false for geo-blocked users, but balance is still fetched
    arrange({
      hasMoneyAccount: false,
      isGeoIneligible: true,
      tokenTotal: new BigNumber(100),
    });

    const { result } = renderHook(() => useMoneySlice(identity));

    expect(result.current.isVisible).toBe(true);
    expect(result.current.isGeoIneligible).toBe(true);
    expect(result.current.valueFiat).toBe(100);
    expect(result.current.status).toBe('ready');
  });

  it('hides the row for geo-blocked users with zero balance', () => {
    arrange({
      hasMoneyAccount: false,
      isGeoIneligible: true,
      tokenTotal: new BigNumber(0),
    });

    const { result } = renderHook(() => useMoneySlice(identity));

    expect(result.current.isVisible).toBe(false);
    expect(result.current.isGeoIneligible).toBe(true);
  });

  it('hides the row for geo-blocked users when balance fetch fails', () => {
    arrange({
      hasMoneyAccount: false,
      isGeoIneligible: true,
      isBalanceFetchError: true,
      tokenTotal: undefined,
    });

    const { result } = renderHook(() => useMoneySlice(identity));

    expect(result.current.isVisible).toBe(false);
    expect(result.current.status).toBe('ineligible');
  });
});

const MONEY_READY_INPUT = {
  hasMoneyAccount: true,
  isBalanceLoading: false,
  isBalanceFetchError: false,
  hasTokenTotal: true,
};

describe('getMoneySliceStatus', () => {
  it('is ineligible without a Money account', () => {
    expect(
      getMoneySliceStatus({ ...MONEY_READY_INPUT, hasMoneyAccount: false }),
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
