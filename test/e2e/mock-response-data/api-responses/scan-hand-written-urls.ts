import ts from 'typescript';

/** A URL written in a source file as a string, template or regex literal. */
export type UrlLiteral = {
  file: string;
  line: number;
  kind: 'string' | 'template' | 'regex';
  /** The literal as it is written, without quotes. */
  text: string;
  /** The URL the literal stands for, `${...}` replaced by a placeholder. */
  pattern: string;
};

/** The part of an endpoint definition the scanner needs. */
export type ScannedDefinition = {
  /** How a spec refers to it, e.g. `gasPrices`. */
  name: string;
  url: string | RegExp;
  urlFor?: (params: never) => string;
  syncUrl: string;
};

export type HandWrittenUrlMatch = {
  literal: UrlLiteral;
  definition: ScannedDefinition;
};

const PLACEHOLDER = '\u0000';

/** A regex that tests a URL names its host, e.g. `^https:\/\/gas\.api`. */
const REGEX_HOST = /https?(?:\?|\(s\)\?)?:\/\/[A-Za-z0-9]/u;

/** Values tried in place of each `${...}` of a template literal. */
const SUBSTITUTIONS = ['1', '59144', '0x1', 'x'];

const dropQuery = (url: string): string => url.split('?')[0];

const isUrl = (value: string): boolean => /^https?:\/\//u.test(value);

/**
 * The regex's source with the escapes of punctuation removed, to read the URL
 * it tests: `\.` is `.`, while `\d` stays a class.
 */
const unescapeRegexSource = (source: string): string =>
  source.replace(/\\([^A-Za-z0-9])/gu, '$1');

/**
 * Collects the string, template and regex literals of a file that are a URL,
 * or a regex that tests one.
 *
 * @param source - The file's code.
 * @param file - The file's path, used for the result.
 * @returns The URL literals, in source order.
 */
export function extractUrlLiterals(source: string, file: string): UrlLiteral[] {
  if (!source.includes('http')) {
    return [];
  }
  const sourceFile = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith('.js') ? ts.ScriptKind.JS : ts.ScriptKind.TS,
  );
  const literals: UrlLiteral[] = [];
  const add = (
    node: ts.Node,
    kind: UrlLiteral['kind'],
    text: string,
    pattern: string,
  ) => {
    const { line } = ts.getLineAndCharacterOfPosition(
      sourceFile,
      node.getStart(sourceFile),
    );
    literals.push({ file, line: line + 1, kind, text, pattern });
  };

  const visit = (node: ts.Node) => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      if (isUrl(node.text)) {
        add(node, 'string', node.text, node.text);
      }
    } else if (ts.isTemplateExpression(node)) {
      const pattern =
        node.head.text +
        node.templateSpans
          .map((span) => PLACEHOLDER + span.literal.text)
          .join('');
      if (isUrl(pattern)) {
        add(node, 'template', node.getText(sourceFile).slice(1, -1), pattern);
      }
    } else if (ts.isRegularExpressionLiteral(node)) {
      if (REGEX_HOST.test(unescapeRegexSource(node.text))) {
        add(node, 'regex', node.text, node.text);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return literals;
}

/** The URLs the definition's matchers accept, for one request each. */
function sampleUrls({ url, urlFor, syncUrl }: ScannedDefinition): string[] {
  const samples = [dropQuery(syncUrl)];
  if (typeof url === 'string') {
    samples.push(url);
  }
  if (urlFor) {
    const params = { chainId: 1, baseUrl: new URL(syncUrl).origin };
    samples.push(dropQuery((urlFor as (value: unknown) => string)(params)));
  }
  return samples;
}

/**
 * Whether a definition's matcher accepts a URL, following mockttp: the query
 * is dropped before the URL is tested, for a string and for a regex alike.
 *
 * @param definition - The endpoint definition.
 * @param url - The URL to test.
 * @returns True when the definition matches the URL.
 */
function definitionAccepts(definition: ScannedDefinition, url: string) {
  const path = dropQuery(url);
  return (
    path === dropQuery(definition.syncUrl) ||
    (typeof definition.url === 'string'
      ? path === definition.url
      : definition.url.test(path)) ||
    sampleUrls(definition).includes(path)
  );
}

function toRegExp(text: string): RegExp | undefined {
  const end = text.lastIndexOf('/');
  const flags = text.slice(end + 1).replace(/[gy]/gu, '');
  try {
    return new RegExp(text.slice(1, end), flags);
  } catch {
    return undefined;
  }
}

/**
 * Finds the definition a hand-written URL duplicates: the URL a spec would
 * have mocked with it is the URL the definition mocks.
 *
 * @param literal - The URL literal.
 * @param definitions - The endpoint definitions.
 * @returns The first definition that matches, if any.
 */
export function findMatchingDefinition(
  literal: UrlLiteral,
  definitions: ScannedDefinition[],
): ScannedDefinition | undefined {
  if (literal.kind === 'regex') {
    const regex = toRegExp(literal.text);
    return regex
      ? definitions.find((definition) =>
          sampleUrls(definition).some((sample) => regex.test(sample)),
        )
      : undefined;
  }
  const candidates = literal.pattern.includes(PLACEHOLDER)
    ? SUBSTITUTIONS.map((value) =>
        literal.pattern.replaceAll(PLACEHOLDER, value),
      )
    : [literal.pattern];
  return definitions.find((definition) =>
    candidates.some((candidate) => definitionAccepts(definition, candidate)),
  );
}

/**
 * Identifies the endpoint a literal mocks: the URL without its query, with
 * `*` for each `${...}`, or the regex's source for a regex literal.
 *
 * @param literal - The URL literal.
 * @returns The endpoint key, or undefined when the literal is only an origin.
 */
export function endpointKey(literal: UrlLiteral): string | undefined {
  if (literal.kind === 'regex') {
    return unescapeRegexSource(
      literal.text.slice(1, literal.text.lastIndexOf('/')),
    )
      .replace(/^\^/u, '')
      .replace(/\$$/u, '');
  }
  const key = dropQuery(literal.pattern).replaceAll(PLACEHOLDER, '*');
  return /^https?:\/\/[^/]+\/?$/u.test(key) ? undefined : key;
}

/**
 * The host a literal points to. A regex or template can leave it open, in
 * which case there is none.
 *
 * @param literal - The URL literal.
 * @returns The host, or undefined.
 */
export function hostOf(literal: UrlLiteral): string | undefined {
  const url =
    literal.kind === 'regex'
      ? unescapeRegexSource(literal.text).replace(/^\/\^?/u, '')
      : literal.pattern;
  const host = /^https?\??:\/\/([A-Za-z0-9.-]+)/u.exec(url)?.[1];
  return host && !host.endsWith('.') ? host : undefined;
}

/**
 * Whether a host serves a MetaMask API, or an API a definition mocks.
 *
 * @param host - The host name.
 * @param definitions - The endpoint definitions, whose hosts count.
 * @returns True for a MetaMask API host.
 */
export function isApiHost(
  host: string,
  definitions: ScannedDefinition[],
): boolean {
  return (
    /(^|\.)(?:dev-|uat-)?api(?:\.cx)?\.metamask\.io$/u.test(host) ||
    definitions.some(({ syncUrl }) => new URL(syncUrl).host === host)
  );
}
