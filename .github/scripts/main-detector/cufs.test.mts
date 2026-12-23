import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { it } from '@jest/globals';
import { parse as yamlParse } from 'yaml';
import {
  ADMITTED_SERIES,
  RECORD_ONLY_SERIES,
  THROTTLED_ADMITTED_SERIES,
  THROTTLED_RECORD_ONLY_SERIES,
} from '../../../test/e2e/benchmarks/utils/admitted-series.ts';
import {
  CUF_FLOW_FILES,
  CUF_FLOW_SETTINGS,
  cufSeries,
  formatCufOutcome,
  gatedCufFlows,
  loadCufJobs,
  pairDifferences,
  recordOnlyCufSeries,
  renderCufSummary,
  scoreCufs,
  splitSeries,
} from './cufs.mts';
import { resultLabel } from './report.mts';
import type { Decision, JobResult } from './score.mts';

const SEQUENCE = 'ABBABAABAB';

/** One job of `iterations` iterations, base taking `base(i)` ms and head `head(i)`. */
function job(
  metric: string,
  base: (index: number) => number | null,
  head: (index: number) => number | null,
  iterations = SEQUENCE.length,
): JobResult {
  const sessions = Array.from({ length: iterations }, (_, index) => ({
    index,
    build: SEQUENCE[index % SEQUENCE.length] as 'A' | 'B',
    success: true,
  }));
  return {
    sessions,
    samples: {
      [metric]: sessions.map(({ index, build }) =>
        build === 'A' ? base(index) : head(index),
      ) as number[],
    },
  };
}

const noChange: Decision = { ping: 'none', findings: [], unmeasured: [] };
const plan = {
  headSha: 'a'.repeat(40),
  headSubject: 'feat: x',
  baseSha: 'b'.repeat(40),
  canary: false,
  rangeSize: 1,
};

