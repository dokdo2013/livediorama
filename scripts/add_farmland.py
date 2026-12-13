#!/usr/bin/env python3
"""Add OSM cultivated land (landuse=farmland/orchard) to a scene map's landuse layer.

Reads OSM XML extracts (tiles from https://api.openstreetmap.org/api/0.6/map?bbox=...), keeps closed
ways tagged landuse=farmland or landuse=orchard whose centre is inside the scene bbox, and appends
them to `layers.landuse` with their OSM id. Re-running replaces earlier entries of these kinds.
Usage: python scripts/add_farmland.py busan-new-port --osm-dir /path/to/osm-tiles
"""
import argparse
import glob
import json
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
KINDS = {"farmland", "orchard"}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("scene")
    ap.add_argument("--osm-dir", required=True)
    args = ap.parse_args()
    path = ROOT / "public" / "scenes" / args.scene / "data" / "map-osm.json"
    data = json.loads(path.read_text())
    bb = data["bbox"]
    nodes, ways = {}, {}
    for f in sorted(glob.glob(str(Path(args.osm_dir) / "*.osm"))):
        root = ET.parse(f).getroot()
        for nd in root.iter("node"):
            nodes[nd.get("id")] = (float(nd.get("lon")), float(nd.get("lat")))
        for w in root.iter("way"):
            tags = {t.get("k"): t.get("v") for t in w.iter("tag")}
            if tags.get("landuse") in KINDS:
                ways[w.get("id")] = (tags["landuse"], [n.get("ref") for n in w.iter("nd")])
    landuse = [lu for lu in data["layers"]["landuse"] if lu.get("kind") not in KINDS]
    added = 0
    for wid in sorted(ways, key=int):
        kind, refs = ways[wid]
        if len(refs) < 4 or refs[0] != refs[-1] or any(r not in nodes for r in refs):
            continue
        pts = [[round(nodes[r][0], 6), round(nodes[r][1], 6)] for r in refs]
        cx = sum(p[0] for p in pts) / len(pts)
        cy = sum(p[1] for p in pts) / len(pts)
        if not (bb["minLon"] <= cx <= bb["maxLon"] and bb["minLat"] <= cy <= bb["maxLat"]):
            continue
        landuse.append({"pts": pts, "closed": True, "kind": kind, "osm": f"w{wid}"})
        added += 1
    data["layers"]["landuse"] = landuse
    path.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False))
    print(json.dumps({"added": added}))


if __name__ == "__main__":
    main()
