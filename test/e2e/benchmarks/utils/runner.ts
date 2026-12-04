import get from 'lodash/get';
import { retry } from '../../../../development/lib/retry';
import type {
  BenchmarkResults,
  BenchmarkType,
  Persona,
  StatisticalResult,
  ThresholdConfig,
  MetricSample,
  MetricSamples,
  TimerStatistics,
  WebVitalsAggregated,
  WebVitalsMetrics,
  WebVitalsRun,
  WebVitalsSummary,
} from '../../../../shared/constants/benchmarks';
import { BENCHMARK_PERSONA } from '../../../../shared/constants/benchmarks';
import type { Driver } from '../../webdriver/driver';
import {
  ALL_METRICS,
  DEFAULT_NUM_BROWSER_LOADS,
  DEFAULT_NUM_PAGE_LOADS,
  WARMUP_RUNS,
} from './constants';
import {
  aggregateWebVitals,
  calcMaxResult,
  calcMeanResult,
  calcMinResult,
  calcPResult,
  calcStdDevResult,
  calculateTimerStatistics,
  checkExclusionRate,
  detectOutliersIQR,
  MAX_EXCLUSION_RATE,
  MAX_TOTAL_DURATION_MS,
  validateThresholds,
  WEB_VITALS_NUMERIC_KEYS,
} from './statistics';
import type {
  BenchmarkFunction,
  BenchmarkRunResult,
  BenchmarkSummary,
  MeasurePageResult,
  Metrics,
  UserActionMeasurement,
} from './types';
import { performanceTracker } from './performance-tracker';
import { assertNoMissingTimers } from './missing-timers';
import { beginAbSession, endAbSession, isAbPilotEnabled } from './ab-pilot';

/**
 * Promote web vitals aggregated stats into a TimerStatistics array.
 * This allows web vitals to flow through the same threshold validation
 * pipeline as traditional timers.
 *
 * @param aggregated - Aggregated web vitals from {@link aggregateWebVitals}
 */
function extractWebVitalsAsTimerStats(
  aggregated: WebVitalsAggregated,
): TimerStatistics[] {
  const stats: TimerStatistics[] = [];
  for (const key of WEB_VITALS_NUMERIC_KEYS) {
    const metric = aggregated[key];
    if (metric) {
      stats.push(metric);
    }
  }
  return stats;
}

/**
 * Run a benchmark function with retries
 * Wraps the shared retry utility to handle benchmark functions that return
 * { success: false } instead of throwing errors.
 *
 * @param benchmarkFn - The benchmark function to execute
 * @param retries - Number of retries if the benchmark fails
 */
async function runWithRetries(
  benchmarkFn: BenchmarkFunction,
  retries: number,
): Promise<BenchmarkRunResult> {
  let lastResult: BenchmarkRunResult = {
    timers: [],
    success: false,
    error: 'Unknown error',
  };

  try {
    return await retry({ retries, delay: 1000 }, async () => {
      performanceTracker.reset();

      const result = await benchmarkFn();
      lastResult = result;

      if (!result.success) {
        throw new Error(result.error ?? 'Benchmark failed');
      }
      return result;
    });
  } catch {
    return lastResult;
  }
}

/**
 * Runs `iterations` times and aggregates the runs after discarding the first
 * `warmupRuns`, all their results alike, as the startup path does.
 */
