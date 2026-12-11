import { BENCHMARK_PERSONA } from '../../../../shared/constants/benchmarks';
import type { Driver } from '../../webdriver/driver';
import {
  applyStartupPageSignals,
  readStartupPageSignals,
  runPageLoadBenchmark,
} from './runner';
import type { StartupMetrics } from './runner';
import type { MeasurePageResult, Metrics } from './types';

const buildMetrics = (overrides: Partial<Metrics> = {}): Metrics => ({
  navigation: [
    { load: 100, domContentLoaded: 80, domInteractive: 60, type: 'navigate' },
  ],
  paint: { 'first-paint': 50 },
  'UI Startup': 10,
  'Background Connect': 11,
  'First Render': 12,
  'Initial Actions': 13,
  'Load Scripts': 14,
  'Setup Store': 15,
  numNetworkReqs: 3,
  ...overrides,
});

const runWith = async (metrics: Metrics[]) => {
  const measurePage = async (): Promise<MeasurePageResult> => ({
    metrics,
    title: 'home',
    persona: 'standard' as MeasurePageResult['persona'],
  });
  // Two browser loads: the first is discarded as warm-up.
  return runPageLoadBenchmark(measurePage, {
    browserLoads: 2,
    pageLoads: metrics.length,
  });
};

/**
 * One page load's metrics as `driver.collectMetrics` returns them.
 *
 * @param uiStartup - The value for every interval timed from navigation start.
 */
function pageLoadMetrics(uiStartup: number): Metrics {
  return {
    navigation: [
      {
        load: uiStartup,
        domContentLoaded: uiStartup,
        domInteractive: 20,
        type: 'navigate',
      },
    ],
    paint: {},
    'UI Startup': uiStartup,
    'Background Connect': 30,
    'First Render': 2,
    'Initial Actions': 2,
    'Load Scripts': uiStartup,
    'Setup Store': 18,
    numNetworkReqs: 40,
  };
}

describe('applyStartupPageSignals', () => {
  it('adds the hero time to the page load metrics', () => {
    const metrics = applyStartupPageSignals(pageLoadMetrics(1000), {
      heroPainted: 850,
    });

    expect(metrics.heroPainted).toBe(850);
    expect(metrics['UI Startup']).toBe(1000);
  });

  it('adds no hero time when the page set no mark', () => {
    const metrics = applyStartupPageSignals(pageLoadMetrics(1000), {
      heroPainted: null,
    });

    expect(metrics).not.toHaveProperty('heroPainted');
  });
});

describe('readStartupPageSignals', () => {
  const originalGetEntriesByName = performance.getEntriesByName;
  const driver = {
    executeScript: jest.fn((script: () => unknown) => script()),
    delay: jest.fn(async () => undefined),
  } as unknown as Driver;

  afterEach(() => {
    performance.getEntriesByName = originalGetEntriesByName;
  });

  it('reads the first hero mark in the page', async () => {
    performance.getEntriesByName = jest
      .fn()
      .mockReturnValue([{ startTime: 850 }, { startTime: 1900 }]);

    await expect(readStartupPageSignals(driver)).resolves.toStrictEqual({
      heroPainted: 850,
    });
    expect(performance.getEntriesByName).toHaveBeenCalledWith(
      'mm-hero-painted',
      'mark',
    );
  });

  it('reads null when the page set no hero mark before the timeout', async () => {
    performance.getEntriesByName = jest.fn().mockReturnValue([]);

    await expect(readStartupPageSignals(driver, 300)).resolves.toStrictEqual({
      heroPainted: null,
    });
    expect(performance.getEntriesByName).toHaveBeenCalledTimes(4);
  });

  it('waits for a hero mark set after the first read', async () => {
    performance.getEntriesByName = jest
      .fn()
      .mockReturnValueOnce([])
      .mockReturnValueOnce([])
      .mockReturnValue([{ startTime: 2600 }]);

    await expect(readStartupPageSignals(driver)).resolves.toStrictEqual({
      heroPainted: 2600,
    });
    expect(performance.getEntriesByName).toHaveBeenCalledTimes(3);
  });
});

