#!/usr/bin/env python3
"""Add OSM minor streets (residential, service, unclassified, living_street) to a scene map.

The maritime fetcher keeps only motorway..secondary/tertiary, so a scene's towns and terminal
back areas have no street grid at all. This reads OSM XML extracts (for example tiles from
https://api.openstreetmap.org/api/0.6/map?bbox=...) and writes `layers.minorRoads`, clipped to the
scene bbox. Tunnels, bridges, areas, driveways and parking aisles are skipped. The renderer draws
these thin, in the static ground layer only; they are not used for traffic, lamps or yard layout.

Usage: python scripts/add_minor_roads.py busan-new-port --osm-dir /path/to/osm-tiles
"""
import argparse
import glob
import json
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
KINDS = {"residential", "service", "unclassified", "living_street"}
SKIP_SERVICE = {"driveway", "parking_aisle", "drive-through", "emergency_access"}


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
            ways[w.get("id")] = (tags, [n.get("ref") for n in w.iter("nd")])

    def inside(p):
        return bb["minLon"] <= p[0] <= bb["maxLon"] and bb["minLat"] <= p[1] <= bb["maxLat"]

    out = []
    for wid in sorted(ways, key=int):
        tags, refs = ways[wid]
        kind = tags.get("highway")
        if kind not in KINDS:
            continue
        if tags.get("area") == "yes" or tags.get("tunnel", "no") != "no" or tags.get("bridge", "no") != "no":
            continue
        if tags.get("layer", "0").startswith("-"):
            continue
        if kind == "service" and tags.get("service") in SKIP_SERVICE:
            continue
        pts = [nodes[r] for r in refs if r in nodes]
        # Split at the bbox edge; keep only the inside runs.
        run = []
        for p in pts:
            if inside(p):
                q = [round(p[0], 6), round(p[1], 6)]
                if not run or run[-1] != q:
                    run.append(q)
            else:
                if len(run) >= 2:
                    out.append({"pts": run, "kind": kind, "osm": f"w{wid}"})
                run = []
        if len(run) >= 2:
            out.append({"pts": run, "kind": kind, "osm": f"w{wid}"})
    data["layers"]["minorRoads"] = out
    path.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False))
    by = {}
    for r in out:
        by[r["kind"]] = by.get(r["kind"], 0) + 1
    print(json.dumps({"minorRoads": len(out), "byKind": by}))


if __name__ == "__main__":
    main()
