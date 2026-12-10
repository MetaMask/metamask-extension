import { buildBalanceBreakdown } from './build-balance-breakdown';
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

function makeIneligibleSlice(key: BalanceSliceKey): BalanceSlice {
  return makeSlice(key, 0, 'ineligible', { isVisible: false });
}

function makeSlices(
  overrides: Partial<Record<BalanceSliceKey, BalanceSlice>> = {},
): Record<BalanceSliceKey, BalanceSlice> {
  return {
    tokens: makeSlice('tokens', 50_000),
    money: makeSlice('money', 0),
    perps: makeSlice('perps', 30_000),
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

    expect(hero.totalFiat).toBe(80_000);
    expect(hero.isPartiallyLoaded).toBe(false);
  });

  it('includes a reported subtotal without marking it as complete or still loading', () => {
    const { hero } = build({ perps: makeSlice('perps', 1500, 'partial') });

    expect(hero).toMatchObject({
      totalFiat: 51_500,
      status: 'partial',
      isPartiallyLoaded: false,
    });
  });

  it('computes percentOfTotal for each slice', () => {
    const { slices } = build();

    expect(slices.tokens.percentOfTotal).toBeCloseTo(50_000 / 80_000);
  });

  it('excludes debt from the allocation denominator', () => {
    const { hero, slices } = build({
      tokens: makeSlice('tokens', 100),
      perps: makeSlice('perps', 0),
      money: makeSlice('money', -25),
    });

    expect(hero.totalFiat).toBe(75);
    expect(slices.tokens.percentOfTotal).toBe(1);
    expect(slices.money.percentOfTotal).toBe(0);
  });

  it('excludes ineligible slices from total', () => {
    const { hero } = build({
      perps: makeSlice('perps', 30_000, 'ineligible'),
    });

    expect(hero.totalFiat).toBe(50_000);
  });

  it('aggregates only ready values', () => {
    const { hero, slices } = build({
      perps: makeSlice('perps', 30_000, 'loading'),
    });

    expect(hero.totalFiat).toBe(50_000);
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
    expect(hero.totalFiat).toBe(50_000);
  });

  it('keeps a zero-value hero loading while an eligible slice is unresolved', () => {
    const { hero } = build({
      tokens: makeSlice('tokens', 0),
      money: makeSlice('money', 0, 'ineligible'),
      perps: makeSlice('perps', 0, 'loading'),
    });

    expect(hero.totalFiat).toBe(0);
    expect(hero.status).toBe('loading');
  });

  it('hero status is loading when all eligible slices are loading', () => {
    const { hero } = build({
      tokens: makeSlice('tokens', 0, 'loading'),
      money: makeSlice('money', 0, 'loading'),
      perps: makeSlice('perps', 0, 'loading'),
    });

    expect(hero.status).toBe('loading');
  });

  it('hero status is error when no slice has a value and one errored', () => {
    const { hero } = build({
      tokens: makeSlice('tokens', 0, 'error'),
      money: makeIneligibleSlice('money'),
      perps: makeIneligibleSlice('perps'),
    });

    expect(hero.status).toBe('error');
    expect(hero.hasErroredSlice).toBe(false);
  });

  it('hero status is ineligible when every slice is ineligible', () => {
    const { hero } = build({
      tokens: makeIneligibleSlice('tokens'),
      money: makeIneligibleSlice('money'),
      perps: makeIneligibleSlice('perps'),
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
    expect(hero.delta?.percent).toBeCloseTo(600 / (80_000 - 600));
  });

  it('does not mix perps session PnL into the 24h delta when the baseline is missing', () => {
    const { hero } = build({
      tokens: makeSlice('tokens', 50_000, 'ready', {
        delta: { amount: 100, percent: 0.002 },
      }),
      perps: makeSlice('perps', 30_000, 'ready', { value1dAgoFiat: 0 }),
    });

    expect(hero.delta?.amount).toBe(100);
    expect(hero.delta?.percent).toBeCloseTo(100 / (80_000 - 100));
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

  for (const status of ['loading', 'error'] as const) {
    it(`excludes the token delta when the tokens slice is ${status}`, () => {
      const { hero } = build({
        tokens: makeSlice('tokens', 0, status, {
          delta: { amount: 100, percent: 0.002 },
        }),
        perps: makeIneligibleSlice('perps'),
      });

      expect(hero.delta).toBeUndefined();
    });
  }

  it('excludes the token delta from a loading tokens slice while keeping perps change', () => {
    const { hero } = build({
      tokens: makeSlice('tokens', 0, 'loading', {
        delta: { amount: 100 },
      }),
      perps: makeSlice('perps', 30_000, 'ready', { value1dAgoFiat: 29_500 }),
    });

    expect(hero.delta?.amount).toBeCloseTo(500);
  });
});
