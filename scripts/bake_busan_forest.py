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
    # Fill dense stands throughout the scene, never a camera-aligned window.
    # The class samples are placement constraints, not individual tree surveys.
    spacing = 38
    candidates = []
    for iy, lat in enumerate(np.arange(bbox['minLat'], bbox['maxLat'], spacing / ky)):
        for ix, lon in enumerate(np.arange(bbox['minLon'], bbox['maxLon'], spacing / kx)):
            rank = hashlib.sha256(f'interior:{ix}:{iy}'.encode()).digest()
            x = lon + (rank[0] / 255 - .5) * 28 / kx
            y = lat + (rank[1] / 255 - .5) * 28 / ky
            if bbox['minLon'] <= x <= bbox['maxLon'] and bbox['minLat'] <= y <= bbox['maxLat']:
                candidates.append((x, y, rank))
    x = np.array([p[0] for p in candidates])
    y = np.array([p[1] for p in candidates])
    # Multiple forest samples smoothly reduce placement probability near forest edges.
    interior = np.zeros(x.shape, dtype=np.uint8)
    for dx, dy in ((0, 0), (17, 0), (-17, 0), (0, 17), (0, -17)):
        inside = sample_cover(args.cover_dir, y + dy / ky, x + dx / kx) == 10
        if not dx and not dy:
            centre = inside
        interior += inside
    accepted = {}
    def add(point, min_dist):
        lon, lat, _ = point
        px, py = (lon - bbox['minLon']) * kx, (lat - bbox['minLat']) * ky
        a, b = math.floor(px / 24), math.floor(py / 24)
        for j in range(b-1, b+2):
            for i in range(a-1, a+2):
                if any((px-qx)**2 + (py-qy)**2 < min_dist**2 for qx,qy in accepted.get((i,j), ())):
                    return False
        accepted.setdefault((a,b), []).append((px,py))
        return True
    for p in forest:
        add(p, 0)
    extra = sorted((p for p, valid, votes in zip(candidates, centre, interior)
                    if valid and votes >= 3 and p[2][2] / 256 < ((int(votes)-2) / 3)**2),
                   key=lambda p: p[2][3:])
    for p in extra:
        if len(forest) >= 4200:
            break
        if add(p, 22):
            forest.append(p)
    # The terrain layer is drawn TERRAIN_MARGIN_FRAC (0.2) beyond the map bbox on every side, so the
    # default overview shows the forested hills north of 35.098 (WorldCover 44-96 % class 10 there)
    # as bare hillshade. The same interior-vote rule fills that margin band, a little sparser (46 m
    # grid, 26 m minimum spacing) because it is background, and appended after the bbox centres so
    # those stay exactly as they were.
    margin_frac = 0.2
    w, h = bbox['maxLon'] - bbox['minLon'], bbox['maxLat'] - bbox['minLat']
    m = (bbox['minLon'] - w * margin_frac, bbox['minLat'] - h * margin_frac,
         bbox['maxLon'] + w * margin_frac, bbox['maxLat'] + h * margin_frac)
    mspacing = 46
    mcand = []
    for iy, lat in enumerate(np.arange(m[1], m[3], mspacing / ky)):
        for ix, lon in enumerate(np.arange(m[0], m[2], mspacing / kx)):
            rank = hashlib.sha256(f'margin:{ix}:{iy}'.encode()).digest()
            x = lon + (rank[0] / 255 - .5) * 30 / kx
            y = lat + (rank[1] / 255 - .5) * 30 / ky
            if bbox['minLon'] <= x <= bbox['maxLon'] and bbox['minLat'] <= y <= bbox['maxLat']:
                continue
            if not (m[0] <= x <= m[2] and m[1] <= y <= m[3]):
                continue
            mcand.append((x, y, rank))
    mx = np.array([p[0] for p in mcand])
    my = np.array([p[1] for p in mcand])
    mvotes = np.zeros(mx.shape, dtype=np.uint8)
    for dx, dy in ((0, 0), (17, 0), (-17, 0), (0, 17), (0, -17)):
        inside = sample_cover(args.cover_dir, my + dy / ky, mx + dx / kx) == 10
        if not dx and not dy:
            mcentre = inside
        mvotes += inside
    margin = []
    for p in sorted((p for p, valid, votes in zip(mcand, mcentre, mvotes)
                     if valid and votes >= 3 and p[2][2] / 256 < ((int(votes) - 2) / 3) ** 2),
                    key=lambda p: p[2][3:]):
        if len(margin) >= 2000:
            break
        if add(p, 26):
            margin.append(p)
    points = sorted([[round(lon, 6), round(lat, 6)] for lon, lat, _ in forest])
    points += sorted([[round(lon, 6), round(lat, 6)] for lon, lat, _ in margin])
    data['layers']['forestClusters'] = points
    path.write_text(json.dumps(data, separators=(',', ':'), ensure_ascii=False))
    print(json.dumps({'clusters': len(points), 'margin': len(margin), 'southOf35.05': int(sum(lat < 35.05 for _, lat in points)),
                      'source': 'ESA WorldCover 10m 2021 v200 class 10', 'gridMeters': 65}))


if __name__ == '__main__':
    main()
