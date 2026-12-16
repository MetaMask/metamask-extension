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
import { useMoneyVaultMigration } from './useMoneyVaultMigration';

jest.mock('react-redux', () => ({ useSelector: jest.fn() }));
jest.mock('../../../shared/lib/sentry', () => ({
  captureException: jest.fn(),
}));
jest.mock('./use-money-account-availability', () => ({
  useMoneyAccountAvailability: jest.fn(),
}));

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

function renderMigration() {
  return renderHook(({ enabled }) => useMoneyVaultMigration({ enabled }), {
    initialProps: { enabled: true },
    wrapper,
  });
}

describe('useMoneyVaultMigration', () => {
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
  });

  afterEach(() => {
    client.clear();
    onlineManager.setOnline(true);
    jest.useRealTimers();
  });

  it('uses 30s polling until funds reach the target vault, then polls every five minutes', async () => {
    jest.useFakeTimers();
    isEntitled = true;
    const { result } = renderMigration();
    await waitFor(() =>
      expect(result.current.status).toBe(MoneyVaultStatus.Upgrading),
    );
    expect(result.current.currentVault).toBe(MoneyVaultKind.Base);
    messenger.call.mockResolvedValue({ positions: [PREMIUM_POSITION] });
    await act(() => jest.advanceTimersByTimeAsync(30_000));
    await waitFor(() =>
      expect(result.current.status).toBe(MoneyVaultStatus.Premium),
    );
    expect(result.current.currentVault).toBe(MoneyVaultKind.Premium);
    expect(messenger.call).toHaveBeenCalledTimes(2);
    await act(() => jest.advanceTimersByTimeAsync(299_000));
    expect(messenger.call).toHaveBeenCalledTimes(2);
    await act(() => jest.advanceTimersByTimeAsync(1000));
    expect(messenger.call).toHaveBeenCalledTimes(3);
  });

  it('pauses network requests offline and resumes on reconnect', async () => {
    jest.useFakeTimers();
    onlineManager.setOnline(false);
    const { result } = renderMigration();
    await act(() => jest.advanceTimersByTimeAsync(300_000));
    expect(messenger.call).not.toHaveBeenCalled();
    expect(result.current.isLoading).toBe(true);
    act(() => onlineManager.setOnline(true));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => onlineManager.setOnline(false));
    await act(() => jest.advanceTimersByTimeAsync(300_000));
    expect(messenger.call).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe(MoneyVaultStatus.Base);
    act(() => onlineManager.setOnline(true));
    await waitFor(() => expect(messenger.call).toHaveBeenCalledTimes(2));
  });

  it.each([true, false])(
    'invalidates and refreshes positions after entitlement changes (address ready: %s)',
    async (addressReady) => {
      setAvailability(addressReady);
      const { result, rerender } = renderMigration();
      if (!addressReady) {
        expect(result.current.isLoading).toBe(true);
      }
      if (addressReady) {
        await waitFor(() => expect(result.current.isLoading).toBe(false));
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
        expect(result.current.status).toBe(MoneyVaultStatus.Premium),
      );
      expect(result.current.currentVault).toBe(MoneyVaultKind.Premium);
    },
  );

  it('keeps cached holdings on a failed refetch and only reports the same error again after recovery', async () => {
    isEntitled = true;
    const { result, rerender } = renderMigration();
    await waitFor(() =>
      expect(result.current.status).toBe(MoneyVaultStatus.Upgrading),
    );
    messenger.call.mockRejectedValue(new Error('network'));
    act(() => result.current.refetchPositions());
    await waitFor(() => expect(captureException).toHaveBeenCalledTimes(1));
    expect(result.current.currentVault).toBe(MoneyVaultKind.Base);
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

  it('reports loading until positions settle, then falls back to entitlement on error', async () => {
    isEntitled = true;
    messenger.call.mockRejectedValue(new Error('network'));
    const { result } = renderMigration();
    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.isPositionsError).toBe(true));
    expect(result.current.isLoading).toBe(false);
    expect(result.current.currentVault).toBe(MoneyVaultKind.Premium);
    expect(result.current.status).toBe(MoneyVaultStatus.Premium);
  });

  it.each([
    {
      positions: [PREMIUM_POSITION],
      expectedVault: MoneyVaultKind.Premium,
      status: MoneyVaultStatus.Downgrading,
    },
    {
      positions: [PREMIUM_POSITION, BASE_POSITION],
      expectedVault: MoneyVaultKind.Base,
      status: MoneyVaultStatus.Base,
    },
  ])(
    'resolves $status and currentVault from holdings',
    async ({ positions, expectedVault, status }) => {
      messenger.call.mockResolvedValue({ positions });
      const { result } = renderMigration();
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.status).toBe(status);
      expect(result.current.currentVault).toBe(expectedVault);
    },
  );
});
