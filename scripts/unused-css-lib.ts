/**
 * Pure logic for the unused-CSS (PurgeCSS) check: dynamic classname fragment
 * extraction, selector tokenization and baseline diffing. The driver in
 * `unused-css.ts` wires this up to sass, postcss and purgecss.
 *
 * The check finds CSS selectors that are not referenced anywhere in the source
 * tree. Because several components build their class names at runtime
 * (template literals, `classnames()`/`clsx()` calls, BEM prefixes composed
 * from props), a selector is only reported when it cannot be produced
 * dynamically. See docs/unused-css-check.md.
 */

export type DynamicFragments = {
  /** Class tokens produced by templates like `` `icon-${name}` `` → match `token.startsWith(frag)`. */
  prefix: string[];
  /** Class tokens produced by templates like `` `${prefix}-overview__button` `` → match `token.endsWith(frag)`. */
  suffix: string[];
  /** BEM-ish static segments (`__`/`--`) seen next to an interpolation → substring match. */
  sub: string[];
  /**
   * Full class names assembled entirely from string constants (e.g.
   * `` const LOADING_CLASS = `${BASE_CLASS}--active` ``). These are fed back to
   * PurgeCSS as raw content so their selectors are kept.
   */
  literals: string[];
};

/** Fragment that looks like a plain class name (no whitespace, no interpolation). */
const CLASSY_FRAGMENT = /^[a-zA-Z0-9_-]+$/u;
/** Word-like runs inside a string; used when a segment is not a clean class fragment. */
const WORD_RUN = /[a-zA-Z0-9_-]*(?:__|--)[a-zA-Z0-9_-]*/gu;
/** Minimum length for substring-matched (BEM-ish) fragments. */
const MIN_SUB_FRAGMENT_LENGTH = 4;

/** Class name and id tokens (`foo`, `bar__baz`) found in a CSS selector. */
export function selectorTokens(selector: string): string[] {
  return [...selector.matchAll(/[.#]([a-zA-Z0-9_-]+)/gu)].map(
    (match) => match[1],
  );
}

/**
 * Split a selector list on its top-level commas, trimming each part. Commas
 * inside functional pseudo-classes (`:has()`, `:not()`, `:is()`) and inside
 * attribute selectors are kept intact so every part matches the selector
 * strings PurgeCSS reports as rejected.
 */
export function splitTopLevelSelector(selector: string): string[] {
  const parts: string[] = [];
  let current = '';
  let depth = 0;
  let escaped = false;
  for (const char of selector) {
    if (char === ',' && depth === 0 && !escaped) {
      parts.push(current.trim());
      current = '';
    } else {
      current += char;
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === '(' || char === '[') {
        depth += 1;
      } else if (char === ')' || char === ']') {
        depth = Math.max(depth - 1, 0);
      }
    }
  }
  parts.push(current.trim());
  return parts.filter(Boolean);
}

/** Remove a trailing/leading separator so fragments align on class boundaries. */
function normalizeFragmentEdge(fragment: string): string {
  return fragment
    .replace(/[^a-zA-Z0-9_-]+$/u, '')
    .replace(/^[^a-zA-Z0-9_-]+/u, '');
}

/**
 * Collect the static fragments of a template literal body (the parts around
 * `${...}` interpolations). Fragments that resolve to a plain class-ish run
 * become prefix/suffix fragments; anything BEM-ish (containing `__` or `--`)
 * also becomes a substring fragment.
 */
function collectTemplateFragments(
  body: string,
  fragments: DynamicFragments,
): void {
  const parts = body.split(/\$\{[^}]*\}/u);
  // A template without interpolations is a full literal: record it so it can
  // be fed back to PurgeCSS as content.
  if (parts.length === 1) {
    if (body.trim().length > 0) {
      fragments.literals.push(body.trim());
    }
    return;
  }
  const addSubFragments = (segment: string): void => {
    for (const run of segment.matchAll(WORD_RUN)) {
      if (run[0].length >= MIN_SUB_FRAGMENT_LENGTH) {
        fragments.sub.push(run[0]);
      }
    }
  };
  const addEdge = (edge: string, position: 'prefix' | 'suffix'): void => {
    if (edge.length < 2) {
      return;
    }
    const normalized = normalizeFragmentEdge(edge);
    if (CLASSY_FRAGMENT.test(normalized) && normalized.length >= 2) {
      if (position === 'prefix') {
        fragments.prefix.push(normalized);
      } else {
        fragments.suffix.push(normalized);
      }
      return;
    }
    addSubFragments(edge);
  };
  addEdge(parts[0], 'prefix');
  addEdge(parts[parts.length - 1], 'suffix');
  for (const middle of parts.slice(1, -1)) {
    addSubFragments(middle);
  }
}

