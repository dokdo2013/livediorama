#!/usr/bin/env python3
"""Compile high-precision OpenStreetMap railway, platform, building, and road geometry
+ Shinkansen / JR / Metro timetable tracks for LiveDiorama Scene 7: Tokyo Station (JPTYO)."""
import datetime
import json
import math
import time
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

# Tokyo Station rail throat: Yurakucho (south) -> Tokyo Station Marunouchi/Yaesu -> Kanda (north)
S, W, N, E = 35.6725, 139.7565, 35.6915, 139.7785
TILES_X, TILES_Y = 2, 2
UA = "LiveDiorama/0.6 (https://diorama24.live; open-source)"
CENTER_LON, CENTER_LAT = 139.7671, 35.6812

nodes = {}
ways = {}

for iy in range(TILES_Y):
    for ix in range(TILES_X):
        w0 = W + (E - W) * ix / TILES_X
        w1 = W + (E - W) * (ix + 1) / TILES_X
        s0 = S + (N - S) * iy / TILES_Y
        s1 = S + (N - S) * (iy + 1) / TILES_Y
        url = f"https://api.openstreetmap.org/api/0.6/map?bbox={w0:.5f},{s0:.5f},{w1:.5f},{s1:.5f}"
        print(f"Fetching Tokyo Station tile ({ix+1}/{TILES_X}, {iy+1}/{TILES_Y})...")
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
        pts = resolve_pts(nds, eps=0.000018)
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
        pts = resolve_pts(nds, eps=0.000018)
        if pts:
            layers["platforms"].append({
                "pts": pts,
                "closed": pts[0] == pts[-1],
                "ref": tags.get("ref") or "",
                "name": tags.get("name:en") or tags.get("name") or "",
            })
        continue
    if tags.get("bridge") == "yes" and tags.get("highway") in ("motorway", "trunk", "primary", "secondary", "tertiary"):
        pts = resolve_pts(nds, eps=0.000025)
        if pts:
            layers["bridges"].append({"pts": pts, "kind": tags["highway"], "name": tags.get("name:en") or tags.get("name") or ""})
        continue
    if tags.get("highway") in ("motorway", "trunk", "primary", "secondary", "tertiary") and tags.get("tunnel") != "yes":
        pts = resolve_pts(nds, eps=0.00003)
        if pts:
            layers["roads"].append({"pts": pts, "kind": tags["highway"]})
        continue
    if tags.get("leisure") == "park" or tags.get("landuse") in ("grass", "park", "forest"):
        pts = resolve_pts(nds, eps=0.00003)
        if len(pts) >= 4 and pts[0] == pts[-1]:
            layers["parks"].append({"pts": pts, "closed": True, "kind": tags.get("leisure") or tags.get("landuse")})
        continue
    if tags.get("building") and tags.get("building") != "no":
        pts = resolve_pts(nds, eps=0.000025)
        if len(pts) >= 4 and pts[0] == pts[-1]:
            lons = [p[0] for p in pts]; lats = [p[1] for p in pts]
            if max(max(lons) - min(lons), max(lats) - min(lats)) >= 0.00045 and len(layers["buildings"]) < 520:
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
    {"id": "tyo-marunouchi", "lat": 35.6812, "lon": 139.7660, "en": "Tokyo Station (Marunouchi)", "ko": "도쿄역 마루노우치 역사", "kind": "station"},
    {"id": "tyo-yaesu", "lat": 35.6812, "lon": 139.7686, "en": "Yaesu Shinkansen Concourse", "ko": "야에스 신칸센 승강장", "kind": "terminal"},
    {"id": "tyo-imperial", "lat": 35.6825, "lon": 139.7585, "en": "Imperial Palace Outer Gardens", "ko": "고쿄(황궁) 외원", "kind": "park"},
    {"id": "tyo-marunouchi-biz", "lat": 35.6815, "lon": 139.7632, "en": "Marunouchi Financial District", "ko": "마루노우치 빌딩숲", "kind": "concourse"},
    {"id": "tyo-yurakucho", "lat": 35.6750, "lon": 139.7635, "en": "Yurakucho Rail Approach", "ko": "유라쿠초 방면 고가선", "kind": "station"},
    {"id": "tyo-kanda", "lat": 35.6895, "lon": 139.7705, "en": "Kanda Throat", "ko": "간다 방면 분기선", "kind": "station"},
]

