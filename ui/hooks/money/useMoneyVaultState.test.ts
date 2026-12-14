/* eslint-disable @typescript-eslint/naming-convention */
import { act, renderHook } from '@testing-library/react';
import { useSelector } from 'react-redux';
import { useQuery } from '@metamask/react-data-query';
import { MoneyAccountApiDataServiceQueryKeys } from '../../../shared/lib/money/query-keys';
import {
  MoneyVaultKind,
  MoneyVaultStatus,
} from '../../helpers/money/money-vault-state';
import {
  clearReportedMoneyQueryError,
  reportMoneyQueryErrorOnce,
} from '../../helpers/money/report-money-error';
import { submitRequestToBackground } from '../../store/background-connection';
import { useMoneyAccountAvailability } from './use-money-account-availability';
import { useMoneyPremiumVaultRate } from './useMoneyPremiumVaultRate';
import { useMoneyVaultApy } from './useMoneyVaultApy';
import { useMoneyVaultState } from './useMoneyVaultState';

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}));
jest.mock('@metamask/react-data-query', () => ({
  useQuery: jest.fn(),
}));
jest.mock('../../store/background-connection', () => ({
  submitRequestToBackground: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('./use-money-account-availability', () => ({
  useMoneyAccountAvailability: jest.fn(),
}));
jest.mock('./useMoneyVaultApy', () => ({
  useMoneyVaultApy: jest.fn(),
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
const mockSubmitRequestToBackground = jest.mocked(submitRequestToBackground);
const mockUseMoneyAccountAvailability = jest.mocked(
  useMoneyAccountAvailability,
);
const mockUseMoneyVaultApy = jest.mocked(useMoneyVaultApy);
const mockUseMoneyPremiumVaultRate = jest.mocked(useMoneyPremiumVaultRate);

const ACCOUNT_ADDRESS = '0xAbCdEf0123456789012345678901234567890123';
const BASE_VAULT = '0xb4563bcD3B7764CCBf497f515585f70B6C3EA5Ae';
const PREMIUM_VAULT = '0x1111111111111111111111111111111111111111';

function setupSelectors(isEntitled: boolean) {
  let call = 0;
  mockUseSelector.mockImplementation(() => {
    const idx = call % 3;
    call += 1;
    if (idx === 0) {
      return isEntitled;
    }
    if (idx === 1) {
      return { boringVault: BASE_VAULT };
    }
    return { boringVault: PREMIUM_VAULT };
  });
}

describe('useMoneyVaultState', () => {
  const refetch = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(window.navigator, 'onLine', {
      configurable: true,
      value: true,
    });
    mockUseMoneyAccountAvailability.mockReturnValue({
      availability: { isAvailable: true, address: ACCOUNT_ADDRESS },
      isLoading: false,
    } as ReturnType<typeof useMoneyAccountAvailability>);
    mockUseMoneyVaultApy.mockReturnValue({
      isApyLoading: false,
      apyDecimal: 0.04,
      apyPercent: 4,
      apyPercentFormatted: '4%',
      baseApyDecimal: 0.04,
      baseApyPercent: 4,
      isBaseApyLoading: false,
    });
    mockUseMoneyPremiumVaultRate.mockReturnValue({
      apyDecimal: 0.09,
      isLoading: false,
    });
    mockUseQuery.mockReturnValue({
      data: {
        positions: [
          {
            vault_key: 'standard',
            vault_address: BASE_VAULT,
            current_value_usd: '100',
            current_apy: '0.04',
          },
        ],
      },
      isLoading: false,
      isError: false,
      error: null,
      refetch,
    } as unknown as ReturnType<typeof useQuery>);
  });

  it('returns Upgrading with 30s polling when entitled but funds are still in standard vault', () => {
    setupSelectors(true);

    const { result } = renderHook(() => useMoneyVaultState());

    expect(result.current.status).toBe(MoneyVaultStatus.Upgrading);
    expect(result.current.currentVault).toBe(MoneyVaultKind.Base);
    expect(result.current.apyPercentFormatted).toBe('4%');
    expect(mockUseQuery).toHaveBeenLastCalledWith(
      expect.objectContaining({
        refetchInterval: 30_000,
      }),
    );
  });

  it('pauses polling when offline', () => {
    setupSelectors(false);

    renderHook(() => useMoneyVaultState());
    expect(mockUseQuery).toHaveBeenLastCalledWith(
      expect.objectContaining({ refetchInterval: 300_000 }),
    );

    act(() => {
      window.dispatchEvent(new Event('offline'));
    });

    expect(mockUseQuery).toHaveBeenLastCalledWith(
      expect.objectContaining({ refetchInterval: false }),
    );
  });

  it('invalidates FETCH_POSITIONS when entitlement flips', () => {
    setupSelectors(false);
    const { rerender } = renderHook(() => useMoneyVaultState());
    expect(mockSubmitRequestToBackground).not.toHaveBeenCalled();

    setupSelectors(true);
    rerender();

    expect(mockSubmitRequestToBackground).toHaveBeenCalledWith(
      'MoneyAccountApiDataService:invalidateQueries',
      [
        {
          queryKey: [
            MoneyAccountApiDataServiceQueryKeys.FETCH_POSITIONS,
            ACCOUNT_ADDRESS.toLowerCase(),
          ],
        },
      ],
    );
  });

  it('keeps cached positions on transient refetch error and reports error when positions are unavailable', () => {
    const error = new Error('network');
    setupSelectors(true);
    mockUseQuery.mockReturnValue({
      data: {
        positions: [
          {
            vault_key: 'standard',
            vault_address: BASE_VAULT,
            current_value_usd: '100',
            current_apy: '0.04',
          },
        ],
      },
      isLoading: false,
      isError: true,
      error,
      refetch,
    } as unknown as ReturnType<typeof useQuery>);

    const { result, rerender } = renderHook(() => useMoneyVaultState());
    expect(result.current.status).toBe(MoneyVaultStatus.Upgrading);
    expect(result.current.isPositionsError).toBe(false);
    expect(jest.mocked(reportMoneyQueryErrorOnce)).toHaveBeenCalledWith(
      'fetchVaultStatePositions',
      '[Money Account] Vault positions fetch failed',
      error,
      { query: 'fetchPositions' },
    );
    expect(jest.mocked(clearReportedMoneyQueryError)).not.toHaveBeenCalled();

    mockUseQuery.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      error,
      refetch,
    } as unknown as ReturnType<typeof useQuery>);

    rerender();
    expect(result.current.status).toBe(MoneyVaultStatus.Premium);
    expect(result.current.isPositionsError).toBe(true);
  });

  it('hides fallback APY while positions are loading on cold load', () => {
    setupSelectors(false);
    mockUseQuery.mockReturnValue({
      data: undefined,
      isLoading: true,
      isError: false,
      error: null,
      refetch,
    } as unknown as ReturnType<typeof useQuery>);

    const { result } = renderHook(() => useMoneyVaultState());

    expect(result.current.isLoading).toBe(true);
    expect(result.current.apyDecimal).toBeUndefined();
    expect(result.current.apyPercentFormatted).toBeUndefined();
  });

  it('returns Base without fetching premium rate when non-entitled and funds appear in both vaults', () => {
    setupSelectors(false);
    mockUseQuery.mockReturnValue({
      data: {
        positions: [
          {
            vault_key: 'standard',
            vault_address: BASE_VAULT,
            current_value_usd: '25',
            current_apy: '0.04',
          },
          {
            vault_key: 'premium',
            vault_address: PREMIUM_VAULT,
            current_value_usd: '75',
            current_apy: '0.09',
          },
        ],
      },
      isLoading: false,
      isError: false,
      error: null,
      refetch,
    } as unknown as ReturnType<typeof useQuery>);

    const { result } = renderHook(() => useMoneyVaultState());

    expect(mockUseMoneyPremiumVaultRate).toHaveBeenCalledWith({
      enabled: false,
      vaultAddress: PREMIUM_VAULT,
      refetchInterval: false,
    });
    expect(mockUseQuery).toHaveBeenLastCalledWith(
      expect.objectContaining({ refetchInterval: 300_000 }),
    );
    expect(result.current.status).toBe(MoneyVaultStatus.Base);
    expect(result.current.apyPercentFormatted).toBe('4%');
    expect(result.current.isLoading).toBe(false);
  });
});
