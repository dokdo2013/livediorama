#!/usr/bin/env python3
"""Compile OpenStreetMap geometry + live Open Waters AIS replay snapshot for
LiveDiorama Scene 6: Port of Rotterdam (NLRTM, Waalhaven / Eemhaven / Nieuwe Maas / Erasmus Bridge)."""
import datetime
import json
import math
import sys
import time
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

from maritime_land import assign_holes, is_underground, multipolygon_rings

# Port of Rotterdam core maritime hub: Waalhaven, Maashaven, Nieuwe Maas, Erasmus Bridge, Kop van Zuid
S, W, N, E = 51.883, 4.412, 51.918, 4.504
UA = "LiveDiorama/0.6 (https://diorama24.live; open-source)"

OVERPASS_QUERY = f"""
[out:json][timeout:120];
(
  way["natural"="water"]({S},{W},{N},{E});
  relation["natural"="water"]({S},{W},{N},{E});
  way["man_made"~"pier|breakwater"]({S},{W},{N},{E});
  node["man_made"="crane"]({S},{W},{N},{E});
  node["seamark:type"]({S},{W},{N},{E});
  way["landuse"~"industrial|port|commercial"]({S},{W},{N},{E});
  way["leisure"="park"]({S},{W},{N},{E});
  way["highway"~"motorway|trunk|primary|secondary"]({S},{W},{N},{E});
  way["railway"~"rail|light_rail|subway"]({S},{W},{N},{E});
  way["building"~"industrial|warehouse|commercial|office|public|transportation"]({S},{W},{N},{E});
);
(._;>;);
out body;
"""

nodes = {}
ways = {}
relations = {}

ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
]
# --map-only rebuilds map-osm.json without re-recording the AIS replay.
# --cache=DIR keeps/reuses the raw Overpass answer.
CACHE = next((a.split("=", 1)[1] for a in sys.argv[1:] if a.startswith("--cache=")), None)
cache_file = Path(CACHE) / "rotterdam-port.overpass.json" if CACHE else None
ov = None
if cache_file and cache_file.exists():
    ov = json.loads(cache_file.read_text())
for ep in ([] if ov else ENDPOINTS):
    try:
        print(f"Fetching Rotterdam Port from {ep}...")
        req = urllib.request.Request(
            ep,
            data=OVERPASS_QUERY.encode("utf-8"),
            headers={"User-Agent": UA, "Content-Type": "text/plain; charset=utf-8"},
        )
        with urllib.request.urlopen(req, timeout=120) as resp:
            body = resp.read()
        ov = json.loads(body.decode("utf-8"))
        if len(ov.get("elements") or []) < 10:
            raise RuntimeError("empty answer")
        if cache_file:
            cache_file.parent.mkdir(parents=True, exist_ok=True)
            cache_file.write_bytes(body)
        break
    except Exception as e:
        print(f"  mirror failed ({ep}): {e}")
if not ov:
    raise SystemExit("Overpass failed")

for el in ov.get("elements", []):
    et = el.get("type")
    if et == "node":
        nodes[str(el["id"])] = (round(float(el["lon"]), 5), round(float(el["lat"]), 5), el.get("tags", {}))
    elif et == "way":
        ways[str(el["id"])] = ([str(n) for n in el.get("nodes", [])], el.get("tags", {}))
    elif et == "relation":
        members = [(m.get("type"), str(m.get("ref")), m.get("role", "")) for m in el.get("members", [])]
        relations[str(el["id"])] = (members, el.get("tags", {}))
print(f"Loaded Overpass Rotterdam: {len(nodes)} nodes, {len(ways)} ways, {len(relations)} rels")


def dp_simplify(pts, eps=0.00004):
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


def resolve_pts(nds, eps=0.00004):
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
        for _ in range(80):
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
            rings.append(dp_simplify(chain, 0.00005))
    return rings


