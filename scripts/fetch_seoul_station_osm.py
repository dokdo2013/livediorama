#!/usr/bin/env python3
"""Compile high-precision OpenStreetMap railway, platform, building, and road geometry
for LiveDiorama Scene 3: Seoul Station (서울역 플랫폼: KTX + Metro 1/4 + AREX + GTX-A)."""
import json
import math
import time
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

# Seoul Station rail throat: Namyeong (south) -> Seoul Station 14 platforms -> Seosomun/Sinchon curve (north)
S, W, N, E = 37.541, 126.958, 37.566, 126.985
TILES_X, TILES_Y = 2, 2
UA = "LiveDiorama/0.4 (https://diorama24.live; open-source)"

nodes = {}
ways = {}
relations = {}

for iy in range(TILES_Y):
    for ix in range(TILES_X):
        w0 = W + (E - W) * ix / TILES_X
        w1 = W + (E - W) * (ix + 1) / TILES_X
        s0 = S + (N - S) * iy / TILES_Y
        s1 = S + (N - S) * (iy + 1) / TILES_Y
        url = f"https://api.openstreetmap.org/api/0.6/map?bbox={w0:.5f},{s0:.5f},{w1:.5f},{s1:.5f}"
        print(f"Fetching Seoul Station tile ({ix+1}/{TILES_X}, {iy+1}/{TILES_Y})...")
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=45) as resp:
            root = ET.fromstring(resp.read())
        for el in root:
            if el.tag == "node":
                nid = el.attrib["id"]
                ntags = {c.attrib["k"]: c.attrib["v"] for c in el if c.tag == "tag"}
                nodes[nid] = (round(float(el.attrib["lon"]), 5), round(float(el.attrib["lat"]), 5), ntags)
            elif el.tag == "relation":
                relations[el.attrib["id"]] = el
            elif el.tag == "way":
                wid = el.attrib["id"]
                if wid in ways:
                    continue
                nds = [c.attrib["ref"] for c in el if c.tag == "nd"]
                wtags = {c.attrib["k"]: c.attrib["v"] for c in el if c.tag == "tag"}
                ways[wid] = (nds, wtags)
        time.sleep(0.4)


def dp_simplify(pts, eps=0.00002):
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


def resolve_pts(nds, eps=0.00002):
    pts = [list(nodes[n][:2]) for n in nds if n in nodes]
    if len(pts) < 2:
        return []
    return dp_simplify(pts, eps) if eps > 0 else pts


def parse_height(tags):
    h = tags.get("height")
    if h:
        try:
            return round(float(h.replace("m", "").strip()), 1)
        except ValueError:
            pass
    lvl = tags.get("building:levels")
    if lvl:
        try:
            return round(float(lvl) * 3.5, 1)
        except ValueError:
            pass
    return None


layers = {
    "surfaceTracks": [],
    "subwayTracks": [],
    "platforms": [],
    "parks": [],
    "roads": [],
    "bridges": [],
    "buildings": [],
    "signals": [],
}

for nid, (lon, lat, tags) in nodes.items():
    if not tags:
        continue
    if tags.get("railway") in ("signal", "switch", "buffer_stop"):
        layers["signals"].append({"pt": [lon, lat], "kind": tags["railway"]})

