import { buildPullRequestComment, explain, toMarkdown } from './comment.mts';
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
    marker: { head, base },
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
    expect(slower).toContain(':red_circle: **Large regression**');
    expect(slower).toContain(':large_yellow_circle: **Measurable slowdown**');
    expect(faster).toContain(':star2: Performance test: a large speed-up');
    expect(faster).toContain(':star2: **Large improvement**');
    expect(faster).toContain('still measures the same thing');
  });

  it('tags no team', () => {
    const text = build([finding({ level: 'loud' })]);

    expect(text).not.toContain('subteam');
  });

  it('keeps the commit subject out of the Markdown', () => {
    const text = build([], {
      subject: 'fix: `x` @org/team [a](https://evil.test)',
    });

    expect(text).toContain("`fix: 'x' @org/team [a](https://evil.test)`");
  });

  it('does not let a subject that looks like the result line leak into the details', () => {
    const text = build([], {
      subject: 'wip **Result: @org/team [a](https://evil.test)',
    });
    const outsideCodeSpan = text.replace(/`[^`\n]*`/gu, '');

    expect(outsideCodeSpan).not.toContain('evil.test');
    expect(outsideCodeSpan).not.toContain('@org/team');
    const details = text.slice(text.indexOf('<details>'));
    expect(details).toContain('**Result:');
    expect(details).not.toContain('evil.test');
  });

  it('names the base branch, not main, so a pull request into another branch reads right', () => {
    const text = build([]);

    expect(text).toContain(
      'the base branch commit this pull request last merged',
    );
  });

  it('explains a base that is older than the merge base', () => {
    const text = buildPullRequestComment({
      repository: 'MetaMask/metamask-extension',
      runUrl: 'https://example.test/run',
      marker: { head, base: 'c'.repeat(40) },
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
      marker: { head, base },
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
      marker: { head, base },
      note: 'No build for the head yet.',
    });

    expect(text).toContain('No build for the head yet.');
    expect(parseMarker(text)?.status).toBe('failed');
  });
});

describe('explain', () => {
  it('treats identical builds as a final answer', () => {
    expect(explain('identical').outcome).toMatchObject({
      title: 'no change (identical builds)',
      final: true,
    });
  });

  it('lets a missing build or base be asked for again', () => {
    expect(explain('no-build').outcome).toMatchObject({
      title: 'no build yet',
      final: false,
    });
    expect(explain('no-base').outcome).toMatchObject({
      title: 'no base build',
      final: false,
    });
  });

  it('reports a failed run when the plan gave no reason', () => {
    for (const verdict of [undefined, '']) {
      expect(explain(verdict).outcome).toMatchObject({
        title: 'the run failed',
        final: false,
      });
    }
  });
});
