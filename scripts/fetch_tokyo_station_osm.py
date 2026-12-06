#!/usr/bin/env python3
"""Compile high-precision OpenStreetMap railway, platform, building, and road geometry
+ Shinkansen / JR / Metro timetable tracks for LiveDiorama Scene 7: Tokyo Station (JPTYO)."""
import datetime
import json
import math
from pathlib import Path

from osm_urban_geometry import (
    building_part_entry,
    covered_by_parts,
    ensure_relations,
    extract_hl,
    fetch_tiles,
    is_underground,
    relation_building_entries,
    resolve_pts,
    platform_edge_polygons,
    sort_by_proximity,
    span_of,
    surface_signals,
    tag_level,
)

# Tokyo Station rail throat: Yurakucho (south) -> Tokyo Station Marunouchi/Yaesu -> Kanda (north)
S, W, N, E = 35.6725, 139.7565, 35.6915, 139.7785
TILES_X, TILES_Y = 2, 2
CENTER_LON, CENTER_LAT = 139.7671, 35.6812
# Marunouchi station hall, its wings and domes carry their tags only on the relations.
STATION_RELATIONS = ("4856156", "4856155", "4856161", "4856154", "3816171", "3818454")

nodes, ways, relations = {}, {}, {}
fetch_tiles("tokyo-station", (S, W, N, E), (TILES_X, TILES_Y), nodes, ways, relations)
ensure_relations(STATION_RELATIONS, nodes, ways, relations)

MIN_SPAN = 0.00016


layers = {
    "surfaceTracks": [],
    "subwayTracks": [],
    "platforms": [],
    "undergroundPlatforms": [],
    "parks": [],
    "roads": [],
    "bridges": [],
    "buildings": [],
    "signals": [],
}

# Signals and switches only where the network is at ground level: Tokyo maps its underground
# throat (Keiyo, Sobu) with negative layers, and those must not glow through the blocks.
layers["signals"] = surface_signals(nodes, ways)

bldg_candidates = []
parts = 0
for wid, (nds, tags) in ways.items():
    if not tags:
        continue
    rw = tags.get("railway")
    if rw in ("rail", "subway", "light_rail"):
        pts = resolve_pts(nodes, nds, eps=0.000018)
        if not pts:
            continue
        is_tunnel = is_underground(tags) or rw == "subway"
        item = {
            "pts": pts,
            "kind": rw,
            "layer": int(tag_level(tags, -1.0 if is_tunnel else 0.0) or 0),
            "name": tags.get("name:en") or tags.get("name") or "",
        }
        if is_tunnel:
            layers["subwayTracks"].append(item)
        else:
            layers["surfaceTracks"].append(item)
        continue
    if rw == "platform" or tags.get("public_transport") == "platform":
        pts = resolve_pts(nodes, nds, eps=0.000018)
        if pts:
            item = {
                "pts": pts,
                "closed": pts[0] == pts[-1],
                "kind": "platform",
                "ref": tags.get("ref") or "",
                "name": tags.get("name:en") or tags.get("name") or "",
            }
            # Underground platforms never enter the surface map (levels view only).
            if is_underground(tags):
                item["underground"] = True
                item["layer"] = int(tag_level(tags, -1.0) or -1)
                layers["undergroundPlatforms"].append(item)
            else:
                layers["platforms"].append(item)
        continue
    if tags.get("bridge") == "yes" and tags.get("highway") in ("motorway", "trunk", "primary", "secondary", "tertiary"):
        pts = resolve_pts(nodes, nds, eps=0.000025)
        if pts:
            layers["bridges"].append({"pts": pts, "kind": tags["highway"], "name": tags.get("name:en") or tags.get("name") or ""})
        continue
    if tags.get("highway") in ("motorway", "trunk", "primary", "secondary", "tertiary") and not is_underground(tags, passage_counts=False):
        pts = resolve_pts(nodes, nds, eps=0.00003)
        if pts:
            layers["roads"].append({"pts": pts, "kind": tags["highway"]})
        continue
    if tags.get("leisure") == "park" or tags.get("landuse") in ("grass", "park", "forest"):
        pts = resolve_pts(nodes, nds, eps=0.00003)
        if len(pts) >= 4 and pts[0] == pts[-1]:
            layers["parks"].append({"pts": pts, "closed": True, "kind": tags.get("leisure") or tags.get("landuse")})
        continue
    if is_underground(tags):
        continue
    if tags.get("building") and tags.get("building") != "no":
        pts = resolve_pts(nodes, nds, eps=0.000018)
        if len(pts) >= 4 and pts[0] == pts[-1] and span_of(pts) >= MIN_SPAN:
            b = {"pts": pts, "closed": True, "kind": tags["building"]}
            b.update(extract_hl(tags))
            name = tags.get("name:en") or tags.get("name")
            if name:
                b["name"] = name
            bldg_candidates.append(b)
    elif tags.get("building:part") and tags["building:part"] != "no":
        part = building_part_entry(nodes, nds, tags, eps=0.000018, min_span=MIN_SPAN)
        if part:
            bldg_candidates.append(part)
            parts += 1

