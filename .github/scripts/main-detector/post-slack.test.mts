import { postOrPrint, requireSlackInCi, slackChannel } from './post-slack.mts';

const payload = { text: 'hello', blocks: [] };
const original = { ...process.env };

const reply = (body: unknown, status = 200) =>
  ({ ok: status < 400, status, json: async () => body }) as Response;

function setEnv(values: Record<string, string | undefined>) {
  for (const key of [
    'GITHUB_EVENT_NAME',
    'GITHUB_REPOSITORY',
    'SLACK_BOT_TOKEN',
    'SLACK_CHANNEL',
  ]) {
    delete process.env[key];
  }
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined) {
      process.env[key] = value;
    }
  }
}

afterEach(() => {
  process.env = { ...original };
  jest.restoreAllMocks();
});

const PRODUCTION = 'MetaMask/metamask-extension';

describe('slackChannel', () => {
  it('is the performance channel on the real repository by default', () => {
    setEnv({ GITHUB_REPOSITORY: PRODUCTION });
    expect(slackChannel()).toBe('#metamask-performance');
    setEnv({ GITHUB_REPOSITORY: PRODUCTION, SLACK_CHANNEL: '  ' });
    expect(slackChannel()).toBe('#metamask-performance');
  });

  it('is the variable on the real repository when it is set', () => {
    setEnv({ GITHUB_REPOSITORY: PRODUCTION, SLACK_CHANNEL: '#elsewhere' });
    expect(slackChannel()).toBe('#elsewhere');
  });

  it('is the fork variable on a fork', () => {
    setEnv({
      GITHUB_REPOSITORY: 'consensys-test/metamask-extension-howard',
      SLACK_CHANNEL: ' #my-test ',
    });
    expect(slackChannel()).toBe('#my-test');
  });

  it('is nothing on a fork without the variable', () => {
    setEnv({ GITHUB_REPOSITORY: 'consensys-test/metamask-extension-howard' });
    expect(slackChannel()).toBeUndefined();
    setEnv({
      GITHUB_REPOSITORY: 'consensys-test/metamask-extension-howard',
      SLACK_CHANNEL: '  ',
    });
    expect(slackChannel()).toBeUndefined();
  });
});

describe('requireSlackInCi', () => {
  it('allows a missing token on a manual run', () => {
    setEnv({ GITHUB_EVENT_NAME: 'workflow_dispatch' });
    expect(() => requireSlackInCi()).not.toThrow();
  });

  it('fails on workflow_run and schedule without a token', () => {
    for (const event of ['workflow_run', 'schedule']) {
      setEnv({ GITHUB_EVENT_NAME: event, GITHUB_REPOSITORY: PRODUCTION });
      expect(() => requireSlackInCi()).toThrow('SLACK_BOT_TOKEN');
    }
  });

  it('allows workflow_run with a token', () => {
    setEnv({
      GITHUB_EVENT_NAME: 'workflow_run',
      GITHUB_REPOSITORY: PRODUCTION,
      SLACK_BOT_TOKEN: 'xoxb-1',
    });
    expect(() => requireSlackInCi()).not.toThrow();
  });

  it('allows a missing token when the run has no channel to post to', () => {
    setEnv({
      GITHUB_EVENT_NAME: 'workflow_run',
      GITHUB_REPOSITORY: 'consensys-test/metamask-extension-howard',
    });
    expect(() => requireSlackInCi()).not.toThrow();
  });
});

describe('postOrPrint', () => {
  it('prints the message and does not post without a token', async () => {
    setEnv({});
    const fetchSpy = jest.spyOn(globalThis, 'fetch');
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => 0);
    await postOrPrint(payload);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(logSpy).toHaveBeenCalledWith('SLACK_BOT_TOKEN is not set; dry run:');
  });

  it('does not post on a fork that names no channel', async () => {
    setEnv({
      GITHUB_REPOSITORY: 'consensys-test/metamask-extension-howard',
      SLACK_BOT_TOKEN: 'xoxb-1',
    });
    const fetchSpy = jest.spyOn(globalThis, 'fetch');
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => 0);
    await postOrPrint(payload);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(logSpy).toHaveBeenCalledWith(
      expect.stringContaining('No Slack channel'),
    );
  });

  it("posts to a fork's own channel", async () => {
    setEnv({
      GITHUB_REPOSITORY: 'consensys-test/metamask-extension-howard',
      SLACK_BOT_TOKEN: 'xoxb-1',
      SLACK_CHANNEL: '#my-test',
    });
    jest.spyOn(console, 'log').mockImplementation(() => 0);
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(reply({ ok: true }));
    await postOrPrint(payload);
    expect(JSON.parse(fetchSpy.mock.calls[0][1]?.body as string).channel).toBe(
      '#my-test',
    );
  });

  it('posts with the bot token to the channel', async () => {
    setEnv({ GITHUB_REPOSITORY: PRODUCTION, SLACK_BOT_TOKEN: 'xoxb-1' });
    jest.spyOn(console, 'log').mockImplementation(() => 0);
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(reply({ ok: true }));
    await postOrPrint(payload);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('https://slack.com/api/chat.postMessage');
    expect((init?.headers as Record<string, string>).Authorization).toBe(
      'Bearer xoxb-1',
    );
    expect(JSON.parse(init?.body as string)).toStrictEqual({
      channel: '#metamask-performance',
      blocks: [],
      text: 'hello',
      // Slack API field names.
      /* eslint-disable @typescript-eslint/naming-convention */
      unfurl_links: false,
      unfurl_media: false,
      /* eslint-enable @typescript-eslint/naming-convention */
    });
  });

  it('throws the Slack error when the API answers ok: false', async () => {
    setEnv({ GITHUB_REPOSITORY: PRODUCTION, SLACK_BOT_TOKEN: 'xoxb-1' });
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(reply({ ok: false, error: 'not_in_channel' }));
    await expect(postOrPrint(payload)).rejects.toThrow('not_in_channel');
  });

  it('throws on an HTTP error', async () => {
    setEnv({ GITHUB_REPOSITORY: PRODUCTION, SLACK_BOT_TOKEN: 'xoxb-1' });
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(reply({}, 500));
    await expect(postOrPrint(payload)).rejects.toThrow('500');
  });
});
