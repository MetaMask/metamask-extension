import type { AnyBlock } from '@slack/types';
import {
  BREAKDOWN_METRICS,
  BROWSERS,
  DEFAULT_CONFIG,
  measuredPresets,
  VERDICT_METRICS,
  type BatchResults,
  type Browser,
  type Decision,
  type Finding,
  type Preset,
} from './score.mts';
import { summarizeShifts, toPercent } from './stats.mts';
import { perPreset, type PlanInfo } from './report.mts';
import type { TeamMention } from './teams.mts';

export type SlackPayload = {
  // Fallback for notifications and clients without block support.
  text: string;
  blocks: AnyBlock[];
};

export type SlackInput = {
  plan: PlanInfo;
  first: BatchResults;
  second?: BatchResults;
  decision: Decision;
  repository: string;
  runUrl: string;
  author: string;
  // Owners of the commits in the range; tagged only for a large slowdown.
  teams?: TeamMention[];
};

// The most teams tagged in one message; the rest are counted, not named.
const MAX_TEAMS = 3;

export const pct = (value: number) =>
  `${value >= 0 ? '+' : ''}${value.toFixed(1)}%`;

export const browserName = (browser: Browser) =>
  browser === 'chrome' ? 'Chrome' : 'Firefox';

const PRESET_NAMES = {
  startupStandardHome: 'Standard user',
  startupPowerUserHome: 'Power user',
  startupUsefulScreenReadyHome: 'Home screen',
  startupUsefulScreenReadyUnlock: 'Unlock screen',
  startupUsefulScreenReadyConfirmation: 'Confirmation screen',
} as const satisfies Record<Preset, string>;

export const presetName = (preset: Preset) => PRESET_NAMES[preset];

const SCENARIOS = {
  startupStandardHome:
    'Standard user (default wallet state), loading the home page',
  startupPowerUserHome:
    'Power user (30 accounts, transactions and more wallet state), loading the home page',
  startupUsefulScreenReadyHome:
    'Useful Screen Ready of the home screen, loading the home page of an unlocked wallet',
  startupUsefulScreenReadyUnlock:
    'Useful Screen Ready of the unlock screen, loading the home page of a locked wallet',
  startupUsefulScreenReadyConfirmation:
    'Useful Screen Ready of a pending transaction confirmation, loading it in the notification window',
} as const satisfies Record<Preset, string>;

const METRIC_LABELS: Record<string, string> = {
  uiStartup: 'UI Startup',
  load: 'Page load',
  usefulScreenReadyHome: 'Useful Screen Ready',
  usefulScreenReadyUnlock: 'Useful Screen Ready',
  usefulScreenReadyConfirmation: 'Useful Screen Ready',
  loadScripts: 'Load Scripts',
  setupStore: 'Setup Store',
  firstReactRender: 'First Render',
  longTaskTotalDuration: 'Long tasks (total)',
};

const METRIC_MEANINGS: Record<string, string> = {
  uiStartup: 'time from opening the UI until it is ready',
  load: 'browser load event of the home page',
  usefulScreenReadyHome: 'time from opening the home screen until it is useful',
  usefulScreenReadyUnlock:
    'time from opening the unlock screen until it is useful',
  usefulScreenReadyConfirmation:
    'time from opening the confirmation until it is useful',
};

export const metricLabel = (metric: string) => METRIC_LABELS[metric] ?? metric;

// Slack mrkdwn reads these three characters as markup, so commit text must not carry them raw.
const escapeSlack = (text: string) =>
  text.replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;');

