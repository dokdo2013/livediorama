#!/usr/bin/env python3
"""Generate timetable-driven express coach movements for the Seoul Express Bus Terminal
(Gyeongbu/Yeongdong building and Central City Honam building).

Every coach stops nose-in at a boarding bay mapped in OpenStreetMap and reaches it over the
mapped road network, so no track cuts through a terminal building:

- Gyeongbu bays: the covered `highway=platform` nodes named 서울고속버스터미널 (OSM nodes
  14013817174..14013841973, 8778592318, 10313078486/88). They line the east face of the
  terminal slab (경부선 승차장, way 1206220497) and the south face of its north wing
  (platform way 1206220496). The open yards in front of them are where Esri imagery shows the
  coaches standing.
- Central City bays: the Honam boarding stop 승차장 (node 357890702) and alighting stop 하차장
  (node 10313078485) on the west face of 센트럴시티터미널 (way 356127040). The imagery shows the
  coach rows along that face.

A coach stands 7 m out from its bay (nose at the platform, 12 m body), and turns in from a lane
point 22 m out. The approach and exit legs are shortest paths over the scene's OSM roads,
service roads and ramps.
"""
import datetime
import heapq
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
map_path = ROOT / "public/scenes/seoul-express-bus/data/map-osm.json"
m = json.loads(map_path.read_text(encoding="utf-8"))

M_LON = 88000.0
M_LAT = 111000.0

# (label, OSM node, lon, lat, face) — face picks the bay's outward normal (see FACE_NORMAL).
GYEONGBU_BAYS = [
    ("Gyeongbu bay (OSM node 14013841938)", 14013841938, 127.00623, 37.50472, "slab"),
    ("Gyeongbu bay (OSM node 14013841922)", 14013841922, 127.00611, 37.50498, "slab"),
    ("Gyeongbu bay (OSM node 14013841947)", 14013841947, 127.00596, 37.50529, "slab"),
    ("Gyeongbu bay (OSM node 14013841932)", 14013841932, 127.0059, 37.50542, "slab"),
    ("Gyeongbu bay (OSM node 14013841952)", 14013841952, 127.00636, 37.50573, "wing"),
    ("Gyeongbu bay (OSM node 14013817185)", 14013817185, 127.00673, 37.50584, "wing"),
    ("Gyeongbu bay (OSM node 14013841918)", 14013841918, 127.00706, 37.50594, "wing"),
]
# Open coach yard east of the north wing (Esri imagery: rows of parked coaches) where arriving
# coaches unload and lay over.
GYEONGBU_YARD = [("Gyeongbu coach yard", 0, 127.00775, 37.50560, "yard"), ("Gyeongbu coach yard", 0, 127.00800, 37.50575, "yard")]

CENTRAL_BAYS = [
    ("Central City bay (OSM node 357890702)", 357890702, 127.00367, 37.50427, "central"),
    ("Central City bay", 0, 127.00357, 37.50447, "central"),
    ("Central City bay", 0, 127.00377, 37.50407, "central"),
    ("Central City bay", 0, 127.00387, 37.50387, "central"),
]
CENTRAL_ALIGHT = [("Central City alighting (OSM node 10313078485)", 10313078485, 127.00344, 37.50337, "alight")]


def unit(east, north):
    n = math.hypot(east, north) or 1.0
    return (east / n, north / n)


# Outward normals in metres (east, north).
# slab: 경부선 승차장 runs (127.00579, 37.50565) -> (127.00602, 37.50517); the yard is to its east.
# wing: platform way 1206220496 runs (127.00611, 37.50565) -> (127.00653, 37.50578); yard to the south.
# central: the west face runs (127.00331, 37.50511) -> (127.00401, 37.50367); coaches stand west of it.
FACE_NORMAL = {
    "slab": unit((37.50565 - 37.50517) * M_LAT, (127.00602 - 127.00579) * M_LON),
    "wing": unit((37.50578 - 37.50565) * M_LAT, -(127.00653 - 127.00611) * M_LON),
    "central": unit(-(37.50511 - 37.50367) * M_LAT, -(127.00401 - 127.00331) * M_LON),
    "alight": unit(-(37.50511 - 37.50367) * M_LAT, -(127.00401 - 127.00331) * M_LON),
}


def offset(lon, lat, normal, metres):
    return [lon + normal[0] * metres / M_LON, lat + normal[1] * metres / M_LAT]


def dist_m(a, b):
    return math.hypot((a[0] - b[0]) * M_LON, (a[1] - b[1]) * M_LAT)


# ---- Road graph over the scene's OSM roads, service roads and ramps -------------------------
SNAP_M = 4.0
nodes: list[list[float]] = []
adj: dict[int, list[tuple[int, float]]] = {}


def node_for(p):
    for i, q in enumerate(nodes):
        if dist_m(p, q) <= SNAP_M:
            return i
    nodes.append([p[0], p[1]])
    adj[len(nodes) - 1] = []
    return len(nodes) - 1


