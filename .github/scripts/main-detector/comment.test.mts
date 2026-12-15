import { buildPullRequestComment, explain, toMarkdown } from './comment.mts';
import { parseMarker } from './pr-request.mts';
import {
  BREAKDOWN_METRICS,
  BROWSERS,
  PRESETS,
  VERDICT_METRICS,
  type BatchResults,
  type BatchScores,
  type Finding,
  type Preset,
  type Unmeasured,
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

const presetBatch = (
  shiftPct: number,
  preset: Preset = 'startupStandardHome',
): BatchScores => {
  const metrics = Object.fromEntries(
    [...VERDICT_METRICS[preset], ...BREAKDOWN_METRICS].map((metric) => [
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

const batch = (shiftPct: number): BatchResults =>
  Object.fromEntries(
    PRESETS.map((preset) => [preset, presetBatch(shiftPct, preset)]),
  ) as BatchResults;

const finding = (overrides: Partial<Finding> = {}): Finding => ({
  preset: 'startupStandardHome',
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
  options: {
    subject?: string;
    baseSha?: string;
    unmeasured?: Unmeasured[];
    first?: BatchResults;
  } = {},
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
      first: options.first ?? batch(2),
      second: batch(3),
      decision: {
        ping: findings.some((f) => f.level === 'loud') ? 'loud' : 'quiet',
        findings,
        unmeasured: options.unmeasured ?? [],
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

    expect(text).toContain('the base branch commit its build contains');
  });

  it('explains a result with nothing measured and allows a retry', () => {
    const empty = (preset: Preset) => ({
      ...presetBatch(0, preset).chrome,
      jobsUsable: 0,
      measurable: false,
    });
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
        first: Object.fromEntries(
          PRESETS.map((preset) => [
            preset,
            { chrome: empty(preset), firefox: empty(preset) },
          ]),
        ) as BatchResults,
        decision: {
          ping: 'none',
          findings: [],
          unmeasured: PRESETS.flatMap((preset) =>
            BROWSERS.map((browser) => ({ preset, browser })),
          ),
        },
      },
    });

    expect(text).toContain('Performance test: could not measure');
    expect(text).toContain(
      '(Standard user Chrome 0 of 5, Standard user Firefox 0 of 5, Power user Chrome 0 of 5, Power user Firefox 0 of 5, Home screen Chrome 0 of 5, Home screen Firefox 0 of 5, Unlock screen Chrome 0 of 5, Unlock screen Firefox 0 of 5, Confirmation screen Chrome 0 of 5, Confirmation screen Firefox 0 of 5)',
    );
    expect(text).toContain('Merge `main` and ask again');
    expect(text).not.toContain('No metric moved');
    expect(text).not.toContain('| n/a |');
    expect(text).not.toContain('Breakdown');
    expect(parseMarker(text)?.status).toBe('failed');
  });

  const sectionOf = (text: string, heading: string) => {
    const start = text.indexOf(heading);
    const rest = text.slice(start + heading.length);
    const end = rest.search(/^### |^<details>/mu);
    return end < 0 ? rest : rest.slice(0, end);
  };

  it('has a section per preset, each with its own table when nothing moved', () => {
    const text = build([]);
    const standard = sectionOf(
      text,
      '### Standard user (`startupStandardHome`)',
    );
    const power = sectionOf(text, '### Power user (`startupPowerUserHome`)');

    expect(text.indexOf('### Standard user')).toBeLessThan(
      text.indexOf('### Power user'),
    );
    for (const section of [standard, power]) {
      expect(section).toContain('| chrome | uiStartup | +2.0%');
      expect(section).toContain('| firefox | load | +2.0%');
      expect(section).toContain('Breakdown');
    }
  });

  it('gives each Useful Screen Ready screen its own section with its own series', () => {
    const text = build([
      finding({
        preset: 'startupUsefulScreenReadyHome',
        metric: 'usefulScreenReadyHome',
      }),
    ]);
    const home = sectionOf(
      text,
      '### Home screen (`startupUsefulScreenReadyHome`)',
    );
    const unlock = sectionOf(
      text,
      '### Unlock screen (`startupUsefulScreenReadyUnlock`)',
    );

    expect(home).toContain(
      'Home screen, Chrome, Useful Screen Ready** (`startupUsefulScreenReadyHome`, `usefulScreenReadyHome`',
    );
    expect(unlock).toContain('| chrome | usefulScreenReadyUnlock | +2.0%');
    expect(unlock).not.toContain('| uiStartup |');
    expect(text).toContain('`usefulScreenReady*` series of its screen');
  });

  it('puts a power-user finding under the power-user heading only', () => {
    const text = build([
      finding({ preset: 'startupPowerUserHome', level: 'loud' }),
    ]);
    const standard = sectionOf(
      text,
      '### Standard user (`startupStandardHome`)',
    );
    const power = sectionOf(text, '### Power user (`startupPowerUserHome`)');

    expect(text).toContain('Performance test: a large slowdown');
    expect(power).toContain(':red_circle: **Large regression**');
    expect(power).toContain(
      'Power user, Chrome, UI Startup** (`startupPowerUserHome`',
    );
    expect(power).not.toContain('| chrome | uiStartup | +2.0%');
    expect(standard).not.toContain('Large regression');
    expect(standard).toContain('| chrome | uiStartup | +2.0%');
  });

  it('puts a standard-home finding under the standard heading only', () => {
    const text = build([finding()]);
    const standard = sectionOf(
      text,
      '### Standard user (`startupStandardHome`)',
    );
    const power = sectionOf(text, '### Power user (`startupPowerUserHome`)');

    expect(standard).toContain('Measurable slowdown');
    expect(power).not.toContain('Measurable slowdown');
    expect(power).toContain('| chrome | uiStartup | +2.0%');
  });

  const empty = { ...presetBatch(0).chrome, jobsUsable: 0, measurable: false };
  const powerUserUnmeasured = (
    browsers: readonly (typeof BROWSERS)[number][],
  ) => ({
    first: {
      ...batch(2),
      startupPowerUserHome: {
        chrome: browsers.includes('chrome') ? empty : presetBatch(2).chrome,
        firefox: browsers.includes('firefox') ? empty : presetBatch(2).firefox,
      },
    },
    unmeasured: browsers.map((browser) => ({
      preset: 'startupPowerUserHome' as const,
      browser,
    })),
  });
  const headOf = (text: string) => text.slice(0, text.indexOf('### '));

  it('keeps a clean standard home readable when only power user is unmeasured', () => {
    const text = build([], powerUserUnmeasured(BROWSERS));
    const standard = sectionOf(
      text,
      '### Standard user (`startupStandardHome`)',
    );
    const power = sectionOf(text, '### Power user (`startupPowerUserHome`)');

    expect(text).toContain(
      'Performance test: no change above the noise where it could be measured',
    );
    expect(text).not.toContain('Performance test: could not measure');
    expect(headOf(text)).not.toMatch(/ask again|Merge `main`/iu);
    expect(headOf(text)).toContain('in what was measured');
    expect(standard).toContain('| chrome | uiStartup | +2.0%');
    expect(standard).not.toContain('Could not measure');
    expect(power).toContain(
      'Could not measure: too few benchmark jobs gave usable results (Power user Chrome 0 of 5, Power user Firefox 0 of 5)',
    );
    expect(power).not.toContain('|');
    expect(power).not.toContain('Breakdown');
    expect(parseMarker(text)?.status).toBe('failed');
  });

  it('names only the unmeasured browser and still shows the one that measured', () => {
    const text = build([], powerUserUnmeasured(['firefox']));
    const power = sectionOf(text, '### Power user (`startupPowerUserHome`)');

    expect(power).toContain('(Power user Firefox 0 of 5)');
    expect(power).not.toContain('Power user Chrome 0 of 5');
    expect(power).toContain('| chrome | uiStartup | +2.0%');
    expect(parseMarker(text)?.status).toBe('failed');
  });

  it('reports a standard-home finding next to an unmeasured power user', () => {
    const text = build(
      [finding({ level: 'loud' })],
      powerUserUnmeasured(BROWSERS),
    );
    const standard = sectionOf(
      text,
      '### Standard user (`startupStandardHome`)',
    );
    const power = sectionOf(text, '### Power user (`startupPowerUserHome`)');

    expect(text).toContain('Performance test: a large slowdown');
    expect(headOf(text)).not.toMatch(/ask again|Merge `main`/iu);
    expect(standard).toContain(':red_circle: **Large regression**');
    expect(power).toContain('Could not measure');
    expect(power).toContain('Power user Chrome 0 of 5');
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

  it('tells the asker what to do when the base has no build', () => {
    expect(explain('no-base').note).toContain('ask again');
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
