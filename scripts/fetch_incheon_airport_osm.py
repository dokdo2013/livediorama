#!/usr/bin/env python3
"""Compile high-precision OpenStreetMap airfield, multipolygon terminals (T1, Concourse, T2),
jet bridges, 4 parallel runways, taxiways, aprons, coastline/island land, and control tower
for LiveDiorama Scene 5: Incheon International Airport (RKSI / ICN)."""
import json
import math
import time
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

# Full Yeongjongdo airfield envelope (covers all 4 runways + T1/T2 + surrounding West Sea coastline)
S, W, N, E = 37.430, 126.398, 37.496, 126.488
TILES_X, TILES_Y = 2, 2
UA = "LiveDiorama/0.6 (https://diorama24.live; open-source)"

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
        print(f"Fetching Incheon Airport tile ({ix+1}/{TILES_X}, {iy+1}/{TILES_Y})...")
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=55) as resp:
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
                rid = el.attrib["id"]
                if rid in relations:
                    continue
                members = [
                    (c.attrib.get("type"), c.attrib.get("ref"), c.attrib.get("role", ""))
                    for c in el
                    if c.tag == "member"
                ]
                rtags = {c.attrib["k"]: c.attrib["v"] for c in el if c.tag == "tag"}
                relations[rid] = (members, rtags)
        time.sleep(0.4)


def dp_simplify(pts, eps=0.000025):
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


def resolve_pts(nds, eps=0.000025):
    pts = [list(nodes[n][:2]) for n in nds if n in nodes]
    if len(pts) < 2:
        return []
    return dp_simplify(pts, eps) if eps > 0 else pts


def stitch_outer_rings(way_ids):
    """Assemble closed outer rings from OSM multipolygon member ways."""
    segs = []
    for wid in way_ids:
        if wid not in ways:
            continue
        nds = ways[wid][0]
        pts = [list(nodes[n][:2]) for n in nds if n in nodes]
        if len(pts) >= 2:
            segs.append(pts)
    rings = []
    used = [False] * len(segs)
    for i in range(len(segs)):
        if used[i]:
            continue
        used[i] = True
        chain = list(segs[i])
        for _ in range(40):
            if chain[0] == chain[-1] and len(chain) >= 4:
                break
            found = False
            for j in range(len(segs)):
                if used[j]:
                    continue
                s = segs[j]
                if chain[-1] == s[0]:
                    chain.extend(s[1:])
                    used[j] = True
                    found = True
                    break
                if chain[-1] == s[-1]:
                    chain.extend(list(reversed(s))[1:])
                    used[j] = True
                    found = True
                    break
                if chain[0] == s[-1]:
                    chain = s[:-1] + chain
                    used[j] = True
                    found = True
                    break
                if chain[0] == s[0]:
                    chain = list(reversed(s))[:-1] + chain
                    used[j] = True
                    found = True
                    break
            if not found:
                break
        if len(chain) >= 4:
            if chain[0] != chain[-1]:
                chain.append(chain[0])
            rings.append(dp_simplify(chain, 0.00002))
    return rings


def extract_height_levels(tags):
    out = {}
    raw_h = tags.get("height", "").replace("m", "").strip()
    if raw_h:
        try:
            hv = round(float(raw_h.split()[0]), 1)
            if 2 <= hv <= 400:
                out["height"] = hv
        except ValueError:
            pass
    raw_lvl = tags.get("building:levels", "").strip()
    if raw_lvl:
        try:
            lv = round(float(raw_lvl.split(";")[0]), 1)
            if 1 <= lv <= 120:
                out["levels"] = lv
        except ValueError:
            pass
    return out


layers = {
    "coastlines": [],
    "water": [],
    "runways": [],
    "taxiways": [],
    "aprons": [],
    "jetBridges": [],
    "roads": [],
    "parking": [],
    "parks": [],
    "buildings": [],
    "gates": [],
    "remoteStands": [],
}

