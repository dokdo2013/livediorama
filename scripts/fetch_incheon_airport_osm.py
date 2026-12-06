#!/usr/bin/env python3
"""Compile high-precision OpenStreetMap runways, taxiways, aprons, terminal buildings,
and coastlines for LiveDiorama Scene 5: Incheon International Airport (RKSI / ICN)."""
import json
import math
import time
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

# Incheon International Airport (T1, Concourse, T2, 4 parallel runways 15/33 & 16/34)
S, W, N, E = 37.434, 126.404, 37.492, 126.482
TILES_X, TILES_Y = 2, 2
UA = "LiveDiorama/0.5 (https://diorama24.live; open-source)"

nodes = {}
ways = {}

for iy in range(TILES_Y):
    for ix in range(TILES_X):
        w0 = W + (E - W) * ix / TILES_X
        w1 = W + (E - W) * (ix + 1) / TILES_X
        s0 = S + (N - S) * iy / TILES_Y
        s1 = S + (N - S) * (iy + 1) / TILES_Y
        url = f"https://api.openstreetmap.org/api/0.6/map?bbox={w0:.5f},{s0:.5f},{w1:.5f},{s1:.5f}"
        print(f"Fetching Incheon Airport tile ({ix+1}/{TILES_X}, {iy+1}/{TILES_Y})...")
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=50) as resp:
            root = ET.fromstring(resp.read())
        for el in root:
            if el.tag == "node":
                nid = el.attrib["id"]
                ntags = {c.attrib["k"]: c.attrib["v"] for c in el if c.tag == "tag"}
                nodes[nid] = (round(float(el.attrib["lon"]), 5), round(float(el.attrib["lat"]), 5), ntags)
            elif el.tag == "way":
                wid = el.attrib["id"]
                if wid in ways:
                    continue
                nds = [c.attrib["ref"] for c in el if c.tag == "nd"]
                wtags = {c.attrib["k"]: c.attrib["v"] for c in el if c.tag == "tag"}
                ways[wid] = (nds, wtags)
        time.sleep(0.4)


def dp_simplify(pts, eps=0.00003):
    if len(pts) <= 3:
        return pts
    closed = pts[0] == pts[-1]
    work = pts[:-1] if closed else pts

    def perp(p, a, b):
        dx, dy = b[0] - a[0], b[1] - a[1]
        if dx == 0 and dy == 0:
            return math.hypot(p[0] - a[0], p[1] - a[1])
        t = max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)))
        return math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy))

    def rec(arr):
        if len(arr) <= 2:
            return arr
        md, idx = -1.0, 0
        for i in range(1, len(arr) - 1):
            d = perp(arr[i], arr[0], arr[-1])
            if d > md:
                md, idx = d, i
        if md > eps:
            return rec(arr[: idx + 1])[:-1] + rec(arr[idx:])
        return [arr[0], arr[-1]]

    if closed:
        far_i = max(range(1, len(work)), key=lambda i: math.hypot(work[i][0] - work[0][0], work[i][1] - work[0][1]))
        out = rec(work[: far_i + 1])[:-1] + rec(work[far_i:] + [work[0]])
        return out if len(out) >= 4 else pts
    return rec(work)


def resolve_pts(nds, eps=0.00003):
    pts = [list(nodes[n][:2]) for n in nds if n in nodes]
    if len(pts) < 2:
        return []
    return dp_simplify(pts, eps) if eps > 0 else pts


layers = {
    "runways": [],
    "taxiways": [],
    "aprons": [],
    "roads": [],
    "parks": [],
    "buildings": [],
    "gates": [],
}

for nid, (lon, lat, tags) in nodes.items():
    if not tags:
        continue
    if tags.get("aeroway") == "gate":
        layers["gates"].append({"pt": [lon, lat], "ref": tags.get("ref") or ""})

