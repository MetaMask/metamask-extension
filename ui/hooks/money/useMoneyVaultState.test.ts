/* eslint-disable @typescript-eslint/naming-convention */
import { it } from '@jest/globals';
import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useSelector } from 'react-redux';
import { createUIQueryClient } from '@metamask/react-data-query';
import { onlineManager, QueryClientProvider } from '@tanstack/react-query';
import { MoneyAccountApiDataServiceQueryKeys } from '../../../shared/lib/money/query-keys';
import { captureException } from '../../../shared/lib/sentry';
import {
  MoneyVaultKind,
  MoneyVaultStatus,
} from '../../helpers/money/money-vault-state';
import { resetReportedMoneyQueryErrorsForTests } from '../../helpers/money/report-money-error';
import {
  selectMoneyAccountPremiumVaultConfig,
  selectMoneyAccountVaultConfig,
} from '../../selectors/money/money-account-feature-flags';
import { getHasMoneyAccountPremiumApyEntitlement } from '../../selectors/subscription';
import { useMoneyAccountAvailability } from './use-money-account-availability';
import { useMoneyVaultApy } from './useMoneyVaultApy';
import { useMoneyVaultState } from './useMoneyVaultState';

jest.mock('react-redux', () => ({ useSelector: jest.fn() }));
jest.mock('../../../shared/lib/sentry', () => ({
  captureException: jest.fn(),
}));
jest.mock('./use-money-account-availability', () => ({
  useMoneyAccountAvailability: jest.fn(),
}));
jest.mock('./useMoneyVaultApy', () => ({ useMoneyVaultApy: jest.fn() }));

const ACCOUNT_ADDRESS = '0xAbCdEf0123456789012345678901234567890123';
const BASE_VAULT = '0xb4563bcD3B7764CCBf497f515585f70B6C3EA5Ae';
const PREMIUM_VAULT = '0x1111111111111111111111111111111111111111';
const POSITIONS_KEY = [
  MoneyAccountApiDataServiceQueryKeys.FETCH_POSITIONS,
  ACCOUNT_ADDRESS.toLowerCase(),
];
const BASE_POSITION = {
  vault_key: 'standard',
  vault_address: BASE_VAULT,
  current_value_usd: '25',
};
const PREMIUM_POSITION = {
  vault_key: 'premium',
  vault_address: PREMIUM_VAULT,
  current_value_usd: '75',
};
const APYS = {
  isApyLoading: false,
  apyDecimal: 0.04,
  apyPercent: 4,
  apyPercentFormatted: '4%',
  baseApyDecimal: 0.04,
  baseApyPercent: 4,
  premiumApyDecimal: 0.09,
  isBaseApyLoading: false,
};

const messenger = {
  call: jest.fn(),
  subscribe: jest.fn(),
  unsubscribe: jest.fn(),
};
let client: ReturnType<typeof createUIQueryClient>;
let isEntitled: boolean;
const wrapper = ({ children }: { children: React.ReactNode }) =>
  React.createElement(QueryClientProvider, { client }, children);

function setAvailability(available: boolean) {
  jest.mocked(useMoneyAccountAvailability).mockReturnValue({
    availability: available
      ? { isAvailable: true, address: ACCOUNT_ADDRESS }
      : { isAvailable: false },
    isLoading: !available,
  } as ReturnType<typeof useMoneyAccountAvailability>);
}

function renderState() {
  return renderHook(({ enabled }) => useMoneyVaultState({ enabled }), {
    initialProps: { enabled: true },
    wrapper,
  });
}

