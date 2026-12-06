#!/usr/bin/env python3
"""Compile high-precision OpenStreetMap road, bus bay, terminal building, and park geometry
for LiveDiorama Scene 4: Seoul Express Bus Terminal (서울 고속버스터미널 · 경부선 & 센트럴시티)."""
import json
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
    sort_by_proximity,
    span_of,
    tag_level,
)

# Banpo Express Bus Terminal complex: Central City (Honam) + Gyeongbu Terminal + Shinsegae Gangnam + Banpo-daero + Olympic-daero ramps
S, W, N, E = 37.4985, 126.9945, 37.5125, 127.0155
TILES_X, TILES_Y = 2, 2
# Honam terminal tower (124-dong) and the Central City block carry their tags on relations.
STATION_RELATIONS = ("19611740",)

nodes, ways, relations = {}, {}, {}
fetch_tiles("seoul-express-bus", (S, W, N, E), (TILES_X, TILES_Y), nodes, ways, relations)
ensure_relations(STATION_RELATIONS, nodes, ways, relations)

MIN_SPAN = 0.00016


layers = {
    "roads": [],
    "serviceRoads": [],
    "bridges": [],
    "busAprons": [],
    "parks": [],
    "buildings": [],
    "subwayTracks": [],
    "busStops": [],
}

for nid, (lon, lat, tags) in nodes.items():
    if not tags:
        continue
    if tags.get("highway") == "bus_stop" or tags.get("public_transport") in ("platform", "stop_position"):
        layers["busStops"].append({
            "pt": [lon, lat],
            "name": tags.get("name:en") or tags.get("name") or "",
        })

bldg_candidates = []
parts = 0
for wid, (nds, tags) in ways.items():
    if not tags:
        continue
    rw = tags.get("railway")
    if rw in ("subway", "rail"):
        pts = resolve_pts(nodes, nds, eps=0.00002)
        if pts:
            layers["subwayTracks"].append({
                "pts": pts,
                "kind": rw,
                "layer": int(tag_level(tags, -1.0) or -1),
                "name": tags.get("name:en") or tags.get("name") or "",
            })
        continue

    hw = tags.get("highway")
    # Tunnels and below-grade roads never paint over the surface map; a building passage does.
    if is_underground(tags, passage_counts=False) and hw:
        continue
    if tags.get("bridge") == "yes" and hw in (
        "motorway", "motorway_link", "trunk", "trunk_link",
        "primary", "secondary", "tertiary", "service", "unclassified"
    ):
        pts = resolve_pts(nodes, nds, eps=0.000018)
        if pts:
            layers["bridges"].append({"pts": pts, "kind": hw, "name": tags.get("name:en") or tags.get("name") or ""})
        continue

    if hw in ("motorway", "motorway_link", "trunk", "trunk_link", "primary", "primary_link", "secondary", "secondary_link", "tertiary"):
        pts = resolve_pts(nodes, nds, eps=0.00002)
        if pts:
            layers["roads"].append({
                "pts": pts,
                "kind": hw,
                "name": tags.get("name:en") or tags.get("name") or "",
            })
        continue

    if hw in ("service", "unclassified", "residential", "bus_guideway"):
        pts = resolve_pts(nodes, nds, eps=0.000015)
        if pts:
            layers["serviceRoads"].append({
                "pts": pts,
                "kind": hw,
                "name": tags.get("name:en") or tags.get("name") or "",
            })
        continue

    if tags.get("building") and tags.get("building") != "no":
        # A bus station or a parking structure tagged `building` is a building, not an apron.
        # The flat apron under it comes from the separate terminal ground ways.
        pts = resolve_pts(nodes, nds, eps=0.000018)
        if len(pts) >= 4 and pts[0] == pts[-1] and span_of(pts) >= MIN_SPAN:
            b = {"pts": pts, "closed": True, "kind": tags["building"]}
            b.update(extract_hl(tags))
            name = tags.get("name:en") or tags.get("name")
            if name:
                b["name"] = name
            if tags.get("amenity") == "bus_station":
                b["busStation"] = True
            if tags.get("building") == "roof":
                # Platform canopies (승강장 지붕) are roofed structures, not solid blocks.
                b["canopy"] = True
            bldg_candidates.append(b)
        continue

    if tags.get("building:part") and tags["building:part"] != "no":
        part = building_part_entry(nodes, nds, tags, eps=0.000018, min_span=MIN_SPAN)
        if part:
            bldg_candidates.append(part)
            parts += 1
        continue

    if (
        is_underground(tags) is False
        and (
            tags.get("amenity") in ("bus_station", "parking")
            or tags.get("public_transport") in ("station", "platform")
            or tags.get("landuse") == "commercial"
        )
        and not tags.get("building")
    ):
        # Aprons only stay aprons when nothing says they are a building.
        pts = resolve_pts(nodes, nds, eps=0.00002)
        if len(pts) >= 4 and pts[0] == pts[-1]:
            layers["busAprons"].append({
                "pts": pts,
                "closed": True,
                "kind": tags.get("amenity") or tags.get("public_transport") or tags.get("landuse"),
                "name": tags.get("name:en") or tags.get("name") or "",
            })
        continue

    if tags.get("leisure") == "park" or tags.get("landuse") in ("grass", "park", "recreation_ground", "forest"):
        pts = resolve_pts(nodes, nds, eps=0.000025)
        if len(pts) >= 4 and pts[0] == pts[-1]:
            layers["parks"].append({"pts": pts, "closed": True, "kind": tags.get("leisure") or tags.get("landuse")})
        continue

