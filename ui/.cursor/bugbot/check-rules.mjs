#!/usr/bin/env node
// Checks that ui/.cursor/bugbot/design-system-ui-review-rules.md stays within
// Bugbot's rule limits and stays in sync with the skills installed by `yarn skills`.
//
// - Bugbot loads each linked file as one rule with a 30,000-character limit, so the
//   file size is always enforced.
// - The source skills live under .cursor/skills/, which is gitignored and generated
//   per machine by `yarn skills` from the MetaMask/skills repo (cache tracks main,
//   not a pin). When the installed copies are present, their sha256 digests are
//   compared against the digests recorded in the file's provenance header; a
//   mismatch means the skills moved past the recorded source and the condensed file
//   is out of date. When the skills are not installed (e.g. a CI checkout), the
//   digest check is skipped.
//
// Usage:
//   node ui/.cursor/bugbot/check-rules.mjs                 check (exit 1 on failure)
//   node ui/.cursor/bugbot/check-rules.mjs --print-header  print a fresh provenance
//                                                          block to paste into the
//                                                          rules file after
//                                                          re-condensing it

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const BUGBOT_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(BUGBOT_DIR, '..', '..', '..');
const RULES_FILE = join(BUGBOT_DIR, 'design-system-ui-review-rules.md');
const NESTED_BUGBOT_FILE = resolve(BUGBOT_DIR, '..', 'BUGBOT.md');
const SKILLS_CACHE_DIR = join(REPO_ROOT, '.skills-cache', 'metamask-skills');
const MAX_RULE_CHARS = 30_000;

const SKILL_SOURCES = [
  ['ui-development', '.cursor/skills/mms-ui-development/SKILL.md'],
  ['content-guidelines', '.cursor/skills/mms-content-guidelines/SKILL.md'],
];

/**
 * @param {string} path
 * @returns {string}
 */
function sha256(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

/**
 * Parses the provenance header of the rules file.
 *
 * @param {string} text
 * @returns {{ commit?: string, digests: Map<string, string> }}
 */
function parseHeader(text) {
  const commit = /^- Source commit: ([0-9a-f]{40})/m.exec(text)?.[1];
  const digests = new Map();
  const digestPattern =
    /^ {2}- (ui-development|content-guidelines): ([0-9a-f]{64})$/gm;
  for (const [, name, digest] of text.matchAll(digestPattern)) {
    digests.set(name, digest);
  }
  return { commit, digests };
}

/**
 * Builds a fresh provenance block from the skills cache and installed skills.
 *
 * @returns {string}
 */
function buildHeader() {
  let commit = '<run `yarn skills`, then re-run with the cache present>';
  let commitDate = '<date>';
  if (existsSync(join(SKILLS_CACHE_DIR, '.git'))) {
    const output = execFileSync(
      'git',
      ['-C', SKILLS_CACHE_DIR, 'log', '-1', '--format=%H %cs'],
      { encoding: 'utf8' },
    ).trim();
    [commit, commitDate] = output.split(' ');
  }

  const skillsPackagePath = join(
    REPO_ROOT,
    'node_modules',
    '@metamask',
    'skills',
    'package.json',
  );
  const skillsPackageVersion = existsSync(skillsPackagePath)
    ? JSON.parse(readFileSync(skillsPackagePath, 'utf8')).version
    : 'unknown';

  const digestLines = SKILL_SOURCES.map(([name, relativePath]) => {
    const installedPath = resolve(REPO_ROOT, relativePath);
    if (!existsSync(installedPath)) {
      return `  - ${name}: <skills not installed; run \`yarn skills\` first>`;
    }
    return `  - ${name}: ${sha256(installedPath)}`;
  });

  return [
    'Provenance — condensed from MetaMask/skills:',
    '',
    `- Source commit: ${commit} (main, ${commitDate}),`,
    `  installed in this repo by the \`@metamask/skills\` npm ${skillsPackageVersion} CLI (\`yarn skills\`).`,
    '- Source digests (sha256 of the installed composed copies under `.cursor/skills/`,',
    '  which are per-machine generated and not tracked):',
    ...digestLines,
    '- Source files (plain-text paths, in the MetaMask/skills repo):',
    '  - domains/ui/skills/ui-development/skill.md',
    '  - domains/ui/skills/ui-development/repos/metamask-extension.md',
    '  - domains/ui/skills/content-guidelines/skill.md',
    '  - domains/ui/skills/content-guidelines/repos/metamask-extension.md',
  ].join('\n');
}

function check() {
  const failures = [];
  const notes = [];

  if (!existsSync(RULES_FILE)) {
    console.error(`FAIL: rules file not found: ${RULES_FILE}`);
    process.exitCode = 1;
    return;
  }

  const text = readFileSync(RULES_FILE, 'utf8');
  const size = statSync(RULES_FILE).size;
  if (size > MAX_RULE_CHARS) {
    failures.push(
      `rules file is ${size} characters; Bugbot's per-rule limit is ${MAX_RULE_CHARS}. Condense it further.`,
    );
  } else {
    console.log(
      `ok: rules file is ${size} characters (limit ${MAX_RULE_CHARS}).`,
    );
  }

  const { commit, digests } = parseHeader(text);
  if (!commit) {
    failures.push(
      'provenance header has no "- Source commit: <40-hex sha>" line.',
    );
  }
  for (const [name] of SKILL_SOURCES) {
    if (!digests.has(name)) {
      failures.push(`provenance header has no "${name}" digest line.`);
    }
  }

  const nestedText = existsSync(NESTED_BUGBOT_FILE)
    ? readFileSync(NESTED_BUGBOT_FILE, 'utf8')
    : '';
  if (!nestedText.includes('bugbot/design-system-ui-review-rules.md')) {
    failures.push(
      `ui/.cursor/BUGBOT.md does not link bugbot/design-system-ui-review-rules.md by relative path.`,
    );
  } else {
    console.log(
      'ok: ui/.cursor/BUGBOT.md links the rules file by relative path.',
    );
  }

  for (const [name, relativePath] of SKILL_SOURCES) {
    const installedPath = resolve(REPO_ROOT, relativePath);
    if (!existsSync(installedPath)) {
      notes.push(`${relativePath} not installed; skipping its digest check.`);
      continue;
    }
    const actual = sha256(installedPath);
    const recorded = digests.get(name);
    if (actual === recorded) {
      console.log(`ok: ${name} matches the recorded digest.`);
    } else if (!recorded) {
      failures.push(`${name} has no recorded digest to compare against.`);
    } else {
      failures.push(
        `${name} differs from the digest recorded in the header — the installed skills moved past the recorded source commit (${(commit ?? 'unknown').slice(0, 12)}). Re-condense the rules file from the updated skills, then replace its provenance block with \`node ui/.cursor/bugbot/check-rules.mjs --print-header\`.`,
      );
    }
  }

  for (const note of notes) {
    console.log(`note: ${note}`);
  }
  if (failures.length > 0) {
    for (const failure of failures) {
      console.error(`FAIL: ${failure}`);
    }
    process.exitCode = 1;
  } else {
    console.log('ok: design-system-ui-review-rules.md is in sync.');
  }
}

if (process.argv.includes('--print-header')) {
  console.log(buildHeader());
} else {
  check();
}
