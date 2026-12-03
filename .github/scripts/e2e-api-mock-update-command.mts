/* eslint-disable @typescript-eslint/naming-convention -- GitHub REST parameter names */
import { execFileSync } from 'node:child_process';
import type * as actionsCore from '@actions/core';
import type * as actionsGithub from '@actions/github';
import type { GitHub } from '@actions/github/lib/utils';

/**
 * Steps of the "Update E2E API mocks" workflow, which runs when a team member
 * comments `@metamaskbot update-api-mocks` on a pull request. The sync itself
 * runs without a token (`yarn test:e2e:sync-api-mocks`); the only step with a
 * write token is `commitUpdatedApiMocks`, and it commits nothing but the
 * fixtures in `api-responses/`.
 */

const FIXTURES_DIR = 'test/e2e/mock-response-data/api-responses';
const COMMIT_MESSAGE = 'Update E2E API mocks';
const BOT_NAME = 'MetaMask Bot';
const BOT_EMAIL = 'metamaskbot@users.noreply.github.com';

type Core = Pick<typeof actionsCore, 'setOutput' | 'info'>;
type Context = typeof actionsGithub.context;
type Octokit = InstanceType<typeof GitHub>;

type Options = { core: Core; context: Context; github: Octokit };

export type CommitDecision = 'moved' | 'unchanged' | 'unexpected' | 'commit';

/**
 * What the commit step does with the downloaded fixtures.
 *
 * @param state - What the checkout looks like after the fixtures are copied in.
 * @param state.headSha - The pull request branch head now.
 * @param state.expectedSha - The head the sync ran against.
 * @param state.changedFiles - Paths git reports as changed.
 * @returns `moved` when the branch moved since the sync ran, `unexpected` when
 * a path outside the fixtures changed, `unchanged` when nothing changed, and
 * `commit` otherwise.
 */
export function decideCommit({
  headSha,
  expectedSha,
  changedFiles,
}: {
  headSha: string;
  expectedSha: string;
  changedFiles: string[];
}): CommitDecision {
  if (headSha !== expectedSha) {
    return 'moved';
  }
  if (changedFiles.length === 0) {
    return 'unchanged';
  }
  const isFixture = (file: string) =>
    file.startsWith(`${FIXTURES_DIR}/`) &&
    file.endsWith('.json') &&
    !file.slice(FIXTURES_DIR.length + 1).includes('/');
  return changedFiles.every(isFixture) ? 'commit' : 'unexpected';
}

const git = (...args: string[]): string =>
  execFileSync('git', args, { encoding: 'utf8' });

/**
 * Reads the pull request, tells the later jobs which branch and commit to use,
 * and reacts to the comment when the pull request is in this repository.
 *
 * @param options - The github-script objects.
 * @param options.core - Actions core.
 * @param options.context - Workflow context.
 * @param options.github - Authenticated Octokit.
 */
export async function inspectPullRequest({
  core,
  context,
  github,
}: Options): Promise<void> {
  const { owner, repo } = context.repo;
  const { data: pullRequest } = await github.rest.pulls.get({
    owner,
    repo,
    pull_number: context.issue.number,
  });
  const sameRepo = pullRequest.head.repo?.full_name === `${owner}/${repo}`;
  core.setOutput('branch', pullRequest.head.ref);
  core.setOutput('sha', pullRequest.head.sha);
  core.setOutput('same-repo', String(sameRepo));
  if (sameRepo) {
    await github.rest.reactions.createForIssueComment({
      owner,
      repo,
      comment_id: context.payload.comment?.id as number,
      content: '+1',
    });
  }
}

/**
 * Commits the fixtures the sync produced to the pull request branch and says
 * so on the pull request. Runs in a checkout of the branch, after the
 * `api-responses/` artifact was downloaded over it.
 *
 * @param options - The github-script objects.
 * @param options.core - Actions core.
 * @param options.context - Workflow context.
 * @param options.github - Authenticated Octokit.
 */
export async function commitUpdatedApiMocks({
  core,
  context,
  github,
}: Options): Promise<void> {
  const { owner, repo } = context.repo;
  const comment = (body: string) =>
    github.rest.issues.createComment({
      owner,
      repo,
      issue_number: context.issue.number,
      body,
    });

  git('add', FIXTURES_DIR);
  const changedFiles = git('diff', '--cached', '--name-only')
    .split('\n')
    .filter(Boolean);
  const decision = decideCommit({
    headSha: git('rev-parse', 'HEAD').trim(),
    expectedSha: process.env.PR_SHA ?? '',
    changedFiles,
  });
  core.info(`Decision: ${decision}`);

  if (decision === 'moved') {
    await comment(
      'The pull request branch changed while the API mocks were being synced, so nothing was committed. Comment `@metamaskbot update-api-mocks` again.',
    );
  } else if (decision === 'unexpected') {
    await comment(
      `The sync changed files outside \`${FIXTURES_DIR}/*.json\`, so nothing was committed: ${changedFiles.join(', ')}`,
    );
  } else if (decision === 'unchanged') {
    await comment('No E2E API mock changes detected.');
  } else {
    git('config', 'user.name', BOT_NAME);
    git('config', 'user.email', BOT_EMAIL);
    git('commit', '-m', COMMIT_MESSAGE);
    git('push');
    await comment(
      `E2E API mocks updated (${changedFiles.length} fixture${changedFiles.length === 1 ? '' : 's'}). The sync changes shapes only; review the placeholder values.`,
    );
  }
}

/**
 * Says that the update failed, with a link to the run.
 *
 * @param options - The github-script objects.
 * @param options.context - Workflow context.
 * @param options.github - Authenticated Octokit.
 */
export async function commentFailure({
  context,
  github,
}: Pick<Options, 'context' | 'github'>): Promise<void> {
  const { owner, repo } = context.repo;
  const runUrl = `${context.serverUrl}/${owner}/${repo}/actions/runs/${context.runId}`;
  await github.rest.issues.createComment({
    owner,
    repo,
    issue_number: context.issue.number,
    body: `E2E API mocks update failed. You can [review the logs or retry the update here](${runUrl}).`,
  });
}
