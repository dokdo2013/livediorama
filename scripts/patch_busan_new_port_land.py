#!/usr/bin/env python3
"""Busan New Port: reclaimed land OSM maps outside the coastline, and lights left inland by it.

    python3 scripts/patch_busan_new_port_land.py

OpenStreetMap draws the new reclamation west of Dongwon Global Terminal only as
`landuse=construction` areas named 매립지 (w1184916604, w1184916605); the `natural=coastline`
still runs along the old shore, so the compiled map showed open sea there. Esri World Imagery
(2026-12-07 read, docs/fidelity/busan-new-port.md) shows both areas 80-88% filled ground behind
dikes. This adds the two rings as land polygons (kind "reclaimed") and drops sea marks that the
reclamation left more than 150 m inside the land (the old green light at 128.7678, 35.0776 now
stands in the middle of the DGT yard).

It also adds the OSM buildings of the back land (Yongwon and Ungdong apartments, the east
industrial estate, Gadeokdo villages) that the compiler's 70 m size filter dropped: footprints of
at least 25 m, outside the container terminals (their yards are generated, and a new obstacle there
would move the stacks). Buildings already in the map are kept as they are.

Edits only the committed map, so a fidelity change does not drag in unrelated OSM edits. Re-running
replaces the same rings instead of adding them twice.
"""
import json
import math
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MAP = ROOT / "public" / "scenes" / "busan-new-port" / "data" / "map-osm.json"
RECLAMATION_WAYS = ("1184916604", "1184916605")
INLAND_LIMIT_M = 150.0
OVERPASS = (
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    "https://overpass-api.de/api/interpreter",
)
BUILDING_BOX = (34.992, 128.74, 35.105, 128.89)
MIN_BUILDING_DEG = 0.00025
# Dongwon Global Terminal (OSM w864163962, as in src/scenes/crane-terminals.ts).
DGT_RING = [[128.75158, 35.08223], [128.76663, 35.06684], [128.76921, 35.06522], [128.77062, 35.06442],
            [128.77288, 35.065], [128.77914, 35.0822], [128.77911, 35.08297], [128.76475, 35.0953],
            [128.75561, 35.09422]]
UA = "LiveDiorama/0.3 (https://diorama24.live; open-source)"


def fetch_way(way_id: str) -> list[list[float]]:
    url = f"https://api.openstreetmap.org/api/0.6/way/{way_id}/full"
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=45) as resp:
        root = ET.fromstring(resp.read())
    nodes = {
        n.attrib["id"]: [round(float(n.attrib["lon"]), 5), round(float(n.attrib["lat"]), 5)]
        for n in root.iter("node")
    }
    way = next(w for w in root.iter("way") if w.attrib["id"] == way_id)
    pts = [nodes[nd.attrib["ref"]] for nd in way.iter("nd")]
    if len(pts) > 1 and pts[0] == pts[-1]:
        pts = pts[:-1]
    return pts


