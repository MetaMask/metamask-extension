import { parseSlackGroups, parseTeams, teamsFromLabels } from './teams.mts';

const topology = {
  'team-extension-platform': {
    name: 'Extension Platform team',
    slackHandle: { team: '@metamask-extension-platform' },
    githubLabel: { name: 'team-extension-platform' },
  },
  // The key differs from the label name, so matching must use the label.
  'team-kyc': {
    name: 'Universal KYC team',
    slackHandle: { team: '@metamask-kyc' },
    githubLabel: { name: 'team-universal-kyc' },
  },
  'team-bots': {
    name: 'Bots team',
    slackHandle: { team: '' },
    githubLabel: { name: 'team-bots' },
  },
};

const groups = new Map([
  ['metamask-extension-platform', 'S0EXTPLAT1'],
  ['metamask-kyc', 'S0KYC00001'],
]);

describe('teamsFromLabels', () => {
  it('maps labels to teams by label name and Slack group', () => {
    expect(
      teamsFromLabels(
        ['team-universal-kyc', 'team-extension-platform'],
        topology,
        groups,
      ),
    ).toStrictEqual([
      { name: 'Universal KYC team', groupId: 'S0KYC00001' },
      { name: 'Extension Platform team', groupId: 'S0EXTPLAT1' },
    ]);
  });

  it('lists a team once, in the order its label first appears', () => {
    expect(
      teamsFromLabels(
        ['team-extension-platform', 'bug', 'team-extension-platform'],
        topology,
        groups,
      ),
    ).toStrictEqual([
      { name: 'Extension Platform team', groupId: 'S0EXTPLAT1' },
    ]);
  });

  it('keeps a team with no Slack group as a name only', () => {
    expect(teamsFromLabels(['team-bots'], topology, groups)).toStrictEqual([
      { name: 'Bots team' },
    ]);
  });

  it('keeps a team whose group is not in the workspace as a name only', () => {
    expect(
      teamsFromLabels(['team-extension-platform'], topology, new Map()),
    ).toStrictEqual([{ name: 'Extension Platform team' }]);
  });

  it('ignores labels that belong to no team', () => {
    expect(
      teamsFromLabels(['bug', 'team-unknown'], topology, groups),
    ).toStrictEqual([]);
  });
});

describe('parseSlackGroups', () => {
  it('maps lowercase handles without the @ to ids', () => {
    const parsed = parseSlackGroups({
      ok: true,
      usergroups: [{ handle: 'MetaMask-Kyc', id: 'S0KYC00001' }, { id: 'x' }],
    });

    expect(parsed.get('metamask-kyc')).toBe('S0KYC00001');
    expect(parsed.size).toBe(1);
  });

  it('throws with Slack error when the call failed', () => {
    expect(() =>
      parseSlackGroups({ ok: false, error: 'missing_scope' }),
    ).toThrow('missing_scope');
  });
});

describe('parseTeams', () => {
  it('reads valid teams and drops a group id that is not a Slack id', () => {
    expect(
      parseTeams(
        JSON.stringify([
          { name: 'A', groupId: 'S0EXTPLAT1' },
          { name: 'B', groupId: '<!channel>' },
        ]),
      ),
    ).toStrictEqual([{ name: 'A', groupId: 'S0EXTPLAT1' }, { name: 'B' }]);
  });

  it('returns nothing for empty, invalid or malformed input', () => {
    expect(parseTeams(undefined)).toStrictEqual([]);
    expect(parseTeams('')).toStrictEqual([]);
    expect(parseTeams('not json')).toStrictEqual([]);
    expect(parseTeams('{"name":"A"}')).toStrictEqual([]);
    expect(parseTeams('[{"groupId":"S0EXTPLAT1"},null]')).toStrictEqual([]);
  });
});
