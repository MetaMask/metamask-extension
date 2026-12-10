// Route table of two checkouts, read from the source with the TypeScript parser, and compared.
//
// usage: node route-table.cjs <baseRoot> <headRoot> <outDir>
//   TS=<path to typescript>  (defaults to require('typescript'))
//
// For every route object in `routeConfig` (ui/pages/routes/routes.component.tsx), including the
// children of `contactsRoutes` (ui/pages/contacts/contacts-router.tsx) and routes built with
// `createRouteWithMessenger({...})`, records the route's path chain and the component its
// `element` renders, resolved to the source file that defines it: through `ROUTE_PAGES.X`,
// `ROUTE_LAYOUTS.X`, `CONTACTS_PAGES.X`, `mmLazy(() => import('...'))`, `eagerRoute(X, reason)`,
// static imports and barrel re-exports. Writes route-table-<arm>.json for each arm and
// route-table.txt comparing them: a route present in one arm only, or rendering a component from
// a different file, is listed.
const fs = require('fs')
const path = require('path')
const ts = require(process.env.TS || 'typescript')

const [baseRoot, headRoot, outDir] = process.argv.slice(2)
const ROUTES_FILE = 'ui/pages/routes/routes.component.tsx'
const CONTACTS_FILE = 'ui/pages/contacts/contacts-router.tsx'
const EXT = ['.ts', '.tsx', '.js', '.jsx']