describe('critical user flows', () => {
  it('measures every admitted series outside startup, each flow with a file', () => {
    const outside = ADMITTED_SERIES.filter(
      (entry) => !splitSeries(entry.series).flow.startsWith('startup'),
    );
    expect(cufSeries()).toStrictEqual(outside);
    for (const file of Object.values(CUF_FLOW_FILES)) {
      expect(fs.existsSync(file)).toBe(true);
    }
  });

  it('records every record-only series outside startup and none that is admitted', () => {
    const admitted = new Set(ADMITTED_SERIES.map((entry) => entry.series));
    expect(recordOnlyCufSeries()).toStrictEqual(RECORD_ONLY_SERIES);
    expect(RECORD_ONLY_SERIES).toHaveLength(2);
    for (const entry of RECORD_ONLY_SERIES) {
      expect(admitted.has(entry.series)).toBe(false);
    }
  });

  describe('throttled', () => {
    const names = (entries: readonly { series: string }[]) =>
      entries.map((entry) => entry.series);

    it('gates 7 series and records the other 5 of the 12 the CUF jobs measure', () => {
      expect(cufSeries(true)).toStrictEqual(THROTTLED_ADMITTED_SERIES);
      expect(recordOnlyCufSeries(true)).toStrictEqual(
        THROTTLED_RECORD_ONLY_SERIES,
      );
      expect(THROTTLED_ADMITTED_SERIES).toHaveLength(7);
      expect(THROTTLED_RECORD_ONLY_SERIES).toHaveLength(5);
      expect(
        [
          ...names(THROTTLED_ADMITTED_SERIES),
          ...names(THROTTLED_RECORD_ONLY_SERIES),
        ].sort(),
      ).toStrictEqual(
        [...names(cufSeries()), ...names(recordOnlyCufSeries())].sort(),
      );
      expect(gatedCufFlows(true).sort()).toStrictEqual(
        Object.keys(CUF_FLOW_FILES).sort(),
      );
    });

    it('does not block a shift below the throttled δ_block that blocks unthrottled', () => {
      const jobs = {
        assetDetails: [1, 2].map(() =>
          job(
            'assetClickToPriceChart',
            () => 1200,
            () => 1250,
          ),
        ),
      };
      const series = 'assetDetails.assetClickToPriceChart';

      expect(scoreCufs(jobs).findings).toContain(series);
      expect(
        scoreCufs(jobs, true).outcomes.find(
          (outcome) => outcome.series === series,
        ),
      ).toMatchObject({ verdict: 'no-block', deltaBlockMs: 63.31 });
      expect(scoreCufs(jobs, true).findings).toStrictEqual([]);
    });

    it('blocks a shift above the throttled δ_block', () => {
      const result = scoreCufs(
        {
          assetDetails: [1, 2].map(() =>
            job(
              'assetClickToPriceChart',
              () => 1200,
              () => 1270,
            ),
          ),
        },
        true,
      );

      expect(result.findings).toStrictEqual([
        'assetDetails.assetClickToPriceChart',
      ]);
    });

    it('scores the first pair of a flow whose commit-check settings drop it', () => {
      const firstPairOnly = (index: number) => (index < 2 ? 900 : null);
      const jobs = {
        solanaAssetDetails: [
          job('assetClickToPriceChart', firstPairOnly, firstPairOnly),
        ],
      };
      const chart = (throttled: boolean) =>
        scoreCufs(jobs, throttled).outcomes.find(
          (outcome) =>
            outcome.series === 'solanaAssetDetails.assetClickToPriceChart',
        )?.verdict;

      expect(chart(false)).toBe('incomplete');
      expect(chart(true)).toBe('unable');
    });

    it('records a series it gates unthrottled and raises no finding', () => {
      const result = scoreCufs(
        {
          bridgeUserActions: [1, 2].map(() =>
            job(
              'tbt',
              () => 500,
              () => 600,
            ),
          ),
        },
        true,
      );

      expect(
        result.outcomes.find(
          (outcome) => outcome.series === 'bridgeUserActions.tbt',
        ),
      ).toMatchObject({ verdict: 'block', recordOnly: true });
      expect(result.findings).toStrictEqual([]);
    });
  });

  it.each(['main-detector.yml', 'main-detector-batch.yml'])(
    'runs exactly the CUF flows in the cufs job of %s',
    (name) => {
      const workflow = fs.readFileSync(`.github/workflows/${name}`, 'utf8');
      const matrix = workflow.match(/\n\s+flow:\n((?:\s+- \w+\n)+)/u)?.[1];
      const flows = matrix?.match(/\w+/gu);
      expect(flows).toStrictEqual(Object.keys(CUF_FLOW_FILES));
    },
  );

  it('gives each flow in the cufs job of main-detector.yml the shards of its settings', () => {
    const workflow = fs.readFileSync(
      '.github/workflows/main-detector.yml',
      'utf8',
    );
    const defaults = Number(workflow.match(/DETECTOR_CUF_SHARDS: (\d+)/u)?.[1]);
    const { flow, shard, exclude } = yamlParse(workflow).jobs.cufs.strategy
      .matrix as {
      flow: string[];
      shard: number[];
      exclude: { flow: string; shard: number }[];
    };
    for (const name of flow) {
      const shards = shard.filter(
        (number) =>
          !exclude.some(
            (entry) => entry.flow === name && entry.shard === number,
          ),
      );
      const count = CUF_FLOW_SETTINGS[name]?.shards ?? defaults;
      expect(shards).toStrictEqual(
        Array.from({ length: count }, (_, index) => index + 1),
      );
    }
  });

  describe('pairDifferences', () => {
    it('pairs consecutive iterations as head minus base, whichever ran first', () => {
      const paired = pairDifferences(
        job(
          'step',
          (index) => 100 + index,
          (index) => 110 + index,
        ),
        'step',
      );
      // Pairs (0,1) AB, (2,3) BA, (4,5) BA, (6,7) AB, (8,9) AB.
      expect(paired).toStrictEqual({
        differences: [11, 9, 9, 11, 11],
        dropped: 0,
      });
    });

    it('leaves out the first pair of a job when asked, without counting it as dropped', () => {
      const paired = pairDifferences(
        job(
          'step',
          (index) => 100 + index,
          (index) => 110 + index,
        ),
        'step',
        true,
      );

      expect(paired).toStrictEqual({
        differences: [9, 9, 11, 11],
        dropped: 0,
      });
    });

    it('drops a pair with a failed iteration, a missing value or one build twice', () => {
      const result = job(
        'step',
        () => 100,
        (index) => (index === 2 ? null : 120),
      );
      result.sessions[5].success = false;
      result.sessions[7].build = 'A';

      expect(pairDifferences(result, 'step')).toStrictEqual({
        differences: [20, 20],
        dropped: 3,
      });
    });
  });

  describe('scoreCufs', () => {
    it('blocks the Solana asset price chart step on a shift above 33.33 ms and raises a finding', () => {
      const result = scoreCufs({
        solanaAssetDetails: Array.from({ length: 8 }, () =>
          job(
            'assetClickToPriceChart',
            () => 900,
            () => 970,
            12,
          ),
        ),
      });

      expect(result.outcomes).toContainEqual(
        expect.objectContaining({
          series: 'solanaAssetDetails.assetClickToPriceChart',
          deltaBlockMs: 33.33,
          verdict: 'block',
        }),
      );
      expect(result.findings).toContain(
        'solanaAssetDetails.assetClickToPriceChart',
      );
    });

    it("scores the Solana asset flow without each job's first pair and no other flow", () => {
      const result = scoreCufs({
        solanaAssetDetails: [1, 2].map(() =>
          job(
            'assetClickToPriceChart',
            () => 100,
            () => 150,
          ),
        ),
        assetDetails: [1, 2].map(() =>
          job(
            'assetClickToPriceChart',
            () => 100,
            () => 150,
          ),
        ),
      });
      const decided = (series: string) =>
        result.outcomes.find((outcome) => outcome.series === series)?.decision
          ?.n;

      expect(decided('solanaAssetDetails.assetClickToPriceChart')).toBe(8);
      expect(decided('assetDetails.assetClickToPriceChart')).toBe(10);
    });

    it('blocks a long-task series whose base is 0 ms', () => {
      const result = scoreCufs({
        bridgeUserActions: [
          job(
            'bridge_load_page',
            () => 300,
            () => 300,
          ),
        ],
        assetDetails: [1, 2].map(() =>
          job(
            'longTaskTotalDuration',
            () => 0,
            (index) => 80 + index,
          ),
        ),
      });
      const longTasks = result.outcomes.find(
        (outcome) => outcome.series === 'assetDetails.longTaskTotalDuration',
      );

      expect(longTasks).toMatchObject({ verdict: 'block', jobs: 2 });
      expect(longTasks?.decision?.n).toBe(10);
      expect(result.findings).toStrictEqual([
        'assetDetails.longTaskTotalDuration',
      ]);
      expect(
        result.outcomes.find(
          (outcome) => outcome.series === 'bridgeUserActions.bridge_load_page',
        )?.verdict,
      ).toBe('no-block');
    });

    it('records a record-only series with a block verdict and raises no finding', () => {
      const result = scoreCufs({
        solanaAssetDetails: [1, 2].map(() =>
          job(
            'longTaskTotalDuration',
            () => 0,
            () => 100,
          ),
        ),
      });
      const recorded = result.outcomes.find(
        (outcome) =>
          outcome.series === 'solanaAssetDetails.longTaskTotalDuration',
      );

      expect(recorded).toMatchObject({ verdict: 'block', recordOnly: true });
      expect(recorded?.decision?.n).toBe(8);
      expect(result.findings).toStrictEqual([]);
      expect(renderCufSummary(result).join('\n')).toContain(
        '| solanaAssetDetails.longTaskTotalDuration (record only) | slower |',
      );
    });

    it('lists an unmeasured record-only series apart from the admitted ones', () => {
      const result = scoreCufs({});

      expect(result.unmeasured).toStrictEqual(
        cufSeries().map((entry) => entry.series),
      );
      expect(result.recordOnlyUnmeasured).toStrictEqual(
        RECORD_ONLY_SERIES.map((entry) => entry.series),
      );
    });

    it('does not block a shift below δ_block', () => {
      const result = scoreCufs({
        assetDetails: [
          job(
            'assetClickToPriceChart',
            () => 300,
            (index) => 320 + (index % 3),
          ),
        ],
      });
      expect(result.findings).toStrictEqual([]);
    });

    it('marks a series with too few pairs or none as could not measure', () => {
      const result = scoreCufs({
        assetDetails: [
          job(
            'assetClickToPriceChart',
            () => 300,
            () => 400,
            4,
          ),
        ],
      });
      const outcome = result.outcomes.find(
        (entry) => entry.series === 'assetDetails.assetClickToPriceChart',
      );

      expect(outcome?.verdict).toBe('unable');
      expect(formatCufOutcome(outcome as never)).toBe(
        '2 pairs from 1 job are too few for a 95% bound',
      );
      expect(result.unmeasured).toContain(
        'assetDetails.assetClickToPriceChart',
      );
      expect(result.unmeasured).toContain('bridgeUserActions.bridge_load_page');
      expect(result.unmeasured).toHaveLength(cufSeries().length);
    });
  });

  it('reads each flow from its own job folders', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'detector-cufs-'));
    try {
      const { sessions, samples } = job(
        'assetClickToPriceChart',
        () => 300,
        () => 310,
      );
      const folder = path.join(root, 'detector-cuf-assetDetails-s2');
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(
        path.join(folder, 'benchmark-chrome-webpack-assetDetails-s2.json'),
        JSON.stringify({ assetDetails: { abPilot: { sessions }, samples } }),
      );

      const jobs = loadCufJobs(root, 2);

      expect(jobs.assetDetails).toStrictEqual([{ sessions, samples }]);
      expect(jobs.bridgeUserActions).toStrictEqual([]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('adds slower and unmeasured flows to the result label', () => {
    const cufs = {
      outcomes: [],
      findings: ['a.b'],
      unmeasured: ['c.d'],
      recordOnlyUnmeasured: ['e.f'],
    };

    expect(resultLabel(noChange, plan, cufs)).toBe(
      'critical user flow slower: a.b; could not measure critical user flows: c.d',
    );
    expect(
      resultLabel(noChange, plan, {
        outcomes: [],
        findings: [],
        unmeasured: [],
        recordOnlyUnmeasured: ['e.f'],
      }),
    ).toBe('no change detected');
    expect(resultLabel(noChange, plan)).toBe('no change detected');
  });
});
