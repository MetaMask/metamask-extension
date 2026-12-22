import {
  DEFAULT_CONFIG,
  classify,
  decide,
  jobShifts,
  measuredPresets,
  needsConfirmation,
  scoreBatch,
  type BatchResults,
  type JobResult,
} from './score.mts';
import { renderSummary } from './report.mts';
import { summarizeJobShifts, summarizeShifts, tCritical95 } from './stats.mts';

// Ten sessions, alternating A and B, two page loads each. The first two sessions
// are warm-up and slower. `headFactor` scales the head (B) values.
function makeJob(headFactor: number, jitter = 0, success = true): JobResult {
  const sessions = Array.from({ length: 10 }, (_, index) => ({
    index,
    build: index % 2 === 0 ? ('A' as const) : ('B' as const),
    success,
    pageLoads: 2,
  }));
  const values = sessions.flatMap((session) => {
    const level = (session.index < 2 ? 1500 : 1000) + jitter;
    const value = session.build === 'B' ? level * headFactor : level;
    return [value, value];
  });
  return { sessions, samples: { uiStartup: values, load: values } };
}

// A job that follows an A/B sequence such as the harness runs, with the head (B)
// slower by headFactor. The first two sessions are warm-up and slower.
function makeSequencedJob(sequence: string, headFactor: number): JobResult {
  const sessions = [...sequence].map((letter, index) => ({
    index,
    build: letter as 'A' | 'B',
    success: true,
    pageLoads: 1,
  }));
  const values = sessions.map((session) => {
    const level = session.index < 2 ? 1500 : 1000;
    return session.build === 'B' ? level * headFactor : level;
  });
  return { sessions, samples: { uiStartup: values, load: values } };
}

function makeJobs(factors: number[]): JobResult[] {
  return factors.map((factor) => makeJob(factor));
}

// The same job for a Useful Screen Ready preset, whose one verdict series is
// named after its screen.
function makeScreenJob(metric: string, headFactor: number): JobResult {
  const { sessions, samples } = makeJob(headFactor);
  return { sessions, samples: { [metric]: samples.load } };
}

const SCREEN_METRICS = {
  startupUsefulScreenReadyHome: 'usefulScreenReadyHome',
  startupUsefulScreenReadyUnlock: 'usefulScreenReadyUnlock',
  startupUsefulScreenReadyConfirmation: 'usefulScreenReadyConfirmation',
} as const;
type ScreenPreset = keyof typeof SCREEN_METRICS;

// One Useful Screen Ready preset scored from jobs whose head runs `headFactor` times the base.
const screenScores = (
  preset: ScreenPreset,
  factors: number[],
): BatchResults[ScreenPreset] => {
  const jobs = factors.map((factor) =>
    makeScreenJob(SCREEN_METRICS[preset], factor),
  );
  return {
    chrome: scoreBatch(preset, 'chrome', jobs, DEFAULT_CONFIG),
    firefox: scoreBatch(preset, 'firefox', jobs, DEFAULT_CONFIG),
  };
};

// The Useful Screen Ready presets of an unchanged build.
const unchangedScreens = () => ({
  startupUsefulScreenReadyHome: screenScores(
    'startupUsefulScreenReadyHome',
    [1, 1, 1, 1, 1],
  ),
  startupUsefulScreenReadyUnlock: screenScores(
    'startupUsefulScreenReadyUnlock',
    [1, 1, 1, 1, 1],
  ),
  startupUsefulScreenReadyConfirmation: screenScores(
    'startupUsefulScreenReadyConfirmation',
    [1, 1, 1, 1, 1],
  ),
});

