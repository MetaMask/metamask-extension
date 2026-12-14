import {
  decideCommit,
  formatOutcomeComment,
  isEligiblePullRequest,
} from './e2e-api-mock-update-command.mts';

const DIR = 'test/e2e/mock-response-data/api-responses';

describe('isEligiblePullRequest', () => {
  it('allows an open same-repo pull request', () => {
    expect(
      isEligiblePullRequest({
        headRepoFullName: 'MetaMask/metamask-extension',
        repoFullName: 'MetaMask/metamask-extension',
        state: 'open',
      }),
    ).toBe(true);
  });

  it('rejects fork and closed pull requests', () => {
    expect(
      isEligiblePullRequest({
        headRepoFullName: 'someone/metamask-extension',
        repoFullName: 'MetaMask/metamask-extension',
        state: 'open',
      }),
    ).toBe(false);
    expect(
      isEligiblePullRequest({
        headRepoFullName: undefined,
        repoFullName: 'MetaMask/metamask-extension',
        state: 'open',
      }),
    ).toBe(false);
    expect(
      isEligiblePullRequest({
        headRepoFullName: 'MetaMask/metamask-extension',
        repoFullName: 'MetaMask/metamask-extension',
        state: 'closed',
      }),
    ).toBe(false);
  });
});

describe('decideCommit', () => {
  it('commits changed fixtures when the branch has not moved', () => {
    expect(
      decideCommit({
        headSha: 'abc',
        expectedSha: 'abc',
        changedFiles: [`${DIR}/gas-prices.json`, `${DIR}/chomp.json`],
      }),
    ).toBe('commit');
  });

  it('does not commit when nothing changed', () => {
    expect(
      decideCommit({ headSha: 'abc', expectedSha: 'abc', changedFiles: [] }),
    ).toBe('unchanged');
  });

  it('does not commit over a branch that moved since the sync ran', () => {
    expect(
      decideCommit({
        headSha: 'def',
        expectedSha: 'abc',
        changedFiles: [`${DIR}/gas-prices.json`],
      }),
    ).toBe('moved');
  });

  it('refuses a change outside the fixture JSON files', () => {
    for (const file of [
      '.github/workflows/sync-e2e-api-mocks.yml',
      `${DIR}/index.ts`,
      `${DIR}/nested/other.json`,
      'package.json',
    ]) {
      expect(
        decideCommit({
          headSha: 'abc',
          expectedSha: 'abc',
          changedFiles: [`${DIR}/gas-prices.json`, file],
        }),
      ).toBe('unexpected');
    }
  });
});

describe('formatOutcomeComment', () => {
  it('reports the updated count and skips warnings when clean', () => {
    expect(
      formatOutcomeComment('commit', {
        changedFiles: [`${DIR}/gas-prices.json`],
        warnings: [],
      }),
    ).toBe(
      'E2E API mocks updated (1 fixture). The sync changes shapes only; review the placeholder values.',
    );
  });

  it('mentions failed fetches or refused writes alongside unchanged or committed results', () => {
    const body = formatOutcomeComment('unchanged', {
      changedFiles: [],
      warnings: [
        {
          id: 'chomp',
          url: 'https://chomp.api.cx.metamask.io/v1/chomp',
          status: 'fetch-failed',
          blocking: false,
          warning: 'HTTP 503',
        },
        {
          id: 'gas-prices',
          url: 'https://gas.api.cx.metamask.io/networks/1/gasPrices',
          status: 'refused',
          blocking: true,
          warning: '3 of 3 top-level fields would be removed',
        },
      ],
    });

    expect(body).toContain('No E2E API mock changes detected.');
    expect(body).toContain('**chomp** (fetch-failed): HTTP 503');
    expect(body).toContain('**gas-prices** (refused): 3 of 3');
  });
});