export async function runBenchmarkWithIterations(
  name: string,
  benchmarkFn: BenchmarkFunction,
  iterations: number,
  retries: number,
  thresholdConfig: ThresholdConfig,
  warmupRuns: number = 0,
): Promise<BenchmarkSummary> {
  if (warmupRuns > 0 && iterations <= warmupRuns) {
    throw new Error(
      `iterations (${iterations}) must be greater than the warm-up runs (${warmupRuns})`,
    );
  }

  const allResults: BenchmarkRunResult[] = [];
  let successfulRuns = 0;
  let failedRuns = 0;

  for (let i = 0; i < iterations; i++) {
    beginAbSession(i);
    const result = await runWithRetries(benchmarkFn, retries);
    endAbSession(i, { success: result.success });
    allResults.push(result);

    if (result.success) {
      // Generate report after each successful run (like Mocha's afterEach)
      const timerCount = performanceTracker.getTimerCount();
      if (timerCount > 0) {
        performanceTracker.generateReport(`${name} - iteration ${i + 1}`, name);
      }
    }

    if (i >= warmupRuns) {
      if (result.success) {
        successfulRuns += 1;
      } else {
        failedRuns += 1;
      }
    }
  }

  // Discard the warm-up runs, failed or not, before any statistic.
  const scoredResults = allResults.slice(warmupRuns);
  const scoredIterations = iterations - warmupRuns;

  assertNoMissingTimers(scoredResults);

  // Aggregate timer results and collect per-run web vitals
  const timerMap = new Map<string, MetricSample[]>();
  const zeroAllowedTimers = new Set<string>();
  const webVitalsRuns: WebVitalsRun[] = [];

  for (let idx = 0; idx < scoredResults.length; idx++) {
    const result = scoredResults[idx];
    if (result.success) {
      for (const timer of result.timers) {
        if (!timerMap.has(timer.id)) {
          timerMap.set(timer.id, []);
        }
        const timerSamples = timerMap.get(timer.id);
        if (timerSamples) {
          timerSamples.push({
            iteration: warmupRuns + idx,
            value: timer.value,
          });
        }
        if (timer.unit) {
          zeroAllowedTimers.add(timer.id);
        }
      }

      if (result.webVitals) {
        webVitalsRuns.push({
          ...result.webVitals,
          iteration: warmupRuns + idx,
        });
      }
    }
  }

  const timerStats: TimerStatistics[] = [];
  let excludedDueToQuality = 0;

  for (const [timerId, samples] of timerMap) {
    const durations = samples.map((sample) => sample.value);
    const stats = calculateTimerStatistics(timerId, durations, {
      iterations: samples.map((sample) => sample.iteration),
      ...(zeroAllowedTimers.has(timerId) ? { minDurationMs: 0 } : {}),
    });
    timerStats.push(stats);

    if (stats.dataQuality === 'unreliable') {
      excludedDueToQuality += 1;
    }

    // Check if too many samples were excluded for this timer
    const exclusionCheck = checkExclusionRate(
      durations.length,
      durations.length - stats.samples,
      MAX_EXCLUSION_RATE,
    );

    if (exclusionCheck.passed === false && stats.dataQuality !== 'unreliable') {
      // Mark as unreliable if too many exclusions (only if not already unreliable)
      stats.dataQuality = 'unreliable';
      excludedDueToQuality += 1;
    }
  }

  // Compute per-run total durations and derive total statistics from them
  // (min/max/percentiles are not additive across timers from different runs)
  const perRunTotals: MetricSample[] = [];
  for (let idx = 0; idx < scoredResults.length; idx++) {
    const result = scoredResults[idx];
    if (result.success && result.timers.length > 0) {
      // Exclude long task diagnostic metrics (tagged with unit) from the
      // per-run total. They represent blocking time already captured within
      // the timed steps and would double-count if summed.
      const runTotal = result.timers
        .filter((t) => !t.unit)
        .reduce((acc, t) => acc + t.value, 0);
      perRunTotals.push({ iteration: warmupRuns + idx, value: runTotal });
    }
  }
  if (perRunTotals.length > 0) {
    const totalStats = calculateTimerStatistics(
      'total',
      perRunTotals.map((sample) => sample.value),
      {
        iterations: perRunTotals.map((sample) => sample.iteration),
        maxDurationMs: MAX_TOTAL_DURATION_MS,
      },
    );
    timerStats.push(totalStats);
  }

  // Check overall run exclusion rate
  const overallExclusionCheck = checkExclusionRate(
    scoredIterations,
    failedRuns,
    MAX_EXCLUSION_RATE,
  );

  // Aggregate web vitals if any runs reported them
  let webVitalsSummary: WebVitalsSummary | undefined;
  if (webVitalsRuns.length > 0) {
    const aggregated = aggregateWebVitals(webVitalsRuns);
    webVitalsSummary = { runs: webVitalsRuns, aggregated };

    // Promote web vitals into timerStats so they flow through threshold validation
    timerStats.push(...extractWebVitalsAsTimerStats(aggregated));
  }

  const thresholdResult = validateThresholds(timerStats, thresholdConfig);
  // Extract benchmarkType from the first result (same across all iterations)
  const benchmarkType = scoredResults.find(
    (r) => r.benchmarkType,
  )?.benchmarkType;

  return {
    name,
    iterations: scoredIterations,
    successfulRuns,
    failedRuns,
    timers: timerStats,
    timestamp: new Date().toISOString(),
    excludedDueToQuality,
    exclusionRatePassed: overallExclusionCheck.passed,
    exclusionRate: overallExclusionCheck.rate,
    thresholdViolations: thresholdResult?.violations ?? [],
    thresholdsPassed: thresholdResult?.passed ?? true,
    ...(webVitalsSummary && { webVitals: webVitalsSummary }),
    benchmarkType,
    // Raw per-iteration values, which the main detector pairs by iteration.
    ...(isAbPilotEnabled() && { samples: getIterationSamples(allResults) }),
  };
}

