#!/usr/bin/env python3
"""Fetch Busan North Port geometry from OpenStreetMap v0.6 API (tiled)
and compile a lightweight vector diorama JSON for Canvas 2D rendering."""
import json
import time
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

# Busan North Port core diorama bounds: Yeongdo, Busan Harbor Bridge,
# International Passenger Terminal, Jaseongdae/Sinseondae/Gamman/Uam piers, outer channel
S, W, N, E = 35.068, 129.028, 35.128, 129.124
TILES_X, TILES_Y = 3, 2

UA = "LiveDiorama/0.1 (https://diorama24.live; open-source)"

nodes = {}
ways = {}

for iy in range(TILES_Y):
    for ix in range(TILES_X):
        w0 = W + (E - W) * ix / TILES_X
        w1 = W + (E - W) * (ix + 1) / TILES_X
        s0 = S + (N - S) * iy / TILES_Y
        s1 = S + (N - S) * (iy + 1) / TILES_Y
        url = f"https://api.openstreetmap.org/api/0.6/map?bbox={w0:.5f},{s0:.5f},{w1:.5f},{s1:.5f}"
        print(f"Fetching tile ({ix+1}/{TILES_X}, {iy+1}/{TILES_Y}): {w0:.4f},{s0:.4f}..{w1:.4f},{s1:.4f}")
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=45) as resp:
            xml_bytes = resp.read()
        root = ET.fromstring(xml_bytes)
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

print(f"Parsed {len(nodes)} nodes, {len(ways)} ways")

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
    """Close an open directed coastline chain (land on left, water on right)
    along the outer bounding box border in CCW order so land is interior."""
    pad = 0.02
    s0, w0, n0, e0 = s - pad, w - pad, n + pad, e + pad
    # Project start/end to nearest border edge: 0=bottom, 1=right, 2=top, 3=left (CCW perimeter)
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
        if edge == 0:
            proj = [lon, s0]
        elif edge == 1:
            proj = [e0, lat]
        elif edge == 2:
            proj = [lon, n0]
        else:
            proj = [w0, lat]
        return edge + t, proj

    corners = [[e0, s0], [e0, n0], [w0, n0], [w0, s0]]  # after edge 0, 1, 2, 3
    p_end, end_proj = border_pos(chain[-1])
    p_start, start_proj = border_pos(chain[0])

    poly = list(chain) + [end_proj]
    cur = p_end
    target = p_start if p_start >= cur else p_start + 4.0
    # Walk CCW along perimeter corners (land stays on left)
    for k in range(1, 5):
        c_pos = math.floor(cur) + k
        if c_pos < target:
            poly.append(corners[(c_pos - 1) % 4])
    poly.append(start_proj)
    poly.append(chain[0])
    return poly

import math

layers = {
    "landPolygons": [],
    "coastlines": [],
    "landuse": [],
    "piers": [],
    "breakwaters": [],
    "roads": [],
    "bridges": [],
    "railways": [],
    "buildings": [],
    "cranes": [],
    "seamarks": [],
}

raw_coast = []