for nid, (lon, lat, tags) in nodes.items():
    if not tags:
        continue
    if tags.get("aeroway") == "gate":
        gate = {
            "pt": [lon, lat],
            "ref": tags.get("ref") or "",
        }
        # A mapped gate direction (compass degrees it faces) is evidence the
        # planner prefers over a wall normal; keep it when OSM has one.
        raw_dir = (tags.get("direction") or "").strip()
        try:
            if raw_dir:
                gate["direction"] = round(float(raw_dir.split(";")[0]), 1)
        except ValueError:
            pass
        layers["gates"].append(gate)

# 1. Extract multipolygon relations (crucial for T1, Concourse, T2 main terminal halls & large aprons)
for rid, (members, tags) in relations.items():
    if tags.get("type") != "multipolygon":
        continue
    aw = tags.get("aeroway")
    bld = tags.get("building")
    outer_wids = [ref for mtype, ref, role in members if mtype == "way" and role in ("outer", "")]
    if not outer_wids:
        continue

    if (bld and bld != "no") or aw in ("terminal", "hangar", "tower"):
        kind = aw if aw in ("terminal", "hangar", "tower") else bld
        hl = extract_height_levels(tags)
        name = tags.get("name:en") or tags.get("name") or ""
        for ring in stitch_outer_rings(outer_wids):
            b = {"pts": ring, "closed": True, "kind": kind}
            b.update(hl)
            if name:
                b["name"] = name
            layers["buildings"].append(b)
    elif aw == "apron":
        for ring in stitch_outer_rings(outer_wids):
            layers["aprons"].append({"pts": ring, "closed": True, "name": tags.get("name") or ""})
    elif tags.get("natural") == "water":
        for ring in stitch_outer_rings(outer_wids):
            layers["water"].append({"pts": ring, "closed": True})

# 2. Extract ways
for wid, (nds, tags) in ways.items():
    if not tags:
        continue
    if tags.get("natural") == "coastline":
        pts = resolve_pts(nds, eps=0.00004)
        if pts:
            layers["coastlines"].append({"pts": pts, "closed": pts[0] == pts[-1]})
        continue
    if tags.get("natural") == "water":
        pts = resolve_pts(nds, eps=0.00004)
        if len(pts) >= 4 and pts[0] == pts[-1]:
            layers["water"].append({"pts": pts, "closed": True})
        continue

    aw = tags.get("aeroway")
    if aw == "runway":
        pts = resolve_pts(nds, eps=0.000018)
        if pts:
            w_raw = tags.get("width", "60").replace("m", "").strip()
            try:
                rw = float(w_raw)
            except ValueError:
                rw = 60.0
            layers["runways"].append({
                "pts": pts,
                "closed": pts[0] == pts[-1],
                "ref": tags.get("ref") or "",
                "width": rw,
            })
        continue
    if aw == "taxiway":
        pts = resolve_pts(nds, eps=0.000022)
        if pts:
            layers["taxiways"].append({"pts": pts, "ref": tags.get("ref") or ""})
        continue
    if aw == "jet_bridge" or tags.get("building") == "bridge":
        pts = resolve_pts(nds, eps=0.00001)
        if pts:
            layers["jetBridges"].append({"pts": pts, "closed": pts[0] == pts[-1]})
        continue
    if aw == "apron":
        pts = resolve_pts(nds, eps=0.00003)
        if len(pts) >= 4 and pts[0] == pts[-1]:
            layers["aprons"].append({"pts": pts, "closed": True, "name": tags.get("name") or ""})
        continue
    if tags.get("amenity") == "parking":
        pts = resolve_pts(nds, eps=0.00004)
        if len(pts) >= 4 and pts[0] == pts[-1]:
            lons = [p[0] for p in pts]
            lats = [p[1] for p in pts]
            if max(max(lons) - min(lons), max(lats) - min(lats)) >= 0.0008:
                layers["parking"].append({"pts": pts, "closed": True})
        continue
    if tags.get("highway") in ("motorway", "motorway_link", "trunk", "trunk_link", "primary", "secondary"):
        pts = resolve_pts(nds, eps=0.000035)
        if pts:
            layers["roads"].append({"pts": pts, "kind": tags["highway"]})
        continue
    if tags.get("leisure") == "park" or tags.get("landuse") in ("grass", "forest", "meadow"):
        pts = resolve_pts(nds, eps=0.00005)
        if len(pts) >= 4 and pts[0] == pts[-1]:
            lons = [p[0] for p in pts]
            lats = [p[1] for p in pts]
            if max(max(lons) - min(lons), max(lats) - min(lats)) >= 0.001:
                layers["parks"].append({"pts": pts, "closed": True, "kind": tags.get("leisure") or tags.get("landuse")})
        continue
    if (tags.get("building") and tags.get("building") != "no") or aw in ("terminal", "hangar", "tower"):
        pts = resolve_pts(nds, eps=0.000022)
        if len(pts) >= 4 and pts[0] == pts[-1]:
            lons = [p[0] for p in pts]
            lats = [p[1] for p in pts]
            if max(max(lons) - min(lons), max(lats) - min(lats)) >= 0.00035:
                kind = aw if aw in ("terminal", "hangar", "tower") else tags.get("building", "yes")
                b = {"pts": pts, "closed": True, "kind": kind}
                b.update(extract_height_levels(tags))
                if tags.get("name:en") or tags.get("name"):
                    b["name"] = tags.get("name:en") or tags.get("name")
                layers["buildings"].append(b)

