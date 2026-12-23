import { ghApi } from '../shared/gh-api.mts';
import { findBuiltOnto } from './build-base.mts';

jest.mock('../shared/gh-api.mts');

const mockedGhApi = jest.mocked(ghApi);

const merge = 'a'.repeat(40);
const parent = 'b'.repeat(40);
const head = 'c'.repeat(40);

// Answers each API path the way GitHub does; a missing path fails the test.
function respond(answers: Record<string, string>) {
  mockedGhApi.mockImplementation((path) => {
    if (!(path in answers)) {
      throw new Error(`Unexpected request: ${path}`);
    }
    return answers[path];
  });
}

const statusPath = `repos/o/r/commits/${head}/status`;

afterEach(() => {
  jest.resetAllMocks();
});

describe('findBuiltOnto', () => {
  it('returns the first parent of the merge commit a pull request build was made on', () => {
    respond({
      [statusPath]: '555\n',
      'repos/o/r/actions/runs/555': JSON.stringify({
        event: 'pull_request',
        headSha: head,
        workflows: [
          {
            path: 'o/r/.github/workflows/main.yml@refs/pull/7/merge',
            sha: merge,
          },
          { path: `o/r/.github/workflows/run-build.yml@${merge}`, sha: merge },
        ],
      }),
      [`repos/o/r/commits/${merge}`]: `${parent}\n`,
    });

    expect(findBuiltOnto('o/r', head)).toBe(parent);
  });

  it('returns the commit itself for a build reused from a push', () => {
    respond({
      [statusPath]: '555',
      'repos/o/r/actions/runs/555': JSON.stringify({
        event: 'push',
        headSha: parent,
        workflows: [],
      }),
    });

    expect(findBuiltOnto('o/r', head)).toBe(parent);
  });

  it('returns nothing when the head has no builds-from-run status', () => {
    respond({ [statusPath]: '' });

    expect(findBuiltOnto('o/r', head)).toBeUndefined();
  });

  it('returns nothing when the run names no build workflow', () => {
    respond({
      [statusPath]: '555',
      'repos/o/r/actions/runs/555': JSON.stringify({
        event: 'pull_request',
        headSha: head,
        workflows: [],
      }),
    });

    expect(findBuiltOnto('o/r', head)).toBeUndefined();
  });

  it('returns nothing for a run from another kind of event', () => {
    respond({
      [statusPath]: '555',
      'repos/o/r/actions/runs/555': JSON.stringify({
        event: 'workflow_dispatch',
        headSha: parent,
        workflows: [],
      }),
    });

    expect(findBuiltOnto('o/r', head)).toBeUndefined();
  });

  it('returns nothing when the merge commit has no parent', () => {
    respond({
      [statusPath]: '555',
      'repos/o/r/actions/runs/555': JSON.stringify({
        event: 'pull_request',
        headSha: head,
        workflows: [
          { path: 'o/r/.github/workflows/run-build.yml@x', sha: merge },
        ],
      }),
      [`repos/o/r/commits/${merge}`]: '\n',
    });

    expect(findBuiltOnto('o/r', head)).toBeUndefined();
  });
});
