"""Elbphilharmonie (Hamburg): brick warehouse base (Kaispeicher A), the plaza gap, and the glass
superstructure with its wave roof.

Sources and approximation limits: docs/fidelity/hamburg-port.md.

Mapped / published: footprint OSM way 24981342 (building, height=110, roof:shape=skillion,
roof:direction=100 i.e. falling toward the east, roof:height=20, roof:colour=white); the plaza is
at 37 m (OSM node 4510933902 'Plaza', height=37).
Read from the Commons photograph (ref-Elbphilharmonie): orange-red brick (#B4603E sun, #9A4F35
shade) with small punched windows and dark recessed slots splitting the long face into blocks;
a dark recessed band (the plaza) between brick and glass; blue-grey glass (#8FA6C0 lit face,
#4F6A8C long face) in a regular panel grid with light mullions; a white roof with one dominant
peak near the western end and smaller peaks stepping down eastward, joined by concave curves.
Peak positions and heights (other than the 110 m top and the 90 m low line from roof:height=20),
window rhythm and band spacing are estimates.

Axes: +X along the building from the western tip toward the east (bearing 101.6 deg),
+Y to the left of +X (north side), +Z up, z = 0 on the quay. The origin is the midpoint between
the mid-points of the west and east ends; the runtime record is ELBPHILHARMONIE in
src/scenes/registry.ts.
"""
import math
import bmesh
from mathutils import Vector
from ldm import Model

NAME = 'landmark-elbphilharmonie'
HEIGHT = 110.0
BASE_TOP = 37.0
PLAZA_TOP = 41.5

# OSM way 24981342 in model axes (metres), counter-clockwise from the north-west corner.
FOOTPRINT = [(-58.97, 10.16), (-57.66, 5.2), (-53.37, -10.16), (67.78, -39.89), (56.92, -2.58),
             (46.4, 33.57), (45.99, 34.99), (45.18, 37.78), (44.56, 39.89)]

# Wave roof: (fraction from west to east, height). 110 m top (OSM height), lowest about 90 m
# (OSM roof:height=20 under the 110 m top); falling eastward (roof:direction=100).
ROOF = [(0.0, 101), (0.08, 98), (0.24, 110), (0.40, 92), (0.52, 100), (0.64, 90.5), (0.76, 95.5),
        (0.88, 90), (1.0, 92.5)]

X0 = min(p[0] for p in FOOTPRINT)
X1 = max(p[0] for p in FOOTPRINT)


def roof_z(x):
    t = (x - X0) / (X1 - X0)
    for (t0, z0), (t1, z1) in zip(ROOF, ROOF[1:]):
        if t <= t1:
            k = (t - t0) / (t1 - t0)
            # Concave between peaks: the curve hugs the lower end and rises steeply to the peak.
            if z1 > z0:
                return z0 + (z1 - z0) * k ** 1.8
            return z1 + (z0 - z1) * (1 - k) ** 1.8
    return ROOF[-1][1]


def y_range(x, inset=0.0):
    ys = []
    n = len(FOOTPRINT)
    for i in range(n):
        (ax, ay), (bx, by) = FOOTPRINT[i], FOOTPRINT[(i + 1) % n]
        if (ax - x) * (bx - x) <= 0 and ax != bx:
            ys.append(ay + (by - ay) * (x - ax) / (bx - ax))
    if len(ys) < 2:
        return None
    return min(ys) + inset, max(ys) - inset


def stations(x0, x1, step):
    n = max(2, int(math.ceil((x1 - x0) / step)))
    return [x0 + (x1 - x0) * i / n for i in range(n + 1)]


def slab(m, slot, z0, ztop, inset=0.0, out=0.0, step=2.0, margin=0.05):
    """Footprint prism sliced along X; ztop is a number or a function of x."""
    secs = []
    for x in stations(X0 + margin + inset, X1 - margin - inset, step):
        r = y_range(x, inset)
        if not r or r[1] - r[0] < 0.4:
            continue
        y0, y1 = r[0] - out, r[1] + out
        z1 = ztop(x) if callable(ztop) else ztop
        secs.append([(x, y0, z0), (x, y1, z0), (x, y1, z1), (x, y0, z1)])
    m.loft(slot, secs, smooth=False)


def quad(m, slot, pts):
    bm = bmesh.new()
    vs = [bm.verts.new(Vector(p)) for p in pts]
    bm.faces.new(vs)
    m.add_bm(bm, slot)


