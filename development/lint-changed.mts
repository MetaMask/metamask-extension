/**
 * This file was entirely written by AI.
 * Initial prompt: "Help me change lint:changed:fix so it runs on Windows"
 * AI System: VSCode Copilot
 * AI Model: GPT-5.2
 */

import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

type LintChangedOptions = {
  fix: boolean;
};

const JS_TS_TSX_MTS_SNAP_FILE_REGEX = /\.(js|mjs|ts|tsx|mts|snap)$/u;
// Controllers and services exposing messenger methods live under `app/`.
const MESSENGER_SOURCE_FILE_REGEX = /^app\/.*\.ts$/u;
const require = createRequire(import.meta.url);

function runGit(args: string[]): string {
  const result = spawnSync('git', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  });

  // Mirror git CLI semantics: non-zero exit should fail this script.
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }

  return result.stdout;
}

function getChangedFileNames(): string[] {
  const untracked = runGit(['ls-files', '--others', '--exclude-standard'])
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean);

  const staged = runGit(['diff', '--name-only', '--cached', '--diff-filter=d'])
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean);

  const unstaged = runGit(['diff', '--name-only', '--diff-filter=d'])
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean);

  const unique = new Set<string>();
  for (const file of [...untracked, ...staged, ...unstaged]) {
    unique.add(file);
  }

  return [...unique];
}

function parseArgs(argv: string[]): LintChangedOptions {
  return {
    fix: argv.includes('--fix'),
  };
}

function chunkByApproxCommandLength(
  items: string[],
  baseLength: number,
): string[][] {
  const maxLen = process.platform === 'win32' ? 7500 : 100000;

  const chunks: string[][] = [];
  let current: string[] = [];
  let currentLen = baseLength;

  for (const item of items) {
    const itemLen = item.length + 1;

    if (current.length === 0) {
      current.push(item);
      currentLen = baseLength + itemLen;
      continue;
    }

    const nextLen = currentLen + itemLen;
    if (nextLen > maxLen) {
      chunks.push(current);
      current = [item];
      currentLen = baseLength + itemLen;
      continue;
    }

    current.push(item);
    currentLen = nextLen;
  }

  if (current.length > 0) {
    chunks.push(current);
  }

  return chunks;
}

function runToolOnFiles(
  toolBin: string,
  toolArgs: string[],
  files: string[],
): number {
  const argsWithDelimiter = [...toolArgs, '--'];
  const baseCommandLength =
    process.execPath.length +
    toolBin.length +
    argsWithDelimiter.join(' ').length +
    3;
  const fileChunks = chunkByApproxCommandLength(files, baseCommandLength);

  let worstExitCode = 0;

  for (const fileChunk of fileChunks) {
    const result = spawnSync(
      process.execPath,
      [toolBin, ...argsWithDelimiter, ...fileChunk],
      {
        stdio: 'inherit',
      },
    );

    const exitCode = result.status ?? 1;
    if (exitCode !== 0) {
      worstExitCode = Math.max(worstExitCode, exitCode);
    }
  }

  return worstExitCode;
}

/**
 * Generates (with `--fix`) or checks the `*-method-action-types.ts` files for
 * the directories of changed `app/` TypeScript files, mirroring
 * `yarn messenger-action-types:check` in `yarn lint`.
 *
 * @param changedFiles - Changed file paths, relative to the repo root.
 * @param fix - Whether to regenerate instead of checking.
 * @returns The first non-zero exit code, or 0.
 */
function runMessengerActionTypes(changedFiles: string[], fix: boolean): number {
  const directories = [
    ...new Set(
      changedFiles
        .filter((file) => MESSENGER_SOURCE_FILE_REGEX.test(file))
        .map((file) => path.posix.dirname(file)),
    ),
  ];
  const cli = path.join(
    path.dirname(require.resolve('@metamask/messenger-cli/package.json')),
    'dist',
    'cli.js',
  );
  for (const directory of directories) {
    const result = spawnSync(
      process.execPath,
      [cli, directory, '--formatter', 'oxfmt', fix ? '--generate' : '--check'],
      { stdio: 'inherit' },
    );
    if (result.status !== 0) {
      return result.status ?? 1;
    }
  }
  return 0;
}

/**
 * Formats and lints the JavaScript and TypeScript files changed in the current
 * working tree.
 *
 * @param argv - Command-line arguments. Pass `--fix` to write formatting and
 * apply ESLint fixes.
 */
export function main(argv = process.argv.slice(2)): void {
  const options = parseArgs(argv);

  const changedFiles = getChangedFileNames().filter((file) =>
    JS_TS_TSX_MTS_SNAP_FILE_REGEX.test(file),
  );

  if (changedFiles.length === 0) {
    process.stdout.write('No changed JS/TS/TSX/MTS/SNAP files to lint.\n');
    return;
  }

  process.stdout.write(
    `Formatting and linting ${changedFiles.length} changed files:\n`,
  );
  for (const file of changedFiles) {
    process.stdout.write(`${file}\n`);
  }
  process.stdout.write('\n');

  const messengerActionTypesExitCode = runMessengerActionTypes(
    changedFiles,
    options.fix,
  );
  if (messengerActionTypesExitCode !== 0) {
    process.exit(messengerActionTypesExitCode);
  }

  const oxfmtBin = path.join(
    path.dirname(require.resolve('oxfmt/package.json')),
    'bin',
    'oxfmt',
  );
  const eslintBin = path.join(
    path.dirname(require.resolve('eslint/package.json')),
    'bin',
    'eslint.js',
  );

  const oxfmtExitCode = runToolOnFiles(
    oxfmtBin,
    [
      '-c',
      'oxfmt.config.mts',
      ...(options.fix ? [] : ['--check']),
      '--no-error-on-unmatched-pattern',
    ],
    changedFiles,
  );
  if (oxfmtExitCode !== 0) {
    process.exit(oxfmtExitCode);
  }

  const eslintArgsBase = [
    ...(options.fix ? ['--fix'] : []),
    '--cache',
    '--cache-location',
    path.join('node_modules', '.cache', 'eslint', '.eslint-cache'),
    '-c',
    './.eslintrc.js',
  ];

  const eslintExitCode = runToolOnFiles(
    eslintBin,
    eslintArgsBase,
    changedFiles,
  );
  if (eslintExitCode !== 0) {
    process.exit(eslintExitCode);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
