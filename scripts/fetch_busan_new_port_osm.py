#!/usr/bin/env python3
"""High-precision OpenStreetMap compiler for Busan New Port (부산항 신항 + 가덕수도).
Preserves exact 90-degree container quay corners via Douglas-Peucker simplification (~3m),
extracts water basins/canals, port buildings, and extends mainland bbox seamlessly."""
import json
import math
import time
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

S, W, N, E = 34.992, 128.765, 35.098, 128.882
TILES_X, TILES_Y = 3, 2
UA = "LiveDiorama/0.3 (https://diorama24.live; open-source)"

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


def dp_simplify(pts, eps=0.00003):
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
    pad = 0.22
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
    elif tags.get("bridge") == "yes" and tags.get("highway") in ("motorway", "trunk", "primary", "secondary", "tertiary"):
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
            if max(max(lons) - min(lons), max(lats) - min(lats)) >= 0.00065:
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
    # Preserve exact 90-degree corners of PNIT/PNC/HJNC/HPNT/BNCT/BCT/DGT container terminals!
    simplified = dp_simplify(ch, eps=0.000025)
    is_closed = simplified[0] == simplified[-1] and len(simplified) >= 4
    layers["coastlines"].append({"pts": simplified, "closed": is_closed})
    if is_closed:
        layers["landPolygons"].append({"pts": simplified, "kind": "island"})
    elif len(simplified) >= 6:
        layers["landPolygons"].append({"pts": bbox_close_polygon(simplified, S, W, N, E), "kind": "mainland"})

landmarks = [
    # South quay names sit 25 m inland (35.062 / 35.0638 / 35.0658): at the quay edge the pills met the
    # crane legs with about 1 px of apron between them, so the row read as label-on-crane while the north
    # quay read cleanly after the same treatment (#450, review 2026-12-10).
    # North quay names sit 35.0835, well back on the yard: at 35.0802 the pills were 15-20 px above the
    # crane row and the STS booms rose into them ("terminal labels cover the cranes and ships on the
    # quay", Busan New Port operating review 2026-12-10). The yard runs back to about 35.083.
    {"id": "pnit-terminal", "lat": 35.0835, "lon": 128.7920, "en": "PNIT (Terminal 1)", "ko": "PNIT 1부두", "kind": "pier"},
    {"id": "pnc-terminal", "lat": 35.0835, "lon": 128.8100, "en": "PNC (Terminal 2)", "ko": "PNC 2부두", "kind": "pier"},
    {"id": "hjnc-terminal", "lat": 35.0835, "lon": 128.8268, "en": "HJNC (Terminal 3)", "ko": "HJNC 3부두", "kind": "pier"},
    {"id": "hpnt-terminal", "lat": 35.0658, "lon": 128.8265, "en": "HPNT (Terminal 4)", "ko": "HPNT 4부두", "kind": "pier"},
    {"id": "bnct-terminal", "lat": 35.0638, "lon": 128.8125, "en": "BNCT (Terminal 5)", "ko": "BNCT 5부두", "kind": "pier"},
    {"id": "bct-terminal", "lat": 35.0620, "lon": 128.7995, "en": "BCT (Terminal 6)", "ko": "BCT 6부두", "kind": "pier"},
    {"id": "dgt-terminal", "lat": 35.0800, "lon": 128.7650, "en": "DGT Automated (T7)", "ko": "DGT 서컨 완전자동화", "kind": "pier"},
    {"id": "new-port-basin", "lat": 35.0735, "lon": 128.8120, "en": "Busan New Port Basin", "ko": "부산신항 내항", "kind": "channel"},
    {"id": "gadeok-channel", "lat": 35.0420, "lon": 128.7980, "en": "Gadeokdo Approach Channel", "ko": "가덕수도 진입항로", "kind": "channel"},
    {"id": "gadeokdo", "lat": 35.0440, "lon": 128.8360, "en": "Gadeokdo Island", "ko": "가덕도", "kind": "island"},
    # Jinudo sits at the Nakdong mouth west of Gadeokdo. It is merged into the mainland land polygon
    # (no separate island ring in this clip), so it had no label while every other geography did:
    # "Jinudo has no label. Gadeokdo Island is the only geographic label" (operating review
    # 2026-12-10). Named at its centre, 35.0450 N 128.8760 E.
    {"id": "jinudo", "lat": 35.0450, "lon": 128.8760, "en": "Jinudo", "ko": "진우도", "kind": "island"},
    {"id": "ungdong-logistics", "lat": 35.0910, "lon": 128.8140, "en": "Ungdong Logistics", "ko": "웅동 배후단지", "kind": "park"},
    {"id": "new-port-rail", "lat": 35.0875, "lon": 128.8440, "en": "Busan New Port Rail Yard", "ko": "부산신항역 철도기지", "kind": "station"},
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
