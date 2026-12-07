#!/usr/bin/env python3
"""Universal data-driven Overpass OSM + Live Open Waters AIS compiler for LiveDiorama Maritime scenes.

Generates `public/scenes/<scene_id>/data/map-osm.json` and `sample-replay.json`
for any global port or canal (Singapore Strait, Port of LA/Long Beach, Panama Canal, etc.),
consuming the single shared HarborMapLayer renderer.

Usage:
  python3 scripts/fetch_maritime_scene.py singapore-strait port-of-los-angeles panama-canal
  python3 scripts/fetch_maritime_scene.py --all
  python3 scripts/fetch_maritime_scene.py hamburg-port --map-only --cache=/tmp/overpass

--map-only rebuilds map-osm.json without touching sample-replay.json.
--cache=DIR stores/reuses the raw Overpass answer per scene.
"""
import datetime
import json
import math
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

from maritime_land import (
    assign_holes,
    clip_polyline,
    clip_ring,
    coastline_land,
    is_sunken,
    is_underground,
    touches_water,
    multipolygon_rings,
    open_ring,
    signed_area,
    stitch,
)

UA = "LiveDiorama/0.8 (https://diorama24.live; open-source)"
ROOT_DIR = Path(__file__).resolve().parent.parent

MARITIME_CONFIGS = {
    "shanghai-yangshan": {
        "bbox": (30.595, 121.990, 30.680, 122.125),
        "aisBbox": (30.570, 121.960, 30.700, 122.155),
        "weatherStation": "ZSPD",
        "waterMode": "coastline_south",
        "defaultSurface": "sea",
        "landmarks": [
            {"id": "ys-phase4", "lat": 30.654, "lon": 122.025, "en": "Yangshan Phase IV automated terminal", "ko": "양산 4단계 자동화 터미널", "kind": "terminal"},
            {"id": "ys-east", "lat": 30.6190, "lon": 122.0760, "en": "Yangshan Phases I-III terminals", "ko": "양산 1~3단계 터미널", "kind": "terminal"},
            {"id": "ys-donghai", "lat": 30.670, "lon": 122.002, "en": "Donghai Bridge (southern approach)", "ko": "동하이교 남측 해상 구간", "kind": "bridge"},
            # OSM names (ODbL): Kezhushan Bridge man_made=bridge 1193094941, Xiaoyangshan Tunnel on the
            # Donghai Bridge ways 288011769/288011774, island relation 11591982, place nodes.
            {"id": "ys-kezhushan", "lat": 30.6478, "lon": 122.0440, "en": "Kezhushan Bridge", "ko": "커주산 대교", "kind": "bridge"},
            {"id": "ys-tunnel", "lat": 30.6418, "lon": 122.0600, "en": "Xiaoyangshan Tunnel", "ko": "샤오양산 터널", "kind": "park"},
            {"id": "ys-xiaoyangshan", "lat": 30.6395, "lon": 122.0475, "en": "Lesser Yangshan Island", "ko": "샤오양산섬", "kind": "island"},
            {"id": "ys-dazhitou", "lat": 30.6195, "lon": 122.1031, "en": "Dazhitou Island", "ko": "다즈터우섬", "kind": "island"},
            {"id": "ys-shenjiawan", "lat": 30.6050, "lon": 122.1237, "en": "Shenjiawan", "ko": "선자완", "kind": "island"},
            {"id": "ys-reclaim", "lat": 30.6385, "lon": 122.0800, "en": "Reclamation (under construction)", "ko": "매립 공사 구역", "kind": "park"},
        ],
        # Never manufacture AIS observations for this newly enabled scene.
        # OSM's coastline closes the north-east reclamation as one solid block. Esri World Imagery
        # and the Sentinel-2 cloudless mosaics of 2023, 2024 and 2025 (EOX) all show open sea in its
        # north-east part and a tidal flat behind a thin causeway: the new edge follows the fill that
        # is visible in all of them (docs/fidelity/shanghai-yangshan.md).
        "seaCuts": [
            {
                "cut": [[122.0995, 30.6295], [122.1100, 30.6295], [122.1100, 30.6500], [122.0835, 30.6500],
                        [122.0835, 30.6440], [122.0905, 30.6415], [122.0885, 30.6330], [122.0995, 30.6300]],
                "edge": [[122.1003, 30.6303], [122.0898, 30.6303], [122.0883, 30.6330], [122.0892, 30.6361],
                         [122.0914, 30.6412], [122.0844, 30.6434]],
            },
        ],
        # Seawall and causeway of the same reclamation, visible in Esri imagery.
        "extraBreakwaters": [
            [[122.1003, 30.6303], [122.1020, 30.6345]],
            [[122.0892, 30.6361], [122.1010, 30.6322]],
        ],
        # Pond against the east seawall: water in Esri and all three Sentinel-2 mosaics.
        "extraWater": [
            {"pts": [[122.0974, 30.6299], [122.0990, 30.6299], [122.0992, 30.6278], [122.0976, 30.6278], [122.0974, 30.6299]], "kind": "basin"},
        ],
        # OSM way 1530859755 (man_made=breakwater, two nodes, 2.3 km straight across open water):
        # no structure in Esri imagery or the 2023-2025 Sentinel-2 mosaics (flat brightness profiles).
        "dropWays": [1530859755],
    },
    "singapore-strait": {
        "bbox": (1.242, 103.758, 1.292, 103.858),
        "aisBbox": (1.225, 103.745, 1.300, 103.875),
        "weatherStation": "WSSS",
        "waterMode": "coastline_south",  # Strait is south of Singapore mainland/Sentosa
        "landmarks": [
            {"id": "sg-pasir", "lat": 1.2790, "lon": 103.7720, "en": "Pasir Panjang Terminal", "ko": "파시르판장 컨테이너 터미널", "kind": "terminal"},
            {"id": "sg-keppel", "lat": 1.2680, "lon": 103.8360, "en": "Keppel & Brani Terminals", "ko": "케펠 · 브라니 부두", "kind": "terminal"},
            {"id": "sg-sentosa", "lat": 1.2510, "lon": 103.8240, "en": "Sentosa Island", "ko": "센토사 섬", "kind": "island"},
            {"id": "sg-cruise", "lat": 1.2655, "lon": 103.8210, "en": "HarbourFront Cruise Centre", "ko": "하버프론트 크루즈 터미널", "kind": "pier"},
        ],
    },
    "port-of-los-angeles": {
        "bbox": (33.716, -118.294, 33.770, -118.186),
        "aisBbox": (33.700, -118.305, 33.775, -118.175),
        "weatherStation": "KLGB",
        "waterMode": "coastline_south",
        "landmarks": [
            {"id": "la-pier400", "lat": 33.7265, "lon": -118.2505, "en": "APM Terminals Pier 400", "ko": "LA 피어 400 (APM)", "kind": "terminal"},
            {"id": "la-vtb", "lat": 33.7496, "lon": -118.2718, "en": "Vincent Thomas Bridge", "ko": "빈센트 토마스 대교", "kind": "bridge"},
            {"id": "la-mainch", "lat": 33.7385, "lon": -118.2735, "en": "LA Main Channel", "ko": "LA 메인 수로", "kind": "channel"},
            {"id": "lb-pierj", "lat": 33.7345, "lon": -118.2025, "en": "Long Beach Pier J & G", "ko": "롱비치 피어 J · G", "kind": "terminal"},
            {"id": "lb-middle", "lat": 33.7520, "lon": -118.2150, "en": "Long Beach Middle Harbor", "ko": "롱비치 미들 하버", "kind": "terminal"},
        ],
    },
    "panama-canal": {
        "bbox": (8.962, -79.622, 9.028, -79.562),
        "aisBbox": (8.940, -79.640, 9.045, -79.545),
        "weatherStation": "MPTO",
        "waterMode": "canal_waterways",
        "landmarks": [
            {"id": "pa-miraflores", "lat": 8.9972, "lon": -79.5913, "en": "Miraflores Locks", "ko": "미라플로레스 갑문", "kind": "pier"},
            {"id": "pa-cocoli", "lat": 8.9852, "lon": -79.5988, "en": "Cocoli Locks (Neopanamax)", "ko": "코콜리 신갑문 (네오파나막스)", "kind": "terminal"},
            {"id": "pa-lake", "lat": 9.0085, "lon": -79.6020, "en": "Miraflores Lake", "ko": "미라플로레스 호수", "kind": "channel"},
            {"id": "pa-pedro", "lat": 9.0175, "lon": -79.6130, "en": "Pedro Miguel Locks", "ko": "페드로 미겔 갑문", "kind": "pier"},
            {"id": "pa-balboa", "lat": 8.9685, "lon": -79.5755, "en": "Pacific Approach & Balboa", "ko": "태평양 진입 수로 · 발보아", "kind": "channel"},
        ],
    },
    "hamburg-port": {
        "bbox": (53.505, 9.910, 53.552, 10.008),
        "aisBbox": (53.495, 9.895, 53.560, 10.020),
        "weatherStation": "EDDH",
        "waterMode": "canal_waterways",
        "landmarks": [
            {"id": "ham-burchard", "lat": 53.5320, "lon": 9.9320, "en": "HHLA Burchardkai Terminal", "ko": "부르하르트카이 컨테이너 터미널", "kind": "terminal"},
            {"id": "ham-kohlbrand", "lat": 53.5218, "lon": 9.9385, "en": "Köhlbrand Bridge", "ko": "쾰브란트 대교", "kind": "bridge"},
            {"id": "ham-elbphil", "lat": 53.54111, "lon": 9.98262, "en": "Elbphilharmonie & HafenCity", "ko": "엘프필하모니 · 하펜시티", "kind": "pier"},
            {"id": "ham-landung", "lat": 53.5458, "lon": 9.9690, "en": "Landungsbrücken Ferry Pier", "ko": "란둥스브뤼켄 여객선 부두", "kind": "pier"},
            {"id": "ham-elbe", "lat": 53.5425, "lon": 9.9480, "en": "Norderelbe Fairway", "ko": "엘베강 주항로", "kind": "channel"},
        ],
    },
    "sydney-harbour": {
        "bbox": (-33.872, 151.186, -33.834, 151.246),
        "aisBbox": (-33.880, 151.175, -33.825, 151.260),
        "weatherStation": "YSSY",
        "waterMode": "canal_waterways",
        "landmarks": [
            {"id": "syd-cq", "lat": -33.8612, "lon": 151.2108, "en": "Circular Quay Ferry Wharves", "ko": "서큘러 키 페리 터미널", "kind": "pier"},
            {"id": "syd-opera", "lat": -33.8568, "lon": 151.2153, "en": "Sydney Opera House", "ko": "시드니 오페라하우스", "kind": "terminal"},
            {"id": "syd-bridge", "lat": -33.8523, "lon": 151.2108, "en": "Sydney Harbour Bridge", "ko": "시드니 하버브리지", "kind": "bridge"},
            {"id": "syd-barangaroo", "lat": -33.8620, "lon": 151.2015, "en": "Barangaroo & Darling Harbour", "ko": "바랑가루 · 달링 하버", "kind": "pier"},
            {"id": "syd-channel", "lat": -33.8515, "lon": 151.2260, "en": "Port Jackson Main Channel", "ko": "포트 잭슨 주항로", "kind": "channel"},
        ],
    },
    "hong-kong-port": {
        "bbox": (22.278, 114.112, 22.342, 114.188),
        "aisBbox": (22.270, 114.100, 22.350, 114.200),
        "weatherStation": "VHHH",
        "waterMode": "canal_waterways",
        # Hong Kong's tunnels (Cross-Harbour, Western, Eastern) run under Victoria Harbour and the
        # covered alignments drawn on land are guesses; the scene map has no tunnel layer
        # (docs/fidelity/hong-kong-port.md, PR #22).
        "dropTunnels": True,
        # OSM height tags are used as they are; only the towers whose OSM way carries no height
        # are given a published one here. See docs/fidelity/hong-kong-port.md.
        "buildingHeights": {
            "25604760": {
                "height": 367,
                "source": "Bank of China Tower 367 m: https://en.wikipedia.org/wiki/Bank_of_China_Tower_(Hong_Kong) (top 367.4 m, roof 305 m, OSM way 25604760 has no height tag)",
            },
        },
        "landmarks": [
            {"id": "hk-kwai", "lat": 22.3320, "lon": 114.1240, "en": "Kwai Tsing Container Terminals", "ko": "콰이칭 컨테이너 터미널", "kind": "terminal"},
            {"id": "hk-stone", "lat": 22.3258, "lon": 114.1186, "en": "Stonecutters Bridge", "ko": "스톤커터스 대교", "kind": "bridge"},
            {"id": "hk-victoria", "lat": 22.2895, "lon": 114.1650, "en": "Victoria Harbour (Star Ferry)", "ko": "빅토리아 하버 · 스타페리", "kind": "channel"},
            {"id": "hk-central", "lat": 22.2868, "lon": 114.1585, "en": "Central Ferry Piers", "ko": "센트럴 페리 부두", "kind": "pier"},
            {"id": "hk-tst", "lat": 22.2938, "lon": 114.1690, "en": "Tsim Sha Tsui & Ocean Terminal", "ko": "침사추이 · 오션 터미널", "kind": "pier"},
            # The four towers that give Victoria Harbour its silhouette, named so the skyline reads.
            # Positions are the centroids of their OSM footprints; heights are on the buildings.
            {"id": "hk-icc", "lat": 22.30336, "lon": 114.16023, "en": "International Commerce Centre", "ko": "국제상업센터 (ICC)", "kind": "tower"},
            {"id": "hk-ifc2", "lat": 22.28529, "lon": 114.15928, "en": "Two International Finance Centre", "ko": "국제금융센터 2 (IFC)", "kind": "tower"},
            {"id": "hk-boc", "lat": 22.27933, "lon": 114.16153, "en": "Bank of China Tower", "ko": "중국은행 타워", "kind": "tower"},
            {"id": "hk-centralplaza", "lat": 22.27995, "lon": 114.17364, "en": "Central Plaza", "ko": "센트럴 플라자", "kind": "tower"},
        ],
    },
}


