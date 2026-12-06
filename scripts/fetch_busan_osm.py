#!/usr/bin/env python3
"""High-precision OpenStreetMap compiler for Busan North Port (부산항 북항).
Uses Douglas-Peucker simplification (preserving 90-degree quay corners to ~3m),
water cutouts, building=yes footprints, and wide mainland bbox padding."""
import json
import math
import time
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

S, W, N, E = 35.068, 129.028, 35.128, 129.124
TILES_X, TILES_Y = 3, 2
UA = "LiveDiorama/0.3 (https://diorama24.live; open-source)"

nodes = {}
ways = {}
relations = []

for iy in range(TILES_Y):
    for ix in range(TILES_X):
        w0 = W + (E - W) * ix / TILES_X
        w1 = W + (E - W) * (ix + 1) / TILES_X
        s0 = S + (N - S) * iy / TILES_Y
        s1 = S + (N - S) * (iy + 1) / TILES_Y
        url = f"https://api.openstreetmap.org/api/0.6/map?bbox={w0:.5f},{s0:.5f},{w1:.5f},{s1:.5f}"
        print(f"Fetching North Port tile ({ix+1}/{TILES_X}, {iy+1}/{TILES_Y})...")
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
            elif el.tag == "relation":
                rtags = {c.attrib["k"]: c.attrib["v"] for c in el if c.tag == "tag"}
                members = [(c.attrib.get("type"), c.attrib.get("ref"), c.attrib.get("role", "")) for c in el if c.tag == "member"]
                relations.append((el.attrib["id"], members, rtags))
        time.sleep(0.35)


def dp_simplify(pts, eps=0.00003):
    """Douglas-Peucker simplification that preserves sharp architectural corners."""
    if len(pts) <= 3:
        return pts
    closed = pts[0] == pts[-1]
    work = pts[:-1] if closed else pts

    def perp_dist(p, a, b):
        dx, dy = b[0] - a[0], b[1] - a[1]
        if dx == 0 and dy == 0:
            return math.hypot(p[0] - a[0], p[1] - a[1])
        t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)
        t = max(0.0, min(1.0, t))
        return math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy))

    def rec(arr):
        if len(arr) <= 2:
            return arr
        max_d, idx = -1.0, 0
        for i in range(1, len(arr) - 1):
            d = perp_dist(arr[i], arr[0], arr[-1])
            if d > max_d:
                max_d, idx = d, i
        if max_d > eps:
            left = rec(arr[: idx + 1])
            right = rec(arr[idx:])
            return left[:-1] + right
        return [arr[0], arr[-1]]

    if closed:
        # Split closed ring at farthest vertex from start so corners don't collapse
        far_i = max(range(1, len(work)), key=lambda i: math.hypot(work[i][0] - work[0][0], work[i][1] - work[0][1]))
        part1 = rec(work[: far_i + 1])
        part2 = rec(work[far_i:] + [work[0]])
        out = part1[:-1] + part2
        return out if len(out) >= 4 else pts
    return rec(work)


def resolve_pts(nds, eps=0.00003):
    pts = [list(nodes[n][:2]) for n in nds if n in nodes]
    if len(pts) < 2:
        return []
    return dp_simplify(pts, eps) if eps > 0 else pts


def stitch_chains(chains_in):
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
    pad = 0.18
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
        if edge == 0:
            proj = [lon, s0]
        elif edge == 1:
            proj = [e0, lat]
        elif edge == 2:
            proj = [lon, n0]
        else:
            proj = [w0, lat]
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
    "landPolygons": [],
    "waterPolygons": [],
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
        pts = resolve_pts(nds, eps=0)
        if pts:
            raw_coast.append(pts)
        continue
    if tags.get("natural") == "water" or tags.get("water") in ("river", "canal", "basin", "harbour", "pond"):
        pts = resolve_pts(nds, eps=0.00003)
        if len(pts) >= 4 and pts[0] == pts[-1]:
            layers["waterPolygons"].append({"pts": pts, "closed": True, "kind": tags.get("water") or "water"})
        continue
    if tags.get("man_made") in ("breakwater", "groyne"):
        pts = resolve_pts(nds, eps=0.00002)
        if pts:
            layers["breakwaters"].append({"pts": pts, "closed": pts[0] == pts[-1]})
    elif tags.get("man_made") in ("pier", "quay"):
        pts = resolve_pts(nds, eps=0.00002)
        if pts:
            layers["piers"].append({"pts": pts, "closed": pts[0] == pts[-1], "name": tags.get("name:en") or tags.get("name") or ""})
    elif tags.get("man_made") == "crane":
        pts = resolve_pts(nds, eps=0)
        if pts:
            layers["cranes"].append({"pt": pts[len(pts) // 2]})
    elif tags.get("bridge") == "yes" and tags.get("highway") in ("motorway", "trunk", "primary", "secondary", "tertiary", "motorway_link", "trunk_link"):
        pts = resolve_pts(nds, eps=0.00002)
        if pts:
            layers["bridges"].append({
                "pts": pts,
                "kind": tags.get("highway", ""),
                "name": tags.get("name:en") or tags.get("name") or "",
                "nameKo": tags.get("name:ko") or tags.get("name") or "",
            })
    elif tags.get("railway") == "rail" and tags.get("tunnel") != "yes":
        pts = resolve_pts(nds, eps=0.00003)
        if pts:
            layers["railways"].append({"pts": pts})
    elif tags.get("highway") in ("motorway", "trunk", "primary", "secondary", "tertiary") and tags.get("tunnel") != "yes":
        pts = resolve_pts(nds, eps=0.00004)
        if pts:
            layers["roads"].append({"pts": pts, "kind": tags["highway"]})
    elif tags.get("landuse") in ("port", "harbour", "industrial", "commercial", "grass", "park", "recreation_ground") or tags.get("leisure") in ("park", "marina"):
        pts = resolve_pts(nds, eps=0.00003)
        if len(pts) >= 4 and pts[0] == pts[-1]:
            layers["landuse"].append({"pts": pts, "kind": tags.get("landuse") or tags.get("leisure")})
    elif tags.get("building") and tags.get("building") != "no":
        pts = resolve_pts(nds, eps=0.00002)
        if len(pts) >= 4 and pts[0] == pts[-1]:
            lons = [p[0] for p in pts]
            lats = [p[1] for p in pts]
            span = max(max(lons) - min(lons), max(lats) - min(lats))
            # Keep port/terminal/large structures (approx >= 55m footprint)
            if span >= 0.00055:
                b = {
                    "pts": pts,
                    "kind": tags["building"],
                    "name": tags.get("name:en") or tags.get("name") or "",
                    "nameKo": tags.get("name:ko") or tags.get("name") or "",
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
                layers["buildings"].append(b)

for ch in stitch_chains(raw_coast):
    # Preserve exact 90-degree pier/quay corners using 3m Douglas-Peucker!
    simplified = dp_simplify(ch, eps=0.000025)
    is_closed = simplified[0] == simplified[-1] and len(simplified) >= 4
    layers["coastlines"].append({"pts": simplified, "closed": is_closed})
    if is_closed:
        layers["landPolygons"].append({"pts": simplified, "kind": "island"})
    elif len(simplified) >= 6:
        layers["landPolygons"].append({"pts": bbox_close_polygon(simplified, S, W, N, E), "kind": "mainland"})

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
