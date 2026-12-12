#!/usr/bin/env python3
"""Busan New Port: put the DGT quay edge on the straight quay face the imagery shows.

    python3 scripts/straighten_dgt_quay.py

OpenStreetMap way 574764661 (natural=coastline) draws the south-east quay of Dongwon Global
Terminal with a jog inland and back out:

    128.77355,35.07037 -> 128.77296,35.07037 -> 128.77298,35.07124 -> 128.77457,35.07129 -> 128.77458,35.07150
    -> 128.77503,35.07150 -> 128.77500,35.08217

which the renderer paints as a notch of water cut into the quay wall (seen in the 2026-12-12
operating review at `at=128.7726,35.0768,0.55`, box (715,685)-(850,760)).

Esri World Imagery z18 over 128.77213-128.77761, 35.06823-35.07384 was measured on 2026-12-12. The
water-to-quay face was located row by row (scan from the water side to the first run of 25 bright
pixels, 523 rows): it is one vertical line at lon **128.77490-128.77500** from lat 35.0682 up to
35.0738, with no jog, no recess and no corner. At the nodes above that compares as:

    node 226  128.77327,35.06927   -150 m   (in the water)
    node 229  128.77355,35.07037   -123 m   (in the water)
    node 230  128.77390,35.07037    -92 m   (in the water)
    node 231  128.77463,35.07130    -29 m   (in the water)
    node 234  128.77503,35.07150     +3 m

so the whole jog sits in the water, and the shown edge is where the water is, which is why the quay
reads as a notch instead of a wall. Nodes 232-234 (128.77457,35.07129 / 128.77458,35.07150 /
128.77503,35.07150) close the jog again; the last of them is already on the face, the first two are
30 m into the water and move with it.

This replaces nodes 226-233 with the same number of points on the face, 8 m east of it (the paved
side, so the drawn quay never cuts into water), keeping node 234 and the rest of the ring untouched.
Edits only the committed map, so a fidelity change does not drag in unrelated OSM edits.
"""
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MAP = ROOT / "public" / "scenes" / "busan-new-port" / "data" / "map-osm.json"

# Measured quay face (Esri z18, 523 rows) and the 8 m paved-side offset.
FACE_LON = 128.77495
KX = 111320 * math.cos(math.radians(35.0704))
DRAWN_LON = round(FACE_LON + 8 / KX, 5)

# The jog's water-side nodes, in ring order, and where they move to on the face.
OLD = [
    [128.77327, 35.06927], [128.77340, 35.06978], [128.77354, 35.06987],
    [128.77355, 35.07037], [128.77390, 35.07037], [128.77463, 35.07130],
    [128.77457, 35.07129], [128.77458, 35.07150],
]
NEW = [
    [DRAWN_LON, 35.06927], [DRAWN_LON, 35.06978], [DRAWN_LON, 35.06987],
    [DRAWN_LON, 35.07037], [DRAWN_LON, 35.07037], [DRAWN_LON, 35.07130],
    [DRAWN_LON, 35.07129], [DRAWN_LON, 35.07150],
]
TOL = 2e-5


def straighten(pts: list[list[float]]) -> bool:
    for i in range(len(pts) - len(OLD) + 1):
        if all(abs(pts[i + k][0] - OLD[k][0]) < TOL and abs(pts[i + k][1] - OLD[k][1]) < TOL
               for k in range(len(OLD))):
            pts[i:i + len(OLD)] = [list(p) for p in NEW]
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
                print(f"{name}: jog replaced with the face line")
    if changed == 0:
        raise SystemExit("no ring carried the jog (already straightened?)")
    MAP.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    print(f"{changed} ring(s) straightened (drawn edge lon {DRAWN_LON})")


if __name__ == "__main__":
    main()