/**
 * Each timer's value per iteration index, `null` where an iteration failed.
 * @param results - One result per iteration, in order.
 */
export function getIterationSamples(
  results: readonly BenchmarkRunResult[],
): Record<string, (number | null)[]> {
  const samples: Record<string, (number | null)[]> = {};
  results.forEach((result, index) => {
    if (!result.success) {
      return;
    }
    for (const timer of result.timers) {
      samples[timer.id] ??= Array(results.length).fill(null);
      samples[timer.id][index] = timer.value;
    }
  });
  return samples;
}

/**
 * Maps aggregated timer statistics to `BenchmarkResults` (shared with send-to-sentry and CI JSON).
 * Used by Selenium benchmarks and Playwright dapp page-load benchmarks.
 *
 * @param timers - One {@link TimerStatistics} per metric id (e.g. timer name or web vital key)
 * @param testTitle - Benchmark label written to JSON
 * @param persona - Wallet persona for this run
 * @param benchmarkType - Optional benchmark category
 * @param platform - Optional platform label
 * @param buildType - Optional build label
 * @param webVitals - Optional aggregated web vitals (from {@link BenchmarkSummary.webVitals})
 */
export function convertTimerStatisticsToBenchmarkResults(
  timers: TimerStatistics[],
  testTitle: string,
  persona: Persona = BENCHMARK_PERSONA.STANDARD,
  benchmarkType?: BenchmarkType,
  platform?: string,
  buildType?: string,
  webVitals?: WebVitalsSummary,
): BenchmarkResults {
  const mean: StatisticalResult = {};
  const min: StatisticalResult = {};
  const max: StatisticalResult = {};
  const stdDev: StatisticalResult = {};
  const p75: StatisticalResult = {};
  const p95: StatisticalResult = {};
  const trimmedCount: StatisticalResult = {};
  const outliers: StatisticalResult = {};
  const values: MetricSamples = {};

  // timers already includes promoted web vitals from runBenchmarkWithIterations
  for (const timer of timers) {
    mean[timer.id] = timer.mean;
    min[timer.id] = timer.min;
    max[timer.id] = timer.max;
    stdDev[timer.id] = timer.stdDev;
    p75[timer.id] = timer.p75;
    p95[timer.id] = timer.p95;
    if (timer.trimmedCount !== undefined) {
      trimmedCount[timer.id] = timer.trimmedCount;
    }
    outliers[timer.id] = timer.outliers;
    if (timer.values !== undefined) {
      values[timer.id] = timer.values;
    }
  }

  const hasTrimmedCounts = Object.keys(trimmedCount).length > 0;
  const hasOutliers = Object.keys(outliers).length > 0;
  const hasValues = Object.keys(values).length > 0;

  return {
    testTitle,
    persona,
    benchmarkType,
    platform,
    buildType,
    mean,
    min,
    max,
    stdDev,
    p75,
    p95,
    ...(hasTrimmedCounts && { trimmedCount }),
    ...(hasOutliers && { outliers }),
    ...(hasValues && { values }),
    ...(webVitals && { webVitals }),
  };
}

