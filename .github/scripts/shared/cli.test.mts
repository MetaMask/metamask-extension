import { CANONICAL_REPO, currentRepo, jsonLines } from './cli.mts';
import { headRefFilter } from './gh-api.mts';

describe('jsonLines', () => {
  it('parses one value per line and skips blank lines', () => {
    expect(jsonLines('{"a":1}\n\n"x"\n')).toStrictEqual([{ a: 1 }, 'x']);
    expect(jsonLines('')).toStrictEqual([]);
  });
});

describe('currentRepo', () => {
  const original = process.env.GITHUB_REPOSITORY;
  afterEach(() => {
    if (original === undefined) {
      delete process.env.GITHUB_REPOSITORY;
    } else {
      process.env.GITHUB_REPOSITORY = original;
    }
  });

  it('uses the workflow repository, else the canonical one', () => {
    process.env.GITHUB_REPOSITORY = 'someone/fork';
    expect(currentRepo()).toBe('someone/fork');
    process.env.GITHUB_REPOSITORY = '';
    expect(currentRepo()).toBe(CANONICAL_REPO);
    delete process.env.GITHUB_REPOSITORY;
    expect(currentRepo()).toBe(CANONICAL_REPO);
  });
});

describe('headRefFilter', () => {
  it('selects by head branch and applies the projection', () => {
    expect(headRefFilter('audit-autofix', '{number} | tojson')).toBe(
      '.[] | select(.head.ref == "audit-autofix") | {number} | tojson',
    );
  });
});
