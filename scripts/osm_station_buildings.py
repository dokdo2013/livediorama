"""Conservative OSM building relation recovery. Never close incomplete/missing geometry."""
import xml.etree.ElementTree as ET


def station_buildings(root, relation_id="7307085"):
    nodes = {e.get("id"): [float(e.get("lon")), float(e.get("lat"))] for e in root.findall("node")}
    ways = {e.get("id"): [n.get("ref") for n in e.findall("nd")] for e in root.findall("way")}
    relation = next((e for e in root.findall("relation") if e.get("id") == relation_id), None)
    if relation is None:
        raise ValueError("Missing station building relation")
    tags = {t.get("k"): t.get("v") for t in relation.findall("tag")}
    if tags.get("type") != "multipolygon" or tags.get("building") != "train_station":
        raise ValueError("Not a station building multipolygon")
    members = relation.findall("member")
    if any(m.get("role") == "inner" for m in members):
        raise ValueError("Courtyard geometry requires hole-aware renderer")
    pending = []
    for m in members:
        if m.get("type") != "way" or m.get("role") not in ("outer", ""):
            continue
        ids = ways.get(m.get("ref"))
        if not ids or any(n not in nodes for n in ids):
            raise ValueError("Incomplete station building member")
        pending.append(ids[:])
    rings = []
    while pending:
        ring = pending.pop(0)
        while ring[0] != ring[-1]:
            for i, candidate in enumerate(pending):
                if ring[-1] in (candidate[0], candidate[-1]):
                    pending.pop(i)
                    ring.extend((candidate if candidate[0] == ring[-1] else candidate[::-1])[1:])
                    break
            else:
                raise ValueError("Unclosed station outer ring")
        if len(set(ring)) < 3:
            raise ValueError("Degenerate station outer ring")
        rings.append({"pts": [nodes[n] for n in ring], "closed": True,
                      "kind": "train_station", "levels": float(tags["building:levels"]),
                      "name": "Seoul Station (OSM relation 7307085)", "nameKo": "서울역 본역"})
    return rings


if __name__ == "__main__":
    import json
    import sys
    from pathlib import Path
    root = ET.parse(sys.argv[1]).getroot()
    path = Path(__file__).resolve().parent.parent / "public/scenes/seoul-station/data/map-osm.json"
    data = json.loads(path.read_text())
    data["layers"]["buildings"] = [b for b in data["layers"]["buildings"]
                                     if b.get("name") != "Seoul Station (OSM relation 7307085)"] + station_buildings(root)
    path.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False) + "\n")
    print("Restored Seoul Station OSM multipolygon outer rings")
