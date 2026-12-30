import {
  createUsdToUserCurrencyConverter,
  getUsdToFiatConversionRate,
  resolveCurrencyRateEntry,
} from './useUsdToUserCurrency';

const mockRates = {
  ETH: { conversionRate: 2500, usdConversionRate: 2500 },
};

const mockRatesEur = {
  ETH: { conversionRate: 2300, usdConversionRate: 2500 },
};

describe('resolveCurrencyRateEntry', () => {
  it('prefers the requested ticker when it has both rates', () => {
    expect(
      resolveCurrencyRateEntry(
        {
          POL: { conversionRate: 1, usdConversionRate: 2 },
          ETH: { conversionRate: 3, usdConversionRate: 4 },
        },
        'ETH',
      ),
    ).toStrictEqual({ conversionRate: 3, usdConversionRate: 4 });
  });

  it('falls back to the first entry with both rates', () => {
    expect(
      resolveCurrencyRateEntry(
        {
          ETH: { conversionRate: null, usdConversionRate: 2500 },
          BNB: undefined,
          POL: { conversionRate: 0.5, usdConversionRate: 0.55 },
        },
        'ETH',
      ),
    ).toStrictEqual({ conversionRate: 0.5, usdConversionRate: 0.55 });
  });

  it('returns undefined when no entry has both rates', () => {
    expect(
      resolveCurrencyRateEntry(
        { ETH: { conversionRate: 2300, usdConversionRate: null } },
        'ETH',
      ),
    ).toBeUndefined();
  });

  it('returns undefined when currencyRates are missing', () => {
    expect(resolveCurrencyRateEntry(undefined, 'ETH')).toBeUndefined();
  });

  it('rejects negative and non-finite rates', () => {
    expect(
      resolveCurrencyRateEntry(
        {
          ETH: { conversionRate: -2300, usdConversionRate: 2500 },
          POL: { conversionRate: 0.5, usdConversionRate: -0.55 },
          BNB: {
            conversionRate: Number.POSITIVE_INFINITY,
            usdConversionRate: 500,
          },
          AVAX: {
            conversionRate: 30,
            usdConversionRate: Number.NEGATIVE_INFINITY,
          },
        },
        'ETH',
      ),
    ).toBeUndefined();
  });
});

describe('getUsdToFiatConversionRate', () => {
  it('returns 1 when the selected currency is USD (matching ETH rates)', () => {
    expect(getUsdToFiatConversionRate(mockRates)).toBe(1);
  });

  it('returns undefined when no entry has both conversion rates', () => {
    expect(
      getUsdToFiatConversionRate({
        ETH: { conversionRate: 0, usdConversionRate: 0 },
      }),
    ).toBeUndefined();
  });

  it('returns the USD→preferred rate as (currency per ETH) ÷ (USD per ETH)', () => {
    expect(getUsdToFiatConversionRate(mockRatesEur)).toBeCloseTo(0.92);
  });

  it('returns undefined when currencyRates are missing', () => {
    expect(getUsdToFiatConversionRate(undefined)).toBeUndefined();
  });
});

describe('createUsdToUserCurrencyConverter', () => {
  it('passes through USD amounts when user currency is USD', () => {
    const toUserCurrency = createUsdToUserCurrencyConverter({
      userCurrency: 'USD',
      currencyRates: undefined,
    });

    expect(toUserCurrency(100)).toBe(100);
  });

  it('converts USD → EUR using the ETH rates', () => {
    const toUserCurrency = createUsdToUserCurrencyConverter({
      userCurrency: 'eur',
      currencyRates: mockRatesEur,
    });

    expect(toUserCurrency(100)).toBeCloseTo(92);
  });

  it('does not relabel USD when a non-USD conversion rate is unavailable', () => {
    const toUserCurrency = createUsdToUserCurrencyConverter({
      userCurrency: 'eur',
      currencyRates: {},
    });

    expect(toUserCurrency(100)).toBeUndefined();
    expect(toUserCurrency(0)).toBeUndefined();
  });

  it('returns 0 for zero amount', () => {
    const toUserCurrency = createUsdToUserCurrencyConverter({
      userCurrency: 'usd',
      currencyRates: mockRates,
    });

    expect(toUserCurrency(0)).toBe(0);
  });

  it('returns undefined for non-finite input', () => {
    const toUserCurrency = createUsdToUserCurrencyConverter({
      userCurrency: 'eur',
      currencyRates: mockRatesEur,
    });

    expect(toUserCurrency(Number.NaN)).toBeUndefined();
    expect(toUserCurrency(Number.POSITIVE_INFINITY)).toBeUndefined();
  });

  it('returns undefined when rates are negative or non-finite', () => {
    const withNegativeRate = createUsdToUserCurrencyConverter({
      userCurrency: 'eur',
      currencyRates: {
        ETH: { conversionRate: -2300, usdConversionRate: 2500 },
      },
    });
    const withInfiniteRate = createUsdToUserCurrencyConverter({
      userCurrency: 'eur',
      currencyRates: {
        ETH: {
          conversionRate: Number.POSITIVE_INFINITY,
          usdConversionRate: 2500,
        },
      },
    });

    expect(withNegativeRate(100)).toBeUndefined();
    expect(withInfiniteRate(100)).toBeUndefined();
  });
});