/**
 * Convert BenchmarkSummary (from runBenchmarkWithIterations) to BenchmarkResults format
 * for consistent output with send-to-sentry.ts
 *
 * @param summary
 * @param testTitle
 * @param persona
 * @param benchmarkType
 * @param platform
 * @param buildType
 */
export function convertSummaryToResults(
  summary: BenchmarkSummary,
  testTitle: string,
  persona: Persona = BENCHMARK_PERSONA.STANDARD,
  benchmarkType?: BenchmarkType,
  platform?: string,
  buildType?: string,
): BenchmarkResults {
  return convertTimerStatisticsToBenchmarkResults(
    summary.timers,
    testTitle,
    persona,
    benchmarkType,
    platform,
    buildType,
    summary.webVitals,
  );
}

/** Per-page-load metrics from a startup flow, with the series it adds. */
export type StartupMetrics = Metrics & { heroPainted?: number };

/** What the startup flows read from the page after each page load. */
export type StartupPageSignals = {
  /** `startTime` of the first `mm-hero-painted` mark; null if none was set. */
  heroPainted: number | null;
};

/**
 * Runs in the page. Kept free of closures: it is serialized and sent there.
 */
const readStartupPageSignalsInPage = (): StartupPageSignals => {
  const marks = performance.getEntriesByName('mm-hero-painted', 'mark');
  return { heroPainted: marks.length > 0 ? marks[0].startTime : null };
};

/**
 * Read the hero mark, waiting for it so a late paint counts as slow.
 * @param driver - The benchmark's driver, on the extension page.
 * @param timeoutMs - How long to wait for the mark before reading null.
 */
export async function readStartupPageSignals(
  driver: Driver,
  timeoutMs = 10000,
): Promise<StartupPageSignals> {
  const pollMs = 100;
  for (let waited = 0; ; waited += pollMs) {
    const signals = (await driver.executeScript(
      readStartupPageSignalsInPage,
    )) as StartupPageSignals;
    if (signals.heroPainted !== null || waited >= timeoutMs) {
      return signals;
    }
    await driver.delay(pollMs);
  }
}

/**
 * Fold what `readStartupPageSignals` read into one page load's metrics.
 * @param metrics - From `driver.collectMetrics()`.
 * @param signals - From `readStartupPageSignals`.
 */
export function applyStartupPageSignals(
  metrics: Metrics,
  signals: StartupPageSignals,
): StartupMetrics {
  return {
    ...metrics,
    ...(signals.heroPainted !== null && { heroPainted: signals.heroPainted }),
  };
}

/**
 * Samples of every `ALL_METRICS` key; a key no result defines is left out.
 *
 * `values` keeps what `result` cannot: `result` is filtered and sorted, so
 * neither the discarded samples nor their order survives it. Its `iteration`
 * numbering matches `WebVitalsRun`'s: warm-up sessions are dropped, and the
 * remainder keep their original index, so `firstIteration` is the number of
 * results dropped ahead of `measuredResults`.
 *
 * @param measuredResults - Page-load metrics after the warm-up sessions
 * @param firstIteration - Original index of the first measured result
 */
