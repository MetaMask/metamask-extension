import {
  getIsMoneySliceVisible,
  getMoneySliceStatus,
  getPerpsBaselineVenueIds,
  getPerpsSliceStatus,
} from './slice-status';

const MONEY_READY_INPUT = {
  isMoneyAccountVisible: true,
  hasMoneyAccount: true,
  isBalanceLoading: false,
  isBalanceFetchError: false,
  hasTokenTotal: true,
};

const PERPS_READY_INPUT = {
  isEnabled: true,
  hasAccount: true,
  hasConnectionError: false,
  isInitialLoading: false,
  hasConvertedValue: true,
  isPartial: false,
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
