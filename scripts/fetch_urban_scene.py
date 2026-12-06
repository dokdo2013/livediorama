#!/usr/bin/env python3
"""Universal data-driven OSM & corridor timetable compiler for LiveDiorama Rail & Transit scenes.

Generates `public/scenes/<scene_id>/data/map-osm.json` and `sample-trains.json` / `sample-buses.json`
for any global rail station or bus hub (Zurich HB, Grand Central Terminal, Busta Shinjuku, etc.),
consuming the single shared UrbanMapLayer + CorridorEntityStore + StationLevels engine.

Usage:
  python3 scripts/fetch_urban_scene.py zurich-hb new-york-gct shinjuku-busta
  python3 scripts/fetch_urban_scene.py --all
"""
import datetime
import json
import math
import sys
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

UA = "LiveDiorama/0.8 (https://diorama24.live; open-source)"
ROOT_DIR = Path(__file__).resolve().parent.parent

URBAN_CONFIGS = {
    "zurich-hb": {
        "domain": "rail",
        "bbox": (47.3720, 8.5260, 47.3860, 8.5495),
        "tiles": (2, 2),
        "sampleFile": "sample-trains.json",
        "sampleKey": "trains",
        "landmarks": [
            {"id": "zrh-hall", "lat": 47.3779, "lon": 8.5402, "en": "Zurich HB Main Hall (26 Tracks)", "ko": "취리히 중앙역 대합실 (26선)", "kind": "station"},
            {"id": "zrh-throat", "lat": 47.3812, "lon": 8.5318, "en": "Gleisfeld Track Fan", "ko": "글라이스펠트 분기선로", "kind": "terminal"},
            {"id": "zrh-limmat", "lat": 47.3782, "lon": 8.5432, "en": "Limmat River & Bahnhofquai", "ko": "리마트강 · 반호프콰이", "kind": "bridge"},
            {"id": "zrh-loewen", "lat": 47.3784, "lon": 8.5388, "en": "Bahnhof Löwenstrasse (B2)", "ko": "뢰벤슈트라세 지하역 (B2)", "kind": "concourse"},
        ],
        "corridors": [
            # Real SBB clock-face pulse corridors entering Zurich HB from the west fan
            ("ic-101", "SBB IC1 #712", "IC", 9, 0, 22, 0.85, 0.05, [[8.5265, 47.3822], [8.5325, 47.3802], [8.5388, 47.3782]]),
            ("ic-102", "SBB IC3 #564", "IC", 8, 0, 21, 0.82, 0.30, [[8.5265, 47.3814], [8.5330, 47.3797], [8.5390, 47.3778]]),
            ("giruno-1", "SBB EC Giruno (Milano)", "EC", 11, 0, 24, 0.84, 0.55, [[8.5268, 47.3806], [8.5335, 47.3790], [8.5392, 47.3773]]),
            ("tgv-9206", "TGV Lyria #9206 (Paris)", "TGV", 8, 0, 23, 0.86, 0.78, [[8.5265, 47.3828], [8.5332, 47.3808], [8.5385, 47.3786]]),
            ("ice-74", "DB ICE 4 #74 (Hamburg)", "ICE", 10, 0, 22, 0.82, 0.18, [[8.5270, 47.3818], [8.5335, 47.3799], [8.5391, 47.3776]]),
            ("ir-36", "SBB IR36 (Basel)", "IR", 7, 0, 20, 0.80, 0.42, [[8.5266, 47.3800], [8.5330, 47.3786], [8.5392, 47.3769]]),
            # Underground Durchgangsbahnhof (Löwenstrasse & Museumstrasse)
            ("s-loewen-1", "SBB S2 (Löwenstrasse B2)", "Lowenstrasse", 6, -2, 18, 0.50, 0.10, [[8.5280, 47.3805], [8.5388, 47.3784], [8.5488, 47.3820]]),
            ("s-loewen-2", "SBB S8 (Löwenstrasse B2)", "Lowenstrasse", 6, -2, 18, 0.50, 0.60, [[8.5488, 47.3820], [8.5388, 47.3784], [8.5280, 47.3805]]),
            ("s-mus-1", "SBB S5 (Museumstrasse B1)", "Museumstrasse", 6, -1, 17, 0.50, 0.25, [[8.5320, 47.3832], [8.5400, 47.3787], [8.5478, 47.3742]]),
            ("s-mus-2", "SBB S12 (Museumstrasse B1)", "Museumstrasse", 6, -1, 17, 0.50, 0.75, [[8.5478, 47.3742], [8.5400, 47.3787], [8.5320, 47.3832]]),
            ("szu-s4", "SZU S4 (Uetliberg B1)", "SZU", 4, -1, 15, 0.85, 0.48, [[8.5325, 47.3728], [8.5372, 47.3755], [8.5402, 47.3772]]),
        ],
    },
    "new-york-gct": {
        "domain": "rail",
        "bbox": (40.7475, -73.9845, 40.7615, -73.9695),
        "tiles": (2, 2),
        "sampleFile": "sample-trains.json",
        "sampleKey": "trains",
        "landmarks": [
            {"id": "gct-main", "lat": 40.7527, "lon": -73.9772, "en": "Grand Central Terminal (44 Platforms)", "ko": "그랜드센트럴 터미널 (44선)", "kind": "station"},
            {"id": "gct-park", "lat": 40.7575, "lon": -73.9738, "en": "Park Ave Rail Tunnel", "ko": "파크 애비뉴 복층 터널", "kind": "terminal"},
            {"id": "gct-madison", "lat": 40.7545, "lon": -73.9776, "en": "Grand Central Madison (LIRR)", "ko": "그랜드센트럴 매디슨 (LIRR)", "kind": "concourse"},
            {"id": "gct-chrysler", "lat": 40.7516, "lon": -73.9755, "en": "Chrysler Building & 42nd St", "ko": "크라이슬러 빌딩 · 42번가", "kind": "terminal"},
        ],
        "corridors": [
            # Metro-North Upper Level (B1) descending Park Ave Tunnel into 42nd St
            ("mnr-hud-1", "Metro-North Hudson #724", "MNR Upper", 8, -1, 19, 0.84, 0.04, [[-73.9710, 40.7612], [-73.9742, 40.7568], [-73.9768, 40.7532]]),
            ("mnr-har-1", "Metro-North Harlem #618", "MNR Upper", 8, -1, 18, 0.82, 0.36, [[-73.9712, 40.7612], [-73.9745, 40.7568], [-73.9772, 40.7530]]),
            ("mnr-nh-1", "Metro-North New Haven #1542", "MNR Upper", 9, -1, 20, 0.85, 0.68, [[-73.9708, 40.7612], [-73.9740, 40.7568], [-73.9764, 40.7531]]),
            # Metro-North Lower Level (B2)
            ("mnr-low-1", "Metro-North Lower #1328", "MNR Lower", 7, -2, 17, 0.84, 0.20, [[-73.9711, 40.7612], [-73.9743, 40.7568], [-73.9775, 40.7528]]),
            ("mnr-low-2", "Metro-North Lower #512", "MNR Lower", 7, -2, 17, 0.84, 0.72, [[-73.9709, 40.7612], [-73.9741, 40.7568], [-73.9770, 40.7527]]),
            # Grand Central Madison LIRR Deep Cavern (B4)
            ("lirr-1", "LIRR Port Washington #418", "LIRR Madison", 10, -4, 21, 0.82, 0.12, [[-73.9725, 40.7612], [-73.9756, 40.7568], [-73.9781, 40.7536]]),
            ("lirr-2", "LIRR Ronkonkoma #2044", "LIRR Madison", 10, -4, 21, 0.82, 0.58, [[-73.9728, 40.7612], [-73.9759, 40.7568], [-73.9784, 40.7534]]),
            # MTA Subway 4/5/6 Lexington Ave & 7 Flushing Line
            ("mta-4", "MTA 4 Express (Lexington)", "Lexington 456", 10, -2, 17, 0.50, 0.15, [[-73.9728, 40.7612], [-73.9760, 40.7524], [-73.9794, 40.7478]]),
            ("mta-6", "MTA 6 Local (Lexington)", "Lexington 456", 10, -2, 15, 0.50, 0.65, [[-73.9794, 40.7478], [-73.9760, 40.7524], [-73.9728, 40.7612]]),
            ("mta-7", "MTA 7 Flushing Express", "Line 7", 11, -3, 18, 0.50, 0.42, [[-73.9842, 40.7556], [-73.9772, 40.7526], [-73.9698, 40.7495]]),
        ],
    },
    "shinjuku-busta": {
        "domain": "transit",
        "bbox": (35.6835, 139.6925, 35.6955, 139.7090),
        "tiles": (2, 2),
        "sampleFile": "sample-buses.json",
        "sampleKey": "buses",
        "landmarks": [
            {"id": "shj-busta", "lat": 35.6886, "lon": 139.7006, "en": "Busta Shinjuku (4F Bus Deck)", "ko": "바스타 신주쿠 (4층 출차 덱)", "kind": "terminal"},
            {"id": "shj-stn", "lat": 35.6902, "lon": 139.7004, "en": "Shinjuku Station Rail Throat", "ko": "신주쿠역 선로 상부", "kind": "station"},
            {"id": "shj-koshu", "lat": 35.6894, "lon": 139.6968, "en": "Koshu-Kaido Expressway Ramp", "ko": "고슈카이도 고속 진입로", "kind": "bridge"},
            {"id": "shj-newoman", "lat": 35.6886, "lon": 139.7024, "en": "NEWoMan & Miraina Tower", "ko": "뉴우먼 · 미라이나 타워", "kind": "concourse"},
        ],
        "corridors": [
            # Highway buses ascending Koshu-Kaido ramp into Busta Shinjuku 4F bays & departing
            ("bus-jr-1", "JR Bus Kanto (Nagoya)", "JR Bus Kanto", "premium", "Bay A1", "Shinjuku → Nagoya", 12, 0.44, 0.05, [[139.6930, 35.6890], [139.6986, 35.6891], [139.7006, 35.6886], [139.7016, 35.6888], [139.6988, 35.6893], [139.6930, 35.6892]]),
            ("bus-keio-1", "Keio Highway Bus (Kawaguchiko)", "Keio Bus", "honors", "Bay B4", "Shinjuku → Mt. Fuji", 12, 0.45, 0.22, [[139.6930, 35.6890], [139.6988, 35.6892], [139.7010, 35.6885], [139.7018, 35.6889], [139.6986, 35.6894], [139.6930, 35.6893]]),
            ("bus-odakyu-1", "Odakyu Highway Bus (Hakone)", "Odakyu Bus", "honors", "Bay B6", "Shinjuku → Hakone", 11, 0.46, 0.40, [[139.7082, 35.6890], [139.7032, 35.6891], [139.7008, 35.6886], [139.6998, 35.6891], [139.6930, 35.6891]]),
            ("bus-willer-1", "Willer Express (Osaka)", "Willer Express", "premium", "Bay C8", "Shinjuku → Osaka", 12, 0.42, 0.58, [[139.6930, 35.6890], [139.6988, 35.6891], [139.7004, 35.6884], [139.7014, 35.6887], [139.7080, 35.6891]]),
            ("bus-limo-1", "Airport Limousine (Haneda)", "Airport Limousine", "general", "Bay A3", "Shinjuku → HND", 13, 0.46, 0.74, [[139.7082, 35.6891], [139.7030, 35.6891], [139.7005, 35.6888], [139.7032, 35.6893], [139.7084, 35.6893]]),
            ("bus-limo-2", "Airport Limousine (Narita)", "Airport Limousine", "general", "Bay A2", "Shinjuku → NRT", 13, 0.46, 0.90, [[139.6932, 35.6891], [139.6988, 35.6892], [139.7003, 35.6886], [139.7032, 35.6891], [139.7084, 35.6892]]),
            ("bus-alpico-1", "Alpico Express (Matsumoto)", "Alpico", "honors", "Bay B5", "Shinjuku → Matsumoto", 12, 0.45, 0.14, [[139.6932, 35.6889], [139.6984, 35.6891], [139.7007, 35.6883], [139.6986, 35.6893], [139.6930, 35.6892]]),
            ("bus-fuji-1", "Fujikyu Express (Fuji-Q)", "Fujikyu", "general", "Bay C7", "Shinjuku → Fuji-Q", 11, 0.44, 0.50, [[139.6932, 35.6890], [139.6988, 35.6891], [139.7011, 35.6884], [139.6990, 35.6893], [139.6932, 35.6892]]),
        ],
    },
    "london-st-pancras": {
        "domain": "rail",
        "bbox": (51.5255, -0.1355, 51.5405, -0.1145),
        "tiles": (2, 2),
        "sampleFile": "sample-trains.json",
        "sampleKey": "trains",
        "landmarks": [
            {"id": "stp-intl", "lat": 51.5319, "lon": -0.1263, "en": "St Pancras International (Eurostar)", "ko": "세인트 판크라스 국제역 (유로스타)", "kind": "station"},
            {"id": "kgx-main", "lat": 51.5320, "lon": -0.1233, "en": "King's Cross Station (LNER)", "ko": "킹스크로스역 (LNER)", "kind": "station"},
            {"id": "stp-throat", "lat": 51.5378, "lon": -0.1268, "en": "HS1 & East Coast Rail Throat", "ko": "HS1 · 이스트코스트 분기선로", "kind": "terminal"},
            {"id": "stp-tube", "lat": 51.5305, "lon": -0.1242, "en": "King's Cross St Pancras Tube (6 Lines)", "ko": "지하철 6개 노선 환승역", "kind": "concourse"},
        ],
        "corridors": [
            ("eurostar-9014", "Eurostar e320 #9014 (Paris)", "Eurostar", 12, 0, 24, 0.84, 0.05, [[-0.1260, 51.5402], [-0.1268, 51.5356], [-0.1264, 51.5318]]),
            ("eurostar-9116", "Eurostar e320 #9116 (Brussels)", "Eurostar", 12, 0, 24, 0.84, 0.55, [[-0.1263, 51.5402], [-0.1270, 51.5356], [-0.1261, 51.5316]]),
            ("lner-azuma-1", "LNER Azuma #1S10 (Edinburgh)", "LNER", 9, 0, 22, 0.84, 0.22, [[-0.1228, 51.5402], [-0.1232, 51.5355], [-0.1234, 51.5319]]),
            ("lner-azuma-2", "LNER Azuma #1D14 (Leeds)", "LNER", 9, 0, 22, 0.84, 0.72, [[-0.1224, 51.5402], [-0.1228, 51.5355], [-0.1230, 51.5318]]),
            ("hs1-javelin", "Southeastern Javelin (Ashford)", "HS1", 6, 0, 20, 0.82, 0.38, [[-0.1255, 51.5402], [-0.1262, 51.5356], [-0.1258, 51.5319]]),
            ("emr-ic", "EMR Intercity (Sheffield)", "EMR", 7, 0, 19, 0.82, 0.86, [[-0.1274, 51.5402], [-0.1276, 51.5356], [-0.1270, 51.5318]]),
            ("thameslink-1", "Thameslink (Brighton B1)", "Thameslink", 8, -1, 18, 0.50, 0.14, [[-0.1272, 51.5400], [-0.1256, 51.5318], [-0.1195, 51.5258]]),
            ("thameslink-2", "Thameslink (Bedford B1)", "Thameslink", 8, -1, 18, 0.50, 0.64, [[-0.1195, 51.5258], [-0.1256, 51.5318], [-0.1272, 51.5400]]),
            ("tube-vic", "Victoria Line (B2)", "Victoria", 8, -2, 16, 0.50, 0.30, [[-0.1350, 51.5270], [-0.1242, 51.5305], [-0.1148, 51.5368]]),
            ("tube-pic", "Piccadilly Line (B3)", "Piccadilly", 6, -3, 15, 0.50, 0.78, [[-0.1348, 51.5262], [-0.1242, 51.5305], [-0.1155, 51.5395]]),
        ],
    },
}


