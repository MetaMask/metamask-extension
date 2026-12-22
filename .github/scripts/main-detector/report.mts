import {
  BREAKDOWN_METRICS,
  BROWSERS,
  PRESETS,
  measuredPresets,
  VERDICT_METRICS,
  type BatchResults,
  type Decision,
  type DetectorConfig,
  type Preset,
  type Verdict,
} from './score.mts';
import type { ShiftSummary } from './stats.mts';

export type PlanInfo = {
  headSha: string;
  headSubject: string;
  baseSha: string;
  // True when base and head are the same build, run as a false-alarm canary.
  canary: boolean;
  // True when head and base are separate builds of the same files, run as a negative control.
  noop?: boolean;
  // Dry run only: milliseconds of busy-wait added to the head build.
  injectMs?: number | null;
  // Number of commits between the base (exclusive) and the head (inclusive).
  rangeSize: number;
  // The one preset a dispatch measured; absent or null when all of them ran.
  preset?: Preset | null;
};

const fmt = (value: number) => `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;

const cell = (summary: ShiftSummary | undefined) =>
  summary
    ? `${fmt(summary.shiftPct)} [${fmt(summary.lowerPct)}, ${fmt(summary.upperPct)}] n=${summary.jobs}`
    : 'n/a';

// Describes every preset, once while they all read the same; `label` names the
// presets when they differ, those that read the same sharing one entry.
export function perPreset(
  describe: (preset: Preset) => string,
  label: (preset: Preset) => string = (preset) => preset,
): string {
  const labelsByText = new Map<string, string[]>();
  for (const preset of PRESETS) {
    const text = describe(preset);
    labelsByText.set(text, [...(labelsByText.get(text) ?? []), label(preset)]);
  }
  const entries = [...labelsByText];
  return entries.length === 1
    ? entries[0][0]
    : entries
        .map(
          ([text, labels]) =>
            `${new Intl.ListFormat('en', { type: 'conjunction' }).format(labels)}: ${text}`,
        )
        .join('; ');
}

const floorsText = (config: DetectorConfig, key: 'floorMs' | 'loudMs') =>
  perPreset((preset) =>
    BROWSERS.flatMap((browser) =>
      VERDICT_METRICS[preset].map(
        (metric) =>
          `${config.floors[preset][browser][metric][key].toFixed(1)} ms ${browser} ${metric}`,
      ),
    ).join(', '),
  );

const verdictCell = (verdict: Verdict) =>
  verdict.level === 'none' ? '' : `${verdict.level} ${verdict.direction}`;

function batchTable(
  title: string,
  scores: BatchResults,
  metrics: (preset: Preset) => readonly string[],
  withVerdict: boolean,
): string[] {
  const lines = [
    `#### ${title}`,
    '',
    withVerdict
      ? '| Preset | Browser | Metric | Head vs base [95% bounds] | Verdict |'
      : '| Preset | Browser | Metric | Head vs base [95% bounds] |',
    withVerdict ? '|---|---|---|---|---|' : '|---|---|---|---|',
  ];
  for (const preset of measuredPresets(scores)) {
    for (const browser of BROWSERS) {
      for (const metric of metrics(preset)) {
        const score = scores[preset][browser].metrics[metric];
        const row = `| ${preset} | ${browser} | ${metric} | ${cell(score.summary)}`;
        lines.push(
          withVerdict ? `${row} | ${verdictCell(score.verdict)} |` : `${row} |`,
        );
      }
    }
  }
  return [...lines, ''];
}

const jobsLine = (title: string, scores: BatchResults) =>
  `${title}: ${measuredPresets(scores)
    .flatMap((preset) =>
      BROWSERS.map(
        (browser) =>
          `${preset} ${browser} ${scores[preset][browser].jobsUsable}/${scores[preset][browser].jobsTotal} jobs usable`,
      ),
    )
    .join(', ')}`;

export function renderSummary(options: {
  plan: PlanInfo;
  first: BatchResults;
  second?: BatchResults;
  decision: Decision;
  config: DetectorConfig;
}): string {
  const { plan, first, second, decision, config } = options;
  const head = plan.headSha.slice(0, 10);
  const lines = [
    '## Main performance detector',
    '',
    `Head \`${head}\` (${plan.headSubject}) against base \`${plan.baseSha.slice(0, 10)}\`${plan.rangeSize > 1 ? `, a range of ${plan.rangeSize} commits` : ''}.`,
    plan.canary
      ? 'This is an A/A canary: base and head are the same build, so any finding is a false alarm.'
      : '',
    plan.noop
      ? 'This is a no-op run: the head build holds the same files as the base, built in a separate Main run, so any finding is a false alarm.'
      : '',
    typeof plan.injectMs === 'number'
      ? `Dry run: the head build was slowed by ${plan.injectMs} ms on purpose.`
      : '',
    plan.preset
      ? `Dispatched with preset \`${plan.preset}\`: only that benchmark was measured.`
      : '',
    '',
    `**Result: ${resultLabel(decision, plan)}**`,
    '',
    `Quiet at a shift of at least ${floorsText(config, 'floorMs')} with the one-sided 95% bound on the same side of zero, confirmed by a second batch; loud from ${floorsText(config, 'loudMs')}.`,
    '',
  ];

  if (decision.findings.length > 0) {
    lines.push(
      '| Preset | Browser | Metric | Direction | First batch | Second batch | Pooled |',
      '|---|---|---|---|---|---|---|',
      ...decision.findings.map(
        (finding) =>
          `| ${finding.preset} | ${finding.browser} | ${finding.metric} | ${finding.level} ${finding.direction} | ${cell(finding.first)} | ${cell(finding.second)} | ${cell(finding.pooled)} |`,
      ),
      '',
    );
  }
  if (decision.unmeasured.length > 0) {
    lines.push(
      `Could not measure: ${decision.unmeasured.map(({ preset, browser }) => `${preset} ${browser}`).join(', ')} (too few usable jobs in a batch).`,
      '',
    );
  }

  lines.push(jobsLine('First batch', first));
  if (second) {
    lines.push(jobsLine('Confirmation batch', second));
  }
  lines.push(
    '',
    ...batchTable(
      'First batch',
      first,
      (preset) => VERDICT_METRICS[preset],
      true,
    ),
    ...(second
      ? batchTable(
          'Confirmation batch',
          second,
          (preset) => VERDICT_METRICS[preset],
          true,
        )
      : []),
    ...batchTable(
      'Where it comes from (first batch)',
      first,
      () => BREAKDOWN_METRICS,
      false,
    ),
  );
  return lines.join('\n');
}

export function resultLabel(decision: Decision, plan: PlanInfo): string {
  if (decision.ping !== 'none') {
    const metrics = [
      ...new Set(
        decision.findings.map(
          (finding) =>
            `${finding.preset} ${finding.browser} ${finding.metric} ${finding.direction}`,
        ),
      ),
    ].join(', ');
    return `${decision.ping} ping${plan.canary ? ' (false alarm: canary)' : ''}: ${metrics}`;
  }
  return decision.unmeasured.length > 0
    ? 'could not measure'
    : 'no change detected';
}
