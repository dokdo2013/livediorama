#!/usr/bin/env python3
"""Re-apply an airport's hand-checked config (tower, landmarks, runway labels, extra buildings, coastline
water) to its committed `map-osm.json` without re-fetching every OSM layer.

A full `fetch_airport_scene.py` run re-downloads the whole airfield, and OSM edits since the last run would
move stands and buildings that have nothing to do with a label fix. This keeps the rest of the bundle as is.

Usage:
  python3 scripts/refresh_airport_landmarks.py paris-cdg frankfurt-airport
  python3 scripts/refresh_airport_landmarks.py new-york-jfk --coast=/tmp/jfk-coast.overpass.json

`--coast` is an Overpass JSON answer (`out body; >; out skel qt;`) holding the natural=coastline ways around
the scene; it is needed only for scenes with "seaFromCoastline".
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fetch_airport_scene import AIRPORT_CONFIGS, ROOT_DIR, sea_from_coastline  # noqa: E402


def refresh(scene_id, coast_file=None):
    cfg = AIRPORT_CONFIGS[scene_id]
    path = ROOT_DIR / f"public/scenes/{scene_id}/data/map-osm.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    layers = data["layers"]
    data["tower"] = cfg["tower"]
    landmarks = [dict(lm) for lm in cfg["landmarks"]]
    if cfg.get("runwayLandmarks"):
        for r in layers["runways"]:
            a, b = r["pts"]
            landmarks.append({"id": cfg["runwayLandmarks"] + r["ref"].split("/")[0].lower(),
                              "lon": round((a[0] + b[0]) / 2, 5), "lat": round((a[1] + b[1]) / 2, 5),
                              "en": "Runway " + r["ref"], "ko": "활주로 " + r["ref"], "kind": "runway"})
    data["landmarks"] = landmarks
    names = {e["name"] for e in cfg.get("extraBuildings", [])}
    layers["buildings"] = [b for b in layers["buildings"] if b.get("name") not in names]
    for extra in cfg.get("extraBuildings", []):
        layers["buildings"].append({"pts": extra["pts"], "closed": True, "kind": extra.get("kind", "yes"),
                                    "height": extra["height"], "name": extra["name"]})
    if cfg.get("seaFromCoastline"):
        if not coast_file:
            raise SystemExit(f"{scene_id}: seaFromCoastline needs --coast=<overpass json>")
        raw = json.loads(Path(coast_file).read_text(encoding="utf-8"))
        nodes = {e["id"]: [e["lon"], e["lat"]] for e in raw["elements"] if e["type"] == "node"}
        seqs = [e["nodes"] for e in raw["elements"]
                if e["type"] == "way" and (e.get("tags") or {}).get("natural") == "coastline"]
        bb = data["bbox"]
        sea = sea_from_coastline(seqs, lambda nid: nodes.get(nid),
                                 (bb["minLon"], bb["minLat"], bb["maxLon"], bb["maxLat"]))
        layers["water"] = [w for w in layers.get("water", []) if w.get("kind") != "sea"] + sea
    path.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    sea_n = sum(1 for w in layers.get("water", []) if w.get("kind") == "sea")
    print(f"[{scene_id}] tower {data['tower']}, {len(landmarks)} landmarks, sea polygons {sea_n}, "
          f"{path.stat().st_size / 1024:.1f} KB")


if __name__ == "__main__":
    coast = next((a.split("=", 1)[1] for a in sys.argv[1:] if a.startswith("--coast=")), None)
    for sid in [a for a in sys.argv[1:] if not a.startswith("--")]:
        refresh(sid, coast if AIRPORT_CONFIGS[sid].get("seaFromCoastline") else None)