for nid, (lon, lat, tags) in nodes.items():
    if not tags:
        continue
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
    if not tags:
        continue
    if tags.get("natural") == "coastline":
        pts = resolve_pts(nds, step=1)
        if pts:
            raw_coast.append(pts)
        continue

    if tags.get("man_made") in ("breakwater", "groyne"):
        pts = resolve_pts(nds, step=1)
        if pts:
            layers["breakwaters"].append({"pts": pts, "closed": pts[0] == pts[-1]})
    elif tags.get("man_made") in ("pier", "quay"):
        pts = resolve_pts(nds, step=1)
        if pts:
            layers["piers"].append({"pts": pts, "closed": pts[0] == pts[-1], "name": tags.get("name:en") or tags.get("name") or ""})
    elif tags.get("man_made") == "crane":
        pts = resolve_pts(nds, step=1)
        if pts:
            layers["cranes"].append({"pt": pts[len(pts)//2]})
    elif tags.get("bridge") == "yes" and tags.get("highway") in ("motorway", "trunk", "primary", "secondary", "motorway_link", "trunk_link"):
        pts = resolve_pts(nds, step=1)
        if pts:
            layers["bridges"].append({
                "pts": pts,
                "kind": tags.get("highway", ""),
                "name": tags.get("name:en") or tags.get("name") or "",
                "nameKo": tags.get("name:ko") or tags.get("name") or "",
            })
    elif tags.get("railway") == "rail" and tags.get("tunnel") != "yes":
        pts = resolve_pts(nds, step=2)
        if pts:
            layers["railways"].append({"pts": pts})
    elif tags.get("highway") in ("motorway", "trunk", "primary", "secondary") and tags.get("tunnel") != "yes":
        pts = resolve_pts(nds, step=2)
        if pts:
            layers["roads"].append({"pts": pts, "kind": tags["highway"]})
    elif tags.get("landuse") in ("port", "harbour", "industrial", "commercial", "grass", "park", "recreation_ground") or tags.get("leisure") in ("park", "marina"):
        pts = resolve_pts(nds, step=2)
        if len(pts) >= 4 and pts[0] == pts[-1]:
            layers["landuse"].append({"pts": pts, "kind": tags.get("landuse") or tags.get("leisure")})
    elif tags.get("building") in ("transportation", "terminal", "industrial", "warehouse", "commercial", "public", "civic"):
        pts = resolve_pts(nds, step=1)
        if len(pts) >= 4 and pts[0] == pts[-1]:
            # Keep reasonably sized buildings near the port to keep JSON lean
            lons = [p[0] for p in pts]
            lats = [p[1] for p in pts]
            span = max(max(lons) - min(lons), max(lats) - min(lats))
            if span >= 0.00045:
                layers["buildings"].append({
                    "pts": pts,
                    "kind": tags["building"],
                    "name": tags.get("name:en") or tags.get("name") or "",
                    "nameKo": tags.get("name:ko") or tags.get("name") or "",
                })

chains = stitch_coastlines(raw_coast)
for ch in chains:
    thinned = [ch[i] for i in range(len(ch)) if i == 0 or i == len(ch) - 1 or i % 2 == 0]
    is_closed = thinned[0] == thinned[-1] and len(thinned) >= 4
    layers["coastlines"].append({"pts": thinned, "closed": is_closed})
    if is_closed:
        layers["landPolygons"].append({"pts": thinned, "kind": "island"})
    elif len(thinned) >= 6:
        # Close open mainland/Yeongdo boundary chains against outer bbox
        poly = bbox_close_polygon(thinned, S, W, N, E)
        layers["landPolygons"].append({"pts": poly, "kind": "mainland"})

# Hand-verified key Busan North Port landmarks (bilingual EN/KO labels)
landmarks = [
    {"id": "busan-harbor-bridge", "lat": 35.1056, "lon": 129.0642, "en": "Busan Harbor Bridge", "ko": "부산항대교", "kind": "bridge"},
    {"id": "intl-passenger-terminal", "lat": 35.1157, "lon": 129.0488, "en": "Int'l Passenger Terminal", "ko": "부산항 국제여객터미널", "kind": "terminal"},
    {"id": "bukhang-waterfront", "lat": 35.1108, "lon": 129.0422, "en": "North Port Waterfront Park", "ko": "북항 친수공원", "kind": "park"},
    {"id": "jaseongdae-pier", "lat": 35.1172, "lon": 129.0672, "en": "Jaseongdae Pier", "ko": "자성대부두", "kind": "pier"},
    {"id": "sinseondae-pier", "lat": 35.1030, "lon": 129.0928, "en": "Sinseondae Container Terminal", "ko": "신선대부두", "kind": "pier"},
    {"id": "gamman-pier", "lat": 35.1068, "lon": 129.0788, "en": "Gamman Pier", "ko": "감만부두", "kind": "pier"},
    {"id": "uam-pier", "lat": 35.1178, "lon": 129.0772, "en": "Uam Pier", "ko": "우암부두", "kind": "pier"},
    {"id": "yeongdo", "lat": 35.0865, "lon": 129.0555, "en": "Yeongdo Island", "ko": "영도", "kind": "island"},
    {"id": "jodo-kmou", "lat": 35.0765, "lon": 129.0890, "en": "Jodo (KMOU)", "ko": "조도 (한국해양대)", "kind": "island"},
    {"id": "yeongdo-bridge", "lat": 35.0954, "lon": 129.0367, "en": "Yeongdodaegyo Bridge", "ko": "영도대교", "kind": "bridge"},
    {"id": "oryukdo-channel", "lat": 35.0820, "lon": 129.1060, "en": "North Port Channel", "ko": "북항 입출항 항로", "kind": "channel"},
    {"id": "busan-station", "lat": 35.1152, "lon": 129.0416, "en": "Busan Station (KTX)", "ko": "부산역", "kind": "station"},
]

out = {
    "scene": "busan-north-port",
    "bbox": {"minLat": S, "minLon": W, "maxLat": N, "maxLon": E},
    "attribution": "Map data © OpenStreetMap contributors",
    "landmarks": landmarks,
    "layers": layers,
}

out_path = Path(__file__).resolve().parent.parent / "public/scenes/busan-north-port/data/map-osm.json"
out_path.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
print(f"Wrote {out_path} ({out_path.stat().st_size / 1024:.1f} KB)")
for k, v in layers.items():
    print(f"  {k}: {len(v)}")
