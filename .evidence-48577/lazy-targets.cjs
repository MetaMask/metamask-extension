// Every component loaded through `mmLazy` / `mmLazyOverlay` in the route tables of a base and a
// head checkout, resolved to the source file that implements it.
//
// usage: node lazy-targets.cjs <baseRoot> <headRoot> > lazy-targets.json
//   TS=<path to typescript>
//
// Files read: ui/pages/routes/routes.component.tsx and ui/pages/contacts/contacts-router.tsx.
// Each entry is the `import('...')` inside an `mmLazy(...)` or `mmLazyOverlay(...)` call, keyed
// by the name it is bound to (const name or object key). `group` says whether it was lazy on base
// (`lazy_on_base`) or becomes lazy on head (`moved_by_pr`). The implementation file follows
// barrel re-exports from the imported module to the file that defines the component.
const fs = require('fs')
const path = require('path')
const ts = require(process.env.TS || 'typescript')
const [baseRoot, headRoot] = process.argv.slice(2)
const FILES = ['ui/pages/routes/routes.component.tsx', 'ui/pages/contacts/contacts-router.tsx']
const EXT = ['.ts', '.tsx', '.js', '.jsx']

function collect(root) {
  const out = []
  for (const rel of FILES) {
    const text = fs.readFileSync(path.join(root, rel), 'utf8')
    const sf = ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
    const visit = (n) => {
      if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && /^mmLazy(Overlay)?$/.test(n.expression.text)) {
        let spec = null
        const find = (m) => { if (ts.isCallExpression(m) && m.expression.kind === ts.SyntaxKind.ImportKeyword) spec = m.arguments[0].text; ts.forEachChild(m, find) }
        find(n)
        let p = n.parent
        while (p && !(ts.isPropertyAssignment(p) || ts.isVariableDeclaration(p))) p = p.parent
        const name = p ? p.name.getText() : '?'
        if (spec) out.push({ name, via: n.expression.text, file: rel, spec })
      }
      ts.forEachChild(n, visit)
    }
    visit(sf)
  }
  return out
}
const resolve = (root, fromRel, spec) => {
  const base = path.resolve(root, path.dirname(fromRel), spec)
  const c = [base, ...EXT.map((e) => base + e), ...EXT.map((e) => path.join(base, 'index' + e))].find((x) => fs.existsSync(x) && fs.statSync(x).isFile())
  return c ? path.relative(root, c) : null
}
// follow a pure barrel (only re-exports) with one target, as mmLazy picks the module's component
const implFile = (root, rel, depth = 0) => {
  if (!rel || depth > 5) return rel
  const sf = ts.createSourceFile(rel, fs.readFileSync(path.join(root, rel), 'utf8'), ts.ScriptTarget.Latest, true, rel.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const own = sf.statements.filter((s) => !ts.isExportDeclaration(s) && !ts.isImportDeclaration(s))
  const targets = [...new Set(sf.statements.filter((s) => ts.isExportDeclaration(s) && s.moduleSpecifier).map((s) => resolve(root, rel, s.moduleSpecifier.text)))]
  // `import X from './x'; export default X` style barrels
  const importTargets = sf.statements.filter((s) => ts.isImportDeclaration(s) && s.moduleSpecifier.text.startsWith('.')).map((s) => resolve(root, rel, s.moduleSpecifier.text))
  const onlyReexportDefault = own.length > 0 && own.every((s) => ts.isExportAssignment(s)) && importTargets.length === 1
  if (own.length === 0 && targets.length === 1) return implFile(root, targets[0], depth + 1)
  if (onlyReexportDefault) return implFile(root, importTargets[0], depth + 1)
  return rel
}
const base = collect(baseRoot)
const head = collect(headRoot)
const baseSpecs = new Set(base.map((e) => `${e.file}|${e.spec}`))
const rows = head.map((e) => {
  const imported = resolve(headRoot, e.file, e.spec)
  return { ...e, group: baseSpecs.has(`${e.file}|${e.spec}`) ? 'lazy_on_base' : 'moved_by_pr', imported, impl: implFile(headRoot, imported) }
})
// a lazy entry of base that head no longer loads through mmLazy would be a regression: list it
const headSpecs = new Set(head.map((e) => `${e.file}|${e.spec}`))
const droppedFromBase = base.filter((e) => !headSpecs.has(`${e.file}|${e.spec}`))
process.stdout.write(JSON.stringify({ rows, dropped_from_base: droppedFromBase }, null, 2) + '\n')
