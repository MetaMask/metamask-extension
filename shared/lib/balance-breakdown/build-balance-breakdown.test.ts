import {
  buildBalanceBreakdown,
  createIneligibleBalanceSlice,
  getVisibleBalanceSliceKeys,
} from './build-balance-breakdown';
import type {
  BalanceSlice,
  BalanceSliceKey,
  BalanceSliceStatus,
} from './types';

function makeSlice(
  key: BalanceSliceKey,
  valueFiat: number,
  status: BalanceSliceStatus = 'ready',
  overrides: Partial<BalanceSlice> = {},
): BalanceSlice {
  return { key, isVisible: true, valueFiat, status, ...overrides };
}

function makeSlices(
  overrides: Partial<Record<BalanceSliceKey, BalanceSlice>> = {},
): Record<BalanceSliceKey, BalanceSlice> {
  return {
    tokens: makeSlice('tokens', 50_000),
    money: makeSlice('money', 0),
    perps: makeSlice('perps', 30_000),
    predict: makeSlice('predict', 20_000),
    defi: makeSlice('defi', 10_000),
    ...overrides,
  };
}

function build(
  overrides: Partial<Record<BalanceSliceKey, BalanceSlice>> = {},
): ReturnType<typeof buildBalanceBreakdown> {
  return buildBalanceBreakdown({
    slices: makeSlices(overrides),
    userCurrency: 'usd',
  });
}

describe('buildBalanceBreakdown', () => {
  it('computes totalFiat as sum of all eligible slice values', () => {
    const { hero } = build();

    expect(hero.totalFiat).toBe(110_000);
    expect(hero.isPartiallyLoaded).toBe(false);
  });

  it('includes a reported subtotal without marking it as complete or still loading', () => {
    const { hero } = build({ perps: makeSlice('perps', 1500, 'partial') });

    expect(hero).toMatchObject({
      totalFiat: 81_500,
      status: 'partial',
      isPartiallyLoaded: false,
    });
  });

  it('computes percentOfTotal for each slice', () => {
    const { slices } = build();

    expect(slices.tokens.percentOfTotal).toBeCloseTo(50_000 / 110_000);
  });

  it('excludes debt from the allocation denominator', () => {
    const { hero, slices } = build({
      tokens: makeSlice('tokens', 100),
      perps: makeSlice('perps', 0),
      predict: makeSlice('predict', 0),
      defi: makeSlice('defi', -25),
    });

    expect(hero.totalFiat).toBe(75);
    expect(slices.tokens.percentOfTotal).toBe(1);
    expect(slices.defi.percentOfTotal).toBe(0);
  });

  it('excludes ineligible slices from total', () => {
    const { hero } = build({
      perps: makeSlice('perps', 30_000, 'ineligible'),
    });

    expect(hero.totalFiat).toBe(80_000);
  });

  it('aggregates only ready values', () => {
    const { hero, slices } = build({
      perps: makeSlice('perps', 30_000, 'loading'),
    });

    expect(hero.totalFiat).toBe(80_000);
    expect(slices.perps.percentOfTotal).toBe(0);
  });

  it('keeps the hero ready when another eligible slice is still loading', () => {
    const { hero } = build({ perps: makeSlice('perps', 30_000, 'loading') });

    expect(hero.status).toBe('ready');
    expect(hero.isPartiallyLoaded).toBe(true);
  });

  it('marks a ready hero as incomplete without loading when a slice errors', () => {
    const { hero } = build({ perps: makeSlice('perps', 0, 'error') });

    expect(hero.status).toBe('ready');
    expect(hero.isPartiallyLoaded).toBe(false);
    expect(hero.hasErroredSlice).toBe(true);
    expect(hero.totalFiat).toBe(80_000);
  });

  it('keeps a zero-value hero loading while an eligible slice is unresolved', () => {
    const { hero } = build({
      tokens: makeSlice('tokens', 0),
      money: makeSlice('money', 0, 'ineligible'),
      perps: makeSlice('perps', 0, 'loading'),
      predict: makeSlice('predict', 0, 'ineligible'),
      defi: makeSlice('defi', 0, 'ineligible'),
    });

    expect(hero.totalFiat).toBe(0);
    expect(hero.status).toBe('loading');
  });

  it('hero status is loading when all eligible slices are loading', () => {
    const { hero } = build({
      tokens: makeSlice('tokens', 0, 'loading'),
      money: makeSlice('money', 0, 'loading'),
      perps: makeSlice('perps', 0, 'loading'),
      predict: makeSlice('predict', 0, 'loading'),
      defi: makeSlice('defi', 0, 'loading'),
    });

    expect(hero.status).toBe('loading');
  });

  it('hero status is error when no slice has a value and one errored', () => {
    const { hero } = build({
      tokens: makeSlice('tokens', 0, 'error'),
      money: createIneligibleBalanceSlice('money'),
      perps: createIneligibleBalanceSlice('perps'),
      predict: createIneligibleBalanceSlice('predict'),
      defi: createIneligibleBalanceSlice('defi'),
    });

    expect(hero.status).toBe('error');
    expect(hero.hasErroredSlice).toBe(false);
  });

  it('hero status is ineligible when every slice is ineligible', () => {
    const { hero } = build({
      tokens: createIneligibleBalanceSlice('tokens'),
      money: createIneligibleBalanceSlice('money'),
      perps: createIneligibleBalanceSlice('perps'),
      predict: createIneligibleBalanceSlice('predict'),
      defi: createIneligibleBalanceSlice('defi'),
    });

    expect(hero.status).toBe('ineligible');
    expect(hero.totalFiat).toBe(0);
  });

  it('returns the provided userCurrency', () => {
    expect(build().hero.userCurrency).toBe('usd');
  });

  it('hero 24h delta combines token change with perps account value change', () => {
    const { hero } = build({
      tokens: makeSlice('tokens', 50_000, 'ready', {
        delta: { amount: 100, percent: 0.002 },
      }),
      perps: makeSlice('perps', 30_000, 'ready', { value1dAgoFiat: 29_500 }),
    });

    expect(hero.delta?.amount).toBeCloseTo(600);
    expect(hero.delta?.percent).toBeCloseTo(600 / (110_000 - 600));
  });

  it('does not mix perps session PnL into the 24h delta when the baseline is missing', () => {
    const { hero } = build({
      tokens: makeSlice('tokens', 50_000, 'ready', {
        delta: { amount: 100, percent: 0.002 },
      }),
      perps: makeSlice('perps', 30_000, 'ready', { value1dAgoFiat: 0 }),
    });

    expect(hero.delta?.amount).toBe(100);
    expect(hero.delta?.percent).toBeCloseTo(100 / (110_000 - 100));
  });

  it('does not add perps when the perps total is partial', () => {
    const { hero } = build({
      tokens: makeSlice('tokens', 50_000, 'ready', {
        delta: { amount: 100 },
      }),
      perps: makeSlice('perps', 30_000, 'partial', { value1dAgoFiat: 20_000 }),
    });

    expect(hero.delta?.amount).toBe(100);
  });

  it('adds perps when the perps value is zero even without a baseline value', () => {
    const { hero } = build({
      tokens: makeSlice('tokens', 50_000, 'ready', {
        delta: { amount: 100 },
      }),
      perps: makeSlice('perps', 0, 'ready', { value1dAgoFiat: 0 }),
    });

    expect(hero.delta?.amount).toBe(100);
  });

  it('returns no delta when neither tokens nor perps report a change', () => {
    expect(build().hero.delta).toBeUndefined();
  });
});

