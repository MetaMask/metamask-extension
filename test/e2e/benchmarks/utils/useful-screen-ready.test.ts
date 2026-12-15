import { ALL_METRICS } from './constants';
import { collectPageLoadMetricSamples } from './runner';
import type { Metrics } from './types';
import {
  readUsefulScreenReady,
  type UsefulScreen,
} from './useful-screen-ready';

const baseMetrics = {
  navigation: [],
  paint: {},
  'UI Startup': 10,
  'Background Connect': 1,
  'First Render': 2,
  'Initial Actions': 3,
  'Load Scripts': 4,
  'Setup Store': 5,
  numNetworkReqs: 3,
} satisfies Metrics;

describe('readUsefulScreenReady', () => {
  const customTraces = { 'Useful Screen Ready': 812.5, 'UI Startup': 700 };

  it('names the series after the screen that was loaded', () => {
    expect(readUsefulScreenReady('home', customTraces)).toStrictEqual({
      usefulScreenReadyHome: 812.5,
    });
    expect(readUsefulScreenReady('unlock', customTraces)).toStrictEqual({
      usefulScreenReadyUnlock: 812.5,
    });
    expect(readUsefulScreenReady('confirmation', customTraces)).toStrictEqual({
      usefulScreenReadyConfirmation: 812.5,
    });
  });

  it('yields no series, not zero, when the trace is absent', () => {
    expect(readUsefulScreenReady('home', { 'UI Startup': 700 })).toStrictEqual(
      {},
    );
    expect(readUsefulScreenReady('unlock', undefined)).toStrictEqual({});
  });

  it('keeps a measured 0 ms as a sample', () => {
    expect(
      readUsefulScreenReady('home', { 'Useful Screen Ready': 0 }),
    ).toStrictEqual({ usefulScreenReadyHome: 0 });
  });
});

describe('Useful Screen Ready series in the page-load results', () => {
  const SERIES = [
    'usefulScreenReadyHome',
    'usefulScreenReadyUnlock',
    'usefulScreenReadyConfirmation',
  ] as const;

  const CASES: {
    screen: UsefulScreen;
    series: (typeof SERIES)[number];
    durations: number[];
  }[] = [
    {
      screen: 'home',
      series: 'usefulScreenReadyHome',
      durations: [800, 810, 820],
    },
    {
      screen: 'unlock',
      series: 'usefulScreenReadyUnlock',
      durations: [700, 710, 720],
    },
    {
      screen: 'confirmation',
      series: 'usefulScreenReadyConfirmation',
      durations: [1200, 1210, 1220],
    },
  ];

  for (const { screen, series, durations } of CASES) {
    it(`reports ${screen} as its own series and no other`, () => {
      const loads: Metrics[] = durations.map((duration) => ({
        ...baseMetrics,
        ...readUsefulScreenReady(screen, { 'Useful Screen Ready': duration }),
      }));

      const { samples } = collectPageLoadMetricSamples(loads);

      expect(samples[series]).toStrictEqual(durations);
      for (const other of SERIES.filter((name) => name !== series)) {
        expect(samples).not.toHaveProperty(other);
      }
    });
  }

  it('leaves the series out when no load finished the trace', () => {
    const { samples, result } = collectPageLoadMetricSamples([
      { ...baseMetrics, ...readUsefulScreenReady('home', {}) },
    ]);

    for (const key of SERIES) {
      expect(ALL_METRICS).toHaveProperty(key);
      expect(samples).not.toHaveProperty(key);
      expect(result).not.toHaveProperty(key);
    }
  });
});
