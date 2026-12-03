import { decideCommit } from './e2e-api-mock-update-command.mts';

const DIR = 'test/e2e/mock-response-data/api-responses';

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