REJECTED = []
INVENTORY = []
rel_buildings = relation_building_entries(
    relations, ways, nodes, min_span=MIN_SPAN, rejected=REJECTED, included=INVENTORY
)
for b in rel_buildings:
    if b.pop("underground", False):
        continue
    b.pop("layer", None)
    bldg_candidates.append(b)
center = ((W + E) / 2, (S + N) / 2)
ordered = sort_by_proximity(bldg_candidates, center)
covered = covered_by_parts(ordered, [b for b in ordered if b.get("part")])
for i in covered:
    ordered[i]["shellOfParts"] = True
layers["buildings"] = ordered
drop = covered
print(f"[seoul-express-bus] buildings={len(layers['buildings'])} parts={parts} fromRelations={len(rel_buildings)} shellsReplaced={len(drop)}")

landmarks = [
    {"id": "gyeongbu-terminal", "lat": 37.5060, "lon": 127.0056, "en": "Gyeongbu / Yeongdong Terminal", "ko": "경부·영동선 고속터미널", "kind": "terminal"},
    {"id": "central-city-honam", "lat": 37.5042, "lon": 127.0036, "en": "Central City (Honam Line)", "ko": "센트럴시티 (호남선 터미널)", "kind": "terminal"},
    {"id": "shinsegae-gangnam", "lat": 37.5049, "lon": 127.0044, "en": "Shinsegae Gangnam & Famille", "ko": "신세계백화점·파미에스테이션", "kind": "concourse"},
    {"id": "bus-staging-yard", "lat": 37.5071, "lon": 127.0074, "en": "Express Bus Staging Yard", "ko": "고속버스 박차장·대기장", "kind": "station"},
    {"id": "banpo-daero", "lat": 37.5038, "lon": 127.0014, "en": "Banpo-daero Arterial", "ko": "반포대로", "kind": "channel"},
    {"id": "sinbanpo-ro", "lat": 37.5064, "lon": 127.0049, "en": "Sinbanpo-ro Entrance", "ko": "신반포로 진출입로", "kind": "channel"},
    {"id": "banpo-ic-approach", "lat": 37.5082, "lon": 127.0124, "en": "Gyeongbu Expy Banpo IC Approach", "ko": "경부고속도로 반포IC 방면", "kind": "bridge"},
]

out = {
    "scene": "seoul-express-bus",
    "domain": "transit",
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
        "rejectedRelations": REJECTED,
        "relationInventory": sorted(INVENTORY, key=lambda r: int(r["id"].split("/")[1])),
    },
}
out_path = Path(__file__).resolve().parent.parent / "public/scenes/seoul-express-bus/data/map-osm.json"
out_path.parent.mkdir(parents=True, exist_ok=True)
out_path.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
print(f"Wrote {out_path} ({out_path.stat().st_size / 1024:.1f} KB)")
for k, v in layers.items():
    print(f"  {k}: {len(v)}")