export function collectPageLoadMetricSamples(
  measuredResults: Metrics[],
  firstIteration = 0,
): {
  result: Record<string, number[]>;
  samples: Record<string, number[]>;
  trimmedCounts: StatisticalResult;
  missingCounts: StatisticalResult;
  values: MetricSamples;
} {
  const result: Record<string, number[]> = {};
  const samples: Record<string, number[]> = {};
  const trimmedCounts: StatisticalResult = {};
  const missingCounts: StatisticalResult = {};
  const values: MetricSamples = {};
  for (const [key, tracePath] of Object.entries(ALL_METRICS)) {
    const rawSamples = measuredResults.map((m) => get(m, tracePath) as number);
    // Counted before a key no result defines is skipped, so that a hero mark no
    // page load set still shows as every load missing it.
    missingCounts[key] = rawSamples.filter(
      (value) => !Number.isFinite(value),
    ).length;
    if (rawSamples.every((sample) => sample === undefined)) {
      continue;
    }
    samples[key] = rawSamples;
    // A page load that set no hero mark has no `heroPainted` value: it stays in
    // `values` and in `missingCount`, and is left out of the statistics. Any other
    // metric that failed to read stays in them as NaN.
    const { filtered, outlierCount } = detectOutliersIQR(
      key === 'heroPainted'
        ? rawSamples.filter((value) => Number.isFinite(value))
        : rawSamples,
    );
    result[key] = [...filtered].sort((a, b) => a - b);
    trimmedCounts[key] = outlierCount;
    values[key] = rawSamples.map((value, index) => ({
      iteration: firstIteration + index,
      value,
    }));
  }
  return { result, samples, trimmedCounts, missingCounts, values };
}

/**
 * Run the dApp page-load benchmark and aggregate results.
 *
 * Uses IQR-only outlier trimming (`trimmedCount`). Z-score is intentionally
 * excluded for two reasons:
 *
 * 1. Serial correlation: page loads run serially within each browser session
 * (shared JIT cache, extension state). A slow startup elevates all `pageLoads`
 * measurements in a session as a correlated cluster. Z-score assumes i.i.d.
 * samples and would flag the cluster as outliers even when the elevation has a
 * real underlying cause. IQR is rank-based and distribution-free, making it
 * robust to correlated samples.
 *
 * 2. Multimodal distributions: `longTask*`, `tbt`, and `numNetworkReqs` are
 * zero or near-zero most runs with occasional real spikes. Z-score would flag
 * those spikes as noise, removing genuine signal.
 *
 * `calculateTimerStatistics` (iteration-based benchmarks) applies both IQR and
 * z-score because each run is an independent browser session.
 *
 * @param measurePageFn - Function that drives one browser session and returns metrics
 * @param options - Benchmark configuration
 * @param options.browserLoads - Number of full browser sessions to run
 * @param options.pageLoads - Number of page loads per browser session
 * @param options.retries - Number of retries per browser session on failure
 * @param options.platform - Optional platform label written to results
 * @param options.buildType - Optional build label written to results
 */
