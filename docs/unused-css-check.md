# Unused CSS check (PurgeCSS)

`yarn unused-css:check` reports CSS selectors that are not referenced anywhere
in the source tree. It runs in CI as part of the **Repository health checks**
job and gates on the diff against a committed baseline in
`scripts/unused-css-baseline.jsonc`, so CI only fails on **new** unused CSS.

Knip covers unused files, exports and dependencies; it cannot see unused CSS
selectors. This check closes that gap for the hand-written SCSS under `ui/`.

## How it works

1. `ui/css/index.scss` — the single stylesheet every extension page loads —
   is compiled with the same sass options the webpack build uses
   (`sass-embedded`, the `ui/css` and `node_modules` load paths).
2. The compiled CSS is analyzed with
   [PurgeCSS](https://purgecss.com/) in **report-only mode** using the
   `rejected` option. **No CSS is modified or stripped** by this tool; the
   stylesheet the extension ships is untouched.
3. PurgeCSS `content` covers every place a class name can be referenced:
   `ui/**/*.{js,jsx,ts,tsx,mdx}`, `app/**/*.{js,jsx,ts,tsx,html}`,
   `shared/**/*.{js,ts}`, `.storybook/**/*.{js,jsx,ts,tsx,css,mdx}` and
   `test/**/*.{js,jsx,ts,tsx}` (excluding `__snapshots__`). Including tests
   and storybook is intentional: a selector used only by a test or a story
   must not be deleted.
4. Rules whose compiled source is in `node_modules` (bundled third-party CSS
   such as Font Awesome, react-tippy, design tokens) are excluded — they are
   not maintained in this repository.
5. Every rejected selector is mapped back to its source `.scss` file and line
   through the sass source map, so the report and the baseline name the file
   that owns the rule.

## False-positive protection (safelisting)

A selector is only reported when it cannot be produced dynamically. Three
layers of protection:

1. **PurgeCSS safelist** (`PURGECSS_SAFELIST` in `scripts/unused-css.ts`) for
   classes injected at runtime by libraries or external markup:
   - `^Mui` — @material-ui applies global `Mui*` classes to its components.
   - `^tippy` — react-tippy adds `tippy-*` classes to its tooltips.
   - `-enter`/`-exit`/`-appear` (+ `-active`/`-done`/`-to` suffixes) —
     react-transition-group derives transition-state classes at runtime.
   - `#sentry-feedback` — the DOM id of Sentry's injected feedback dialog.

   To extend it, add a regex (or string) to `PURGECSS_SAFELIST.standard` in
   `scripts/unused-css.ts` and keep the entry documented with a comment.

2. **Dynamic-fragment heuristics** (`extractDynamicFragments` in
   `scripts/unused-css-lib.ts`): template literals and string concatenations
   inside classname contexts (`className={...}`, `classList.add(...)`,
   `classnames()`/`clsx()`/`cx(...)` calls), plus any template literal that
   contains BEM-ish static segments (`__`/`--`). A selector whose class token
   starts/ends with such a fragment — or contains a BEM-ish one — is skipped.
   Simple string constants used as classname bases (e.g. the Box component's
   `BASE_CLASS_NAME`) are resolved so `` `${BASE_CLASS}--active` `` style
   builders are recognized, and their fully-resolved values are fed back to
   PurgeCSS as raw content.
3. **Repo-wide token scan**: if any class/id token of a candidate selector
   appears anywhere in the repository (including `development/`, `docs/` and
   fixtures), it is skipped. This is a deletion safety net.

Sass-generated selectors are handled structurally: candidates whose source
line is built by a loop/interpolation (`#{...}`) or that map back to a
`%placeholder` merged through `@extend` are skipped. This intentionally
excludes the Box/Text/Chip/typography-style utility generators whose output
is composed from component props at runtime — pruning those means editing the
generator's Sass maps, not deleting individual rules.

## Baseline

`scripts/unused-css-baseline.jsonc` lists every currently-unused selector as
`"<selector> | <source file>"`, sorted for stable diffs. It doubles as the
cleanup queue:

- **`yarn unused-css:check`** — CI mode. Fails when a selector is reported
  that is not in the baseline (new unused CSS — delete it or safelist it) and
  when a baselined selector is no longer reported (the baseline must be
  shrunk).
- **`yarn unused-css:update`** — regenerates the baseline. Refuses to grow it
  unless `--allow-grow` is passed, so a routine update cannot silently
  whitelist new dead code.
- **`yarn unused-css:report`** — prints the full report: confident candidates
  with `file:line`, top offenders by file and skip-reason counts.
- **`yarn unused-css:prune`** — deletes the confidently-unused rules from the
  source `.scss` files (see below), then regenerates the baseline.

## Pruning

`yarn unused-css:prune` removes the rules behind the confidently-unused
selectors:

- A source block is only deleted when **every** compiled rule it produces is
  unused (no partial rule deletion; rules mixing used and unused selectors are
  left for a manual pass).
- Nodes are skipped when they contain `#{...}` interpolation, extend or are
  extended by other rules, contain `@keyframes`/`@font-face`/`@at-root`, call
  a mixin whose body emits CSS rules, declare a custom property that is still
  referenced, or contain any kept selector.
- After editing, the stylesheet is recompiled and the result is verified:
  every previously kept selector must still exist. Files that end up with no
  rules are deleted together with the `@import`/`@use`/`@forward` lines that
  pull them in (cascading through barrels).

Deleted selectors disappear from the report, and the baseline shrinks
automatically at the end of a successful prune.

## Commands

```sh
yarn unused-css:check    # CI gate (also runs locally)
yarn unused-css:update   # regenerate scripts/unused-css-baseline.jsonc
yarn unused-css:report   # full detailed report
yarn unused-css:prune    # delete confidently-unused rules from .scss sources
```
