import {
  buildReply,
  escapeMrkdwn,
  groupMention,
  newestThread,
  parseSlackMarker,
  slackMarker,
} from './audit-slack.mts';

const thread = { channel: 'C08P4QQCWG1', ts: '1795570269.196879' };

describe('slackMarker', () => {
  it('round-trips through parseSlackMarker', () => {
    expect(parseSlackMarker(`Posted.\n${slackMarker(thread)}`)).toStrictEqual(
      thread,
    );
  });

  it('ignores a comment without a marker', () => {
    expect(parseSlackMarker('looks good')).toBeUndefined();
  });
});

describe('newestThread', () => {
  it('takes the highest issue number that has a thread', () => {
    const older = { channel: 'C1', ts: '1.1' };
    expect(
      newestThread([
        { number: 5, comments: [slackMarker(older)] },
        { number: 9, comments: ['no marker here'] },
        { number: 7, comments: ['hi', slackMarker(thread)] },
      ]),
    ).toStrictEqual({ issue: 7, ...thread });
  });

  it('returns nothing when no issue has a thread', () => {
    expect(newestThread([{ number: 1, comments: [] }])).toBeUndefined();
  });
});

describe('buildReply', () => {
  const base = {
    prNumber: 12,
    prUrl: 'https://github.com/o/r/pull/12',
    statusUrl: 'https://github.com/o/r/pull/12#issuecomment-1',
  };

  it('announces an opened PR with its link', () => {
    expect(buildReply({ ...base, kind: 'opened' })).toContain(
      '<https://github.com/o/r/pull/12|#12>',
    );
  });

  it('says Main passes when the loop is done', () => {
    expect(buildReply({ ...base, kind: 'done' })).toContain('Main passes');
  });

  it('names the outcome when the loop stops', () => {
    expect(
      buildReply({ ...base, kind: 'stopped', outcome: 'needs-human' }),
    ).toContain('(needs-human)');
  });

  it('pings the mention only when the loop stops', () => {
    const mention = '<!subteam^S123>';
    expect(
      buildReply({ ...base, kind: 'stopped', outcome: 'none', mention }),
    ).toContain(`${mention} The audit autofix stopped`);
    expect(buildReply({ ...base, kind: 'done', mention })).not.toContain(
      mention,
    );
  });
});

describe('groupMention', () => {
  it('writes the plain handle off the canonical repository without calling Slack', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch');
    await expect(
      groupMention('token', 'my-team', 'consensys-test/fork'),
    ).resolves.toBe('@my-team');
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});

describe('escapeMrkdwn and link targets', () => {
  it('escapes markup characters', () => {
    expect(escapeMrkdwn('a & <b> c')).toBe('a &amp; &lt;b&gt; c');
  });

  it('keeps a hostile URL or outcome from breaking out of the link', () => {
    const text = buildReply({
      kind: 'stopped',
      prNumber: 1,
      prUrl: 'https://x/pull/1|evil> <https://bad|click',
      outcome: '<!channel>',
      statusUrl: 'https://x/a?b=1&c=2',
    });
    expect(text).toContain(
      '<https://x/pull/1%7Cevil&gt; &lt;https://bad%7Cclick|#1>',
    );
    expect(text).toContain('(&lt;!channel&gt;)');
    expect(text).toContain('<https://x/a?b=1&amp;c=2|Details>');
    expect(text).not.toContain('<!channel>');
  });
});
