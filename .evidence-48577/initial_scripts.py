#!/usr/bin/env python3
"""List the <script> tags of each UI page in a built dist dir, with raw and gzip bytes.

usage: initial_scripts.py <dist/chrome dir> <label> > out.json
gzip bytes are zlib level 9 (gzip -9), deterministic, mtime 0.
"""
import gzip
import json
import re
import sys
from pathlib import Path

dist = Path(sys.argv[1])
label = sys.argv[2]
pages = ["home.html", "popup.html"]
out = {"label": label, "dist": str(dist), "pages": {}}
tag_re = re.compile(r"<script\b([^>]*)>", re.I)
src_re = re.compile(r"""\bsrc=["']?([^"' >]+)""", re.I)

for page in pages:
    html = (dist / page).read_text()
    scripts = []
    for m in tag_re.finditer(html):
        attrs = m.group(1)
        s = src_re.search(attrs)
        if not s:
            scripts.append({"src": None, "inline": True, "attrs": attrs.strip()})
            continue
        src = s.group(1).lstrip("./")
        f = dist / src
        data = f.read_bytes()
        scripts.append(
            {
                "src": src,
                "attrs": attrs.strip(),
                "bytes": len(data),
                "gzip": len(gzip.compress(data, compresslevel=9, mtime=0)),
            }
        )
    files = [x for x in scripts if x.get("src")]
    out["pages"][page] = {
        "scripts": scripts,
        "total_bytes": sum(x["bytes"] for x in files),
        "total_gzip": sum(x["gzip"] for x in files),
    }
json.dump(out, sys.stdout, indent=2)
