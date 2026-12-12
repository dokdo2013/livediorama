#!/usr/bin/env python3
"""Busan New Port: drop the 2016 OSM "park" that is now the back-land warehouse estate.

    python3 scripts/drop_busan_stale_park.py

OSM way 415867498 (`leisure=park`) covers lon 128.7749-128.7840, lat 35.0834-35.0975, behind the
north-east terminals. It was mapped in 2016 (changeset 39129163) when that ground was still being
reclaimed. Esri World Imagery z17 over 128.7650-128.7790, 35.0820-35.0930, read on 2026-12-12, shows
no park or grass there at all: warehouse roofs in rows, truck yards, container stacks, parking and
roads, with winter tree strips only along the roads and the seawall slope. So the scene was painting
a green park with generated trees over a working logistics estate, which is one of the large "empty
grey or beige patches" the default-view review flags.

This removes that one `park` polygon from the committed map's landuse. Other park polygons are left
alone: they were not verified in this pass, and dropping unverified areas would be worse than leaving
them.

Edits only the committed map, so a fidelity change does not drag in unrelated OSM edits.
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MAP = ROOT / "public" / "scenes" / "busan-new-port" / "data" / "map-osm.json"

# The stale park's bounding box (from way 415867498, rounded out by a hair so the test is inclusive).
PARK_BOX = (128.7749, 35.0833, 128.7841, 35.0976)


def in_box(pts) -> bool:
    lons = [p[0] for p in pts]
    lats = [p[1] for p in pts]
    return (
        min(lons) >= PARK_BOX[0]
        and max(lons) <= PARK_BOX[2]
        and min(lats) >= PARK_BOX[1]
        and max(lats) <= PARK_BOX[3]
    )


def main() -> None:
    data = json.loads(MAP.read_text(encoding="utf-8"))
    layers = data["layers"]
    landuse = layers.get("landuse", [])
    kept = []
    dropped = 0
    for item in landuse:
        if item.get("kind") == "park" and in_box(item["pts"]):
            dropped += 1
            lons = [p[0] for p in item["pts"]]
            lats = [p[1] for p in item["pts"]]
            print(f"dropped park lon {min(lons):.5f}-{max(lons):.5f} lat {min(lats):.5f}-{max(lats):.5f}")
            continue
        kept.append(item)
    if dropped != 1:
        raise SystemExit(f"expected exactly one stale park, found {dropped} (already run?)")
    layers["landuse"] = kept
    MAP.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    print(f"landuse: {len(landuse)} -> {len(kept)}")


if __name__ == "__main__":
    main()