# Base land polygon covering the entire Rotterdam bbox; Nieuwe Maas / Waalhaven / Eemhaven water polygons carve the basins!
pad_w, pad_s, pad_e, pad_n = W - 0.04, S - 0.04, E + 0.04, N + 0.04
layers = {
    "landPolygons": [
        {"pts": [[pad_w, pad_s], [pad_e, pad_s], [pad_e, pad_n], [pad_w, pad_n], [pad_w, pad_s]], "closed": True}
    ],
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

for nid, (lon, lat, tags) in nodes.items():
    if not tags:
        continue
    if tags.get("man_made") == "crane":
        layers["cranes"].append({"pt": [lon, lat]})
    elif tags.get("seamark:type"):
        layers["seamarks"].append({
            "pt": [lon, lat],
            "kind": tags.get("seamark:type", "buoy"),
            "color": tags.get("seamark:buoy_lateral:colour") or tags.get("seamark:light:colour") or "white",
            "name": tags.get("seamark:name") or tags.get("name") or "",
        })

# River / harbor basin water multipolygons (Nieuwe Maas, Waalhaven, Eemhaven, Maashaven, Rijnhaven)
for rid, (members, tags) in relations.items():
    if tags.get("type") != "multipolygon":
        continue
    if tags.get("natural") == "water" or tags.get("waterway") == "riverbank":
        # Inner rings are islands inside the water: keep them as holes so they stay land.
        mem = [(role, ref) for mtype, ref, role in members if mtype == "way"]
        outers, inners = multipolygon_rings(mem, {k: v[0] for k, v in ways.items()})
        as_pts = lambda ids: [list(nodes[n][:2]) for n in ids if n in nodes]
        for outer, holes in assign_holes([as_pts(o) for o in outers], [as_pts(i) for i in inners]):
            item = {"pts": dp_simplify(outer, 0.00005), "closed": True}
            if holes:
                item["holes"] = [dp_simplify(h, 0.00004) for h in holes]
            layers["waterPolygons"].append(item)

dropped_underground = 0
for wid, (nds, tags) in ways.items():
    if not tags:
        continue
    if tags.get("natural") == "water" or tags.get("waterway") == "riverbank":
        pts = resolve_pts(nds, eps=0.00004)
        if len(pts) >= 4 and pts[0] == pts[-1]:
            layers["waterPolygons"].append({"pts": pts, "closed": True})
        continue
    if tags.get("man_made") == "pier":
        pts = resolve_pts(nds, eps=0.00003)
        if pts:
            layers["piers"].append({"pts": pts, "closed": pts[0] == pts[-1]})
        continue
    if tags.get("landuse") in ("industrial", "port", "commercial", "grass", "forest", "recreation_ground") or tags.get("leisure") == "park":
        pts = resolve_pts(nds, eps=0.00006)
        if len(pts) >= 4 and pts[0] == pts[-1]:
            lons = [p[0] for p in pts]; lats = [p[1] for p in pts]
            if max(max(lons) - min(lons), max(lats) - min(lats)) >= 0.0014:
                layers["landuse"].append({"pts": pts, "closed": True, "kind": tags.get("landuse") or tags.get("leisure")})
        continue
    if (tags.get("railway") or tags.get("highway")) and is_underground(tags):
        dropped_underground += 1
        continue  # tunnel / layer<0: under the Nieuwe Maas, never on the water surface
    if tags.get("railway") in ("rail", "light_rail", "subway"):
        pts = resolve_pts(nds, eps=0.00004)
        if pts:
            layers["railways"].append({"pts": pts, "kind": tags["railway"]})
        continue
    if tags.get("bridge") == "yes" and tags.get("highway") in ("motorway", "trunk", "primary", "secondary", "tertiary"):
        pts = resolve_pts(nds, eps=0.00003)
        if pts:
            layers["bridges"].append({"pts": pts, "kind": tags["highway"]})
        continue
    if tags.get("highway") in ("motorway", "trunk", "primary", "secondary"):
        pts = resolve_pts(nds, eps=0.00005)
        if pts:
            layers["roads"].append({"pts": pts, "kind": tags["highway"]})
        continue
    if tags.get("building") and tags.get("building") != "no":
        pts = resolve_pts(nds, eps=0.00004)
        if len(pts) >= 4 and pts[0] == pts[-1]:
            lons = [p[0] for p in pts]; lats = [p[1] for p in pts]
            span = max(max(lons) - min(lons), max(lats) - min(lats))
            if span >= 0.00065 and len(layers["buildings"]) < 620:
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
                if tags.get("name"):
                    b["name"] = tags["name"]
                layers["buildings"].append(b)

# Water labels sit inside the mapped water: Maashaven at the centre of OSM relation 1727547, Waalhaven on
# its waterway (way 782692317), the Nieuwe Maas label mid-river, Erasmus Bridge over its navigation span
# (seamark node 4462104484). Checked against the scene's water polygons (docs/fidelity/rotterdam-port.md).
landmarks = [
    {"id": "rtm-erasmus", "lat": 51.9096, "lon": 4.4856, "en": "Erasmus Bridge", "ko": "에라스무스 다리", "kind": "bridge"},
    {"id": "rtm-waalhaven", "lat": 51.8919, "lon": 4.4409, "en": "Waalhaven Basin", "ko": "발하번 (Waalhaven)", "kind": "pier"},
    {"id": "rtm-eemhaven", "lat": 51.8940, "lon": 4.4060, "en": "Eemhaven Container Terminal", "ko": "엠하번 컨테이너 터미널", "kind": "terminal"},
    {"id": "rtm-nieuwe-maas", "lat": 51.9005, "lon": 4.4513, "en": "Nieuwe Maas Channel", "ko": "니우에 마스 수로", "kind": "channel"},
    {"id": "rtm-kop-van-zuid", "lat": 51.9068, "lon": 4.4910, "en": "Kop van Zuid & Cruise Terminal", "ko": "코프 판 자위트·크루즈터미널", "kind": "terminal"},
    {"id": "rtm-maashaven", "lat": 51.8978, "lon": 4.4861, "en": "Maashaven", "ko": "마스하번", "kind": "pier"},
]

out_map = {
    "scene": "rotterdam-port",
    "bbox": {"minLat": S, "minLon": W, "maxLat": N, "maxLon": E},
    "attribution": "Map data © OpenStreetMap contributors",
    "landmarks": landmarks,
    "layers": layers,
}
root_dir = Path(__file__).resolve().parent.parent
map_path = root_dir / "public/scenes/rotterdam-port/data/map-osm.json"
map_path.parent.mkdir(parents=True, exist_ok=True)
map_path.write_text(json.dumps(out_map, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
print(f"Wrote {map_path} ({map_path.stat().st_size / 1024:.1f} KB)")
for k, v in layers.items():
    print(f"  {k}: {len(v)}")
print(f"  dropped underground roads/rails: {dropped_underground}")
if "--map-only" in sys.argv:
    raise SystemExit(0)

# Record a fresh live Open Waters AIS snapshot for Rotterdam sample replay!
ais_url = f"https://ais.openwaters.io/v1/vessels?bbox={S},{W},{N},{E}&max_age=2h"
print(f"Recording live Rotterdam AIS snapshot from {ais_url}...")
req = urllib.request.Request(ais_url, headers={"User-Agent": UA, "Accept": "application/json"})
with urllib.request.urlopen(req, timeout=20) as resp:
    ais_data = json.loads(resp.read().decode("utf-8"))

vessels = []
for f in ais_data.get("features", [])[:70]:
    coords = f.get("geometry", {}).get("coordinates", [])
    props = f.get("properties", {})
    if len(coords) < 2:
        continue
    mmsi = int(props.get("mmsi") or 0)
    if not mmsi:
        continue
    vessels.append({
        "id": str(mmsi),
        "mmsi": mmsi,
        "name": (props.get("name") or f"MMSI {mmsi}").strip(),
        "flag": props.get("flag") or "NL",
        "shipType": int(props.get("ship_type") or props.get("type") or 70),
        "length": float(props.get("length") or 85),
        "beam": float(props.get("beam") or 14),
        "destination": (props.get("destination") or "NLRTM").strip(),
        "navStatus": props.get("nav_status"),
        "lon": round(float(coords[0]), 5),
        "lat": round(float(coords[1]), 5),
        "sog": float(props.get("sog") or 0),
        "cog": props.get("cog"),
        "heading": props.get("heading"),
        "seen": props.get("seen"),
        "source": "ais",
    })

replay = {
    "scene": "rotterdam-port",
    "recordedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
    "weather": None,
    "attribution": "Recorded live AIS snapshot via Open Waters AIS / AISHub (NLRTM)",
    "vessels": vessels,
}
rep_path = root_dir / "public/scenes/rotterdam-port/data/sample-replay.json"
rep_path.write_text(json.dumps(replay, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
print(f"Wrote {rep_path} ({rep_path.stat().st_size / 1024:.1f} KB, {len(vessels)} real Rotterdam vessels)")
