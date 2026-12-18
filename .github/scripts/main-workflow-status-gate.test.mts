import { readFileSync } from 'fs';
import path from 'path';
import { parse } from 'yaml';

/**
 * Jobs in `.github/workflows/main.yml` that intentionally do not gate CI.
 * Every other job must be listed in `ci-status-gate.needs`, because a job
 * missing from `needs` can fail (or skip its dependants) without failing CI.
 */
const NON_GATING_JOBS: Record<string, string> = {
  'ai-pr-risk-analysis': 'Advisory analysis only.',
  'deploy-platform-api-docs': 'Runs on pushes to main, after merge.',
  'publish-prerelease': 'Publishes build links; depends on gated jobs.',
  sonarcloud: 'Quality reporting; failures are surfaced by SonarCloud.',
};

const GATE_JOB = 'ci-status-gate';

type Workflow = {
  jobs: Record<string, { needs?: string | string[] }>;
};

const workflow: Workflow = parse(
  readFileSync(path.resolve(__dirname, '../workflows/main.yml'), 'utf8'),
);

const toArray = (needs?: string | string[]): string[] =>
  typeof needs === 'string' ? [needs] : (needs ?? []);

describe(`main.yml ${GATE_JOB}`, () => {
  const jobNames = Object.keys(workflow.jobs);
  const gated = new Set(toArray(workflow.jobs[GATE_JOB]?.needs));

  it('exists', () => {
    expect(jobNames).toContain(GATE_JOB);
  });

  it('needs every job that is not explicitly non-gating', () => {
    const ungated = jobNames.filter(
      (name) =>
        name !== GATE_JOB && !gated.has(name) && !(name in NON_GATING_JOBS),
    );

    // Add these jobs to `ci-status-gate.needs` in main.yml, or to
    // NON_GATING_JOBS above with a reason.
    expect(ungated).toStrictEqual([]);
  });

  it('only lists non-gating jobs that exist and are not gated', () => {
    const stale = Object.keys(NON_GATING_JOBS).filter(
      (name) => !jobNames.includes(name) || gated.has(name),
    );

    expect(stale).toStrictEqual([]);
  });
});