def dp_simplify(pts, eps=0.000035):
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


def fetch_osm_tiles_as_overpass(bbox, scene_id: str, tx=2, ty=2):
    S, W, N, E = bbox
    elements = []
    seen_n, seen_w, seen_r = set(), set(), set()

    def grab(w0, s0, w1, s1, label, depth=0):
        url = f"https://api.openstreetmap.org/api/0.6/map?bbox={w0:.5f},{s0:.5f},{w1:.5f},{s1:.5f}"
        print(f"[{scene_id}] Fetching OSM tile {label}...")
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        try:
            with urllib.request.urlopen(req, timeout=55) as resp:
                root = ET.fromstring(resp.read())
        except urllib.error.HTTPError as exc:
            if exc.code == 429 and depth < 3:
                wait_s = 6 * (depth + 1)
                print(f"  [{scene_id}] HTTP 429 rate-limit on {label}, backing off {wait_s}s...")
                time.sleep(wait_s)
                grab(w0, s0, w1, s1, label, depth + 1)
                return
            if exc.code == 400 and depth < 2:
                mx, my = (w0 + w1) / 2, (s0 + s1) / 2
                grab(w0, s0, mx, my, f"{label}.sw", depth + 1)
                grab(mx, s0, w1, my, f"{label}.se", depth + 1)
                grab(w0, my, mx, s1, f"{label}.nw", depth + 1)
                grab(mx, my, w1, s1, f"{label}.ne", depth + 1)
                return
            raise
        for el in root:
            if el.tag == "node":
                nid = int(el.attrib["id"])
                if nid in seen_n:
                    continue
                seen_n.add(nid)
                elements.append({
                    "type": "node",
                    "id": nid,
                    "lon": float(el.attrib["lon"]),
                    "lat": float(el.attrib["lat"]),
                    "tags": {c.attrib["k"]: c.attrib["v"] for c in el if c.tag == "tag"},
                })
            elif el.tag == "way":
                wid = int(el.attrib["id"])
                if wid in seen_w:
                    continue
                seen_w.add(wid)
                elements.append({
                    "type": "way",
                    "id": wid,
                    "nodes": [int(c.attrib["ref"]) for c in el if c.tag == "nd"],
                    "tags": {c.attrib["k"]: c.attrib["v"] for c in el if c.tag == "tag"},
                })
            elif el.tag == "relation":
                rid = int(el.attrib["id"])
                if rid in seen_r:
                    continue
                seen_r.add(rid)
                elements.append({
                    "type": "relation",
                    "id": rid,
                    "members": [
                        {"type": c.attrib.get("type"), "ref": int(c.attrib["ref"]), "role": c.attrib.get("role", "")}
                        for c in el
                        if c.tag == "member"
                    ],
                    "tags": {c.attrib["k"]: c.attrib["v"] for c in el if c.tag == "tag"},
                })
        time.sleep(0.3)

    for iy in range(ty):
        for ix in range(tx):
            grab(W + (E - W) * ix / tx, S + (N - S) * iy / ty, W + (E - W) * (ix + 1) / tx, S + (N - S) * (iy + 1) / ty, f"({ix+1}/{tx},{iy+1}/{ty})")
    return {"elements": elements}


