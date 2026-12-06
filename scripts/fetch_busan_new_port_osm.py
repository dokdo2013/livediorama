#!/usr/bin/env python3
"""Fetch Busan New Port (부산 신항 + 가덕수도) geometry from OpenStreetMap v0.6 API."""
import json
import math
import time
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

# Busan New Port basin, West/North/South Container Terminals, Ungdong, Gadeokdo channel
S, W, N, E = 34.992, 128.765, 35.098, 128.882
TILES_X, TILES_Y = 3, 2
UA = "LiveDiorama/0.2 (https://diorama24.live; open-source)"

nodes = {}
ways = {}

for iy in range(TILES_Y):
    for ix in range(TILES_X):
        w0 = W + (E - W) * ix / TILES_X
        w1 = W + (E - W) * (ix + 1) / TILES_X
        s0 = S + (N - S) * iy / TILES_Y
        s1 = S + (N - S) * (iy + 1) / TILES_Y
        url = f"https://api.openstreetmap.org/api/0.6/map?bbox={w0:.5f},{s0:.5f},{w1:.5f},{s1:.5f}"
        print(f"Fetching New Port tile ({ix+1}/{TILES_X}, {iy+1}/{TILES_Y})...")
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
        time.sleep(0.35)

def resolve_pts(nds, step=1):
    pts = [list(nodes[n][:2]) for n in nds if n in nodes]
    if len(pts) < 2:
        return []
    if step > 1 and len(pts) > 10:
        pts = [pts[i] for i in range(len(pts)) if i == 0 or i == len(pts) - 1 or i % step == 0]
    return pts

def stitch_coastlines(chains_in):
    segs = [list(c) for c in chains_in if len(c) >= 2]
    changed = True
    while changed:
        changed = False
        i = 0
        while i < len(segs):
            end = tuple(segs[i][-1])
            merged = False
            for j in range(len(segs)):
                if i == j:
                    continue
                if tuple(segs[j][0]) == end:
                    segs[i].extend(segs[j][1:])
                    segs.pop(j)
                    merged = True
                    changed = True
                    break
            if not merged:
                i += 1
    return segs

def bbox_close_polygon(chain, s, w, n, e):
    pad = 0.025
    s0, w0, n0, e0 = s - pad, w - pad, n + pad, e + pad
    def border_pos(pt):
        lon, lat = pt
        dists = [
            (abs(lat - s), 0, (lon - w) / (e - w)),
            (abs(lon - e), 1, (lat - s) / (n - s)),
            (abs(lat - n), 2, (e - lon) / (e - w)),
            (abs(lon - w), 3, (n - lat) / (n - s)),
        ]
        _, edge, t = min(dists, key=lambda x: x[0])
        t = max(0.0, min(1.0, t))
        if edge == 0: proj = [lon, s0]
        elif edge == 1: proj = [e0, lat]
        elif edge == 2: proj = [lon, n0]
        else: proj = [w0, lat]
        return edge + t, proj

    corners = [[e0, s0], [e0, n0], [w0, n0], [w0, s0]]
    p_end, end_proj = border_pos(chain[-1])
    p_start, start_proj = border_pos(chain[0])
    poly = list(chain) + [end_proj]
    cur = p_end
    target = p_start if p_start >= cur else p_start + 4.0
    for k in range(1, 5):
        c_pos = math.floor(cur) + k
        if c_pos < target:
            poly.append(corners[(c_pos - 1) % 4])
    poly.append(start_proj)
    poly.append(chain[0])
    return poly

layers = {
    "landPolygons": [], "coastlines": [], "landuse": [], "piers": [],
    "breakwaters": [], "roads": [], "bridges": [], "railways": [],
    "buildings": [], "cranes": [], "seamarks": [],
}
raw_coast = []

for nid, (lon, lat, tags) in nodes.items():
    if not tags: continue
    if tags.get("man_made") == "crane":
        layers["cranes"].append({"pt": [lon, lat]})
    elif tags.get("seamark:type") or tags.get("man_made") == "lighthouse":
        layers["seamarks"].append({
            "pt": [lon, lat],
            "kind": tags.get("seamark:type") or tags.get("man_made"),
            "color": tags.get("seamark:light:colour") or tags.get("seamark:beacon_lateral:colour") or "",
            "name": tags.get("name:en") or tags.get("name") or "",
        })

