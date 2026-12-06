#!/usr/bin/env python3
"""Compile high-precision OpenStreetMap road, bus bay, terminal building, and park geometry
for LiveDiorama Scene 4: Seoul Express Bus Terminal (서울 고속버스터미널 · 경부선 & 센트럴시티)."""
import json
import math
import time
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

# Banpo Express Bus Terminal complex: Central City (Honam) + Gyeongbu Terminal + Shinsegae Gangnam + Banpo-daero + Olympic-daero ramps
S, W, N, E = 37.4985, 126.9945, 37.5125, 127.0155
TILES_X, TILES_Y = 2, 2
UA = "LiveDiorama/0.4 (https://diorama24.live; open-source)"

nodes = {}
ways = {}

for iy in range(TILES_Y):
    for ix in range(TILES_X):
        w0 = W + (E - W) * ix / TILES_X
        w1 = W + (E - W) * (ix + 1) / TILES_X
        s0 = S + (N - S) * iy / TILES_Y
        s1 = S + (N - S) * (iy + 1) / TILES_Y
        url = f"https://api.openstreetmap.org/api/0.6/map?bbox={w0:.5f},{s0:.5f},{w1:.5f},{s1:.5f}"
        print(f"Fetching Express Bus Terminal tile ({ix+1}/{TILES_X}, {iy+1}/{TILES_Y})...")
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=45) as resp:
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


def dp_simplify(pts, eps=0.000018):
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


def resolve_pts(nds, eps=0.000018):
    pts = [list(nodes[n][:2]) for n in nds if n in nodes]
    if len(pts) < 2:
        return []
    return dp_simplify(pts, eps) if eps > 0 else pts


layers = {
    "roads": [],
    "serviceRoads": [],
    "bridges": [],
    "busAprons": [],
    "parks": [],
    "buildings": [],
    "subwayTracks": [],
    "busStops": [],
}

for nid, (lon, lat, tags) in nodes.items():
    if not tags:
        continue
    if tags.get("highway") == "bus_stop" or tags.get("public_transport") in ("platform", "stop_position"):
        layers["busStops"].append({
            "pt": [lon, lat],
            "name": tags.get("name:en") or tags.get("name") or "",
        })

for wid, (nds, tags) in ways.items():
    if not tags:
        continue
    rw = tags.get("railway")
    if rw in ("subway", "rail"):
        pts = resolve_pts(nds, eps=0.00002)
        if pts:
            layers["subwayTracks"].append({
                "pts": pts,
                "kind": rw,
                "layer": int(tags.get("layer", "-1") or -1),
                "name": tags.get("name:en") or tags.get("name") or "",
            })
        continue

    hw = tags.get("highway")
    if tags.get("bridge") == "yes" and hw in (
        "motorway", "motorway_link", "trunk", "trunk_link",
        "primary", "secondary", "tertiary", "service", "unclassified"
    ):
        pts = resolve_pts(nds, eps=0.000018)
        if pts:
            layers["bridges"].append({"pts": pts, "kind": hw, "name": tags.get("name:en") or tags.get("name") or ""})
        continue

    if hw in ("motorway", "motorway_link", "trunk", "trunk_link", "primary", "primary_link", "secondary", "secondary_link", "tertiary"):
        pts = resolve_pts(nds, eps=0.00002)
        if pts:
            layers["roads"].append({
                "pts": pts,
                "kind": hw,
                "name": tags.get("name:en") or tags.get("name") or "",
            })
        continue

    if hw in ("service", "unclassified", "residential", "bus_guideway"):
        pts = resolve_pts(nds, eps=0.000015)
        if pts:
            layers["serviceRoads"].append({
                "pts": pts,
                "kind": hw,
                "name": tags.get("name:en") or tags.get("name") or "",
            })
        continue

    if (
        tags.get("amenity") in ("bus_station", "parking")
        or tags.get("public_transport") in ("station", "platform")
        or tags.get("landuse") == "commercial"
    ):
        pts = resolve_pts(nds, eps=0.00002)
        if len(pts) >= 4 and pts[0] == pts[-1]:
            layers["busAprons"].append({
                "pts": pts,
                "closed": True,
                "kind": tags.get("amenity") or tags.get("public_transport") or tags.get("landuse"),
                "name": tags.get("name:en") or tags.get("name") or "",
            })
        continue

    if tags.get("leisure") == "park" or tags.get("landuse") in ("grass", "park", "recreation_ground", "forest"):
        pts = resolve_pts(nds, eps=0.000025)
        if len(pts) >= 4 and pts[0] == pts[-1]:
            layers["parks"].append({"pts": pts, "closed": True, "kind": tags.get("leisure") or tags.get("landuse")})
        continue

    if tags.get("building") and tags.get("building") != "no":
        pts = resolve_pts(nds, eps=0.000018)
        if len(pts) >= 4 and pts[0] == pts[-1]:
            lons = [p[0] for p in pts]
            lats = [p[1] for p in pts]
            if max(max(lons) - min(lons), max(lats) - min(lats)) >= 0.00022:
                b = {"pts": pts, "closed": True, "kind": tags["building"]}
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
    {"id": "gyeongbu-terminal", "lat": 37.5060, "lon": 127.0056, "en": "Gyeongbu / Yeongdong Terminal", "ko": "경부·영동선 고속터미널", "kind": "terminal"},
    {"id": "central-city-honam", "lat": 37.5042, "lon": 127.0036, "en": "Central City (Honam Line)", "ko": "센트럴시티 (호남선 터미널)", "kind": "terminal"},
    {"id": "shinsegae-gangnam", "lat": 37.5049, "lon": 127.0044, "en": "Shinsegae Gangnam & Famille", "ko": "신세계백화점·파미에스테이션", "kind": "concourse"},
    {"id": "bus-staging-yard", "lat": 37.5071, "lon": 127.0074, "en": "Express Bus Staging Yard", "ko": "고속버스 박차장·대기장", "kind": "station"},
    {"id": "banpo-daero", "lat": 37.5038, "lon": 127.0014, "en": "Banpo-daero Arterial", "ko": "반포대로", "kind": "channel"},
    {"id": "sinbanpo-ro", "lat": 37.5064, "lon": 127.0049, "en": "Sinbanpo-ro Entrance", "ko": "신반포로 진출입로", "kind": "channel"},
    {"id": "banpo-ic-approach", "lat": 37.5082, "lon": 127.0124, "en": "Gyeongbu Expy Banpo IC Approach", "ko": "경부고속도로 반포IC 방면", "kind": "bridge"},
]

out = {
    "scene": "seoul-express-bus",
    "domain": "transit",
    "bbox": {"minLat": S, "minLon": W, "maxLat": N, "maxLon": E},
    "attribution": "Map data © OpenStreetMap contributors",
    "landmarks": landmarks,
    "layers": layers,
}
out_path = Path(__file__).resolve().parent.parent / "public/scenes/seoul-express-bus/data/map-osm.json"
out_path.parent.mkdir(parents=True, exist_ok=True)
out_path.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
print(f"Wrote {out_path} ({out_path.stat().st_size / 1024:.1f} KB)")
for k, v in layers.items():
    print(f"  {k}: {len(v)}")