OVERPASS_ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
]


def _arg_value(name: str):
    for a in sys.argv[1:]:
        if a.startswith(f"--{name}="):
            return a.split("=", 1)[1]
    return None


def fetch_overpass(query: str, scene_id: str, bbox=None):
    """Overpass with mirror fallback. --cache=DIR keeps the raw answer so a
    rebuild of the derived layers never needs the network again."""
    cache_dir = _arg_value("cache")
    cache_file = Path(cache_dir) / f"{scene_id}.overpass.json" if cache_dir else None
    if cache_file and cache_file.exists():
        print(f"[{scene_id}] Using cached Overpass answer {cache_file}")
        return json.loads(cache_file.read_text())
    if "--osm-tiles" in sys.argv and bbox is not None:
        parsed = fetch_osm_tiles_as_overpass(bbox, scene_id)
        if cache_file:
            cache_file.parent.mkdir(parents=True, exist_ok=True)
            cache_file.write_text(json.dumps(parsed))
        return parsed
    data = urllib.parse.urlencode({"data": query}).encode("utf-8")
    for attempt in range(2):
        for ep in OVERPASS_ENDPOINTS:
            try:
                print(f"[{scene_id}] Querying {ep}...")
                req = urllib.request.Request(ep, data=data, headers={"User-Agent": UA})
                with urllib.request.urlopen(req, timeout=200) as resp:
                    raw = resp.read()
                parsed = json.loads(raw)
                if "remark" in parsed and "runtime error" in str(parsed.get("remark")):
                    raise RuntimeError(parsed["remark"])
                if len(parsed.get("elements") or []) < 10:
                    raise RuntimeError("empty answer")
                if cache_file:
                    cache_file.parent.mkdir(parents=True, exist_ok=True)
                    cache_file.write_bytes(raw)
                return parsed
            except Exception as exc:
                print(f"  [{scene_id}] {ep} failed ({exc})")
                time.sleep(5 * (attempt + 1))
    if bbox is not None:
        parsed = fetch_osm_tiles_as_overpass(bbox, scene_id)
        if cache_file:
            cache_file.parent.mkdir(parents=True, exist_ok=True)
            cache_file.write_text(json.dumps(parsed))
        return parsed
    raise RuntimeError(f"Overpass failed for {scene_id}")


