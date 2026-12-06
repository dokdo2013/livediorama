#!/usr/bin/env python3
"""Universal data-driven Overpass OSM + Live Open Waters AIS compiler for LiveDiorama Maritime scenes.

Generates `public/scenes/<scene_id>/data/map-osm.json` and `sample-replay.json`
for any global port or canal (Singapore Strait, Port of LA/Long Beach, Panama Canal, etc.),
consuming the single shared HarborMapLayer renderer.

Usage:
  python3 scripts/fetch_maritime_scene.py singapore-strait port-of-los-angeles panama-canal
  python3 scripts/fetch_maritime_scene.py --all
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

UA = "LiveDiorama/0.8 (https://diorama24.live; open-source)"
ROOT_DIR = Path(__file__).resolve().parent.parent

MARITIME_CONFIGS = {
    "singapore-strait": {
        "bbox": (1.242, 103.758, 1.292, 103.858),
        "aisBbox": (1.225, 103.745, 1.300, 103.875),
        "weatherStation": "WSSS",
        "waterMode": "coastline_south",  # Strait is south of Singapore mainland/Sentosa
        "landmarks": [
            {"id": "sg-pasir", "lat": 1.2735, "lon": 103.7760, "en": "Pasir Panjang Terminal", "ko": "파시르판장 컨테이너 터미널", "kind": "terminal"},
            {"id": "sg-keppel", "lat": 1.2645, "lon": 103.8355, "en": "Keppel & Brani Terminals", "ko": "케펠 · 브라니 부두", "kind": "terminal"},
            {"id": "sg-sentosa", "lat": 1.2510, "lon": 103.8240, "en": "Sentosa Island", "ko": "센토사 섬", "kind": "island"},
            {"id": "sg-strait", "lat": 1.2490, "lon": 103.7900, "en": "Singapore Strait TSS", "ko": "싱가포르 해협 주항로", "kind": "channel"},
            {"id": "sg-cruise", "lat": 1.2655, "lon": 103.8210, "en": "HarbourFront Cruise Centre", "ko": "하버프론트 크루즈 터미널", "kind": "pier"},
        ],
        "fallbackVessels": [
            ("EVER ACE", 70, 400, 61, 103.782, 1.252, 11.4, 108, "SGSIN", "PA"),
            ("MSC GULSUN", 70, 399, 61, 103.816, 1.246, 12.1, 286, "NLRTM", "PA"),
            ("CMA CGM JACQUES SAADE", 70, 400, 61, 103.778, 1.268, 0.1, 122, "SGSIN", "FR"),
            ("HMM ALGECIRAS", 70, 399, 61, 103.792, 1.266, 0.0, 122, "KRPUS", "KR"),
            ("ONE APUS", 70, 364, 51, 103.834, 1.263, 0.2, 95, "JPTYO", "JP"),
            ("MAERSK MC-KINNEY MOLLER", 70, 399, 59, 103.802, 1.250, 9.8, 110, "CNSHA", "DK"),
            ("VLCC PACIFIC SPIRIT", 80, 333, 60, 103.768, 1.248, 8.6, 290, "OMDB", "SG"),
            ("SENTOSA FERRY 01", 60, 44, 11, 103.820, 1.261, 14.2, 195, "BATAM", "SG"),
            ("PSA TUG TITAN", 52, 32, 11, 103.788, 1.262, 6.4, 48, "SGSIN", "SG"),
            ("BUNKER STAR 8", 80, 98, 18, 103.842, 1.255, 5.2, 240, "SGSIN", "SG"),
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
        "fallbackVessels": [
            ("CMA CGM MARCO POLO", 70, 396, 54, -118.248, 33.728, 0.1, 180, "USLAX", "GB"),
            ("EVER GIVEN", 70, 400, 59, -118.268, 33.742, 6.8, 355, "USLAX", "PA"),
            ("COSCO SHIPPING UNIVERSE", 70, 400, 58, -118.214, 33.748, 0.0, 90, "USLGB", "HK"),
            ("HMM OSLO", 70, 399, 61, -118.228, 33.736, 8.2, 320, "USLGB", "KR"),
            ("MAERSK EDINBURGH", 70, 366, 48, -118.254, 33.732, 0.0, 178, "USLAX", "DK"),
            ("ONE COLUMBA", 70, 364, 51, -118.204, 33.734, 0.1, 180, "USLGB", "JP"),
            ("PACIFIC CRUISE PRINCESS", 60, 290, 36, -118.276, 33.748, 0.0, 0, "USLAX", "BM"),
            ("FOSS TUG SAN PEDRO", 52, 34, 12, -118.266, 33.735, 7.5, 25, "USLAX", "US"),
            ("CATALINA EXPRESS", 60, 44, 11, -118.271, 33.722, 18.4, 195, "AVALON", "US"),
            ("CHEVRON CALIFORNIA", 80, 248, 44, -118.234, 33.724, 9.1, 125, "USLGB", "US"),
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
        "fallbackVessels": [
            ("COSCO SHIPPING PANAMA", 70, 300, 48, -79.5988, 8.9855, 2.4, 326, "USNYC", "MH"),
            ("EVER LAMBENT", 70, 334, 46, -79.5912, 8.9974, 1.8, 328, "NLRTM", "TW"),
            ("MSC ARIANE", 70, 366, 48, -79.6032, 9.0072, 5.4, 322, "USMIA", "PA"),
            ("MAERSK ENSENADA", 70, 300, 48, -79.5842, 8.9760, 6.2, 146, "CLVAP", "SG"),
            ("LNG PACIFIC VENTURE", 80, 292, 46, -79.6122, 9.0168, 2.1, 144, "JPTYO", "BS"),
            ("ONE TRITON", 70, 366, 51, -79.5780, 8.9695, 7.6, 328, "USHOU", "JP"),
            ("ACP TUG CERRO ANCON", 52, 30, 12, -79.5955, 8.9912, 5.0, 325, "CANAL", "PA"),
            ("ACP TUG MIRAFLORES", 52, 30, 12, -79.6002, 8.9895, 4.5, 148, "CANAL", "PA"),
            ("CARNIVAL PANAMA", 60, 293, 32, -79.5892, 8.9935, 3.1, 148, "MXCBO", "PA"),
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
            {"id": "ham-elbphil", "lat": 53.5413, "lon": 9.9841, "en": "Elbphilharmonie & HafenCity", "ko": "엘프필하모니 · 하펜시티", "kind": "pier"},
            {"id": "ham-landung", "lat": 53.5458, "lon": 9.9690, "en": "Landungsbrücken Ferry Pier", "ko": "란둥스브뤼켄 여객선 부두", "kind": "pier"},
            {"id": "ham-elbe", "lat": 53.5425, "lon": 9.9480, "en": "Norderelbe Fairway", "ko": "엘베강 주항로", "kind": "channel"},
        ],
        "fallbackVessels": [
            ("HAPAG-LLOYD BERLIN EXPRESS", 70, 400, 61, 9.9310, 53.5335, 0.1, 118, "DEHAM", "DE"),
            ("HMM HAMBURG", 70, 399, 61, 9.9440, 53.5430, 8.4, 272, "NLRTM", "KR"),
            ("MSC TESSA", 70, 400, 61, 9.9360, 53.5160, 0.0, 175, "DEHAM", "LR"),
            ("HADAG FERRY 62", 60, 30, 8, 9.9690, 53.5445, 11.2, 265, "FINKENWERDER", "DE"),
            ("AIDANOVA", 60, 337, 42, 9.9560, 53.5360, 0.0, 95, "DEHAM", "IT"),
            ("BUGSIER 6 TUG", 52, 31, 11, 9.9480, 53.5390, 6.2, 310, "DEHAM", "DE"),
            ("ELBE BARGE 14", 70, 110, 11, 9.9780, 53.5405, 7.1, 96, "MAGDEBURG", "DE"),
            ("CMA CGM ELBE", 70, 366, 48, 9.9210, 53.5435, 9.2, 88, "DEHAM", "FR"),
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
        "fallbackVessels": [
            ("MANLY FERRY FRESHWATER", 60, 70, 13, 151.2165, -33.8542, 14.5, 42, "MANLY", "AU"),
            ("EMERALD CLASS CATHERINE", 60, 37, 10, 151.2115, -33.8588, 16.2, 12, "TARONGA", "AU"),
            ("RIVERCAT PARRAMATTA", 60, 38, 10, 151.2045, -33.8555, 17.8, 285, "PARRAMATTA", "AU"),
            ("OVATION OF THE SEAS", 60, 348, 41, 151.2092, -33.8585, 0.0, 180, "AUSYD", "BS"),
            ("SYDNEY HARBOUR TUG", 52, 30, 11, 151.2215, -33.8520, 7.2, 250, "AUSYD", "AU"),
            ("WATSONS BAY FERRY", 60, 35, 9, 151.2280, -33.8510, 15.6, 85, "WATSONS BAY", "AU"),
            ("DARLING HARBOUR CAT", 60, 34, 9, 151.2008, -33.8615, 11.4, 355, "BARANGAROO", "AU"),
            ("CAPTAIN COOK CRUISER", 60, 48, 12, 151.2190, -33.8575, 8.8, 295, "CIRCULAR QUAY", "AU"),
        ],
    },
    "hong-kong-port": {
        "bbox": (22.278, 114.112, 22.342, 114.188),
        "aisBbox": (22.270, 114.100, 22.350, 114.200),
        "weatherStation": "VHHH",
        "waterMode": "canal_waterways",
        "landmarks": [
            {"id": "hk-kwai", "lat": 22.3320, "lon": 114.1240, "en": "Kwai Tsing Container Terminals", "ko": "콰이칭 컨테이너 터미널", "kind": "terminal"},
            {"id": "hk-stone", "lat": 22.3152, "lon": 114.1320, "en": "Stonecutters Bridge", "ko": "스톤커터스 대교", "kind": "bridge"},
            {"id": "hk-victoria", "lat": 22.2895, "lon": 114.1650, "en": "Victoria Harbour (Star Ferry)", "ko": "빅토리아 하버 · 스타페리", "kind": "channel"},
            {"id": "hk-central", "lat": 22.2868, "lon": 114.1585, "en": "Central Ferry Piers", "ko": "센트럴 페리 부두", "kind": "pier"},
            {"id": "hk-tst", "lat": 22.2938, "lon": 114.1690, "en": "Tsim Sha Tsui & Ocean Terminal", "ko": "침사추이 · 오션 터미널", "kind": "pier"},
        ],
        "fallbackVessels": [
            ("OOCL HONG KONG", 70, 400, 59, 114.1235, 22.3310, 0.1, 145, "HKHKG", "HK"),
            ("COSCO SHIPPING ARIES", 70, 400, 58, 114.1285, 22.3260, 0.0, 145, "HKHKG", "HK"),
            ("EVER GOLDEN", 70, 400, 59, 114.1365, 22.3080, 9.8, 325, "HKHKG", "PA"),
            ("STAR FERRY MORNING STAR", 60, 34, 9, 114.1635, 22.2902, 8.6, 22, "TST", "HK"),
            ("STAR FERRY NIGHT STAR", 60, 34, 9, 114.1655, 22.2912, 8.4, 202, "CENTRAL", "HK"),
            ("TURBOJET MACAU", 60, 42, 11, 114.1480, 22.2930, 28.5, 275, "MACAU", "HK"),
            ("HMM ST PETERSBURG", 70, 399, 61, 114.1460, 22.2960, 10.4, 112, "KRPUS", "KR"),
            ("HONG KONG SALVAGE TUG", 52, 32, 11, 114.1310, 22.3185, 6.5, 165, "HKHKG", "HK"),
            ("AQUA LUNA JUNK", 60, 28, 8, 114.1720, 22.2900, 6.2, 280, "VICTORIA", "HK"),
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


def fetch_overpass(query: str, scene_id: str, bbox=None):
    if "--osm-tiles" in sys.argv and bbox is not None:
        return fetch_osm_tiles_as_overpass(bbox, scene_id)
    endpoints = ["https://overpass-api.de/api/interpreter"]
    data = urllib.parse.urlencode({"data": query}).encode("utf-8")
    for ep in endpoints:
        try:
            print(f"[{scene_id}] Querying {ep}...")
            req = urllib.request.Request(ep, data=data, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=70) as resp:
                raw = resp.read()
                if len(raw) >= 64:
                    return json.loads(raw)
        except Exception as exc:
            print(f"  [{scene_id}] Overpass fallback to OSM tiles ({exc})")
    if bbox is not None:
        return fetch_osm_tiles_as_overpass(bbox, scene_id)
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


def compile_maritime(scene_id: str):
    cfg = MARITIME_CONFIGS[scene_id]
    S, W, N, E = cfg["bbox"]
    bb = f"{S},{W},{N},{E}"
    query = f"""
    [out:json][timeout:85];
    (
      way["natural"="coastline"]({bb});
      way["natural"="water"]({bb});
      relation["natural"="water"]({bb});
      way["waterway"~"riverbank|dock|canal|lock_gate"]({bb});
      way["man_made"~"pier|quay|breakwater|groyne|crane"]({bb});
      node["man_made"="crane"]({bb});
      node["seamark:type"]({bb});
      way["landuse"~"industrial|commercial|port|harbour|residential|grass|forest"]({bb});
      way["leisure"="park"]({bb});
      way["highway"~"motorway|trunk|primary|secondary"]({bb});
      way["railway"~"rail|light_rail|subway"]({bb});
      way["building"]({bb});
    );
    (._;>;);
    out body;
    """
    raw = fetch_overpass(query, scene_id, bbox=cfg["bbox"])
    nodes, ways, rels = {}, {}, []
    for el in raw.get("elements", []):
        et = el["type"]
        if et == "node":
            nodes[el["id"]] = (round(el["lon"], 5), round(el["lat"], 5), el.get("tags") or {})
        elif et == "way":
            ways[el["id"]] = (el.get("nodes") or [], el.get("tags") or {})
        elif et == "relation":
            rels.append(el)

    def resolve(nds, eps=0.00004):
        pts = [list(nodes[n][:2]) for n in nds if n in nodes]
        if len(pts) < 2:
            return []
        return dp_simplify(pts, eps)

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

    # Stitch water multipolygon relations
    for rel in rels:
        tags = rel.get("tags") or {}
        if tags.get("type") != "multipolygon":
            continue
        outer_segs = []
        for m in rel.get("members", []):
            if m.get("type") == "way" and m.get("role") in ("outer", "") and m.get("ref") in ways:
                pts = [list(nodes[n][:2]) for n in ways[m["ref"]][0] if n in nodes]
                if len(pts) >= 2:
                    outer_segs.append(pts)
        used = [False] * len(outer_segs)
        for i in range(len(outer_segs)):
            if used[i]:
                continue
            used[i] = True
            chain = list(outer_segs[i])
            for _ in range(50):
                if chain[0] == chain[-1] and len(chain) >= 4:
                    break
                prog = False
                for j in range(len(outer_segs)):
                    if used[j]:
                        continue
                    s = outer_segs[j]
                    if chain[-1] == s[0]:
                        chain.extend(s[1:]); used[j] = True; prog = True; break
                    if chain[-1] == s[-1]:
                        chain.extend(list(reversed(s))[1:]); used[j] = True; prog = True; break
                    if chain[0] == s[-1]:
                        chain = s[:-1] + chain; used[j] = True; prog = True; break
                    if chain[0] == s[0]:
                        chain = list(reversed(s))[:-1] + chain; used[j] = True; prog = True; break
                if not prog:
                    break
            if len(chain) >= 4:
                if chain[0] != chain[-1]:
                    chain.append(chain[0])
                layers["waterPolygons"].append({"pts": dp_simplify(chain, 0.000045), "closed": True})

    bldg_candidates = []
    for _, (nds, tags) in ways.items():
        if not tags:
            continue
        if tags.get("natural") == "coastline":
            pts = resolve(nds, 0.00004)
            if pts:
                layers["coastlines"].append({"pts": pts, "closed": pts[0] == pts[-1]})
            continue
        if tags.get("natural") == "water" or tags.get("waterway") in ("riverbank", "dock", "canal"):
            pts = resolve(nds, 0.000045)
            if len(pts) >= 4 and pts[0] == pts[-1]:
                layers["waterPolygons"].append({"pts": pts, "closed": True, "kind": tags.get("waterway") or "water"})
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
            pts = resolve(nds, 0.000045)
            if pts:
                item = {"pts": pts, "kind": tags["highway"]}
                if tags.get("bridge") and tags.get("bridge") != "no":
                    layers["bridges"].append(item)
                else:
                    layers["roads"].append(item)
            continue
        if tags.get("railway"):
            pts = resolve(nds, 0.000045)
            if pts:
                layers["railways"].append({"pts": pts, "kind": tags["railway"]})
            continue
        if tags.get("landuse") or tags.get("leisure") == "park":
            pts = resolve(nds, 0.000055)
            if len(pts) >= 4 and pts[0] == pts[-1]:
                lons = [p[0] for p in pts]; lats = [p[1] for p in pts]
                if max(max(lons) - min(lons), max(lats) - min(lats)) >= 0.0014:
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
                    bldg_candidates.append((span, b))

    bldg_candidates.sort(key=lambda x: -x[0])
    layers["buildings"] = [b for _, b in bldg_candidates[:280]]

    # Build land polygons from closed coastline islands + mainland framing when coastal sea mode is used
    if cfg["waterMode"] == "coastline_south":
        # Any closed coastline rings (islands like Sentosa, Pulau Brani, Terminal Island) become landPolygons!
        open_coasts = []
        for c in layers["coastlines"]:
            pts = c["pts"]
            if len(pts) >= 4 and pts[0] == pts[-1]:
                layers["landPolygons"].append({"pts": pts, "closed": True})
            elif len(pts) >= 2:
                open_coasts.append(list(pts))
        # Stitch open coastline chains and close north side as mainland land polygon
        used = [False] * len(open_coasts)
        for i in range(len(open_coasts)):
            if used[i]:
                continue
            used[i] = True
            chain = list(open_coasts[i])
            for _ in range(40):
                prog = False
                for j in range(len(open_coasts)):
                    if used[j]:
                        continue
                    s = open_coasts[j]
                    if chain[-1] == s[0]:
                        chain.extend(s[1:]); used[j] = True; prog = True; break
                    if chain[0] == s[-1]:
                        chain = s[:-1] + chain; used[j] = True; prog = True; break
                if not prog:
                    break
            if len(chain) >= 4 and chain[0] == chain[-1]:
                layers["landPolygons"].append({"pts": chain, "closed": True})
            elif len(chain) >= 4:
                # Close along northern boundary to form mainland landmass (with sea to the south)
                if chain[0][0] > chain[-1][0]:
                    chain.reverse()
                poly = chain + [
                    [round(max(E + 0.01, chain[-1][0]), 5), round(N + 0.015, 5)],
                    [round(min(W - 0.01, chain[0][0]), 5), round(N + 0.015, 5)],
                    chain[0],
                ]
                layers["landPolygons"].append({"pts": poly, "closed": True})
    else:
        # Inland/canal mode (like Rotterdam / Panama Canal): HarborMapLayer renders land backdrop + waterPolygons!
        pass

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
    print(f"[{scene_id}] Wrote {map_path} ({map_path.stat().st_size / 1024:.1f} KB) | land={len(layers['landPolygons'])}, water={len(layers['waterPolygons'])}, piers={len(layers['piers'])}, cranes={len(layers['cranes'])}, bldgs={len(layers['buildings'])}, seamarks={len(layers['seamarks'])}")

    vessels = fetch_live_ais(cfg["aisBbox"], scene_id)
    if len(vessels) < 5:
        now_iso = datetime.datetime.now(datetime.timezone.utc).isoformat()
        for idx, (name, st, ln, bm, lon, lat, sog, hdg, dest, flag) in enumerate(cfg["fallbackVessels"]):
            rad = math.radians(hdg)
            dlon = math.sin(rad) * 0.004 / max(0.2, math.cos(math.radians(lat)))
            dlat = math.cos(rad) * 0.004
            track = [[round(lon - dlon * (1 - k / 4), 5), round(lat - dlat * (1 - k / 4), 5)] for k in range(5)]
            vessels.append({
                "id": f"{scene_id}-{idx+1}",
                "mmsi": 350000000 + idx * 1117,
                "name": name,
                "flag": flag,
                "shipType": st,
                "length": ln,
                "beam": bm,
                "destination": dest,
                "navStatus": 5 if sog < 0.4 else 0,
                "lon": lon,
                "lat": lat,
                "sog": sog,
                "cog": hdg,
                "heading": hdg,
                "seen": now_iso,
                "track": track if sog >= 0.4 else [[lon, lat], [lon, lat]],
            })

    replay_path = out_dir / "sample-replay.json"
    replay_path.write_text(json.dumps({
        "scene": scene_id,
        "recordedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "weather": None,
        "attribution": "Open Waters AIS & OpenStreetMap contributors",
        "vessels": vessels,
    }, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    print(f"[{scene_id}] Wrote {replay_path} ({len(vessels)} vessels)")


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    targets = list(MARITIME_CONFIGS.keys()) if "--all" in sys.argv or not args else args
    for sid in targets:
        compile_maritime(sid)
