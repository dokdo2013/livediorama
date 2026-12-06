#!/usr/bin/env python3
"""Container yard seeds for the Yangshan scene, written to src/scenes/yangshan-yards.ts.

The block pattern is an engine rendering pattern, not a surveyed stack inventory. What comes from
sources is where yards are and which way their blocks run:

* Phase IV (automated, ASC blocks perpendicular to the quay): yard outline and quay edge read from
  Esri World Imagery; block axis N18E from a structure-tensor orientation of that imagery (the
  satellite stripes run N18-22E over the whole yard, the quay normal is N15.5E).
* Phases I-III (blocks parallel to the quay): only where OSM maps a yard gantry crane
  (`man_made=crane` nodes that are not on the quay, survey code "c") within 230 m, inside OSM
  harbour/industrial landuse; block axis = the quay direction fitted to the OSM quay crane nodes
  (survey code "p"), which matches the 120-126 degree stripes measured on the imagery.

Every bay must be on OSM land, outside water/rock/buildings, clear of roads, bridges and tunnels,
and behind the quay apron. Run after fetch_maritime_scene.py:

  python3 scripts/build_yangshan_yards.py
"""
import json
import math
import re
from pathlib import Path

from maritime_land import point_in_ring

ROOT = Path(__file__).resolve().parent.parent
MAP = ROOT / "public/scenes/shanghai-yangshan/data/map-osm.json"
SURVEY = ROOT / "src/scenes/crane-survey.ts"
OUT = ROOT / "src/scenes/yangshan-yards.ts"

LAT0 = 30.635
KX = 111320.0 * math.cos(math.radians(LAT0))
KY = 110540.0

PHASE4_YARD = [
    (122.0106, 30.6590), (122.0122, 30.6591), (122.0219, 30.6576), (122.0282, 30.6564),
    (122.0335, 30.6550), (122.0359, 30.6540), (122.0359, 30.6511), (122.0272, 30.6530),
    (122.0219, 30.6542), (122.0156, 30.6557), (122.0122, 30.6567), (122.0106, 30.6569),
]
PHASE4_QUAY = ((122.0100, 30.6559), (122.0336, 30.6502))
# Imagery review of the first placement: a warehouse roof OSM does not map, and a trailer park.
IMAGERY_EXCLUDE = [
    (122.0450, 30.6366, 122.0474, 30.6386),
    (122.0860, 30.6118, 122.0888, 30.6140),
]
YARD_CRANE_REACH = 230.0
PHASE4_BEARING = 18.0


def xy(p):
    return ((p[0] - 122.05) * KX, (p[1] - LAT0) * KY)


def lonlat(x, y):
    return (122.05 + x / KX, LAT0 + y / KY)


def seg_dist(px, py, a, b):
    ex, ey = b[0] - a[0], b[1] - a[1]
    l2 = ex * ex + ey * ey
    t = 0.0 if l2 == 0 else max(0.0, min(1.0, ((px - a[0]) * ex + (py - a[1]) * ey) / l2))
    return math.hypot(px - a[0] - ex * t, py - a[1] - ey * t)


def line_dist(px, py, lines):
    best = 1e9
    for pts in lines:
        for i in range(len(pts) - 1):
            best = min(best, seg_dist(px, py, pts[i], pts[i + 1]))
    return best