def fetch_live_ais(ais_bbox, scene_id):
    s, w, n, e = ais_bbox
    url = f"https://openwaters.io/ais/api/vessels?bbox={s},{w},{n},{e}"
    try:
        req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
        with urllib.request.urlopen(req, timeout=20) as resp:
            gj = json.loads(resp.read())
        vessels = []
        for f in gj.get("features", []):
            coords = f.get("geometry", {}).get("coordinates") or []
            p = f.get("properties") or {}
            if len(coords) < 2:
                continue
            mmsi = int(p.get("mmsi") or 0)
            if not mmsi:
                continue
            vessels.append({
                "id": str(mmsi),
                "mmsi": mmsi,
                "name": str(p.get("name") or f"VESSEL {mmsi}").strip(),
                "flag": str(p.get("flag") or "")[:2].upper(),
                "shipType": int(p.get("type") or 70),
                "length": max(18, min(400, int(p.get("length") or 120))),
                "beam": max(6, min(65, int(p.get("beam") or 20))),
                "destination": str(p.get("destination") or "").strip(),
                "navStatus": p.get("navStatus"),
                "lon": round(float(coords[0]), 5),
                "lat": round(float(coords[1]), 5),
                "sog": round(float(p.get("sog") or 0), 1),
                "cog": p.get("cog"),
                "heading": p.get("heading"),
                "seen": p.get("seen"),
            })
        print(f"[{scene_id}] Open Waters live AIS returned {len(vessels)} vessels")
        return vessels[:85]
    except Exception as exc:
        print(f"[{scene_id}] Open Waters AIS fallback ({exc})")
        return []


