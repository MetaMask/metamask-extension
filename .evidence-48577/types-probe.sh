#!/usr/bin/env bash
# Does the type check reject a route entry that breaks the rule, and does a committed test catch
# the rule being removed? Run from the root of a head checkout with dependencies installed.
#
# usage: types-probe.sh <outDir>
#
# arm A  head as committed: tsc
# arm B  head + three entries that break the rule (a plain component in ROUTE_PAGES, an `mmLazy`
#        overlay with no Suspense boundary in ROOT_COMPONENTS, a lazy component wrapped in
#        `eagerRoute` in ROOT_COMPONENTS): tsc
# arm C  arm B with `RoutePages` and `RootComponents` widened to any component and `eagerRoute`
#        accepting any component, i.e. the rule removed: tsc (the committed routes.proof.ts
#        should now fail)
# arm D  head as committed: jest ui/pages/routes/lazy-route-imports.test.ts
# arm E  head + a static import of a module routes.component.tsx loads through mmLazy: same jest
# Each arm's edited lines are read back from disk after the edit and written to the summary,
# beside the text the edit was asked to write. Sources are restored with git after each arm.
set -uo pipefail
OUT=$(realpath "$1"); mkdir -p "$OUT"
F=ui/pages/routes/routes.component.tsx
S="$OUT/types-summary.txt"; : > "$S"
say() { echo "$*" | tee -a "$S"; }
restore() { git checkout -- "$F" ui/helpers/utils/mm-lazy.ts; }
trap restore EXIT
tscrun() { # $1 label
  NODE_OPTIONS='--max-old-space-size=6144' npx tsc --noEmit --pretty false > "$OUT/tsc-$1.log" 2>&1
  local code=$?
  local n; n=$(grep -cE 'error TS[0-9]+' "$OUT/tsc-$1.log")
  say "   tsc exit $code, $n errors"
  grep -E 'error TS[0-9]+' "$OUT/tsc-$1.log" | sed -E 's/^/      /' | cut -c1-230 | tee -a "$S" > /dev/null
  grep -E 'error TS[0-9]+' "$OUT/tsc-$1.log" | cut -c1-230 | head -12
}
insert_before() { # $1 pattern line, $2 text
  local ln; ln=$(grep -n -F -- "$1" "$F" | head -1 | cut -d: -f1)
  sed -i "${ln}i\\$2" "$F"
  echo "$ln"
}
say "head $(git rev-parse --short=11 HEAD)  node $(node -v)  tsc $(npx tsc -v)"
say "== arm A: head as committed"
tscrun A
say "== arm B: three entries that break the rule"
L1=$(insert_before '} as const satisfies RoutePages;' '  ProbePlainPage: (() => null) as React.FC,')
L2=$(insert_before '} as const satisfies RootComponents;' "  ProbeOverlayWithoutBoundary: mmLazy(() => import('../../components/ui/alert')),")
say "   asked: ROUTE_PAGES + \`  ProbePlainPage: (() => null) as React.FC,\`"
say "   on disk $F:$L1: $(sed -n "${L1}p" "$F")"
say "   asked: ROOT_COMPONENTS + \`  ProbeOverlayWithoutBoundary: mmLazy(() => import('../../components/ui/alert')),\`"
say "   on disk $F:$((L2)): $(sed -n "${L2}p" "$F")"
L3=$(insert_before '} as const satisfies RootComponents;' "  ProbeEagerLazy: eagerRoute(mmLazy(() => import('../../components/ui/alert')), 'probe'),")
say "   asked: ROOT_COMPONENTS + \`  ProbeEagerLazy: eagerRoute(mmLazy(() => import('../../components/ui/alert')), 'probe'),\`"
say "   on disk $F:$L3: $(sed -n "${L3}p" "$F")"
tscrun B
say "== arm C: arm B with the rule removed"
sed -i 's/^export type RoutePages = Record<string, MMLazyComponent | EagerRoute>;$/export type RoutePages = Record<string, React.ComponentType<any>>;/' "$F"
sed -i 's/^export type RootComponents = Record<string, MMLazyOverlay | EagerRoute>;$/export type RootComponents = Record<string, React.ComponentType<any>>;/' "$F"
M=ui/helpers/utils/mm-lazy.ts
perl -0pi -e 's/  component: Component &\s*\n?\s*AssertNever<Component, React\.LazyExoticComponent<AnyComponent>>,/  component: Component,/' "$M"
say "   asked: RoutePages and RootComponents = Record<string, React.ComponentType<any>>; eagerRoute(component: Component, ...)"
say "   on disk $M: $(grep -n '^  component: Component' "$M" | tr '\n' ' ')"
say "   on disk: $(grep -n '^export type RoutePages\|^export type RootComponents' "$F" | tr '\n' ' ')"
tscrun C
restore
say "== arm D: lazy-route-imports.test.ts at head as committed"
npx jest ui/pages/routes/lazy-route-imports.test.ts > "$OUT/jest-D.log" 2>&1; say "   jest exit $?  $(grep -E '^Tests:' "$OUT/jest-D.log")"
say "== arm E: head + a static import of a module routes.component.tsx loads through mmLazy"
LE=$(insert_before "import { NetworkHandler } from './network-handler';" "import '../rewards';")
say "   asked: \`import '../rewards';\` (RewardsPage is mmLazy(() => import('../rewards')))"
say "   on disk $F:$LE: $(sed -n "${LE}p" "$F")"
npx jest ui/pages/routes/lazy-route-imports.test.ts > "$OUT/jest-E.log" 2>&1; say "   jest exit $?  $(grep -E '^Tests:' "$OUT/jest-E.log")"
grep -E '^\s+(✕|●)|rewards' "$OUT/jest-E.log" | head -8 | sed -E 's/^\s*/      /' | cut -c1-200 | tee -a "$S"
restore
git status --porcelain | tee -a "$S"
