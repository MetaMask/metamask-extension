import { execFileSync, spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from '@jest/globals';
import { parse } from 'yaml';

type Workflow = {
  on: Record<string, unknown>;
  permissions: Record<string, string>;
  jobs: Record<
    string,
    {
      permissions?: Record<string, string>;
      steps: {
        id?: string;
        name: string;
        run?: string;
        uses?: string;
        with?: Record<string, unknown>;
      }[];
    }
  >;
};

function readWorkflow(filename: string): Workflow {
  return parse(
    readFileSync(join('.github', 'workflows', filename), 'utf8'),
  ) as Workflow;
}

const generator = readWorkflow('auto-update-pr-targeting-release.yml');
const writer = readWorkflow('write-release-pr-updates.yml');
const artifactName = 'release-pr-update-2.json';

describe('release PR update workflows', () => {
  it('isolates PR-controlled execution from write credentials', () => {
    const job = generator.jobs['auto-update'];
    const checkout = job.steps.find((step) =>
      step.uses?.startsWith('actions/checkout@'),
    );

    expect(job.permissions ?? generator.permissions).toStrictEqual({
      contents: 'read',
    });
    expect(checkout?.with?.['persist-credentials']).toBe(false);
    expect(checkout?.with?.ref).toMatch(
      /^\$\{\{\s*github\.event\.pull_request\.head\.sha\s*\}\}$/u,
    );
    expect(checkout?.with?.token ?? '').toMatch(
      /^(?:\$\{\{\s*github\.token\s*\}\})?$/u,
    );
    expect(JSON.stringify(generator)).not.toMatch(/\bsecrets\s*(?:\.|\[)/u);
    expect(Object.keys(writer.on)).toStrictEqual(['workflow_run']);
  });

  it('requests approval only after a read-only eligibility check', () => {
    const { preflight, write } = writer.jobs;

    expect(preflight).not.toHaveProperty('environment');
    expect(preflight.permissions).toStrictEqual({
      actions: 'read',
      contents: 'read',
      'pull-requests': 'read',
    });
    expect(preflight).toHaveProperty(
      'outputs.eligible',
      expect.stringMatching(
        /^\$\{\{\s*steps\.source\.outputs\.eligible\s*\}\}$/u,
      ),
    );
    expect(write).toMatchObject({
      environment: 'release-pr-update',
      if: expect.stringMatching(
        /^\$\{\{\s*needs\.preflight\.outputs\.eligible\s*==\s*'true'\s*\}\}$/u,
      ),
      needs: 'preflight',
    });
    expect(write.steps[0]).toStrictEqual(
      preflight.steps.find((step) => step.id === 'source'),
    );
  });

  it('passes generated updates as a single file without archive extraction', () => {
    const upload = generator.jobs['auto-update'].steps.find((step) =>
      step.uses?.startsWith('actions/upload-artifact@'),
    );
    const download = writer.jobs.write.steps.find((step) =>
      step.uses?.startsWith('actions/download-artifact@'),
    );

    expect(upload?.with?.archive).toBe(false);
    expect(download?.with?.['skip-decompress']).toBe(true);
  });
});

const describeWithShellDependencies =
  process.platform === 'linux' &&
  spawnSync('jq', ['--version'], { stdio: 'ignore' }).status === 0
    ? describe
    : describe.skip;

describeWithShellDependencies('release PR generator', () => {
  it('packages generated updates without including unrelated tracked changes', () => {
    const directory = mkdtempSync(join(tmpdir(), 'release-pr-generator-'));
    const output = join(directory, artifactName);
    const stepOutput = join(directory, 'github-output');
    const git = (...args: string[]) =>
      execFileSync('git', args, { cwd: directory, stdio: 'pipe' });
    const step = generator.jobs['auto-update'].steps.find(
      ({ id }) => id === 'updates',
    );

    try {
      git('init', '-q');
      writeFileSync(join(directory, 'yarn.lock'), 'original\n');
      writeFileSync(join(directory, 'package.json'), '{}\n');
      git('add', 'yarn.lock', 'package.json');
      git(
        '-c',
        'user.name=Test',
        '-c',
        'user.email=test@example.com',
        '-c',
        'commit.gpgsign=false',
        'commit',
        '-qm',
        'Fixture',
      );
      writeFileSync(join(directory, 'yarn.lock'), 'updated\n');
      writeFileSync(join(directory, 'package.json'), '{"updated":true}\n');
      if (!step?.run) {
        throw new Error('Artifact packaging step missing');
      }
      execFileSync('bash', ['-e', '-o', 'pipefail', '-c', step.run], {
        cwd: directory,
        env: {
          PATH: process.env.PATH,
          OUTPUT: output,
          GITHUB_OUTPUT: stepOutput,
        },
        stdio: 'pipe',
      });

      expect(JSON.parse(readFileSync(output, 'utf8'))).toStrictEqual([
        { path: 'yarn.lock', contents: 'updated\n' },
      ]);
      expect(readFileSync(stepOutput, 'utf8')).toBe('has_changes=true\n');
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

describeWithShellDependencies('release PR writer', () => {
  const headSha = 'a'.repeat(40);
  const otherSha = 'b'.repeat(40);
  const shell = writer.jobs.write.steps;
  const source = shell.find((step) => step.id === 'source')?.run;
  const prepare = shell.find(
    (step) => step.name === 'Validate file updates and prepare commit',
  )?.run;
  const generated = { path: 'yarn.lock', contents: 'updated lockfile\n' };
  let directory: string;

  const ghStub = `
    gh() {
      case "$*" in
        *'/artifacts?'*) echo "$ARTIFACT_COUNT" ;;
        *'/pulls '*) printf '%s\n' "$PR_RESPONSE" ;;
        *'/branches/'*) printf '%s\n' "$BRANCH_RESPONSE" ;;
        *) return 1 ;;
      esac
    }
  `;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'release-pr-update-'));
    mkdirSync(join(directory, 'release-pr-update'));
  });

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  function runStep(
    script: string | undefined,
    env: Record<string, string> = {},
  ) {
    if (!script) {
      throw new Error('Workflow step missing');
    }
    return execFileSync('bash', ['-e', '-o', 'pipefail', '-c', script], {
      env: {
        PATH: process.env.PATH,
        RUNNER_TEMP: directory,
        REPO: 'example/extension',
        HEAD_SHA: headSha,
        ARTIFACT_NAME: artifactName,
        ...env,
      },
      encoding: 'utf8',
      stdio: 'pipe',
    });
  }

  function runSource(
    sha: string,
    branchName: string,
    isProtected: boolean,
    artifactCount = 1,
  ) {
    const output = join(directory, 'output');
    writeFileSync(output, '');
    runStep(`${ghStub}\n${source ?? ''}`, {
      GITHUB_OUTPUT: output,
      ARTIFACT_COUNT: String(artifactCount),
      DEFAULT_BRANCH: 'main',
      REPOSITORY_ID: '99',
      OWNER: 'example',
      HEAD_REF: branchName,
      RUN_ID: '123',
      PR_RESPONSE: JSON.stringify([
        [
          {
            state: 'open',
            base: { ref: 'release/1.2.3', repo: { id: 99 } },
            head: { ref: branchName, sha, repo: { id: 99 } },
          },
        ],
      ]),
      BRANCH_RESPONSE: JSON.stringify({
        protected: isProtected,
        commit: { sha },
      }),
    });
    return readFileSync(output, 'utf8');
  }

  function runPrepare(
    updates: { path: string; contents: string }[],
    writerBotLogin = 'example-writer[bot]',
  ) {
    writeFileSync(
      join(directory, 'release-pr-update', artifactName),
      JSON.stringify(updates),
    );
    runStep(prepare, {
      HEAD_REF: 'fix/updates',
      RELEASE_PR_UPDATE_BOT_LOGIN: writerBotLogin,
    });
  }

  it.each([
    ['a stale PR head', otherSha, 'fix/updates', false],
    ['a protected branch', headSha, 'fix/updates', true],
    ['a release branch', headSha, 'release/1.2.4', false],
  ])('does not select %s', (_description, sha, branchName, isProtected) => {
    expect(runSource(sha, branchName, isProtected)).toBe('');
  });

  it('skips write-back when there is no matching artifact', () => {
    expect(runSource(headSha, 'fix/updates', false, 0)).toBe('');
  });

  it('prepares an atomic update to the current PR head with unchanged file contents', () => {
    expect(runSource(headSha, 'fix/updates', false)).toBe('eligible=true\n');
    runPrepare([generated]);

    const request = JSON.parse(
      readFileSync(join(directory, 'release-pr-commit.json'), 'utf8'),
    );
    expect(request.variables.input).toMatchObject({
      branch: {
        repositoryNameWithOwner: 'example/extension',
        branchName: 'fix/updates',
      },
      expectedHeadOid: headSha,
      fileChanges: {
        additions: [
          {
            path: generated.path,
            contents: Buffer.from(generated.contents).toString('base64'),
          },
        ],
      },
    });
  });

  it('fails with valid updates when the writer bot login is not configured', () => {
    expect(() => runPrepare([generated], '')).toThrow();
  });

  it.each([
    [
      'unapproved paths',
      [{ ...generated, path: '.github/workflows/main.yml' }],
    ],
    ['duplicate paths', [generated, generated]],
  ])('rejects %s instead of preparing a commit', (_description, updates) => {
    expect(() => runPrepare(updates)).toThrow();
  });
});