// Standard home takes the two browsers' jobs, power-user home an unchanged
// build unless given its own.
const scores = (
  chrome: JobResult[],
  firefox = makeJobs([1, 1, 1, 1, 1]),
  powerUser: { chrome?: JobResult[]; firefox?: JobResult[] } = {},
): BatchResults => ({
  startupStandardHome: {
    chrome: scoreBatch('startupStandardHome', 'chrome', chrome, DEFAULT_CONFIG),
    firefox: scoreBatch(
      'startupStandardHome',
      'firefox',
      firefox,
      DEFAULT_CONFIG,
    ),
  },
  startupPowerUserHome: {
    chrome: scoreBatch(
      'startupPowerUserHome',
      'chrome',
      powerUser.chrome ?? makeJobs([1, 1, 1, 1, 1]),
      DEFAULT_CONFIG,
    ),
    firefox: scoreBatch(
      'startupPowerUserHome',
      'firefox',
      powerUser.firefox ?? makeJobs([1, 1, 1, 1, 1]),
      DEFAULT_CONFIG,
    ),
  },
  ...unchangedScreens(),
});

describe('stats', () => {
  it('uses the one-sided 95% t value and falls back to the normal one', () => {
    expect(tCritical95(4)).toBe(2.132);
    expect(tCritical95(500)).toBe(1.645);
  });

  it('returns nothing for fewer than two jobs', () => {
    expect(summarizeShifts([0.01])).toBeUndefined();
  });

  it('summarizes equal shifts without spread', () => {
    const summary = summarizeShifts([Math.log(1.02), Math.log(1.02)]);
    expect(summary?.shiftPct).toBeCloseTo(2, 5);
    expect(summary?.lowerPct).toBeCloseTo(2, 5);
    expect(summary?.sdPct).toBeCloseTo(0, 5);
  });

  it('summarizes the shifts in ms beside the percent ones', () => {
    const shifts = [10, 12, 14].map((ms) => ({
      logRatio: Math.log(1 + ms / 1000),
      ms,
    }));
    const summary = summarizeJobShifts(shifts);
    expect(summary?.shiftMs).toBeCloseTo(12, 10);
    expect(summary?.lowerMs).toBeCloseTo(12 - (2.92 * 2) / Math.sqrt(3), 10);
    expect(summary?.upperMs).toBeCloseTo(12 + (2.92 * 2) / Math.sqrt(3), 10);
    expect(summary?.shiftPct).toBeCloseTo(1.2, 1);
  });

  it('returns no ms summary for fewer than two jobs', () => {
    expect(summarizeJobShifts([{ logRatio: 0.01, ms: 10 }])).toBeUndefined();
  });
});

describe('jobShifts', () => {
  it('drops warm-up sessions and compares head with base', () => {
    const shifts = jobShifts(makeJob(1.03), ['uiStartup'], 2);
    expect(shifts?.uiStartup.logRatio).toBeCloseTo(Math.log(1.03), 10);
  });

  it('measures the shift in ms as head mean less base mean', () => {
    // Base sessions run at 1000 ms after warm-up, head at 1030 ms.
    const shifts = jobShifts(makeJob(1.03), ['uiStartup'], 2);
    expect(shifts?.uiStartup.ms).toBeCloseTo(30, 8);
  });

  it('rejects a job with a failed session', () => {
    expect(jobShifts(makeJob(1, 0, false), ['uiStartup'], 2)).toBeUndefined();
  });

  it('rejects a job with too few sessions', () => {
    const job = makeJob(1);
    job.sessions = job.sessions.slice(0, 6);
    expect(jobShifts(job, ['uiStartup'], 2)).toBeUndefined();
  });

  it('ignores a missing sample instead of counting it as zero', () => {
    const job = makeJob(1.03);
    (job.samples.uiStartup as (number | null)[])[6] = null;
    const shifts = jobShifts(job, ['uiStartup'], 2);
    expect(shifts?.uiStartup.logRatio).toBeCloseTo(Math.log(1.03), 10);
  });

  it('scores a flipped job, where the head runs first, like a normal one', () => {
    const sequence = 'ABBABAABAB';
    const flipped = [...sequence]
      .map((letter) => (letter === 'A' ? 'B' : 'A'))
      .join('');
    for (const order of [sequence, flipped]) {
      const shifts = jobShifts(makeSequencedJob(order, 1.03), ['uiStartup'], 2);
      expect(shifts?.uiStartup.logRatio).toBeCloseTo(Math.log(1.03), 10);
    }
  });

  it('attributes each session to its recorded build, not to its position', () => {
    // Every even index is the head here, the opposite of makeJob.
    const job = makeSequencedJob('BABABABABA', 1.03);
    expect(jobShifts(job, ['uiStartup'], 2)?.uiStartup.logRatio).toBeCloseTo(
      Math.log(1.03),
      10,
    );
  });

  it('skips metrics a build does not record', () => {
    expect(jobShifts(makeJob(1), ['firstReactRender'], 2)).toStrictEqual({});
  });
});

