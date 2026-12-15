import { formatMarker, type Marker } from './pr-request.mts';
import { renderSummary, type PlanInfo } from './report.mts';
import {
  BROWSERS,
  DEFAULT_CONFIG,
  PRESETS,
  VERDICT_METRICS,
  type BatchResults,
  type Decision,
  type Preset,
  type Unmeasured,
} from './score.mts';
import {
  browserName,
  floorsText,
  pct,
  presetName,
  resultSections,
} from './slack.mts';

export type ResultFile = {
  plan: PlanInfo;
  first: BatchResults;
  second?: BatchResults;
  decision: Decision;
};

export type CommentInput = {
  repository: string;
  runUrl: string;
  marker: Omit<Marker, 'status'>;
  // Present when the run produced a result; otherwise `outcome` and `note`
  // say why not. A final outcome (identical builds) is not retried.
  result?: ResultFile;
  outcome?: { icon: string; title: string; final: boolean };
  note?: string;
};

// What the detector decides on; the other metrics only explain it.
const SCOPE_LINE =
  'Only `uiStartup` and `load` decide the verdict of a startup benchmark, and the `usefulScreenReady*` series of its screen that of a Useful Screen Ready benchmark, in Chrome and Firefox; the breakdown is for context. This is a startup benchmark and never blocks a pull request.';

/**
 * Turns the Slack mrkdwn the shared sections are written in into Markdown:
 * `<url|label>` links, single-asterisk bold and `•` bullets.
 *
 * @param text - Slack mrkdwn.
 */
export function toMarkdown(text: string): string {
  return text
    .replace(/<([^|<>\s]+)\|([^<>]+)>/gu, '[$2]($1)')
    .replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/gu, '**$1**')
    .replace(/^• /gmu, '- ');
}

const shortSha = (sha: string) => sha.slice(0, 7);

// The subject is typed by the author, so it goes in a code span, not into Markdown.
const codeSpan = (text: string) => `\`${text.replace(/`/gu, "'")}\``;

// Nothing to compare at all: every preset and browser is unmeasured.
const nothingMeasured = ({ decision }: ResultFile) =>
  decision.unmeasured.length === PRESETS.length * BROWSERS.length;

function headlineOf(result: ResultFile): { icon: string; text: string } {
  const { decision } = result;
  const slower = decision.findings.filter((f) => f.direction === 'slower');
  const faster = decision.findings.filter((f) => f.direction === 'faster');
  const loudest = (list: typeof slower) => list.some((f) => f.level === 'loud');
  if (slower.length > 0) {
    return {
      icon: ':warning:',
      text: loudest(slower) ? 'a large slowdown' : 'a slowdown',
    };
  }
  if (faster.length > 0) {
    return loudest(faster)
      ? { icon: ':star2:', text: 'a large speed-up' }
      : { icon: ':star:', text: 'a speed-up' };
  }
  if (nothingMeasured(result)) {
    return { icon: ':grey_question:', text: 'could not measure' };
  }
  if (decision.unmeasured.length > 0) {
    return {
      icon: ':grey_question:',
      text: 'no change above the noise where it could be measured',
    };
  }
  return { icon: ':white_check_mark:', text: 'no change above the noise' };
}

// The first batch decides whether a browser can be measured; the confirmation batch only when the first looked suspicious.
function unmeasuredCounts(result: ResultFile, entries: Unmeasured[]): string {
  return entries
    .map(({ preset, browser }) => {
      const score = result.first[preset][browser].measurable
        ? result.second?.[preset][browser]
        : result.first[preset][browser];
      return `${presetName(preset)} ${browserName(browser)} ${score?.jobsUsable ?? 0} of ${score?.jobsTotal ?? 0}`;
    })
    .join(', ');
}

// The whole comment, when nothing was measured.
function unmeasuredLine(result: ResultFile): string {
  return `Could not measure: too few benchmark jobs gave usable results (${unmeasuredCounts(result, result.decision.unmeasured)}), so there is nothing to compare. The benchmark runs the harness from \`main\`, so a pull request that has not merged a recent \`main\` can fail it. Merge \`main\` and ask again.`;
}

// One preset's section, when only part of it was measured.
function presetUnmeasuredLine(result: ResultFile, preset: Preset): string {
  const entries = result.decision.unmeasured.filter(
    (entry) => entry.preset === preset,
  );
  return entries.length === 0
    ? ''
    : `:grey_question: Could not measure: too few benchmark jobs gave usable results (${unmeasuredCounts(result, entries)}). Ask again after merging a recent \`main\`.`;
}

function policyLine(result: ResultFile): string {
  const { decision } = result;
  if (nothingMeasured(result)) {
    return unmeasuredLine(result);
  }
  if (decision.findings.length > 0) {
    return `At least one metric moved by more than the noise (${floorsText('floorMs')}), and a second batch of runs agreed.`;
  }
  return `No metric moved by more than the noise (${floorsText('floorMs')}) in what was measured, or a second batch of runs did not confirm it.`;
}

