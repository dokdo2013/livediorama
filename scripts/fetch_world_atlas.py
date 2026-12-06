#!/usr/bin/env python3
"""Download Natural Earth 110m simplified land polygons for LiveDiorama World Atlas.
Produces a tiny (~55KB) self-contained JSON with zero external map-library dependencies."""
import json
import urllib.request
from pathlib import Path

URLS = [
    "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_land.geojson",
    "https://raw.githubusercontent.com/martynafford/natural-earth-geojson/master/110m/physical/ne_110m_land.json",
]


def round_ring(ring):
    return [[round(pt[0], 2), round(pt[1], 2)] for pt in ring]


data = None
for url in URLS:
    try:
        print(f"Fetching {url}...")
        req = urllib.request.Request(url, headers={"User-Agent": "LiveDiorama/0.3"})
        with urllib.request.urlopen(req, timeout=25) as r:
            data = json.loads(r.read().decode("utf-8"))
        break
    except Exception as e:
        print(f"  failed: {e}")

if not data:
    raise SystemExit("Failed to fetch Natural Earth 110m land GeoJSON")

polygons = []
for feat in data.get("features", []):
    geom = feat.get("geometry", {})
    gtype = geom.get("type")
    coords = geom.get("coordinates", [])
    if gtype == "Polygon" and coords:
        # Exclude Antarctica below -62 lat so Mercator/Equirectangular world view stays balanced
        ring = round_ring(coords[0])
        if max(p[1] for p in ring) > -60:
            polygons.append(ring)
    elif gtype == "MultiPolygon":
        for poly in coords:
            if not poly:
                continue
            ring = round_ring(poly[0])
            if max(p[1] for p in ring) > -60:
                polygons.append(ring)

out = {
    "attribution": "Natural Earth 110m Land (Public Domain)",
    "polygons": polygons,
}
out_path = Path(__file__).resolve().parent.parent / "public/data/world-atlas.json"
out_path.parent.mkdir(parents=True, exist_ok=True)
out_path.write_text(json.dumps(out, separators=(",", ":")), encoding="utf-8")
print(f"Wrote {out_path} ({out_path.stat().st_size / 1024:.1f} KB, {len(polygons)} land polygons)")
