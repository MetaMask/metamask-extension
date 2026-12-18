// Applies the LavaMoat policy patches CI produced (artifacts `lavamoat-policy-diff-*`,
// downloaded into --dir) and checks each file ends up byte-identical to CI's result.
// Local `yarn lavamoat:auto` is unreliable, so CI's own diff is the source of truth.
//
// Usage: node .github/scripts/audit-autofix/lavamoat-apply-ci-diff.mts --dir <patch-dir>
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { argValue } from '../shared/cli.mts';
import {
  hashMismatches,
  parsePatchFiles,
  unexpectedPaths,
} from '../shared/lavamoat-patch.mts';

const git = (...args: string[]): string =>
  execFileSync('git', args, { encoding: 'utf8' }).trim();

function main(): void {
  const dir = argValue('--dir');
  if (!dir) {
    throw new Error('Missing --dir');
  }

  // CI uploads no artifact when it produced no policy diff.
  const patches = existsSync(dir)
    ? readdirSync(dir)
        .filter((name) => name.endsWith('.patch'))
        .sort()
    : [];
  if (patches.length === 0) {
    console.log('No policy patches to apply.');
    return;
  }

  const failures: string[] = [];
  for (const name of patches) {
    const file = join(dir, name);
    const files = parsePatchFiles(readFileSync(file, 'utf8'));

    const unexpected = unexpectedPaths(files);
    if (unexpected.length > 0) {
      failures.push(
        `${name} touches non-policy files: ${unexpected.join(', ')}`,
      );
      continue;
    }

    try {
      git('apply', file);
    } catch (error) {
      failures.push(`${name}: git apply failed: ${(error as Error).message}`);
      continue;
    }
    const bad = hashMismatches(files, (path) => git('hash-object', path));
    if (bad.length > 0) {
      failures.push(
        `${name}: hash differs from CI for ${bad.map(({ path }) => path).join(', ')}`,
      );
    }
    console.log(`${name}: applied ${files.length} files.`);
  }

  if (failures.length > 0) {
    console.error(failures.join('\n'));
    process.exitCode = 1;
  }
}

main();