function linkPullRequest(subject: string, repository: string): string {
  return subject.replace(
    /\(#(\d+)\)\s*$/u,
    `(<https://github.com/${repository}/pull/$1|#$1>)`,
  );
}

function formatFinding(finding: Finding, scores: BatchResults[]): string {
  const size = Math.abs(finding.pooled.shiftPct).toFixed(1);
  const ms = Math.abs(finding.pooled.shiftMs).toFixed(0);
  const jobs = scores
    .flatMap(
      (batch) =>
        batch[finding.preset][finding.browser].shifts[finding.metric] ?? [],
    )
    .map((shift) => pct(toPercent(shift.logRatio)).replace('%', ''))
    .join(', ');
  const { pooled, first, second } = finding;
  return (
    `• *${presetName(finding.preset)}, ${browserName(finding.browser)}, ${metricLabel(finding.metric)}* (\`${finding.preset}\`, \`${finding.metric}\`, ${METRIC_MEANINGS[finding.metric] ?? 'see breakdown'}): ${ms} ms ${finding.direction} (${size}%)` +
    ` — pooled ${pct(pooled.shiftPct)} [${pct(pooled.lowerPct)}, ${pct(pooled.upperPct)}],` +
    ` batch 1 ${pct(first.shiftPct)}, batch 2 ${pct(second.shiftPct)}\n` +
    `  per job: ${jobs} %`
  );
}

// A shift this large means the metric measures something else now.
const HUGE_SHIFT_PCT = 100;

const FLAG = ':triangular_flag_on_post:';

function breakdownShifts(
  preset: Preset,
  browser: Browser,
  scores: BatchResults[],
) {
  return BREAKDOWN_METRICS.flatMap((metric) => {
    const ratios = scores.flatMap((batch) =>
      (batch[preset][browser].shifts[metric] ?? []).map(
        (shift) => shift.logRatio,
      ),
    );
    const summary = summarizeShifts(ratios);
    return summary ? [{ metric, shiftPct: summary.shiftPct }] : [];
  });
}

function formatBreakdown(
  preset: Preset,
  browser: Browser,
  scores: BatchResults[],
): string {
  const parts = breakdownShifts(preset, browser, scores).map(
    ({ metric, shiftPct }) =>
      `${metricLabel(metric)} ${pct(shiftPct)}${Math.abs(shiftPct) > HUGE_SHIFT_PCT ? ` ${FLAG}` : ''}`,
  );
  return `• *${presetName(preset)}, ${browserName(browser)}* — ${parts.join(', ')}`;
}

// The rule in ms, per browser and verdict metric, for example "Chrome page load 13.5 ms".
export function floorsText(key: 'floorMs' | 'loudMs'): string {
  return perPreset(
    (preset) =>
      BROWSERS.flatMap((browser) =>
        VERDICT_METRICS[preset].map(
          (metric) =>
            `${browserName(browser)} ${metricLabel(metric).toLowerCase()} ${DEFAULT_CONFIG.floors[preset][browser][metric][key].toFixed(1)} ms`,
        ),
      ).join(', '),
    presetName,
  );
}

function teamMention(team: TeamMention): string {
  return team.groupId
    ? `<!subteam^${team.groupId}>`
    : `*${escapeSlack(team.name)}*`;
}

function teamsText(teams: TeamMention[]): string {
  const named = teams.slice(0, MAX_TEAMS).map(teamMention).join(', ');
  const more = teams.length - MAX_TEAMS;
  return more > 0 ? `${named} and ${more} more` : named;
}

function policyText(
  plan: PlanInfo,
  loud: boolean,
  improvementOnly: boolean,
): string {
  if (typeof plan.injectMs === 'number') {
    return `The head build was slowed by ${plan.injectMs} ms on purpose to test the detector. This is not a real change.`;
  }
  if (plan.canary) {
    return 'Head and base are the same build, so this is noise, not a change. Nothing needs fixing in the commit.';
  }
  const size = loud
    ? `At least one metric moved by its large-change size or more (${floorsText('loudMs')})`
    : `At least one metric moved by more than the noise (${floorsText('floorMs')})`;
  if (improvementOnly) {
    return `${size}, all of it faster, and a second batch of runs agreed. Nothing needs fixing, but the commit below is worth a look to see what made it faster.`;
  }
  return `${size}, and a second batch of runs agreed. PRs and releases are not blocked, but the commit below is worth a look.`;
}

type ResultGroup = {
  emoji: string;
  title: string;
  note: string;
  lines: string[];
};

export type ResultSections = {
  measured: string;
  groups: ResultGroup[];
  breakdown: string[];
  // The same groups and breakdown lines of each preset alone, for a view with
  // a section per preset.
  presets: { preset: Preset; groups: ResultGroup[]; breakdown: string[] }[];
  notes: string[];
};

/**
 * The parts of a result message that do not depend on where it is shown, as
 * Slack mrkdwn lines. The Slack message and the pull request comment both
 * start from these.
 *
 * @param input - The scored batches and the decision.
 */
export function resultSections(
  input: Pick<SlackInput, 'plan' | 'first' | 'second' | 'decision'>,
): ResultSections {
  const { plan, first, second, decision } = input;
  const scores = second ? [first, second] : [first];
  const presets = measuredPresets(first);
  const jobs = first[presets[0]].chrome.jobsTotal;
  const measured = `:test_tube: *What was measured*\n${presets.map((preset) => `• Benchmark \`${preset}\`: ${SCENARIOS[preset]}`).join('\n')}\n• Chrome and Firefox, ${scores.length} batch${scores.length === 1 ? '' : 'es'} of ${jobs} paired jobs per browser and benchmark, base and head builds alternating on one runner`;

  const groupsOf = (all: Finding[]): ResultGroup[] => {
    const slower = all.filter((f) => f.direction === 'slower');
    const faster = all.filter((f) => f.direction === 'faster');
    return [
      {
        emoji: ':red_circle:',
        title: 'Large regression',
        note: `${floorsText('loudMs')} or more`,
        findings: slower.filter((f) => f.level === 'loud'),
      },
      {
        emoji: ':large_yellow_circle:',
        title: 'Measurable slowdown',
        note: 'above the noise',
        findings: slower.filter((f) => f.level === 'quiet'),
      },
      {
        emoji: ':star2:',
        title: 'Large improvement',
        note: `${floorsText('loudMs')} or more`,
        findings: faster.filter((f) => f.level === 'loud'),
      },
      {
        emoji: ':star:',
        title: 'Measurable speed-up',
        note: 'above the noise',
        findings: faster.filter((f) => f.level === 'quiet'),
      },
    ]
      .map(({ findings, ...group }) => ({
        ...group,
        lines: findings.map((f) => formatFinding(f, scores)),
      }))
      .filter(({ lines }) => lines.length > 0);
  };

  // A result with no finding still shows where every preset and browser moved.
  const shown = presets.flatMap((preset) =>
    BROWSERS.filter(
      (browser) =>
        decision.findings.length === 0 ||
        decision.findings.some(
          (f) => f.preset === preset && f.browser === browser,
        ),
    ).map((browser) => ({ preset, browser })),
  );
  const breakdownOf = (preset?: Preset) =>
    shown
      .filter((pair) => preset === undefined || pair.preset === preset)
      .map((pair) => formatBreakdown(pair.preset, pair.browser, scores));

  const notes: string[] = [];
  const huge = shown.some(({ preset, browser }) =>
    breakdownShifts(preset, browser, scores).some(
      ({ shiftPct }) => Math.abs(shiftPct) > HUGE_SHIFT_PCT,
    ),
  );
  if (huge) {
    notes.push(
      `_${FLAG} Moved by more than ${HUGE_SHIFT_PCT}%. The commit probably changed what the metric measures, not how fast it is._`,
    );
  }
  if (decision.findings.some((f) => f.direction === 'faster')) {
    notes.push(
      '_A speed-up can also mean the metric stopped timing what it should. Check that the metric still measures the same thing._',
    );
  }
  if (plan.rangeSize > 1) {
    notes.push(
      `_The nearest earlier build is ${plan.rangeSize} commits back, so any of them could be the cause._`,
    );
  }
  if (decision.unmeasured.length > 0) {
    notes.push(
      `_Could not measure: ${decision.unmeasured.map(({ preset, browser }) => `${presetName(preset)} ${browserName(browser)}`).join(', ')}._`,
    );
  }
  return {
    measured,
    groups: groupsOf(decision.findings),
    breakdown: breakdownOf(),
    presets: presets.map((preset) => ({
      preset,
      groups: groupsOf(decision.findings.filter((f) => f.preset === preset)),
      breakdown: breakdownOf(preset),
    })),
    notes,
  };
}

/**
 * Builds the Slack message for a commit that raised a ping, in the style of
 * the yarn audit notification: a headline section, one section per level,
 * then a context line with links.
 *
 * @param input - The detector result and where it ran.
 */
export function buildSlackMessage(input: SlackInput): SlackPayload {
  const { plan, first, second, decision, repository, runUrl, author } = input;
  const loud = decision.ping === 'loud';
  const slower = decision.findings.filter((f) => f.direction === 'slower');
  const faster = decision.findings.filter((f) => f.direction === 'faster');
  const improvementOnly = slower.length === 0 && faster.length > 0;
  const real = typeof plan.injectMs !== 'number' && !plan.canary;
  const scores = second ? [first, second] : [first];
  const short = plan.headSha.slice(0, 7);
  const commitUrl = `https://github.com/${repository}/commit/${plan.headSha}`;
  const baseUrl = `https://github.com/${repository}/commit/${plan.baseSha}`;
  const subject = linkPullRequest(escapeSlack(plan.headSubject), repository);

  let headline = 'a performance change';
  if (typeof plan.injectMs === 'number') {
    headline = 'a dry-run change injected into the head build';
  } else if (plan.canary) {
    headline = 'a false alarm on the A/A canary';
  } else if (improvementOnly) {
    headline = loud
      ? 'a large performance improvement'
      : 'a performance improvement';
  } else if (slower.some((f) => f.level === 'loud')) {
    headline = 'a large performance change';
  }
  let icon = ':warning:';
  if (improvementOnly && real) {
    icon = loud ? ':star2:' : ':star:';
  }

  const section = (text: string): AnyBlock => ({
    type: 'section',
    text: { type: 'mrkdwn', text },
  });

  const blocks: AnyBlock[] = [
    section(
      `${icon} *Performance detector: ${headline}* just hit branch \`main\` on \`${repository}\`\n\n${policyText(plan, loud, improvementOnly)}`,
    ),
    section(
      `:mag: *Commit*\n• <${commitUrl}|${short}> ${subject} — by ${escapeSlack(author)}`,
    ),
  ];

  // Only a real, large slowdown tags anyone; improvements are for a human to celebrate.
  const teams = input.teams ?? [];
  if (real && teams.length > 0 && slower.some((f) => f.level === 'loud')) {
    blocks.push(
      section(
        `:busts_in_silhouette: *Teams that own these changes*\n${teamsText(teams)}`,
      ),
    );
  }

  const sections = resultSections({ plan, first, second, decision });
  blocks.push(section(sections.measured));
  for (const { emoji, title, note, lines } of sections.groups) {
    blocks.push(section(`${emoji} *${title}* (${note})\n${lines.join('\n')}`));
  }
  blocks.push(
    section(
      `:large_blue_circle: *Breakdown* (pooled, for context)\n${sections.breakdown.join('\n')}`,
    ),
  );
  if (sections.notes.length > 0) {
    blocks.push(section(sections.notes.join('\n')));
  }

  blocks.push({
    type: 'context',
    elements: [
      {
        type: 'mrkdwn',
        text: `<${runUrl}|View CI Run> · <${baseUrl}|Base commit ${plan.baseSha.slice(0, 7)}>`,
      },
    ],
  });

  const summary = decision.findings
    .map(
      (finding) =>
        `${browserName(finding.browser)} ${metricLabel(finding.metric)} (${presetName(finding.preset).toLowerCase()}) ${pct(finding.pooled.shiftPct)}`,
    )
    .join(', ');
  return {
    text: `Performance detector: ${headline} at ${short}: ${summary}`,
    blocks,
  };
}
