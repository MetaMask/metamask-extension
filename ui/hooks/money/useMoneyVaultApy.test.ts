/* eslint-disable @typescript-eslint/naming-convention */
import { renderHook } from '@testing-library/react';
import { useSelector } from 'react-redux';
import { useQuery } from '@metamask/react-data-query';
import { useMoneyPremiumVaultRate } from './useMoneyPremiumVaultRate';
import { useMoneyVaultApy } from './useMoneyVaultApy';

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}));
jest.mock('@metamask/react-data-query', () => ({
  useQuery: jest.fn(),
}));
jest.mock('./useMoneyPremiumVaultRate', () => ({
  useMoneyPremiumVaultRate: jest.fn(),
}));
jest.mock('../../helpers/money/report-money-error', () => ({
  reportMoneyQueryErrorOnce: jest.fn(),
  clearReportedMoneyQueryError: jest.fn(),
}));

const mockUseSelector = jest.mocked(useSelector);
const mockUseQuery = jest.mocked(useQuery);
const mockUseMoneyPremiumVaultRate = jest.mocked(useMoneyPremiumVaultRate);

const BASE_VAULT = '0xb4563bcD3B7764CCBf497f515585f70B6C3EA5Ae';
const PREMIUM_VAULT = '0x1111111111111111111111111111111111111111';

function setupSelectors({
  isEntitled = false,
  remoteConfig = {
    vaultApyFallback: undefined,
    vaultApyOverride: undefined,
    premiumVaultApyFallback: undefined,
    premiumVaultApyOverride: undefined,
  },
  baseVault = { boringVault: BASE_VAULT },
  premiumVault = { boringVault: PREMIUM_VAULT },
}: {
  isEntitled?: boolean;
  remoteConfig?: Record<string, number | undefined>;
  baseVault?: { boringVault: string } | undefined;
  premiumVault?: { boringVault: string } | undefined;
} = {}) {
  let call = 0;
  mockUseSelector.mockImplementation(() => {
    const idx = call % 4;
    call += 1;
    if (idx === 0) {
      return isEntitled;
    }
    if (idx === 1) {
      return remoteConfig;
    }
    if (idx === 2) {
      return baseVault;
    }
    return premiumVault;
  });
}

describe('useMoneyVaultApy', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setupSelectors();
    mockUseQuery.mockReturnValue({
      data: {
        vaults: [
          {
            vault_key: 'standard',
            vault_address: BASE_VAULT,
            current_apy: '0.045',
          },
        ],
      },
      isLoading: false,
      isError: false,
      error: null,
    } as unknown as ReturnType<typeof useQuery>);
    mockUseMoneyPremiumVaultRate.mockReturnValue({
      apyDecimal: undefined,
      isLoading: false,
    });
  });

  it('returns base vault APY for non-entitled users', () => {
    const { result } = renderHook(() => useMoneyVaultApy());

    expect(mockUseMoneyPremiumVaultRate).toHaveBeenCalledWith({
      enabled: false,
      vaultAddress: PREMIUM_VAULT,
      refetchInterval: undefined,
    });
    expect(result.current).toStrictEqual({
      isApyLoading: false,
      apyDecimal: 0.045,
      apyPercent: 4.5,
      apyPercentFormatted: '4.5%',
      baseApyDecimal: 0.045,
      baseApyPercent: 4.5,
      isBaseApyLoading: false,
    });
  });

  it('returns premium APY for entitled users and never falls back to base APY while loading', () => {
    setupSelectors({ isEntitled: true });
    mockUseMoneyPremiumVaultRate.mockReturnValue({
      apyDecimal: undefined,
      isLoading: true,
    });

    const { result, rerender } = renderHook(() => useMoneyVaultApy());

    expect(result.current.isApyLoading).toBe(true);
    expect(result.current.apyDecimal).toBeUndefined();
    expect(result.current.apyPercentFormatted).toBeUndefined();
    expect(result.current.baseApyDecimal).toBe(0.045);

    mockUseMoneyPremiumVaultRate.mockReturnValue({
      apyDecimal: 0.092,
      isLoading: false,
    });
    rerender();

    expect(result.current).toStrictEqual({
      isApyLoading: false,
      apyDecimal: 0.092,
      apyPercent: 9.2,
      apyPercentFormatted: '9.2%',
      baseApyDecimal: 0.045,
      baseApyPercent: 4.5,
      isBaseApyLoading: false,
    });
  });
});
