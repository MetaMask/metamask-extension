import { it } from '@jest/globals';
import { renderHook } from '@testing-library/react';
import { useSelector } from 'react-redux';
import type { AccountState } from '@metamask/perps-controller';
import { usePerpsLiveAccount } from '../perps/stream/usePerpsLiveAccount';
import { usePerpsStreamManager } from '../perps/stream/usePerpsStreamManager';
import { getIsPerpsExperienceAvailable } from '../../selectors/perps/feature-flags';
import { getUseExternalServices } from '../../selectors';
import {
  selectPerpsActiveProvider,
  selectPerpsInitializationState,
  selectPerpsIsTestnet,
  selectPerpsPerpsBalances,
} from '../../selectors/perps-controller';
import {
  getPerpsBaselineVenueIds,
  getPerpsSliceStatus,
  usePerpsSlice,
} from './usePerpsSlice';

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
}));
jest.mock('../perps/stream/usePerpsLiveAccount');
jest.mock('../perps/stream/usePerpsStreamManager');

const mockUseSelector = jest.mocked(useSelector);
const mockUsePerpsLiveAccount = jest.mocked(usePerpsLiveAccount);
const mockUsePerpsStreamManager = jest.mocked(usePerpsStreamManager);

const identity = (amount: number) => amount;

describe('usePerpsSlice', () => {
  const arrange = ({
    isPerpsAvailable = true,
    useExternalServices = true,
    isPerpsTestnet = false,
    initializationState = 'initialized',
    perpsBalances = {
      hyperliquid: { accountValue1dAgo: '800' },
    } as Record<string, { accountValue1dAgo?: string }>,
    account = { totalBalance: '1000' } as Partial<AccountState> | null,
    isInitialLoading = false,
    streamError = null as Error | null,
    selectedAddress = '0x1234' as string | null,
  } = {}) => {
    mockUseSelector.mockImplementation((selector) => {
      switch (selector) {
        case getIsPerpsExperienceAvailable:
          return isPerpsAvailable;
        case getUseExternalServices:
          return useExternalServices;
        case selectPerpsIsTestnet:
          return isPerpsTestnet;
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
    mockUsePerpsStreamManager.mockReturnValue({
      streamManager: null,
      isInitializing: false,
      error: streamError,
      selectedAddress,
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

  it('is hidden and ineligible when Perps is on testnet', () => {
    arrange({ isPerpsTestnet: true });

    const { result } = renderHook(() => usePerpsSlice(identity));

    expect(result.current.isVisible).toBe(false);
    expect(result.current.status).toBe('ineligible');
  });

  it('is hidden and ineligible when there is no selected EVM address', () => {
    arrange({
      selectedAddress: null,
      account: null,
      isInitialLoading: true,
    });

    const { result } = renderHook(() => usePerpsSlice(identity));

    expect(result.current.isVisible).toBe(false);
    expect(result.current.status).toBe('ineligible');
  });

  it('errors when stream initialization fails and there is no account', () => {
    arrange({
      account: null,
      isInitialLoading: true,
      streamError: new Error('Stream init failed'),
    });

    const { result } = renderHook(() => usePerpsSlice(identity));

    expect(result.current.status).toBe('error');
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

  it.each(['--', 'NaN', ''])(
    'errors when the live total %s cannot be parsed',
    (totalBalance) => {
      arrange({ account: { totalBalance } });

      const { result } = renderHook(() => usePerpsSlice(identity));

      expect(result.current.status).toBe('error');
      expect(result.current.valueFiat).toBe(0);
      expect(result.current.value1dAgoFiat).toBeUndefined();
    },
  );

  it('keeps the 1-day-ago baseline for a real zero total', () => {
    arrange({ account: { totalBalance: '0' } });

    const { result } = renderHook(() => usePerpsSlice(identity));

    expect(result.current).toMatchObject({
      status: 'ready',
      valueFiat: 0,
      value1dAgoFiat: 800,
    });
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

const PERPS_READY_INPUT = {
  isEnabled: true,
  hasAccount: true,
  hasConnectionError: false,
  isInitialLoading: false,
  hasConvertedValue: true,
  isPartial: false,
};

describe('getPerpsSliceStatus', () => {
  it('is ineligible only when the feature flag is off', () => {
    expect(
      getPerpsSliceStatus({ ...PERPS_READY_INPUT, isEnabled: false }),
    ).toBe('ineligible');
  });

  it('errors when there is no account and the connection failed', () => {
    expect(
      getPerpsSliceStatus({
        ...PERPS_READY_INPUT,
        hasAccount: false,
        hasConnectionError: true,
      }),
    ).toBe('error');
  });

  it('keeps showing an existing account when the connection failed', () => {
    expect(
      getPerpsSliceStatus({ ...PERPS_READY_INPUT, hasConnectionError: true }),
    ).toBe('ready');
  });

  it('is loading while the account is not available yet', () => {
    expect(
      getPerpsSliceStatus({ ...PERPS_READY_INPUT, isInitialLoading: true }),
    ).toBe('loading');
    expect(
      getPerpsSliceStatus({ ...PERPS_READY_INPUT, hasAccount: false }),
    ).toBe('loading');
  });

  it('errors when the total cannot be converted', () => {
    expect(
      getPerpsSliceStatus({ ...PERPS_READY_INPUT, hasConvertedValue: false }),
    ).toBe('error');
  });

  it('is partial when a venue failed to report', () => {
    expect(getPerpsSliceStatus({ ...PERPS_READY_INPUT, isPartial: true })).toBe(
      'partial',
    );
  });

  it('is ready otherwise', () => {
    expect(getPerpsSliceStatus(PERPS_READY_INPUT)).toBe('ready');
  });
});

describe('getPerpsBaselineVenueIds', () => {
  it('returns no venues without an account', () => {
    expect(getPerpsBaselineVenueIds(null, 'hyperliquid')).toStrictEqual([]);
    expect(getPerpsBaselineVenueIds(undefined, 'hyperliquid')).toStrictEqual(
      [],
    );
  });

  it('returns only available venues in aggregated mode', () => {
    expect(
      getPerpsBaselineVenueIds(
        {
          providerStates: {
            hyperliquid: { status: 'available' },
            lighter: { status: 'unavailable' },
            other: { status: 'pending' },
          },
        },
        'hyperliquid',
      ),
    ).toStrictEqual(['hyperliquid']);
  });

  it('returns the account venue in direct mode', () => {
    expect(
      getPerpsBaselineVenueIds({ providerId: 'lighter' }, 'hyperliquid'),
    ).toStrictEqual(['lighter']);
  });

  it('falls back to the provided venue when the account has none', () => {
    expect(getPerpsBaselineVenueIds({}, 'hyperliquid')).toStrictEqual([
      'hyperliquid',
    ]);
  });
});
