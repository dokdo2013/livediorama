#!/usr/bin/env python3
"""Bake static canopy-cluster centres from ESA WorldCover 2021 tree-cover cells.

Uses the existing sample_cover tiled reader. Coordinates travel with map-osm.json,
not an asynchronous browser image. A global stable rank avoids consuming a budget
in the northern rows before Gadeokdo is visited. Each point represents a canopy
cluster, not a surveyed individual tree. Only class 10 (tree cover) is accepted.
Usage: python scripts/bake_busan_forest.py --cover-dir /path/to/worldcover
"""
import argparse
import hashlib
import json
import math
from pathlib import Path
import numpy as np
from bake_terrain import sample_cover

ROOT = Path(__file__).resolve().parent.parent


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--cover-dir', required=True)
    args = parser.parse_args()
    path = ROOT / 'public/scenes/busan-new-port/data/map-osm.json'
    data = json.loads(path.read_text())
    bbox = data['bbox']
    kx = 111320 * math.cos(math.radians((bbox['minLat'] + bbox['maxLat']) / 2))
    ky = 111320
    coords = []
    for iy, lat in enumerate(np.arange(bbox['minLat'], bbox['maxLat'], 65 / ky)):
        for ix, lon in enumerate(np.arange(bbox['minLon'], bbox['maxLon'], 65 / kx)):
            rank = hashlib.sha256(f'{ix}:{iy}'.encode()).digest()
            coords.append((lon + (rank[0] / 255 - .5) * 38 / kx,
                           lat + (rank[1] / 255 - .5) * 38 / ky, rank.hex()))
    lons = np.array([p[0] for p in coords])
    lats = np.array([p[1] for p in coords])
    cover = sample_cover(args.cover_dir, lats, lons)
    forest = sorted((p for p, c in zip(coords, cover) if c == 10 and int(p[2][4:6], 16) / 255 < (0.35 + int(hashlib.sha256(f'{int(p[0]*1000)//3}:{int(p[1]*1000)//3}'.encode()).hexdigest()[:2], 16) / 255 * 0.65)), key=lambda p: p[2])[:1800]
    # In the Gadeokdo close-up, a 65 m sparse grid leaves continuous woodland
    # looking like an orchard. Refine only this window; retain the outer grid.
    west, south, east, north = 128.823, 35.023, 128.839, 35.037
    def density_weight(lon, lat):
        edge_m = min((lon - west) * kx, (east - lon) * kx,
                     (lat - south) * ky, (north - lat) * ky)
        t = min(1.0, max(0.0, edge_m / 420.0))
        return 0.82 * t * t * (3 - 2 * t)

    # Crossfade the two sample fields instead of replacing at a hard boundary.
    forest = [p for p in forest if int(p[2][6:10], 16) / 65536 >= density_weight(*p[:2])]
    dense = []
    for iy, lat in enumerate(np.arange(south + 15 / ky, north, 30 / ky)):
        for ix, lon in enumerate(np.arange(west + 15 / kx, east, 30 / kx)):
            rank = hashlib.sha256(f'dense:{ix}:{iy}'.encode()).digest()
            x = lon + (rank[0] / 255 - .5) * 23 / kx
            y = lat + (rank[1] / 255 - .5) * 23 / ky
            if int(rank.hex()[6:10], 16) / 65536 < density_weight(x, y):
                dense.append((x, y, rank.hex()))
    x, y, _ = zip(*dense)
    x, y = np.array(x), np.array(y)
    # Keep the denser field away from class boundaries and clearings.
    interior = np.ones(x.shape, dtype=bool)
    for dx, dy in ((0, 0), (15, 0), (-15, 0), (0, 15), (0, -15)):
        interior &= sample_cover(args.cover_dir, y + dy / ky, x + dx / kx) == 10
    forest.extend(p for p, keep in zip(dense, interior) if keep)
    points = sorted([[round(lon, 6), round(lat, 6)] for lon, lat, _ in forest])
    if len(points) > 4400:
        raise SystemExit('Canopy point budget exceeded')
    data['layers']['forestClusters'] = points
    path.write_text(json.dumps(data, separators=(',', ':'), ensure_ascii=False))
    print(json.dumps({'clusters': len(points), 'southOf35.05': int(sum(lat < 35.05 for _, lat in points)),
                      'source': 'ESA WorldCover 10m 2021 v200 class 10', 'baseGridMeters': 65, 'localGridMeters': 30}))


if __name__ == '__main__':
    main()