# 3. Extract real OSM remote & cargo parking_position stands (ref >= 300: e.g. 361-376, 501-517, 601-647, 701-711)
# Kept in a separate remoteStands layer so passenger terminal jet-bridge gate planning stays untouched.
import re as _re
_COS_LAT = math.cos(math.radians(37.46))

def _compass_deg(p0, p1):
    dx = (p1[0] - p0[0]) * _COS_LAT * 111320.0
    dy = (p1[1] - p0[1]) * 111320.0
    if math.hypot(dx, dy) < 1e-3:
        return None
    return round((math.degrees(math.atan2(dx, dy)) + 360.0) % 360.0, 1)

def _nearest_taxi_vec(lon, lat):
    best_d = float("inf")
    best_pt = None
    for tw in layers["taxiways"]:
        for p in tw["pts"]:
            dx = (lon - p[0]) * _COS_LAT * 111320.0
            dy = (lat - p[1]) * 111320.0
            d = math.hypot(dx, dy)
            if d < best_d:
                best_d = d
                best_pt = p
    return best_pt, best_d

_gate_refs = {g["ref"] for g in layers["gates"] if g.get("ref")}
_remote_by_ref = {}

# Prefer OSM parking_position ways (shortest lead-in segment gives exact nose-in stop point & heading)
for wid, (nds, tags) in ways.items():
    if tags.get("aeroway") != "parking_position":
        continue
    ref = (tags.get("ref") or "").strip()
    m = _re.match(r"^(\d+)", ref)
    if not m or int(m.group(1)) < 300 or ref in _gate_refs:
        continue
    pts = [list(nodes[n][:2]) for n in nds if n in nodes]
    if len(pts) < 2:
        continue
    # Walk back ~15m from the nose-in stop point pts[-1] for stable heading
    hdg = _compass_deg(pts[-2], pts[-1]) or _compass_deg(pts[0], pts[-1])
    if hdg is None:
        continue
    # Center the airframe ~22m behind the nose stop bar along the parking line
    rad = math.radians(hdg)
    cx = pts[-1][0] - (math.sin(rad) * 22.0) / (_COS_LAT * 111320.0)
    cy = pts[-1][1] - (math.cos(rad) * 22.0) / 111320.0
    # Prefer the shorter specific lead-in way when OSM has both short & long lead-ins for the same ref
    way_len = sum(
        math.hypot((pts[i][0] - pts[i - 1][0]) * _COS_LAT * 111320.0, (pts[i][1] - pts[i - 1][1]) * 111320.0)
        for i in range(1, len(pts))
    )
    prev = _remote_by_ref.get(ref)
    if prev is None or way_len < prev[0]:
        kind = "cargo" if int(m.group(1)) >= 600 else "remote"
        _remote_by_ref[ref] = (way_len, {"pt": [round(cx, 5), round(cy, 5)], "ref": ref, "headingDeg": hdg, "kind": kind})

