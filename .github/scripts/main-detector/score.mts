/**
 * Scores paired base/head benchmark jobs for the main-commit performance
 * detector. Each job runs the base and head build in alternating sessions on
 * one runner, so a job gives one shift of head over base per metric, as a log
 * ratio and in ms. A batch is several jobs; a suspicious batch is confirmed by
 * a second, independent one.
 */
import {
  mean,
  summarizeJobShifts,
  type JobShift,
  type MsShiftSummary as ShiftSummary,
} from './stats.mts';

export type Browser = 'chrome' | 'firefox';
export const BROWSERS = ['chrome', 'firefox'] as const;

// Benchmark presets the detector measures, scores and reports.
export const PRESETS = [
  'startupStandardHome',
  'startupPowerUserHome',
  'startupUsefulScreenReadyHome',
  'startupUsefulScreenReadyUnlock',
  'startupUsefulScreenReadyConfirmation',
] as const;
export type Preset = (typeof PRESETS)[number];

// Metrics that can raise a ping, per preset. A Useful Screen Ready preset
// measures one series, named after its screen.
export const VERDICT_METRICS: Record<Preset, readonly string[]> = {
  startupStandardHome: ['uiStartup', 'load'],
  startupPowerUserHome: ['uiStartup', 'load'],
  startupUsefulScreenReadyHome: ['usefulScreenReadyHome'],
  startupUsefulScreenReadyUnlock: ['usefulScreenReadyUnlock'],
  startupUsefulScreenReadyConfirmation: ['usefulScreenReadyConfirmation'],
};
// Metrics reported to explain a ping; they never raise one.
export const BREAKDOWN_METRICS = [
  'loadScripts',
  'setupStore',
  'firstReactRender',
  'longTaskTotalDuration',
] as const;

// Smallest shift, in ms, that can raise a ping, and the shift from which a
// ping is loud, for one series.
export type SeriesFloor = { floorMs: number; loudMs: number };

type BrowserFloors = Record<Browser, Record<string, SeriesFloor>>;

export type DetectorConfig = {
  // Per preset, browser and verdict metric. A metric with no entry never raises a ping.
  floors: Record<Preset, BrowserFloors>;
  // Fewest usable jobs for a batch to count as measured.
  minJobs: number;
  // Leading browser sessions dropped as warm-up.
  skipSessions: number;
};

// Floors are in ms: noise has a part that does not scale with the series, so a
// percentage is meaningless on a short one. README.md says how they were set.
const STANDARD_HOME_FLOORS = {
  chrome: {
    load: { floorMs: 13.5, loudMs: 45.1 },
    uiStartup: { floorMs: 16.1, loudMs: 53.7 },
  },
  firefox: {
    load: { floorMs: 34.9, loudMs: 87.2 },
    uiStartup: { floorMs: 41.5, loudMs: 103.8 },
  },
} as const satisfies BrowserFloors;

// Two frames at 60 Hz, the least δ_block ADR 0072 gives a time-valued series;
// loud at twice that, the regression its stage 4 injects.
const USEFUL_SCREEN_READY_FLOOR = {
  floorMs: 33,
  loudMs: 66,
} as const satisfies SeriesFloor;

export const DEFAULT_CONFIG: DetectorConfig = {
  floors: {
    startupStandardHome: STANDARD_HOME_FLOORS,
    // Not calibrated on its own: 68 of 68 unthrottled A/A runs of power user on
    // the standard-home floors raised no ping, and 7 of 7 runs with 147 ms
    // injected were loud. Replace this with its own numbers once its A/A runs
    // show a different noise.
    startupPowerUserHome: STANDARD_HOME_FLOORS,
    startupUsefulScreenReadyHome: {
      chrome: { usefulScreenReadyHome: USEFUL_SCREEN_READY_FLOOR },
      firefox: { usefulScreenReadyHome: USEFUL_SCREEN_READY_FLOOR },
    },
    startupUsefulScreenReadyUnlock: {
      chrome: { usefulScreenReadyUnlock: USEFUL_SCREEN_READY_FLOOR },
      firefox: { usefulScreenReadyUnlock: USEFUL_SCREEN_READY_FLOOR },
    },
    startupUsefulScreenReadyConfirmation: {
      chrome: { usefulScreenReadyConfirmation: USEFUL_SCREEN_READY_FLOOR },
      firefox: { usefulScreenReadyConfirmation: USEFUL_SCREEN_READY_FLOOR },
    },
  },
  minJobs: 4,
  skipSessions: 2,
};