// The shift of each deciding metric of one preset in the first batch, for a preset with no finding to show.
function verdictTable(result: ResultFile, preset: Preset): string {
  const rows = BROWSERS.flatMap((browser) =>
    VERDICT_METRICS[preset].map((metric) => {
      const summary = result.first[preset][browser].metrics[metric]?.summary;
      return summary
        ? `| ${browser} | ${metric} | ${pct(summary.shiftPct)} [${pct(summary.lowerPct)}, ${pct(summary.upperPct)}] | ${Math.round(summary.shiftMs)} ms |`
        : `| ${browser} | ${metric} | n/a | |`;
    }),
  );
  return [
    '| Browser | Metric | Head vs base [95% bounds], first batch | Shift |',
    '|---|---|---|---|',
    ...rows,
  ].join('\n');
}

/**
 * @param verdict - The plan job's reason for measuring nothing; empty when it
 * decided nothing, which means the run failed.
 */
export function explain(
  verdict: string | undefined,
): Pick<CommentInput, 'outcome' | 'note'> {
  if (verdict === 'identical') {
    return {
      outcome: {
        icon: ':white_check_mark:',
        title: 'no change (identical builds)',
        final: true,
      },
      note: 'The head builds the same as the base, so no jobs ran and there is nothing to compare.',
    };
  }
  if (verdict === 'no-base') {
    return {
      outcome: {
        icon: ':grey_question:',
        title: 'no base build',
        final: false,
      },
      note: 'The base branch commit this pull request was built on has no build. Its `Main` workflow run may still be going, or did not finish; ask again after it has built, or merge the base branch into the pull request.',
    };
  }
  if (verdict === 'no-build') {
    return {
      outcome: { icon: ':grey_question:', title: 'no build yet', final: false },
      note: 'No build was found for the pull request head. The `Main` workflow has to finish building this commit first; ask again after its run has finished.',
    };
  }
  return {
    outcome: { icon: ':x:', title: 'the run failed', final: false },
    note: 'The run did not produce a result. The CI run below has the details.',
  };
}

/**
 * The Markdown of the pull request comment, in the shape of the Slack message.
 * Everything between the marker and the footer is replaced on each request.
 *
 * @param input - The result, or the reason there is none.
 */
export function buildPullRequestComment(input: CommentInput): string {
  const { repository, runUrl, result } = input;
  const { head, base } = input.marker;
  const url = (sha: string) => `https://github.com/${repository}/commit/${sha}`;
  const marker = (status: Marker['status']) =>
    formatMarker({ ...input.marker, status });
  const footer = `[View CI run](${runUrl})`;

  if (!result) {
    const { icon, title, final } = input.outcome ?? {
      icon: ':grey_question:',
      title: 'no result',
      final: false,
    };
    return [
      marker(final ? 'done' : 'failed'),
      `## ${icon} Performance test: ${title}`,
      '',
      input.note ?? 'The run did not produce a result.',
      '',
      `Head [${shortSha(head)}](${url(head)}), base [${shortSha(base)}](${url(base)}). ${footer}`,
    ].join('\n');
  }

  const { plan } = result;
  const { icon, text } = headlineOf(result);
  const sections = resultSections(result);
  const { unmeasured } = result.decision;
  // A result with an unmeasured browser can be asked for again.
  const status = unmeasured.length > 0 ? 'failed' : 'done';

  const lines = [
    marker(status),
    `## ${icon} Performance test: ${text}`,
    '',
    policyLine(result),
    '',
    ':mag: **Commit**',
    `- Head [${shortSha(plan.headSha)}](${url(plan.headSha)}) ${codeSpan(plan.headSubject)}`,
    `- Base [${shortSha(plan.baseSha)}](${url(plan.baseSha)}), the base branch commit its build contains`,
    '',
    toMarkdown(sections.measured),
    '',
  ];
  for (const { preset, groups, breakdown } of sections.presets) {
    lines.push(`### ${presetName(preset)} (\`${preset}\`)`, '');
    const presetNothingMeasured =
      unmeasured.filter((entry) => entry.preset === preset).length ===
      BROWSERS.length;
    const unmeasuredNote = presetUnmeasuredLine(result, preset);
    if (unmeasuredNote) {
      lines.push(unmeasuredNote, '');
    }
    if (groups.length === 0 && !presetNothingMeasured) {
      lines.push(verdictTable(result, preset), '');
    }
    for (const { emoji, title, note, lines: findings } of groups) {
      lines.push(
        toMarkdown(`${emoji} *${title}* (${note})`),
        toMarkdown(findings.join('\n')),
        '',
      );
    }
    if (!presetNothingMeasured && breakdown.length > 0) {
      lines.push(
        toMarkdown(':large_blue_circle: *Breakdown* (pooled, for context)'),
        toMarkdown(breakdown.join('\n')),
        '',
      );
    }
  }
  if (sections.notes.length > 0) {
    lines.push(toMarkdown(sections.notes.join('\n')), '');
  }

  // The subject is left out: the author typed it, and it is shown above in a code span.
  const summary = renderSummary({
    ...result,
    plan: { ...result.plan, headSubject: '' },
    config: DEFAULT_CONFIG,
  });
  const resultAt = summary.indexOf('**Result:');
  if (resultAt < 0) {
    throw new Error('The summary has no result line to start the details at');
  }
  const details = summary.slice(resultAt);
  lines.push(
    '<details><summary>Batch tables</summary>',
    '',
    details,
    '',
    '</details>',
    '',
    SCOPE_LINE,
    '',
    footer,
  );
  return lines.join('\n');
}