describe('classify', () => {
  // The percent fields are left at an unrelated value: the verdict is in ms.
  const summary = (shiftMs: number, lowerMs: number, upperMs: number) => ({
    jobs: 5,
    shiftPct: 0,
    lowerPct: 0,
    upperPct: 0,
    sdPct: 1,
    shiftMs,
    lowerMs,
    upperMs,
  });

  const floor = DEFAULT_CONFIG.floors.startupStandardHome.chrome.load;

  it('is quiet at the floor with a positive lower bound', () => {
    expect(classify(summary(14, 4, 24), floor)).toStrictEqual({
      level: 'quiet',
      direction: 'slower',
    });
  });

  it('needs the lower bound above zero', () => {
    expect(classify(summary(14, -1, 29), floor).level).toBe('none');
  });

  it('needs the shift to reach the floor', () => {
    expect(classify(summary(13, 8, 18), floor).level).toBe('none');
  });

  it('is loud from the loud threshold, in either direction', () => {
    expect(classify(summary(46, 36, 56), floor).level).toBe('loud');
    expect(classify(summary(-46, -56, -36), floor)).toStrictEqual({
      level: 'loud',
      direction: 'faster',
    });
  });

  it('reports a speed-up whose upper bound stays below zero', () => {
    expect(classify(summary(-20, -30, -10), floor).direction).toBe('faster');
  });

  it('keeps a short series from pinging on a within-noise change', () => {
    // A series of about 30 ms with 3 ms of noise in a batch mean: a 4 ms
    // wobble is 13%, yet below an 8 ms floor, while 1.5% of 30 ms is 0.45 ms.
    const shortSeries = { floorMs: 8, loudMs: 15 };
    expect(classify(summary(4, 1, 7), shortSeries).level).toBe('none');
    expect(classify(summary(9, 5, 13), shortSeries).level).toBe('quiet');
    expect(classify(summary(16, 12, 20), shortSeries).level).toBe('loud');
  });

  it('decides on ms, not on percent', () => {
    // 20% of a short series is 4 ms, and 1% of a long one is 12 ms.
    const shortSeries = { floorMs: 8, loudMs: 15 };
    const percentHigh = { ...summary(4, 1, 7), shiftPct: 20 };
    const percentLow = { ...summary(12, 6, 18), shiftPct: 1 };
    expect(classify(percentHigh, shortSeries).level).toBe('none');
    expect(classify(percentLow, shortSeries).level).toBe('quiet');
  });
});

