/* eslint-disable @typescript-eslint/naming-convention -- GitHub REST parameter names */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import type * as actionsCore from '@actions/core';
import type * as actionsGithub from '@actions/github';
import type { GitHub } from '@actions/github/lib/utils';
import type {
  SyncReport,
  SyncReportRow,
} from '../../test/e2e/mock-response-data/sync-api-mocks.ts';

/**
 * Decisions of the "Sync E2E API Mocks" workflow. `yarn
 * test:e2e:sync-api-mocks --report <file>` writes the report; this file turns
 * it into the job summary, the failing check and the weekly pull request.
 */

const REPORT_PATH = 'sync-report.json';
const DIFF_PATH = 'e2e-api-mock-drift.diff';
const FIXTURES_DIR = 'test/e2e/mock-response-data/api-responses';
const SYNC_COMMAND = 'yarn test:e2e:sync-api-mocks';
const UPDATE_COMMAND = '@metamaskbot update-api-mocks';

const WEEKLY_BRANCH = 'sync/e2e-api-mocks';
const WEEKLY_TITLE = 'test: align E2E API mocks with live response shapes';
const BOT_NAME = 'github-actions[bot]';
const BOT_EMAIL = '41898282+github-actions[bot]@users.noreply.github.com';
const SKIPPED_MARKER = '<!-- e2e-api-mock-sync-skipped -->';

type Core = Pick<
  typeof actionsCore,
  'setFailed' | 'setOutput' | 'summary' | 'info'
>;
type Context = typeof actionsGithub.context;
type Octokit = InstanceType<typeof GitHub>;

export type SyncMode = 'pull_request' | 'weekly';

export type Commit = { commit: { author?: { email?: string } | null } };

const git = (...args: string[]): string =>
  execFileSync('git', args, { encoding: 'utf8' });

export const readReport = (path: string = REPORT_PATH): SyncReport =>
  JSON.parse(readFileSync(path, 'utf8')) as SyncReport;

const drifted = (report: SyncReport): SyncReportRow[] =>
  report.rows.filter(({ status }) => status === 'changed');

/**
 * Failures of one run. Drift fails a pull request only on a row that pull
 * request changed. A refused write fails on a blocking row. A fetch that will
 * not recover (a 4xx) fails on a blocking row, so a new definition with a
 * wrong sync URL is caught here; a retryable one fails only the weekly run.
 *
 * @param report - The sync report.
 * @param mode - The workflow job.
 * @returns One message per failing row.
 */
export function findFailures(report: SyncReport, mode: SyncMode): string[] {
  const failures: string[] = [];
  for (const row of report.rows) {
    if (!row.blocking) {
      continue;
    }
    if (row.status === 'changed' && mode === 'pull_request') {
      failures.push(
        `${row.id}: the fixture differs from the live response (${row.change}). Run \`${SYNC_COMMAND}\` and commit the result, or comment \`${UPDATE_COMMAND}\` on the pull request.`,
      );
    } else if (row.status === 'refused') {
      failures.push(`${row.id}: write refused. ${row.warning}`);
    } else if (
      row.status === 'fetch-failed' &&
      (mode === 'weekly' || row.retryable === false)
    ) {
      failures.push(`${row.id}: fetch failed (${row.warning}) for ${row.url}`);
    }
  }
  return failures;
}

const rowLine = (row: SyncReportRow): string =>
  `- **${row.id}** (\`${row.url.split('?')[0]}\`): ${row.change ?? row.warning}`;

/**
 * The markdown for the job summary and the weekly pull request.
 *
 * @param report - The sync report.
 * @param mode - The workflow job.
 * @param failures - What `findFailures` returned.
 * @param diffStat - `git diff --stat` after the sync.
 * @returns Markdown.
 */