describe('getVisibleBalanceSliceKeys', () => {
  it('returns visible slices with a value or an error, in display order', () => {
    const keys = getVisibleBalanceSliceKeys(
      makeSlices({
        money: makeSlice('money', 0),
        tokens: makeSlice('tokens', 10),
        perps: makeSlice('perps', 0, 'error'),
        predict: makeSlice('predict', 0),
        defi: makeSlice('defi', 5, 'loading'),
      }),
    );

    expect(keys).toStrictEqual(['money', 'tokens', 'perps']);
  });

  it('hides slices that are not visible, including Money', () => {
    const keys = getVisibleBalanceSliceKeys(
      makeSlices({
        money: createIneligibleBalanceSlice('money'),
        tokens: makeSlice('tokens', 10, 'ready', { isVisible: false }),
        perps: createIneligibleBalanceSlice('perps'),
        predict: createIneligibleBalanceSlice('predict'),
        defi: createIneligibleBalanceSlice('defi'),
      }),
    );

    expect(keys).toStrictEqual([]);
  });

  it('shows a partial slice with a value', () => {
    const keys = getVisibleBalanceSliceKeys(
      makeSlices({
        money: createIneligibleBalanceSlice('money'),
        tokens: makeSlice('tokens', 0),
        perps: makeSlice('perps', 25, 'partial'),
        predict: createIneligibleBalanceSlice('predict'),
        defi: createIneligibleBalanceSlice('defi'),
      }),
    );

    expect(keys).toStrictEqual(['perps']);
  });
});

describe('createIneligibleBalanceSlice', () => {
  it('returns a hidden ineligible slice with no value', () => {
    expect(createIneligibleBalanceSlice('predict')).toStrictEqual({
      key: 'predict',
      isVisible: false,
      valueFiat: 0,
      status: 'ineligible',
    });
  });
});