for wid, (nds, tags) in ways.items():
    if not tags: continue
    if tags.get("natural") == "coastline":
        pts = resolve_pts(nds, step=1)
        if pts: raw_coast.append(pts)
        continue
    if tags.get("man_made") in ("breakwater", "groyne"):
        pts = resolve_pts(nds, step=1)
        if pts: layers["breakwaters"].append({"pts": pts, "closed": pts[0] == pts[-1]})
    elif tags.get("man_made") in ("pier", "quay"):
        pts = resolve_pts(nds, step=1)
        if pts: layers["piers"].append({"pts": pts, "closed": pts[0] == pts[-1], "name": tags.get("name:en") or tags.get("name") or ""})
    elif tags.get("man_made") == "crane":
        pts = resolve_pts(nds, step=1)
        if pts: layers["cranes"].append({"pt": pts[len(pts)//2]})
    elif tags.get("bridge") == "yes" and tags.get("highway") in ("motorway", "trunk", "primary", "secondary"):
        pts = resolve_pts(nds, step=1)
        if pts: layers["bridges"].append({"pts": pts, "kind": tags.get("highway", ""), "name": tags.get("name:en") or tags.get("name") or "", "nameKo": tags.get("name:ko") or tags.get("name") or ""})
    elif tags.get("railway") == "rail" and tags.get("tunnel") != "yes":
        pts = resolve_pts(nds, step=2)
        if pts: layers["railways"].append({"pts": pts})
    elif tags.get("highway") in ("motorway", "trunk", "primary", "secondary") and tags.get("tunnel") != "yes":
        pts = resolve_pts(nds, step=2)
        if pts: layers["roads"].append({"pts": pts, "kind": tags["highway"]})
    elif tags.get("landuse") in ("port", "harbour", "industrial", "commercial", "grass", "park", "recreation_ground") or tags.get("leisure") in ("park", "marina"):
        pts = resolve_pts(nds, step=2)
        if len(pts) >= 4 and pts[0] == pts[-1]:
            layers["landuse"].append({"pts": pts, "kind": tags.get("landuse") or tags.get("leisure")})
    elif tags.get("building") in ("transportation", "terminal", "industrial", "warehouse", "commercial", "public"):
        pts = resolve_pts(nds, step=1)
        if len(pts) >= 4 and pts[0] == pts[-1]:
            lons = [p[0] for p in pts]; lats = [p[1] for p in pts]
            if max(max(lons) - min(lons), max(lats) - min(lats)) >= 0.0006:
                layers["buildings"].append({"pts": pts, "kind": tags["building"], "name": tags.get("name:en") or tags.get("name") or "", "nameKo": tags.get("name:ko") or tags.get("name") or ""})

for ch in stitch_coastlines(raw_coast):
    thinned = [ch[i] for i in range(len(ch)) if i == 0 or i == len(ch) - 1 or i % 2 == 0]
    is_closed = thinned[0] == thinned[-1] and len(thinned) >= 4
    layers["coastlines"].append({"pts": thinned, "closed": is_closed})
    if is_closed:
        layers["landPolygons"].append({"pts": thinned, "kind": "island"})
    elif len(thinned) >= 6:
        layers["landPolygons"].append({"pts": bbox_close_polygon(thinned, S, W, N, E), "kind": "mainland"})

landmarks = [
    {"id": "pnit-north", "lat": 35.0785, "lon": 128.8260, "en": "North Container Terminal (PNIT/PNC)", "ko": "신항 북컨테이너부두", "kind": "pier"},
    {"id": "west-terminal", "lat": 35.0735, "lon": 128.7980, "en": "West Container Terminal (Automated)", "ko": "신항 서컨테이너부두 (완전자동화)", "kind": "pier"},
    {"id": "south-terminal", "lat": 35.0638, "lon": 128.8280, "en": "South Container Terminal (HJNC/HPNT)", "ko": "신항 남컨테이너부두", "kind": "pier"},
    {"id": "feeder-pier", "lat": 35.0780, "lon": 128.8550, "en": "Feeder & Multi-Purpose Pier", "ko": "다목적·피더부두", "kind": "pier"},
    {"id": "new-port-basin", "lat": 35.0715, "lon": 128.8220, "en": "Busan New Port Basin", "ko": "부산신항 내항", "kind": "channel"},
    {"id": "gadeok-channel", "lat": 35.0440, "lon": 128.8040, "en": "Gadeokdo Approach Channel", "ko": "가덕수도 진입항로", "kind": "channel"},
    {"id": "gadeokdo", "lat": 35.0460, "lon": 128.8380, "en": "Gadeokdo Island", "ko": "가덕도", "kind": "island"},
    {"id": "ungdong-logistics", "lat": 35.0890, "lon": 128.8180, "en": "Ungdong Logistics Complex", "ko": "웅동 배후단지", "kind": "park"},
    {"id": "new-port-rail", "lat": 35.0865, "lon": 128.8440, "en": "Busan New Port Rail Yard", "ko": "부산신항역 철도기지", "kind": "station"},
]

out = {
    "scene": "busan-new-port",
    "bbox": {"minLat": S, "minLon": W, "maxLat": N, "maxLon": E},
    "attribution": "Map data © OpenStreetMap contributors",
    "landmarks": landmarks,
    "layers": layers,
}
out_path = Path(__file__).resolve().parent.parent / "public/scenes/busan-new-port/data/map-osm.json"
out_path.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
print(f"Wrote {out_path} ({out_path.stat().st_size / 1024:.1f} KB)")
for k, v in layers.items():
    print(f"  {k}: {len(v)}")
