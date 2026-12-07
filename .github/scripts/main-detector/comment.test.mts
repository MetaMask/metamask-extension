import { buildPullRequestComment, toMarkdown } from './comment.mts';
import { parseMarker } from './pr-request.mts';
import {
  BREAKDOWN_METRICS,
  VERDICT_METRICS,
  type BatchScores,
  type Finding,
} from './score.mts';

const summary = (shiftPct: number) => ({
  shiftPct,
  lowerPct: shiftPct - 1,
  upperPct: shiftPct + 1,
  sdPct: 0.5,
  jobs: 5,
  shiftMs: shiftPct * 10,
  lowerMs: (shiftPct - 1) * 10,
  upperMs: (shiftPct + 1) * 10,
});

const batch = (shiftPct: number): BatchScores => {
  const metrics = Object.fromEntries(
    [...VERDICT_METRICS, ...BREAKDOWN_METRICS].map((metric) => [
      metric,
      { summary: summary(shiftPct), verdict: { level: 'none' as const } },
    ]),
  );
  const shifts = Object.fromEntries(
    BREAKDOWN_METRICS.map((metric) => [
      metric,
      [{ logRatio: shiftPct / 100, ms: shiftPct * 10 }],
    ]),
  );
  const score = {
    jobsTotal: 5,
    jobsUsable: 5,
    measurable: true,
    shifts,
    metrics,
  };
  return { chrome: score, firefox: score };
};

const finding = (overrides: Partial<Finding> = {}): Finding => ({
  browser: 'chrome',
  metric: 'uiStartup',
  direction: 'slower',
  level: 'quiet',
  first: summary(2),
  second: summary(3),
  pooled: summary(2.5),
  ...overrides,
});

const head = 'a'.repeat(40);
const base = 'b'.repeat(40);

const build = (
  findings: Finding[],
  options: { subject?: string; baseSha?: string; unmeasured?: boolean } = {},
) =>
  buildPullRequestComment({
    repository: 'MetaMask/metamask-extension',
    runUrl: 'https://github.com/MetaMask/metamask-extension/actions/runs/1',
    marker: { head, base, day: '2026-12-04', count: 1 },
    result: {
      plan: {
        headSha: head,
        headSubject: options.subject ?? 'feat: x',
        baseSha: options.baseSha ?? base,
        canary: false,
        rangeSize: 1,
      },
      first: batch(2),
      second: batch(3),
      decision: {
        ping: findings.some((f) => f.level === 'loud') ? 'loud' : 'quiet',
        findings,
        unmeasured: options.unmeasured ? ['firefox'] : [],
      },
    },
  });

describe('toMarkdown', () => {
  it('converts links, bold and bullets from Slack mrkdwn', () => {
    expect(
      toMarkdown('• *Bold* and <https://example.test/x|a link> and `code`'),
    ).toBe('- **Bold** and [a link](https://example.test/x) and `code`');
  });
});

describe('buildPullRequestComment', () => {
  it('opens with a marker that the gate can read back', () => {
    const marker = parseMarker(build([]));

    expect(marker).toStrictEqual({
      head,
      base,
      status: 'done',
      day: '2026-12-04',
      count: 1,
    });
  });

  it('says there is no change, with the table, when nothing moved', () => {
    const text = build([]);

    expect(text).toContain(':white_check_mark: Performance test: no change');
    expect(text).toContain('| chrome | uiStartup | +2.0%');
    expect(text).not.toContain(':red_circle:');
    expect(text).toContain('Only `uiStartup` and `load` decide the verdict');
  });

  it('uses the same emoji sections as the Slack message', () => {
    const slower = build([finding({ level: 'loud' }), finding()]);
    const faster = build([
      finding({ direction: 'faster', level: 'loud', pooled: summary(-7) }),
    ]);

    expect(slower).toContain('Performance test: a large slowdown');
    expect(slower).toContain(':red_circle: **Large change, slower**');
    expect(slower).toContain(':large_yellow_circle: **Change, slower**');
    expect(faster).toContain(':star2: Performance test: a large speed-up');
    expect(faster).toContain(':star2: **Large change, faster**');
    expect(faster).toContain('still measures the same thing');
  });

  it('tags no team and posts no Slack link', () => {
    const text = build([finding({ level: 'loud' })]);

    expect(text).not.toContain('subteam');
    expect(text).not.toContain('slack');
  });

  it('keeps the commit subject out of the Markdown', () => {
    const text = build([], {
      subject: 'fix: `x` @org/team [a](https://evil.test)',
    });

    expect(text).toContain("`fix: 'x' @org/team [a](https://evil.test)`");
  });

  it('explains a base that is older than the merge base', () => {
    const text = buildPullRequestComment({
      repository: 'MetaMask/metamask-extension',
      runUrl: 'https://example.test/run',
      marker: { head, base: 'c'.repeat(40), day: '2026-12-04', count: 1 },
      result: {
        plan: {
          headSha: head,
          headSubject: 'feat: x',
          baseSha: base,
          canary: false,
          rangeSize: 1,
        },
        first: batch(2),
        second: batch(3),
        decision: { ping: 'none', findings: [], unmeasured: [] },
      },
    });

    expect(text).toContain('the nearest build before');
    expect(text).toContain('(ccccccc)');
  });

  it('explains a result with nothing measured and allows a retry', () => {
    const empty = { ...batch(0).chrome, jobsUsable: 0, measurable: false };
    const text = buildPullRequestComment({
      repository: 'MetaMask/metamask-extension',
      runUrl: 'https://example.test/run',
      marker: { head, base, day: '2026-12-04', count: 1 },
      result: {
        plan: {
          headSha: head,
          headSubject: 'feat: x',
          baseSha: base,
          canary: false,
          rangeSize: 1,
        },
        first: { chrome: empty, firefox: empty },
        decision: {
          ping: 'none',
          findings: [],
          unmeasured: ['chrome', 'firefox'],
        },
      },
    });

    expect(text).toContain('Performance test: could not measure');
    expect(text).toContain('(Chrome 0 of 5, Firefox 0 of 5)');
    expect(text).toContain('Merge `main` and ask again');
    expect(text).not.toContain('No metric moved');
    expect(text).not.toContain('| n/a |');
    expect(text).not.toContain('Breakdown');
    expect(parseMarker(text)?.status).toBe('failed');
  });

  it('reports the reason when there is no result, so a retry is allowed', () => {
    const text = buildPullRequestComment({
      repository: 'MetaMask/metamask-extension',
      runUrl: 'https://example.test/run',
      marker: { head, base, day: '2026-12-04', count: 1 },
      note: 'No build for the head yet.',
    });

    expect(text).toContain('No build for the head yet.');
    expect(parseMarker(text)?.status).toBe('failed');
  });
});
