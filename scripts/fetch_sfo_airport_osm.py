#!/usr/bin/env python3
"""Compile high-precision OpenStreetMap airfield, multipolygon terminals, jet bridges,
intersecting parallel runways (28L/10R, 28R/10L, 01L/19R, 01R/19L), taxiways, aprons,
and San Francisco Bay shoreline for LiveDiorama Scene 8: San Francisco Int'l Airport (KSFO)."""
import datetime
import json
import math
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

# SFO Airport + San Francisco Bay approach corridor
S, W, N, E = 37.596, -122.410, 37.644, -122.342
TILES_X, TILES_Y = 3, 3
UA = "LiveDiorama/0.7 (https://diorama24.live; open-source)"

nodes = {}
ways = {}
relations = {}


def fetch_bbox(w0, s0, w1, s1, label, depth=0):
    url = f"https://api.openstreetmap.org/api/0.6/map?bbox={w0:.5f},{s0:.5f},{w1:.5f},{s1:.5f}"
    print(f"Fetching SFO tile {label}...")
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=55) as resp:
            root = ET.fromstring(resp.read())
    except urllib.error.HTTPError as exc:
        if exc.code == 400 and depth < 2:
            print(f"  Tile {label} exceeded 50k nodes (HTTP 400), subdividing 2x2...")
            mx, my = (w0 + w1) / 2, (s0 + s1) / 2
            fetch_bbox(w0, s0, mx, my, f"{label}.sw", depth + 1)
            fetch_bbox(mx, s0, w1, my, f"{label}.se", depth + 1)
            fetch_bbox(w0, my, mx, s1, f"{label}.nw", depth + 1)
            fetch_bbox(mx, my, w1, s1, f"{label}.ne", depth + 1)
            return
        raise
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
    time.sleep(0.35)


for iy in range(TILES_Y):
    for ix in range(TILES_X):
        w0 = W + (E - W) * ix / TILES_X
        w1 = W + (E - W) * (ix + 1) / TILES_X
        s0 = S + (N - S) * iy / TILES_Y
        s1 = S + (N - S) * (iy + 1) / TILES_Y
        fetch_bbox(w0, s0, w1, s1, f"({ix+1}/{TILES_X},{iy+1}/{TILES_Y})")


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
    segs = []
    for wid in way_ids:
        if wid not in ways:
            continue
        pts = [list(nodes[n][:2]) for n in ways[wid][0] if n in nodes]
        if len(pts) >= 2:
            segs.append(pts)
    rings = []
    used = [False] * len(segs)
    for i in range(len(segs)):
        if used[i]:
            continue
        used[i] = True
        chain = list(segs[i])
        for _ in range(60):
            if chain[0] == chain[-1] and len(chain) >= 4:
                break
            found = False
            for j in range(len(segs)):
                if used[j]:
                    continue
                s = segs[j]
                if chain[-1] == s[0]:
                    chain.extend(s[1:]); used[j] = True; found = True; break
                if chain[-1] == s[-1]:
                    chain.extend(list(reversed(s))[1:]); used[j] = True; found = True; break
                if chain[0] == s[-1]:
                    chain = s[:-1] + chain; used[j] = True; found = True; break
                if chain[0] == s[0]:
                    chain = list(reversed(s))[:-1] + chain; used[j] = True; found = True; break
            if not found:
                break
        if len(chain) >= 4:
            if chain[0] != chain[-1]:
                chain.append(chain[0])
            rings.append(dp_simplify(chain, 0.000025))
    return rings


def extract_hl(tags):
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
}

for nid, (lon, lat, tags) in nodes.items():
    if not tags:
        continue
    if tags.get("aeroway") == "gate":
        layers["gates"].append({"pt": [lon, lat], "ref": tags.get("ref") or ""})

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
        hl = extract_hl(tags)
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