def facade_windows(m, a, b, outward):
    """Punched windows and recessed slots on one long brick face from corner a to corner b."""
    ax, ay = a
    bx, by = b
    L = math.hypot(bx - ax, by - ay)
    ux, uy = (bx - ax) / L, (by - ay) / L
    nx, ny = outward
    off = 0.12

    def at(s, z, d=off):
        return (ax + ux * s + nx * d, ay + uy * s + ny * d, z)

    # Wind every quad so its normal (u x up) points out of the building.
    flip = (uy * nx - ux * ny) < 0

    def face(slot, pts):
        quad(m, slot, list(reversed(pts)) if flip else pts)

    slots = [L * f for f in (0.2, 0.4, 0.6, 0.8)]
    for s0 in slots:
        face('slot', [at(s0 - 1.4, 0.5), at(s0 + 1.4, 0.5), at(s0 + 1.4, BASE_TOP - 0.5), at(s0 - 1.4, BASE_TOP - 0.5)])
    s = 3.0
    while s < L - 3.0:
        if all(abs(s - c) > 3.2 for c in slots):
            z = 4.0
            while z < BASE_TOP - 3.0:
                face('window', [at(s - 0.8, z), at(s + 0.8, z), at(s + 0.8, z + 1.8), at(s - 0.8, z + 1.8)])
                z += 3.4
        s += 4.4


def building(name):
    m = Model(name, [
        ('brick', '#b4603e', 'solid'),
        ('window', '#3a2f2b', 'glass'),
        ('slot', '#4a2c22', 'dark'),
        ('plaza', '#2b2f35', 'dark'),
        ('glass', '#6f88a8', 'glass'),
        ('mullion', '#d4dce4', 'light'),
        ('roof', '#f1f1ee', 'solid'),
    ])
    slab(m, 'brick', 0.0, BASE_TOP)
    slab(m, 'plaza', BASE_TOP, PLAZA_TOP, inset=1.4)
    slab(m, 'glass', PLAZA_TOP, lambda x: roof_z(x) - 0.3, step=2.0)
    # Floor bands (light mullions) wrapped around the glass, cut under the roof line.
    z = PLAZA_TOP + 5.0
    while z < HEIGHT - 2:
        run = []
        for x in stations(X0 + 0.3, X1 - 0.3, 4.0):
            r = y_range(x)
            if r and r[1] - r[0] > 0.6 and roof_z(x) > z + 1.2:
                run.append([(x, r[0] - 0.12, z), (x, r[1] + 0.12, z), (x, r[1] + 0.12, z + 0.35), (x, r[0] - 0.12, z + 0.35)])
            else:
                if len(run) > 1:
                    m.loft('mullion', run, smooth=False)
                run = []
        if len(run) > 1:
            m.loft('mullion', run, smooth=False)
        z += 6.3
    # White roof skin following the waves.
    secs = []
    for x in stations(X0 + 0.05, X1 - 0.05, 2.0):
        r = y_range(x)
        if not r or r[1] - r[0] < 0.4:
            continue
        zt = roof_z(x)
        secs.append([(x, r[0] - 0.15, zt - 0.4), (x, r[1] + 0.15, zt - 0.4), (x, r[1] + 0.15, zt), (x, r[0] - 0.15, zt)])
    m.loft('roof', secs, smooth=False)
    # Brick facades: north face (NW -> NE corner) and south face (SW -> SE corner).
    north = (FOOTPRINT[0], FOOTPRINT[8])
    south = (FOOTPRINT[2], FOOTPRINT[3])
    for (a, b), side in ((north, 1), (south, -1)):
        ex, ey = b[0] - a[0], b[1] - a[1]
        L = math.hypot(ex, ey)
        n = (-ey / L * side, ex / L * side)
        if n[1] * side < 0:
            n = (-n[0], -n[1])
        facade_windows(m, a, b, n)
    return m


def build():
    m = building(NAME)
    m.export({
        'class': 'landmark',
        'height': HEIGHT,
        'sources': [
            'https://www.openstreetmap.org/way/24981342',
            'https://www.openstreetmap.org/node/4510933902',
            'https://de.wikipedia.org/wiki/Elbphilharmonie',
            'https://commons.wikimedia.org/wiki/Category:Elbphilharmonie',
        ],
    })