# Add node-only parking_positions (Cargo Terminal 601-647, 701-711, 831-834, 901)
for nid, (lon, lat, tags) in nodes.items():
    if tags.get("aeroway") != "parking_position":
        continue
    ref = (tags.get("ref") or "").strip()
    m = _re.match(r"^(\d+)", ref)
    if not m or int(m.group(1)) < 300 or ref in _gate_refs or ref in _remote_by_ref:
        continue
    hdg = None
    raw_dir = (tags.get("direction") or "").strip()
    if raw_dir:
        try:
            hdg = round(float(raw_dir.split(";")[0]) % 360.0, 1)
        except ValueError:
            hdg = None
    if hdg is None:
        # Face away from the nearest taxiway centerline (nose-in toward cargo terminal/apron edge)
        tpt, td = _nearest_taxi_vec(lon, lat)
        if tpt is not None and td > 3.0:
            hdg = _compass_deg(tpt, [lon, lat])
    if hdg is None:
        hdg = 144.0 if int(m.group(1)) >= 600 else 150.0
    kind = "cargo" if int(m.group(1)) >= 600 else "remote"
    _remote_by_ref[ref] = (0.0, {"pt": [lon, lat], "ref": ref, "headingDeg": hdg, "kind": kind})

layers["remoteStands"] = [v[1] for _, v in sorted(_remote_by_ref.items(), key=lambda kv: kv[0])]

# T2 South Remote Apron / De-icing Pad (OSM parking_position 367-373, taxilanes RA/RB/RC/RF):
# OSM maps the taxilanes and remote stand lines inside the T2 courtyard without an enclosing aeroway=apron polygon.
layers["aprons"].append({
    "pts": [
        [126.44138, 37.46326],
        [126.43807, 37.46698],
        [126.43374, 37.46456],
        [126.43705, 37.46084],
        [126.44138, 37.46326],
    ],
    "closed": True,
    "name": "T2 South Remote Apron (367-373)",
})

# Main ATC tower: OSM node 3955261484 (aeroway=tower), 100.4 m per the Incheon Airport official blog.
# Apron tower: OSM node 14418350840. Runway labels sit on each centreline, 450 m in from the threshold
# of the first designator; the cargo label on the mean of the named cargo terminal buildings.
# Evidence: docs/fidelity/incheon-airport.md
landmarks = [
    {"id": "icn-t1", "lat": 37.4488, "lon": 126.4515, "en": "Terminal 1 (T1)", "ko": "제1여객터미널 (T1)", "kind": "terminal"},
    {"id": "icn-concourse", "lat": 37.4562, "lon": 126.4455, "en": "Boarding Concourse", "ko": "탑승동", "kind": "concourse"},
    {"id": "icn-t2", "lat": 37.4683, "lon": 126.4342, "en": "Terminal 2 (T2)", "ko": "제2여객터미널 (T2)", "kind": "terminal"},
    {"id": "icn-tower", "lat": 37.4609978, "lon": 126.4405567, "en": "ICN Control Tower (100.4m)", "ko": "인천공항 관제탑 (100.4m)", "kind": "station"},
    {"id": "icn-apron-tower", "lat": 37.4564881, "lon": 126.4446284, "en": "Concourse Apron Tower", "ko": "탑승동 계류장 관제탑", "kind": "tower"},
    {"id": "icn-cargo", "lat": 37.4665, "lon": 126.4657, "en": "Cargo Terminal Complex", "ko": "화물터미널 단지", "kind": "pier"},
    {"id": "icn-rwy-15l", "lat": 37.48062, "lon": 126.44313, "en": "Runway 15L / 33R", "ko": "활주로 15L / 33R", "kind": "runway"},
    {"id": "icn-rwy-15r", "lat": 37.47846, "lon": 126.43932, "en": "Runway 15R / 33L", "ko": "활주로 15R / 33L", "kind": "runway"},
    {"id": "icn-rwy-16l", "lat": 37.4695, "lon": 126.41854, "en": "Runway 16L / 34R", "ko": "활주로 16L / 34R", "kind": "runway"},
    {"id": "icn-rwy-16r", "lat": 37.46551, "lon": 126.41632, "en": "Runway 16R / 34L", "ko": "활주로 16R / 34L", "kind": "runway"}
]

out = {
    "scene": "incheon-airport",
    "domain": "aviation",
    "tower": {"lon": 126.4405567, "lat": 37.4609978, "height": 100.4},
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
