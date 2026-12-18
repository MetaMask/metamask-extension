import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

/** Value after `name` in the command line (`--out file`), or undefined when the flag is absent. */
export function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
}

/** Like `argValue`, but a missing flag is an error. */
export function requiredArg(name: string): string {
  const value = argValue(name);
  if (!value) {
    throw new Error(`Missing ${name}`);
  }
  return value;
}

/** The repository these scripts are written for; a fork run must not act like it. */
export const CANONICAL_REPO = 'MetaMask/metamask-extension';

/** The repository the workflow runs in, or the canonical one when run by hand. */
export function currentRepo(): string {
  return process.env.GITHUB_REPOSITORY || CANONICAL_REPO;
}

/** Parses a JSON file; a missing or malformed file throws. */
export function readJsonFile<Shape>(path: string): Shape {
  return JSON.parse(readFileSync(path, 'utf8')) as Shape;
}

/** Parses newline-delimited JSON (one `| tojson` value per line). */
export function jsonLines<Shape>(text: string): Shape[] {
  return text
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Shape);
}

/** Output of `git <args>`; a failing command throws. */
export function git(...args: string[]): string {
  return execFileSync('git', args, {
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
}

/** What the working tree changed in `yarn.lock` against HEAD, with no context lines. */
export function lockfileDiff(): string {
  return git('diff', 'HEAD', '-U0', '--no-color', '--', 'yarn.lock');
}