export function formatSummary(
  report: SyncReport,
  mode: SyncMode,
  failures: string[],
  diffStat: string,
): string {
  const sections: string[] = ['### E2E API mock sync'];
  const changed = drifted(report);
  const blocking = changed.filter(({ blocking: isBlocking }) => isBlocking);
  const others = changed.filter(({ blocking: isBlocking }) => !isBlocking);
  if (changed.length === 0 && failures.length === 0) {
    sections.push('The fixtures match the live response shapes.');
  }
  if (failures.length > 0) {
    sections.push(
      `#### Failures\n\n${failures.map((failure) => `- ${failure}`).join('\n')}`,
    );
  }
  if (mode === 'pull_request') {
    if (blocking.length > 0) {
      sections.push(
        `#### Drift in mocks this pull request changed\n\n${blocking.map(rowLine).join('\n')}`,
      );
    }
    if (others.length > 0) {
      sections.push(
        `#### Drift in other mocks (does not fail the check)\n\nThe weekly sync updates these.\n\n${others.map(rowLine).join('\n')}`,
      );
    }
  } else if (changed.length > 0) {
    sections.push(`#### Drift\n\n${changed.map(rowLine).join('\n')}`);
  }
  const warnings = report.rows.filter(
    ({ status }) => status === 'skipped' || status === 'fetch-failed',
  );
  if (warnings.length > 0) {
    sections.push(
      `#### Not compared\n\n${warnings.map((row) => `- **${row.id}** (${row.status}): ${row.warning}`).join('\n')}`,
    );
  }
  if (diffStat.trim() !== '') {
    sections.push(`\`\`\`\n${diffStat.trim()}\n\`\`\``);
  }
  if (mode === 'pull_request' && changed.length > 0) {
    sections.push(
      `Run \`${SYNC_COMMAND}\`, review the placeholder values and commit the result, or comment \`${UPDATE_COMMAND}\` and the bot commits it. The full diff is the \`e2e-api-mock-drift\` artifact.`,
    );
  }
  return sections.join('\n\n');
}

/**
 * Authors of commits that the bot did not make.
 *
 * @param commits - The commits on the weekly branch that are not on main.
 * @returns The emails of the other authors.
 */
export function foreignAuthors(commits: Commit[]): string[] {
  return [
    ...new Set(
      commits
        .map(({ commit }) => commit.author?.email ?? 'unknown')
        .filter((email) => email !== BOT_EMAIL),
    ),
  ];
}

/**
 * What the weekly job does with the review branch.
 *
 * A branch with commits the bot did not make is never overwritten. With an
 * open pull request the job comments there. Without one (for example the
 * pull request was closed unmerged, and branches are only deleted on merge)
 * nobody would see a comment, so the job fails until someone deals with it.
 *
 * @param state - The branch state.
 * @param state.foreignAuthors - Authors of commits the bot did not make.
 * @param state.hasPullRequest - Whether the branch has an open pull request.
 * @returns `push`, `comment` or `fail`.
 */
export function decideBranchAction({
  foreignAuthors: others,
  hasPullRequest,
}: {
  foreignAuthors: string[];
  hasPullRequest: boolean;
}): 'push' | 'comment' | 'fail' {
  if (others.length === 0) {
    return 'push';
  }
  return hasPullRequest ? 'comment' : 'fail';
}

/**
 * The weekly pull request description.
 *
 * @param summary - The `formatSummary` markdown.
 * @param checks - Outcome of the checks run on the aligned fixtures.
 * @param checks.tsc - Outcome of `yarn lint:tsc`.
 * @param checks.unit - Outcome of the `api-responses` unit tests.
 * @returns The pull request body.
 */
