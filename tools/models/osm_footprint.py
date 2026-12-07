"""Read a landmark footprint from a committed scene bundle (public/scenes/<scene>/data/map-osm.json).

The bundle polygons are the OpenStreetMap outlines the scene renders, so a mesh built on them
lands exactly on the mapped building. Plain Python (no Blender), usable from model scripts and
from the command line:

    python3 tools/models/osm_footprint.py zurich-hb relation=5708936

Frame: origin at the mean of the shell's unique vertices, +X along the shell's principal axis
(sign chosen by the caller), +Y left of +X, metres. `axis` is +X in the scene's ground axes
(east, south), the convention of src/renderer/diorama/urban-landmarks.ts.
"""
import json
import math
import os
import sys

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))


def bundle(scene):
    with open(os.path.join(ROOT, "public", "scenes", scene, "data", "map-osm.json"), encoding="utf-8") as fh:
        return json.load(fh)


def find(scene, **match):
    """Every building of the scene whose fields equal all of `match` (e.g. relation='5708936')."""
    out = []
    for b in bundle(scene)["layers"]["buildings"]:
        if all(str(b.get(k, "")) == str(v) for k, v in match.items()):
            out.append(b)
    return out


def _open(pts):
    return pts[:-1] if len(pts) > 1 and pts[0] == pts[-1] else pts


class Frame:
    def __init__(self, ring_ll, flip=False, axis=None):
        pts = _open(ring_ll)
        self.lon0 = sum(p[0] for p in pts) / len(pts)
        self.lat0 = sum(p[1] for p in pts) / len(pts)
        self.kx = 111320.0 * math.cos(math.radians(self.lat0))
        self.ky = 110574.0
        es = [((p[0] - self.lon0) * self.kx, (self.lat0 - p[1]) * self.ky) for p in pts]  # east, south
        if axis is None:
            sxx = sum(e * e for e, _ in es)
            syy = sum(s * s for _, s in es)
            sxy = sum(e * s for e, s in es)
            ang = 0.5 * math.atan2(2 * sxy, sxx - syy)
            axis = (math.cos(ang), math.sin(ang))
            if flip:
                axis = (-axis[0], -axis[1])
        self.ae, self.as_ = axis

    @property
    def anchor(self):
        return (round(self.lon0, 7), round(self.lat0, 7))

    @property
    def axis(self):
        return (round(self.ae, 6), round(self.as_, 6))

    def local(self, ring_ll):
        """Lon/lat ring -> model (X, Y) metres, counter-clockwise."""
        out = []
        for lon, lat in _open(ring_ll):
            e = (lon - self.lon0) * self.kx
            s = (self.lat0 - lat) * self.ky
            # X along the axis; Y = left of X. In (east, south) the left of (ae, as) is (as, -ae).
            out.append((round(e * self.ae + s * self.as_, 2), round(e * self.as_ - s * self.ae, 2)))
        if signed_area(out) < 0:
            out.reverse()
        return out


def signed_area(pts):
    a = 0.0
    for i, p in enumerate(pts):
        q = pts[(i + 1) % len(pts)]
        a += p[0] * q[1] - q[0] * p[1]
    return a / 2


def clip(poly, nx, ny, c):
    """Part of `poly` with nx*x + ny*y <= c."""
    out = []
    n = len(poly)
    for i in range(n):
        a, b = poly[i], poly[(i + 1) % n]
        da = nx * a[0] + ny * a[1] - c
        db = nx * b[0] + ny * b[1] - c
        if da <= 0:
            out.append(a)
        if (da < 0 < db) or (db < 0 < da):
            t = da / (da - db)
            out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
    return out


if __name__ == "__main__":
    scene = sys.argv[1]
    kv = dict(a.split("=", 1) for a in sys.argv[2:])
    for b in find(scene, **kv):
        fr = Frame(b["pts"])
        loc = fr.local(b["pts"])
        xs = [p[0] for p in loc]
        ys = [p[1] for p in loc]
        print(json.dumps({k: v for k, v in b.items() if k not in ("pts", "holes")}, ensure_ascii=False))
        print("anchor", fr.anchor, "axis", fr.axis, "X", min(xs), max(xs), "Y", min(ys), max(ys), "area", round(signed_area(loc)))
