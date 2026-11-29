/**
 * Unused CSS selector check driven by PurgeCSS.
 *
 * The single global stylesheet (`ui/css/index.scss`) is compiled with the same
 * sass options the webpack build uses, then analyzed with PurgeCSS in
 * report-only mode (`rejected`) against every file that can reference class
 * names. Nothing is stripped: the check only reports selectors that could
 * be removed. A committed baseline makes CI fail on *new* unused CSS only.
 *
 * Modes (see package.json):
 * - `check`  compare the current report against the baseline (CI)
 * - `update` regenerate the baseline (refuses to grow without `--allow-grow`)
 * - `report` print the detailed report (top offenders, skipped candidates)
 */

import {
  existsSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileAsync } from 'sass-embedded';
import postcss from 'postcss';
import { PurgeCSS } from 'purgecss';
import chalk from 'chalk';
import {
  buildBaselineKey,
  diffBaseline,
  extractDynamicFragments,
  findDynamicReferenceReason,
  mergeFragments,
  parseBaselineKey,
  parseJsonc,
  selectorTokens,
  splitTopLevelSelector,
  type DynamicFragments,
} from './unused-css-lib';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(SCRIPT_DIR, '..');
/** The one stylesheet every extension page loads (app/html/partials/partial-head.html). */
const ENTRY_SCSS = join(REPO_ROOT, 'ui/css/index.scss');
const BASELINE_FILE = join(REPO_ROOT, 'scripts/unused-css-baseline.jsonc');

/**
 * Sass options mirrored from development/webpack/webpack.config.ts
 * (sass-loader → sass-embedded, api 'modern-compiler').
 */
const SASS_OPTIONS = {
  loadPaths: [join(REPO_ROOT, 'ui/css'), join(REPO_ROOT, 'node_modules')],
  quietDeps: true,
  silenceDeprecations: ['import' as const],
  charset: false as const,
};

/**
 * Where class names can be referenced. Kept deliberately broad so the check
 * never deletes CSS that is only used from tests, storybook, locale strings,
 * hand-written HTML or the background/offscreen bundles.
 */
const CONTENT_GLOBS: { dir: string; extensions: string[] }[] = [
  { dir: 'ui', extensions: ['.js', '.jsx', '.ts', '.tsx', '.mdx'] },
  { dir: 'app', extensions: ['.js', '.jsx', '.ts', '.tsx', '.html'] },
  { dir: 'shared', extensions: ['.js', '.ts'] },
  {
    dir: '.storybook',
    extensions: ['.js', '.jsx', '.ts', '.tsx', '.css', '.mdx'],
  },
  { dir: 'test', extensions: ['.js', '.jsx', '.ts', '.tsx'] },
];
const WALK_IGNORED_DIRS = new Set(['node_modules', '__snapshots__', '.git']);

/**
 * Additional sources for the repo-wide token scan. This scan is a deletion
 * safety net: a selector whose tokens appear anywhere in the repository (docs,
 * dev tooling, fixtures…) is never reported for deletion.
 */
const TOKEN_SCAN_GLOBS: { dir: string; extensions: string[] }[] = [
  ...CONTENT_GLOBS,
  {
    dir: 'development',
    extensions: ['.js', '.jsx', '.ts', '.tsx', '.md', '.scss'],
  },
  { dir: 'docs', extensions: ['.md', '.mdx'] },
];
const TOKEN_SCAN_EXTENSIONS = new Set([
  '.js',
  '.jsx',
  '.ts',
  '.tsx',
  '.scss',
  '.css',
  '.html',
  '.json',
  '.md',
  '.mdx',
  '.yml',
  '.yaml',
  '.snap',
]);

/**
 * Selectors that are (re)created at runtime by libraries or injected markup,
 * expressed as PurgeCSS safelist regexes. Extend this list when a class name
 * is built at runtime; see docs/unused-css-check.md.
 */