export type AbSession = {
  index: number;
  build: 'A' | 'B';
  success?: boolean;
  pageLoads?: number;
};

export type JobResult = {
  sessions: AbSession[];
  samples: Record<string, number[]>;
};

const MIN_SESSIONS = 10;

/**
 * @param job - One benchmark job's session records and flattened page-load samples.
 * @param metrics - Metric names to score.
 * @param skipSessions - Leading sessions to drop as warm-up.
 * @returns The shift of head (B) over base (A) per metric, as a log ratio and in ms of the difference of the means, or undefined when the job is unusable.
 */
export function jobShifts(
  job: JobResult,
  metrics: readonly string[],
  skipSessions: number,
): Record<string, JobShift> | undefined {
  const { sessions, samples } = job;
  if (
    sessions.length < MIN_SESSIONS ||
    sessions.some((session) => !session.success)
  ) {
    return undefined;
  }
  const shifts: Record<string, JobShift> = {};
  for (const metric of metrics) {
    const values = samples[metric];
    if (!values) {
      continue;
    }
    const base: number[] = [];
    const head: number[] = [];
    let position = 0;
    for (const session of sessions) {
      // A missing sample is null in the JSON and must not count as 0.
      const loads = values
        .slice(position, position + (session.pageLoads ?? 0))
        .filter((value) => Number.isFinite(value));
      position += session.pageLoads ?? 0;
      if (session.index >= skipSessions && loads.length > 0) {
        (session.build === 'A' ? base : head).push(mean(loads));
      }
    }
    if (base.length === 0 || head.length === 0) {
      continue;
    }
    const logRatio = Math.log(mean(head) / mean(base));
    if (Number.isFinite(logRatio)) {
      shifts[metric] = { logRatio, ms: mean(head) - mean(base) };
    }
  }
  return shifts;
}

export type Level = 'none' | 'quiet' | 'loud';
export type Direction = 'slower' | 'faster';
export type Verdict = { level: Level; direction?: Direction };

/**
 * A shift counts when it reaches the floor, in ms, and its one-sided 95% bound
 * in ms stays on the same side of zero.
 *
 * @param summary - Shift of one metric over a set of jobs.
 * @param floor - The series' floor and loud threshold, in ms.
 */
export function classify(summary: ShiftSummary, floor: SeriesFloor): Verdict {
  const slower = summary.shiftMs >= floor.floorMs && summary.lowerMs > 0;
  const faster = summary.shiftMs <= -floor.floorMs && summary.upperMs < 0;
  if (!slower && !faster) {
    return { level: 'none' };
  }
  return {
    level: Math.abs(summary.shiftMs) >= floor.loudMs ? 'loud' : 'quiet',
    direction: slower ? 'slower' : 'faster',
  };
}

export type MetricScore = { summary?: ShiftSummary; verdict: Verdict };

export type BatchScore = {
  jobsTotal: number;
  jobsUsable: number;
  measurable: boolean;
  shifts: Record<string, JobShift[]>;
  metrics: Record<string, MetricScore>;
};

export function scoreBatch(
  preset: Preset,
  browser: Browser,
  jobs: JobResult[],
  config: DetectorConfig,
): BatchScore {
  const names = [...VERDICT_METRICS[preset], ...BREAKDOWN_METRICS];
  const shifts: Record<string, JobShift[]> = {};
  let jobsUsable = 0;
  for (const job of jobs) {
    const jobResult = jobShifts(job, names, config.skipSessions);
    // A job with no shift for a verdict metric (empty or renamed samples) cannot show a change.
    if (
      !jobResult ||
      VERDICT_METRICS[preset].some((metric) => jobResult[metric] === undefined)
    ) {
      continue;
    }
    jobsUsable += 1;
    for (const [metric, shift] of Object.entries(jobResult)) {
      (shifts[metric] ??= []).push(shift);
    }
  }
  const metrics: Record<string, MetricScore> = {};
  for (const metric of names) {
    const summary = summarizeJobShifts(shifts[metric] ?? []);
    metrics[metric] = {
      summary,
      // Breakdown metrics have no floor and never raise a ping.
      verdict:
        summary && config.floors[preset][browser][metric]
          ? classify(summary, config.floors[preset][browser][metric])
          : { level: 'none' },
    };
  }
  return {
    jobsTotal: jobs.length,
    jobsUsable,
    measurable: jobsUsable >= config.minJobs,
    shifts,
    metrics,
  };
}

