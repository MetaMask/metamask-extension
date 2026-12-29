import type {
  SyncReport,
  SyncReportRow,
} from '../../test/e2e/mock-response-data/sync-api-mocks.ts';
import {
  decideBranchAction,
  findFailures,
  foreignAuthors,
  formatSummary,
  weeklyPullRequestBody,
} from './e2e-api-mock-sync.mts';

const BOT_EMAIL = '41898282+github-actions[bot]@users.noreply.github.com';

const row = (overrides: Partial<SyncReportRow>): SyncReportRow => ({
  id: 'gas-prices',
  url: 'https://gas.api.cx.metamask.io/networks/1/gasPrices',
  status: 'unchanged',
  blocking: true,
  ...overrides,
});

const report = (...rows: SyncReportRow[]): SyncReport => ({ rows });

describe('findFailures', () => {
  it('passes a clean run', () => {
    expect(
      findFailures(report(row({}), row({ status: 'skipped' })), 'pull_request'),
    ).toStrictEqual([]);
  });

  it('fails a pull request on drift in a row it changed, not on other drift', () => {
    const failures = findFailures(
      report(
        row({ id: 'mine', status: 'changed', change: 'added low' }),
        row({
          id: 'other',
          status: 'changed',
          blocking: false,
          change: 'added high',
        }),
      ),
      'pull_request',
    );

    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain('mine: the fixture differs');
    expect(failures[0]).toContain('@metamaskbot update-api-mocks');
  });

  it('does not fail the weekly run on drift, which it commits', () => {
    expect(
      findFailures(
        report(row({ status: 'changed', change: 'added low' })),
        'weekly',
      ),
    ).toStrictEqual([]);
  });

  it('fails on a refused write on a blocking row only', () => {
    expect(
      findFailures(
        report(row({ status: 'refused', warning: 'error body' })),
        'pull_request',
      ),
    ).toStrictEqual(['gas-prices: write refused. error body']);
    expect(
      findFailures(
        report(
          row({ status: 'refused', blocking: false, warning: 'error body' }),
        ),
        'pull_request',
      ),
    ).toStrictEqual([]);
  });

  it('fails a pull request on a 4xx fetch of a blocking row, but not on a retryable one', () => {
    const notFound = row({
      status: 'fetch-failed',
      warning: 'HTTP 404',
      retryable: false,
    });
    const unavailable = row({
      status: 'fetch-failed',
      warning: 'HTTP 503',
      retryable: true,
    });

    expect(findFailures(report(notFound), 'pull_request')).toHaveLength(1);
    expect(findFailures(report(unavailable), 'pull_request')).toStrictEqual([]);
    expect(findFailures(report(unavailable), 'weekly')).toHaveLength(1);
    expect(
      findFailures(report({ ...notFound, blocking: false }), 'pull_request'),
    ).toStrictEqual([]);
  });
});

describe('formatSummary', () => {
  it('separates blocking drift from drift in other mocks on a pull request', () => {
    const summary = formatSummary(
      report(
        row({ id: 'mine', status: 'changed', change: 'added low' }),
        row({
          id: 'other',
          status: 'changed',
          blocking: false,
          change: 'added high',
        }),
        row({ id: 'post', status: 'skipped', warning: 'POST endpoint' }),
      ),
      'pull_request',
      ['mine: the fixture differs'],
      ' 1 file changed',
    );

    expect(summary).toContain('#### Failures');
    expect(summary).toContain('#### Drift in mocks this pull request changed');
    expect(summary).toContain('- **mine**');
    expect(summary).toContain('#### Drift in other mocks');
    expect(summary).toContain('- **post** (skipped): POST endpoint');
    expect(summary).toContain('yarn test:e2e:sync-api-mocks');
    expect(summary).toContain('@metamaskbot update-api-mocks');
  });

  it('says so when nothing drifted', () => {
    expect(formatSummary(report(row({})), 'weekly', [], '')).toContain(
      'The fixtures match the live response shapes.',
    );
  });
});

describe('foreignAuthors', () => {
  it('lists the authors other than the bot, once each', () => {
    expect(
      foreignAuthors([
        { commit: { author: { email: BOT_EMAIL } } },
        { commit: { author: { email: 'dev@example.com' } } },
        { commit: { author: { email: 'dev@example.com' } } },
        { commit: { author: null } },
      ]),
    ).toStrictEqual(['dev@example.com', 'unknown']);
  });

  it('is empty when only the bot committed', () => {
    expect(
      foreignAuthors([{ commit: { author: { email: BOT_EMAIL } } }]),
    ).toStrictEqual([]);
  });
});

describe('weeklyPullRequestBody', () => {
  it('reports the checks that failed', () => {
    const body = weeklyPullRequestBody('summary', {
      tsc: 'failure',
      unit: 'success',
    });

    expect(body).toContain('**`yarn lint:tsc` fail on this branch.**');
    expect(body).not.toContain('unit tests fail');
  });

  it('says both checks pass when they do', () => {
    expect(
      weeklyPullRequestBody('summary', { tsc: 'success', unit: 'success' }),
    ).toContain('pass on this branch');
  });
});

describe('decideBranchAction', () => {
  it('pushes when only the bot committed, with or without a pull request', () => {
    expect(
      decideBranchAction({ foreignAuthors: [], hasPullRequest: true }),
    ).toBe('push');
    expect(
      decideBranchAction({ foreignAuthors: [], hasPullRequest: false }),
    ).toBe('push');
  });

  it('comments on the open pull request instead of overwriting human commits', () => {
    expect(
      decideBranchAction({
        foreignAuthors: ['dev@example.com'],
        hasPullRequest: true,
      }),
    ).toBe('comment');
  });

  it('fails when the branch has human commits and no open pull request', () => {
    expect(
      decideBranchAction({
        foreignAuthors: ['dev@example.com'],
        hasPullRequest: false,
      }),
    ).toBe('fail');
  });
});