describe('detector decisions', () => {
  const same = [1, 1.001, 0.999, 1, 1.002];

  it('asks for no confirmation on an unchanged build', () => {
    expect(needsConfirmation(scores(makeJobs(same)))).toBe(false);
  });

  it('asks for confirmation on a clear shift and confirms it with a second batch', () => {
    const slower = [1.03, 1.032, 1.028, 1.031, 1.029];
    const first = scores(makeJobs(slower));
    expect(needsConfirmation(first)).toBe(true);
    const decision = decide(first, scores(makeJobs(slower)), DEFAULT_CONFIG);
    expect(decision.ping).toBe('quiet');
    expect(decision.findings.map((finding) => finding.browser)).toStrictEqual([
      'chrome',
      'chrome',
    ]);
    expect(decision.findings[0].direction).toBe('slower');
  });

  it('does not ping when the second batch shows no shift', () => {
    const first = scores(makeJobs([1.03, 1.032, 1.028, 1.031, 1.029]));
    const decision = decide(first, scores(makeJobs(same)), DEFAULT_CONFIG);
    expect(decision.ping).toBe('none');
    expect(decision.unmeasured).toStrictEqual([]);
  });

  it('does not ping when the second batch moves the same way but its own bound includes zero', () => {
    const first = scores(makeJobs([1.03, 1.032, 1.028, 1.031, 1.029]));
    const noisy = scores(makeJobs([1.12, 0.98, 1.04, 1, 1]));
    expect(
      noisy.startupStandardHome.chrome.metrics.uiStartup.summary?.shiftMs,
    ).toBeGreaterThan(
      DEFAULT_CONFIG.floors.startupStandardHome.chrome.uiStartup.floorMs,
    );
    expect(decide(first, noisy, DEFAULT_CONFIG).ping).toBe('none');
  });

  it('is loud when the confirmed shift reaches the loud threshold', () => {
    const big = [1.06, 1.062, 1.058, 1.061, 1.059];
    const decision = decide(
      scores(makeJobs(big)),
      scores(makeJobs(big)),
      DEFAULT_CONFIG,
    );
    expect(decision.ping).toBe('loud');
  });

  it('applies a higher floor to Firefox than to Chrome', () => {
    const shifted = makeJobs([1.017, 1.018, 1.016, 1.017, 1.019]);
    const decision = decide(
      scores(makeJobs(same), shifted),
      scores(makeJobs(same), shifted),
      DEFAULT_CONFIG,
    );
    expect(decision.ping).toBe('none');
    expect(needsConfirmation(scores(shifted))).toBe(true);
  });

  it('reports a browser with too few usable jobs as unmeasured', () => {
    const decision = decide(
      scores(makeJobs(same), [makeJob(1), makeJob(1, 0, false)]),
      undefined,
      DEFAULT_CONFIG,
    );
    expect(decision.unmeasured).toStrictEqual([
      { preset: 'startupStandardHome', browser: 'firefox' },
    ]);
  });

  it('does not count jobs without the verdict metrics as usable', () => {
    const renamed = makeJobs(same).map((job) => ({ ...job, samples: {} }));
    const first = scores(makeJobs(same), renamed);
    expect(first.startupStandardHome.firefox.jobsUsable).toBe(0);
    expect(first.startupStandardHome.firefox.measurable).toBe(false);
    expect(decide(first, undefined, DEFAULT_CONFIG).unmeasured).toStrictEqual([
      { preset: 'startupStandardHome', browser: 'firefox' },
    ]);
  });

  it('treats a job with only some verdict metrics as unusable', () => {
    const partial = makeJobs(same).map((job) => ({
      ...job,
      samples: { uiStartup: job.samples.uiStartup },
    }));
    expect(scores(partial).startupStandardHome.chrome.measurable).toBe(false);
  });

  it('never raises a verdict for a metric with no floor', () => {
    const { uiStartup } = DEFAULT_CONFIG.floors.startupStandardHome.chrome;
    const floors = { chrome: { uiStartup }, firefox: {} };
    const config = {
      ...DEFAULT_CONFIG,
      floors: {
        ...DEFAULT_CONFIG.floors,
        startupStandardHome: floors,
        startupPowerUserHome: floors,
      },
    };
    const batch = scoreBatch(
      'startupStandardHome',
      'chrome',
      makeJobs([1.06, 1.062, 1.058, 1.061]),
      config,
    );
    expect(batch.metrics.uiStartup.verdict.level).toBe('loud');
    expect(batch.metrics.load.summary?.shiftMs).toBeGreaterThan(50);
    expect(batch.metrics.load.verdict.level).toBe('none');
  });

  it('reports a confirmation batch without summaries as unmeasured', () => {
    const slower = [1.03, 1.032, 1.028, 1.031, 1.029];
    const second = scores(makeJobs(slower));
    second.startupStandardHome.chrome.metrics.uiStartup.summary = undefined;
    const decision = decide(scores(makeJobs(slower)), second, DEFAULT_CONFIG);
    expect(decision.unmeasured).toStrictEqual([
      { preset: 'startupStandardHome', browser: 'chrome' },
    ]);
  });

  it('reports a needed confirmation that could not be measured', () => {
    const first = scores(makeJobs([1.03, 1.032, 1.028, 1.031, 1.029]));
    const decision = decide(first, undefined, DEFAULT_CONFIG);
    expect(decision.unmeasured).toStrictEqual([
      { preset: 'startupStandardHome', browser: 'chrome' },
    ]);
    expect(decision.ping).toBe('none');
  });

  it('does not confirm a result that points the other way from the first batch', () => {
    const first = scores(makeJobs([1.02, 1.021, 1.019, 1.02, 1.0205]));
    const second = scores(makeJobs([0.9, 0.901, 0.899, 0.9, 0.9005]));
    expect(needsConfirmation(first)).toBe(true);
    expect(decide(first, second, DEFAULT_CONFIG).ping).toBe('none');
  });

  it('confirms a speed-up in the same way', () => {
    const faster = [0.97, 0.968, 0.972, 0.969, 0.971];
    const decision = decide(
      scores(makeJobs(faster)),
      scores(makeJobs(faster)),
      DEFAULT_CONFIG,
    );
    expect(decision.ping).toBe('quiet');
    expect(decision.findings[0].direction).toBe('faster');
  });

  describe('with a power-user preset', () => {
    const slower = [1.03, 1.032, 1.028, 1.031, 1.029];
    const big = [1.06, 1.062, 1.058, 1.061, 1.059];
    const powerUser = (chrome: number[]) => ({ chrome: makeJobs(chrome) });

    it('starts both presets on the same floors, keyed by preset', () => {
      expect(DEFAULT_CONFIG.floors.startupPowerUserHome).toStrictEqual(
        DEFAULT_CONFIG.floors.startupStandardHome,
      );
    });

    it('raises a ping for a power-user-only finding', () => {
      const first = scores(makeJobs(same), undefined, powerUser(slower));
      const second = scores(makeJobs(same), undefined, powerUser(slower));
      expect(needsConfirmation(first)).toBe(true);
      const decision = decide(first, second, DEFAULT_CONFIG);
      expect(decision.ping).toBe('quiet');
      expect(
        decision.findings.map(({ preset, browser, metric }) => [
          preset,
          browser,
          metric,
        ]),
      ).toStrictEqual([
        ['startupPowerUserHome', 'chrome', 'uiStartup'],
        ['startupPowerUserHome', 'chrome', 'load'],
      ]);
    });

    it('still raises a ping for a standard-home-only finding', () => {
      const decision = decide(
        scores(makeJobs(slower)),
        scores(makeJobs(slower)),
        DEFAULT_CONFIG,
      );
      expect(decision.ping).toBe('quiet');
      expect(decision.findings.map(({ preset }) => preset)).toStrictEqual([
        'startupStandardHome',
        'startupStandardHome',
      ]);
    });

    it('takes the loudest level of any preset as the ping', () => {
      const decision = decide(
        scores(makeJobs(slower), undefined, powerUser(big)),
        scores(makeJobs(slower), undefined, powerUser(big)),
        DEFAULT_CONFIG,
      );
      expect(decision.ping).toBe('loud');
      expect(
        decision.findings.map(({ preset, level }) => [preset, level]),
      ).toStrictEqual([
        ['startupStandardHome', 'quiet'],
        ['startupStandardHome', 'quiet'],
        ['startupPowerUserHome', 'loud'],
        ['startupPowerUserHome', 'loud'],
      ]);
    });

    it('does not let one preset confirm the other', () => {
      const decision = decide(
        scores(makeJobs(slower)),
        scores(makeJobs(same), undefined, powerUser(slower)),
        DEFAULT_CONFIG,
      );
      expect(decision.findings).toStrictEqual([]);
      expect(decision.ping).toBe('none');
    });

    it('judges each preset against its own floors', () => {
      const wider = {
        ...DEFAULT_CONFIG,
        floors: {
          ...DEFAULT_CONFIG.floors,
          startupPowerUserHome: {
            chrome: {
              load: { floorMs: 500, loudMs: 900 },
              uiStartup: { floorMs: 500, loudMs: 900 },
            },
            firefox: DEFAULT_CONFIG.floors.startupPowerUserHome.firefox,
          },
        },
      };
      const batch = (preset: 'startupStandardHome' | 'startupPowerUserHome') =>
        scoreBatch(preset, 'chrome', makeJobs(slower), wider);
      expect(batch('startupStandardHome').metrics.load.verdict.level).toBe(
        'quiet',
      );
      expect(batch('startupPowerUserHome').metrics.load.verdict.level).toBe(
        'none',
      );
    });

    it('reports an unmeasurable power-user browser without touching standard home', () => {
      const decision = decide(
        scores(makeJobs(same), undefined, {
          firefox: [makeJob(1), makeJob(1, 0, false)],
        }),
        undefined,
        DEFAULT_CONFIG,
      );
      expect(decision.unmeasured).toStrictEqual([
        { preset: 'startupPowerUserHome', browser: 'firefox' },
      ]);
      expect(decision.ping).toBe('none');
    });

    it('reports both presets of a browser as unmeasured when neither has usable jobs', () => {
      const broken = [makeJob(1), makeJob(1, 0, false)];
      const decision = decide(
        scores(makeJobs(same), broken, { firefox: broken }),
        undefined,
        DEFAULT_CONFIG,
      );
      expect(decision.unmeasured).toStrictEqual([
        { preset: 'startupStandardHome', browser: 'firefox' },
        { preset: 'startupPowerUserHome', browser: 'firefox' },
      ]);
    });

    it('reports a power-user confirmation that could not be measured', () => {
      const decision = decide(
        scores(makeJobs(same), undefined, powerUser(slower)),
        undefined,
        DEFAULT_CONFIG,
      );
      expect(decision.unmeasured).toStrictEqual([
        { preset: 'startupPowerUserHome', browser: 'chrome' },
      ]);
      expect(decision.ping).toBe('none');
    });
  });
});