const PURGECSS_SAFELIST = {
  standard: [
    // Sentry's User Feedback widget injects a dialog with this DOM id.
    /^#sentry-feedback$/u,
    // react-tippy adds `tippy-*` classes to its tooltips at runtime.
    /^tippy/u,
    // @material-ui applies global `Mui*` classes to its components at runtime.
    /^Mui/u,
    // react-transition-group derives `<transitionName>-enter`, `-enter-active`,
    // `-enter-done`, `-exit`, … at runtime.
    /-enter(?:-active|-done|-to)?$/u,
    /-exit(?:-active|-done|-to)?$/u,
    /-appear(?:-active|-done|-to)?$/u,
  ],
};

type RuleRecord = {
  selectorParts: string[];
  rejectedParts: string[];
  file: string;
  line: number;
  column: number;
  customProperties: string[];
};

type Candidate = {
  selector: string;
  file: string; // absolute
  line: number;
  column: number;
  skipped: boolean;
  reason: string;
  placeholderOrigin: boolean;
};

type Analysis = {
  compiledCss: string;
  rules: RuleRecord[];
  candidates: Candidate[];
  stats: {
    compileMs: number;
    purgeMs: number;
    totalMs: number;
    contentFileCount: number;
    ourRuleCount: number;
    nodeModulesRuleCount: number;
    ourSelectorCount: number;
    rejectedCount: number;
    confidentCount: number;
    skippedCount: number;
  };
};

const SKIP_REASONS = {
  interpolated: 'selector is built by a Sass loop/interpolation (#{...})',
  fragment: 'classname may be built at runtime (template literal/concat)',
  attribute: 'contains a non-testid attribute selector added at runtime',
  id: 'id selector (runtime-injected markup is not scanned)',
  repoToken: 'token appears somewhere in the repository',
  placeholder: 'selector origin is a %-placeholder rule merged via @extend',
  customProperty: 'rule declares a custom property referenced elsewhere',
} as const;

/** Recursively collect files under `root` matching `extensions`, sorted for determinism. */
function collectFiles(root: string, extensions: Set<string>): string[] {
  const files: string[] = [];
  const stack = [root];
  while (stack.length > 0) {
    const current = stack.pop() as string;
    let entries: string[];
    try {
      entries = readdirSync(current);
    } catch {
      continue;
    }
    for (const entry of entries.sort()) {
      const fullPath = join(current, entry);
      let stats;
      try {
        stats = statSync(fullPath);
      } catch {
        continue;
      }
      if (stats.isDirectory()) {
        if (!WALK_IGNORED_DIRS.has(entry)) {
          stack.push(fullPath);
        }
      } else if (extensions.has(entry.slice(entry.lastIndexOf('.')))) {
        files.push(fullPath);
      }
    }
  }
  return files.sort();
}

function listContentFiles(): string[] {
  const files: string[] = [];
  for (const { dir, extensions } of CONTENT_GLOBS) {
    files.push(...collectFiles(join(REPO_ROOT, dir), new Set(extensions)));
  }
  return files;
}

function listTokenScanFiles(): string[] {
  const files: string[] = [];
  const seen = new Set<string>();
  for (const { dir, extensions } of TOKEN_SCAN_GLOBS) {
    for (const file of collectFiles(
      join(REPO_ROOT, dir),
      new Set(extensions),
    )) {
      if (
        !seen.has(file) &&
        TOKEN_SCAN_EXTENSIONS.has(file.slice(file.lastIndexOf('.')))
      ) {
        seen.add(file);
        files.push(file);
      }
    }
  }
  return files;
}

/**
 * Compile the entry stylesheet with the webpack build's sass options and
 * return the CSS plus a source map whose `sources` are absolute file paths.
 */
