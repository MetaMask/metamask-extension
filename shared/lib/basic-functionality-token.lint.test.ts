import { execFile } from 'child_process';
import { join } from 'path';
import { promisify } from 'util';

const REPO_ROOT = join(__dirname, '..', '..');

const FIXTURE = 'app/scripts/lib/basic-functionality-token-lint-fixture.ts';

// Files that may build a token: the token module, its two readers and tests.
const EXEMPT_FILES = [
  'shared/lib/basic-functionality-token.ts',
  'shared/lib/basic-functionality-token.test.ts',
  'app/scripts/lib/basic-functionality-token.ts',
  'ui/selectors/basic-functionality-token.ts',
];

// Loading the repo's full type-aware config takes about a minute.
const TIMEOUT_MS = 10 * 60 * 1000;

type LintResult = {
  filePath: string;
  messages: { ruleId: string | null; line: number; message: string }[];
};

/**
 * Lints the files through the same CLI and config as `yarn lint:eslint`, with
 * inline directives ignored so that the fixture's blanket disable does not
 * hide the restrictions under test. The CLI exits 1 when it reports errors.
 *
 * @param files - Repo-relative paths to lint.
 * @returns The Basic Functionality restriction messages, keyed by file.
 */
async function restrictionMessages(files: string[]) {
  const stdout = await promisify(execFile)(
    join(REPO_ROOT, 'node_modules/.bin/eslint'),
    ['-c', '.eslintrc.js', '--no-inline-config', '--format', 'json', ...files],
    { cwd: REPO_ROOT, maxBuffer: 64 * 1024 * 1024 },
  )
    .then(({ stdout: out }) => out)
    .catch((error: { code?: number; stdout?: string }) => {
      if (error.code !== 1 || !error.stdout) {
        throw error;
      }
      return error.stdout;
    });

  return Object.fromEntries(
    (JSON.parse(stdout) as LintResult[]).map(({ filePath, messages }) => [
      filePath.replace(`${REPO_ROOT}/`, ''),
      messages
        .filter(
          ({ ruleId, message }) =>
            (ruleId === 'no-restricted-syntax' ||
              ruleId === 'no-restricted-imports') &&
            /BasicFunctionalityToken|Basic Functionality/u.test(message),
        )
        .map(({ ruleId, line }) => [ruleId, line]),
    ]),
  );
}

describe('Basic Functionality token lint restrictions', () => {
  let reported: Awaited<ReturnType<typeof restrictionMessages>>;

  beforeAll(async () => {
    reported = await restrictionMessages([FIXTURE, ...EXEMPT_FILES]);
  }, TIMEOUT_MS);

  it('reports each cast to the token or a gated callback and the import of the minting function in a production file', () => {
    expect(reported[FIXTURE]).toStrictEqual([
      ['no-restricted-imports', 6],
      ['no-restricted-syntax', 13],
      ['no-restricted-syntax', 14],
      ['no-restricted-syntax', 15],
      ['no-restricted-syntax', 16],
    ]);
  });

  it('allows the token module, its readers and tests to build a token', () => {
    expect(EXEMPT_FILES.map((file) => [file, reported[file]])).toStrictEqual(
      EXEMPT_FILES.map((file) => [file, []]),
    );
  });
});