def main():
    data = json.loads(MAP.read_text())
    L = data["layers"]
    land = [[xy(p) for p in g["pts"]] for g in L["landPolygons"]]
    water = [[xy(p) for p in g["pts"]] for g in L.get("waterPolygons", [])]
    blocked = [[xy(p) for p in g["pts"]] for g in L["landuse"] if g.get("kind") in ("bare_rock", "scrub", "wood", "forest", "construction", "grass")]
    yards_lu = [[xy(p) for p in g["pts"]] for g in L["landuse"] if g.get("kind") in ("industrial", "harbour")]
    buildings = [[xy(p) for p in g["pts"]] for g in L["buildings"]]
    roads = [[xy(p) for p in g["pts"]] for k in ("roads", "bridges", "tunnels") for g in L.get(k, [])]
    coast = [[xy(p) for p in g["pts"]] for g in L["coastlines"]]
    survey = re.search(r'"shanghai-yangshan": (\[\[.*?\]\]),', SURVEY.read_text()).group(1)
    survey = json.loads(survey)
    yard_cranes = [xy((r[0], r[1])) for r in survey if r[2] == "c"]
    quay_cranes = [(r[0], r[1]) for r in survey if r[2] == "p"]

    def ok(x, y, apron, need_yard_crane):
        if not any(point_in_ring(x, y, r) for r in land):
            return False
        if any(point_in_ring(x, y, r) for r in water + blocked + buildings):
            return False
        if line_dist(x, y, roads) < 16:
            return False
        if line_dist(x, y, coast) < apron:
            return False
        lon, lat = lonlat(x, y)
        if any(a <= lon <= c and b <= lat <= d for a, b, c, d in IMAGERY_EXCLUDE):
            return False
        if need_yard_crane:
            if not any(point_in_ring(x, y, r) for r in yards_lu):
                return False
            if not any(math.hypot(x - cx, y - cy) < YARD_CRANE_REACH for cx, cy in yard_cranes):
                return False
        return True

    seeds = []

    # Phase IV: one seed per block, perpendicular to the quay.
    yard = [xy(p) for p in PHASE4_YARD]
    qa, qb = xy(PHASE4_QUAY[0]), xy(PHASE4_QUAY[1])
    ql = math.hypot(qb[0] - qa[0], qb[1] - qa[1])
    qu = ((qb[0] - qa[0]) / ql, (qb[1] - qa[1]) / ql)
    br = math.radians(PHASE4_BEARING)
    ax = (math.sin(br), math.cos(br))  # block axis, east/north metres
    bay, block_w, pitch = 40.0, 26.0, 44.0
    s = 40.0
    while s < ql - 20:
        ox, oy = qa[0] + qu[0] * s, qa[1] + qu[1] * s
        run = []
        for k in range(0, 700, 4):
            x, y = ox + ax[0] * k, oy + ax[1] * k
            side = all(
                point_in_ring(x + nx * block_w / 2, y + ny * block_w / 2, yard)
                and ok(x + nx * block_w / 2, y + ny * block_w / 2, 90, False)
                for nx, ny in ((ax[1], -ax[0]), (-ax[1], ax[0]))
            )
            if side and point_in_ring(x, y, yard):
                run.append(k)
            elif run:
                break
        if run and run[-1] - run[0] >= bay * 2:
            k0, k1 = run[0] + bay / 2, run[-1] - bay / 2
            cols = int((k1 - k0) // bay) + 1
            mid = (k0 + k1) / 2
            cx, cy = ox + ax[0] * mid, oy + ax[1] * mid
            seeds.append(("p4", lonlat(cx, cy), cols, 1, ax, (bay, block_w), (bay - 3, block_w)))
        s += pitch

    # Phases I-III: rows of blocks parallel to the quay, only around OSM yard gantry cranes.
    taken = []
    west = [p for p in quay_cranes if p[0] < 122.0575]
    east = [p for p in quay_cranes if p[0] >= 122.0575]
    for group in (west, east):
        others = list(taken)
        pts = [xy(p) for p in group]
        a = min(pts, key=lambda p: p[0])
        b = max(pts, key=lambda p: p[0])
        gl = math.hypot(b[0] - a[0], b[1] - a[1])
        u = ((b[0] - a[0]) / gl, (b[1] - a[1]) / gl)
        n = (-u[1], u[0])  # inland (north side of a quay running east-south-east)
        bay, block_w = 52.0, 20.0
        cols, step_s, step_d = 5, 5 * 52.0 + 26.0, 38.0
        s = 0.0
        while s < gl:
            d = 100.0
            while d < 900:
                cx = a[0] + u[0] * (s + cols * bay / 2) + n[0] * d
                cy = a[1] + u[1] * (s + cols * bay / 2) + n[1] * d
                hl = cols * bay / 2
                probes = [(cx + u[0] * t + n[0] * w, cy + u[1] * t + n[1] * w)
                          for t in (-hl, -hl / 2, 0, hl / 2, hl) for w in (-block_w / 2, block_w / 2)]
                centres = [(cx + u[0] * (k - (cols - 1) / 2) * bay, cy + u[1] * (k - (cols - 1) / 2) * bay) for k in range(cols)]
                # The two quay legs meet at a bend: a row of one leg must not overlap the other's.
                clear = all(math.hypot(x - ox, y - oy) >= 40 for x, y in centres for ox, oy in others)
                if clear and all(ok(x, y, 100, True) for x, y in probes):
                    seeds.append(("east", lonlat(cx, cy), cols, 1, u, (bay, block_w), (bay - 4, block_w)))
                    taken.extend(centres)
                d += step_d
            s += step_s

    lines = []
    for key, (lon, lat), cols, rows, axis, pitch, stack in seeds:
        # World x is east, world y is south: the seed's x axis points along `axis` (east, north).
        ang = math.atan2(-axis[1], axis[0])
        lines.append(
            f"  {{ lon: {lon:.5f}, lat: {lat:.5f}, cols: {cols}, rows: {rows}, ang: {ang:.4f}, "
            f"pitch: [{pitch[0]:.0f}, {pitch[1]:.0f}], stack: [{stack[0]:.0f}, {stack[1]:.0f}] }}, // {key}"
        )
    p4 = sum(1 for s in seeds if s[0] == "p4")
    OUT.write_text(
        "// Generated by scripts/build_yangshan_yards.py. Do not edit by hand.\n"
        "// Yard extents and block directions come from Esri imagery (Phase IV) and OSM yard gantry\n"
        "// cranes and landuse (Phases I-III); the bay pattern itself is a rendering pattern.\n"
        'import type { ContainerYardSeed } from "../types/diorama";\n\n'
        f"/** {p4} Phase IV blocks and {len(seeds) - p4} Phase I-III block rows. */\n"
        "export const YANGSHAN_YARD_SEEDS: ContainerYardSeed[] = [\n" + "\n".join(lines) + "\n];\n"
    )
    bays = sum(s[2] * s[3] for s in seeds)
    print(f"wrote {OUT.relative_to(ROOT)}: {len(seeds)} seeds ({p4} Phase IV), {bays} bays")


if __name__ == "__main__":
    main()
