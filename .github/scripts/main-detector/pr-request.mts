/**
 * Rules for the on-request pull request performance test: which comment is a
 * request, who may make one, and the marker that ties the result comment to
 * the commits it measured. No I/O here, so the rules can be tested.
 */

export const COMMAND = '@metamaskbot performance-test';

// Requests per pull request per day; each one is about 20 measurement jobs.
export const DAILY_LIMIT = 5;

const MARKER_START = '<!-- performance-test ';

export type Marker = {
  head: string;
  base: string;
  // failed: no result (no build yet, or the run broke), so asking again is fine.
  status: 'running' | 'done' | 'failed';
  // UTC date of the first request counted in `count`.
  day: string;
  count: number;
};

export const isCommand = (body: string): boolean =>
  body.startsWith(COMMAND) && /^\s*$/u.test(body.slice(COMMAND.length));

// The permission levels that can push to the repository.
export const canRun = (permission: string): boolean =>
  ['admin', 'maintain', 'write'].includes(permission);

export function formatMarker(marker: Marker): string {
  return `${MARKER_START}head=${marker.head} base=${marker.base} status=${marker.status} day=${marker.day} count=${marker.count} -->`;
}

export function parseMarker(body: string): Marker | undefined {
  const match =
    /<!-- performance-test head=([0-9a-f]{40}) base=([0-9a-f]{40}) status=(running|done|failed) day=(\d{4}-\d{2}-\d{2}) count=(\d+) -->/u.exec(
      body,
    );
  if (!match) {
    return undefined;
  }
  return {
    head: match[1],
    base: match[2],
    status: match[3] as Marker['status'],
    day: match[4],
    count: Number(match[5]),
  };
}

export type RequestFacts = {
  permission: string;
  // The pull request's head branch lives in this repository.
  sameRepo: boolean;
  open: boolean;
  head: string;
  base: string;
  // The marker of the bot's earlier comment on this pull request, if any.
  existing?: Marker;
  today: string;
};

export type RequestDecision =
  | { run: true; count: number }
  | { run: false; reply?: string };

export function decideRequest(facts: RequestFacts): RequestDecision {
  const { existing } = facts;
  if (!canRun(facts.permission)) {
    return {
      run: false,
      reply:
        'Only people with write access to this repository can run the performance test.',
    };
  }
  if (!facts.sameRepo) {
    return {
      run: false,
      reply:
        'The performance test only runs for pull requests from branches of this repository, not from forks.',
    };
  }
  if (!facts.open) {
    return { run: false, reply: 'This pull request is not open.' };
  }
  // The result is already in the comment above; a second run would repeat it.
  if (
    existing?.status === 'done' &&
    existing.head === facts.head &&
    existing.base === facts.base
  ) {
    return { run: false };
  }
  const countedToday = existing?.day === facts.today ? existing.count : 0;
  if (countedToday >= DAILY_LIMIT) {
    return {
      run: false,
      reply: `This pull request already had ${DAILY_LIMIT} performance tests today (UTC). Try again tomorrow.`,
    };
  }
  return { run: true, count: countedToday + 1 };
}
