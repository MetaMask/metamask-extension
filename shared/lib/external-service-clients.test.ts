import { existsSync, readdirSync, readFileSync } from 'fs';
import { join, relative, resolve } from 'path';
import {
  EXTERNAL_SERVICE_CLIENTS,
  type ExternalServiceClientEntry,
} from './external-service-clients';

const REPO_ROOT = resolve(__dirname, '../..');
const SCAN_ROOTS = ['app/scripts', 'shared', 'ui'];
const SOURCE_FILE = /\.(?:ts|tsx|js|jsx)$/u;
const NOT_PRODUCTION_SOURCE =
  /\.test\.|\.stories\.|\.proof\.|\.d\.ts$|\/test\/|__mocks__|\/migrations\/|\/vendor\//u;

// Value imports of the fetch helpers, direct `fetch(` calls, a global or
// injected `fetch`, and `fetch.bind(` (how an init file hands the global to a
// core service). A type-only import does not start a request.
const STARTS_REQUESTS =
  /^import\s+(?!type\b)(?!\{\s*type\b)[^;]*fetch-with-(?:cache|timeout)'|(?<![\w.#])fetch\(|\b(?:globalThis|window)\.fetch\b|\bfetchFn\(|(?<![\w.#])fetch\.bind\(/mu;

function listSourceFiles(directory: string): string[] {
  return readdirSync(join(REPO_ROOT, directory), {
    withFileTypes: true,
  }).flatMap((entry) => {
    const path = `${directory}/${entry.name}`;
    if (entry.isDirectory()) {
      return listSourceFiles(path);
    }
    return SOURCE_FILE.test(path) && !NOT_PRODUCTION_SOURCE.test(path)
      ? [path]
      : [];
  });
}

// Typed as the entry union so that the state checks still compile while no
// client is in one of the states.
const entries: [string, ExternalServiceClientEntry][] = Object.entries(
  EXTERNAL_SERVICE_CLIENTS,
);

describe('EXTERNAL_SERVICE_CLIENTS', () => {
  it('lists every production file that starts a network request', () => {
    const unlisted = SCAN_ROOTS.flatMap(listSourceFiles).filter(
      (file) =>
        STARTS_REQUESTS.test(readFileSync(join(REPO_ROOT, file), 'utf8')) &&
        !(file in EXTERNAL_SERVICE_CLIENTS),
    );

    expect(unlisted).toStrictEqual([]);
  });

  it('lists only files that exist', () => {
    expect(
      entries.filter(([file]) => !existsSync(join(REPO_ROOT, file))),
    ).toStrictEqual([]);
  });

  it('names a token-taking entry point in each migrated client', () => {
    const missing = entries.filter(([file, entry]) => {
      if (entry.state !== 'migrated') {
        return false;
      }
      const source = readFileSync(join(REPO_ROOT, file), 'utf8');
      return (
        !/BasicFunctionalityToken|gateOnBasicFunctionality/u.test(source) ||
        !source.includes(entry.entry)
      );
    });

    expect(missing).toStrictEqual([]);
  });

  it('gives every exempt or unmigrated client a reason', () => {
    const withoutReason = entries.filter(
      ([, entry]) => entry.state !== 'migrated' && entry.reason.length === 0,
    );

    expect(withoutReason).toStrictEqual([]);
  });

  it('keeps paths relative to the repository root', () => {
    expect(
      entries.filter(
        ([file]) => relative(REPO_ROOT, join(REPO_ROOT, file)) !== file,
      ),
    ).toStrictEqual([]);
  });
});