# Land/water are built on a box this much larger than the scene bbox on every
# side, so panning to the edge never reveals a bare sea backdrop.
CLIP_MARGIN_FRAC = 0.25


def clip_box(cfg):
    S, W, N, E = cfg["bbox"]
    mx, my = (E - W) * CLIP_MARGIN_FRAC, (N - S) * CLIP_MARGIN_FRAC
    return (round(W - mx, 5), round(S - my, 5), round(E + mx, 5), round(N + my, 5))


# --- Building heights and how many mapped buildings a scene keeps ---
# A port scene used to keep the 280 largest footprints only, without any height tag, so a dense
# city next to the water (Hong Kong) came out as one block of 34-80 m boxes with no skyline.
# Heights and floor counts are now carried from the OSM tags and the size cut keeps the tall
# surveyed towers, however small their footprint.
BUILDING_MIN_COUNT = 280
BUILDING_MAX_COUNT = 1500
BUILDING_SLACK = 0.34  # share of the mapped buildings kept when the scene is big enough for it
BUILDING_TALL_H = 40  # metres: a surveyed building this tall is kept before the size cut
BUILDING_TALL_LEVELS = 12  # floors: same, from building:levels


def _parse_measure(raw):
    """First number of an OSM measure tag: '484', '484.0', '484 m', '12;15'."""
    if raw is None:
        return None
    text = str(raw).strip().replace("m", "").strip()
    if not text:
        return None
    first = text.split(";")[0].split(":")[0].split()[0]
    try:
        return float(first)
    except ValueError:
        return None


def extract_building_height(tags):
    """OSM `height` (m) and `building:levels` (floors), sanity-ranged like osm_urban_geometry.py."""
    out = {}
    h = _parse_measure(tags.get("height"))
    if h is not None and 2 <= h <= 700:
        out["height"] = round(h, 1)
    lv = _parse_measure(tags.get("building:levels"))
    if lv is None:
        lv = _parse_measure(tags.get("building:levels:aboveground"))
    if lv is not None and 1 <= lv <= 200:
        out["levels"] = round(lv, 1)
    return out


def building_count_budget(cfg, candidates):
    """How many mapped buildings to keep: the 280 floor for a sparse port, more for a dense city.

    Grows with the clip-box area and the mapped density (candidates per km2), so Hong Kong keeps
    its towers while a small port scene stays at 280. Never more than BUILDING_MAX_COUNT.
    """
    W, S, E, N = clip_box(cfg)
    m_deg_lat = 111_320.0
    m_deg_lon = m_deg_lat * math.cos(math.radians((S + N) / 2))
    area_km2 = (N - S) * m_deg_lat * (E - W) * m_deg_lon / 1e6
    if area_km2 <= 0:
        return BUILDING_MIN_COUNT
    density = len(candidates) / area_km2  # mapped buildings per km2, larger than 1 only in a city
    budget = round(len(candidates) * BUILDING_SLACK) if density >= 4 else BUILDING_MIN_COUNT
    budget = max(BUILDING_MIN_COUNT, min(BUILDING_MAX_COUNT, budget))
    return int(budget)


def build_query(cfg):
    S, W, N, E = cfg["bbox"]
    bb = f"{S},{W},{N},{E}"
    cw, cs, ce, cn = clip_box(cfg)
    cb = f"{cs},{cw},{cn},{ce}"
    return f"""
    [out:json][timeout:180];
    (
      way["natural"="coastline"]({cb});
      way["natural"="water"]({cb});
      relation["natural"="water"]({cb});
      way["waterway"~"^(riverbank|dock|canal|lock_gate)$"]({cb});
      relation["waterway"~"^(riverbank|dock)$"]({cb});
      way["man_made"~"pier|quay|breakwater|groyne|crane"]({bb});
      node["man_made"="crane"]({bb});
      node["seamark:type"]({bb});
      way["landuse"]({bb});
      way["natural"~"^(bare_rock|scrub|wood)$"]({bb});
      way["leisure"="park"]({bb});
      way["highway"~"motorway|trunk|primary|secondary"]({bb});
      way["railway"~"rail|light_rail|subway"]({bb});
      way["building"]({bb});
    );
    (._;>;);
    out body;
    """


