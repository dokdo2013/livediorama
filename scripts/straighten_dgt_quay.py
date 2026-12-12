#!/usr/bin/env python3
"""Busan New Port: put the DGT quay edge on the straight line the imagery shows.

    python3 scripts/straighten_dgt_quay.py

OpenStreetMap way 574764661 (natural=coastline) draws the south-east quay of Dongwon Global
Terminal with a jog inland and back out:

    128.77355,35.07037 -> 128.77296,35.07037 -> 128.77298,35.07124 -> 128.77457,35.07129

That is a 60 m step west, 96 m south-to-north, then 145 m back east, which the renderer paints as a
notch of water cut into the quay wall (seen in the 2026-12-12 operating review at
`at=128.7726,35.0768,0.55`, box (715,685)-(850,760)).

Esri World Imagery at z17 over 128.7718-128.7754, 35.0696-35.0726 was read on 2026-12-12: the
water-to-concrete edge was traced on 246 rows between 35.0690 and 35.0718 and fits one straight line,
`lon = 0.788687 * lat + 101.114159` (128.77262 at 35.0690, 128.77370 at 35.07037, 128.77443 at
35.07130, 128.77482 at 35.0718), monotone, with no recess; the only thing off the line is a barge
floating beside it. Against that line the OSM jog goes 67 m and then 128 m west, i.e. 100 m into the
water, while its two end points sit within 13 m of the imagery edge. So the jog is a mapping
artefact, not a real recess.

This replaces just those four nodes in every ring that carries them (the land polygon and the
coastline). The jog's end points are kept so the surrounding OSM nodes still match, and the two
interior nodes move onto the imagery line, on the paved side (east of it):

    128.77390,35.07037   (+16 m east of the imagery edge, 20 m north of the kept start node)
    128.77463,35.07130   (+17 m east of the imagery edge, 5 m north of the kept end node)

East of the line is the quay apron, so the drawn edge never cuts into water. Edits only the committed
map, so a fidelity change does not drag in unrelated OSM edits.
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MAP = ROOT / "public" / "scenes" / "busan-new-port" / "data" / "map-osm.json"

JOG = [[128.77355, 35.07037], [128.77296, 35.07037], [128.77298, 35.07124], [128.77457, 35.07129]]
STRAIGHT = [[128.77355, 35.07037], [128.77390, 35.07037], [128.77463, 35.07130], [128.77457, 35.07129]]
TOL = 2e-5


def straighten(pts: list[list[float]]) -> bool:
    for i in range(len(pts) - len(JOG) + 1):
        if all(abs(pts[i + k][0] - JOG[k][0]) < TOL and abs(pts[i + k][1] - JOG[k][1]) < TOL
               for k in range(len(JOG))):
            pts[i:i + len(JOG)] = [list(p) for p in STRAIGHT]
            return True
    return False


def main() -> None:
    data = json.loads(MAP.read_text(encoding="utf-8"))
    layers = data["layers"]
    changed = 0
    for name in ("landPolygons", "coastlines"):
        for item in layers.get(name, []):
            if straighten(item["pts"]):
                changed += 1
                print(f"{name}: jog replaced")
    for name in ("landPolygons",):
        for i, item in enumerate(layers.get(name, [])):
            pts = item["pts"]
            if any(abs(p[0] - 128.77296) < 1e-6 and abs(p[1] - 35.07037) < 1e-6 for p in pts):
                raise SystemExit(f"{name}[{i}] still has the jog west node")
    if changed == 0:
        raise SystemExit("no ring carried the jog (already straightened?)")
    MAP.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    print(f"{changed} ring(s) straightened")


if __name__ == "__main__":
    main()