// One preset's batch, per browser.
export type BatchScores = Record<Browser, BatchScore>;
// A batch of every preset, or of the one preset a dispatch chose to measure.
export type BatchResults = Record<Preset, BatchScores>;

/**
 * @param results - A scored batch.
 * @returns The presets the batch holds, in PRESETS order. Every preset, unless
 * a dispatch measured only one (the `preset` input of main-detector.yml).
 */
export function measuredPresets(results: BatchResults): Preset[] {
  return PRESETS.filter((preset) => results[preset] !== undefined);
}

// Verdict metrics that crossed a threshold in one batch.
function suspiciousMetrics(preset: Preset, score: BatchScore) {
  return VERDICT_METRICS[preset].filter(
    (metric) => score.metrics[metric].verdict.level !== 'none',
  );
}

/**
 * @param first - Scores of the first batch.
 * @returns Whether any preset, browser and metric is suspicious enough to need a second batch.
 */
export function needsConfirmation(first: BatchResults): boolean {
  return measuredPresets(first).some((preset) =>
    BROWSERS.some(
      (browser) =>
        first[preset][browser].measurable &&
        suspiciousMetrics(preset, first[preset][browser]).length > 0,
    ),
  );
}

export type Finding = {
  preset: Preset;
  browser: Browser;
  metric: string;
  direction: Direction;
  level: Exclude<Level, 'none'>;
  first: ShiftSummary;
  second: ShiftSummary;
  pooled: ShiftSummary;
};

export type Unmeasured = { preset: Preset; browser: Browser };

export type Decision = {
  // The highest level of any finding, in any preset.
  ping: Level;
  findings: Finding[];
  // Presets and browsers whose first batch, or its needed confirmation, could not be measured.
  unmeasured: Unmeasured[];
};

/**
 * A finding is confirmed when the pooled jobs of both batches pass the rule
 * and the first batch and the second batch each pass it alone, in the same
 * direction as the pooled result. Each preset is judged on its own.
 *
 * @param first - Scores of the first batch.
 * @param second - Scores of the confirmation batch, absent when none was run.
 * @param config - Floors and limits.
 */
export function decide(
  first: BatchResults,
  second: BatchResults | undefined,
  config: DetectorConfig,
): Decision {
  const findings: Finding[] = [];
  const unmeasured: Unmeasured[] = [];
  for (const preset of measuredPresets(first)) {
    for (const browser of BROWSERS) {
      const firstScore = first[preset][browser];
      if (!firstScore.measurable) {
        unmeasured.push({ preset, browser });
        continue;
      }
      const suspicious = suspiciousMetrics(preset, firstScore);
      if (suspicious.length === 0) {
        continue;
      }
      const secondScore = second?.[preset][browser];
      if (!secondScore?.measurable) {
        unmeasured.push({ preset, browser });
        continue;
      }
      for (const metric of suspicious) {
        const firstSummary = firstScore.metrics[metric].summary;
        const secondSummary = secondScore.metrics[metric].summary;
        const pooled = summarizeJobShifts([
          ...firstScore.shifts[metric],
          ...(secondScore.shifts[metric] ?? []),
        ]);
        if (!firstSummary || !secondSummary || !pooled) {
          unmeasured.push({ preset, browser });
          break;
        }
        const floor = config.floors[preset][browser][metric];
        const verdict = classify(pooled, floor);
        const sameWay =
          firstScore.metrics[metric].verdict.direction === verdict.direction &&
          classify(secondSummary, floor).direction === verdict.direction;
        if (verdict.level !== 'none' && verdict.direction && sameWay) {
          findings.push({
            preset,
            browser,
            metric,
            direction: verdict.direction,
            level: verdict.level,
            first: firstSummary,
            second: secondSummary,
            pooled,
          });
        }
      }
    }
  }
  let ping: Level = 'none';
  if (findings.some((finding) => finding.level === 'loud')) {
    ping = 'loud';
  } else if (findings.length > 0) {
    ping = 'quiet';
  }
  return { ping, findings, unmeasured };
}
