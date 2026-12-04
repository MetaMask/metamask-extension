import {
  parseStatusLines,
  resolveAgainst,
  resolveBuilds,
  type BuildLookup,
  type BuildRef,
} from './resolve.mts';

const build = (sha: string): BuildRef => ({
  sha,
  run: `run-${sha}`,
  version: '13.59.0',
});

const lookupOf =
  (withBuild: string[]): BuildLookup =>
  async (sha) =>
    withBuild.includes(sha) ? build(sha) : undefined;

describe('resolveBuilds', () => {
  it('pairs the head with its parent when both have builds', async () => {
    const result = await resolveBuilds(
      ['c', 'b', 'a'],
      lookupOf(['c', 'b', 'a']),
    );
    expect(result).toStrictEqual({
      status: 'measure',
      head: build('c'),
      base: build('b'),
      range: ['c'],
    });
  });

  it('reports the range when commits in between have no build', async () => {
    const result = await resolveBuilds(
      ['d', 'c', 'b', 'a'],
      lookupOf(['d', 'a']),
    );
    expect(result).toStrictEqual({
      status: 'measure',
      head: build('d'),
      base: build('a'),
      range: ['d', 'c', 'b'],
    });
  });

  it('cannot measure a head without a build', async () => {
    expect(await resolveBuilds(['c', 'b'], lookupOf(['b']))).toStrictEqual({
      status: 'no-build',
      headSha: 'c',
    });
  });

  it('cannot measure when no ancestor has a build', async () => {
    expect(await resolveBuilds(['c', 'b', 'a'], lookupOf(['c']))).toStrictEqual(
      {
        status: 'no-base',
        head: build('c'),
        checked: 2,
      },
    );
  });
});

describe('parseStatusLines', () => {
  it('keeps the newest status of each context', () => {
    const text =
      'builds-from-run\t222\nbuild-source-hash\tabc\nbuilds-from-run\t111\n';
    expect(parseStatusLines(text)).toStrictEqual({
      'builds-from-run': '222',
      'build-source-hash': 'abc',
    });
  });

  it('returns nothing for no statuses', () => {
    expect(parseStatusLines('')).toStrictEqual({});
  });
});

describe('resolveAgainst', () => {
  it('pairs the head with the base commit when it has a build', async () => {
    const result = await resolveAgainst(
      'pr',
      ['m2', 'm1'],
      lookupOf(['pr', 'm2', 'm1']),
    );
    expect(result).toStrictEqual({
      status: 'measure',
      head: build('pr'),
      base: build('m2'),
      range: ['pr'],
    });
  });

  it('moves the base back to the nearest build', async () => {
    const result = await resolveAgainst(
      'pr',
      ['m3', 'm2', 'm1'],
      lookupOf(['pr', 'm1']),
    );
    expect(result).toMatchObject({ status: 'measure', base: build('m1') });
  });

  it('reports a head with no build', async () => {
    expect(await resolveAgainst('pr', ['m1'], lookupOf(['m1']))).toStrictEqual({
      status: 'no-build',
      headSha: 'pr',
    });
  });

  it('reports no base when nothing before it has a build', async () => {
    expect(
      await resolveAgainst('pr', ['m2', 'm1'], lookupOf(['pr'])),
    ).toMatchObject({ status: 'no-base', checked: 2 });
  });
});
