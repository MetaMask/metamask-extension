/**
 * Usage: node .github/scripts/main-detector/teams-cli.mts --plan plan.json [--github-output FILE]
 * Finds the teams that own the commits in the plan's range, from the team
 * labels on their pull requests and topology.json in MetaMask-planning.
 * Needs `gh` (GH_TOKEN) for the commits, PLANNING_TOKEN to read topology.json,
 * and SLACK_BOT_TOKEN (usergroups:read) to turn handles into Slack groups.
 * This is only a nicety on top of the ping, so it never fails: any problem
 * becomes a warning and fewer or no teams.
 */
import fs from 'node:fs';
import { parseArgs } from 'node:util';
import { ghApi } from '../shared/gh-api.mts';
import { REPOSITORY } from './build-source.mts';
import {
  parseSlackGroups,
  teamsFromLabels,
  type SlackGroups,
  type TeamMention,
  type Topology,
} from './teams.mts';

const TOPOLOGY_URL =
  'https://api.github.com/repos/MetaMask/MetaMask-planning/contents/topology.json';

const ghList = (path: string, jq: string) =>
  JSON.parse(ghApi(path, { jq })) as string[];

function labelsInRange(baseSha: string, headSha: string): string[] {
  // Paginated, so a range of more than 100 commits is not cut short.
  const shas = ghApi(
    `repos/${REPOSITORY}/compare/${baseSha}...${headSha}?per_page=100`,
    { paginate: true, jq: '.commits[].sha' },
  )
    .split('\n')
    .filter(Boolean);
  return shas.flatMap((sha) =>
    ghList(`repos/${REPOSITORY}/commits/${sha}/pulls`, '[.[].labels[].name]'),
  );
}

async function fetchTopology(token: string): Promise<Topology> {
  const response = await fetch(TOPOLOGY_URL, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github.raw',
    },
  });
  if (!response.ok) {
    throw new Error(`topology.json returned ${response.status}`);
  }
  return (await response.json()) as Topology;
}

async function fetchSlackGroups(token: string): Promise<SlackGroups> {
  const response = await fetch('https://slack.com/api/usergroups.list', {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) {
    throw new Error(`usergroups.list returned ${response.status}`);
  }
  return parseSlackGroups(await response.json());
}

async function findTeams(plan: {
  baseSha: string;
  headSha: string;
}): Promise<TeamMention[]> {
  const planningToken = process.env.PLANNING_TOKEN;
  if (!planningToken) {
    console.log('::warning::PLANNING_TOKEN is not set; no teams to tag.');
    return [];
  }
  const labels = labelsInRange(plan.baseSha, plan.headSha);
  const topology = await fetchTopology(planningToken);

  let groups: SlackGroups = new Map();
  const slackToken = process.env.SLACK_BOT_TOKEN;
  if (slackToken) {
    try {
      groups = await fetchSlackGroups(slackToken);
    } catch (error) {
      // Without groups the message still names the teams, as plain text.
      console.log(`::warning::${(error as Error).message}`);
    }
  }
  return teamsFromLabels(labels, topology, groups);
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      plan: { type: 'string' },
      'github-output': { type: 'string' },
    },
  });
  if (!values.plan) {
    throw new Error('--plan is required');
  }
  const plan = JSON.parse(fs.readFileSync(values.plan, 'utf8'));

  let teams: TeamMention[] = [];
  try {
    teams = await findTeams(plan);
  } catch (error) {
    console.log(`::warning::Could not look up teams: ${String(error)}`);
  }

  console.log(`Teams: ${JSON.stringify(teams)}`);
  if (values['github-output']) {
    fs.appendFileSync(
      values['github-output'],
      `teams=${JSON.stringify(teams)}\n`,
    );
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