describe('Useful Screen Ready presets', () => {
  const preset = 'startupUsefulScreenReadyUnlock';
  const metric = 'usefulScreenReadyUnlock';
  const unlock = (factors: number[]) =>
    factors.map((factor) => makeScreenJob(metric, factor));

  const scoreUnlock = (jobs: JobResult[]) =>
    scoreBatch(preset, 'chrome', jobs, DEFAULT_CONFIG);

  it('scores each screen on its own series with the 33 ms floor in both browsers', () => {
    for (const [screenPreset, series] of Object.entries(SCREEN_METRICS)) {
      for (const browser of ['chrome', 'firefox'] as const) {
        expect(
          DEFAULT_CONFIG.floors[screenPreset as ScreenPreset][browser],
        ).toStrictEqual({ [series]: { floorMs: 33, loudMs: 66 } });
      }
    }
  });

  it('does not ping for a shift below the floor that standard home would ping on', () => {
    // 20 ms, above the 13.5 ms of Chrome page load and below 33 ms.
    const batch = scoreUnlock(unlock([1.02, 1.021, 1.019, 1.02, 1.02]));
    expect(batch.measurable).toBe(true);
    expect(batch.metrics[metric].summary?.shiftMs).toBeCloseTo(20, 0);
    expect(batch.metrics[metric].verdict.level).toBe('none');
  });

  it('pings quietly from 33 ms and loudly from 66 ms', () => {
    const quiet = scoreUnlock(unlock([1.04, 1.041, 1.039, 1.04, 1.04]));
    expect(quiet.metrics[metric].verdict).toStrictEqual({
      level: 'quiet',
      direction: 'slower',
    });
    const loud = scoreUnlock(unlock([1.08, 1.081, 1.079, 1.08, 1.08]));
    expect(loud.metrics[metric].verdict).toStrictEqual({
      level: 'loud',
      direction: 'slower',
    });
  });

  it('confirms a finding of one screen with a second batch, naming its preset and series', () => {
    const slower = [1.04, 1.041, 1.039, 1.04, 1.04];
    const withUnlock = (factors: number[]): BatchResults => ({
      ...scores(makeJobs([1, 1, 1, 1, 1])),
      [preset]: {
        chrome: scoreUnlock(unlock(factors)),
        firefox: screenScores(preset, [1, 1, 1, 1, 1]).firefox,
      },
    });
    expect(needsConfirmation(withUnlock(slower))).toBe(true);
    const decision = decide(
      withUnlock(slower),
      withUnlock(slower),
      DEFAULT_CONFIG,
    );
    expect(decision.ping).toBe('quiet');
    expect(
      decision.findings.map((finding) => [
        finding.preset,
        finding.browser,
        finding.metric,
      ]),
    ).toStrictEqual([[preset, 'chrome', metric]]);
  });

  it('fails a job that lacks its screen series, as a missing standard-home series does', () => {
    // The page-load series are there, the Useful Screen Ready one is not.
    const batch = scoreUnlock(makeJobs([1, 1, 1, 1, 1]));
    expect(batch.jobsUsable).toBe(0);
    expect(batch.measurable).toBe(false);
    const decision = decide(
      {
        ...scores(makeJobs([1, 1, 1, 1, 1])),
        [preset]: { chrome: batch, firefox: batch },
      },
      undefined,
      DEFAULT_CONFIG,
    );
    expect(decision.unmeasured).toStrictEqual([
      { preset, browser: 'chrome' },
      { preset, browser: 'firefox' },
    ]);
  });

  it('names the screen in the summary tables and the floors', () => {
    const first = scores(makeJobs([1, 1, 1, 1, 1]));
    const summary = renderSummary({
      plan: {
        headSha: 'a'.repeat(40),
        headSubject: 'feat: x',
        baseSha: 'b'.repeat(40),
        canary: false,
        rangeSize: 1,
      },
      first,
      decision: decide(first, undefined, DEFAULT_CONFIG),
      config: DEFAULT_CONFIG,
    });
    expect(summary).toContain(
      '| startupUsefulScreenReadyHome | chrome | usefulScreenReadyHome | ',
    );
    expect(summary).toContain(
      '| startupUsefulScreenReadyConfirmation | firefox | usefulScreenReadyConfirmation | ',
    );
    expect(summary).toContain('33.0 ms chrome usefulScreenReadyUnlock');
    expect(summary).not.toContain(
      '| startupUsefulScreenReadyHome | chrome | uiStartup |',
    );
  });
});

