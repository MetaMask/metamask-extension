export type TeamMention = {
  name: string;
  // Slack user group id; absent when the team has no Slack group to tag.
  groupId?: string;
};

type TopologyTeam = {
  name?: string;
  slackHandle?: { team?: string };
  githubLabel?: { name?: string };
};

// topology.json from MetaMask-planning, keyed by team.
export type Topology = Record<string, TopologyTeam>;

// Slack user group handle, lowercase and without the "@", to its id.
export type SlackGroups = Map<string, string>;

// Slack ids of user groups look like S04NK4JHCJ0.
const GROUP_ID = /^S[A-Z0-9]{3,}$/u;

/**
 * Maps the PR labels of the commits in a range to the teams that own them.
 * Matching is on the label name, not the topology key, because the two differ
 * for some teams. A team with no Slack group is still listed, by name only.
 *
 * @param labels - Labels in commit order; repeats are fine.
 * @param topology - The parsed topology.json.
 * @param groups - The Slack user groups by handle.
 */
export function teamsFromLabels(
  labels: string[],
  topology: Topology,
  groups: SlackGroups,
): TeamMention[] {
  const byLabel = new Map<string, TopologyTeam>();
  for (const team of Object.values(topology)) {
    const label = team.githubLabel?.name;
    if (label && team.name) {
      byLabel.set(label, team);
    }
  }

  const seen = new Set<string>();
  const teams: TeamMention[] = [];
  for (const label of labels) {
    const team = byLabel.get(label);
    if (!team?.name || seen.has(label)) {
      continue;
    }
    seen.add(label);
    const handle = team.slackHandle?.team?.replace(/^@/u, '').toLowerCase();
    const groupId = handle ? groups.get(handle) : undefined;
    teams.push(groupId ? { name: team.name, groupId } : { name: team.name });
  }
  return teams;
}

/**
 * Reads the answer of Slack's usergroups.list into a handle-to-id map.
 *
 * @param response - The parsed JSON body.
 */
export function parseSlackGroups(response: unknown): SlackGroups {
  const body = response as {
    ok?: boolean;
    error?: string;
    usergroups?: { handle?: string; id?: string }[];
  };
  if (!body?.ok || !Array.isArray(body.usergroups)) {
    throw new Error(`usergroups.list failed: ${body?.error ?? 'bad response'}`);
  }
  const groups: SlackGroups = new Map();
  for (const group of body.usergroups) {
    if (group.handle && group.id) {
      groups.set(group.handle.replace(/^@/u, '').toLowerCase(), group.id);
    }
  }
  return groups;
}

/**
 * Reads the teams a previous job wrote. Anything malformed is dropped, so a
 * bad value can never put arbitrary text into the message.
 *
 * @param raw - The JSON text, or nothing.
 */
export function parseTeams(raw: string | undefined): TeamMention[] {
  if (!raw?.trim()) {
    return [];
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) {
    return [];
  }
  return parsed.flatMap((entry: { name?: unknown; groupId?: unknown }) => {
    if (typeof entry?.name !== 'string' || !entry.name) {
      return [];
    }
    const groupId =
      typeof entry.groupId === 'string' && GROUP_ID.test(entry.groupId)
        ? entry.groupId
        : undefined;
    return [groupId ? { name: entry.name, groupId } : { name: entry.name }];
  });
}