for wid, (nds, tags) in ways.items():
    if not tags:
        continue
    rw = tags.get("railway")
    if rw in ("rail", "subway", "light_rail"):
        pts = resolve_pts(nds, eps=0.000015)
        if not pts:
            continue
        is_tunnel = tags.get("tunnel") == "yes" or rw == "subway" or int(tags.get("layer", "0") or 0) < 0
        item = {
            "pts": pts,
            "kind": rw,
            "layer": int(tags.get("layer", "-1" if is_tunnel else "0") or 0),
            "name": tags.get("name:en") or tags.get("name") or "",
        }
        if is_tunnel:
            layers["subwayTracks"].append(item)
        else:
            layers["surfaceTracks"].append(item)
        continue
    if rw == "platform" or tags.get("public_transport") == "platform":
        pts = resolve_pts(nds, eps=0.000015)
        if pts:
            layers["platforms"].append({
                "pts": pts,
                "closed": pts[0] == pts[-1],
                "ref": tags.get("ref") or "",
                "name": tags.get("name:en") or tags.get("name") or "",
            })
        continue
    if tags.get("bridge") == "yes" and tags.get("highway") in ("motorway", "trunk", "primary", "secondary", "tertiary", "footway", "pedestrian"):
        pts = resolve_pts(nds, eps=0.00002)
        if pts:
            bridge = {"pts": pts, "kind": tags["highway"], "name": tags.get("name:en") or tags.get("name") or ""}
            # Station-floor passages (level=*) and roofed walkways (covered=yes) are drawn under the
            # over-track concourse roof instead of over it; see docs/fidelity/seoul-station.md.
            if tags.get("level"):
                bridge["level"] = tags["level"]
            if tags.get("covered") == "yes":
                bridge["covered"] = True
            layers["bridges"].append(bridge)
        continue
    if tags.get("highway") in ("motorway", "trunk", "primary", "secondary", "tertiary") and tags.get("tunnel") != "yes":
        pts = resolve_pts(nds, eps=0.00003)
        if pts:
            layers["roads"].append({"pts": pts, "kind": tags["highway"]})
        continue
    if tags.get("leisure") == "park" or tags.get("landuse") in ("grass", "park", "recreation_ground", "forest"):
        pts = resolve_pts(nds, eps=0.00003)
        if len(pts) >= 4 and pts[0] == pts[-1]:
            layers["parks"].append({"pts": pts, "closed": True, "kind": tags.get("leisure") or tags.get("landuse")})
        continue
    if tags.get("building") and tags.get("building") != "no":
        pts = resolve_pts(nds, eps=0.00002)
        if len(pts) >= 4 and pts[0] == pts[-1]:
            lons = [p[0] for p in pts]; lats = [p[1] for p in pts]
            if max(max(lons) - min(lons), max(lats) - min(lats)) >= 0.0004:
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

# The main station is relation 7307085; its three outer ways have NO building
# tags. The old way-only importer silently discarded the entire modern station.
from osm_station_buildings import station_buildings
relation_root = ET.Element("osm")
for nid, (lon, lat, _) in nodes.items():
    ET.SubElement(relation_root, "node", id=nid, lon=str(lon), lat=str(lat))
for wid, (nds, _) in ways.items():
    way = ET.SubElement(relation_root, "way", id=wid)
    for ref in nds:
        ET.SubElement(way, "nd", ref=ref)
for relation in relations.values():
    relation_root.append(relation)
layers["buildings"].extend(station_buildings(relation_root))

landmarks = [
    {"id": "seoul-station-main", "lat": 37.5547, "lon": 126.9707, "en": "Seoul Station (KTX Concourse)", "ko": "서울역 KTX 역사", "kind": "station"},
    {"id": "culture-station-284", "lat": 37.5559, "lon": 126.9716, "en": "Culture Station Seoul 284", "ko": "문화역서울 284 (구 서울역)", "kind": "concourse"},
    {"id": "seoullo-7017", "lat": 37.5567, "lon": 126.9712, "en": "Seoullo 7017 Skygarden", "ko": "서울로 7017 고가보행길", "kind": "bridge"},
    {"id": "arex-gtx-hub", "lat": 37.5535, "lon": 126.9692, "en": "AREX & GTX-A Underground Hub", "ko": "공항철도·GTX-A 지하 환승", "kind": "terminal"},
    {"id": "namyeong-throat", "lat": 37.5432, "lon": 126.9714, "en": "Namyeong Rail Throat", "ko": "남영역 방면 분기 선로", "kind": "station"},
    {"id": "seoul-square", "lat": 37.5556, "lon": 126.9737, "en": "Seoul Square", "ko": "서울스퀘어", "kind": "concourse"},
    {"id": "namsan-park", "lat": 37.5535, "lon": 126.9815, "en": "Namsan Foothills", "ko": "남산 기슭", "kind": "park"},
]

out = {
    "scene": "seoul-station",
    "domain": "rail",
    "bbox": {"minLat": S, "minLon": W, "maxLat": N, "maxLon": E},
    "attribution": "Map data © OpenStreetMap contributors",
    "landmarks": landmarks,
    "layers": layers,
}
out_path = Path(__file__).resolve().parent.parent / "public/scenes/seoul-station/data/map-osm.json"
out_path.parent.mkdir(parents=True, exist_ok=True)
out_path.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
print(f"Wrote {out_path} ({out_path.stat().st_size / 1024:.1f} KB)")
for k, v in layers.items():
    print(f"  {k}: {len(v)}")
