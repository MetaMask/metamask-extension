/**
 * Usage: COMMENT_BODY=... node .github/scripts/main-detector/pr-gate-cli.mts --pr N --comment-id ID --actor LOGIN
 *          --run-url URL [--github-output FILE]
 * Decides whether a `@metamaskbot performance-test` comment starts a run. It
 * checks the commenter's permission and the pull request, finds the head and
 * its merge base, posts a "running" comment and reacts with a thumbs up.
 * Outputs: run, head_sha, base_sha. Needs `gh`, with GH_TOKEN allowed to
 * comment on pull requests.
 */
import fs from 'node:fs';
import { parseArgs } from 'node:util';
import { ghApi } from '../shared/gh-api.mts';
import { REPOSITORY } from './build-source.mts';
import {
  collapseComment,
  findBotComment,
  findRequestComments,
  postComment,
  react,
} from './pr-comments.mts';
import {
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
      console.log(`::warning::Could not react to the comment: ${error}`);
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
      jq: '{state, head: .head.sha, headRepo: .head.repo.full_name, baseRef: .base.ref}',
    }),
  );
  const mergeBase = ghApi(
    `repos/${repository}/compare/${pull.baseRef}...${pull.head}`,
    {
      jq: '.merge_base_commit.sha',
    },
  ).trim();

  const existing = findBotComment(repository, pr);
  const today = new Date().toISOString().slice(0, 10);
  const decision = decideRequest({
    permission,
    sameRepo: pull.headRepo === repository,
    open: pull.state === 'open',
    head: pull.head,
    base: mergeBase,
    existing: existing ? parseMarker(existing.body) : undefined,
    today,
  });

  if (!decision.run) {
    if (decision.reply) {
      postComment(repository, pr, decision.reply);
      tryReact('confused');
    } else {
      // Already measured: the result is in the comment above, so hide this request.
      tryReact('+1');
      try {
        collapseComment(
          ghApi(`repos/${repository}/issues/comments/${commentId}`, {
            jq: '.node_id',
          }).trim(),
        );
      } catch (error) {
        console.log(`::warning::Could not collapse the request: ${error}`);
      }
    }
    stop();
    return;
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
        day: today,
        count: decision.count,
      }),
      '## :hourglass_flowing_sand: Performance test running',
      '',
      `Measuring head \`${pull.head.slice(0, 7)}\` against \`${mergeBase.slice(0, 7)}\`, the \`${pull.baseRef}\` commit this pull request last merged. [View CI run](${values['run-url']})`,
    ].join('\n'),
  );
  // The previous result and the earlier requests, so only the newest pair shows.
  const earlier = [
    ...(existing ? [existing] : []),
    ...findRequestComments(repository, pr, Number(commentId)),
  ];
  for (const comment of earlier) {
    try {
      collapseComment(comment.nodeId);
    } catch (error) {
      console.log(`::warning::Could not collapse an earlier comment: ${error}`);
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