for wid, (nds, tags) in ways.items():
    if not tags:
        continue
    if tags.get("natural") == "coastline":
        pts = resolve_pts(nds, eps=0.000035)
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
            w_raw = tags.get("width", "61").replace("m", "").strip()
            try:
                rw = float(w_raw)
            except ValueError:
                rw = 61.0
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
            lons = [p[0] for p in pts]; lats = [p[1] for p in pts]
            if max(max(lons) - min(lons), max(lats) - min(lats)) >= 0.0007:
                layers["parking"].append({"pts": pts, "closed": True})
        continue
    if tags.get("highway") in ("motorway", "motorway_link", "trunk", "primary", "secondary"):
        pts = resolve_pts(nds, eps=0.000035)
        if pts:
            layers["roads"].append({"pts": pts, "kind": tags["highway"]})
        continue
    if tags.get("leisure") == "park" or tags.get("landuse") in ("grass", "forest", "meadow"):
        pts = resolve_pts(nds, eps=0.00005)
        if len(pts) >= 4 and pts[0] == pts[-1]:
            lons = [p[0] for p in pts]; lats = [p[1] for p in pts]
            if max(max(lons) - min(lons), max(lats) - min(lats)) >= 0.001:
                layers["parks"].append({"pts": pts, "closed": True, "kind": tags.get("leisure") or tags.get("landuse")})
        continue
    if (tags.get("building") and tags.get("building") != "no") or aw in ("terminal", "hangar", "tower"):
        pts = resolve_pts(nds, eps=0.000022)
        if len(pts) >= 4 and pts[0] == pts[-1]:
            lons = [p[0] for p in pts]; lats = [p[1] for p in pts]
            span = max(max(lons) - min(lons), max(lats) - min(lats))
            is_airport_bldg = aw in ("terminal", "hangar", "tower") or (sum(lons) / len(lons) > -122.396)
            if (is_airport_bldg and span >= 0.00018) or span >= 0.00038:
                kind = aw if aw in ("terminal", "hangar", "tower") else tags.get("building", "yes")
                b = {"pts": pts, "closed": True, "kind": kind, "_prio": 0 if is_airport_bldg else 1, "_span": span}
                b.update(extract_hl(tags))
                if tags.get("name:en") or tags.get("name"):
                    b["name"] = tags.get("name:en") or tags.get("name")
                layers["buildings"].append(b)

# Sort buildings: airport terminals/hangars/towers first, then largest surrounding buildings, cap at 380
layers["buildings"].sort(key=lambda b: (b.get("_prio", 0), -b.get("_span", 1.0)))
layers["buildings"] = layers["buildings"][:380]
for b in layers["buildings"]:
    b.pop("_prio", None)
    b.pop("_span", None)

# Merge split OSM runway ways sharing the same ref into one continuous full-length centerline
rwy_groups = {}
for r in layers["runways"]:
    ref = r.get("ref") or ""
    if not ref:
        continue
    rwy_groups.setdefault(ref, []).append(r)

merged_runways = []
for ref, items in rwy_groups.items():
    all_pts = [pt for item in items for pt in item["pts"]]
    # Find the two farthest endpoints along the runway axis
    best_pair = (all_pts[0], all_pts[-1])
    best_d = -1.0
    for i in range(len(all_pts)):
        for j in range(i + 1, len(all_pts)):
            d = math.hypot(all_pts[i][0] - all_pts[j][0], all_pts[i][1] - all_pts[j][1])
            if d > best_d:
                best_d = d
                best_pair = (all_pts[i], all_pts[j])
    merged_runways.append({
        "pts": [best_pair[0], best_pair[1]],
        "closed": False,
        "ref": ref,
        "width": max(item.get("width", 61.0) for item in items),
    })
layers["runways"] = merged_runways

# Stitch real OSM coastline segments into a single razor-sharp San Francisco Bay water polygon
coast_segs = [list(c["pts"]) for c in layers["coastlines"] if len(c["pts"]) >= 2]
if coast_segs:
    used_c = [False] * len(coast_segs)
    best_chain = []
    for i in range(len(coast_segs)):
        if used_c[i]:
            continue
        used_c[i] = True
        chain = list(coast_segs[i])
        for _ in range(40):
            progressed = False
            for j in range(len(coast_segs)):
                if used_c[j]:
                    continue
                s = coast_segs[j]
                if chain[-1] == s[0]:
                    chain.extend(s[1:]); used_c[j] = True; progressed = True; break
                if chain[0] == s[-1]:
                    chain = s[:-1] + chain; used_c[j] = True; progressed = True; break
                if chain[-1] == s[-1]:
                    chain.extend(list(reversed(s))[1:]); used_c[j] = True; progressed = True; break
                if chain[0] == s[0]:
                    chain = list(reversed(s))[:-1] + chain; used_c[j] = True; progressed = True; break
            if not progressed:
                break
        if len(chain) > len(best_chain):
            best_chain = chain
    if len(best_chain) >= 6:
        # Close east into San Francisco Bay (ensuring south->north chain closes via NE and SE Bay corners)
        if best_chain[0][1] > best_chain[-1][1]:
            best_chain.reverse()
        bay_poly = best_chain + [
            [round(E + 0.035, 5), round(max(N + 0.02, best_chain[-1][1]), 5)],
            [round(E + 0.035, 5), round(min(S - 0.02, best_chain[0][1]), 5)],
            best_chain[0],
        ]
        layers["water"].insert(0, {"pts": bay_poly, "closed": True, "name": "San Francisco Bay"})

