/**
 * Rules for the on-request pull request performance test: which comment is a
 * request, who may make one, and the marker that ties the result comment to
 * the commits it measured. No I/O here, so the rules can be tested.
 */

export const COMMAND = '@metamaskbot performance-test';

// A run that has not reported after this long is taken to be dead (cancelled
// or lost), so asking again starts a new one instead of repeating the old one.
export const RUNNING_STALE_MINUTES = 120;

const MARKER_START = '<!-- performance-test ';

export type Marker = {
  head: string;
  base: string;
  // failed: no result (no build yet, or the run broke), so asking again is fine.
  status: 'running' | 'done' | 'failed';
};

export const isCommand = (body: string): boolean =>
  body.startsWith(COMMAND) && /^\s*$/u.test(body.slice(COMMAND.length));

// The permission levels that can push to the repository.
export const canRun = (permission: string): boolean =>
  ['admin', 'maintain', 'write'].includes(permission);

export function formatMarker(marker: Marker): string {
  return `${MARKER_START}head=${marker.head} base=${marker.base} status=${marker.status} -->`;
}

export function parseMarker(body: string): Marker | undefined {
  const match =
    /<!-- performance-test head=([0-9a-f]{40}) base=([0-9a-f]{40}) status=(running|done|failed) -->/u.exec(
      body,
    );
  if (!match) {
    return undefined;
  }
  return {
    head: match[1],
    base: match[2],
    status: match[3] as Marker['status'],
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
  // Minutes since that comment was created.
  existingAgeMinutes?: number;
};

export type RequestDecision =
  | { run: true }
  // The result is, or soon will be, in the comment above.
  | { run: false; kind: 'duplicate' }
  // A reply is only for someone who may run the test, so a stranger gets none.
  | { run: false; kind: 'refused'; reply?: string };

export function decideRequest(facts: RequestFacts): RequestDecision {
  const { existing } = facts;
  if (!canRun(facts.permission)) {
    return { run: false, kind: 'refused' };
  }
  if (!facts.sameRepo) {
    return {
      run: false,
      kind: 'refused',
      reply:
        'The performance test only runs for pull requests from branches of this repository, not from forks.',
    };
  }
  if (!facts.open) {
    return {
      run: false,
      kind: 'refused',
      reply: 'This pull request is not open.',
    };
  }
  // A second run of the same commits would repeat the first, finished or not.
  const sameCommits =
    existing?.head === facts.head && existing.base === facts.base;
  const stillRunning =
    existing?.status === 'running' &&
    (facts.existingAgeMinutes ?? Infinity) < RUNNING_STALE_MINUTES;
  if (sameCommits && (existing?.status === 'done' || stillRunning)) {
    return { run: false, kind: 'duplicate' };
  }
  return { run: true };
}