/**
 * Find the end offset of the balanced bracket region that opens at `start`.
 * Handles strings and template literals inside the region. Returns -1 when the
 * region never closes.
 */
export function findBalancedRegionEnd(text: string, start: number): number {
  const open = text[start];
  const close = { '{': '}', '(': ')', '[': ']' }[open];
  if (!close) {
    return -1;
  }
  let depth = 0;
  let inString = '';
  let inTemplate = false;
  for (let i = start; i < text.length; i += 1) {
    const char = text[i];
    if (inString) {
      if (char === '\\') {
        i += 1;
      } else if (char === inString) {
        inString = '';
      }
    } else if (inTemplate) {
      if (char === '\\') {
        i += 1;
      } else if (char === '`') {
        inTemplate = false;
      }
    } else if (char === '"' || char === "'") {
      inString = char;
    } else if (char === '`') {
      inTemplate = true;
    } else if (char === '{' || char === '(' || char === '[') {
      depth += 1;
    } else if (char === '}' || char === ')' || char === ']') {
      depth -= 1;
      if (depth === 0) {
        return i;
      }
    }
  }
  return -1;
}

/** Contexts in which a template literal is treated as producing class names. */
const CLASSNAME_CONTEXT =
  /(?:\bclassName\s*[:=]|\bclassList\s*\.\s*(?:add|toggle|remove)\s*\(|\b(?:classnames|clsx|cx|classNames)\s*\(|\bsetAttribute\s*\(\s*['"]class['"])/u;

/** BEM-ish separator used to flag template literals anywhere in a file. */
const BEM_SEPARATOR = /(?:__|--)/u;

/**
 * Scan a source file for class names that are assembled at runtime and record
 * their static fragments. Two signals are used:
 *
 * 1. Template literals and string concatenations inside classname contexts
 *    (`className={...}`, `classList.add(...)`, `classnames(...)`/`clsx(...)`,
 *    `setAttribute('class', ...)`).
 * 2. Any template literal anywhere in the file that contains BEM-ish static
 *    segments (`__`/`--`), which are almost always class name builders.
 *
 * Simple module-level string constants referenced by an interpolation
 * (e.g. `` `${BASE_CLASS_NAME}--${prop}` ``) are resolved so their literal
 * value participates in the fragment.
 */
export function extractDynamicFragments(source: string): DynamicFragments {
  const fragments: DynamicFragments = {
    prefix: [],
    suffix: [],
    sub: [],
    literals: [],
  };

  // Simple `const NAME = 'literal'` / `const NAME = \`literal\`` bindings used
  // as classname bases (e.g. the Box component's BASE_CLASS_NAME).
  const constants = new Map<string, string>();
  const constantDeclaration =
    /\b(?:const|let|var)\s+([A-Za-z0-9_$]+)\s*=\s*(?:'([^'\\]*)'|"([^"\\]*)"|`([^`\\]*)`)/gu;
  for (const match of source.matchAll(constantDeclaration)) {
    const value = match[2] ?? match[3] ?? match[4];
    if (value && /^[a-zA-Z0-9_-]+$/u.test(value)) {
      constants.set(match[1], value);
    }
  }

  const addTemplateBody = (body: string): void => {
    // Resolve `${IDENTIFIER}` interpolations that reference a simple string
    // constant so the constant text acts as a fragment boundary.
    const resolved = body.replace(
      /\$\{\s*([A-Za-z0-9_$]+)\s*\}/gu,
      (whole, identifier: string) => constants.get(identifier) ?? whole,
    );
    collectTemplateFragments(resolved, fragments);
  };

  // 1) Classname contexts: scan the balanced region after the context opener.
  const contextMatches = source.matchAll(
    new RegExp(CLASSNAME_CONTEXT.source, 'gu'),
  );
  for (const match of contextMatches) {
    const openerOffset = source
      .slice(match.index, match.index + 80)
      .search(/[{(`]/u);
    if (openerOffset < 0) {
      continue;
    }
    const openerIndex = match.index + openerOffset;
    const regionEnd = findBalancedRegionEnd(source, openerIndex);
    const region =
      regionEnd > 0
        ? source.slice(openerIndex, regionEnd + 1)
        : source.slice(openerIndex, openerIndex + 400);
    for (const template of region.matchAll(/`(?:[^`\\]|\\.)*`/gu)) {
      addTemplateBody(template[0].slice(1, -1));
    }
    // String concatenation: 'lit' + expr, or expr + 'lit'.
    const concatenation =
      /['"]([a-zA-Z0-9_-]{2,})['"]\s*\+\s*[$\w{'"`]|[$\w)\]}'"`]\s*\+\s*['"]([a-zA-Z0-9_-]{2,})['"]/gu;
    for (const concat of region.matchAll(concatenation)) {
      if (concat[1]) {
        fragments.prefix.push(concat[1]);
      }
      if (concat[2]) {
        fragments.suffix.push(concat[2]);
      }
    }
  }

  // 2) BEM-ish template literals anywhere in the file.
  for (const template of source.matchAll(/`(?:[^`\\]|\\.)*`/gu)) {
    const body = template[0].slice(1, -1);
    if (!BEM_SEPARATOR.test(body)) {
      continue;
    }
    addTemplateBody(body);
  }

  return {
    prefix: [...new Set(fragments.prefix)],
    suffix: [...new Set(fragments.suffix)],
    sub: [...new Set(fragments.sub)],
    literals: [...new Set(fragments.literals)],
  };
}

/** Merge fragment sets from many files. */
export function mergeFragments(
  fragmentLists: DynamicFragments[],
): DynamicFragments {
  const merged: DynamicFragments = {
    prefix: [],
    suffix: [],
    sub: [],
    literals: [],
  };
  for (const fragments of fragmentLists) {
    merged.prefix.push(...fragments.prefix);
    merged.suffix.push(...fragments.suffix);
    merged.sub.push(...fragments.sub);
    merged.literals.push(...fragments.literals);
  }
  return {
    prefix: [...new Set(merged.prefix)],
    suffix: [...new Set(merged.suffix)],
    sub: [...new Set(merged.sub)],
    literals: [...new Set(merged.literals)],
  };
}

/**
 * Return why a selector may be produced dynamically, or null when the selector
 * is a safe deletion/report candidate.
 */
export function findDynamicReferenceReason(
  selector: string,
  fragments: DynamicFragments,
): string | null {
  const tokens = selectorTokens(selector);
  for (const token of tokens) {
    for (const fragment of fragments.prefix) {
      if (token.startsWith(fragment)) {
        return `classname built from template prefix '${fragment}'`;
      }
    }
    for (const fragment of fragments.suffix) {
      if (token.endsWith(fragment)) {
        return `classname built from template suffix '${fragment}'`;
      }
    }
    for (const fragment of fragments.sub) {
      if (token.includes(fragment)) {
        return `classname contains dynamic segment '${fragment}'`;
      }
    }
  }
  return null;
}

/** Baseline entry for one unused selector occurrence: `<selector> | <file>`. */
export function buildBaselineKey(selector: string, file: string): string {
  return `${selector} | ${file}`;
}

/** Split a baseline entry back into its selector and file. */
export function parseBaselineKey(key: string): {
  selector: string;
  file: string;
} {
  const separator = key.lastIndexOf(' | ');
  return {
    selector: key.slice(0, separator),
    file: key.slice(separator + 3),
  };
}

/**
 * Diff the current report against the committed baseline. `added` entries are
 * new unused selectors (CI failure); `stale` entries are baselined selectors
 * that no longer show up (the baseline must be shrunk).
 */
export function diffBaseline(
  currentKeys: string[],
  baselineKeys: string[],
): { added: string[]; stale: string[] } {
  const current = new Set(currentKeys);
  const baseline = new Set(baselineKeys);
  return {
    added: currentKeys.filter((key) => !baseline.has(key)),
    stale: baselineKeys.filter((key) => !current.has(key)),
  };
}

/**
 * Minimal JSONC reader: strips full-line slash-slash comments and trailing
 * commas so the baseline can carry explanatory comments (same approach as
 * development/circular-deps.ts).
 */
export function parseJsonc(jsonc: string): unknown {
  const withoutComments = jsonc
    .split('\n')
    .filter((line) => !line.trim().startsWith('//'))
    .join('\n');
  return JSON.parse(withoutComments.replace(/,(\s*[}\]])/gu, '$1'));
}