def cut_ring(ring, cut, edge):
    """Replace the run of a closed ring that lies inside `cut` by the path `edge`.

    Used for imagery-checked corrections of an OSM coastline (water inside a closed coastline).
    The ring is unchanged when none, or not one contiguous run, of its vertices is inside `cut`.
    """
    from maritime_land import point_in_ring

    pts = ring[:-1] if ring[0] == ring[-1] else list(ring)
    n = len(pts)
    inside = [point_in_ring(p[0], p[1], cut) for p in pts]
    if not any(inside) or all(inside):
        return ring
    start = next(i for i in range(n) if inside[i] and not inside[i - 1])
    if sum(1 for i in range(n) if inside[i] and not inside[i - 1]) != 1:
        return ring
    run = 0
    while inside[(start + run) % n]:
        run += 1
    before = pts[(start - 1) % n]
    path = [list(p) for p in edge]
    d0 = (path[0][0] - before[0]) ** 2 + (path[0][1] - before[1]) ** 2
    d1 = (path[-1][0] - before[0]) ** 2 + (path[-1][1] - before[1]) ** 2
    if d1 < d0:
        path.reverse()
    keep = [pts[(start + run + k) % n] for k in range(n - run)]
    out = path + keep
    return out + [out[0]]


def is_water_area(tags: dict) -> bool:
    return tags.get("natural") == "water" or tags.get("waterway") in ("riverbank", "dock", "canal")


