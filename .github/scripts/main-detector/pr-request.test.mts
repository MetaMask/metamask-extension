import {
  DAILY_LIMIT,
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
  day: '2026-12-04',
  count: 1,
  ...overrides,
});

const facts = (overrides: Partial<RequestFacts> = {}): RequestFacts => ({
  permission: 'write',
  sameRepo: true,
  open: true,
  head,
  base,
  today: '2026-12-04',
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
      parseMarker(
        '<!-- performance-test head=abc base=abc status=done day=2026-12-04 count=1 -->',
      ),
    ).toBeUndefined();
  });
});

describe('decideRequest', () => {
  it('runs a first request and counts it', () => {
    expect(decideRequest(facts())).toStrictEqual({ run: true, count: 1 });
  });

  it('refuses without write access, with a reply', () => {
    expect(decideRequest(facts({ permission: 'read' }))).toMatchObject({
      run: false,
      reply: expect.stringContaining('write access'),
    });
  });

  it('refuses a pull request from a fork', () => {
    expect(decideRequest(facts({ sameRepo: false }))).toMatchObject({
      run: false,
      reply: expect.stringContaining('forks'),
    });
  });

  it('refuses a closed pull request', () => {
    expect(decideRequest(facts({ open: false }))).toMatchObject({
      run: false,
    });
  });

  it('skips silently when the same head and base were already measured', () => {
    expect(decideRequest(facts({ existing: marker() }))).toStrictEqual({
      run: false,
    });
  });

  it('runs again for a new head and keeps counting today', () => {
    expect(
      decideRequest(facts({ existing: marker({ head: 'c'.repeat(40) }) })),
    ).toStrictEqual({ run: true, count: 2 });
  });

  it('measures the same head again while the first run is not done', () => {
    expect(
      decideRequest(facts({ existing: marker({ status: 'running' }) })),
    ).toStrictEqual({ run: true, count: 2 });
  });

  it('measures again after a request that had no result', () => {
    expect(
      decideRequest(facts({ existing: marker({ status: 'failed' }) })),
    ).toStrictEqual({ run: true, count: 2 });
  });

  it('stops at the daily limit and starts over the next day', () => {
    const full = marker({ head: 'c'.repeat(40), count: DAILY_LIMIT });
    expect(decideRequest(facts({ existing: full }))).toMatchObject({
      run: false,
      reply: expect.stringContaining('Try again tomorrow'),
    });
    expect(
      decideRequest(facts({ existing: full, today: '2026-12-05' })),
    ).toStrictEqual({ run: true, count: 1 });
  });
});