def dp_simplify(pts, eps=0.000018):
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


def extract_hl(tags):
    out = {}
    raw_h = tags.get("height", "").replace("m", "").strip()
    if raw_h:
        try:
            hv = round(float(raw_h.split()[0]), 1)
            if 2 <= hv <= 450:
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


def compile_urban(scene_id: str):
    cfg = URBAN_CONFIGS[scene_id]
    S, W, N, E = cfg["bbox"]
    tx, ty = cfg["tiles"]
    nodes, ways = {}, {}

    def fetch_bbox(w0, s0, w1, s1, label, depth=0):
        url = f"https://api.openstreetmap.org/api/0.6/map?bbox={w0:.5f},{s0:.5f},{w1:.5f},{s1:.5f}"
        print(f"[{scene_id}] Fetching tile {label}...")
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        try:
            with urllib.request.urlopen(req, timeout=55) as resp:
                root = ET.fromstring(resp.read())
        except urllib.error.HTTPError as exc:
            if exc.code == 429 and depth < 3:
                wait_s = 6 * (depth + 1)
                print(f"  [{scene_id}] HTTP 429 rate-limit on {label}, backing off {wait_s}s...")
                time.sleep(wait_s)
                fetch_bbox(w0, s0, w1, s1, label, depth + 1)
                return
            if exc.code == 400 and depth < 2:
                print(f"  [{scene_id}] Tile {label} >50k nodes, subdividing 2x2...")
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
                ways[wid] = ([c.attrib["ref"] for c in el if c.tag == "nd"], {c.attrib["k"]: c.attrib["v"] for c in el if c.tag == "tag"})
        time.sleep(0.35)

    for iy in range(ty):
        for ix in range(tx):
            fetch_bbox(
                W + (E - W) * ix / tx,
                S + (N - S) * iy / ty,
                W + (E - W) * (ix + 1) / tx,
                S + (N - S) * (iy + 1) / ty,
                f"({ix+1}/{tx},{iy+1}/{ty})",
            )

    def resolve(nds, eps=0.000018):
        pts = [list(nodes[n][:2]) for n in nds if n in nodes]
        if len(pts) < 2:
            return []
        return dp_simplify(pts, eps)

    layers = {
        "water": [], "parks": [], "roads": [], "bridges": [],
        "surfaceTracks": [], "subwayTracks": [], "platforms": [],
        "buildings": [], "signals": [],
    }

    for _, (lon, lat, tags) in nodes.items():
        if tags and tags.get("railway") in ("signal", "switch"):
            layers["signals"].append({"pt": [lon, lat], "kind": tags["railway"]})
            if len(layers["signals"]) >= 160:
                break

    bldg_candidates = []
    for _, (nds, tags) in ways.items():
        if not tags:
            continue
        if tags.get("natural") == "water" or tags.get("waterway") == "riverbank":
            pts = resolve(nds, 0.000025)
            if len(pts) >= 4 and pts[0] == pts[-1]:
                layers["water"].append({"pts": pts, "closed": True})
            continue
        if tags.get("leisure") == "park" or tags.get("landuse") in ("grass", "forest", "recreation_ground"):
            pts = resolve(nds, 0.00003)
            if len(pts) >= 4 and pts[0] == pts[-1]:
                layers["parks"].append({"pts": pts, "closed": True, "kind": tags.get("leisure") or tags.get("landuse")})
            continue
        rw = tags.get("railway")
        if rw == "platform":
            pts = resolve(nds, 0.000014)
            if pts:
                layers["platforms"].append({"pts": pts, "closed": pts[0] == pts[-1], "name": tags.get("ref") or tags.get("name") or ""})
            continue
        if rw in ("rail", "subway", "light_rail", "tram"):
            pts = resolve(nds, 0.000016)
            if pts:
                is_sub = rw == "subway" or tags.get("tunnel") in ("yes", "building_passage") or str(tags.get("layer", "")).startswith("-")
                item = {"pts": pts, "kind": rw, "name": tags.get("name:en") or tags.get("name") or ""}
                if is_sub:
                    layers["subwayTracks"].append(item)
                else:
                    layers["surfaceTracks"].append(item)
            continue
        if tags.get("highway") in ("motorway", "trunk", "primary", "secondary", "tertiary", "residential", "service"):
            pts = resolve(nds, 0.00002)
            if pts:
                item = {"pts": pts, "kind": tags["highway"]}
                if tags.get("bridge") and tags.get("bridge") != "no":
                    layers["bridges"].append(item)
                else:
                    layers["roads"].append(item)
            continue
        if tags.get("building") and tags.get("building") != "no":
            pts = resolve(nds, 0.000018)
            if len(pts) >= 4 and pts[0] == pts[-1]:
                lons = [p[0] for p in pts]; lats = [p[1] for p in pts]
                span = max(max(lons) - min(lons), max(lats) - min(lats))
                if span >= 0.00018:
                    b = {"pts": pts, "closed": True, "kind": tags.get("building", "yes")}
                    b.update(extract_hl(tags))
                    if tags.get("name:en") or tags.get("name"):
                        b["name"] = tags.get("name:en") or tags.get("name")
                    prio = 0 if tags.get("building") in ("train_station", "transportation", "commercial", "office") else 1
                    bldg_candidates.append((prio, -span, b))

    bldg_candidates.sort(key=lambda x: (x[0], x[1]))
    layers["buildings"] = [b for _, _, b in bldg_candidates[:340]]

    out_dir = ROOT_DIR / f"public/scenes/{scene_id}/data"
    out_dir.mkdir(parents=True, exist_ok=True)
    map_path = out_dir / "map-osm.json"
    map_path.write_text(json.dumps({
        "scene": scene_id,
        "domain": cfg["domain"],
        "bbox": {"minLat": S, "minLon": W, "maxLat": N, "maxLon": E},
        "attribution": "Map data © OpenStreetMap contributors",
        "landmarks": cfg["landmarks"],
        "layers": layers,
    }, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    print(f"[{scene_id}] Wrote {map_path} ({map_path.stat().st_size / 1024:.1f} KB) | surface={len(layers['surfaceTracks'])}, subway={len(layers['subwayTracks'])}, platforms={len(layers['platforms'])}, roads={len(layers['roads'])}, bldgs={len(layers['buildings'])}")

    items = []
    if cfg["domain"] == "rail":
        for cid, name, line_code, cars, lvl, spd, stop_r, offset, track in cfg["corridors"]:
            items.append({
                "domain": "rail",
                "id": cid,
                "name": name,
                "lineCode": line_code,
                "cars": cars,
                "level": lvl,
                "speedMps": spd,
                "source": "schedule",
                "stopRatio": stop_r,
                "phaseOffset": offset,
                "track": track,
            })
    else:
        for cid, name, op, bclass, bay, route, spd, stop_r, offset, track in cfg["corridors"]:
            items.append({
                "domain": "transit",
                "id": cid,
                "name": name,
                "operator": op,
                "busClass": bclass,
                "bay": bay,
                "routeName": route,
                "speedMps": spd,
                "source": "schedule",
                "stopRatio": stop_r,
                "phaseOffset": offset,
                "track": track,
            })

    sample_path = out_dir / cfg["sampleFile"]
    sample_path.write_text(json.dumps({
        "scene": scene_id,
        "domain": cfg["domain"],
        "recordedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "attribution": "OpenStreetMap contributors & public timetable model",
        cfg["sampleKey"]: items,
    }, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    print(f"[{scene_id}] Wrote {sample_path} ({len(items)} vehicles)")


if __name__ == "__main__":
    targets = list(URBAN_CONFIGS.keys()) if "--all" in sys.argv or len(sys.argv) < 2 else sys.argv[1:]
    for sid in targets:
        compile_urban(sid)
