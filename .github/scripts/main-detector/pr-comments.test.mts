import { ghApi } from '../shared/gh-api.mts';
import {
  collapseComment,
  findBotComment,
  findRequestComments,
  upsertComment,
} from './pr-comments.mts';

jest.mock('../shared/gh-api.mts');

const mockedGhApi = jest.mocked(ghApi);

const lines = (...comments: object[]) =>
  comments.map((comment) => JSON.stringify(comment)).join('\n');
const comment = (id: number, body: string) => ({
  id,
  nodeId: `node-${id}`,
  body,
  createdAt: '2026-12-07T10:00:00Z',
});

afterEach(() => {
  jest.resetAllMocks();
});

describe('findBotComment', () => {
  it('returns the newest comment, asking the API for the bot and the marker only', () => {
    mockedGhApi.mockReturnValue(lines(comment(1, 'old'), comment(2, 'new')));

    expect(findBotComment('o/r', '7')?.id).toBe(2);
    const [path, options] = mockedGhApi.mock.calls[0];
    expect(path).toBe('repos/o/r/issues/7/comments?per_page=100');
    expect(options?.paginate).toBe(true);
    expect(options?.jq).toContain('.user.login == "github-actions[bot]"');
    expect(options?.jq).toContain('<!-- performance-test ');
  });

  it('applies the accept filter before choosing the newest', () => {
    mockedGhApi.mockReturnValue(lines(comment(1, 'mine'), comment(2, 'other')));

    expect(findBotComment('o/r', '7', (body) => body === 'mine')?.id).toBe(1);
  });

  it('returns nothing when there is no comment', () => {
    mockedGhApi.mockReturnValue('');

    expect(findBotComment('o/r', '7')).toBeUndefined();
  });
});

describe('findRequestComments', () => {
  it('bounds the ids and keeps only comments that are exactly the command', () => {
    mockedGhApi.mockReturnValue(
      lines(
        comment(11, '@metamaskbot performance-test'),
        comment(12, '@metamaskbot performance-test please'),
      ),
    );

    const found = findRequestComments('o/r', '7', 20, 10);

    expect(found.map(({ id }) => id)).toStrictEqual([11]);
    expect(mockedGhApi.mock.calls[0][1]?.jq).toContain('.id < 20 and .id > 10');
  });

  it('rejects an id that is not a safe integer', () => {
    expect(() => findRequestComments('o/r', '7', Number.NaN)).toThrow(
      'Invalid comment id',
    );
    expect(() => findRequestComments('o/r', '7', 5, Number.NaN)).toThrow(
      'Invalid comment id',
    );
    expect(mockedGhApi).not.toHaveBeenCalled();
  });
});

describe('upsertComment', () => {
  it('edits the matching comment', () => {
    mockedGhApi.mockReturnValueOnce(lines(comment(5, 'old')));

    upsertComment('o/r', '7', 'new body');

    expect(mockedGhApi).toHaveBeenLastCalledWith(
      'repos/o/r/issues/comments/5',
      { method: 'PATCH', body: { body: 'new body' } },
    );
  });

  it('posts a new comment when none matches', () => {
    mockedGhApi.mockReturnValueOnce('');

    upsertComment('o/r', '7', 'new body');

    expect(mockedGhApi).toHaveBeenLastCalledWith(
      'repos/o/r/issues/7/comments',
      {
        method: 'POST',
        body: { body: 'new body' },
      },
    );
  });
});

describe('collapseComment', () => {
  it('minimizes the comment as outdated through GraphQL', () => {
    collapseComment('node-1');

    const [path, options] = mockedGhApi.mock.calls[0];
    expect(path).toBe('graphql');
    expect(options?.body).toMatchObject({
      query: expect.stringContaining('classifier: OUTDATED'),
      variables: { id: 'node-1' },
    });
  });
});