landmarks = [
    # Terminal labels sit on the area centroid of the mapped OSM terminal building (the earlier
    # hand-placed points fell on taxiways south of each building).
    {"id": "sfo-intl", "lat": 37.61563, "lon": -122.38924, "en": "International Terminal", "ko": "SFO 국제선 터미널", "kind": "terminal"},
    {"id": "sfo-t1", "lat": 37.61365, "lon": -122.38512, "en": "Harvey Milk Terminal 1", "ko": "제1터미널 (T1)", "kind": "terminal"},
    {"id": "sfo-t2", "lat": 37.61716, "lon": -122.38267, "en": "Terminal 2", "ko": "제2터미널 (T2)", "kind": "terminal"},
    {"id": "sfo-t3", "lat": 37.61903, "lon": -122.3869, "en": "Terminal 3 (United Hub)", "ko": "제3터미널 (유나이티드)", "kind": "terminal"},
    {"id": "sfo-tower", "lat": 37.6164, "lon": -122.3868, "en": "SFO Control Tower (67m)", "ko": "SFO 관제탑 (67m)", "kind": "station"},
    {"id": "sfo-rwy-28", "lat": 37.6165, "lon": -122.3650, "en": "Runways 28L & 28R (Bay Approach)", "ko": "활주로 28L·28R (만 평행 착륙)", "kind": "runway"},
    # 01 departures start at the SOUTH threshold of 01R (-122.38107, 37.60634); the label used to sit at
    # the north end, which is the 19L/19R threshold, and the review measured it as "the wrong end"
    # (SFO 2026-12-10). Offset just south of the threshold so it clears the runway surface.
    {"id": "sfo-rwy-01", "lat": 37.60474, "lon": -122.38047, "en": "Runways 01L & 01R (Departures)", "ko": "활주로 01L·01R (이륙)", "kind": "runway"},
]

