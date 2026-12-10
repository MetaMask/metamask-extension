#!/usr/bin/env node
// Reference resolution for a built extension directory (dist/chrome or dist/firefox).
// usage: node check-refs.mjs <buildDir> <label> > refs.json
//
// Resolves every path the build itself points at, and reports any that is missing:
//   manifest  - every file path in manifest.json (background, content scripts, web-accessible
//               resources, icons, pages, sandbox, side panel, default locale) and every
//               __MSG_key__ against the default locale's messages.json
//   html      - <script src>, <link href>, <img src>, <iframe src>, <source src> of every .html
//   chunkmap  - every entry of each webpack runtime's chunk filename function (`.u`), evaluated,
//               and the file it names must register that chunk id
//   startup   - every chunk id an HTML page's scripts wait on (`.O(0,[ids])`) is registered by
//               a script on that page
//   ensure    - every `.e(<id>)` chunk load in a JS file names an id some runtime map or
//               startup page provides
//   asset     - every `.p+"path"` public-path asset reference in JS
//   import    - every importScripts("...") literal
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'

const [root, label = path.basename(process.argv[2] || '')] = process.argv.slice(2)
if (!root) { console.error('usage: check-refs.mjs <buildDir> <label>'); process.exit(2) }

const files = []
;(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name)
    if (e.isDirectory()) walk(p)
    else files.push(path.relative(root, p).split(path.sep).join('/'))
  }
})(root)
const fileSet = new Set(files)
const exists = (rel) => fileSet.has(rel.replace(/^\.?\//, ''))
const globMatch = (pat) => {
  const re = new RegExp('^' + pat.replace(/^\//, '').replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\u0000/g, '.*') + '$')
  return files.filter((f) => re.test(f))
}

const results = {} // kind -> [{ref, from, ok}]
const add = (kind, ref, from, ok) => { (results[kind] ||= []).push({ ref, from, ok }) }
const category = {} // file -> category
const setCat = (f, c) => { if (!category[f]) category[f] = c }

// ---------- manifest ----------
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'))
setCat('manifest.json', 'manifest')
const mrefs = []
const pushRef = (ref, where) => { if (typeof ref === 'string' && ref) mrefs.push([ref, where]) }
const icons = (v, where) => { if (typeof v === 'string') pushRef(v, where); else if (v) for (const k in v) pushRef(v[k], `${where}.${k}`) }
const bg = manifest.background || {}
pushRef(bg.service_worker, 'background.service_worker')
pushRef(bg.page, 'background.page')
;(bg.scripts || []).forEach((s, i) => pushRef(s, `background.scripts[${i}]`))
;(manifest.content_scripts || []).forEach((cs, i) => {
  ;(cs.js || []).forEach((s) => pushRef(s, `content_scripts[${i}].js`))
  ;(cs.css || []).forEach((s) => pushRef(s, `content_scripts[${i}].css`))
})
;(manifest.web_accessible_resources || []).forEach((w, i) => {
  if (typeof w === 'string') pushRef(w, `web_accessible_resources[${i}]`)
  else (w.resources || []).forEach((r) => pushRef(r, `web_accessible_resources[${i}].resources`))
})
icons(manifest.icons, 'icons')
for (const a of ['action', 'browser_action', 'page_action']) {
  if (!manifest[a]) continue
  icons(manifest[a].default_icon, `${a}.default_icon`)
  pushRef(manifest[a].default_popup, `${a}.default_popup`)
}
pushRef(manifest.options_page, 'options_page')
pushRef(manifest.options_ui && manifest.options_ui.page, 'options_ui.page')
pushRef(manifest.devtools_page, 'devtools_page')
pushRef(manifest.side_panel && manifest.side_panel.default_path, 'side_panel.default_path')
pushRef(manifest.sidebar_action && manifest.sidebar_action.default_panel, 'sidebar_action.default_panel')
;((manifest.sandbox && manifest.sandbox.pages) || []).forEach((p) => pushRef(p, 'sandbox.pages'))
for (const k in manifest.chrome_url_overrides || {}) pushRef(manifest.chrome_url_overrides[k], `chrome_url_overrides.${k}`)
if (manifest.default_locale) pushRef(`_locales/${manifest.default_locale}/messages.json`, 'default_locale')
// any other string in the manifest that looks like a file path
const seen = new Set(mrefs.map(([r]) => r))
;(function walkJson(v, where) {
  if (typeof v === 'string') { if (/^[\w./-]+\.(js|html|css|png|svg|json|wasm|jpg|gif)$/.test(v) && !seen.has(v) && !/^https?:/.test(v)) { mrefs.push([v, where]); seen.add(v) } }
  else if (Array.isArray(v)) v.forEach((x, i) => walkJson(x, `${where}[${i}]`))
  else if (v && typeof v === 'object') for (const k in v) walkJson(v[k], where ? `${where}.${k}` : k)
})(manifest, '')
for (const [ref, where] of mrefs) {
  if (ref.includes('*')) { const m = globMatch(ref); add('manifest', ref, where, m.length > 0); m.forEach((f) => setCat(f, 'manifest-referenced')) }
  else { const r = ref.replace(/^\//, ''); add('manifest', r, where, exists(r)); setCat(r, 'manifest-referenced') }
}
// __MSG_key__ placeholders against the default locale
if (manifest.default_locale) {
  const msgPath = path.join(root, '_locales', manifest.default_locale, 'messages.json')
  const msgs = fs.existsSync(msgPath) ? JSON.parse(fs.readFileSync(msgPath, 'utf8')) : {}
  const keys = new Set(Object.keys(msgs).map((k) => k.toLowerCase()))
  for (const m of JSON.stringify(manifest).matchAll(/__MSG_(\w+)__/g)) add('manifest-locale', m[1], `_locales/${manifest.default_locale}/messages.json`, keys.has(m[1].toLowerCase()))
}

// ---------- JS chunk registration ----------
const registers = {} // chunk id -> [files]
const fileIds = {}
for (const f of files.filter((f) => f.endsWith('.js'))) {
  const head = fs.readFileSync(path.join(root, f), 'utf8').slice(0, 400)
  const m = head.match(/webpackChunk[\w$]*\s*\|\|=\s*\[\]\)\.push\(\[\[([\d,]+)\]/) || head.match(/webpackChunk[\w$]*\s*=\s*[\w.$]*webpackChunk[\w$]*\s*\|\|\s*\[\]\)\.push\(\[\[([\d,]+)\]/)
  if (m) { fileIds[f] = m[1].split(',').map(Number); for (const id of fileIds[f]) (registers[id] ||= []).push(f) }
}

// ---------- HTML ----------
const pageIds = {} // html -> Set of chunk ids registered by its scripts
const pageScripts = {}
for (const h of files.filter((f) => f.endsWith('.html'))) {
  setCat(h, 'entry-html')
  const html = fs.readFileSync(path.join(root, h), 'utf8')
  const dir = path.posix.dirname(h)
  pageIds[h] = new Set(); pageScripts[h] = []
  const re = /<(script|link|img|iframe|source)\b[^>]*?\s(src|href)=["']([^"']+)["'][^>]*>/gi
  for (const m of html.matchAll(re)) {
    const raw = m[3]
    if (/^(https?:|data:|chrome:|moz-extension:|chrome-extension:|#|mailto:|blob:)/i.test(raw)) continue
    const rel = raw.startsWith('/') ? raw.slice(1).split(/[?#]/)[0] : path.posix.normalize(path.posix.join(dir, raw.split(/[?#]/)[0]))
    const ok = exists(rel)
    add('html', rel, `${h} <${m[1].toLowerCase()}>`, ok)
    setCat(rel, m[1].toLowerCase() === 'script' ? 'entry-script' : 'html-asset')
    if (m[1].toLowerCase() === 'script' && ok) { pageScripts[h].push(rel); (fileIds[rel] || []).forEach((id) => pageIds[h].add(id)) }
  }
}

// ---------- webpack runtime chunk maps ----------
// Extract `.u=<arrow fn>` (and `.miniCssF=`) by scanning to the comma that closes it at depth 0,
// then evaluate it over every numeric key that appears in its object literals.
function extractExpr(src, start) {
  let depth = 0, i = start, q = null
  for (; i < src.length; i++) {
    const c = src[i]
    if (q) { if (c === '\\') { i++; continue } if (c === q) q = null; continue }
    if (c === '"' || c === "'" || c === '`') { q = c; continue }
    if (c === '(' || c === '{' || c === '[') depth++
    else if (c === ')' || c === '}' || c === ']') { if (depth === 0) break; depth-- }
    else if ((c === ',' || c === ';') && depth === 0) break
  }
  return src.slice(start, i)
}
const runtimes = []
const mapIds = new Set()
const mapIdsByFile = {}
for (const f of files.filter((f) => f.endsWith('.js'))) {
  const src = fs.readFileSync(path.join(root, f), 'utf8')
  for (const fnName of ['u', 'miniCssF']) {
    const re = new RegExp(`\\b(\\w)\\.${fnName}=(\\w)=>`, 'g')
    for (const m of src.matchAll(re)) {
      const expr = extractExpr(src, m.index + m[0].length - (m[2].length + 2))
      if (!/\.(js|css)"/.test(expr)) continue
      let fn
      try { fn = vm.runInNewContext(`(${expr})`) } catch { continue }
      const ids = new Set([...expr.matchAll(/[{,](\d+):/g)].map((x) => Number(x[1])))
      const entries = []
      for (const id of ids) {
        let name
        try { name = fn(id) } catch { continue }
        if (typeof name !== 'string' || name.includes('undefined')) continue
        const ok = exists(name)
        const registersId = ok && (fileIds[name] || []).includes(id)
        add('chunkmap', name, `${f} .${fnName}(${id})`, ok && (fnName !== 'u' || registersId))
        setCat(name, 'async-chunk')
        mapIds.add(id)
        ;(mapIdsByFile[f] ||= new Set()).add(id)
        entries.push({ id, file: name, exists: ok, registersId })
      }
      runtimes.push({ file: f, fn: fnName, entries: entries.length })
    }
  }
}

// ---------- startup chunk dependencies per page ----------
for (const h of Object.keys(pageScripts)) {
  for (const s of pageScripts[h]) {
    const src = fs.readFileSync(path.join(root, s), 'utf8')
    for (const m of src.matchAll(/\.O\(0,\[([\d,]+)\]/g)) {
      for (const id of m[1].split(',').map(Number)) add('startup', String(id), `${h} via ${s}`, pageIds[h].has(id))
    }
  }
}

// ---------- chunk loads named in code ----------
const startupIds = new Set(Object.values(pageIds).flatMap((s) => [...s]))
const ensureSeen = new Set()
for (const f of files.filter((f) => f.endsWith('.js'))) {
  const src = fs.readFileSync(path.join(root, f), 'utf8')
  for (const m of src.matchAll(/(?:__webpack_require__|\b[a-zA-Z_$][\w$]?)\.e\((\d+)\)/g)) {
    const id = Number(m[1])
    if (ensureSeen.has(id)) continue
    ensureSeen.add(id)
    add('ensure', String(id), f, mapIds.has(id) || startupIds.has(id))
  }
}

// ---------- LavaMoat known-chunk lists ----------
// LavaMoat's runtime carries the chunk ids it will accept (`.kch=[...]`), one list per runtime
// (UI runtime, service worker, snaps bundle). Every chunk that runtime can load must be on its
// list: the ids in its own chunk map, plus the ids registered by the scripts of each page that
// loads it.
for (const f of files.filter((f) => f.endsWith('.js'))) {
  const src = fs.readFileSync(path.join(root, f), 'utf8')
  for (const m of src.matchAll(/\.kch=\[([\d,]*)\]/g)) {
    const kch = new Set(m[1].split(',').filter(Boolean).map(Number))
    const need = new Set(mapIdsByFile[f] || [])
    for (const h of Object.keys(pageScripts)) if (pageScripts[h].includes(f)) pageIds[h].forEach((id) => need.add(id))
    for (const id of need) add('lavamoat-kch', `chunk ${id}`, f, kch.has(id))
  }
}

// ---------- public-path assets and importScripts ----------
for (const f of files.filter((f) => f.endsWith('.js'))) {
  const src = fs.readFileSync(path.join(root, f), 'utf8')
  for (const m of src.matchAll(/\.p\+"([^"]+\.[a-z0-9]+)"/g)) { add('asset', m[1], f, exists(m[1])); setCat(m[1], 'static-asset') }
  for (const m of src.matchAll(/importScripts\(\s*"([^"]+)"/g)) { const r = m[1].replace(/^\//, ''); add('import', r, f, exists(r)); setCat(r, 'entry-script') }
}

// ---------- categorize the rest ----------
for (const f of files) {
  if (category[f]) continue
  if (fileIds[f]) category[f] = 'other-chunk'
  else if (/\.(js|mjs)$/.test(f)) category[f] = 'other-script'
  else category[f] = 'static-asset'
}

// dedupe identical (kind, ref) pairs, keeping the first source
const summary = {}
const dangling = []
for (const [kind, list] of Object.entries(results)) {
  // startup and html refs are per page, so the same id or file on two pages is two checks
  const key = (r) => (kind === 'startup' || kind === 'html' || kind === 'lavamoat-kch' ? `${r.ref}|${r.from.split(' ')[0]}` : r.ref)
  const uniq = new Map()
  for (const r of list) if (!uniq.has(key(r))) uniq.set(key(r), r)
  const arr = [...uniq.values()]
  summary[kind] = { checked: arr.length, resolved: arr.filter((r) => r.ok).length, dangling: arr.filter((r) => !r.ok).length }
  arr.filter((r) => !r.ok).forEach((r) => dangling.push({ kind, ...r }))
}
const out = {
  label, manifest_version: manifest.manifest_version, version: manifest.version,
  files: files.length, runtimes, summary, dangling,
  totalChecked: Object.values(summary).reduce((a, s) => a + s.checked, 0),
  totalDangling: dangling.length,
  category,
}
process.stdout.write(JSON.stringify(out, null, 2) + '\n')