def fetch_buildings() -> list[dict]:
    s, w, n, e = BUILDING_BOX
    q = f'[out:json][timeout:80];way["building"]({s},{w},{n},{e});out tags geom;'
    body = urllib.parse.urlencode({"data": q}).encode()
    last = None
    for url in OVERPASS:
        try:
            req = urllib.request.Request(url, data=body, headers={"User-Agent": UA, "Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=100) as resp:
                return json.loads(resp.read())["elements"]
        except Exception as exc:  # noqa: BLE001 - try the next mirror
            last = exc
    raise SystemExit(f"Overpass failed: {last}")


def building_entry(el: dict) -> dict | None:
    tags = el.get("tags", {})
    if tags.get("building") in (None, "no", "ruins", "roof"):
        return None
    pts = [[round(p["lon"], 5), round(p["lat"], 5)] for p in el.get("geometry", [])]
    if len(pts) < 4 or pts[0] != pts[-1]:
        return None
    lons = [p[0] for p in pts]
    lats = [p[1] for p in pts]
    if max(max(lons) - min(lons), max(lats) - min(lats)) < MIN_BUILDING_DEG:
        return None
    b = {
        "pts": pts,
        "kind": tags["building"],
        "name": tags.get("name:en") or tags.get("name") or "",
        "nameKo": tags.get("name:ko") or tags.get("name") or "",
        "osm": f"w{el['id']}",
    }
    raw_h = tags.get("height", "").replace("m", "").strip()
    if raw_h:
        try:
            hv = round(float(raw_h.split()[0]), 1)
            if 2 <= hv <= 400:
                b["height"] = hv
        except ValueError:
            pass
    raw_lvl = tags.get("building:levels", "").strip()
    if raw_lvl:
        try:
            lv = round(float(raw_lvl.split(";")[0]), 1)
            if 1 <= lv <= 120:
                b["levels"] = lv
        except ValueError:
            pass
    return b


def centroid(pts) -> tuple[float, float]:
    ring = pts[:-1] if pts[0] == pts[-1] else pts
    return sum(p[0] for p in ring) / len(ring), sum(p[1] for p in ring) / len(ring)


def inside(pt, ring) -> bool:
    x, y = pt
    c = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i]
        xj, yj = ring[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            c = not c
        j = i
    return c


def edge_distance_m(pt, rings) -> float:
    kx = 111320 * math.cos(math.radians(pt[1]))
    ky = 110574
    best = float("inf")
    for r in rings:
        for i in range(len(r)):
            a, b = r[i], r[(i + 1) % len(r)]
            ax, ay = (a[0] - pt[0]) * kx, (a[1] - pt[1]) * ky
            bx, by = (b[0] - pt[0]) * kx, (b[1] - pt[1]) * ky
            dx, dy = bx - ax, by - ay
            den = dx * dx + dy * dy
            t = 0.0 if den == 0 else max(0.0, min(1.0, -(ax * dx + ay * dy) / den))
            best = min(best, math.hypot(ax + t * dx, ay + t * dy))
    return best


def main() -> None:
    data = json.loads(MAP.read_text(encoding="utf-8"))
    layers = data["layers"]
    tags = {f"w{w}" for w in RECLAMATION_WAYS}
    land = [p for p in layers["landPolygons"] if p.get("osm") not in tags]
    landuse = [p for p in layers["landuse"] if p.get("osm") not in tags]
    for wid in RECLAMATION_WAYS:
        pts = fetch_way(wid)
        land.append({"pts": pts, "kind": "reclaimed", "osm": f"w{wid}"})
        # Dredged fill reads grey-tan on the imagery, not the green-beige of the old shore.
        landuse.append({"pts": pts, "kind": "construction", "osm": f"w{wid}"})
        print(f"w{wid}: {len(pts)} points")
        time.sleep(0.4)
    layers["landPolygons"] = land
    layers["landuse"] = landuse

    land_rings = [p["pts"] for p in land]
    water_rings = [p["pts"] for p in layers["waterPolygons"]]
    kept = []
    for sm in layers["seamarks"]:
        pt = sm["pt"]
        on_land = any(inside(pt, r) for r in land_rings) and not any(inside(pt, r) for r in water_rings)
        if on_land and edge_distance_m(pt, land_rings + water_rings) > INLAND_LIMIT_M:
            print(f"dropped inland {sm['kind']} {sm.get('color', '')} at {pt}")
            continue
        kept.append(sm)
    layers["seamarks"] = kept

    # Back-land buildings.
    terminals = [p["pts"] for p in layers["landuse"] if p["kind"] in ("harbour", "port")] + [DGT_RING]
    old = [b for b in layers["buildings"] if not str(b.get("osm", "")).startswith("w")]
    have = [centroid(b["pts"]) for b in old]
    added = []
    for el in fetch_buildings():
        b = building_entry(el)
        if b is None:
            continue
        c = centroid(b["pts"])
        if any(inside(c, r) for r in terminals):
            continue
        if not any(inside(c, r) for r in land_rings):
            continue
        if any(abs(c[0] - h[0]) < 0.00006 and abs(c[1] - h[1]) < 0.00005 for h in have):
            continue
        added.append(b)
    added.sort(key=lambda b: b["osm"])
    layers["buildings"] = old + added
    print(f"buildings: {len(old)} kept, {len(added)} added")
    MAP.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    main()
