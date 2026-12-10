#!/usr/bin/env python3
"""Which emitted chunks hold each lazy component's implementation file, in one build.

usage: placement.py <dist/chrome> <report.html> <lazy-targets.json> <label> > placement-<label>.json

<report.html> is webpack-bundle-analyzer's static report (`--bundleAnalyzer`). A chunk is
initial for a page when it is one of that page's <script> tags (home.html, popup.html); any other
chunk holding the file is async. Each component is located by its implementation file from
lazy-targets.json, as a module or as a module concatenated into another.
"""
import json
import re
import sys
from pathlib import Path

dist, report, targets_path, label = Path(sys.argv[1]), sys.argv[2], sys.argv[3], sys.argv[4]
html = open(report).read()
m = re.search(r"window\.chartData\s*=\s*(\[.*?\]);\s*\n", html, re.S) or re.search(r"window\.chartData\s*=\s*(\[.*?\]);", html, re.S)
chart = json.loads(m.group(1))
src_re = re.compile(r"""<script\b[^>]*\bsrc=["']?([^"' >]+)""", re.I)
initial = {p: {s.lstrip("./") for s in src_re.findall((dist / p).read_text())} for p in ["home.html", "popup.html"]}


def norm(p):
    p = re.sub(r"^\./", "", p or "")
    return re.sub(r" \+ \d+ modules?( \(concatenated\))?$", "", p)


holders = {}  # file -> set of chunk files


def walk(node, chunk):
    for key in ("path", "label"):
        v = node.get(key)
        if v:
            holders.setdefault(norm(v), set()).add(chunk)
    for g in node.get("groups") or []:
        walk(g, chunk)


for asset in chart:
    chunk = asset["label"].split("/", 1)[-1]
    for g in asset.get("groups") or []:
        walk(g, chunk)

targets = json.load(open(targets_path))["rows"]
rows = []
for t in targets:
    chunks = sorted(holders.get(t["impl"], set()))
    per_page = {}
    for page, init in initial.items():
        per_page[page] = {"initial": sorted(c for c in chunks if c in init), "async": sorted(c for c in chunks if c not in init and c.endswith(".js"))}
    if not chunks:
        place = "absent"
    elif any(per_page[p]["initial"] for p in per_page):
        place = "split" if any(per_page[p]["async"] for p in per_page) else "initial"
    else:
        place = "async"
    rows.append({**t, "chunks": chunks, "pages": per_page, "placement": place})
json.dump({"label": label, "initial_scripts": {p: sorted(s) for p, s in initial.items()}, "rows": rows}, sys.stdout, indent=2)