root_dir = Path(__file__).resolve().parent.parent
out_map = {
    "scene": "tokyo-station",
    "domain": "rail",
    "bbox": {"minLat": S, "minLon": W, "maxLat": N, "maxLon": E},
    "attribution": "Map data © OpenStreetMap contributors",
    "landmarks": landmarks,
    "layers": layers,
}
map_path = root_dir / "public/scenes/tokyo-station/data/map-osm.json"
map_path.parent.mkdir(parents=True, exist_ok=True)
map_path.write_text(json.dumps(out_map, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
print(f"Wrote {map_path} ({map_path.stat().st_size / 1024:.1f} KB)")
for k, v in layers.items():
    print(f"  {k}: {len(v)}")


# Stitch OSM tracks through Tokyo Station platforms to create realistic Shinkansen / JR / Metro trains
def dist_m(a, b):
    return math.hypot((a[0] - b[0]) * 90000.0, (a[1] - b[1]) * 111000.0)


def stitch_tracks(raw_tracks, max_gap_m=28.0):
    segs = [[p for p in t["pts"] if W - 0.001 <= p[0] <= E + 0.001 and S - 0.001 <= p[1] <= N + 0.001] for t in raw_tracks]
    segs = [s for s in segs if len(s) >= 2]
    used = [False] * len(segs)
    chains = []
    order = sorted(range(len(segs)), key=lambda i: sum(dist_m(segs[i][k], segs[i][k + 1]) for k in range(len(segs[i]) - 1)), reverse=True)
    for seed in order:
        if used[seed]:
            continue
        used[seed] = True
        chain = list(segs[seed])
        for _ in range(18):
            best_i, best_mode, best_d = -1, None, max_gap_m
            for i in range(len(segs)):
                if used[i]:
                    continue
                s = segs[i]
                for mode, d in (
                    ("append", dist_m(chain[-1], s[0])),
                    ("append_rev", dist_m(chain[-1], s[-1])),
                    ("prepend", dist_m(chain[0], s[-1])),
                    ("prepend_rev", dist_m(chain[0], s[0])),
                ):
                    if d < best_d:
                        best_d, best_i, best_mode = d, i, mode
            if best_i == -1:
                break
            used[best_i] = True
            s = segs[best_i]
            if best_mode == "append": chain.extend(s[1:])
            elif best_mode == "append_rev": chain.extend(list(reversed(s))[1:])
            elif best_mode == "prepend": chain = s[:-1] + chain
            else: chain = list(reversed(s))[:-1] + chain
        chains.append(chain)
    return chains


def pick_chains(raw_tracks, count):
    chains = stitch_tracks(raw_tracks)
    scored = []
    for c in chains:
        length = sum(dist_m(c[i], c[i + 1]) for i in range(len(c) - 1))
        min_d = min(dist_m(p, [CENTER_LON, CENTER_LAT]) for p in c)
        if length >= 380 and min_d <= 600:
            scored.append((min_d * 0.6 - length * 0.25, c))
    scored.sort(key=lambda x: x[0])
    picked = [x[1] for x in scored[:count]]
    if len(picked) < count:
        rest = sorted([c for c in chains if c not in picked and len(c) >= 3], key=lambda c: min(dist_m(p, [CENTER_LON, CENTER_LAT]) for p in c))
        picked.extend(rest[: count - len(picked)])
    return picked


def stop_ratio(pts):
    cum = [0.0]
    for i in range(len(pts) - 1):
        cum.append(cum[-1] + dist_m(pts[i], pts[i + 1]))
    tot = cum[-1] or 1.0
    bi = min(range(len(pts)), key=lambda i: dist_m(pts[i], [CENTER_LON, CENTER_LAT]))
    return round(max(0.18, min(0.82, cum[bi] / tot)), 3)


surf = pick_chains(layers["surfaceTracks"], 10)
sub = pick_chains(layers["subwayTracks"], 6)

surf_specs = [
    ("shinkansen-nozomi-21", "Tokaido Shinkansen", "Nozomi 21", "노조미 21", 16, "Shin-Osaka", "신오사카", 0, 26.0, "Track 16"),
    ("shinkansen-nozomi-4", "Tokaido Shinkansen", "Nozomi 4", "노조미 4", 16, "Tokyo Terminus", "도쿄 종착", 0, 24.0, "Track 18"),
    ("shinkansen-hayabusa-15", "Tohoku Shinkansen", "Hayabusa 15", "하야부사 15", 10, "Shin-Hakodate", "신하코다테", 0, 27.0, "Track 22"),
    ("shinkansen-kagayaki-509", "Hokuriku Shinkansen", "Kagayaki 509", "가가야키 509", 12, "Kanazawa", "가나자와", 0, 25.0, "Track 20"),
    ("jr-yamanote-1102g", "Yamanote Line", "1102G", "야마노테선 1102G", 11, "Shinagawa", "시나가와", 0, 15.0, "Track 5"),
    ("jr-yamanote-1115g", "Yamanote Line", "1115G", "야마노테선 1115G", 11, "Ueno", "우에노", 0, 15.0, "Track 4"),
    ("jr-chuo-1201t", "Chuo Rapid", "1201T", "츄오 쾌속 1201T", 10, "Takao", "다카오", 0, 17.0, "Track 1"),
    ("jr-keihin-1044b", "Keihin-Tohoku", "1044B", "게이힌도호쿠선", 10, "Yokohama", "요코하마", 0, 16.0, "Track 6"),
    ("jr-tokaido-1525e", "Ueno-Tokyo Line", "1525E", "우에노도쿄라인", 15, "Atami", "아타미", 0, 18.0, "Track 9"),
]
sub_specs = [
    ("metro-marunouchi-m17", "Marunouchi Line", "M17", "마루노우치선", 6, "Shinjuku", "신주쿠", -1, 14.0, "B1 Track 1"),
    ("jr-sobu-1130f", "Sobu Rapid", "1130F", "소부 쾌속", 15, "Narita Airport", "나리타공항", -2, 19.0, "B5 Track 3"),
    ("jr-keiyo-1081y", "Keiyo Line", "1081Y", "게이요선", 10, "Maihama / Soga", "마이하마", -3, 17.0, "B4 Track 2"),
]

trains = []
for idx, (tid, line, num, name_ko, cars, dest_en, dest_ko, lvl, spd, plat) in enumerate(surf_specs):
    pts = surf[idx % len(surf)]
    if idx % 2 == 1:
        pts = list(reversed(pts))
    trains.append({
        "domain": "rail",
        "id": tid,
        "name": f"{line} {num}",
        "nameKo": name_ko,
        "lineCode": line,
        "trainNumber": num,
        "cars": cars,
        "level": lvl,
        "altitudeM": 0,
        "nextStation": dest_en,
        "nextStationKo": dest_ko,
        "platform": plat,
        "speedMps": spd,
        "source": "schedule",
        "stopRatio": stop_ratio(pts),
        "phaseOffset": round((idx * 0.117) % 1.0, 3),
        "track": pts,
    })

for idx, (tid, line, num, name_ko, cars, dest_en, dest_ko, lvl, spd, plat) in enumerate(sub_specs):
    if not sub:
        break
    pts = sub[idx % len(sub)]
    if idx % 2 == 1:
        pts = list(reversed(pts))
    trains.append({
        "domain": "rail",
        "id": tid,
        "name": f"{line} {num}",
        "nameKo": name_ko,
        "lineCode": line,
        "trainNumber": num,
        "cars": cars,
        "level": lvl,
        "altitudeM": lvl * 12,
        "nextStation": dest_en,
        "nextStationKo": dest_ko,
        "platform": plat,
        "speedMps": spd,
        "source": "schedule",
        "stopRatio": stop_ratio(pts),
        "phaseOffset": round(((idx + 2) * 0.193) % 1.0, 3),
        "track": pts,
    })

out_tr = {
    "scene": "tokyo-station",
    "domain": "rail",
    "recordedAt": datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).isoformat(),
    "attribution": "Track geometry © OpenStreetMap contributors; Shinkansen & JR Tokyo Station timetable",
    "trains": trains,
}
tr_path = root_dir / "public/scenes/tokyo-station/data/sample-trains.json"
tr_path.write_text(json.dumps(out_tr, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
print(f"Wrote {tr_path} ({tr_path.stat().st_size / 1024:.1f} KB, {len(trains)} trains)")