DRIVE = {"motorway", "trunk", "primary", "secondary", "tertiary", "motorway_link", "trunk_link",
         "primary_link", "secondary_link", "tertiary_link", "service", "unclassified"}
L = m["layers"]
for layer in ("roads", "serviceRoads", "bridges"):
    for f in L.get(layer, []):
        if f.get("kind") not in DRIVE:
            continue
        pts = f["pts"]
        ids = [node_for(p) for p in pts]
        for a, b in zip(ids, ids[1:]):
            if a == b:
                continue
            w = dist_m(nodes[a], nodes[b])
            adj[a].append((b, w))
            adj[b].append((a, w))


# Only the connected network the scene's arterials belong to: a stray parking aisle that is not
# joined to any road would strand a coach.
def _main_component():
    seen, best = set(), set()
    for s in range(len(nodes)):
        if s in seen or not adj[s]:
            continue
        comp, stack = set(), [s]
        while stack:
            u = stack.pop()
            if u in comp:
                continue
            comp.add(u)
            stack.extend(v for v, _ in adj[u])
        seen |= comp
        if len(comp) > len(best):
            best = comp
    return best


MAIN = _main_component()


def nearest(p):
    return min(MAIN, key=lambda i: dist_m(nodes[i], p))


def shortest(a_pt, b_pt):
    a, b = nearest(a_pt), nearest(b_pt)
    best = {a: 0.0}
    prev = {}
    pq = [(0.0, a)]
    while pq:
        d, u = heapq.heappop(pq)
        if u == b:
            break
        if d > best.get(u, 1e18):
            continue
        for v, w in adj[u]:
            nd = d + w
            if nd < best.get(v, 1e18):
                best[v] = nd
                prev[v] = u
                heapq.heappush(pq, (nd, v))
    if b not in best:
        raise SystemExit(f"no road path {a_pt} -> {b_pt}")
    path = [b]
    while path[-1] != a:
        path.append(prev[path[-1]])
    return [nodes[i] for i in reversed(path)]


# Scene-edge anchors on the mapped network.
BANPO_IC = [127.0148, 37.50885]       # Sinbanpo-ro east toward the Gyeongbu Expressway Banpo IC
SAPYEONG_EAST = [127.0146, 37.50485]  # Sapyeong-daero east
BANPO_DAERO_N = [127.0003, 37.50745]  # Banpo-daero north
GYEONGBU_LAYOVER = [127.00840, 37.50560]  # open coach yard east of the north wing (imagery)
CENTRAL_LAYOVER = [127.00300, 37.50380]   # coach rows west of Central City (imagery)


def bay_geometry(bay):
    _, _, lon, lat, face = bay
    if face == "yard":
        return [lon, lat], [lon - 18 / M_LON, lat], [lon + 18 / M_LON, lat]
    n = FACE_NORMAL[face]
    stand = offset(lon, lat, n, 7.0)
    lane = offset(lon, lat, n, 22.0)
    return stand, lane, lane


def dedupe(pts):
    out = []
    for p in pts:
        if not out or dist_m(out[-1], p) > 1.5:
            out.append([round(p[0], 6), round(p[1], 6)])
    return out


def departure(bay, exit_pt, entry_pt):
    stand, lane_in, lane_out = bay_geometry(bay)
    inbound = shortest(entry_pt, lane_in) + [lane_in, stand]
    outbound = [stand, lane_out] + shortest(lane_out, exit_pt)
    pts = dedupe(inbound + outbound)
    stop_idx = next(i for i, p in enumerate(pts) if dist_m(p, stand) < 1.6)
    return pts, stop_idx


def stop_ratio(pts, stop_idx):
    cum = [0.0]
    for a, b in zip(pts, pts[1:]):
        cum.append(cum[-1] + dist_m(a, b))
    return round(cum[stop_idx] / (cum[-1] or 1.0), 3)