async function compileEntryStylesheet(): Promise<{
  css: string;
  sourceMap: { version: number; sources: string[]; mappings: string };
}> {
  const result = await compileAsync(ENTRY_SCSS, {
    ...SASS_OPTIONS,
    sourceMap: true,
    sourceMapIncludeSources: true,
  });
  if (!result.sourceMap) {
    throw new Error(
      'sass did not produce a source map for the entry stylesheet',
    );
  }
  const sources = result.sourceMap.sources.map((source) => {
    if (source.startsWith('file://')) {
      return fileURLToPath(source);
    }
    // The entry itself is inlined as a data URI because it is compiled from a
    // file path; map it back to the real file.
    if (source.startsWith('data:')) {
      return ENTRY_SCSS;
    }
    return source;
  });
  return {
    css: result.css,
    sourceMap: {
      version: Number(result.sourceMap.version),
      sources,
      mappings: result.sourceMap.mappings,
    },
  };
}

type OriginatedRule = {
  node: postcss.Rule;
  file: string;
  line: number;
  column: number;
};

/**
 * Parse the compiled CSS with the sass source map attached so every rule can
 * be mapped back to the `.scss` file and line that produced it. Rules that
 * come from `node_modules` (bundled third-party CSS) are excluded: they are
 * not maintained in this repository.
 */
function parseWithSourceMap(
  css: string,
  sourceMap: { version: number; sources: string[]; mappings: string },
): { ourRules: OriginatedRule[]; nodeModulesRuleCount: number } {
  const root = postcss.parse(css, {
    from: `${ENTRY_SCSS}.compiled`,
    map: { prev: sourceMap, annotation: false },
  });
  const ourRules: OriginatedRule[] = [];
  let nodeModulesRuleCount = 0;
  root.walkRules((node) => {
    let file: string | null = null;
    let line: number | null = null;
    let column: number | null = null;
    try {
      const start = node.source?.start;
      const original =
        start && node.source?.input.origin(start.line, start.column);
      if (original && typeof original === 'object' && original.file) {
        file = original.file.startsWith('file://')
          ? fileURLToPath(original.file)
          : original.file;
        line = original.line ?? null;
        column = original.column ?? null;
      }
    } catch {
      // Rules without a source mapping cannot be mapped back to a file and
      // are ignored.
    }
    if (
      !file ||
      line === null ||
      column === null ||
      file.includes('node_modules')
    ) {
      nodeModulesRuleCount += 1;
      return;
    }
    ourRules.push({ node, file, line, column });
  });
  return { ourRules, nodeModulesRuleCount };
}

async function runPurgeCSS(
  contentFiles: string[],
  resolvedLiterals: string[],
  css: string,
): Promise<Set<string>> {
  const purge = new PurgeCSS();
  const results = await purge.purge({
    content: [
      ...contentFiles,
      // Class names assembled entirely from string constants never appear as
      // literals in the source tree; feed them to PurgeCSS directly.
      { raw: resolvedLiterals.join('\n'), extension: 'txt' },
    ],
    css: [{ raw: css }],
    rejected: true,
    safelist: PURGECSS_SAFELIST,
  });
  return new Set(results[0]?.rejected ?? []);
}