REJECTED = []
INVENTORY = []
# Tokyo maps its own platforms as edge lines only: build the islands from them so the
# platform badges sit at the station, not at Yurakucho or Kanda.
edge_platforms = platform_edge_polygons(nodes, ways)
known_refs = {str(p.get("ref") or "") for p in layers["platforms"]}
layers["platforms"].extend([p for p in edge_platforms if str(p["ref"]) not in known_refs])

rel_buildings = relation_building_entries(
    relations, ways, nodes, min_span=MIN_SPAN, rejected=REJECTED, included=INVENTORY
)
bldg_candidates.extend(rel_buildings)
center = ((W + E) / 2, (S + N) / 2)
ordered = sort_by_proximity(bldg_candidates, center)
covered = covered_by_parts(ordered, [b for b in ordered if b.get("part")])
# The shell stays in the bundle (the OSM relation is the building's identity) but is not
# extruded again: its building:part volumes already give the walls, setback and crown.
for i in covered:
    ordered[i]["shellOfParts"] = True
layers["buildings"] = ordered
drop = covered
print(f"[tokyo-station] buildings={len(layers['buildings'])} parts={parts} fromRelations={len(rel_buildings)} shellsReplaced={len(drop)}")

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
    "compile": {
        "source": "OpenStreetMap API/Overpass, ways and multipolygon relations",
        "buildings": len(layers["buildings"]),
        "buildingParts": parts,
        "relationBuildings": len(rel_buildings),
        "shellsReplacedByParts": len(drop),
        "undergroundPlatforms": len(layers["undergroundPlatforms"]),
        "rejectedRelations": REJECTED,
        "relationInventory": sorted(INVENTORY, key=lambda r: int(r["id"].split("/")[1])),
    },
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


def nearest_chains(raw_tracks, pattern, near, count=1):
    """Chains of one named line, the ones that actually pass the platform hall first.

    `pick_chains` ranks by the station centre, so a Marunouchi chain grazing the throat could
    beat the one through the B1 island. Ranking against the hall keeps the train on its own
    platform.
    """
    import re

    rex = re.compile(pattern, re.I)
    picked = [t for t in raw_tracks if rex.search(t.get("name") or "")]
    if not picked:
        return []
    chains = stitch_tracks(picked)
    scored = sorted(chains, key=lambda c: min(dist_m(p, near) for p in c))
    return [c for c in scored[:count] if len(c) >= 3]


def named_chains(raw_tracks, pattern, count=1):
    """Chains whose OSM line name matches `pattern`, nearest the station first.

    Picking by index put the Keiyo train on whatever corridor happened to be third, which drew
    its label over the Imperial Palace approach instead of the south underground hall.
    """
    import re

    rex = re.compile(pattern, re.I)
    picked_tracks = [t for t in raw_tracks if rex.search(t.get("name") or "")]
    if not picked_tracks:
        return []
    return pick_chains(picked_tracks, count)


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