root_dir = Path(__file__).resolve().parent.parent
out_map = {
    "scene": "san-francisco-airport",
    "domain": "aviation",
    "tower": {"lon": -122.3868, "lat": 37.6164, "height": 67},
    "bbox": {"minLat": S, "minLon": W, "maxLat": N, "maxLon": E},
    "attribution": "Map data © OpenStreetMap contributors",
    "landmarks": landmarks,
    "layers": layers,
}
map_path = root_dir / "public/scenes/san-francisco-airport/data/map-osm.json"
map_path.parent.mkdir(parents=True, exist_ok=True)
map_path.write_text(json.dumps(out_map, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
print(f"Wrote {map_path} ({map_path.stat().st_size / 1024:.1f} KB)")
for k, v in layers.items():
    print(f"  {k}: {len(v)}")

# Build iconic SFO dual parallel 28L/28R bay approaches + 01L/01R crosswind departures
rwy_map = {r["ref"]: (r["pts"][0], r["pts"][-1]) for r in layers["runways"] if r.get("ref")}
print("SFO runways:", list(rwy_map.keys()))


def lerp(a, b, t):
    return [round(a[0] + (b[0] - a[0]) * t, 5), round(a[1] + (b[1] - a[1]) * t, 5)]


def orient_toward(p0, p1, target_heading_east_west):
    # For 28L/28R (west-northwest heading ~298deg), start at east end (larger lon) -> end at west end (smaller lon)
    if target_heading_east_west == "wnw":
        return (p0, p1) if p0[0] > p1[0] else (p1, p0)
    # For 01L/01R (north-northeast heading ~28deg), start at south end (smaller lat) -> end at north end (larger lat)
    return (p0, p1) if p0[1] < p1[1] else (p1, p0)


def make_arrival(ref):
    p0, p1 = orient_toward(*rwy_map[ref], "wnw")
    return [
        [*lerp(p0, p1, -1.15), 490],
        [*lerp(p0, p1, -0.65), 270],
        [*lerp(p0, p1, -0.25), 100],
        [*lerp(p0, p1, 0.06), 14],
        [*lerp(p0, p1, 0.18), 0],
        [*lerp(p0, p1, 0.56), 0],
        [*lerp(p0, p1, 0.78), 0],
    ]


def make_departure(ref):
    p0, p1 = orient_toward(*rwy_map[ref], "nne")
    return [
        [*lerp(p0, p1, 0.04), 0],
        [*lerp(p0, p1, 0.36), 0],
        [*lerp(p0, p1, 0.65), 0],
        [*lerp(p0, p1, 0.90), 58],
        [*lerp(p0, p1, 1.35), 260],
        [*lerp(p0, p1, 1.85), 540],
        [*lerp(p0, p1, 2.30), 790],
    ]


r28l = next((k for k in rwy_map if "28L" in k), None)
r28r = next((k for k in rwy_map if "28R" in k), None)
r01l = next((k for k in rwy_map if "01L" in k or "1L" in k), None)
r01r = next((k for k in rwy_map if "01R" in k or "1R" in k), None)

flights = []
if r28l and r28r:
    # Iconic side-by-side simultaneous bay approaches on 28L & 28R!
    flights.extend([
        {"id": "sfo-ual893", "callsign": "UAL893", "aircraftType": "B77W", "airline": "United Airlines", "route": "ICN → SFO", "runway": "28R", "mode": "arrival", "phaseOffset": 0.12, "speedKt": 148, "waypoints": make_arrival(r28r)},
        {"id": "sfo-asa923", "callsign": "ASA923", "aircraftType": "A21N", "airline": "Alaska Airlines", "route": "SEA → SFO", "runway": "28L", "mode": "arrival", "phaseOffset": 0.15, "speedKt": 142, "waypoints": make_arrival(r28l)},
        {"id": "sfo-kal023", "callsign": "KAL023", "aircraftType": "B789", "airline": "Korean Air", "route": "ICN → SFO", "runway": "28R", "mode": "arrival", "phaseOffset": 0.48, "speedKt": 146, "waypoints": make_arrival(r28r)},
        {"id": "sfo-sia032", "callsign": "SIA032", "aircraftType": "A359", "airline": "Singapore Airlines", "route": "SIN → SFO", "runway": "28L", "mode": "arrival", "phaseOffset": 0.52, "speedKt": 150, "waypoints": make_arrival(r28l)},
        {"id": "sfo-dlh454", "callsign": "DLH454", "aircraftType": "A388", "airline": "Lufthansa", "route": "FRA → SFO", "runway": "28R", "mode": "arrival", "phaseOffset": 0.80, "speedKt": 152, "waypoints": make_arrival(r28r)},
        {"id": "sfo-dal412", "callsign": "DAL412", "aircraftType": "B738", "airline": "Delta Air Lines", "route": "JFK → SFO", "runway": "28L", "mode": "arrival", "phaseOffset": 0.84, "speedKt": 144, "waypoints": make_arrival(r28l)},
    ])
if r01l and r01r:
    flights.extend([
        {"id": "sfo-ual837", "callsign": "UAL837", "aircraftType": "B789", "airline": "United Airlines", "route": "SFO → NRT", "runway": "01R", "mode": "departure", "phaseOffset": 0.06, "speedKt": 162, "waypoints": make_departure(r01r)},
        {"id": "sfo-ana007", "callsign": "ANA007", "aircraftType": "B77W", "airline": "ANA", "route": "SFO → HND", "runway": "01L", "mode": "departure", "phaseOffset": 0.34, "speedKt": 164, "waypoints": make_departure(r01l)},
        {"id": "sfo-aar211", "callsign": "AAR211", "aircraftType": "A359", "airline": "Asiana Airlines", "route": "SFO → ICN", "runway": "01R", "mode": "departure", "phaseOffset": 0.62, "speedKt": 160, "waypoints": make_departure(r01r)},
        {"id": "sfo-ual1980", "callsign": "UAL1980", "aircraftType": "B738", "airline": "United Airlines", "route": "SFO → LAX", "runway": "01L", "mode": "departure", "phaseOffset": 0.88, "speedKt": 152, "waypoints": make_departure(r01l)},
    ])

flights.extend([
    {
        "id": "sfo-skw6019",
        "callsign": "SKW6019",
        "aircraftType": "E75L",
        "airline": "United Express",
        "route": "T3 → RWY 01L",
        "runway": "Taxiway",
        "mode": "taxi",
        "phaseOffset": 0.25,
        "speedKt": 20,
        "waypoints": [[-122.3835, 37.6188, 0], [-122.3795, 37.6175, 0], [-122.3770, 37.6140, 0]],
    },
    {
        "id": "sfo-ual1845",
        "callsign": "UAL1845",
        "aircraftType": "B38M",
        "airline": "United Airlines",
        "route": "Intl G → RWY 01R",
        "runway": "Taxiway",
        "mode": "taxi",
        "phaseOffset": 0.65,
        "speedKt": 20,
        "waypoints": [[-122.3885, 37.6180, 0], [-122.3832, 37.6138, 0], [-122.3788, 37.6112, 0]],
    },
])

out_fl = {
    "scene": "san-francisco-airport",
    "domain": "aviation",
    "recordedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
    "attribution": "Airfield geometry © OpenStreetMap contributors; SFO 28L/28R bay approach + live ADS-B hybrid",
    "flights": flights,
}
fl_path = root_dir / "public/scenes/san-francisco-airport/data/sample-flights.json"
fl_path.write_text(json.dumps(out_fl, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
print(f"Wrote {fl_path} ({fl_path.stat().st_size / 1024:.1f} KB, {len(flights)} flights)")