export function weeklyPullRequestBody(
  summary: string,
  { tsc, unit }: { tsc: string; unit: string },
): string {
  const failed = [
    tsc === 'success' ? undefined : '`yarn lint:tsc`',
    unit === 'success' ? undefined : 'the `api-responses` unit tests',
  ].filter(Boolean);
  const checkResult =
    failed.length === 0
      ? '`yarn lint:tsc` and the `api-responses` unit tests pass on this branch.'
      : `**${failed.join(' and ')} fail on this branch.** A fixture dropped a field the wallet reads, or a test needs the new placeholder. Push a fix to this branch; the weekly run does not overwrite commits it did not make.`;
  return `## **Description**

Weekly shape sync of the E2E API mocks from \`${SYNC_COMMAND}\`. Values the tests assert are pinned in \`mock-e2e.js\`, so only response shapes change.

${checkResult}

This pull request is pushed with the workflow \`GITHUB_TOKEN\`, so GitHub holds its workflow runs until a maintainer approves them.

${summary}

## **Changelog**

CHANGELOG entry: null

## **Related issues**

Fixes: N/A

## **Manual testing steps**

1. Check out this branch and run \`${SYNC_COMMAND}\`. It prints \`No API changes detected\`.
2. Run \`yarn lint:tsc\`. It passes.

<!--
## **Screenshots/Recordings**

### **Before**

### **After**
-->

## **Pre-merge author checklist**

- [x] Opened by the weekly sync workflow.

## **Pre-merge reviewer checklist**

- [ ] I've reviewed the shape changes and the CI results.
`;
}

type Options = { core: Core };

/**
 * Pull request: fetches the merge base, so the sync can tell which rows the
 * pull request changed. Sets the `sha` output.
 *
 * @param options - The github-script objects.
 * @param options.core - Actions core.
 * @param options.context - Workflow context.
 * @param options.github - Authenticated Octokit.
 */
export async function findMergeBase({
  core,
  context,
  github,
}: Options & { context: Context; github: Octokit }): Promise<void> {
  const pullRequest = context.payload.pull_request;
  if (!pullRequest) {
    throw new Error('Not a pull request event');
  }
  const { data } = await github.rest.repos.compareCommitsWithBasehead({
    ...context.repo,
    basehead: `${pullRequest.base.sha}...${pullRequest.head.sha}`,
  });
  const { sha } = data.merge_base_commit;
  git('fetch', '--no-tags', '--depth=1', 'origin', sha);
  core.setOutput('sha', sha);
}

/**
 * Pull request: summary, the fixture diff for the artifact, and the check
 * result.
 *
 * @param options - The github-script objects.
 * @param options.core - Actions core.
 */
export async function reportPullRequest({ core }: Options): Promise<void> {
  const report = readReport();
  const failures = findFailures(report, 'pull_request');
  writeFileSync(DIFF_PATH, git('diff'));
  await core.summary
    .addRaw(
      formatSummary(report, 'pull_request', failures, git('diff', '--stat')),
      true,
    )
    .write();
  if (failures.length > 0) {
    core.setFailed(failures.join('\n'));
  }
}

/**
 * Weekly: summary, and the `drift` output that gates the checks and the pull
 * request. Failing rows fail the job after the pull request is opened.
 *
 * @param options - The github-script objects.
 * @param options.core - Actions core.
 */
export async function reportWeekly({ core }: Options): Promise<void> {
  const report = readReport();
  const failures = findFailures(report, 'weekly');
  await core.summary
    .addRaw(
      formatSummary(report, 'weekly', failures, git('diff', '--stat')),
      true,
    )
    .write();
  core.setOutput('drift', String(drifted(report).length > 0));
  if (failures.length > 0) {
    core.setFailed(failures.join('\n'));
  }
}

/**
 * Weekly: commits the aligned fixtures to the review branch and opens or
 * updates its pull request. When the branch has commits the bot did not make,
 * it is left alone and the pull request gets a comment instead.
 *
 * @param options - The github-script objects.
 * @param options.core - Actions core.
 * @param options.context - Workflow context.
 * @param options.github - Authenticated Octokit.
 */
