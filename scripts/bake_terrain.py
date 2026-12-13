#!/usr/bin/env python3
"""Bake a static terrain relief overlay (hill tint, hillshade, contours) for a port scene.

Source: Copernicus GLO-30 DEM (30 m, public on AWS: s3://copernicus-dem-30m), the 1x1 degree
COG tiles covering the scene bbox. The overlay is a transparent RGBA WebP that covers the scene
bbox (grown by MARGIN_FRAC) (north up, equirectangular like LocalProjection), so the renderer draws it with one
drawImage into the static cache, clipped to the land polygons. Nothing is computed per frame.

GLO-30 is a surface model: buildings, trees, cranes and container stacks are in it. A grey
opening (min then max filter over ~210 m) removes objects narrower than that, then a light blur;
relief below ~12 m (quays, reclaimed yards, the flat city) gets no tint at all, so only the real
hills (Bongnaesan, Hwangnyeongsan, Gadeokdo, Mount Faber, Sentosa...) show up.

Land cover: ESA WorldCover 10 m 2021 v200 (CC BY 4.0, s3://esa-worldcover), the 3x3 degree map
tiles. Tree cover and mangroves are painted forest green, shrub/grass a lighter green, cropland a
pale olive; built-up, bare ground and water get nothing. Hillshade is laid over the cover.

The overlay covers the scene bbox grown by MARGIN_FRAC on every side (the renderer uses the same
fraction, src/renderer/map-layer.ts TERRAIN_MARGIN_FRAC), so land drawn past the bbox edge does not
end in a seam.

Usage (needs numpy, Pillow, tifffile, imagecodecs):
  python3 scripts/bake_terrain.py busan-north-port --dem-dir /tmp/dem --cover-dir /tmp/worldcover
Tiles: Copernicus_DSM_COG_10_N35_00_E129_00_DEM.tif style names, or the short N35_00_E129_00.tif.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import sys

import numpy as np
from PIL import Image
import tifffile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EARTH_R = 6378137.0
PX_M = 10.0  # output pixel size in metres (default; --px-m overrides per run)

# Land cover is 10 m, so a 5 m grid does not add class detail, but it halves the pixel stair on
# class edges and on the hillshade, which is what makes a close view read as "a blurry low-resolution
# raster" (Busan New Port review 2026-12-12). Scenes that bake at 5 m keep the same bounds and gain
# about 3x the bytes. Read by `bake` from this module-level value set in main().
MARGIN_FRAC = 0.2  # keep in step with TERRAIN_MARGIN_FRAC in src/renderer/map-layer.ts

# Colours (sRGB) chosen to sit on the existing land palette: hills read as forested green,
# shade as a cool green-grey, sunlit slopes as a warm cream.
TINT = np.array([86, 122, 78], dtype=np.float32)
FOREST = np.array([78, 116, 70], dtype=np.float32)
SCRUB = np.array([128, 156, 102], dtype=np.float32)
CROP = np.array([176, 182, 128], dtype=np.float32)
SHADE = np.array([34, 52, 46], dtype=np.float32)
LIGHT = np.array([255, 247, 226], dtype=np.float32)
CONTOUR = np.array([52, 74, 56], dtype=np.float32)


def tile_name(lat: int, lon: int) -> str:
    ns = "N" if lat >= 0 else "S"
    ew = "E" if lon >= 0 else "W"
    return f"{ns}{abs(lat):02d}_00_{ew}{abs(lon):03d}_00"


def load_tile(dem_dir: str, lat: int, lon: int) -> np.ndarray:
    name = tile_name(lat, lon)
    for cand in (f"Copernicus_DSM_COG_10_{name}_DEM.tif", f"{name}.tif"):
        path = os.path.join(dem_dir, cand)
        if os.path.exists(path):
            with tifffile.TiffFile(path) as tf:
                a = tf.pages[0].asarray().astype(np.float32)
            if a.shape != (3600, 3600):
                raise SystemExit(f"{path}: expected 3600x3600 (GLO-30 below 50 deg), got {a.shape}")
            return a
    raise SystemExit(f"missing DEM tile {name} in {dem_dir}")


def sample_dem(dem_dir: str, lats: np.ndarray, lons: np.ndarray) -> np.ndarray:
    """Bilinear sample at pixel centres; GLO-30 tile (lat0, lon0) spans [lat0, lat0+1] x [lon0, lon0+1]
    with row 0 at the north edge, 1 arc-second spacing (pixel-is-area)."""
    out = np.zeros(lats.shape, dtype=np.float32)
    cache: dict[tuple[int, int], np.ndarray] = {}
    tlat = np.floor(lats).astype(int)
    tlon = np.floor(lons).astype(int)
    for key in sorted(set(zip(tlat.ravel().tolist(), tlon.ravel().tolist()))):
        if key not in cache:
            cache[key] = load_tile(dem_dir, *key)
        tile = cache[key]
        m = (tlat == key[0]) & (tlon == key[1])
        r = (key[0] + 1 - lats[m]) * 3600 - 0.5
        c = (lons[m] - key[1]) * 3600 - 0.5
        r0 = np.clip(np.floor(r).astype(int), 0, 3598)
        c0 = np.clip(np.floor(c).astype(int), 0, 3598)
        fr = np.clip(r - r0, 0, 1)
        fc = np.clip(c - c0, 0, 1)
        v = (
            tile[r0, c0] * (1 - fr) * (1 - fc)
            + tile[r0, c0 + 1] * (1 - fr) * fc
            + tile[r0 + 1, c0] * fr * (1 - fc)
            + tile[r0 + 1, c0 + 1] * fr * fc
        )
        out[m] = v
    return out


def sample_cover(cover_dir: str, lats: np.ndarray, lons: np.ndarray) -> np.ndarray:
    """Nearest-neighbour ESA WorldCover class at each point, reading only the 1024 px tiles needed."""
    out = np.zeros(lats.shape, dtype=np.uint8)
    t_lat = (np.floor(lats / 3) * 3).astype(int)
    t_lon = (np.floor(lons / 3) * 3).astype(int)
    for key in sorted(set(zip(t_lat.ravel().tolist(), t_lon.ravel().tolist()))):
        ns = "N" if key[0] >= 0 else "S"
        ew = "E" if key[1] >= 0 else "W"
        name = f"ESA_WorldCover_10m_2021_v200_{ns}{abs(key[0]):02d}{ew}{abs(key[1]):03d}_Map.tif"
        path = os.path.join(cover_dir, name)
        if not os.path.exists(path):
            raise SystemExit(f"missing WorldCover tile {name} in {cover_dir}")
        m = (t_lat == key[0]) & (t_lon == key[1])
        with tifffile.TiffFile(path) as tf:
            page = tf.pages[0]
            n = page.shape[0]  # 36000: 1/12000 degree pixels, row 0 at the north edge
            rows = np.clip(((key[0] + 3 - lats[m]) * 12000).astype(int), 0, n - 1)
            cols = np.clip(((lons[m] - key[1]) * 12000).astype(int), 0, n - 1)
            tw, th = page.tilewidth, page.tilelength
            per_row = (n + tw - 1) // tw
            vals = np.zeros(rows.shape, dtype=np.uint8)
            tid = (rows // th) * per_row + (cols // tw)
            fh = tf.filehandle
            for t in np.unique(tid).tolist():
                fh.seek(page.dataoffsets[t])
                data = fh.read(page.databytecounts[t])
                seg, _, _ = page.decode(data, t)
                seg = np.asarray(seg).reshape(th, tw)
                sel = tid == t
                vals[sel] = seg[rows[sel] % th, cols[sel] % tw]
            out[m] = vals
    return out


def _filter(a: np.ndarray, radius: int, op) -> np.ndarray:
    """Separable square min/max filter with edge padding."""
    for axis in (0, 1):
        pad = [(0, 0), (0, 0)]
        pad[axis] = (radius, radius)
        p = np.pad(a, pad, mode="edge")
        n = a.shape[axis]
        acc = None
        for k in range(2 * radius + 1):
            sl = [slice(None), slice(None)]
            sl[axis] = slice(k, k + n)
            acc = p[tuple(sl)] if acc is None else op(acc, p[tuple(sl)])
        a = acc
    return a


def _blur(a: np.ndarray, sigma: float) -> np.ndarray:
    r = max(1, int(math.ceil(sigma * 3)))
    x = np.arange(-r, r + 1, dtype=np.float32)
    k = np.exp(-(x * x) / (2 * sigma * sigma))
    k /= k.sum()
    for axis in (0, 1):
        pad = [(0, 0), (0, 0)]
        pad[axis] = (r, r)
        p = np.pad(a, pad, mode="edge")
        n = a.shape[axis]
        acc = np.zeros_like(a)
        for i, w in enumerate(k):
            sl = [slice(None), slice(None)]
            sl[axis] = slice(i, i + n)
            acc += w * p[tuple(sl)]
        a = acc
    return a


def smoothstep(e0: float, e1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def canopy_grain(shape: tuple[int, int], pixel_m: float) -> np.ndarray:
    """Illustrative stand and crown-scale variation; never a surveyed tree map."""
    rng = np.random.default_rng(416)
    h, w = shape
    out = np.zeros(shape, dtype=np.float32)
    for spacing, gain in ((55.0, 0.11), (15.0, 0.10)):
        size = (max(2, round(w * pixel_m / spacing)), max(2, round(h * pixel_m / spacing)))
        field = rng.uniform(-1, 1, (size[1], size[0])).astype(np.float32)
        out += gain * np.asarray(Image.fromarray(field).resize((w, h), Image.Resampling.BILINEAR))
    return out


def bake(scene_id: str, dem_dir: str, cover_dir: str, out_dir: str, margin_m: float = 0.0, contour_detail: bool = False, soft_shadows: bool = False, forest_grain: bool = False) -> dict:
    map_path = os.path.join(ROOT, "public", "scenes", scene_id, "data", "map-osm.json")
    with open(map_path, encoding="utf-8") as f:
        bbox = json.load(f)["bbox"]
    min_lat, max_lat, min_lon, max_lon = bbox["minLat"], bbox["maxLat"], bbox["minLon"], bbox["maxLon"]
    d_lat, d_lon = (max_lat - min_lat) * MARGIN_FRAC, (max_lon - min_lon) * MARGIN_FRAC
    min_lat, max_lat, min_lon, max_lon = min_lat - d_lat, max_lat + d_lat, min_lon - d_lon, max_lon + d_lon
    if margin_m > 0:
        # A scene that pushes its fetch-box edge off-screen (`landReachM`) draws land well past the
        # bbox, and the relief has to reach at least as far. This bakes that extra band from the
        # source tiles at the same resolution; stretching the smaller overlay instead moved every
        # hill off its ridge (Hong Kong, 2026-12-07).
        lat0 = (min_lat + max_lat) / 2
        mLat = EARTH_R * math.pi / 180
        mLon = mLat * math.cos(math.radians(lat0))
        dLat, dLon = margin_m / mLat, margin_m / mLon
        min_lat, max_lat = min_lat - dLat, max_lat + dLat
        min_lon, max_lon = min_lon - dLon, max_lon + dLon
    lat0 = (min_lat + max_lat) / 2
    m_per_deg_lat = EARTH_R * math.pi / 180
    m_per_deg_lon = m_per_deg_lat * math.cos(math.radians(lat0))
    width_m = (max_lon - min_lon) * m_per_deg_lon
    height_m = (max_lat - min_lat) * m_per_deg_lat

    # 1. Analysis grid at the DEM's own ~30 m spacing: opening + blur remove surface objects.
    gw, gh = int(round(width_m / 30)), int(round(height_m / 30))
    glon = min_lon + (np.arange(gw) + 0.5) / gw * (max_lon - min_lon)
    glat = max_lat - (np.arange(gh) + 0.5) / gh * (max_lat - min_lat)
    LON, LAT = np.meshgrid(glon, glat)
    dem = sample_dem(dem_dir, LAT, LON)
    dem = np.maximum(dem, 0)
    opened = _filter(_filter(dem, 3, np.minimum), 3, np.maximum)
    ground = _blur(opened, 1.2)

    # 2. Output grid at PX_M: bilinear upsample of the cleaned surface.
    ow, oh = int(round(width_m / PX_M)), int(round(height_m / PX_M))
    gx = (np.arange(ow) + 0.5) / ow * gw - 0.5
    gy = (np.arange(oh) + 0.5) / oh * gh - 0.5
    x0 = np.clip(np.floor(gx).astype(int), 0, gw - 2)
    y0 = np.clip(np.floor(gy).astype(int), 0, gh - 2)
    fx = np.clip(gx - x0, 0, 1)[None, :]
    fy = np.clip(gy - y0, 0, 1)[:, None]
    g = ground
    h = (
        g[y0][:, x0] * (1 - fy) * (1 - fx)
        + g[y0][:, x0 + 1] * (1 - fy) * fx
        + g[y0 + 1][:, x0] * fy * (1 - fx)
        + g[y0 + 1][:, x0 + 1] * fy * fx
    ).astype(np.float32)
    h = _blur(h, 1.5)

    # 3. Hillshade, light from the north-west at 40 deg (cartographic convention).
    dzdx = np.gradient(h, PX_M, axis=1)
    dzdy = -np.gradient(h, PX_M, axis=0)  # rows run south
    az, alt = math.radians(315), math.radians(40)
    lx, ly, lz = math.sin(az) * math.cos(alt), math.cos(az) * math.cos(alt), math.sin(alt)
    norm = np.sqrt(dzdx * dzdx + dzdy * dzdy + 1)
    illum = (-dzdx * lx - dzdy * ly + lz) / norm
    shade = illum - lz  # 0 on flat ground

    # Relief is measured against the scene's own low ground, not against the sea. An absolute height
    # threshold made every pixel of a plateau field count as relief (GRU sits at 700-1400 m, so
    # `smoothstep(10, 45, h)` was 1 everywhere) and the tint, the cover and the contours were painted
    # over the flat apron too (2026-12-07 production review: "the plain is greyish taupe, darkened by
    # the hillshade noise everywhere"). Subtracting the low percentile keeps sea-level scenes identical
    # (their low ground is already 0) and leaves a plateau field's plain at 0.
    # A dead zone on top: a plain still carries tens of metres of rolling ground (and 10 m DEM noise),
    # which kept hillshade blotches on it even after the offset (2026-12-07 GRU review). 60 m of rise
    # within the window counts as ground, below that nothing is painted.
    h_low = float(np.percentile(h, 2))
    relief = smoothstep(60, 120, h - h_low)  # flat quays, yards and the plain get no relief tint
    slope = np.degrees(np.arctan(np.sqrt(dzdx * dzdx + dzdy * dzdy)))

    # Land cover on the output grid (pixel centres), lightly feathered so 10 m class edges do not
    # read as pixel stairs at close zoom.
    olon = min_lon + (np.arange(ow) + 0.5) / ow * (max_lon - min_lon)
    olat = max_lat - (np.arange(oh) + 0.5) / oh * (max_lat - min_lat)
    OLON, OLAT = np.meshgrid(olon, olat)
    cover = sample_cover(cover_dir, OLAT, OLON)
    forest = _blur(np.isin(cover, (10, 95)).astype(np.float32), 0.8)
    scrub = _blur(np.isin(cover, (20, 30, 90)).astype(np.float32), 0.8)
    crop = _blur((cover == 40).astype(np.float32), 0.8)

    # Premultiplied "over" compositing: cover, then a hill tint where the cover is not green, then
    # hillshade over everything that has relief, then sparse index contours.
    rgb = np.zeros((oh, ow, 3), dtype=np.float32)
    a = np.zeros((oh, ow), dtype=np.float32)

    def over(color: np.ndarray, alpha: np.ndarray) -> None:
        nonlocal a
        alpha = np.clip(alpha, 0, 1)
        rgb[:] = color * alpha[..., None] + rgb * (1 - alpha[..., None])
        a = alpha + a * (1 - alpha)

    # Green is weighted by relief: on a flat, dense old city (Hong Kong's Kowloon and Central) the
    # 10 m tree-cover class is scattered street trees, and painting those at 0.24 read as a green
    # camouflage pattern over the blocks (2026-12-07 skyline review). Hills stay green through the
    # relief term.
    # Airfields get the overlay as shading only (see the airport relief pass): there the cover classes
    # painted Guarulhos green and its industrial blocks read as farmland (2026-12-07 GRU review). The
    # green weighting is also relative to the scene, not to sea level: a plateau field sits at 700-1400 m
    # where `relief` is already 1, so absolute height cannot decide this.
    cover_a = 0.12 + 0.60 * relief
    over(CROP, crop * 0.45)
    over(SCRUB, scrub * cover_a)
    if forest_grain:
        # Subtle texture only in dense tree cover, before the existing relief/shade.
        # Suppress grain near cover edges instead of spilling onto pavement or water.
        mask = smoothstep(0.80, 0.99, forest)
        strength = 1 + mask * canopy_grain(forest.shape, PX_M)
        over(FOREST[None, None, :] * strength[..., None], forest * cover_a)
    else:
        over(FOREST, forest * cover_a)
    green = np.clip(forest + scrub, 0, 1)
    over(TINT, relief * (0.18 + 0.22 * smoothstep(40, 260, h)) * (1 - green))
    # Slope, not height, decides where the shading lands: a plateau field (GRU sits at 700-1400 m) had
    # `relief` already at 1, so its flat apron got the same hillshade strength as the Cantareira ridges
    # and the whole plain read as dusty grey noise (2026-12-07 production review). Only real slopes
    # take the shade now, and steep ground takes more of it than before, so the ridges read while the
    # plain stays clean.
    steep = smoothstep(1.2, 7.0, slope) * (0.35 + 0.65 * relief)
    # The dead zone removed the plain's noise but also most of the northern relief (2026-12-07 GRU
    # review at 7.5), so what does clear the threshold is shaded harder: fewer, stronger shapes.
    shade_alpha = np.clip(-shade, 0, None) * 5.2 * steep
    if soft_shadows:
        # The old opacity clips many distinct steep slopes to the same dark color.
        # Preserve mild shadows, compress only the high end, and retain the underlying cover.
        knee = 0.28
        excess = np.maximum(shade_alpha - knee, 0)
        shade_alpha = np.minimum(shade_alpha, knee) + 0.36 * -np.expm1(-excess / 0.36)
    over(SHADE, shade_alpha)
    over(LIGHT, np.clip(shade, 0, None) * 2.1 * steep)

    # Index contours every 100 m on the hills only, faint: they mark height without banding.
    if contour_detail:
        # Convert height residual to an approximate ground distance using the local gradient.
        # This gives a soft line of consistent width instead of a binary raster-cell edge.
        period = 50.0
        residual = np.abs(h - np.rint(h / period) * period)
        grade = np.hypot(dzdx, dzdy)
        distance = residual / np.maximum(grade, 0.025)
        ink = (1 - smoothstep(1.5, 6.5, distance)) * smoothstep(0.06, 0.18, grade)
        index = np.abs(h - np.rint(h / 100.0) * 100.0) < period / 2
        over(CONTOUR, ink * np.where(index, 0.27, 0.15) * smoothstep(65, 115, h - h_low))
    else:
        band = np.floor(h / 100.0)
        edge = np.zeros_like(h, dtype=bool)
        edge[:, 1:] |= band[:, 1:] != band[:, :-1]
        edge[1:, :] |= band[1:, :] != band[:-1, :]
        over(CONTOUR, edge * 0.22 * smoothstep(60, 110, h))

    out = np.zeros((oh, ow, 4), dtype=np.uint8)
    safe = np.where(a > 1e-4, a, 1)
    out[..., :3] = np.clip(rgb / safe[..., None], 0, 255).astype(np.uint8)
    out[..., 3] = np.clip(a * 255, 0, 255).astype(np.uint8)
    os.makedirs(out_dir, exist_ok=True)
    # Lossy WebP with alpha: a quarter of the PNG size, and the overlay is soft colour anyway.
    path = os.path.join(out_dir, "terrain.webp")
    Image.fromarray(out, "RGBA").save(path, "WEBP", quality=85, alpha_quality=90, method=6)
    stats = {
        "scene": scene_id,
        "size": [ow, oh],
        "pxMeters": PX_M,
        "maxGroundM": round(float(h.max()), 1),
        "reliefShare": round(float((relief > 0.5).mean()), 3),
        "forestShare": round(float((forest > 0.5).mean()), 3),
        "bounds": [round(min_lon, 6), round(min_lat, 6), round(max_lon, 6), round(max_lat, 6)],
        "bytes": os.path.getsize(path),
    }
    return stats


def main() -> None:
    global PX_M
    ap = argparse.ArgumentParser()
    ap.add_argument("scenes", nargs="+")
    ap.add_argument("--dem-dir", required=True)
    ap.add_argument("--cover-dir", required=True)
    ap.add_argument("--margin-m", type=float, default=0.0, help="extra band beyond the 20%% bbox margin")
    ap.add_argument("--px-m", type=float, default=PX_M, help="output pixel size in metres (default 10)")
    ap.add_argument("--contour-detail", action="store_true", help="add soft 50 m relief contours")
    ap.add_argument("--soft-shadows", action="store_true", help="compress strong hillshade opacity without clipping")
    ap.add_argument("--forest-grain", action="store_true", help="bake illustrative detail within dense tree cover")
    args = ap.parse_args()
    PX_M = float(args.px_m)
    for sid in args.scenes:
        out_dir = os.path.join(ROOT, "public", "scenes", sid, "data")
        print(json.dumps(bake(sid, args.dem_dir, args.cover_dir, out_dir, args.margin_m, args.contour_detail, args.soft_shadows, args.forest_grain)))


if __name__ == "__main__":
    sys.exit(main())