def stop_ratio(pts, center=None):
    """Where along the chain the train stops: the point nearest the station centre."""
    cx, cy = center or (CENTER_LON, CENTER_LAT)
    cum = [0.0]
    for i in range(len(pts) - 1):
        cum.append(cum[-1] + dist_m(pts[i], pts[i + 1]))
    tot = cum[-1] or 1.0
    bi = min(range(len(pts)), key=lambda i: dist_m(pts[i], [cx, cy]))
    return round(max(0.18, min(0.82, cum[bi] / tot)), 3)


surf = pick_chains(layers["surfaceTracks"], 10)
# Each underground line runs on its own mapped corridor, matched by line name. Picking by
# index put the Keiyo train on whatever corridor happened to be third, which is why its label
# landed over the Imperial Palace approach instead of the south underground hall.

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
def hall_centre(ref_pattern):
    """Centre of the underground platforms whose `ref` matches, straight from the bundle.

    OSM names those islands only by ref (京葉1;京葉2, 総武1;総武2), so a train stops at the hall it
    belongs to instead of wherever `stopRatio` happened to land. Keiyo is south of the station;
    an index-based pick had put it north over the Imperial Palace approach.
    """
    import re

    rex = re.compile(ref_pattern)
    pts = [
        q
        for p in layers["undergroundPlatforms"]
        if rex.search(str(p.get("ref") or "")) or rex.search(str(p.get("name") or ""))
        for q in p["pts"]
    ]
    if not pts:
        return None
    return (sum(q[0] for q in pts) / len(pts), sum(q[1] for q in pts) / len(pts))


sub_specs = [
    # The Marunouchi islands are tagged with the station name, not a line name.
    ("metro-marunouchi-m17", "Marunouchi Line", r"marunouchi", "M17", "마루노우치선", 6, "Shinjuku", "신주쿠", -1, 14.0, "B1 Track 1", r"^Tokyo$"),
    ("jr-sobu-1130f", "Sobu Rapid", r"s[oō]bu|yokosuka", "1130F", "소부 쾌속", 15, "Narita Airport", "나리타공항", -2, 19.0, "B5 Track 3", "総武"),
    ("jr-keiyo-1081y", "Keiyo Line", r"keiy[oō]", "1081Y", "게이요선", 10, "Maihama / Soga", "마이하마", -3, 17.0, "B4 Track 2", "京葉"),
]
for _spec in sub_specs:
    _hall = hall_centre(_spec[-1]) if _spec[-1] else None
    print(f"[tokyo-station] {_spec[1]} hall: {_hall}")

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

# Each underground line runs on the corridor that passes its own platform hall.
sub_corridors = {}
for _tid, _line, _pattern, _num, _ko, _cars, _de, _dko, _lvl, _spd, _plat, _hall_ref in sub_specs:
    _hall = hall_centre(_hall_ref) if _hall_ref else (CENTER_LON, CENTER_LAT)
    sub_corridors[_tid] = nearest_chains(layers["subwayTracks"], _pattern, _hall, 2)
print("[tokyo-station] underground corridors:",
      {k: len(v) for k, v in sub_corridors.items()})
if not all(sub_corridors.values()):
    # Never fall back to a corridor of another line: that is the defect being fixed.
    raise SystemExit(
        "[tokyo-station] missing mapped corridor for "
        + str([k for k, v in sub_corridors.items() if not v])
    )

for idx, (tid, line, corridor, num, name_ko, cars, dest_en, dest_ko, lvl, spd, plat, hall_ref) in enumerate(sub_specs):
    named = sub_corridors[tid]
    pts = named[idx % len(named)]
    hall = hall_centre(hall_ref) if hall_ref else None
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
        "stopRatio": stop_ratio(pts, hall),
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
