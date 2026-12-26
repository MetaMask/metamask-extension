/**
 * @jest-environment node
 */
import { readdirSync, readFileSync } from 'fs';
import { join, relative } from 'path';
import { encrypt as encryptWithLibraryDefaults } from '@metamask/browser-passworder';
import { encryptorFactory } from './encryptor-factory';

const MINIMUM_ITERATIONS = 600_000;
const ROOT = join(__dirname, '..', '..', '..');
const FACTORY_PATH = join('app', 'scripts', 'lib', 'encryptor-factory.ts');

type ConstructionSite = { file: string; iterations: number };

function listSourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      return entry.name === 'node_modules' ? [] : listSourceFiles(path);
    }
    return /\.(js|ts|tsx)$/u.test(entry.name) &&
      !/\.(test|stories)\./u.test(entry.name)
      ? [path]
      : [];
  });
}

// Resolves a literal such as `600_000`, or a constant declared in the file.
function resolveIterations(
  argument: string,
  source: string,
): number | undefined {
  const literal = /^[\d_]+$/u.test(argument)
    ? argument
    : new RegExp(`${argument}\\s*=\\s*([\\d_]+)`, 'u').exec(source)?.[1];
  return literal === undefined ? undefined : Number(literal.replace(/_/gu, ''));
}

// Every `encryptorFactory(...)` call in the production sources, with its count.
function findConstructionSites(): ConstructionSite[] {
  const sites: ConstructionSite[] = [];
  for (const directory of ['app', 'shared', 'ui']) {
    for (const path of listSourceFiles(join(ROOT, directory))) {
      const file = relative(ROOT, path);
      if (file === FACTORY_PATH) {
        continue;
      }
      const source = readFileSync(path, 'utf8');
      for (const [, argument] of source.matchAll(
        /encryptorFactory\(\s*([\w.]+)/gu,
      )) {
        const iterations = resolveIterations(argument, source);
        if (iterations === undefined) {
          throw new Error(
            `Cannot resolve the iteration count passed to encryptorFactory in ${file}`,
          );
        }
        sites.push({ file, iterations });
      }
    }
  }
  return sites;
}

function readIterations(vault: string): number | undefined {
  const { keyMetadata } = JSON.parse(vault);
  return keyMetadata?.algorithm === 'PBKDF2'
    ? keyMetadata.params.iterations
    : undefined;
}

// Deriving a key with 600,000 iterations takes a moment on a loaded machine.
jest.setTimeout(30_000);

describe('PBKDF2 iterations of the encryptors the extension constructs', () => {
  const sites = findConstructionSites();

  it('finds the places that construct an encryptor', () => {
    expect(sites.length).toBeGreaterThan(0);
  });

  for (const { file, iterations } of sites) {
    it(`derives vault keys with at least 600,000 PBKDF2 iterations for the encryptor built in ${file}`, async () => {
      const encryptor = encryptorFactory(iterations);

      const vault = await encryptor.encrypt('password', { secret: 'value' });

      const recorded = readIterations(vault);
      expect(recorded).toBeGreaterThanOrEqual(MINIMUM_ITERATIONS);
      expect(recorded).toBe(iterations);
    });
  }

  it('derives vault keys with at least 600,000 PBKDF2 iterations when no custom encryptor is given', async () => {
    const vault = await encryptWithLibraryDefaults('password', {
      secret: 'value',
    });

    expect(readIterations(vault)).toBeGreaterThanOrEqual(MINIMUM_ITERATIONS);
  });
});
