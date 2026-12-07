"""Add the Speicherstadt warehouse blocks to the committed Hamburg map, with brick walls and their
mapped roof covering.

    python3 scripts/patch_hamburg_speicherstadt.py [--cache=/tmp/speicherstadt.overpass.json]

`fetch_maritime_scene.py` keeps only the 280 largest buildings of the whole port, which left three
of the 92 mapped Speicherstadt blocks. This script takes every building whose centre lies inside
the Speicherstadt part of the UNESCO site (OSM relation 5341494, outer way 358797462) and replaces
whatever the map already had there, so a fidelity change does not recompile every other layer.
Re-running it gives the same result.

Colours (docs/fidelity/hamburg-port.md): walls are red brick (all blocks are brick-faced, 66 carry
building:material=brick); roofs are copper patina where OSM says roof:material=copper and dark grey
for the rest (roof:colour=grey, metal or tar paper, or not mapped).
"""
import json
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MAP = ROOT / "public" / "scenes" / "hamburg-port" / "data" / "map-osm.json"
SITE_RELATION = 5341494
SPEICHERSTADT_OUTER = 358797462
SOURCE = "speicherstadt"

# Readings from Wikimedia Commons photos (median of brick / roof patches), see the fidelity note.
BRICK = "#A9654A"
COPPER = "#8FA89A"
GREY_ROOF = "#5E646B"

QUERY = f"""[out:json][timeout:90];
relation({SITE_RELATION});
out geom;
way["building"](53.5415,9.982,53.5480,10.006);
out tags geom;
"""


def fetch():
    body = urllib.parse.urlencode({"data": QUERY}).encode()
    for attempt in range(6):
        try:
            req = urllib.request.Request(
                "https://overpass-api.de/api/interpreter",
                data=body,
                headers={"User-Agent": "livediorama-fidelity/1.0"},
            )
            with urllib.request.urlopen(req, timeout=120) as r:
                return json.loads(r.read())
        except Exception as e:  # busy server: back off and retry
            print(f"overpass attempt {attempt + 1}: {e}", file=sys.stderr)
            time.sleep(15 * (attempt + 1))
    raise SystemExit("overpass unavailable")


def inside(x, y, poly):
    c = False
    n = len(poly)
    for i in range(n):
        x1, y1 = poly[i]
        x2, y2 = poly[(i + 1) % n]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            c = not c
    return c


def centre(pts):
    ring = pts[:-1] if pts[0] == pts[-1] else pts
    return sum(p[0] for p in ring) / len(ring), sum(p[1] for p in ring) / len(ring)


def num(v):
    try:
        return float(str(v).replace("m", "").strip())
    except (TypeError, ValueError):
        return None


def roof_colour(tags):
    if tags.get("roof:material") == "copper":
        return COPPER
    return GREY_ROOF


def main():
    cache = next((a.split("=", 1)[1] for a in sys.argv[1:] if a.startswith("--cache=")), None)
    if cache and Path(cache).exists():
        osm = json.loads(Path(cache).read_text(encoding="utf-8"))
    else:
        osm = fetch()
        if cache:
            Path(cache).write_text(json.dumps(osm), encoding="utf-8")
    elements = osm["elements"]
    site = next(e for e in elements if e["type"] == "relation" and e["id"] == SITE_RELATION)
    outer = next(m for m in site["members"] if m["ref"] == SPEICHERSTADT_OUTER)
    area = [(p["lon"], p["lat"]) for p in outer["geometry"]]

    added = []
    for e in sorted((e for e in elements if e["type"] == "way"), key=lambda e: e["id"]):
        tags = e.get("tags", {})
        if not tags.get("building") or tags.get("building") == "no":
            continue
        pts = [[round(p["lon"], 6), round(p["lat"], 6)] for p in e["geometry"]]
        if len(pts) < 4 or pts[0] != pts[-1] or not inside(*centre(pts), area):
            continue
        b = {"pts": pts, "closed": True, "kind": tags.get("building", "yes"), "source": f"{SOURCE}:w{e['id']}"}
        name = tags.get("name:en") or tags.get("name")
        if name:
            b["name"] = name
        h = num(tags.get("height"))
        if h and h > 1:
            b["height"] = h
        lv = num(tags.get("building:levels"))
        if lv and lv > 0:
            b["levels"] = int(lv)
        b["wallColour"] = BRICK
        b["roofColour"] = roof_colour(tags)
        added.append(b)

    data = json.loads(MAP.read_text(encoding="utf-8"))
    old = data["layers"]["buildings"]
    kept = [
        b
        for b in old
        if not str(b.get("source", "")).startswith(SOURCE + ":") and not inside(*centre(b["pts"]), area)
    ]
    data["layers"]["buildings"] = kept + added
    MAP.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    copper = sum(b["roofColour"] == COPPER for b in added)
    print(f"buildings {len(old)} -> {len(kept) + len(added)}: dropped {len(old) - len(kept)}, added {len(added)} (copper roofs {copper})")


if __name__ == "__main__":
    main()
