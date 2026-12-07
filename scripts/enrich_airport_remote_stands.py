#!/usr/bin/env python3
"""Enrich airport map-osm.json bundles with real OSM aeroway=parking_position stands
into the optional `layers.remoteStands` array without altering existing `layers.gates`,
`layers.jetBridges`, `layers.buildings`, or any other layer.

Only adds stands whose normalized ref is NOT already in `layers.gates` and whose world
position is >= 18 m from any existing gate node (preventing duplicates on terminal walls).
"""
import json
import math
import re
import sys
import time
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
UA = "LiveDiorama/0.7 (https://diorama24.live; open-source)"


def norm_ref(val: str) -> str:
    s = re.sub(r"\s+", "", (val or "").strip().upper())
    s = re.sub(r"^(\D*)0+(\d)", r"\1\2", s)
    return s


def is_valid_stand_ref(ref: str) -> bool:
    if not ref or len(ref) > 6:
        return False
    # Skip multi-stand composite tags like "1 1A" or "A26 A28" or non-alphanumeric noise
    return bool(re.match(r"^[A-Z0-9]{1,6}$", ref))


def fetch_overpass_parking_positions(bbox: dict):
    """Fast targeted Overpass query fetching ONLY aeroway=parking_position nodes & ways."""
    import urllib.parse
    S, W, N, E = bbox["minLat"], bbox["minLon"], bbox["maxLat"], bbox["maxLon"]
    q = f"""[out:json][timeout:25];
(
  node["aeroway"="parking_position"]({S:.5f},{W:.5f},{N:.5f},{E:.5f});
  way["aeroway"="parking_position"]({S:.5f},{W:.5f},{N:.5f},{E:.5f});
);
out body;
>;
out skel qt;"""
    endpoints = [
        "https://overpass.kumi.systems/api/interpreter",
        "https://overpass-api.de/api/interpreter",
        "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    ]
    data = ("data=" + urllib.parse.quote(q)).encode("utf-8")
    for ep in endpoints:
        try:
            req = urllib.request.Request(ep, data=data, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=25) as resp:
                j = json.loads(resp.read().decode("utf-8"))
            nodes, ways = {}, {}
            for el in j.get("elements", []):
                if el.get("type") == "node":
                    nodes[str(el["id"])] = (round(float(el["lon"]), 5), round(float(el["lat"]), 5), el.get("tags") or {})
                elif el.get("type") == "way":
                    ways[str(el["id"])] = ([str(n) for n in el.get("nodes", [])], el.get("tags") or {})
            if nodes or ways:
                print(f"  overpass ({ep.split('/')[2]}): {len(nodes)} nodes, {len(ways)} ways")
                return nodes, ways
        except Exception as ex:
            print(f"  overpass {ep.split('/')[2]} err: {ex}")
    return None


def fetch_osm_parking_positions(bbox: dict, grid: int = 2, depth: int = 0):
    if depth == 0:
        ov = fetch_overpass_parking_positions(bbox)
        if ov is not None:
            return ov
    S, W, N, E = bbox["minLat"], bbox["minLon"], bbox["maxLat"], bbox["maxLon"]
    if depth == 0:
        clat, clon = (S + N) / 2.0, (W + E) / 2.0
        # Clamp to airfield core (+/- 0.025 lat, +/- 0.036 lon) to stay under OSM 0.6 node limit
        s0, n0 = max(S, clat - 0.025), min(N, clat + 0.025)
        w0, e0 = max(W, clon - 0.036), min(E, clon + 0.036)
    else:
        s0, w0, n0, e0 = S, W, N, E
    nodes = {}
    ways = {}
    for iy in range(grid):
        for ix in range(grid):
            tw0 = w0 + (e0 - w0) * ix / grid
            tw1 = w0 + (e0 - w0) * (ix + 1) / grid
            ts0 = s0 + (n0 - s0) * iy / grid
            ts1 = s0 + (n0 - s0) * (iy + 1) / grid
            url = f"https://api.openstreetmap.org/api/0.6/map?bbox={tw0:.5f},{ts0:.5f},{tw1:.5f},{ts1:.5f}"
            try:
                req = urllib.request.Request(url, headers={"User-Agent": UA})
                with urllib.request.urlopen(req, timeout=20) as resp:
                    root = ET.fromstring(resp.read())
                for el in root:
                    if el.tag == "node":
                        tags = {c.attrib["k"]: c.attrib["v"] for c in el if c.tag == "tag"}
                        nodes[el.attrib["id"]] = (round(float(el.attrib["lon"]), 5), round(float(el.attrib["lat"]), 5), tags)
                    elif el.tag == "way":
                        wid = el.attrib["id"]
                        if wid not in ways:
                            nds = [c.attrib["ref"] for c in el if c.tag == "nd"]
                            tags = {c.attrib["k"]: c.attrib["v"] for c in el if c.tag == "tag"}
                            ways[wid] = (nds, tags)
            except Exception as ex:
                # Subdivide dense urban tile at most once (2x2 sub-tiles)
                if depth < 1:
                    sub_n, sub_w = fetch_osm_parking_positions(
                        {"minLat": ts0, "minLon": tw0, "maxLat": ts1, "maxLon": tw1},
                        grid=2,
                        depth=depth + 1,
                    )
                    nodes.update(sub_n)
                    ways.update(sub_w)
                else:
                    print(f"  WARN tile ({ix},{iy}) skipped: {ex}")
            time.sleep(0.2)
    return nodes, ways


def enrich_scene(scene_id: str, grid: int = 2):
    path = ROOT / "public/scenes" / scene_id / "data/map-osm.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    layers = data["layers"]
    bb = data["bbox"]
    cos_lat = math.cos(math.radians((bb["minLat"] + bb["maxLat"]) / 2.0))

    def dist_m(p0, p1):
        return math.hypot((p1[0] - p0[0]) * cos_lat * 111320.0, (p1[1] - p0[1]) * 111320.0)

    def compass_deg(p0, p1):
        dx = (p1[0] - p0[0]) * cos_lat * 111320.0
        dy = (p1[1] - p0[1]) * 111320.0
        if math.hypot(dx, dy) < 1e-3:
            return None
        return round((math.degrees(math.atan2(dx, dy)) + 360.0) % 360.0, 1)

    taxi_pts = [pt for tw in layers.get("taxiways", []) for pt in tw.get("pts", [])]

    def nearest_taxi_pt(lon, lat):
        best_d = float("inf")
        best_p = None
        for p in taxi_pts:
            d = dist_m([lon, lat], p)
            if d < best_d:
                best_d = d
                best_p = p
        return best_p, best_d

    existing_gates = layers.get("gates", [])
    existing_refs = {norm_ref(g.get("ref", "")) for g in existing_gates if g.get("ref")}
    existing_pts = [g["pt"] for g in existing_gates if g.get("pt")]

    print(f"[{scene_id}] fetching OSM parking_position (grid={grid}x{grid})...")
    nodes, ways = fetch_osm_parking_positions(bb, grid=grid)

    by_ref = {}
    # 1. Prefer parking_position ways (nose-in centerline gives exact heading & stop point)
    for _, (nds, tags) in ways.items():
        if tags.get("aeroway") != "parking_position":
            continue
        raw_ref = (tags.get("ref") or "").strip()
        # Split whitespace-free single stand refs only
        ref = norm_ref(raw_ref) if " " not in raw_ref else ""
        if not is_valid_stand_ref(ref) or ref in existing_refs:
            continue
        pts = [list(nodes[n][:2]) for n in nds if n in nodes]
        if len(pts) < 2:
            continue
        hdg = compass_deg(pts[-2], pts[-1]) or compass_deg(pts[0], pts[-1])
        if hdg is None:
            continue
        rad = math.radians(hdg)
        cx = pts[-1][0] - (math.sin(rad) * 20.0) / (cos_lat * 111320.0)
        cy = pts[-1][1] - (math.cos(rad) * 20.0) / (cos_lat * 111320.0)
        way_len = sum(dist_m(pts[i - 1], pts[i]) for i in range(1, len(pts)))
        prev = by_ref.get(ref)
        if prev is None or way_len < prev[0]:
            by_ref[ref] = (way_len, {"pt": [round(cx, 5), round(cy, 5)], "ref": ref, "headingDeg": hdg, "kind": "remote"})

    # 2. Add node-only parking_positions
    for _, (lon, lat, tags) in nodes.items():
        if tags.get("aeroway") != "parking_position":
            continue
        raw_ref = (tags.get("ref") or "").strip()
        ref = norm_ref(raw_ref) if " " not in raw_ref else ""
        if not is_valid_stand_ref(ref) or ref in existing_refs or ref in by_ref:
            continue
        hdg = None
        raw_dir = (tags.get("direction") or "").strip()
        if raw_dir:
            try:
                hdg = round(float(raw_dir.split(";")[0]) % 360.0, 1)
            except ValueError:
                hdg = None
        if hdg is None:
            tp, td = nearest_taxi_pt(lon, lat)
            if tp is not None and td > 3.0:
                hdg = compass_deg(tp, [lon, lat])
        if hdg is None:
            hdg = 0.0
        by_ref[ref] = (0.0, {"pt": [lon, lat], "ref": ref, "headingDeg": hdg, "kind": "remote"})

    # Drop any candidate that sits inside 16m of an already-mapped gate ref (avoid duplicate overlap)
    final_stands = []
    for ref, (_, st) in sorted(by_ref.items(), key=lambda kv: kv[0]):
        if any(dist_m(st["pt"], gp) < 16.0 for gp in existing_pts):
            continue
        final_stands.append(st)

    layers["remoteStands"] = final_stands
    path.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    print(f"[{scene_id}] wrote {len(final_stands)} remoteStands (existing gates={len(existing_gates)}) -> {path.stat().st_size/1024:.1f} KB")


if __name__ == "__main__":
    targets = sys.argv[1:] or ["tokyo-haneda", "london-heathrow", "frankfurt-airport", "dubai-airport"]
    for sc in targets:
        enrich_scene(sc, grid=3 if sc == "dubai-airport" else 2)