export async function runPageLoadBenchmark(
  measurePageFn: (
    pageName: string,
    pageLoads: number,
  ) => Promise<MeasurePageResult>,
  options: {
    browserLoads?: number;
    pageLoads?: number;
    retries?: number;
    platform?: string;
    buildType?: string;
  },
): Promise<BenchmarkResults> {
  const {
    browserLoads = DEFAULT_NUM_BROWSER_LOADS,
    pageLoads = DEFAULT_NUM_PAGE_LOADS,
    retries = 0,
    platform,
    buildType,
  } = options;

  if (browserLoads <= WARMUP_RUNS) {
    throw new Error(
      `browserLoads (${browserLoads}) must be greater than WARMUP_RUNS (${WARMUP_RUNS})`,
    );
  }

  const pageName = 'home';
  let runResults: Metrics[] = [];
  let allWebVitalsRuns: WebVitalsRun[] = [];
  let testTitle = '';
  let resultPersona: Persona = BENCHMARK_PERSONA.STANDARD;

  for (let i = 0; i < browserLoads; i += 1) {
    console.log('Starting browser load', i + 1, 'of', browserLoads);
    beginAbSession(i);
    const { metrics, title, persona, webVitalsRuns } = await retry(
      { retries },
      () => measurePageFn(pageName, pageLoads),
    );
    endAbSession(i, { success: true, pageLoads: metrics.length });
    runResults = runResults.concat(metrics);
    if (webVitalsRuns) {
      const indexed = webVitalsRuns.map((wv: WebVitalsMetrics, j: number) => ({
        ...wv,
        iteration: i * pageLoads + j,
      }));
      allWebVitalsRuns = allWebVitalsRuns.concat(indexed);
    }
    testTitle = title;
    resultPersona = persona;
  }

  // Discard the first WARMUP_RUNS browser-load sessions before computing stats.
  // Each session contributes exactly pageLoads metric objects to runResults.
  // The A/B pilot keeps every session; its analysis decides what to drop.
  const warmupSize = isAbPilotEnabled() ? 0 : WARMUP_RUNS * pageLoads;
  const measuredResults = runResults.slice(warmupSize);
  // Web vitals entries are sparse (collection can fail silently), so filter by
  // iteration index rather than slicing by position to avoid off-by-N errors.
  const measuredWebVitalsRuns = allWebVitalsRuns.filter(
    (wv) => wv.iteration >= warmupSize,
  );

  if (measuredResults.some((result) => result.navigation.length > 1)) {
    throw new Error(`Multiple navigations not supported`);
  }
  const firstNonNavigate = measuredResults.find(
    (result) => result.navigation[0].type !== 'navigate',
  );
  if (firstNonNavigate !== undefined) {
    throw new Error(
      `Navigation type ${firstNonNavigate.navigation[0].type} not supported`,
    );
  }

  const { result, samples, trimmedCounts, missingCounts, values } =
    collectPageLoadMetricSamples(measuredResults, warmupSize);

  let webVitals: WebVitalsSummary | undefined;
  if (measuredWebVitalsRuns.length > 0) {
    webVitals = {
      runs: measuredWebVitalsRuns,
      aggregated: aggregateWebVitals(measuredWebVitalsRuns),
    };
  }

  const mean = calcMeanResult(result);
  const min = calcMinResult(result);
  const max = calcMaxResult(result);
  const stdDevResult = calcStdDevResult(result);
  const p75 = calcPResult(result, 75);
  const p95 = calcPResult(result, 95);

  // Promote web vitals aggregated stats into the top-level maps
  if (webVitals?.aggregated) {
    for (const wv of extractWebVitalsAsTimerStats(webVitals.aggregated)) {
      mean[wv.id] = wv.mean;
      min[wv.id] = wv.min;
      max[wv.id] = wv.max;
      stdDevResult[wv.id] = wv.stdDev;
      p75[wv.id] = wv.p75;
      p95[wv.id] = wv.p95;
    }
  }

  return {
    testTitle,
    persona: resultPersona,
    platform,
    buildType,
    mean,
    min,
    max,
    stdDev: stdDevResult,
    p75,
    p95,
    trimmedCount: trimmedCounts,
    outliers: { ...trimmedCounts },
    missingCount: missingCounts,
    values,
    // Raw per-load values, which the main detector scores per job.
    ...(isAbPilotEnabled() && { samples }),
    ...(webVitals && { webVitals }),
  };
}

export async function runUserActionBenchmark(
  measureFn: () => Promise<UserActionMeasurement>,
  benchmarkType?: BenchmarkType,
): Promise<BenchmarkRunResult> {
  try {
    const { timers, webVitals, expectedTimers } = await measureFn();
    return { timers, webVitals, expectedTimers, success: true, benchmarkType };
  } catch (error) {
    return {
      timers: [],
      success: false,
      error: error instanceof Error ? error.message : String(error),
      benchmarkType,
    };
  }
}
