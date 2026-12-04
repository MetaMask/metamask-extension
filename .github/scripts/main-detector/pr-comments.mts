/**
 * Reads and writes the performance test comment on a pull request through
 * the `gh` CLI. The comment is the bot's own, found by its marker.
 */
import { execFileSync } from 'node:child_process';

// The author of comments made with the workflow's GITHUB_TOKEN. Only these are
// updated, so a pasted marker in someone else's comment is never overwritten.
const BOT = 'github-actions[bot]';

function gh(args: string[], input?: unknown): string {
  return execFileSync('gh', args, {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    input: input === undefined ? undefined : JSON.stringify(input),
  }).trim();
}

export type BotComment = { id: number; body: string };

/**
 * @param repository - owner/name.
 * @param pr - Pull request number.
 * @returns The newest performance test comment by the bot, if any.
 */
export function findBotComment(
  repository: string,
  pr: string,
): BotComment | undefined {
  const text = gh([
    'api',
    '--paginate',
    `repos/${repository}/issues/${pr}/comments?per_page=100`,
    '--jq',
    `.[] | select(.user.login == "${BOT}" and (.body | contains("<!-- performance-test "))) | {id, body}`,
  ]);
  const comments = text
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as BotComment);
  return comments.at(-1);
}

/**
 * Updates the bot's performance test comment, or creates it.
 *
 * @param repository - owner/name.
 * @param pr - Pull request number.
 * @param body - The new comment text.
 */
export function upsertComment(
  repository: string,
  pr: string,
  body: string,
): void {
  const existing = findBotComment(repository, pr);
  if (existing) {
    gh(
      [
        'api',
        '--method',
        'PATCH',
        `repos/${repository}/issues/comments/${existing.id}`,
        '--input',
        '-',
      ],
      { body },
    );
  } else {
    postComment(repository, pr, body);
  }
}

export function postComment(
  repository: string,
  pr: string,
  body: string,
): void {
  gh(
    [
      'api',
      '--method',
      'POST',
      `repos/${repository}/issues/${pr}/comments`,
      '--input',
      '-',
    ],
    { body },
  );
}

export function react(
  repository: string,
  commentId: string,
  content: string,
): void {
  gh([
    'api',
    '--method',
    'POST',
    `repos/${repository}/issues/comments/${commentId}/reactions`,
    '-f',
    `content=${content}`,
  ]);
}

export { gh };
