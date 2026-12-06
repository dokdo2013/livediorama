#!/usr/bin/env python3
"""Download Natural Earth 50m land + 110m country borders for LiveDiorama World Atlas.
Uses Douglas-Peucker simplification so zoomed-in regions (Korea, Japan, Europe, US coasts)
stay crisp while keeping the static JSON compact (~180-240 KB)."""
import json
import math
import urllib.request
from pathlib import Path

LAND_URLS = [
    "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_land.geojson",
    "https://raw.githubusercontent.com/martynafford/natural-earth-geojson/master/50m/physical/ne_50m_land.json",
    "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_land.geojson",
]

BORDER_URLS = [
    "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_admin_0_boundary_lines_land.geojson",
    "https://raw.githubusercontent.com/martynafford/natural-earth-geojson/master/110m/cultural/ne_110m_admin_0_boundary_lines_land.json",
]


def fetch_first(urls, label):
    for url in urls:
        try:
            print(f"Fetching {label}: {url}...")
            req = urllib.request.Request(url, headers={"User-Agent": "LiveDiorama/0.4"})
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.loads(r.read().decode("utf-8")), url
        except Exception as e:
            print(f"  failed: {e}")
    return None, None


def perp_dist(pt, a, b):
    dx = b[0] - a[0]
    dy = b[1] - a[1]
    if dx == 0 and dy == 0:
        return math.hypot(pt[0] - a[0], pt[1] - a[1])
    t = max(0.0, min(1.0, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / (dx * dx + dy * dy)))
    px = a[0] + t * dx
    py = a[1] + t * dy
    return math.hypot(pt[0] - px, pt[1] - py)


def dp_simplify(pts, eps):
    if len(pts) <= 3:
        return pts
    # Iterative Douglas-Peucker to avoid recursion depth limits on large coastlines
    keep = [False] * len(pts)
    keep[0] = True
    keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        s, e = stack.pop()
        if e - s <= 1:
            continue
        max_d = -1.0
        idx = -1
        a = pts[s]
        b = pts[e]
        for i in range(s + 1, e):
            d = perp_dist(pts[i], a, b)
            if d > max_d:
                max_d = d
                idx = i
        if max_d > eps and idx != -1:
            keep[idx] = True
            stack.append((s, idx))
            stack.append((idx, e))
    return [pts[i] for i in range(len(pts)) if keep[i]]


def ring_area(ring):
    area = 0.0
    for i in range(len(ring)):
        x1, y1 = ring[i]
        x2, y2 = ring[(i + 1) % len(ring)]
        area += x1 * y2 - x2 * y1
    return abs(area) * 0.5


def clean_ring(ring, eps=0.055):
    if len(ring) < 4:
        return None
    if max(p[1] for p in ring) <= -60.0:
        return None
    # Keep tiny islands if they are relevant (e.g., Jeju, Singapore, Hong Kong, UK islands)
    area = ring_area(ring)
    if area < 0.03:
        return None
    simp = dp_simplify(ring, eps if area > 0.4 else eps * 0.5)
    if len(simp) < 4:
        return None
    return [[round(pt[0], 2), round(pt[1], 2)] for pt in simp]


def clean_line(line, eps=0.08):
    if len(line) < 2:
        return None
    simp = dp_simplify(line, eps)
    if len(simp) < 2:
        return None
    return [[round(pt[0], 2), round(pt[1], 2)] for pt in simp]


land_data, land_src = fetch_first(LAND_URLS, "land")
if not land_data:
    raise SystemExit("Failed to fetch Natural Earth land GeoJSON")

border_data, _ = fetch_first(BORDER_URLS, "borders")

polygons = []
for feat in land_data.get("features", []):
    geom = feat.get("geometry", {})
    gtype = geom.get("type")
    coords = geom.get("coordinates", [])
    if gtype == "Polygon" and coords:
        r = clean_ring(coords[0])
        if r:
            polygons.append(r)
    elif gtype == "MultiPolygon":
        for poly in coords:
            if not poly:
                continue
            r = clean_ring(poly[0])
            if r:
                polygons.append(r)

borders = []
if border_data:
    for feat in border_data.get("features", []):
        geom = feat.get("geometry", {})
        gtype = geom.get("type")
        coords = geom.get("coordinates", [])
        if gtype == "LineString":
            l = clean_line(coords)
            if l:
                borders.append(l)
        elif gtype == "MultiLineString":
            for part in coords:
                l = clean_line(part)
                if l:
                    borders.append(l)

is_50m = "50m" in (land_src or "")
out = {
    "attribution": (
        "Natural Earth 50m Land & 110m Borders (Public Domain)"
        if is_50m
        else "Natural Earth 110m Land & Borders (Public Domain)"
    ),
    "polygons": polygons,
    "borders": borders,
}
out_path = Path(__file__).resolve().parent.parent / "public/data/world-atlas.json"
out_path.parent.mkdir(parents=True, exist_ok=True)
out_path.write_text(json.dumps(out, separators=(",", ":")), encoding="utf-8")
print(
    f"Wrote {out_path} ({out_path.stat().st_size / 1024:.1f} KB, "
    f"{len(polygons)} land polygons, {len(borders)} border segments)"
)