describe('useMoneyVaultState', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetReportedMoneyQueryErrorsForTests();
    isEntitled = false;
    jest.mocked(useSelector).mockImplementation((selector) => {
      const values = new Map<unknown, unknown>([
        [getHasMoneyAccountPremiumApyEntitlement, isEntitled],
        [selectMoneyAccountVaultConfig, { boringVault: BASE_VAULT }],
        [selectMoneyAccountPremiumVaultConfig, { boringVault: PREMIUM_VAULT }],
      ]);
      return values.get(selector);
    });
    messenger.call.mockResolvedValue({ positions: [BASE_POSITION] });
    client = createUIQueryClient(['MoneyAccountApiDataService'], messenger);
    setAvailability(true);
    jest.mocked(useMoneyVaultApy).mockReturnValue(APYS);
  });

  afterEach(() => {
    client.clear();
    onlineManager.setOnline(true);
    jest.useRealTimers();
  });

  it('uses 30s polling until funds reach the target vault, then polls every five minutes', async () => {
    jest.useFakeTimers();
    isEntitled = true;
    const { result } = renderState();
    await waitFor(() =>
      expect(result.current.status).toBe(MoneyVaultStatus.Upgrading),
    );
    expect(result.current.currentVault).toBe(MoneyVaultKind.Base);
    expect(result.current.apyPercentFormatted).toBe('4%');
    messenger.call.mockResolvedValue({ positions: [PREMIUM_POSITION] });
    await act(() => jest.advanceTimersByTimeAsync(30_000));
    await waitFor(() =>
      expect(result.current.status).toBe(MoneyVaultStatus.Premium),
    );
    expect(result.current.apyPercentFormatted).toBe('9%');
    expect(messenger.call).toHaveBeenCalledTimes(2);
    await act(() => jest.advanceTimersByTimeAsync(299_000));
    expect(messenger.call).toHaveBeenCalledTimes(2);
    await act(() => jest.advanceTimersByTimeAsync(1000));
    expect(messenger.call).toHaveBeenCalledTimes(3);
  });

  it('pauses network requests offline and resumes on reconnect', async () => {
    jest.useFakeTimers();
    onlineManager.setOnline(false);
    const { result } = renderState();
    await act(() => jest.advanceTimersByTimeAsync(300_000));
    expect(messenger.call).not.toHaveBeenCalled();
    expect(result.current.apyDecimal).toBeUndefined();
    act(() => onlineManager.setOnline(true));
    await waitFor(() => expect(result.current.apyPercentFormatted).toBe('4%'));
    act(() => onlineManager.setOnline(false));
    await act(() => jest.advanceTimersByTimeAsync(300_000));
    expect(messenger.call).toHaveBeenCalledTimes(1);
    expect(result.current.apyPercentFormatted).toBe('4%');
    act(() => onlineManager.setOnline(true));
    await waitFor(() => expect(messenger.call).toHaveBeenCalledTimes(2));
  });

  it.each([true, false])(
    'invalidates and refreshes positions after entitlement changes (address ready: %s)',
    async (addressReady) => {
      setAvailability(addressReady);
      const { result, rerender } = renderState();
      if (!addressReady) {
        expect(result.current.apyDecimal).toBeUndefined();
      }
      if (addressReady) {
        await waitFor(() =>
          expect(result.current.apyPercentFormatted).toBe('4%'),
        );
      }
      expect(messenger.call).not.toHaveBeenCalledWith(
        'MoneyAccountApiDataService:invalidateQueries',
        expect.anything(),
        expect.anything(),
      );
      messenger.call.mockResolvedValue({ positions: [PREMIUM_POSITION] });
      isEntitled = true;
      rerender({ enabled: true });
      if (!addressReady) {
        expect(messenger.call).not.toHaveBeenCalled();
        setAvailability(true);
        rerender({ enabled: true });
      }
      await waitFor(() =>
        expect(messenger.call).toHaveBeenCalledWith(
          'MoneyAccountApiDataService:invalidateQueries',
          { queryKey: POSITIONS_KEY },
          {},
        ),
      );
      await waitFor(() =>
        expect(result.current.apyPercentFormatted).toBe('9%'),
      );
    },
  );

  it('keeps cached holdings on a failed refetch and only reports the same error again after recovery', async () => {
    isEntitled = true;
    const { result, rerender } = renderState();
    await waitFor(() =>
      expect(result.current.status).toBe(MoneyVaultStatus.Upgrading),
    );
    messenger.call.mockRejectedValue(new Error('network'));
    act(() => result.current.refetchPositions());
    await waitFor(() => expect(captureException).toHaveBeenCalledTimes(1));
    expect(result.current.apyPercentFormatted).toBe('4%');
    expect(result.current.isPositionsError).toBe(false);

    // A disabled observer can see cached success, but it hasn't recovered.
    rerender({ enabled: false });
    act(() => {
      client.setQueryData(POSITIONS_KEY, { positions: [PREMIUM_POSITION] });
    });
    await waitFor(() =>
      expect(result.current.status).toBe(MoneyVaultStatus.Premium),
    );
    rerender({ enabled: true });
    await waitFor(() =>
      expect(client.getQueryState(POSITIONS_KEY)?.status).toBe('error'),
    );
    expect(captureException).toHaveBeenCalledTimes(1);

    messenger.call.mockResolvedValue({ positions: [BASE_POSITION] });
    act(() => result.current.refetchPositions());
    await waitFor(() =>
      expect(result.current.status).toBe(MoneyVaultStatus.Upgrading),
    );
    messenger.call.mockRejectedValue(new Error('network'));
    act(() => result.current.refetchPositions());
    await waitFor(() => expect(captureException).toHaveBeenCalledTimes(2));
  });

  it('hides fallback APY until positions are known, then uses the entitlement fallback on error', async () => {
    isEntitled = true;
    messenger.call.mockRejectedValue(new Error('network'));
    const { result } = renderState();
    expect(result.current.isLoading).toBe(true);
    expect(result.current.apyDecimal).toBeUndefined();
    await waitFor(() => expect(result.current.isPositionsError).toBe(true));
    expect(result.current.apyPercentFormatted).toBe('9%');
  });

  it.each([
    {
      positions: [PREMIUM_POSITION],
      expected: '9%',
      status: MoneyVaultStatus.Downgrading,
    },
    {
      positions: [PREMIUM_POSITION, BASE_POSITION],
      expected: '4%',
      status: MoneyVaultStatus.Base,
    },
  ])(
    'uses the known vault rate for $status even while vault rates load',
    async ({ positions, expected, status }) => {
      messenger.call.mockResolvedValue({ positions });
      jest.mocked(useMoneyVaultApy).mockReturnValue({
        ...APYS,
        isBaseApyLoading: true,
        isApyLoading: true,
      });
      const { result } = renderState();
      await waitFor(() =>
        expect(result.current.apyPercentFormatted).toBe(expected),
      );
      expect(result.current.status).toBe(status);
      expect(result.current.isLoading).toBe(false);
    },
  );
});