for wid, (nds, tags) in ways.items():
    if not tags:
        continue
    aw = tags.get("aeroway")
    if aw == "runway":
        pts = resolve_pts(nds, eps=0.00002)
        if pts:
            layers["runways"].append({
                "pts": pts,
                "closed": pts[0] == pts[-1],
                "ref": tags.get("ref") or "",
                "width": float(tags.get("width", "60").replace("m", "").strip() or 60)
                if tags.get("width", "60").replace("m", "").replace(".", "").strip().isdigit()
                else 60.0,
            })
        continue
    if aw == "taxiway":
        pts = resolve_pts(nds, eps=0.000025)
        if pts:
            layers["taxiways"].append({"pts": pts, "ref": tags.get("ref") or ""})
        continue
    if aw == "apron":
        pts = resolve_pts(nds, eps=0.000035)
        if len(pts) >= 4 and pts[0] == pts[-1]:
            layers["aprons"].append({"pts": pts, "closed": True, "name": tags.get("name") or ""})
        continue
    if tags.get("highway") in ("motorway", "trunk", "primary", "secondary"):
        pts = resolve_pts(nds, eps=0.00004)
        if pts:
            layers["roads"].append({"pts": pts, "kind": tags["highway"]})
        continue
    if tags.get("leisure") == "park" or tags.get("landuse") in ("grass", "forest", "meadow"):
        pts = resolve_pts(nds, eps=0.00005)
        if len(pts) >= 4 and pts[0] == pts[-1]:
            lons = [p[0] for p in pts]
            lats = [p[1] for p in pts]
            if max(max(lons) - min(lons), max(lats) - min(lats)) >= 0.0012:
                layers["parks"].append({"pts": pts, "closed": True, "kind": tags.get("leisure") or tags.get("landuse")})
        continue
    if (tags.get("building") and tags.get("building") != "no") or aw in ("terminal", "hangar", "tower"):
        pts = resolve_pts(nds, eps=0.000025)
        if len(pts) >= 4 and pts[0] == pts[-1]:
            lons = [p[0] for p in pts]
            lats = [p[1] for p in pts]
            if max(max(lons) - min(lons), max(lats) - min(lats)) >= 0.00045:
                kind = aw if aw in ("terminal", "hangar", "tower") else tags.get("building", "yes")
                b = {"pts": pts, "closed": True, "kind": kind}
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
                if tags.get("name:en") or tags.get("name"):
                    b["name"] = tags.get("name:en") or tags.get("name")
                layers["buildings"].append(b)

landmarks = [
    {"id": "icn-t1", "lat": 37.4492, "lon": 126.4512, "en": "Terminal 1 (T1)", "ko": "제1여객터미널 (T1)", "kind": "terminal"},
    {"id": "icn-concourse", "lat": 37.4562, "lon": 126.4455, "en": "Boarding Concourse", "ko": "탑승동", "kind": "concourse"},
    {"id": "icn-t2", "lat": 37.4683, "lon": 126.4342, "en": "Terminal 2 (T2)", "ko": "제2여객터미널 (T2)", "kind": "terminal"},
    {"id": "icn-rwy-15l", "lat": 37.4660, "lon": 126.4638, "en": "Runway 15L / 33R", "ko": "활주로 15L / 33R", "kind": "runway"},
    {"id": "icn-rwy-15r", "lat": 37.4632, "lon": 126.4596, "en": "Runway 15R / 33L", "ko": "활주로 15R / 33L", "kind": "runway"},
    {"id": "icn-rwy-16l", "lat": 37.4570, "lon": 126.4285, "en": "Runway 16L / 34R", "ko": "활주로 16L / 34R", "kind": "runway"},
    {"id": "icn-rwy-16r", "lat": 37.4540, "lon": 126.4160, "en": "Runway 16R / 34L", "ko": "활주로 16R / 34L", "kind": "runway"},
]

out = {
    "scene": "incheon-airport",
    "domain": "aviation",
    "bbox": {"minLat": S, "minLon": W, "maxLat": N, "maxLon": E},
    "attribution": "Map data © OpenStreetMap contributors",
    "landmarks": landmarks,
    "layers": layers,
}
out_path = Path(__file__).resolve().parent.parent / "public/scenes/incheon-airport/data/map-osm.json"
out_path.parent.mkdir(parents=True, exist_ok=True)
out_path.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
print(f"Wrote {out_path} ({out_path.stat().st_size / 1024:.1f} KB)")
for k, v in layers.items():
    print(f"  {k}: {len(v)}")
