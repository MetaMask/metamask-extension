/* eslint-disable @typescript-eslint/naming-convention */
import { renderHook } from '@testing-library/react';
import { useSelector } from 'react-redux';
import { useQuery } from '@metamask/react-data-query';
import { MoneyAccountApiDataServiceQueryKeys } from '../../../shared/lib/money/query-keys';
import { useMoneyAccountAvailability } from './use-money-account-availability';
import { useMoneyPremiumVaultRate } from './useMoneyPremiumVaultRate';

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}));
jest.mock('@metamask/react-data-query', () => ({
  useQuery: jest.fn(),
}));
jest.mock('./use-money-account-availability', () => ({
  useMoneyAccountAvailability: jest.fn(),
}));
jest.mock('../../helpers/money/report-money-error', () => ({
  reportMoneyQueryErrorOnce: jest.fn(),
  clearReportedMoneyQueryError: jest.fn(),
}));

const mockUseSelector = jest.mocked(useSelector);
const mockUseQuery = jest.mocked(useQuery);
const mockUseMoneyAccountAvailability = jest.mocked(
  useMoneyAccountAvailability,
);

const ACCOUNT_ADDRESS = '0xAbCdEf0123456789012345678901234567890123';
const PREMIUM_VAULT = '0x1111111111111111111111111111111111111111';

function setupSelectors({
  remoteConfig = {
    vaultApyFallback: undefined,
    vaultApyOverride: undefined,
    premiumVaultApyFallback: undefined,
    premiumVaultApyOverride: undefined,
  },
}: {
  remoteConfig?: Record<string, number | undefined>;
} = {}) {
  mockUseSelector.mockReturnValue(remoteConfig);
}

describe('useMoneyPremiumVaultRate', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseMoneyAccountAvailability.mockReturnValue({
      availability: { isAvailable: true, address: ACCOUNT_ADDRESS },
      isLoading: false,
    } as ReturnType<typeof useMoneyAccountAvailability>);
    setupSelectors();
    mockUseQuery.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: false,
      error: null,
    } as ReturnType<typeof useQuery>);
  });

  it('returns premiumVaultApyOverride even when disabled', () => {
    setupSelectors({
      remoteConfig: {
        premiumVaultApyOverride: 0.12,
        premiumVaultApyFallback: 0.08,
      },
    });

    const { result } = renderHook(() =>
      useMoneyPremiumVaultRate({ enabled: false }),
    );

    expect(mockUseMoneyAccountAvailability).toHaveBeenCalledWith({
      enabled: false,
    });
    expect(result.current).toStrictEqual({
      apyDecimal: 0.12,
      isLoading: false,
    });
  });

  it('resolves live premium APY from the configured vaultAddress', () => {
    const standardVault = '0x2222222222222222222222222222222222222222';
    mockUseQuery.mockReturnValue({
      data: {
        positions: [
          {
            vault_key: 'premium',
            vault_address: PREMIUM_VAULT,
            current_apy: '0.07',
          },
          {
            vault_key: 'standard',
            vault_address: standardVault,
            current_apy: '0.04',
          },
        ],
      },
      isLoading: false,
      isError: false,
      error: null,
    } as unknown as ReturnType<typeof useQuery>);

    const { result } = renderHook(() =>
      useMoneyPremiumVaultRate({ vaultAddress: PREMIUM_VAULT }),
    );

    expect(mockUseQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        queryKey: [
          MoneyAccountApiDataServiceQueryKeys.FETCH_POSITIONS,
          ACCOUNT_ADDRESS.toLowerCase(),
        ],
        enabled: true,
      }),
    );
    expect(result.current).toStrictEqual({
      apyDecimal: 0.07,
      isLoading: false,
    });
  });

  it('does not flash premiumVaultApyFallback while loading, and applies it once settled', () => {
    setupSelectors({
      remoteConfig: { premiumVaultApyFallback: 0.085 },
    });
    mockUseQuery.mockReturnValue({
      data: undefined,
      isLoading: true,
      isError: false,
      error: null,
    } as ReturnType<typeof useQuery>);

    const { result, rerender } = renderHook(() => useMoneyPremiumVaultRate());
    expect(result.current).toStrictEqual({
      apyDecimal: undefined,
      isLoading: true,
    });

    mockUseQuery.mockReturnValue({
      data: { positions: [] },
      isLoading: false,
      isError: false,
      error: null,
    } as unknown as ReturnType<typeof useQuery>);

    rerender();
    expect(result.current).toStrictEqual({
      apyDecimal: 0.085,
      isLoading: false,
    });
  });
});
