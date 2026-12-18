import packageJson from '../package.json';
import schema from '../.vscode/package.json-schema.json';
import baseline from './package-json-undocumented-baseline.json';

type Section = 'resolutions' | 'dependencies' | 'devDependencies';

const SECTIONS: Section[] = ['resolutions', 'dependencies', 'devDependencies'];

type SchemaBlock = {
  properties?: Record<
    string,
    { properties?: Record<string, { description?: string }> }
  >;
};

function getDocumentedEntries(section: Section): Set<string> {
  const documented = new Set<string>();
  for (const block of schema.allOf as SchemaBlock[]) {
    const entries = block.properties?.[section]?.properties ?? {};
    for (const [name, entry] of Object.entries(entries)) {
      if (entry.description?.trim()) {
        documented.add(name);
      }
    }
  }
  return documented;
}

/**
 * Entries that need an explanation: every resolution, and every dependency
 * that is patched or aliased to another package.
 *
 * @param section - The package.json section to inspect.
 * @returns The names of entries that must be documented.
 */
function getEntriesRequiringDocs(section: Section): string[] {
  const entries: Record<string, string> = packageJson[section] ?? {};
  return Object.entries(entries)
    .filter(
      ([, version]) =>
        section === 'resolutions' ||
        version.startsWith('patch:') ||
        version.includes('npm:'),
    )
    .map(([name]) => name);
}

describe('.vscode/package.json-schema.json', () => {
  it('documents every new resolution, patch and alias', () => {
    const undocumented = SECTIONS.flatMap((section) => {
      const documented = getDocumentedEntries(section);
      const legacy = new Set<string>(baseline[section]);
      return getEntriesRequiringDocs(section)
        .filter((name) => !documented.has(name) && !legacy.has(name))
        .map((name) => `${section}: ${name}`);
    });

    // Add a `description` for these entries to .vscode/package.json-schema.json.
    expect(undocumented).toStrictEqual([]);
  });

  it('has no stale entries in the undocumented baseline', () => {
    const stale = SECTIONS.flatMap((section) => {
      const documented = getDocumentedEntries(section);
      const required = new Set(getEntriesRequiringDocs(section));
      return baseline[section]
        .filter((name) => !required.has(name) || documented.has(name))
        .map((name) => `${section}: ${name}`);
    });

    // Remove these from development/package-json-undocumented-baseline.json.
    expect(stale).toStrictEqual([]);
  });
});