function arm(root) {
  const parsed = new Map()
  const parse = (rel) => {
    if (!parsed.has(rel)) {
      const text = fs.readFileSync(path.join(root, rel), 'utf8')
      parsed.set(rel, ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true, rel.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS))
    }
    return parsed.get(rel)
  }
  const resolveSpec = (fromRel, spec) => {
    let base
    if (spec.startsWith('#ui/')) base = path.join(root, 'ui', spec.slice(4))
    else if (spec.startsWith('.')) base = path.resolve(root, path.dirname(fromRel), spec)
    else return `pkg:${spec}`
    const cands = [base, ...EXT.map((e) => base + e), ...EXT.map((e) => path.join(base, 'index' + e))]
    const hit = cands.find((c) => fs.existsSync(c) && fs.statSync(c).isFile())
    return hit ? path.relative(root, hit) : `missing:${path.relative(root, base)}`
  }
  // the file that defines export `name` of module `rel`, following re-exports (name null: the
  // module's single re-export target when the file is a pure barrel)
  const definingFile = (rel, name, depth = 0) => {
    if (depth > 6 || rel.startsWith('pkg:') || rel.startsWith('missing:')) return rel
    const sf = parse(rel)
    const reexports = []
    let local = false
    for (const st of sf.statements) {
      if (ts.isExportDeclaration(st) && st.moduleSpecifier) {
        const target = resolveSpec(rel, st.moduleSpecifier.text)
        if (!st.exportClause) reexports.push({ target, from: name, star: true })
        else if (ts.isNamedExports(st.exportClause)) {
          for (const el of st.exportClause.elements) {
            if (name === null || el.name.text === name) reexports.push({ target, from: (el.propertyName || el.name).text })
          }
        }
      } else if (name !== null) {
        const mods = ts.getCombinedModifierFlags ? (st.modifiers || []).map((m) => m.kind) : []
        const exported = mods.includes(ts.SyntaxKind.ExportKeyword)
        const isDefault = mods.includes(ts.SyntaxKind.DefaultKeyword) || ts.isExportAssignment(st)
        if (name === 'default' && isDefault) local = true
        if (exported && (ts.isFunctionDeclaration(st) || ts.isClassDeclaration(st)) && st.name && st.name.text === name) local = true
        if (exported && ts.isVariableStatement(st) && st.declarationList.declarations.some((d) => d.name.text === name)) local = true
        if (ts.isExportDeclaration(st) && !st.moduleSpecifier && st.exportClause && st.exportClause.elements.some((e) => e.name.text === name)) local = true
      }
    }
    if (local) return rel
    if (name === null) {
      const hasOwn = sf.statements.some((st) => !ts.isExportDeclaration(st) && !ts.isImportDeclaration(st))
      const targets = [...new Set(reexports.map((r) => r.target))]
      return !hasOwn && targets.length === 1 ? definingFile(targets[0], null, depth + 1) : rel
    }
    for (const r of reexports.filter((x) => !x.star)) return definingFile(r.target, r.from, depth + 1)
    for (const r of reexports.filter((x) => x.star)) {
      const f = definingFile(r.target, name, depth + 1)
      if (f !== r.target || parse(r.target).statements.some(() => true)) return f
    }
    return rel
  }
  const scope = (rel) => {
    const sf = parse(rel)
    const imports = {}
    const decls = {}
    for (const st of sf.statements) {
      if (ts.isImportDeclaration(st) && st.importClause && !st.importClause.isTypeOnly) {
        const file = resolveSpec(rel, st.moduleSpecifier.text)
        if (st.importClause.name) imports[st.importClause.name.text] = { file, name: 'default' }
        const nb = st.importClause.namedBindings
        if (nb && ts.isNamedImports(nb)) for (const el of nb.elements) imports[el.name.text] = { file, name: (el.propertyName || el.name).text }
      }
      if (ts.isVariableStatement(st)) for (const d of st.declarationList.declarations) if (d.initializer) decls[d.name.text] = d.initializer
      if (ts.isFunctionDeclaration(st) && st.name) decls[st.name.text] = st
    }
    return { rel, sf, imports, decls }
  }
  const lazyTarget = (call, ctx) => {
    // mmLazy(() => import('x')) / mmLazyOverlay(...)
    let found = null
    const visit = (n) => {
      if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword && n.arguments[0]) found = n.arguments[0].text
      ts.forEachChild(n, visit)
    }
    visit(call)
    return found ? definingFile(resolveSpec(ctx.rel, found), null) : 'unresolved'
  }
  const classifyExpr = (expr, ctx) => {
    if (ts.isAsExpression(expr) || ts.isSatisfiesExpression?.(expr)) return classifyExpr(expr.expression, ctx)
    if (ts.isCallExpression(expr) && ts.isIdentifier(expr.expression)) {
      const fn = expr.expression.text
      if (fn === 'mmLazy' || fn === 'mmLazyOverlay') return { kind: fn, file: lazyTarget(expr, ctx) }
      if (fn === 'eagerRoute') return { ...classifyExpr(expr.arguments[0], ctx), kind: 'eagerRoute' }
    }
    if (ts.isIdentifier(expr)) return classifyIdent(expr.text, ctx)
    return { kind: 'expr', file: `local:${expr.getText().slice(0, 40)}` }
  }
  const classifyIdent = (name, ctx) => {
    if (ctx.imports[name]) {
      const imp = ctx.imports[name]
      return { kind: 'static', file: definingFile(imp.file, imp.name) }
    }
    const d = ctx.decls[name]
    if (!d) return { kind: 'unknown', file: `unknown:${name}` }
    if (ts.isFunctionDeclaration(d) || ts.isArrowFunction(d) || ts.isFunctionExpression(d)) return { kind: 'local', file: `${ctx.rel}#${name}` }
    return classifyExpr(d, ctx)
  }
  const objectProps = (obj, ctx) => {
    while (ts.isAsExpression(obj) || (ts.isSatisfiesExpression && ts.isSatisfiesExpression(obj))) obj = obj.expression
    const m = {}
    if (!obj || !ts.isObjectLiteralExpression(obj)) return m
    for (const p of obj.properties) {
      if (ts.isPropertyAssignment(p)) m[p.name.getText()] = p.initializer
      else if (ts.isShorthandPropertyAssignment(p)) m[p.name.text] = p.name
    }
    return m
  }
  const classifyTag = (tagExpr, ctx) => {
    if (ts.isIdentifier(tagExpr)) return { tag: tagExpr.text, ...classifyIdent(tagExpr.text, ctx) }
    if (ts.isPropertyAccessExpression(tagExpr) && ts.isIdentifier(tagExpr.expression)) {
      const table = objectProps(ctx.decls[tagExpr.expression.text], ctx)
      const init = table[tagExpr.name.text]
      if (!init) return { tag: tagExpr.getText(), kind: 'unknown', file: `unknown:${tagExpr.getText()}` }
      return { tag: tagExpr.getText(), ...classifyExpr(init, ctx) }
    }
    return { tag: tagExpr.getText(), kind: 'unknown', file: 'unknown' }
  }
  // outer-to-inner JSX tags of an element expression
  const tagsOf = (expr) => {
    while (expr && ts.isParenthesizedExpression(expr)) expr = expr.expression
    if (!expr) return []
    if (ts.isJsxSelfClosingElement(expr)) return [expr.tagName]
    if (ts.isJsxElement(expr)) {
      const inner = expr.children.filter((c) => ts.isJsxElement(c) || ts.isJsxSelfClosingElement(c))
      return [expr.openingElement.tagName, ...inner.flatMap((c) => tagsOf(c))]
    }
    return []
  }
  const rows = []
  const walk = (arr, chain, ctx) => {
    const elements = []
    const flatten = (e) => {
      if (ts.isSpreadElement(e)) return flatten(e.expression)
      if (ts.isParenthesizedExpression(e)) return flatten(e.expression)
      if (ts.isConditionalExpression(e)) { flatten(e.whenTrue); flatten(e.whenFalse); return }
      if (ts.isArrayLiteralExpression(e)) { e.elements.forEach(flatten); return }
      elements.push(e)
    }
    arr.elements.forEach(flatten)
    for (let el of elements) {
      let messenger = false
      if (ts.isCallExpression(el) && ts.isIdentifier(el.expression) && el.expression.text === 'createRouteWithMessenger') { messenger = true; el = el.arguments[0] }
      if (!ts.isObjectLiteralExpression(el)) { rows.push({ chain, path: '?', note: `non-object entry ${el.getText().slice(0, 60)}` }); continue }
      const props = objectProps(el, ctx)
      const p = props.path ? props.path.getText() : props.index ? '(index)' : null
      const tags = props.element ? tagsOf(props.element).map((t) => classifyTag(t, ctx)) : []
      const page = tags.length ? tags[tags.length - 1] : null
      const wrappers = tags.slice(0, -1).map((t) => t.tag.replace(/^ROUTE_(LAYOUTS|PAGES)\./, ''))
      const childrenExpr = props.children
      const layoutName = page ? page.tag.replace(/^ROUTE_(LAYOUTS|PAGES)\./, '') : null
      if (childrenExpr) {
        const nextChain = [...chain, p !== null ? p : `<${layoutName}>`]
        if (page) rows.push({ chain, path: p, layout: true, component: page, wrappers, messenger })
        if (ts.isArrayLiteralExpression(childrenExpr)) walk(childrenExpr, nextChain, ctx)
        else if (ts.isIdentifier(childrenExpr) && childrenExpr.text === 'contactsRoutes') {
          const cctx = scope(CONTACTS_FILE)
          walk(cctx.decls.contactsRoutes, nextChain, cctx)
        } else rows.push({ chain: nextChain, path: '?', note: `children ${childrenExpr.getText().slice(0, 40)}` })
      } else rows.push({ chain, path: p, component: page, wrappers, messenger })
    }
  }
  const ctx = scope(ROUTES_FILE)
  walk(ctx.decls.routeConfig, [], ctx)
  return rows
}

