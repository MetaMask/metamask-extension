/**
 * Reads and writes the performance test comment on a pull request. The
 * comment is the bot's own, found by its marker.
 */
import { ghApi } from '../shared/gh-api.mts';

// The author of comments made with the workflow's GITHUB_TOKEN. Only these are
// updated, so a pasted marker in someone else's comment is never overwritten.
const BOT = 'github-actions[bot]';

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
  const text = ghApi(`repos/${repository}/issues/${pr}/comments?per_page=100`, {
    paginate: true,
    jq: `.[] | select(.user.login == "${BOT}" and (.body | contains("<!-- performance-test "))) | {id, body}`,
  });
  const comments = text
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as BotComment);
  return comments.at(-1);
}

export function postComment(
  repository: string,
  pr: string,
  body: string,
): void {
  ghApi(`repos/${repository}/issues/${pr}/comments`, {
    method: 'POST',
    body: { body },
  });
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
    ghApi(`repos/${repository}/issues/comments/${existing.id}`, {
      method: 'PATCH',
      body: { body },
    });
  } else {
    postComment(repository, pr, body);
  }
}

export function react(
  repository: string,
  commentId: string,
  content: string,
): void {
  ghApi(`repos/${repository}/issues/comments/${commentId}/reactions`, {
    method: 'POST',
    body: { content },
  });
}