bus_specs = [
    # Gyeongbu & Yeongdong lines
    ("Jungang Express", "중앙고속", "Seoul → Busan", "서울 → 부산", "premium", "Busan", "부산", GYEONGBU_BAYS[0], "dep", 11.5),
    ("Dongyang Express", "동양고속", "Seoul → Daegu", "서울 → 대구", "honors", "Daegu", "대구", GYEONGBU_BAYS[1], "dep", 10.8),
    ("Chunil Express", "천일고속", "Seoul → Ulsan", "서울 → 울산", "premium", "Ulsan", "울산", GYEONGBU_BAYS[2], "dep", 11.2),
    ("Hanil Express", "한일고속", "Seoul → Daejeon", "서울 → 대전", "honors", "Daejeon", "대전", GYEONGBU_BAYS[3], "dep", 10.5),
    ("Kumho Express", "금호고속", "Seoul → Gwangju", "서울 → 광주", "premium", "Gwangju", "광주", GYEONGBU_BAYS[6], "dep", 10.9),
    ("Dongbu Express", "동부고속", "Seoul → Gangneung", "서울 → 강릉", "premium", "Gangneung", "강릉", GYEONGBU_BAYS[4], "dep", 11.0),
    ("Dongbu Express", "동부고속", "Seoul → Sokcho", "서울 → 속초", "honors", "Sokcho", "속초", GYEONGBU_BAYS[5], "dep", 10.2),
    ("Songnisan Express", "속리산고속", "Cheongju → Seoul", "청주 → 서울", "general", "Seoul Terminal", "서울터미널 도착", GYEONGBU_YARD[0], "arr", 10.0),
    ("Samhwa Express", "삼화고속", "Gimhae → Seoul", "김해 → 서울", "honors", "Seoul Terminal", "서울터미널 도착", GYEONGBU_YARD[1], "arr", 9.6),
    # Honam line / Central City
    ("Kumho Express", "금호고속", "Central → Gwangju", "센트럴 → 광주", "premium", "Gwangju", "광주(유·스퀘어)", CENTRAL_BAYS[0], "cdep", 11.4),
    ("Jungang Express", "중앙고속", "Central → Jeonju", "센트럴 → 전주", "honors", "Jeonju", "전주", CENTRAL_BAYS[1], "cdep", 10.6),
    ("Kumho Express", "금호고속", "Central → Yeosu", "센트럴 → 여수", "premium", "Yeosu", "여수", CENTRAL_BAYS[2], "cdep", 11.0),
    ("Chunil Express", "천일고속", "Central → Mokpo", "센트럴 → 목포", "honors", "Mokpo", "목포", CENTRAL_BAYS[3], "cdep", 10.4),
    ("Honam Express", "호남고속", "Central → Gunsan", "센트럴 → 군산", "general", "Gunsan", "군산", CENTRAL_BAYS[1], "cdep", 10.0),
    ("Kumho Express", "금호고속", "Gwangju → Central", "광주 → 센트럴", "premium", "Central City", "센트럴시티 도착", CENTRAL_ALIGHT[0], "carr", 10.8),
    ("Dongyang Express", "동양고속", "Busan → Seoul", "부산 → 서울", "premium", "Seoul Terminal", "서울터미널 도착", GYEONGBU_YARD[0], "arr", 11.0),
    ("Kumho Express", "금호고속", "Jeonju → Central", "전주 → 센트럴", "honors", "Central City", "센트럴시티 도착", CENTRAL_ALIGHT[0], "carr", 10.3),
]

buses = []
for idx, (op_en, op_ko, route_en, route_ko, bclass, dest_en, dest_ko, bay, mode, speed) in enumerate(bus_specs):
    # Departures pull up from the layover yard and leave for the expressway; arrivals come in
    # from the expressway, unload and roll on to the layover yard. The short leg is on the yard
    # side, so the stop ratio still tells the two apart (bus-seeds.ts templateKind).
    if mode == "dep":
        pts, stop_idx = departure(bay, BANPO_IC, GYEONGBU_LAYOVER)
    elif mode == "arr":
        pts, stop_idx = departure(bay, GYEONGBU_LAYOVER, BANPO_IC)
    elif mode == "cdep":
        pts, stop_idx = departure(bay, SAPYEONG_EAST, CENTRAL_LAYOVER)
    else:
        pts, stop_idx = departure(bay, CENTRAL_LAYOVER, SAPYEONG_EAST)
    buses.append({
        "domain": "transit",
        "id": f"seoul-express-bus-sim-{idx + 1}",
        "name": op_en,
        "nameKo": op_ko,
        "operator": op_en,
        "operatorKo": op_ko,
        "routeName": route_en,
        "routeNameKo": route_ko,
        "busClass": bclass,
        "bay": bay[0],
        "destination": dest_en,
        "destinationKo": dest_ko,
        "speedMps": speed,
        "source": "simulated",
        "stopRatio": stop_ratio(pts, stop_idx),
        "phaseOffset": round((idx * 0.067) % 1.0, 3),
        "track": pts,
    })

out = {
    "scene": "seoul-express-bus",
    "domain": "transit",
    "recordedAt": datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).isoformat(),
    "attribution": "Road, terminal and boarding-bay geometry © OpenStreetMap contributors; timetable-driven simulation",
    "buses": buses,
}
out_path = ROOT / "public/scenes/seoul-express-bus/data/sample-buses.json"
out_path.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
print(f"Wrote {out_path} ({out_path.stat().st_size / 1024:.1f} KB, {len(buses)} express buses)")
for b in buses:
    print(b["bay"], b["stopRatio"], len(b["track"]), round(sum(dist_m(a, c) for a, c in zip(b["track"], b["track"][1:]))))