const baseKey = (r) => [...r.chain, r.path].join(' > ') + (r.layout ? ` [layout ${r.component ? r.component.tag.replace(/^ROUTE_LAYOUTS\./, '') : ''}]` : '')
const keyed = (rows) => { const seen = {}; for (const r of rows) { const k = baseKey(r); seen[k] = (seen[k] || 0) + 1; r.key = seen[k] > 1 ? `${k} #${seen[k]}` : k } return rows }
const key = (r) => r.key
const arms = { base: keyed(arm(baseRoot)), head: keyed(arm(headRoot)) }
fs.mkdirSync(outDir, { recursive: true })
for (const [k, v] of Object.entries(arms)) fs.writeFileSync(path.join(outDir, `route-table-${k}.json`), JSON.stringify(v, null, 2) + '\n')
const idx = (rows) => new Map(rows.map((r) => [key(r), r]))
const B = idx(arms.base), H = idx(arms.head)
const out = []
const leaves = (rows) => rows.filter((r) => !r.layout)
out.push(`route objects in routeConfig: base ${arms.base.length} (${leaves(arms.base).length} pages, ${arms.base.length - leaves(arms.base).length} layouts)   head ${arms.head.length} (${leaves(arms.head).length} pages, ${arms.head.length - leaves(arms.head).length} layouts)`)
const onlyB = [...B.keys()].filter((k) => !H.has(k))
const onlyH = [...H.keys()].filter((k) => !B.has(k))
out.push(`routes only in base: ${onlyB.length}   routes only in head: ${onlyH.length}`)
for (const k of onlyB) out.push(`   - base only: ${k}`)
for (const k of onlyH) out.push(`   + head only: ${k}`)
let same = 0
const differ = []
const kinds = {}
const examples = {}
for (const [k, b] of B) {
  const h = H.get(k)
  if (!h) continue
  const bf = b.component ? b.component.file : 'none', hf = h.component ? h.component.file : 'none'
  const bw = (b.wrappers || []).join('/'), hw = (h.wrappers || []).join('/')
  if (bf === hf && bw === hw && Boolean(b.messenger) === Boolean(h.messenger)) same++
  else differ.push({ k, bf, hf, bw, hw })
  const t = `${b.component ? b.component.kind : 'none'} -> ${h.component ? h.component.kind : 'none'}`
  kinds[t] = (kinds[t] || 0) + 1
  ;(examples[t] = examples[t] || []).push((h.component ? h.component.tag : '-').replace(/^(ROUTE_(PAGES|LAYOUTS)|CONTACTS_PAGES)\./, ''))
}
out.push(`routes in both arms rendering the same component file, wrappers and messenger: ${same} of ${[...B.keys()].filter((k) => H.has(k)).length}`)
for (const d of differ) out.push(`   ! ${d.k}: base ${d.bf} [${d.bw}]  head ${d.hf} [${d.hw}]`)
out.push('how each route component is loaded, base -> head:')
for (const [t, n] of Object.entries(kinds).sort((a, b) => b[1] - a[1])) out.push(`   ${String(n).padStart(4)}  ${t.padEnd(22)}${t.startsWith('mmLazy') ? '' : [...new Set(examples[t])].join(', ')}`)
const unresolved = [...arms.base, ...arms.head].filter((r) => r.note || (r.component && /^(unknown|missing|unresolved)/.test(r.component.file)))
out.push(`entries not resolved to a file: ${unresolved.length}`)
for (const r of unresolved) out.push(`   ? ${key(r)} ${r.note || r.component.file}`)
fs.writeFileSync(path.join(outDir, 'route-table.txt'), out.join('\n') + '\n')
console.log(out.join('\n'))