describe('runPageLoadBenchmark heroPainted', () => {
  beforeEach(() => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  /**
   * A `measurePageFn` whose nth call is browser load n.
   *
   * @param heroByBrowserLoad - `heroPainted` per page load, per browser load.
   */
  function measurePageFn(heroByBrowserLoad: (number | null)[][]) {
    let call = 0;
    return async () => {
      const heroes = heroByBrowserLoad[call];
      call += 1;
      const metrics: StartupMetrics[] = heroes.map((heroPainted) =>
        applyStartupPageSignals(pageLoadMetrics(1000), { heroPainted }),
      );
      return {
        metrics,
        title: 'measurePageStandard',
        persona: BENCHMARK_PERSONA.STANDARD,
      };
    };
  }

  it('reports heroPainted in the statistics', async () => {
    const results = await runPageLoadBenchmark(
      measurePageFn([
        [100, 100, 100],
        [800, 820, 840],
      ]),
      { browserLoads: 2, pageLoads: 3 },
    );

    expect(results.mean.heroPainted).toBe(820);
  });

  it('leaves a page load with no mark out of the statistics', async () => {
    const results = await runPageLoadBenchmark(
      measurePageFn([
        [100, 100, 100],
        [800, null, 840],
      ]),
      { browserLoads: 2, pageLoads: 3 },
    );

    expect(results.mean.heroPainted).toBe(820);
    expect(results.min.heroPainted).toBe(800);
    expect(results.max.heroPainted).toBe(840);
  });

  it('counts the page loads with no mark in missingCount, and none when every load has one', async () => {
    const missing = await runPageLoadBenchmark(
      measurePageFn([
        [100, 100, 100],
        [null, null, 840],
      ]),
      { browserLoads: 2, pageLoads: 3 },
    );
    const complete = await runPageLoadBenchmark(
      measurePageFn([
        [100, 100, 100],
        [800, 820, 840],
      ]),
      { browserLoads: 2, pageLoads: 3 },
    );

    expect(missing.missingCount?.heroPainted).toBe(2);
    expect(missing.missingCount?.uiStartup).toBe(0);
    expect(complete.missingCount?.heroPainted).toBe(0);
  });

  it('counts a load with no mark as missing when it is the only one that lacks it', async () => {
    const results = await runPageLoadBenchmark(
      measurePageFn([
        [100, 100, 100],
        [null, 820, 840],
      ]),
      { browserLoads: 2, pageLoads: 3 },
    );

    // The mean covers the two loads that painted: the count is what shows a third did not.
    expect(results.mean.heroPainted).toBe(830);
    expect(results.missingCount?.heroPainted).toBe(1);
  });

  it('counts every load as missing when none set the mark, and reports no statistics for it', async () => {
    const results = await runPageLoadBenchmark(
      measurePageFn([
        [100, 100, 100],
        [null, null, null],
      ]),
      { browserLoads: 2, pageLoads: 3 },
    );

    expect(results.missingCount?.heroPainted).toBe(3);
    expect(results.mean).not.toHaveProperty('heroPainted');
  });

  it('keeps a metric other than heroPainted that failed to read as NaN', async () => {
    const unreadable = {
      ...pageLoadMetrics(1000),
      'Load Scripts': Number.NaN,
    };
    const results = await runPageLoadBenchmark(
      async () => ({
        metrics: [pageLoadMetrics(1000), unreadable, pageLoadMetrics(1000)],
        title: 'measurePageStandard',
        persona: BENCHMARK_PERSONA.STANDARD,
      }),
      { browserLoads: 2, pageLoads: 3 },
    );

    expect(results.mean.loadScripts).toBeNaN();
    expect(results.missingCount?.loadScripts).toBe(1);
  });
});

const LONG_TASK_KEYS = [
  'longTaskCount',
  'longTaskTotalDuration',
  'longTaskMaxDuration',
  'tbt',
];

describe('runPageLoadBenchmark', () => {
  describe('long-task metrics absent from every sample', () => {
    it('omits them from every statistic instead of reporting NaN', async () => {
      const results = await runWith([buildMetrics(), buildMetrics()]);

      for (const stat of [
        results.mean,
        results.min,
        results.max,
        results.stdDev,
        results.p75,
        results.p95,
        results.trimmedCount,
        results.outliers,
      ]) {
        for (const key of LONG_TASK_KEYS) {
          expect(stat).not.toHaveProperty(key);
        }
      }
      expect(Object.values(results.mean).some(Number.isNaN)).toBe(false);
    });

    it('keeps the other metrics', async () => {
      const results = await runWith([buildMetrics(), buildMetrics()]);

      expect(results.mean.uiStartup).toBe(10);
      expect(results.mean.numNetworkReqs).toBe(3);
    });
  });

  describe('long-task metrics present', () => {
    it('reports zero as a measured value, not as absent', async () => {
      const results = await runWith([
        buildMetrics({
          longTaskCount: 0,
          longTaskTotalDuration: 0,
          longTaskMaxDuration: 0,
          tbt: 0,
        }),
        buildMetrics({
          longTaskCount: 0,
          longTaskTotalDuration: 0,
          longTaskMaxDuration: 0,
          tbt: 0,
        }),
      ]);

      for (const key of LONG_TASK_KEYS) {
        expect(results.mean[key]).toBe(0);
        expect(results.p95[key]).toBe(0);
      }
    });

    it('reports the measured values', async () => {
      const results = await runWith([
        buildMetrics({ longTaskCount: 2, tbt: 40 }),
        buildMetrics({ longTaskCount: 4, tbt: 60 }),
      ]);

      expect(results.mean.longTaskCount).toBe(3);
      expect(results.mean.tbt).toBe(50);
    });
  });
});
