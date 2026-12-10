#!/usr/bin/env python3
"""Compare placement-<base>.json and placement-<head>.json: where each lazy component's
implementation file sits in each build. usage: placement-summary.py <base.json> <head.json> <base sha> <head sha>
"""
import json
import sys
from collections import Counter, defaultdict

base, head = json.load(open(sys.argv[1])), json.load(open(sys.argv[2]))
bsha, hsha = sys.argv[3], sys.argv[4]
B = {(r["file"], r["name"]): r for r in base["rows"]}
lines = [
    f"base = merge base {bsha}   head = PR head {hsha}",
    "yarn webpack --mode production --no-cache --browser chrome --bundleAnalyzer  (main build, LavaMoat on)",
    "initial = a <script> tag of home.html or popup.html; async = any other chunk",
]
for group, title in (("lazy_on_base", "components loaded through mmLazy on base"), ("moved_by_pr", "components the PR moves to mmLazy / mmLazyOverlay")):
    rows = [r for r in head["rows"] if r["group"] == group]
    trans = Counter(f"{B[(r['file'], r['name'])]['placement']} -> {r['placement']}" for r in rows)
    lines.append(f"== {title}: {len(rows)}")
    for t, n in trans.most_common():
        lines.append(f"   {n:3d}  {t}")
    if group == "moved_by_pr":
        lines.append(f"   {'component':38s} {'loaded through':15s} base     head   head chunk")
        owner = defaultdict(list)
        for r in rows:
            for c in r["chunks"]:
                owner[c].append(r["name"])
        for r in rows:
            b = B[(r["file"], r["name"])]
            own = ",".join(c.split(".")[0] for c in r["chunks"])
            lines.append(f"   {r['name'][:38]:38s} {r['via']:15s} {b['placement']:8s} {r['placement']:6s} {own}")
        shared = {c: n for c, n in owner.items() if len(n) > 1}
        lines.append(f"   head chunks holding a moved component: {len(owner)}; holding two or more: {len(shared)}")
        for c, n in shared.items():
            lines.append(f"      {c.split('.')[0]}: {', '.join(n)}")
    else:
        off = [r for r in rows if not (B[(r['file'], r['name'])]["placement"] == "async" and r["placement"] == "async")]
        for r in off:
            lines.append(f"   ! {r['name']}: base {B[(r['file'], r['name'])]['placement']}  head {r['placement']}  ({r['impl']})")
print("\n".join(lines))
