#!/usr/bin/env python3
"""Add warehouse footprints read from imagery where OSM has no building.

The Ungdong logistics district behind DGT (Busan New Port) has about 28 large warehouses in Esri
World Imagery but only a handful are mapped in OSM, so the default view shows empty blocks there.
Each box below is an axis-aligned roof outline read from Esri World Imagery exports
(128.768-128.792 x 35.0813-35.0967 at 1400x900 and 128.758-128.792 x 35.0813-35.1000 at 1983x1092,
2026-12-13), checked against the map's own buildings and roads on an overlay. Positions are
illustrative to about 10-25 m; heights come from the renderer's default for `industrial`.
A box that overlaps an existing building or is crossed by a mapped road is skipped.
Usage: python scripts/add_imagery_buildings.py busan-new-port
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = "esri-imagery-2026-12-13"
BOXES = {
    "busan-new-port": [
        # (west, south, east, north)
        (128.774426, 35.094535, 128.775163, 35.096747), (128.7758, 35.0956, 128.778577, 35.096371),
        (128.7758, 35.09452, 128.778577, 35.095343), (128.773225, 35.094535, 128.774168, 35.096747),
        (128.770143, 35.09452, 128.772714, 35.095257), (128.770829, 35.0932, 128.771943, 35.093971),
        (128.772029, 35.092686, 128.773914, 35.093971), (128.770057, 35.090114, 128.774086, 35.091143),
        (128.772971, 35.089257, 128.774086, 35.090029), (128.772114, 35.088229, 128.774086, 35.089086),
        (128.770057, 35.091743, 128.770829, 35.093971), (128.770057, 35.088143, 128.771943, 35.089),
        (128.7746, 35.086137, 128.776623, 35.086771), (128.774771, 35.084971, 128.776623, 35.085743),
        (128.767602, 35.094535, 128.769642, 35.095101), (128.76719, 35.093198, 128.769693, 35.093798),
        (128.76731, 35.092135, 128.769693, 35.092649), (128.767482, 35.089168, 128.769008, 35.089768),
        (128.767482, 35.087728, 128.769728, 35.088362), (128.767687, 35.085653, 128.769042, 35.086819),
        (128.770657, 35.085057, 128.77208, 35.086343), (128.772149, 35.085091, 128.774086, 35.085949),
        (128.767482, 35.084196, 128.769728, 35.085036), (128.770143, 35.083686, 128.77208, 35.085023),
        (128.772731, 35.083549, 128.773794, 35.084766), (128.778423, 35.089, 128.780343, 35.089771),
    ],
}


def inside(p, ring):
    x, y = p
    c = False
    for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1]):
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            c = not c
    return c


def main():
    sid = sys.argv[1]
    path = ROOT / "public" / "scenes" / sid / "data" / "map-osm.json"
    data = json.loads(path.read_text())
    L = data["layers"]
    L["buildings"] = [b for b in L["buildings"] if b.get("src") != SRC]
    existing = [b["pts"] for b in L["buildings"]]
    roads = [r["pts"] for r in L["roads"] + L.get("minorRoads", [])]
    added, skipped = 0, []
    for i, (w, s, e, n) in enumerate(BOXES[sid]):
        ring = [[w, n], [e, n], [e, s], [w, s]]
        # Inset by ~4 m so a road on the plot edge does not veto the roof.
        iw, ie, is_, in_ = w + 4.4e-5, e - 4.4e-5, s + 3.6e-5, n - 3.6e-5
        inner = [[iw, in_], [ie, in_], [ie, is_], [iw, is_]]
        grid = [(iw + (ie - iw) * a / 6, is_ + (in_ - is_) * b / 6) for a in range(7) for b in range(7)]
        if any(any(inside(p, r) for p in grid) or any(inside(tuple(q), inner) for q in r) for r in existing):
            skipped.append((i, "building"))
            continue
        hit = False
        for r in roads:
            for (x1, y1), (x2, y2) in zip(r, r[1:]):
                for t in range(11):
                    if inside((x1 + (x2 - x1) * t / 10, y1 + (y2 - y1) * t / 10), inner):
                        hit = True
                        break
                if hit:
                    break
            if hit:
                break
        if hit:
            skipped.append((i, "road"))
            continue
        L["buildings"].append({"pts": ring + [ring[0]], "kind": "industrial", "name": "", "nameKo": "", "src": SRC})
        added += 1
    path.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False))
    print(json.dumps({"added": added, "skipped": skipped}))


if __name__ == "__main__":
    main()
