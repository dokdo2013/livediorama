#!/usr/bin/env python3
"""Give warehouse roofs their imagery colour where OSM has none.

Every industrial roof in a scene is drawn in the same regional tone, so a logistics district reads
as "identical beige boxes" (Busan New Port review 2026-12-13). This samples an Esri World Imagery
export (north-up, plate carree, extent given on the command line) inside each industrial building
footprint, takes the median colour of the inner 60 % of the outline, softens it toward the scene's
neutral grey (35 %) and clamps its lightness so a bright solar or white roof does not glare, and
writes it as `roofColour`. Buildings that already carry a roof colour are left alone.

Usage:
  python scripts/add_roof_colours.py busan-new-port --image wide.jpg \
      --extent 128.758,35.08128128376918,128.792,35.10000443051653
"""
import argparse
import colorsys
import json
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
KINDS = {"industrial", "warehouse", "yes", "roof", "commercial", "retail"}
NEUTRAL = np.array([150, 150, 146], dtype=float)


def inside(x, y, ring):
    c = False
    for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1]):
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            c = not c
    return c


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("scene")
    ap.add_argument("--image", required=True)
    ap.add_argument("--extent", required=True, help="xmin,ymin,xmax,ymax in degrees")
    args = ap.parse_args()
    xmin, ymin, xmax, ymax = map(float, args.extent.split(","))
    img = np.asarray(Image.open(args.image).convert("RGB")).astype(float)
    H, W = img.shape[:2]
    path = ROOT / "public" / "scenes" / args.scene / "data" / "map-osm.json"
    data = json.loads(path.read_text())
    done = 0
    for b in data["layers"]["buildings"]:
        if b.get("roofColour") or b.get("kind") not in KINDS:
            continue
        ring = [tuple(p) for p in b["pts"]]
        if ring[0] == ring[-1]:
            ring = ring[:-1]
        cx = sum(p[0] for p in ring) / len(ring)
        cy = sum(p[1] for p in ring) / len(ring)
        if not (xmin < cx < xmax and ymin < cy < ymax):
            continue
        # Inner 60 % of the outline, so walls, shadows and the street are not sampled.
        inner = [(cx + (x - cx) * 0.6, cy + (y - cy) * 0.6) for x, y in ring]
        lo = [min(p[0] for p in inner), min(p[1] for p in inner)]
        hi = [max(p[0] for p in inner), max(p[1] for p in inner)]
        px = []
        for i in range(12):
            for j in range(12):
                x = lo[0] + (hi[0] - lo[0]) * (i + 0.5) / 12
                y = lo[1] + (hi[1] - lo[1]) * (j + 0.5) / 12
                if not inside(x, y, inner):
                    continue
                c = int((x - xmin) / (xmax - xmin) * W)
                r = int((ymax - y) / (ymax - ymin) * H)
                if 0 <= c < W and 0 <= r < H:
                    px.append(img[r, c])
        if len(px) < 8:
            continue
        rgb = np.median(np.array(px), axis=0)
        rgb = rgb * 0.65 + NEUTRAL * 0.35
        h, l, s = colorsys.rgb_to_hls(*(rgb / 255))
        l = min(max(l, 0.42), 0.78)
        s = min(s, 0.32)
        out = np.array(colorsys.hls_to_rgb(h, l, s)) * 255
        b["roofColour"] = "#%02X%02X%02X" % tuple(int(round(v)) for v in out)
        done += 1
    path.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False))
    print(json.dumps({"roofColour": done}))


if __name__ == "__main__":
    main()