export async function openWeeklyPullRequest({
  core,
  context,
  github,
}: Options & { context: Context; github: Octokit }): Promise<void> {
  const { owner, repo } = context.repo;
  const report = readReport();
  const summary = formatSummary(
    report,
    'weekly',
    findFailures(report, 'weekly'),
    git('diff', '--stat'),
  );
  const body = weeklyPullRequestBody(summary, {
    tsc: process.env.TSC_OUTCOME ?? 'skipped',
    unit: process.env.UNIT_OUTCOME ?? 'skipped',
  });

  const { data: existing } = await github.rest.pulls.list({
    owner,
    repo,
    head: `${owner}:${WEEKLY_BRANCH}`,
    base: 'main',
    state: 'open',
  });
  const [pullRequest] = existing;

  let branchExists = true;
  try {
    git('ls-remote', '--exit-code', '--heads', 'origin', WEEKLY_BRANCH);
  } catch {
    branchExists = false;
  }

  if (branchExists) {
    const { data } = await github.rest.repos.compareCommitsWithBasehead({
      owner,
      repo,
      basehead: `main...${WEEKLY_BRANCH}`,
    });
    const others = foreignAuthors(data.commits);
    const action = decideBranchAction({
      foreignAuthors: others,
      hasPullRequest: pullRequest !== undefined,
    });
    if (action === 'comment' && pullRequest) {
      await upsertSkippedComment({
        github,
        owner,
        repo,
        number: pullRequest.number,
        body: `${SKIPPED_MARKER}\nThe weekly sync found new drift but did not update this branch, because it has commits the bot did not make (${others.join(', ')}). Rebase or merge main yourself, run \`${SYNC_COMMAND}\`, or delete the branch to let the next run recreate it.\n\n${summary}`,
      });
    }
    if (action === 'fail') {
      core.setFailed(
        `${WEEKLY_BRANCH} has commits by ${others.join(', ')} and no open pull request, so the weekly sync cannot update it. Open a pull request for it, or delete the branch to let the next run recreate it.`,
      );
    }
    if (action !== 'push') {
      core.info(`${WEEKLY_BRANCH} was not updated (${action})`);
      return;
    }
  }

  git('config', 'user.name', BOT_NAME);
  git('config', 'user.email', BOT_EMAIL);
  git('checkout', '-B', WEEKLY_BRANCH);
  git('add', FIXTURES_DIR);
  git('commit', '-m', WEEKLY_TITLE);
  if (branchExists) {
    // The checkout is a shallow clone of main, so the lease ref does not
    // exist until this fetch.
    git(
      'fetch',
      'origin',
      `${WEEKLY_BRANCH}:refs/remotes/origin/${WEEKLY_BRANCH}`,
    );
    git(
      'push',
      `--force-with-lease=refs/heads/${WEEKLY_BRANCH}:refs/remotes/origin/${WEEKLY_BRANCH}`,
      'origin',
      `HEAD:refs/heads/${WEEKLY_BRANCH}`,
    );
  } else {
    git('push', '-u', 'origin', `HEAD:refs/heads/${WEEKLY_BRANCH}`);
  }

  let number: number;
  if (pullRequest) {
    number = pullRequest.number;
    await github.rest.pulls.update({
      owner,
      repo,
      pull_number: number,
      body,
    });
  } else {
    const { data } = await github.rest.pulls.create({
      owner,
      repo,
      base: 'main',
      head: WEEKLY_BRANCH,
      title: WEEKLY_TITLE,
      body,
    });
    number = data.number;
  }
  await github.rest.issues.addLabels({
    owner,
    repo,
    issue_number: number,
    labels: ['team-qa', 'no-changelog'],
  });
  core.info(`Updated #${number}`);
}

async function upsertSkippedComment({
  github,
  owner,
  repo,
  number,
  body,
}: {
  github: Octokit;
  owner: string;
  repo: string;
  number: number;
  body: string;
}): Promise<void> {
  const comments = await github.paginate(github.rest.issues.listComments, {
    owner,
    repo,
    issue_number: number,
  });
  const previous = comments.find((comment) =>
    comment.body?.startsWith(SKIPPED_MARKER),
  );
  if (previous) {
    await github.rest.issues.updateComment({
      owner,
      repo,
      comment_id: previous.id,
      body,
    });
  } else {
    await github.rest.issues.createComment({
      owner,
      repo,
      issue_number: number,
      body,
    });
  }
}
