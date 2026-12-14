/**
 * Usage: COMMENT_BODY=... node .github/scripts/main-detector/pr-gate-cli.mts --pr N --comment-id ID --actor LOGIN
 *          --run-url URL [--github-output FILE]
 * Decides whether a `@metamaskbot test-performance` comment starts a run. It
 * checks the commenter's permission and the pull request, finds the head and
 * the base commit its build contains, posts a "running" comment and reacts
 * with a thumbs up.
 * Outputs: run, head_sha, base_sha. Needs `gh`, with GH_TOKEN allowed to
 * comment on pull requests.
 */
import fs from 'node:fs';
import { parseArgs } from 'node:util';
import { ghApi } from '../shared/gh-api.mts';
import { findBuiltOnto } from './build-base.mts';
import { REPOSITORY } from './build-source.mts';
import {
  collapseComment,
  findBotComment,
  findRequestComments,
  postComment,
  react,
  type PrComment,
} from './pr-comments.mts';
import {
  RUNNING_STALE_MINUTES,
  decideRequest,
  formatMarker,
  isCommand,
  parseMarker,
} from './pr-request.mts';

function setOutputs(file: string | undefined, values: Record<string, string>) {
  if (file) {
    fs.appendFileSync(
      file,
      Object.entries(values)
        .map(([name, value]) => `${name}=${value}\n`)
        .join(''),
    );
  }
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      pr: { type: 'string' },
      'comment-id': { type: 'string' },
      actor: { type: 'string' },
      'run-url': { type: 'string', default: '' },
      'github-output': { type: 'string' },
    },
  });
  const { pr, actor } = values;
  const commentId = values['comment-id'];
  if (!pr || !commentId || !actor) {
    throw new Error('--pr, --comment-id and --actor are required');
  }
  const repository = process.env.GITHUB_REPOSITORY ?? REPOSITORY;
  const stop = () => setOutputs(values['github-output'], { run: 'false' });

  // A reaction is a courtesy; failing to add one must not stop the test.
  const tryReact = (content: string) => {
    try {
      react(repository, commentId, content);
    } catch (error) {
      console.log(
        `::warning::Could not react to the comment: ${String(error)}`,
      );
    }
  };

  // The workflow only checks the start of the comment; the whole text must be the command.
  if (!isCommand(process.env.COMMENT_BODY ?? '')) {
    stop();
    return;
  }

  const permission = ghApi(
    `repos/${repository}/collaborators/${actor}/permission`,
    {
      jq: '.permission',
    },
  ).trim();
  const pull = JSON.parse(
    ghApi(`repos/${repository}/pulls/${pr}`, {
      jq: '{state, head: .head.sha, headRepo: .head.repo.full_name, baseRef: .base.ref, baseSha: .base.sha}',
    }),
  );
  // With no build yet, the merge base stands in, and the run reports no-build.
  const mergeBase =
    findBuiltOnto(repository, pull.head) ??
    ghApi(`repos/${repository}/compare/${pull.baseSha}...${pull.head}`, {
      jq: '.merge_base_commit.sha',
    }).trim();

  const existing = findBotComment(repository, pr);
  const existingMarker = existing ? parseMarker(existing.body) : undefined;
  const existingAgeMinutes = existing
    ? (Date.now() - Date.parse(existing.createdAt)) / 60000
    : undefined;
  const decision = decideRequest({
    permission,
    sameRepo: pull.headRepo === repository,
    open: pull.state === 'open',
    head: pull.head,
    base: mergeBase,
    existing: existingMarker,
    existingAgeMinutes,
  });

  if (!decision.run) {
    if (decision.kind === 'refused' && decision.reply) {
      postComment(repository, pr, decision.reply);
    }
    tryReact(decision.kind === 'refused' ? 'confused' : '+1');
    if (decision.kind === 'duplicate') {
      // The result is, or soon will be, in the comment above, so hide this request.
      try {
        collapseComment(
          ghApi(`repos/${repository}/issues/comments/${commentId}`, {
            jq: '.node_id',
          }).trim(),
        );
      } catch (error) {
        console.log(
          `::warning::Could not collapse the request: ${String(error)}`,
        );
      }
    }
    stop();
    return;
  }

  // Found before the new comment is posted, so a failed lookup cannot leave a
  // "running" comment with no run behind it. Requests before the previous
  // comment were collapsed when it was posted. A comment whose run is still
  // going stays visible, because that run is about to write its result there.
  const runStillGoing =
    existingMarker?.status === 'running' &&
    (existingAgeMinutes ?? Infinity) < RUNNING_STALE_MINUTES;
  let earlier: PrComment[] = [];
  try {
    earlier = [
      ...(existing && !runStillGoing ? [existing] : []),
      ...findRequestComments(
        repository,
        pr,
        Number(commentId),
        existing?.id ?? 0,
      ),
    ];
  } catch (error) {
    console.log(
      `::warning::Could not list the earlier comments: ${String(error)}`,
    );
  }

  // A new comment at the bottom, so it is seen; the report job edits it into the result.
  postComment(
    repository,
    pr,
    [
      formatMarker({
        head: pull.head,
        base: mergeBase,
        status: 'running',
      }),
      '## :hourglass_flowing_sand: Performance test running',
      '',
      `Measuring head \`${pull.head.slice(0, 7)}\` against \`${mergeBase.slice(0, 7)}\`, the \`${pull.baseRef}\` commit its build contains. [View CI run](${values['run-url']})`,
    ].join('\n'),
  );
  for (const comment of earlier) {
    try {
      collapseComment(comment.nodeId);
    } catch (error) {
      console.log(
        `::warning::Could not collapse an earlier comment: ${String(error)}`,
      );
    }
  }
  tryReact('+1');
  setOutputs(values['github-output'], {
    run: 'true',
    // Workflow output names.
    // eslint-disable-next-line @typescript-eslint/naming-convention
    head_sha: pull.head,
    // eslint-disable-next-line @typescript-eslint/naming-convention
    base_sha: mergeBase,
  });
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
