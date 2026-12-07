import {
  RUNNING_STALE_MINUTES,
  canRun,
  decideRequest,
  formatMarker,
  isCommand,
  parseMarker,
  type Marker,
  type RequestFacts,
} from './pr-request.mts';

const head = 'a'.repeat(40);
const base = 'b'.repeat(40);
const marker = (overrides: Partial<Marker> = {}): Marker => ({
  head,
  base,
  status: 'done',
  ...overrides,
});

const facts = (overrides: Partial<RequestFacts> = {}): RequestFacts => ({
  permission: 'write',
  sameRepo: true,
  open: true,
  head,
  base,
  ...overrides,
});

describe('isCommand', () => {
  it('accepts the command alone, with trailing whitespace', () => {
    expect(isCommand('@metamaskbot performance-test')).toBe(true);
    expect(isCommand('@metamaskbot performance-test \n')).toBe(true);
  });

  it('rejects other text', () => {
    expect(isCommand('@metamaskbot performance-testing')).toBe(false);
    expect(isCommand('please @metamaskbot performance-test')).toBe(false);
    expect(isCommand('@metamaskbot performance-test now')).toBe(false);
  });
});

describe('canRun', () => {
  it('allows the levels that can push', () => {
    expect(['admin', 'maintain', 'write'].every(canRun)).toBe(true);
  });

  it('refuses triage and read', () => {
    expect(canRun('triage')).toBe(false);
    expect(canRun('read')).toBe(false);
    expect(canRun('none')).toBe(false);
  });
});

describe('marker', () => {
  it('round-trips', () => {
    expect(parseMarker(`text\n${formatMarker(marker())}\nmore`)).toStrictEqual(
      marker(),
    );
  });

  it('ignores a marker with a bad SHA', () => {
    expect(
      parseMarker('<!-- performance-test head=abc base=abc status=done -->'),
    ).toBeUndefined();
  });
});

describe('decideRequest', () => {
  it('runs a first request', () => {
    expect(decideRequest(facts())).toStrictEqual({ run: true });
  });

  it('refuses without write access, and does not reply', () => {
    expect(decideRequest(facts({ permission: 'read' }))).toStrictEqual({
      run: false,
      kind: 'refused',
    });
  });

  it('refuses a pull request from a fork, with a reply', () => {
    expect(decideRequest(facts({ sameRepo: false }))).toMatchObject({
      run: false,
      kind: 'refused',
      reply: expect.stringContaining('forks'),
    });
  });

  it('refuses a closed pull request, with a reply', () => {
    expect(decideRequest(facts({ open: false }))).toMatchObject({
      run: false,
      kind: 'refused',
      reply: expect.stringContaining('not open'),
    });
  });

  it('treats the same head and base that were already measured as a duplicate', () => {
    expect(decideRequest(facts({ existing: marker() }))).toStrictEqual({
      run: false,
      kind: 'duplicate',
    });
  });

  it('runs again for a new head', () => {
    expect(
      decideRequest(facts({ existing: marker({ head: 'c'.repeat(40) }) })),
    ).toStrictEqual({ run: true });
  });

  it('treats the same head as a duplicate while its run is still going', () => {
    expect(
      decideRequest(
        facts({
          existing: marker({ status: 'running' }),
          existingAgeMinutes: RUNNING_STALE_MINUTES - 1,
        }),
      ),
    ).toStrictEqual({ run: false, kind: 'duplicate' });
  });

  it('measures again when the running comment is stale or its age is unknown', () => {
    const existing = marker({ status: 'running' });
    expect(
      decideRequest(
        facts({ existing, existingAgeMinutes: RUNNING_STALE_MINUTES }),
      ),
    ).toStrictEqual({ run: true });
    expect(decideRequest(facts({ existing }))).toStrictEqual({ run: true });
  });

  it('measures a new head while another head is running', () => {
    expect(
      decideRequest(
        facts({
          existing: marker({ status: 'running', head: 'c'.repeat(40) }),
          existingAgeMinutes: 1,
        }),
      ),
    ).toStrictEqual({ run: true });
  });

  it('measures again after a request that had no result', () => {
    expect(
      decideRequest(facts({ existing: marker({ status: 'failed' }) })),
    ).toStrictEqual({ run: true });
  });
});