def build_map_layers(raw: dict, cfg: dict, scene_id: str = "scene"):
    """Turn an Overpass answer into HarborMapLayer layers. Network free."""
    rect = clip_box(cfg)
    nodes, ways, rels = {}, {}, []
    for el in raw.get("elements", []):
        et = el["type"]
        if et == "node":
            nodes[el["id"]] = (round(el["lon"], 5), round(el["lat"], 5), el.get("tags") or {})
        elif et == "way":
            ways[el["id"]] = (el.get("nodes") or [], el.get("tags") or {})
        elif et == "relation":
            rels.append(el)

    def coords(nds):
        return [list(nodes[n][:2]) for n in nds if n in nodes]

    def resolve(nds, eps=0.00004):
        pts = coords(nds)
        if len(pts) < 2:
            return []
        return dp_simplify(pts, eps)

    def simplify_ring(ring, eps):
        out = dp_simplify(ring, eps)
        return out if len(out) >= 4 else ring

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
    tunnels = []
    kept_tunnels = []
    drop_ways = set(cfg.get("dropWays", []))
    stats = {"tunnelRoads": 0, "tunnelRails": 0, "sunkenOverWater": 0, "undergroundWater": 0, "waterHoles": 0,
             "buildingHeightOverrides": 0}
    sunken = []  # (layer name, item): layer<0 ways, decided once land/water is known

    for _, (lon, lat, tags) in nodes.items():
        if not tags:
            continue
        if tags.get("man_made") == "crane":
            layers["cranes"].append({"pt": [lon, lat]})
        elif tags.get("seamark:type"):
            layers["seamarks"].append({
                "pt": [lon, lat],
                "kind": tags.get("seamark:type", "buoy"),
                "color": tags.get("seamark:light:colour") or tags.get("seamark:buoy_lateral:colour") or "",
                "name": tags.get("seamark:name") or tags.get("name") or "",
            })

    # --- Water areas: multipolygon relations keep their islands as holes ----
    water_polys = []
    relation_member_ways = set()

    def add_water(outer, holes, kind):
        ring = clip_ring(outer, rect)
        if len(ring) < 4 or abs(signed_area(open_ring(ring))) < 1e-10:
            return
        item = {"pts": simplify_ring(ring, 0.000045), "closed": True, "kind": kind}
        kept = []
        for h in holes:
            hr = clip_ring(h, rect)
            if len(hr) >= 4 and abs(signed_area(open_ring(hr))) > 1e-10:
                kept.append(simplify_ring(hr, 0.00004))
        if kept:
            item["holes"] = kept
            stats["waterHoles"] += len(kept)
        water_polys.append(item)

    for rel in rels:
        tags = rel.get("tags") or {}
        if tags.get("type") != "multipolygon" or not is_water_area(tags):
            continue
        if is_underground(tags) or tags.get("covered") == "yes":
            stats["undergroundWater"] += 1
            continue
        members = [(m.get("role", ""), m["ref"]) for m in rel.get("members", []) if m.get("type") == "way"]
        relation_member_ways.update(r for _, r in members)
        outers, inners = multipolygon_rings(members, {k: v[0] for k, v in ways.items()})
        for outer, holes in assign_holes([coords(o) for o in outers], [coords(i) for i in inners]):
            add_water(outer, holes, tags.get("water") or tags.get("waterway") or "water")

    coast_seqs = []
    bldg_candidates = []
    for wid, (nds, tags) in ways.items():
        if not tags:
            continue
        if wid in drop_ways:
            stats["droppedWays"] = stats.get("droppedWays", 0) + 1
            continue
        if tags.get("natural") == "coastline":
            coast_seqs.append(nds)
            continue
        if is_water_area(tags):
            if wid in relation_member_ways:
                continue  # already drawn through its multipolygon (with holes)
            if is_underground(tags) or tags.get("covered") == "yes":
                stats["undergroundWater"] += 1
                continue
            pts = coords(nds)
            if len(pts) >= 4 and pts[0] == pts[-1]:
                add_water(pts, [], tags.get("waterway") or "water")
            continue
        mm = tags.get("man_made")
        if mm in ("pier", "quay"):
            pts = resolve(nds, 0.00003)
            if pts:
                layers["piers"].append({"pts": pts, "closed": pts[0] == pts[-1]})
            continue
        if mm in ("breakwater", "groyne"):
            pts = resolve(nds, 0.00003)
            if pts:
                layers["breakwaters"].append({"pts": pts, "closed": pts[0] == pts[-1]})
            continue
        if mm == "crane":
            pts = resolve(nds, 0.00002)
            if pts:
                cx = round(sum(p[0] for p in pts) / len(pts), 5)
                cy = round(sum(p[1] for p in pts) / len(pts), 5)
                layers["cranes"].append({"pt": [cx, cy]})
            continue
        if tags.get("highway") in ("motorway", "motorway_link", "trunk", "primary", "secondary"):
            if is_underground(tags):
                stats["tunnelRoads"] += 1
                if tags.get("tunnel") and tags.get("tunnel") != "no" and tags["highway"] in ("motorway", "trunk", "primary"):
                    pts = resolve(nds, 0.000045)
                    if pts:
                        # Kept only when it runs under land: a harbour crossing under water must
                        # not be painted on the water surface (Hong Kong's Cross-Harbour tunnels).
                        tunnels.append({"pts": pts, "kind": tags["highway"]})
                continue
            pts = resolve(nds, 0.000045)
            if pts:
                item = {"pts": pts, "kind": tags["highway"]}
                if tags.get("bridge") and tags.get("bridge") != "no":
                    layers["bridges"].append(item)
                elif is_sunken(tags):
                    sunken.append(("roads", item))
                else:
                    layers["roads"].append(item)
            continue
        if tags.get("railway"):
            if is_underground(tags):
                stats["tunnelRails"] += 1
                continue
            pts = resolve(nds, 0.000045)
            if pts:
                item = {"pts": pts, "kind": tags["railway"]}
                if is_sunken(tags) and not (tags.get("bridge") and tags.get("bridge") != "no"):
                    sunken.append(("railways", item))
                else:
                    layers["railways"].append(item)
            continue
        if tags.get("natural") in ("bare_rock", "scrub", "wood") and not tags.get("landuse"):
            pts = resolve(nds, 0.00003)
            if len(pts) >= 4 and pts[0] == pts[-1]:
                lons = [p[0] for p in pts]; lats = [p[1] for p in pts]
                if max(max(lons) - min(lons), max(lats) - min(lats)) >= 0.0008:
                    layers["landuse"].append({"pts": pts, "closed": True, "kind": tags["natural"]})
            continue
        if tags.get("landuse") or tags.get("leisure") == "park":
            pts = resolve(nds, 0.000055)
            if len(pts) >= 4 and pts[0] == pts[-1]:
                lons = [p[0] for p in pts]; lats = [p[1] for p in pts]
                # Both axes, not the longer one: a 358 m strip that is 7 m wide passes a
                # `max(...)` test and then paints as a thin opaque pane on the terrain (2026-12-07
                # Panama review of a 'translucent rectangle' next to the buildings, which was this).
                if min(max(lons) - min(lons), max(lats) - min(lats)) >= 0.00014:
                    layers["landuse"].append({"pts": pts, "closed": True, "kind": tags.get("landuse") or "park"})
            continue
        if tags.get("building") and tags.get("building") != "no":
            pts = resolve(nds, 0.00003)
            if len(pts) >= 4 and pts[0] == pts[-1]:
                lons = [p[0] for p in pts]; lats = [p[1] for p in pts]
                span = max(max(lons) - min(lons), max(lats) - min(lats))
                if span >= 0.00038:
                    b = {"pts": pts, "closed": True, "kind": tags.get("building", "yes")}
                    if tags.get("name:en") or tags.get("name"):
                        b["name"] = tags.get("name:en") or tags.get("name")
                    hints = extract_building_height(tags)
                    override = cfg.get("buildingHeights", {}).get(str(wid))
                    if override:
                        hints["height"] = float(override["height"])
                        stats["buildingHeightOverrides"] = stats.get("buildingHeightOverrides", 0) + 1
                    b.update(hints)
                    tall = (hints.get("height", 0) >= BUILDING_TALL_H
                            or hints.get("levels", 0) >= BUILDING_TALL_LEVELS)
                    bldg_candidates.append({"span": span, "tall": tall, "b": b})

    # Tall surveyed buildings come first, then the largest footprints: a 484 m tower on a small
    # lot (ICC) must not be cut for a big flat warehouse.
    bldg_candidates.sort(key=lambda c: (not c["tall"], -c["span"]))
    budget = building_count_budget(cfg, bldg_candidates)
    layers["buildings"] = [c["b"] for c in bldg_candidates[:budget]]
    stats["buildingBudget"] = budget
    stats["buildingMapped"] = len(bldg_candidates)
    stats["buildingWithHeight"] = sum(1 for b in layers["buildings"] if b.get("height"))
    stats["buildingWithLevels"] = sum(1 for b in layers["buildings"] if b.get("levels"))
    stats["buildingTallest"] = max([b.get("height", 0) for b in layers["buildings"]] or [0])

    # --- Land: OSM coastline (land on the left) closed along the clip box ----
    coast_chains = [coords(c) for c in stitch(coast_seqs, False)]
    land_rings, sea_rings = coastline_land(
        coast_chains,
        rect,
        default_land=cfg.get("defaultSurface", "land" if cfg["waterMode"] != "coastline_south" else "sea") == "land",
        log=lambda m: print(f"  [{scene_id}] {m}"),
    )
    for ring in land_rings:
        layers["landPolygons"].append({"pts": simplify_ring(ring, 0.00004), "closed": True})
    for ring in sea_rings:
        water_polys.append({"pts": simplify_ring(ring, 0.00004), "closed": True, "kind": "sea"})
    for chain in coast_chains:
        for run in clip_polyline(chain, rect):
            pts = dp_simplify(run, 0.00004)
            if len(pts) >= 2:
                layers["coastlines"].append({"pts": pts, "closed": pts[0] == pts[-1]})
    for edit in cfg.get("seaCuts", []):
        for layer in ("landPolygons", "coastlines"):
            for item in layers[layer]:
                if item.get("closed"):
                    item["pts"] = cut_ring(item["pts"], edit["cut"], edit["edge"])
    for pts in cfg.get("extraBreakwaters", []):
        layers["breakwaters"].append({"pts": pts, "closed": False})
    for item in cfg.get("extraWater", []):
        water_polys.append({"pts": item["pts"], "closed": True, "kind": item.get("kind", "water")})
    for item in tunnels:
        if cfg.get("dropTunnels"):
            stats["tunnelDropped"] = stats.get("tunnelDropped", 0) + 1
            continue
        if touches_water(item["pts"], layers["landPolygons"], water_polys):
            stats["tunnelOverWater"] = stats.get("tunnelOverWater", 0) + 1
        else:
            kept_tunnels.append(item)
    if kept_tunnels:
        layers["tunnels"] = kept_tunnels
    layers["waterPolygons"] = water_polys
    for name, item in sunken:
        if touches_water(item["pts"], layers["landPolygons"], water_polys):
            stats["sunkenOverWater"] += 1
        else:
            layers[name].append(item)
    return layers, stats


