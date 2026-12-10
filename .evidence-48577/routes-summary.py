#!/usr/bin/env python3
"""Tabulate routes-check.cjs results and check-refs.mjs results for base, head and control.

usage: routes-summary.py <routes dir> <refs dir> <base sha> <head sha>
"""
import json
import sys
from pathlib import Path

rdir, fdir, bsha, hsha = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3], sys.argv[4]
runs = {k: json.loads((rdir / f"{k}.json").read_text()) for k in ("base", "head", "control-head") if (rdir / f"{k}.json").exists()}
print(f"base = merge base {bsha}   head = PR head {hsha}   control = head build with one async chunk deleted")
print("Chromium (Playwright), fresh profile: import the test wallet, then open each page by URL hash")
print()
print("references checked / missing, per build (manifest, HTML tags, chunk maps, chunk loads, LavaMoat chunk ids)")
for k in ("base", "head", "control-head"):
    p = fdir / f"refs-{k}.json"
    if p.exists():
        d = json.loads(p.read_text())
        kinds = "  ".join(f"{kk} {v['checked']}/{v['dangling']}" for kk, v in d["summary"].items())
        print(f"   {k:13s} {d['totalChecked']:5d} / {d['totalDangling']}    {kinds}")
print()
names = []
for r in runs.values():
    for s in r["steps"]:
        if s["step"] not in names:
            names.append(s["step"])
hdr = f"{'step':46s}" + "".join(f"{k:>24s}" for k in runs)
print(hdr)
print(f"{'':46s}" + "".join(f"{'chunks new err screen':>24s}" for _ in runs))
for n in names:
    row = f"{n.replace('route-', '')[:46]:46s}"
    for k, r in runs.items():
        s = next((x for x in r["steps"] if x["step"] == n), None)
        if not s:
            row += f"{'-':>24s}"
            continue
        errs = len(s["failed_loads"]) + len(s["chunk_load_errors"]) + len(s["page_errors"])
        new = len(s["new_chunk_ids_fetched"]) if s.get("new_chunk_ids_fetched") is not None else "-"
        scr = "ERROR" if s["error_screen"] else ("ok" if not s.get("action_error") else "act-err")
        cp = s.get("contacts_page")
        if cp is not None and not cp["page_visible"]:
            scr = "hidden"
        if s.get("overlay_visible") is False:
            scr = "hidden"
        row += f"{len(s['async_chunks_fetched']):>9d}{str(new):>4s}{errs:>4d}{scr:>7s}"
    print(row)
print()
for k, r in runs.items():
    sm = r["summary"]
    print(f"{k:13s} reached home: {sm['reached_home']}  steps {sm['steps']}  failed loads {sm['failed_loads']}  ChunkLoadError {sm['chunk_load_errors']}  page errors {sm['page_errors']}  error screens: {', '.join(sm['error_screens']) or 'none'}" + (f"  harness error: {r['harness_error'][:120]}" if r.get("harness_error") else ""))
