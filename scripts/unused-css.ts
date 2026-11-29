/**
 * Unused CSS selector check driven by PurgeCSS.
 *
 * The single global stylesheet (`ui/css/index.scss`) is compiled with the same
 * sass options the webpack build uses, then analyzed with PurgeCSS in
 * report-only mode (`rejected`) against every file that can reference class
 * names. Nothing is stripped: the check only reports selectors that could be
 * removed, and `prune` deletes the confidently-unused rules from the source
 * `.scss` files. A committed baseline makes CI fail on *new* unused CSS only.
 *
 * Modes (see package.json):
 * - `check`  compare the current report against the baseline (CI)
 * - `update` regenerate the baseline (refuses to grow without `--allow-grow`)
 * - `report` print the detailed report (top offenders, skipped candidates)
 * - `prune`  delete the confidently-unused rules from the source `.scss` files
 *
 * See docs/unused-css-check.md for the full methodology.
 */

import {
  existsSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileAsync } from 'sass-embedded';
import postcss from 'postcss';
import scssSyntax from 'postcss-scss';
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
  /** Rejected parts that the analysis skipped (dynamic fragment, repo token…). */
  skippedParts: string[];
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

function listAllScssFiles(): string[] {
  return collectFiles(REPO_ROOT, new Set(['.scss']));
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
      return decodeURIComponent(source.slice('file://'.length));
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
        file = decodeURIComponent(original.file.replace(/^file:\/\//u, ''));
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

/** Custom property names referenced anywhere in content files or the CSS itself. */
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
  for (const match of css.matchAll(pattern)) {
    referenced.add(match[0]);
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
    const selectorParts = node.selector
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);
    const rejectedParts = selectorParts.filter((part) => rejectedSet.has(part));
    const declarations: string[] = [];
    node.walkDecls((decl) => {
      declarations.push(decl.prop);
    });
    const customProperties = declarations
      .filter((prop) => prop.startsWith('--'))
      .map((prop) => prop.trim());

    const skippedParts: string[] = [];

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
      if (reason !== '') {
        skippedParts.push(selector);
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

    rules.push({
      selectorParts,
      rejectedParts,
      skippedParts,
      file,
      line,
      column,
      customProperties,
    });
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

function lineStartOffsets(text: string): number[] {
  const offsets = [0];
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === '\n') {
      offsets.push(index + 1);
    }
  }
  return offsets;
}

function positionToOffset(
  offsets: number[],
  line: number,
  column: number,
): number {
  const lineIndex = Math.min(Math.max(line, 1), offsets.length) - 1;
  return offsets[lineIndex] + Math.max(column - 1, 0);
}

/**
 * Locate the `.scss` rule node that produced a compiled rule. Matches by line
 * first, then by the closest start column; the round-trip verification after
 * editing is the authority on whether the right node was removed.
 */
function findRuleNodeAtPosition(
  root: postcss.Root,
  line: number,
  column: number,
): postcss.Rule | null {
  const matches: { node: postcss.Rule; distance: number }[] = [];
  root.walkRules((node) => {
    const start = node.source?.start;
    if (!start || start.line !== line) {
      return;
    }
    matches.push({ node, distance: Math.abs(start.column - column) });
  });
  if (matches.length === 0) {
    return null;
  }
  matches.sort((a, b) => a.distance - b.distance);
  return matches[0].node;
}

/** At-rules whose children are plain CSS rules (deleting their last child is safe). */
const TRANSPARENT_AT_RULES = new Set([
  'media',
  'supports',
  'container',
  'layer',
  // `@include` content blocks: rules written inside map back to the call site
  // itself, so the containment check covers them.
  'include',
]);

/**
 * Names of mixins whose bodies emit CSS rules (some compiled rule maps back
 * into the mixin body), and the set of mixins whose body is nothing but
 * `@content` (possibly inside media/supports wrappers) — an `@include` of the
 * latter with an emptied content block emits nothing and can be removed.
 */
function collectMixinFacts(
  files: string[],
  rules: RuleRecord[],
): { emittingNames: Set<string>; contentOnlyNames: Set<string> } {
  const ruleOriginLinesByFile = new Map<string, Set<number>>();
  for (const rule of rules) {
    const lines = ruleOriginLinesByFile.get(rule.file) ?? new Set<number>();
    lines.add(rule.line);
    ruleOriginLinesByFile.set(rule.file, lines);
  }
  const emittingNames = new Set<string>();
  const contentOnlyNames = new Set<string>();
  for (const file of files) {
    let root: postcss.Root;
    try {
      root = scssSyntax.parse(readFileSync(file, 'utf8'), { from: file });
    } catch {
      continue;
    }
    const originLines = ruleOriginLinesByFile.get(file);
    root.walkAtRules('mixin', (atRule) => {
      const start = atRule.source?.start;
      const end = atRule.source?.end;
      if (!start || !end) {
        return;
      }
      const name = atRule.params.split('(')[0].trim();
      if (originLines) {
        const emits = [...originLines].some(
          (line) => line >= start.line && line <= end.line,
        );
        if (emits) {
          emittingNames.add(name);
        }
      }
      const isContentOnly = (nodes: postcss.Node[] | undefined): boolean =>
        (nodes ?? []).every((child) => {
          if (child.type === 'comment') {
            return true;
          }
          if (child.type === 'atrule') {
            const childAtRule = child as postcss.AtRule;
            if (childAtRule.name === 'content') {
              return true;
            }
            if (TRANSPARENT_AT_RULES.has(childAtRule.name)) {
              return isContentOnly(childAtRule.nodes);
            }
          }
          return false;
        });
      if (isContentOnly(atRule.nodes)) {
        contentOnlyNames.add(name);
      }
    });
  }
  return { emittingNames, contentOnlyNames };
}

/** Directive markers inside a node that make deletion unsafe. */
const UNSAFE_NODE_DIRECTIVE = /@(?:keyframes|font-face|at-root)\b/u;

/**
 * Map of `@extend` targets (the selector being extended) to the files that
 * extend them. Deleting a rule that something else `@extend`s would break the
 * sass compilation, so such nodes are skipped.
 */
function collectExtendTargets(files: string[]): Map<string, Set<string>> {
  const targets = new Map<string, Set<string>>();
  const extendPattern = /@extend\s+([^;]+);/gu;
  for (const file of files) {
    let text: string;
    try {
      text = readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    for (const match of text.matchAll(extendPattern)) {
      const target = match[1].trim();
      if (!target.startsWith('%')) {
        // Placeholder-only extends cannot keep a deleted class alive.
        const list = targets.get(target) ?? new Set<string>();
        list.add(file);
        targets.set(target, list);
      }
    }
  }
  return targets;
}

/**
 * Delete the confidently-unused rules from the source `.scss` files, then
 * verify by recompiling: every previously kept selector must still exist in
 * the recompiled stylesheet. Files that end up without any rules are removed
 * together with the `@import`/`@use`/`@forward` lines that pull them in.
 */
async function prune(): Promise<void> {
  const analysis = await analyze();
  printSummary(analysis);
  const confident = analysis.candidates.filter(
    (candidate) => !candidate.skipped,
  );
  if (confident.length === 0) {
    console.log(
      chalk.green('\nNothing to prune — no confidently unused selectors.'),
    );
    return;
  }

  const candidatesByFile = new Map<string, Candidate[]>();
  for (const candidate of confident) {
    const list = candidatesByFile.get(candidate.file) ?? [];
    list.push(candidate);
    candidatesByFile.set(candidate.file, list);
  }

  const keptSelectorsBefore = new Set(
    analysis.rules.flatMap((rule) =>
      rule.selectorParts.filter((part) => !rule.rejectedParts.includes(part)),
    ),
  );
  const { emittingNames, contentOnlyNames } = collectMixinFacts(
    listAllScssFiles(),
    analysis.rules,
  );
  const extendTargets = collectExtendTargets(listAllScssFiles());

  const files = [...candidatesByFile.keys()].sort();
  let deletedNodes = 0;
  const touchedFiles = new Set<string>();
  // Original contents of every file this prune touches, so a failed
  // verification can put the tree back.
  const originalFileTexts = new Map<string, string>();

  for (const file of files) {
    const fileCandidates = candidatesByFile.get(file) ?? [];
    const sourceText = readFileSync(file, 'utf8');
    let root: postcss.Root;
    try {
      root = scssSyntax.parse(sourceText, { from: file });
    } catch (error) {
      console.error(
        chalk.yellow(
          `Skipping ${relativeToRepo(file)}: cannot parse (${String(error)})`,
        ),
      );
      continue;
    }
    const offsets = lineStartOffsets(sourceText);

    // Candidate source nodes, de-duplicated by position.
    const nodePositions = new Map<
      string,
      { line: number; column: number; selectors: Set<string> }
    >();
    for (const candidate of fileCandidates) {
      const key = `${candidate.line}:${candidate.column}`;
      const existing = nodePositions.get(key);
      if (existing) {
        existing.selectors.add(candidate.selector);
      } else {
        nodePositions.set(key, {
          line: candidate.line,
          column: candidate.column,
          selectors: new Set([candidate.selector]),
        });
      }
    }

    const rulesInFile = analysis.rules.filter((rule) => rule.file === file);
    type PlannedNode = { node: postcss.Rule | postcss.AtRule; label: string };
    const plannedNodes: PlannedNode[] = [];
    const plannedSet = new Set<postcss.Node>();
    const skippedNodes: { line: number; reason: string }[] = [];

    for (const { line, column, selectors } of nodePositions.values()) {
      const node = findRuleNodeAtPosition(root, line, column);
      const start = node?.source?.start;
      const end = node?.source?.end;
      if (!node || !start || !end) {
        skippedNodes.push({ line, reason: 'source node not found' });
        continue;
      }
      const nodeText = sourceText.slice(
        positionToOffset(offsets, start.line, start.column),
        positionToOffset(offsets, end.line, end.column) + 1,
      );
      if (nodeText.includes('#{')) {
        skippedNodes.push({ line, reason: SKIP_REASONS.interpolated });
        continue;
      }
      if (node.selector.trim().startsWith('%')) {
        skippedNodes.push({ line, reason: 'placeholder selector' });
        continue;
      }
      const { parent } = node;
      if (
        parent?.type === 'atrule' &&
        !TRANSPARENT_AT_RULES.has(parent.name) &&
        !parent.name.startsWith('mixin')
      ) {
        skippedNodes.push({ line, reason: `nested inside @${parent.name}` });
        continue;
      }
      if (UNSAFE_NODE_DIRECTIVE.test(nodeText)) {
        skippedNodes.push({
          line,
          reason: 'contains @keyframes/@font-face/@at-root',
        });
        continue;
      }
      // Deleting a rule that another rule still `@extend`s breaks compilation.
      const selectorTexts = [
        node.selector.trim(),
        ...node.selector.split(',').map((part) => part.trim()),
      ];
      const extendedElsewhere = selectorTexts.some((selectorText) =>
        [...(extendTargets.get(selectorText) ?? [])].some(
          (extendingFile) => extendingFile !== file,
        ),
      );
      if (extendedElsewhere) {
        skippedNodes.push({ line, reason: 'selector is an @extend target' });
        continue;
      }
      // Every compiled rule that maps into this node's line range must be
      // confidently unused as a whole: besides kept selectors, a rejected
      // part that the analysis skipped (dynamic fragment, repo token, …)
      // also blocks the deletion, because removing the node would delete
      // that selector from the shipped stylesheet too.
      const innerRules = rulesInFile.filter(
        (rule) => rule.line >= start.line && rule.line <= end.line,
      );
      const usedInnerRule = innerRules.find(
        (rule) =>
          rule.rejectedParts.length < rule.selectorParts.length ||
          rule.skippedParts.length > 0,
      );
      if (usedInnerRule) {
        const keptPart =
          usedInnerRule.selectorParts.find(
            (part) => !usedInnerRule.rejectedParts.includes(part),
          ) ?? usedInnerRule.skippedParts[0];
        skippedNodes.push({
          line,
          reason: `contains kept or skipped selector ${keptPart}`,
        });
        continue;
      }
      // @include of a mixin that emits rules could be needed by other call sites.
      const includeMatch = /@include\s+([\w.-]+)/u.exec(nodeText);
      if (includeMatch) {
        const mixinName = includeMatch[1].split('.').pop() ?? includeMatch[1];
        if (emittingNames.has(mixinName)) {
          skippedNodes.push({
            line,
            reason: `@include may emit CSS (${mixinName})`,
          });
          continue;
        }
      }
      plannedNodes.push({
        node,
        label: [...selectors].join(', '),
      });
      plannedSet.add(node);
    }

    // Cascade: when a deletion leaves its parent with no declarations and no
    // surviving child rules or at-rules, the parent becomes an empty block
    // and is removed as well (recursively). Blockless at-rules such as a
    // declaration-mixin `@include` or an `@extend` still emit CSS (onto the
    // parent selector or other rules), so any child at-rule keeps the
    // parent alive and only truly empty parents are removed.
    const cascadeQueue: (postcss.Rule | postcss.AtRule)[] = [
      ...plannedNodes.map(({ node }) => node),
    ];
    while (cascadeQueue.length > 0) {
      const node = cascadeQueue.shift() as postcss.Rule | postcss.AtRule;
      const { parent } = node;
      if (
        (parent?.type !== 'rule' && parent?.type !== 'atrule') ||
        plannedSet.has(parent)
      ) {
        continue;
      }
      if (
        parent.type === 'atrule' &&
        parent.name === 'include' &&
        !contentOnlyNames.has(
          // Namespaced calls (`design-system.screen-lg-min`) resolve to the
          // plain mixin name.
          parent.params.split('(')[0].trim().split('.').pop() ?? '',
        )
      ) {
        // A mixin that emits declarations or rules of its own keeps emitting
        // even with an empty content block.
        continue;
      }
      const hasSurvivingContent = (parent.nodes ?? []).some(
        (child) =>
          child !== node &&
          (child.type === 'decl' ||
            child.type === 'rule' ||
            child.type === 'atrule') &&
          !plannedSet.has(child),
      );
      if (!hasSurvivingContent) {
        const parentLabel =
          parent.type === 'atrule'
            ? `@${parent.name} ${parent.params}`.trim()
            : parent.selector.trim();
        plannedNodes.push({
          node: parent,
          label: `[emptied] ${parentLabel}`,
        });
        plannedSet.add(parent);
        cascadeQueue.push(parent);
      }
    }

    // Compute text ranges (extending over whole lines where the node is the
    // line's only content), then drop nodes nested inside another planned
    // node: deleting the outermost node removes the nested ones as well, and
    // the offsets of an outer node would be invalidated by an inner deletion.
    type Plan = {
      startOffset: number;
      endOffset: number;
      line: number;
      label: string;
    };
    const planned: Plan[] = plannedNodes.map(({ node, label }) => {
      const start = node.source?.start;
      const end = node.source?.end;
      if (!start || !end) {
        throw new Error(`Missing source positions in ${file}`);
      }
      const startOffset = positionToOffset(offsets, start.line, start.column);
      const endOffset = positionToOffset(offsets, end.line, end.column) + 1;
      const lineStart = sourceText.lastIndexOf('\n', startOffset - 1) + 1;
      const nextNewline = sourceText.indexOf('\n', endOffset);
      const before = sourceText.slice(lineStart, startOffset);
      const after =
        nextNewline === -1
          ? sourceText.slice(endOffset)
          : sourceText.slice(endOffset, nextNewline);
      let removalStart = startOffset;
      let removalEnd = endOffset;
      if (/^\s*$/u.test(before) && /^\s*$/u.test(after)) {
        removalStart = lineStart > 0 ? lineStart - 1 : 0;
        removalEnd = nextNewline === -1 ? sourceText.length : nextNewline + 1;
      }
      return {
        startOffset: removalStart,
        endOffset: removalEnd,
        line: start.line,
        label,
      };
    });
    const contained = new Set<Plan>();
    for (const outer of planned) {
      for (const inner of planned) {
        if (
          inner !== outer &&
          inner.startOffset >= outer.startOffset &&
          inner.endOffset <= outer.endOffset
        ) {
          contained.add(inner);
        }
      }
    }
    const effectivePlans = planned.filter((plan) => !contained.has(plan));

    if (effectivePlans.length === 0) {
      for (const { line, reason } of skippedNodes) {
        console.log(
          chalk.dim(`  ${relativeToRepo(file)}:${line} skipped: ${reason}`),
        );
      }
      continue;
    }

    // Apply deletions bottom-up so earlier offsets stay valid.
    effectivePlans.sort((a, b) => b.startOffset - a.startOffset);
    let edited = sourceText;
    for (const edit of effectivePlans) {
      edited = edited.slice(0, edit.startOffset) + edited.slice(edit.endOffset);
    }
    // Collapse blank-line runs left behind by the removals (stylelint allows
    // at most one empty line).
    edited = edited.replace(/\n{3,}/gu, '\n\n');
    originalFileTexts.set(file, sourceText);
    writeFileSync(file, edited);
    touchedFiles.add(file);
    deletedNodes += effectivePlans.length;

    for (const { line, reason } of skippedNodes) {
      console.log(
        chalk.dim(`  ${relativeToRepo(file)}:${line} skipped: ${reason}`),
      );
    }
    for (const edit of [...effectivePlans].sort((a, b) => a.line - b.line)) {
      console.log(
        chalk.green(
          `  removed ${relativeToRepo(file)}:${edit.line}  ${edit.label}`,
        ),
      );
    }
  }

  const deletedFiles = removeEmptiedFiles(
    files,
    touchedFiles,
    originalFileTexts,
  );

  console.log(
    chalk.green(
      `\nPruned ${deletedNodes} rule(s) across ${touchedFiles.size} file(s)${
        deletedFiles.length > 0
          ? `, deleted ${deletedFiles.length} emptied file(s)`
          : ''
      }. Verifying…`,
    ),
  );

  let verification: Analysis;
  try {
    verification = await analyze();
  } catch (error) {
    // The pruned stylesheet no longer compiles (e.g. a dangling import):
    // put the tree back exactly as it was before pruning.
    for (const [file, text] of originalFileTexts) {
      writeFileSync(file, text);
    }
    console.error(
      chalk.red(
        'Prune verification FAILED: the pruned stylesheet no longer compiles. All changes were reverted.',
      ),
    );
    console.error(
      chalk.red(String(error instanceof Error ? error.message : error)),
    );
    process.exitCode = 1;
    return;
  }
  const selectorsAfter = new Set(
    verification.rules.flatMap((rule) => rule.selectorParts),
  );
  const lostKept = [...keptSelectorsBefore].filter(
    (selector) => !selectorsAfter.has(selector),
  );
  if (lostKept.length > 0) {
    // Put the tree back exactly as it was before pruning.
    for (const [file, text] of originalFileTexts) {
      writeFileSync(file, text);
    }
    console.error(
      chalk.red(
        `Prune verification FAILED: ${lostKept.length} previously-kept selector(s) no longer exist. All changes were reverted.`,
      ),
    );
    for (const selector of lostKept.slice(0, 20)) {
      console.error(`  ${selector}`);
    }
    process.exitCode = 1;
    return;
  }
  const stillConfident = verification.candidates.filter(
    (candidate) => !candidate.skipped,
  );
  console.log(
    chalk.green(
      `Verification passed: all previously used selectors intact; ` +
        `${stillConfident.length} unused selector(s) remain (they stay in the baseline).`,
    ),
  );
  if (deletedFiles.length > 0) {
    console.log(`Deleted emptied files: ${deletedFiles.join(', ')}`);
  }

  // Shrink the baseline so the check stays green after the deletion.
  writeBaseline(currentConfidentKeys(verification));
  console.log(chalk.green('Baseline regenerated.'));
}

/**
 * After pruning, delete `.scss` files that no longer contain any rules and
 * remove the `@import`/`@use`/`@forward` lines that reference them (including
 * cascaded barrels that become empty). Returns the deleted files.
 */
function removeEmptiedFiles(
  candidateFiles: string[],
  touchedFiles: Set<string>,
  originalFileTexts: Map<string, string>,
): string[] {
  const deleted: string[] = [];
  const allScssFiles = listAllScssFiles().filter((file) => existsSync(file));
  let queue = [...candidateFiles];
  while (queue.length > 0) {
    const nextQueue: string[] = [];
    for (const file of queue) {
      if (!existsSync(file)) {
        continue;
      }
      const text = readFileSync(file, 'utf8');
      let root: postcss.Root;
      try {
        root = scssSyntax.parse(text, { from: file });
      } catch {
        continue;
      }
      let hasContent = false;
      root.walk((node) => {
        if (
          node.type === 'rule' ||
          node.type === 'decl' ||
          node.type === 'atrule'
        ) {
          hasContent = true;
        }
      });
      if (hasContent) {
        continue;
      }
      // The file is comments/whitespace only: find the imports that resolve
      // to it while it still exists, delete it, then remove those imports.
      const importerEdits: {
        importer: string;
        kept: string[];
      }[] = [];
      for (const importer of allScssFiles) {
        if (importer === file || !existsSync(importer)) {
          continue;
        }
        const lines = readFileSync(importer, 'utf8').split('\n');
        const kept = lines.filter((line) => {
          const importMatch =
            /^\s*@(?:import|use|forward)\s+['"]([^'"]+)['"]/u.exec(line);
          if (!importMatch) {
            return true;
          }
          return resolveScssImport(importer, importMatch[1]) !== file;
        });
        if (kept.length !== lines.length) {
          importerEdits.push({ importer, kept });
        }
      }
      // Keep the pre-prune snapshot for files the main loop already edited;
      // reading from disk here would store the already-pruned text.
      originalFileTexts.set(
        file,
        originalFileTexts.get(file) ?? readFileSync(file, 'utf8'),
      );
      rmSync(file);
      deleted.push(relativeToRepo(file));
      for (const { importer, kept } of importerEdits) {
        originalFileTexts.set(
          importer,
          originalFileTexts.get(importer) ?? readFileSync(importer, 'utf8'),
        );
        writeFileSync(importer, kept.join('\n'));
        touchedFiles.add(importer);
        if (
          !queue.includes(importer) &&
          !deleted.includes(relativeToRepo(importer))
        ) {
          nextQueue.push(importer);
        }
      }
    }
    queue = nextQueue;
  }
  return deleted;
}

/**
 * Resolve a sass import/use/forward specifier the way sass-loader's loadPaths
 * do, including the partial (`_name.scss`) and index conventions.
 */
function resolveScssImport(
  importerPath: string,
  specifier: string,
): string | null {
  const candidates: string[] = [];
  // Sass resolves every non-URL specifier relative to the importing file
  // first, then through the load paths.
  const isUrl =
    /^[a-z][a-z0-9+.-]*:/iu.test(specifier) || specifier.startsWith('/');
  const baseDirs = isUrl ? [] : [dirname(importerPath)];
  const searchDirs = [...baseDirs, ...SASS_OPTIONS.loadPaths];
  for (const dir of searchDirs) {
    const withoutExtension = join(dir, specifier);
    candidates.push(
      withoutExtension,
      `${withoutExtension}.scss`,
      `${withoutExtension}.css`,
      withoutExtension.replace(/\.scss$/u, ''),
      join(
        dirname(withoutExtension),
        `_${withoutExtension.split('/').pop()}.scss`,
      ),
      join(dirname(withoutExtension), `_${withoutExtension.split('/').pop()}`),
      join(withoutExtension, 'index.scss'),
      join(withoutExtension, '_index.scss'),
    );
  }
  for (const candidate of candidates) {
    if (existsSync(candidate) && statSync(candidate).isFile()) {
      return resolve(candidate);
    }
  }
  return null;
}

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
    case 'prune':
      await prune();
      break;
    default:
      console.error(
        `Unknown mode: ${mode}. Use one of: check, update, report, prune.`,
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