def compile_maritime(scene_id: str):
    cfg = MARITIME_CONFIGS[scene_id]
    S, W, N, E = cfg["bbox"]
    raw = fetch_overpass(build_query(cfg), scene_id, bbox=cfg["bbox"])
    layers, stats = build_map_layers(raw, cfg, scene_id)

    out_dir = ROOT_DIR / f"public/scenes/{scene_id}/data"
    out_dir.mkdir(parents=True, exist_ok=True)
    map_path = out_dir / "map-osm.json"
    map_path.write_text(json.dumps({
        "scene": scene_id,
        "bbox": {"minLat": S, "minLon": W, "maxLat": N, "maxLon": E},
        "attribution": "Map data © OpenStreetMap contributors",
        "landmarks": cfg["landmarks"],
        "layers": layers,
    }, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    print(f"[{scene_id}] Wrote {map_path} ({map_path.stat().st_size / 1024:.1f} KB) | land={len(layers['landPolygons'])}, water={len(layers['waterPolygons'])}, piers={len(layers['piers'])}, cranes={len(layers['cranes'])}, bldgs={len(layers['buildings'])}, seamarks={len(layers['seamarks'])} | dropped {stats}")
    print(f"[{scene_id}] Buildings: mapped={stats.get('buildingMapped')}, kept={len(layers['buildings'])}, budget={stats.get('buildingBudget')}, with height={stats.get('buildingWithHeight')}, with levels={stats.get('buildingWithLevels')}, tallest={stats.get('buildingTallest')} m")
    if "--map-only" in sys.argv:
        return

    # Only real AIS observations are bundled. A quiet capture stays small (or empty) rather than
    # being padded with invented ships and MMSIs: docs/data-provenance.md.
    vessels = fetch_live_ais(cfg["aisBbox"], scene_id)

    replay_path = out_dir / "sample-replay.json"
    replay_path.write_text(json.dumps({
        "scene": scene_id,
        "recordedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "weather": None,
        "attribution": "Recorded AIS snapshot via Open Waters AIS (not live)" if vessels else "No recorded AIS observations bundled for this port. Vessels come from the live Open Waters AIS feed only (docs/data-provenance.md).",
        "vessels": vessels,
    }, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    print(f"[{scene_id}] Wrote {replay_path} ({len(vessels)} vessels)")


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    targets = list(MARITIME_CONFIGS.keys()) if "--all" in sys.argv or not args else args
    for sid in targets:
        compile_maritime(sid)