describe('a dispatch of one preset', () => {
  const preset = 'startupUsefulScreenReadyHome';
  const only = (factors: number[]) =>
    ({ [preset]: screenScores(preset, factors) }) as unknown as BatchResults;

  it('lists only the presets the batch holds', () => {
    expect(measuredPresets(only([1, 1, 1, 1, 1]))).toStrictEqual([preset]);
    expect(measuredPresets(scores(makeJobs([1, 1, 1, 1, 1])))).toHaveLength(5);
  });

  it('does not report the presets it did not run as unmeasured', () => {
    const decision = decide(only([1, 1, 1, 1, 1]), undefined, DEFAULT_CONFIG);
    expect(decision.unmeasured).toStrictEqual([]);
    expect(decision.ping).toBe('none');
  });

  it('confirms and decides a finding of the one preset', () => {
    const slower = [1.08, 1.081, 1.079, 1.08, 1.08];
    expect(needsConfirmation(only(slower))).toBe(true);
    const decision = decide(only(slower), only(slower), DEFAULT_CONFIG);
    expect(decision.ping).toBe('loud');
    expect(
      new Set(decision.findings.map((finding) => finding.preset)),
    ).toStrictEqual(new Set([preset]));
  });

  it('renders only the preset it measured', () => {
    const first = only([1, 1, 1, 1, 1]);
    const summary = renderSummary({
      plan: {
        headSha: 'a'.repeat(40),
        headSubject: 'subject',
        baseSha: 'b'.repeat(40),
        canary: false,
        noop: true,
        preset,
        rangeSize: 1,
      },
      first,
      decision: decide(first, undefined, DEFAULT_CONFIG),
      config: DEFAULT_CONFIG,
    });
    expect(summary).toContain(`Dispatched with preset \`${preset}\``);
    expect(summary).toContain('This is a no-op run');
    expect(summary).toContain(`| ${preset} | chrome | usefulScreenReadyHome |`);
    expect(summary).not.toContain('| startupStandardHome |');
    expect(summary).not.toContain('Could not measure');
  });
});
