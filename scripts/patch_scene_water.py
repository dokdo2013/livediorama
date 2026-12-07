"""Add water areas mapped only as multipolygon relations to a compiled rail / transit scene map.

    python3 scripts/patch_scene_water.py london-st-pancras 3297055

`fetch_urban_scene.py` now reads these relations itself (see `water_relation_polygons`). This
script applies the same step to the committed map without recompiling every other layer, so a
fidelity change does not drag in unrelated OpenStreetMap edits. Re-running it replaces the
polygons of the same relation instead of adding them twice.
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from osm_urban_geometry import fetch_relation_full, parse_osm, water_relation_polygons  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent


def main():
    scene, rel_ids = sys.argv[1], sys.argv[2:]
    path = ROOT / "public" / "scenes" / scene / "data" / "map-osm.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    b = data["bbox"]
    bbox = (b["minLat"], b["minLon"], b["maxLat"], b["maxLon"])
    nodes, ways, relations = {}, {}, {}
    for rid in rel_ids:
        parse_osm(fetch_relation_full(rid), nodes, ways, relations)
    wanted = {str(r) for r in rel_ids}
    polys = water_relation_polygons({k: v for k, v in relations.items() if k in wanted}, ways, nodes, bbox)
    ids = {p["osm"] for p in polys}
    water = [w for w in data["layers"].get("water", []) if w.get("osm") not in ids]
    data["layers"]["water"] = water + polys
    data["compile"]["waterRelations"] = sorted(set(data["compile"].get("waterRelations", [])) | ids)
    path.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    for p in polys:
        print(f"{p['osm']}: {len(p['pts'])} points, {len(p.get('holes', []))} hole(s)")


if __name__ == "__main__":
    main()
