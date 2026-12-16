import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(__dirname, '../../..');
const ROUTE_FILES = [
  'ui/pages/routes/routes.component.tsx',
  'ui/pages/contacts/contacts-router.tsx',
];
const SOURCE_DIRS = ['ui', 'shared', 'app'];
const EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx'];
const NOT_SHIPPED =
  /(\.test\.|\.spec\.|\.stories\.|\/__mocks__\/|\/__snapshots__\/|\/stories\/)/u;

// Static imports of a lazy route module that are allowed.
const ALLOWED = new Set([
  // These importers load only inside another lazy route's chunk, so the
  // imported module lands in that chunk, not at startup.
  'ui/pages/deep-link/deep-link.tsx -> ui/components/app/page-not-found/page-not-found.tsx',
  'ui/pages/onboarding-flow/onboarding-flow.tsx -> ui/pages/unlock-page/index.ts',
  // This importer is eager, so the confirmation page does load at startup even
  // though its route uses `mmLazy`: `NetworkConfirmationPopover` renders it.
  'ui/components/multichain/network-list-menu/network-confirmation-popover/network-confirmation-popover.tsx -> ui/pages/confirmations/confirmation/confirmation.js',
]);

const relative = (file: string) => path.relative(ROOT, file);

const resolveModule = (fromDir: string, specifier: string) => {
  let base: string;
  if (specifier.startsWith('#ui/')) {
    base = path.join(ROOT, 'ui', specifier.slice('#ui/'.length));
  } else if (specifier.startsWith('.')) {
    base = path.resolve(fromDir, specifier);
  } else {
    return undefined;
  }
  const candidates = [
    base,
    ...EXTENSIONS.map((extension) => `${base}${extension}`),
    ...EXTENSIONS.map((extension) => path.join(base, `index${extension}`)),
  ];
  return candidates.find(
    (candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile(),
  );
};

const withoutComments = (source: string) =>
  source.replace(/\/\*[\s\S]*?\*\//gu, '').replace(/^\s*\/\/.*$/gmu, '');

const reExportSpecifiers = (source: string) =>
  [
    ...source.matchAll(
      /^\s*export\s+(?!type\b)[^;]*?\bfrom\s+['"]([^'"]+)['"]/gmu,
    ),
  ].map((match) => match[1]);

const staticSpecifiers = (source: string) =>
  [
    ...source.matchAll(
      /^\s*(?:import|export)\s+(?!type\b)[^;]*?\bfrom\s+['"]([^'"]+)['"]/gmu,
    ),
    ...source.matchAll(/^\s*import\s+['"]([^'"]+)['"]/gmu),
  ].map((match) => match[1]);

const sourceFiles = SOURCE_DIRS.flatMap((dir) =>
  (fs.readdirSync(path.join(ROOT, dir), { recursive: true }) as string[])
    .filter(
      (file) =>
        EXTENSIONS.includes(path.extname(file)) &&
        !file.includes('node_modules') &&
        !NOT_SHIPPED.test(`/${file}`),
    )
    .map((file) => path.join(ROOT, dir, file)),
);

const resolveAll = (file: string, specifiers: string[]) =>
  specifiers
    .map((specifier) => resolveModule(path.dirname(file), specifier))
    .filter((resolved): resolved is string => resolved !== undefined);

const sources = new Map(
  sourceFiles.map((file) => [
    file,
    withoutComments(fs.readFileSync(file, 'utf8')),
  ]),
);

const importsOf = new Map(
  [...sources].map(([file, source]) => [
    file,
    resolveAll(file, staticSpecifiers(source)),
  ]),
);

// Modules a file re-exports with `export ... from`, followed transitively.
const reExportedBy = (entry: string) => {
  const found = new Set<string>();
  const pending = [entry];
  while (pending.length > 0) {
    const file = pending.pop() as string;
    const source = sources.get(file);
    if (source === undefined) {
      continue;
    }
    for (const reExported of resolveAll(file, reExportSpecifiers(source))) {
      if (!found.has(reExported)) {
        found.add(reExported);
        pending.push(reExported);
      }
    }
  }
  return found;
};

const lazyTargets = ROUTE_FILES.flatMap((routeFile) => {
  const file = path.join(ROOT, routeFile);
  return [
    ...withoutComments(fs.readFileSync(file, 'utf8')).matchAll(
      /mmLazy(?:Overlay)?\(\s*\(\)\s*=>\s*import\(\s*['"]([^'"]+)['"]/gmu,
    ),
  ].map((match) => {
    const resolved = resolveModule(path.dirname(file), match[1]);
    if (!resolved) {
      throw new Error(`${routeFile}: cannot resolve ${match[1]}`);
    }
    return resolved;
  });
});

describe('modules loaded through mmLazy in the route tables', () => {
  it('finds the lazy route modules', () => {
    expect(lazyTargets.length).toBeGreaterThan(80);
  });

  it('are not statically imported from outside their own directory', () => {
    const violations = lazyTargets.flatMap((target) => {
      const ownDirectory = path.dirname(target);
      // A module in the same directory that re-exports the page, such as its
      // index, carries the page to whoever imports it. So does a module the
      // target itself re-exports (an index's `export ... from './page'`):
      // importing it statically pulls the page the route lazy-loads.
      const carriers = new Set([target, ...reExportedBy(target)]);
      for (const [file, imports] of importsOf) {
        if (path.dirname(file) === ownDirectory && imports.includes(target)) {
          carriers.add(file);
        }
      }
      return [...importsOf]
        .filter(
          ([file, imports]) =>
            path.dirname(file) !== ownDirectory &&
            !ROUTE_FILES.includes(relative(file)) &&
            imports.some((imported) => carriers.has(imported)),
        )
        .map(([file, imports]) => {
          const carrier = imports.find((imported) => carriers.has(imported));
          return `${relative(file)} -> ${relative(carrier as string)}`;
        })
        .filter((edge) => !ALLOWED.has(edge));
    });

    expect([...new Set(violations)]).toStrictEqual([]);
  });

  it('are not statically imported by the route files', () => {
    const carriers = new Set(
      lazyTargets.flatMap((target) => [target, ...reExportedBy(target)]),
    );
    const violations = ROUTE_FILES.flatMap((routeFile) =>
      (importsOf.get(path.join(ROOT, routeFile)) ?? [])
        .filter((imported) => carriers.has(imported))
        .map((imported) => `${routeFile} -> ${relative(imported)}`),
    );

    expect(violations).toStrictEqual([]);
  });
});
