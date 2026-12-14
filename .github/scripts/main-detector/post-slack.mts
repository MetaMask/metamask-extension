import type { SlackPayload } from './slack.mts';

const SLACK_API_URL = 'https://slack.com/api/chat.postMessage';
const PRODUCTION_REPOSITORY = 'MetaMask/metamask-extension';
const PRODUCTION_CHANNEL = '#metamask-performance';

/**
 * SLACK_CHANNEL (from a repository variable) wins. Only the real repository
 * has a default, so a test run on a fork can never reach the production
 * channel by accident.
 *
 * @returns The channel, or undefined when this run must not post.
 */
export function slackChannel(): string | undefined {
  const configured = process.env.SLACK_CHANNEL?.trim();
  if (configured) {
    return configured;
  }
  return process.env.GITHUB_REPOSITORY === PRODUCTION_REPOSITORY
    ? PRODUCTION_CHANNEL
    : undefined;
}

/**
 * Scheduled and workflow_run runs have no one watching the log, so a missing
 * bot token there must fail the run instead of silently becoming a dry run.
 * A run with no channel posts nothing, so it needs no token.
 */
export function requireSlackInCi(): void {
  const event = process.env.GITHUB_EVENT_NAME;
  if (event !== 'workflow_run' && event !== 'schedule') {
    return;
  }
  if (!slackChannel()) {
    return;
  }
  if (!process.env.SLACK_BOT_TOKEN) {
    throw new Error('SLACK_BOT_TOKEN is not set; pings would be lost');
  }
}

/**
 * Posts a message with the Slack bot token (chat.postMessage, as the RC
 * notification does), or prints it when no token is configured so the same
 * command doubles as a dry run.
 *
 * @param payload - The message.
 */
export async function postOrPrint(payload: SlackPayload): Promise<void> {
  requireSlackInCi();
  const botToken = process.env.SLACK_BOT_TOKEN;
  if (!botToken) {
    console.log('SLACK_BOT_TOKEN is not set; dry run:');
    console.log(JSON.stringify(payload, null, 2));
    return;
  }
  const channel = slackChannel();
  if (!channel) {
    console.log(
      'No Slack channel for this repository (a fork sets the SLACK_MAIN_DETECTOR_CHANNEL variable); not posting.',
    );
    return;
  }
  const response = await fetch(SLACK_API_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${botToken}`,
      'Content-Type': 'application/json; charset=utf-8',
    },
    body: JSON.stringify({
      channel,
      blocks: payload.blocks,
      text: payload.text,
      // Slack API field names.
      /* eslint-disable @typescript-eslint/naming-convention */
      unfurl_links: false,
      unfurl_media: false,
      /* eslint-enable @typescript-eslint/naming-convention */
    }),
  });
  if (!response.ok) {
    throw new Error(`Slack API returned ${response.status}`);
  }
  const data = (await response.json()) as { ok: boolean; error?: string };
  if (!data.ok) {
    // Slack answers 200 with ok: false; a bot must be in the channel to post.
    throw new Error(`Slack API error: ${data.error} (channel ${channel})`);
  }
  console.log(`Posted to Slack channel ${channel}.`);
}