function collectRepoTokens(): Set<string> {
  const tokens = new Set<string>();
  const tokenPattern = /[a-zA-Z0-9_-]{3,}/gu;
  for (const file of listTokenScanFiles()) {
    let text: string;
    try {
      text = readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    for (const match of text.matchAll(tokenPattern)) {
      tokens.add(match[0]);
    }
  }
  return tokens;
}

/** Custom property names referenced in content files or via `var()` in the compiled CSS. */
function collectReferencedCustomProperties(
  contentFiles: string[],
  css: string,
): Set<string> {
  const referenced = new Set<string>();
  const pattern = /--[a-zA-Z0-9-]+/gu;
  for (const file of contentFiles) {
    let text: string;
    try {
      text = readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    for (const match of text.matchAll(pattern)) {
      referenced.add(match[0]);
    }
  }
  // In CSS only a `var()` call references a custom property; counting the
  // declarations too would make every rule that sets a custom property count
  // as referenced by itself.
  const varPattern = /\bvar\(\s*(--[a-zA-Z0-9-]+)/gu;
  for (const match of css.matchAll(varPattern)) {
    referenced.add(match[1]);
  }
  return referenced;
}

async function analyze(): Promise<Analysis> {
  const startedAt = performance.now();

  const compileStartedAt = performance.now();
  const { css, sourceMap } = await compileEntryStylesheet();
  const compileMs = performance.now() - compileStartedAt;

  const { ourRules, nodeModulesRuleCount } = parseWithSourceMap(css, sourceMap);
  const contentFiles = listContentFiles();

  const fragmentsByFile = new Map<string, DynamicFragments>();
  for (const file of contentFiles) {
    if (
      file.endsWith('.html') ||
      file.endsWith('.mdx') ||
      file.endsWith('.css')
    ) {
      continue;
    }
    let text: string;
    try {
      text = readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    fragmentsByFile.set(file, extractDynamicFragments(text));
  }
  const fragments = mergeFragments([...fragmentsByFile.values()]);

  const purgeStartedAt = performance.now();
  const rejectedSet = await runPurgeCSS(contentFiles, fragments.literals, css);
  const purgeMs = performance.now() - purgeStartedAt;

  const repoTokens = collectRepoTokens();
  const sourceTextCache = new Map<string, string>();
  const readSourceLine = (file: string, line: number): string => {
    let text = sourceTextCache.get(file);
    if (text === undefined) {
      text = existsSync(file) ? readFileSync(file, 'utf8') : '';
      sourceTextCache.set(file, text);
    }
    return text.split('\n')[line - 1] ?? '';
  };
  const referencedCustomProperties = collectReferencedCustomProperties(
    contentFiles,
    css,
  );

  const rules: RuleRecord[] = [];
  const candidates: Candidate[] = [];

  for (const { node, file, line, column } of ourRules) {
    const lineText = readSourceLine(file, line);
    const placeholderOrigin = lineText.trim().startsWith('%');
    const interpolated = lineText.includes('#{');
    const selectorParts = splitTopLevelSelector(node.selector);
    const rejectedParts = selectorParts.filter((part) => rejectedSet.has(part));
    const declarations: string[] = [];
    node.walkDecls((decl) => {
      declarations.push(decl.prop);
    });
    const customProperties = declarations
      .filter((prop) => prop.startsWith('--'))
      .map((prop) => prop.trim());

    rules.push({
      selectorParts,
      rejectedParts,
      file,
      line,
      column,
      customProperties,
    });

    for (const selector of rejectedParts) {
      let reason = '';
      if (placeholderOrigin) {
        reason = SKIP_REASONS.placeholder;
      } else if (interpolated) {
        reason = SKIP_REASONS.interpolated;
      } else {
        const fragmentReason = findDynamicReferenceReason(selector, fragments);
        const attributeSelectors = selector.match(/\[[^\]]+\]/gu) ?? [];
        if (fragmentReason) {
          reason = `${SKIP_REASONS.fragment}: ${fragmentReason}`;
        } else if (
          attributeSelectors.some(
            (attribute) => !attribute.startsWith('[data-testid'),
          )
        ) {
          reason = SKIP_REASONS.attribute;
        } else if (selector.startsWith('#')) {
          reason = SKIP_REASONS.id;
        } else {
          const hitToken = selectorTokens(selector).find((token) =>
            repoTokens.has(token),
          );
          if (hitToken) {
            reason = `${SKIP_REASONS.repoToken}: '${hitToken}'`;
          } else {
            const usedProperty = customProperties.find((property) =>
              referencedCustomProperties.has(property),
            );
            if (usedProperty) {
              reason = `${SKIP_REASONS.customProperty}: '${usedProperty}' is referenced`;
            }
          }
        }
      }
      candidates.push({
        selector,
        file,
        line,
        column,
        skipped: reason !== '',
        reason,
        placeholderOrigin,
      });
    }
  }

  candidates.sort(
    (a, b) =>
      a.file.localeCompare(b.file) ||
      a.line - b.line ||
      a.selector.localeCompare(b.selector),
  );

  const confidentCount = candidates.filter(
    (candidate) => !candidate.skipped,
  ).length;
  return {
    compiledCss: css,
    rules,
    candidates,
    stats: {
      compileMs,
      purgeMs,
      totalMs: performance.now() - startedAt,
      contentFileCount: contentFiles.length,
      ourRuleCount: ourRules.length,
      nodeModulesRuleCount,
      ourSelectorCount: rules.reduce(
        (sum, rule) => sum + rule.selectorParts.length,
        0,
      ),
      rejectedCount: candidates.length,
      confidentCount,
      skippedCount: candidates.length - confidentCount,
    },
  };
}

function relativeToRepo(file: string): string {
  return relative(REPO_ROOT, file).split('\\').join('/');
}

function currentConfidentKeys(analysis: Analysis): string[] {
  return [
    ...new Set(
      analysis.candidates
        .filter((candidate) => !candidate.skipped)
        .map((candidate) =>
          buildBaselineKey(candidate.selector, relativeToRepo(candidate.file)),
        ),
    ),
  ];
}

function readBaselineKeys(): string[] {
  if (!existsSync(BASELINE_FILE)) {
    return [];
  }
  const parsed = parseJsonc(readFileSync(BASELINE_FILE, 'utf8')) as unknown;
  if (!Array.isArray(parsed)) {
    throw new Error(
      `${relativeToRepo(BASELINE_FILE)} must contain a JSON array of entries`,
    );
  }
  return parsed.filter((entry): entry is string => typeof entry === 'string');
}

function writeBaseline(keys: string[]): void {
  const header = `// Machine-generated baseline of CSS selectors that PurgeCSS reports as unused.
// CI (yarn unused-css:check) fails when NEW unused selectors appear; it also
// fails when baselined selectors have been removed but this file was not
// regenerated. To update, run: yarn unused-css:update
// Entries are "<selector> | <source file>", sorted for stable diffs.
// Do not edit by hand except to add an inline comment above an entry.

`;
  const sorted = [...keys].sort((a, b) => a.localeCompare(b));
  const body = `${sorted.map((key) => `  ${JSON.stringify(key)},`).join('\n')}\n`;
  writeFileSync(BASELINE_FILE, `${header}[\n${body}]\n`);
}

function printSummary(analysis: Analysis): void {
  const { stats } = analysis;
  console.log(
    `Compiled ${stats.ourRuleCount} rules from ui/css/index.scss ` +
      `(${stats.nodeModulesRuleCount} node_modules rules excluded) in ${Math.round(stats.compileMs)}ms.`,
  );
  console.log(
    `PurgeCSS scanned ${stats.contentFileCount} content files in ${Math.round(stats.purgeMs)}ms ` +
      `(${Math.round(stats.totalMs)}ms total): ${stats.ourSelectorCount} selectors, ` +
      `${stats.rejectedCount} unused (${stats.confidentCount} confidently unused, ` +
      `${stats.skippedCount} skipped as potentially dynamic).`,
  );
}

function printCandidates(candidates: Candidate[], title: string): void {
  console.log(`\n${title}`);
  let currentFile = '';
  for (const candidate of candidates) {
    if (candidate.file !== currentFile) {
      currentFile = candidate.file;
      console.log(chalk.bold(relativeToRepo(currentFile)));
    }
    console.log(
      `  ${String(candidate.line).padStart(4)}  ${candidate.selector}${
        candidate.skipped ? chalk.dim(`   [skipped: ${candidate.reason}]`) : ''
      }`,
    );
  }
}

async function check(): Promise<void> {
  const analysis = await analyze();
  printSummary(analysis);
  const currentKeys = currentConfidentKeys(analysis);
  const baselineKeys = readBaselineKeys();
  const { added, stale } = diffBaseline(currentKeys, baselineKeys);

  if (added.length === 0 && stale.length === 0) {
    console.log(
      chalk.green(
        `\nNo new unused CSS selectors. ${baselineKeys.length} known finding(s) match the baseline.`,
      ),
    );
    return;
  }

  for (const key of added) {
    const { selector, file } = parseBaselineKey(key);
    const candidate = analysis.candidates.find(
      (entry) =>
        entry.selector === selector && relativeToRepo(entry.file) === file,
    );
    console.error(
      `::error file=${file},line=${candidate?.line ?? 1}::New unused CSS selector: ${selector}` +
        ' (delete it with `yarn unused-css:prune`, or safelist it if it is used dynamically — see docs/unused-css-check.md)',
    );
  }
  for (const key of stale) {
    const { selector, file } = parseBaselineKey(key);
    console.error(
      `  Baselined selector is no longer reported (fixed?): ${chalk.yellow(selector)} (${file}) — run \`yarn unused-css:update\``,
    );
  }
  console.error(
    chalk.red(
      `\nUnused CSS check failed: ${added.length} new finding(s), ${stale.length} stale baseline entry(ies).`,
    ),
  );
  process.exitCode = 1;
}

async function update(allowGrow: boolean): Promise<void> {
  const analysis = await analyze();
  printSummary(analysis);
  const currentKeys = currentConfidentKeys(analysis);
  const baselineKeys = readBaselineKeys();
  const { added } = diffBaseline(currentKeys, baselineKeys);
  if (added.length > 0 && !allowGrow && existsSync(BASELINE_FILE)) {
    console.error(
      chalk.red(
        `Refusing to grow the baseline with ${added.length} new finding(s). ` +
          'Delete them (yarn unused-css:prune) or rerun with --allow-grow if they are intentional.',
      ),
    );
    for (const key of added) {
      console.error(`  ${key}`);
    }
    process.exitCode = 1;
    return;
  }
  writeBaseline(currentKeys);
  console.log(
    chalk.green(
      `\nBaseline updated: ${currentKeys.length} unused selector(s) recorded in ${relativeToRepo(BASELINE_FILE)}.`,
    ),
  );
}

async function report(): Promise<void> {
  const analysis = await analyze();
  printSummary(analysis);
  const confident = analysis.candidates.filter(
    (candidate) => !candidate.skipped,
  );
  printCandidates(confident, 'Unused selectors (deletion candidates):');
  const byFile = new Map<string, number>();
  for (const candidate of confident) {
    const file = relativeToRepo(candidate.file);
    byFile.set(file, (byFile.get(file) ?? 0) + 1);
  }
  console.log('\nTop offenders by file:');
  for (const [file, count] of [...byFile.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)) {
    console.log(`  ${String(count).padStart(4)}  ${file}`);
  }
  const skippedByReason = new Map<string, number>();
  for (const candidate of analysis.candidates) {
    if (!candidate.skipped) {
      continue;
    }
    const reason = candidate.reason.split(':')[0];
    skippedByReason.set(reason, (skippedByReason.get(reason) ?? 0) + 1);
  }
  console.log('\nSkipped candidates by reason:');
  for (const [reason, count] of [...skippedByReason.entries()].sort(
    (a, b) => b[1] - a[1],
  )) {
    console.log(`  ${String(count).padStart(4)}  ${reason}`);
  }
}

// --- prune -----------------------------------------------------------------

async function main(): Promise<void> {
  const mode = process.argv[2] ?? 'check';
  switch (mode) {
    case 'check':
      await check();
      break;
    case 'update':
      await update(process.argv.includes('--allow-grow'));
      break;
    case 'report':
      await report();
      break;
    default:
      console.error(
        `Unknown mode: ${mode}. Use one of: check, update, report.`,
      );
      process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(
    chalk.red(error instanceof Error ? error.stack : String(error)),
  );
  process.exitCode = 1;
});
