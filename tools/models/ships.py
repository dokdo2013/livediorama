"""Ships at representative real-world sizes (meters). +X is the bow, z = 0 is the waterline.
The runtime scales each model to the vessel's reported length and beam."""
import random
from ldm import Model

SLOTS = [
    ("hull", "#2b394a", "solid"), ("boot", "#8c2f2a", "solid"), ("deck", "#7a4038", "solid"),
    ("house", "#f1f1ee", "solid"), ("glass", "#18212b", "glass"), ("funnel", "#1f3a6e", "solid"),
    ("funnelTop", "#141618", "dark"), ("mast", "#d9d9d4", "solid"), ("crane", "#e2b93b", "solid"),
    ("hatch", "#6d7378", "solid"), ("dark", "#22262b", "dark"),
    ("c0", "#c84b3e", "solid"), ("c1", "#2d6a9f", "solid"), ("c2", "#d89228", "solid"),
    ("c3", "#357a5c", "solid"), ("c4", "#4b5a72", "solid"), ("c5", "#b75e3c", "solid"),
    # Funnel marks, one shape each, painted the funnel colour unless a livery sets them
    # (Maersk's white seven-pointed star, a disc logo field, a band).
    ("star", "#1f3a6e", "solid"), ("disc", "#1f3a6e", "solid"), ("band", "#1f3a6e", "solid"),
    ("balcony", "#2a3f55", "glass"),
]


class Hull:
    def __init__(self, m, L, B, D, bow=0.22, stern=0.10, sheer=2.0, n=30, fine=1.8, stern_cut=0.4):
        self.L, self.B, self.D = L, B, D
        prof = []
        for i in range(n + 1):
            x = -L / 2 + L * i / n
            u = max(0.0, (x - (L / 2 - bow * L)) / (bow * L))
            v = max(0.0, ((-L / 2 + stern * L) - x) / (stern * L))
            bw = B / 2 * (1 - u ** fine) * (1 - stern_cut * v ** 2)
            bd = B / 2 * (1 - (0.93 * u) ** 2.6) * (1 - 0.06 * v ** 2)
            dz = D + sheer * u ** 2 + 0.3 * sheer * v ** 2
            prof.append((x, max(bw, 0.01), bd, dz))
        prof.append((L / 2 + 0.015 * L, 0.01, 0.012 * B, D + sheer * 1.08))
        self.prof = prof
        wl = -0.6
        m.loft("hull", [[(x, -bw, wl), (x, -bd, dz), (x, bd, dz), (x, bw, wl)] for x, bw, bd, dz in prof], smooth=False)
        k = 1.012
        boot = []
        for x, bw, bd, dz in prof:
            zt = min(1.0, dz * 0.25)
            yt = bw + (bd - bw) * ((zt - wl) / (dz - wl))
            boot.append([(x, -bw * k, wl), (x, -yt * k, zt), (x, yt * k, zt), (x, bw * k, wl)])
        m.loft("boot", boot, smooth=False)
        m.loft("deck", [[(x, -bd * 0.97, dz - 0.2), (x, -bd * 0.97, dz + 0.05), (x, bd * 0.97, dz + 0.05), (x, bd * 0.97, dz - 0.2)]
                        for x, bw, bd, dz in prof], smooth=False)

    def at(self, x):
        """(half deck breadth, deck height) at x."""
        p = self.prof
        if x <= p[0][0]:
            return p[0][2], p[0][3]
        for a, b in zip(p, p[1:]):
            if x <= b[0]:
                t = (x - a[0]) / max(b[0] - a[0], 1e-9)
                return a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t
        return p[-1][2], p[-1][3]

    def half(self, x):
        return self.at(x)[0]

    def deck(self, x):
        return self.at(x)[1]


def house(m, x0, x1, half, z0, decks, step=0.0, deck_h=2.8):
    """Stacked accommodation block; x1 is the forward face. Returns the top height."""
    for d in range(decks):
        ins = step * d
        za = z0 + d * deck_h
        a, b, h = x0 + ins * 0.5, x1 - ins, half - ins * 0.3
        m.box("house", a, b, -h, h, za, za + deck_h, bevel=0.15)
        m.box("glass", b - 0.03, b + 0.04, -h + 0.5, h - 0.5, za + 1.2, za + 2.1)
        for s in (1, -1):
            m.box("glass", a + 0.7, b - 0.7, s * (h - 0.03), s * (h + 0.04), za + 1.25, za + 2.0)
    return z0 + decks * deck_h


def bridge(m, x0, x1, half_ship, z, glass_all_round=True):
    m.box("house", x0, x1, -half_ship, half_ship, z, z + 2.9, bevel=0.12)
    m.box("glass", x1 - 0.03, x1 + 0.05, -half_ship + 0.3, half_ship - 0.3, z + 1.1, z + 2.3)
    if glass_all_round:
        for s in (1, -1):
            m.box("glass", x0 + 0.4, x1 - 0.3, s * (half_ship - 0.03), s * (half_ship + 0.05), z + 1.1, z + 2.3)
    m.box("house", x0 + 0.5, x1 - 0.5, -half_ship * 0.45, half_ship * 0.45, z + 2.9, z + 3.4)   # monkey island
    xm = (x0 + x1) / 2
    m.cyl("mast", (xm, 0, z + 3.4), (xm, 0, z + 10.5), 0.28, 0.12, seg=8)
    m.box("mast", xm - 0.12, xm + 0.12, -3.2, 3.2, z + 8.4, z + 8.6)
    m.box("mast", xm - 0.25, xm + 0.25, -1.6, 1.6, z + 5.2, z + 5.5)                             # radar scanner
    return z + 3.4


def funnel(m, x, z, h, r, y=0.0, marks=True):
    m.cyl("funnel", (x, y, z), (x - h * 0.08, y, z + h), r, r * 0.8, seg=14)
    m.cyl("funnelTop", (x - h * 0.08, y, z + h), (x - h * 0.09, y, z + h + r * 0.35), r * 0.8, r * 0.72, seg=14)
    if marks:
        funnel_marks(m, x, z, h, r, y)


def funnel_marks(m, x, z, h, r, y=0.0):
    """Logo shapes on both funnel sides: a band near the top, a disc and a seven-pointed star."""
    k = 0.58
    zc = z + h * k
    xc = x - h * 0.08 * k
    rc = r + (r * 0.8 - r) * k
    zb = z + h * 0.84
    m.cyl("band", (x - h * 0.08 * 0.80, y, z + h * 0.80), (x - h * 0.08 * 0.9, y, z + h * 0.9), r * 0.83 + 0.04, r * 0.81 + 0.04, seg=14)
    for s in (1, -1):
        y0 = y + s * (rc - 0.05)
        y1 = y + s * (rc + 0.06)
        m.cyl("disc", (xc, y0, zc), (xc, y1, zc), min(rc * 0.72, h * 0.3), seg=16, smooth=False)
        star_y(m, "star", xc, zc, min(rc * 0.62, h * 0.26), y + s * (rc + 0.07), y + s * (rc + 0.12))


def star_y(m, slot, xc, zc, R, y0, y1, points=7, inner=0.45):
    """A thin seven-pointed star in the XZ plane between y0 and y1 (fan from the centre)."""
    import bmesh
    from mathutils import Vector
    import math
    bm = bmesh.new()
    outline = []
    for i in range(points * 2):
        a = math.pi / 2 + i * math.pi / points
        rr = R if i % 2 == 0 else R * inner
        outline.append((xc + rr * math.cos(a), zc + rr * math.sin(a)))
    for yy in (y0, y1):
        c = bm.verts.new(Vector((xc, yy, zc)))
        ring = [bm.verts.new(Vector((px, yy, pz))) for px, pz in outline]
        for i in range(len(ring)):
            try:
                bm.faces.new((c, ring[i], ring[(i + 1) % len(ring)]))
            except ValueError:
                pass
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    m.add_bm(bm, slot, smooth=False)


def stacks(m, rnd, hull, x0, x1, max_tiers, base=0.6):
    bay, gap, row = 12.25, 0.9, 2.50
    x = x0
    while x + bay <= x1:
        half = min(hull.half(x), hull.half(x + bay)) - 0.7
        rows = int((2 * half) // row)
        z = max(hull.deck(x), hull.deck(x + bay)) + base
        if rows >= 2:
            tiers_bay = max(1, max_tiers - rnd.choice((0, 0, 0, 1, 1, 2)))
            m.box("hatch", x, x + bay, -rows * row / 2, rows * row / 2, z - base, z)
            for r in range(rows):
                y = (r - (rows - 1) / 2) * row
                t = max(1, tiers_bay - (1 if rnd.random() < 0.3 else 0) - (1 if rnd.random() < 0.1 else 0))
                spans = [(x, x + bay)] if rnd.random() < 0.65 else [(x, x + bay / 2 - 0.06), (x + bay / 2 + 0.06, x + bay)]
                for a, b in spans:
                    split = rnd.randint(1, t)
                    m.box(f"c{rnd.randint(0, 5)}", a, b, y - 1.219, y + 1.219, z, z + split * 2.59)
                    if t > split:
                        m.box(f"c{rnd.randint(0, 5)}", a, b, y - 1.219, y + 1.219, z + split * 2.59, z + t * 2.59)
        x += bay + gap


def deck_crane(m, x, y, z, jib=22.0, toward=1):
    m.cyl("crane", (x, y, z), (x, y, z + 9.0), 1.3, 1.1, seg=12)
    m.box("crane", x - 1.6, x + 1.6, y - 1.5, y + 1.5, z + 9.0, z + 12.0, bevel=0.2)
    m.cyl("crane", (x + toward * 1.2, y, z + 11.0), (x + toward * jib, y, z + 14.5), 0.45, 0.25, seg=8)


def mooring_gear(m, hull, L):
    xf = L / 2 - 0.06 * L
    zf = hull.deck(xf)
    m.cyl("dark", (xf, -1.6, zf + 0.6), (xf, 1.6, zf + 0.6), 0.6, seg=10)       # windlass
    m.cyl("mast", (xf + 0.02 * L, 0, zf), (xf + 0.02 * L, 0, zf + 7.0), 0.22, 0.1, seg=8)   # foremast


def finish(m, L, B, D, cls):
    return m.export({"length": L, "width": B, "height": D, "class": cls})


def container_large():
    L, B, D = 300.0, 48.0, 12.0
    m = Model("ship-container-large", SLOTS)
    h = Hull(m, L, B, D, bow=0.20, stern=0.08, sheer=2.5)
    rnd = random.Random(7)
    hx1 = L / 2 - 0.27 * L                         # forward accommodation island
    top = house(m, hx1 - 13, hx1, B / 2 - 3, D, 9)
    bridge(m, hx1 - 12, hx1 + 1, B / 2 + 0.5, top)
    ex = -L / 2 + 0.21 * L                         # engine casing and funnel aft
    m.box("house", ex - 14, ex, -8, 8, D, D + 14, bevel=0.2)
    funnel(m, ex - 8, D + 14, 9.0, 3.4)
    stacks(m, rnd, h, -L / 2 + 6, ex - 15, 7)
    stacks(m, rnd, h, ex + 2, hx1 - 15, 8)
    stacks(m, rnd, h, hx1 + 3, L / 2 - 0.085 * L, 6)
    mooring_gear(m, h, L)
    return finish(m, L, B, D, "ship")


def container_feeder():
    L, B, D = 150.0, 24.0, 8.0
    m = Model("ship-container-feeder", SLOTS)
    h = Hull(m, L, B, D, bow=0.22, stern=0.10, sheer=2.2)
    rnd = random.Random(11)
    hx0 = -L / 2 + 0.07 * L
    top = house(m, hx0, hx0 + 13, B / 2 - 2, D, 6)
    bridge(m, hx0 + 2, hx0 + 14, B / 2 + 0.3, top)
    funnel(m, hx0 + 2.5, top, 6.0, 2.0)
    stacks(m, rnd, h, hx0 + 16, L / 2 - 0.10 * L, 5)
    mooring_gear(m, h, L)
    return finish(m, L, B, D, "ship")


def tanker():
    L, B, D = 250.0, 44.0, 7.0
    m = Model("ship-tanker", SLOTS)
    h = Hull(m, L, B, D, bow=0.16, stern=0.09, sheer=1.5, fine=2.4)
    hx0 = -L / 2 + 0.05 * L
    top = house(m, hx0, hx0 + 22, B / 2 - 6, D, 5)
    bridge(m, hx0 + 6, hx0 + 22, B / 2 + 0.3, top)
    funnel(m, hx0 + 4, top - 2.8, 10.0, 3.2)
    x0, x1 = hx0 + 30, L / 2 - 0.12 * L
    m.box("mast", x0, x1, -1.6, 1.6, D + 1.6, D + 2.2)                                   # centreline pipe rack
    for i in range(int((x1 - x0) / 9)):
        xs = x0 + i * 9
        m.box("dark", xs, xs + 0.4, -1.8, 1.8, D, D + 1.6)
    for y in (-0.9, 0.0, 0.9):
        m.cyl("hatch", (x0, y, D + 2.5), (x1, y, D + 2.5), 0.32, seg=8)
    xm = (x0 + x1) / 2
    for dx in (-4.5, -1.5, 1.5, 4.5):                                                    # cargo manifold
        m.cyl("hatch", (xm + dx, -B / 2 + 2.5, D + 1.6), (xm + dx, B / 2 - 2.5, D + 1.6), 0.4, seg=8)
    for s in (1, -1):
        deck_crane(m, xm + 9, s * 6.0, D, jib=16.0, toward=-1)
    for i in range(6):                                                                    # tank hatches
        xt = x0 + 12 + i * (x1 - x0 - 24) / 5
        for s in (1, -1):
            m.cyl("hatch", (xt, s * B * 0.26, D), (xt, s * B * 0.26, D + 1.0), 1.4, seg=10)
    mooring_gear(m, h, L)
    return finish(m, L, B, D, "ship")


def bulk(name="ship-bulk", L=190.0, B=32.0, D=8.5, hatches=5, cranes=4):
    m = Model(name, SLOTS)
    h = Hull(m, L, B, D, bow=0.16, stern=0.09, sheer=1.6, fine=2.2)
    hx0 = -L / 2 + 0.05 * L
    hl = min(18.0, L * 0.12)
    top = house(m, hx0, hx0 + hl, B / 2 - 3, D, 5)
    bridge(m, hx0 + 3, hx0 + hl, B / 2 + 0.3, top)
    funnel(m, hx0 + 3, top - 2.8, 8.0, min(2.6, B * 0.09))
    x0, x1 = hx0 + hl + 6, L / 2 - 0.11 * L
    pitch = (x1 - x0) / hatches
    for i in range(hatches):
        a = x0 + i * pitch + pitch * 0.14
        b = x0 + (i + 1) * pitch - pitch * 0.14
        m.box("dark", a - 0.4, b + 0.4, -B * 0.31, B * 0.31, D, D + 1.2)
        m.box("hatch", a, b, -B * 0.30, B * 0.30, D + 1.2, D + 2.0, bevel=0.15)
        m.box("hatch", (a + b) / 2 - 0.15, (a + b) / 2 + 0.15, -B * 0.30, B * 0.30, D + 2.0, D + 2.25)
    for i in range(cranes):
        xc = x0 + (i + 0.5) * (x1 - x0) / cranes + pitch * 0.5 * (0 if cranes == hatches else 1) * 0
        xc = x0 + (i + 1) * pitch if cranes < hatches else x0 + (i + 0.5) * pitch
        deck_crane(m, xc, 0.0, D, jib=pitch * 0.8, toward=1 if i % 2 == 0 else -1)
    mooring_gear(m, h, L)
    return finish(m, L, B, D, "ship")


def ferry():
    L, B, D = 160.0, 25.0, 7.5
    m = Model("ship-ferry", SLOTS)
    h = Hull(m, L, B, D, bow=0.20, stern=0.06, sheer=1.2, stern_cut=0.15)
    x0, x1 = -L / 2 + 6, L / 2 - 0.20 * L
    top = house(m, x0, x1, B / 2 - 0.6, D, 4, step=1.6, deck_h=2.9)
    bridge(m, x1 - 15, x1 - 5, B / 2 + 0.4, top)
    funnel(m, -L * 0.22, top, 9.0, 3.4)
    for s in (1, -1):                                                 # lifeboats
        for i in range(4):
            xb = -L * 0.18 + i * 13
            m.box("crane", xb, xb + 9, s * (B / 2 - 0.9), s * (B / 2 + 1.4), D + 6.0, D + 8.2, bevel=0.5)
    m.box("dark", -L / 2 - 0.2, -L / 2 + 0.4, -B * 0.32, B * 0.32, 1.5, D - 0.3)   # stern ramp door
    mooring_gear(m, h, L)
    return finish(m, L, B, D, "ship")


def ferry_double():
    """Double-ended harbour ferry (Sydney Ferries Freshwater class, 70.4 x 13.06 m, English Wikipedia):
    identical wheelhouse and mast at both ends, one funnel amidships, two enclosed passenger decks with an
    open upper deck between the funnel and the wheelhouses (Commons photographs, docs/fidelity/vessel-liveries.md).
    The smaller First Fleet class (25.4 m) uses the same model scaled to its size."""
    L, B, D = 70.4, 13.06, 2.6
    m = Model("ship-ferry-double", SLOTS)
    Hull(m, L, B, D, bow=0.17, stern=0.17, sheer=0.5, n=24, fine=1.6, stern_cut=0.92)
    top = house(m, -L / 2 + 6, L / 2 - 6, B / 2 - 0.5, D, 1, deck_h=2.7)
    m.box("glass", -L / 2 + 5.95, -L / 2 + 6.05, -B / 2 + 1.0, B / 2 - 1.0, D + 1.2, D + 2.1)
    top = house(m, -L / 2 + 10, L / 2 - 10, B / 2 - 1.1, top, 1, deck_h=2.5)
    m.box("glass", -L / 2 + 9.95, -L / 2 + 10.05, -B / 2 + 1.6, B / 2 - 1.6, top - 1.3, top - 0.4)
    for s in (1, -1):
        x = s * (L / 2 - 14.5)
        m.box("house", x - 2.4, x + 2.4, -2.6, 2.6, top, top + 2.4, bevel=0.15)       # wheelhouse
        m.box("glass", x - 2.45, x + 2.45, -2.3, 2.3, top + 1.0, top + 2.0)
        m.box("glass", x - 2.0, x + 2.0, -2.65, 2.65, top + 1.0, top + 2.0)
        m.cyl("mast", (x, 0, top + 2.4), (x, 0, top + 6.5), 0.12, 0.06, seg=6)
        m.box("dark", s * (L / 2 - 7.5) - 0.2, s * (L / 2 - 7.5) + 0.2, -B / 2 + 1.4, B / 2 - 1.4, top, top + 1.0)  # rail
    funnel(m, 0.0, top, 3.6, 1.7, marks=False)
    return finish(m, L, B, D, "ship")


def tug():
    L, B, D = 30.0, 10.5, 2.4
    m = Model("ship-tug", SLOTS)
    h = Hull(m, L, B, D, bow=0.34, stern=0.22, sheer=1.6, n=22, fine=2.0, stern_cut=0.25)
    for i in range(14):                                                # tyre fenders round the bow
        x = L / 2 - 0.36 * L + i * (0.36 * L) / 13
        hb, dz = h.at(x)
        for s in (1, -1):
            m.cyl("dark", (x, s * (hb + 0.05), dz - 0.9), (x, s * (hb + 0.45), dz - 0.9), 0.55, seg=8)
    m.box("house", -3.5, 6.5, -3.4, 3.4, D, D + 2.6, bevel=0.2)
    m.box("house", 1.0, 6.0, -2.6, 2.6, D + 2.6, D + 5.2, bevel=0.2)   # wheelhouse
    m.box("glass", 5.95, 6.05, -2.3, 2.3, D + 3.6, D + 4.8)
    for s in (1, -1):
        m.box("glass", 1.4, 5.7, s * 2.57, s * 2.65, D + 3.6, D + 4.8)
        funnel(m, -1.5, D + 2.6, 3.6, 0.6, y=s * 1.8)
    m.cyl("mast", (3.0, 0, D + 5.2), (3.0, 0, D + 10.0), 0.16, 0.08, seg=6)
    m.cyl("dark", (-7.5, -1.4, D + 0.9), (-7.5, 1.4, D + 0.9), 0.9, seg=10)   # towing winch
    m.cyl("dark", (9.0, -1.0, D + 0.8), (9.0, 1.0, D + 0.8), 0.7, seg=10)
    return finish(m, L, B, D, "ship")


def fishing():
    L, B, D = 26.0, 6.8, 2.0
    m = Model("ship-fishing", SLOTS)
    Hull(m, L, B, D, bow=0.34, stern=0.15, sheer=1.9, n=22, fine=1.9)
    m.box("house", -9.5, -3.0, -2.3, 2.3, D, D + 2.5, bevel=0.15)
    m.box("house", -8.5, -4.0, -1.9, 1.9, D + 2.5, D + 4.7, bevel=0.15)
    m.box("glass", -4.05, -3.95, -1.6, 1.6, D + 3.2, D + 4.3)
    for s in (1, -1):
        m.box("glass", -8.1, -4.3, s * 1.87, s * 1.95, D + 3.2, D + 4.3)
    m.cyl("mast", (2.0, 0, D), (2.0, 0, D + 9.0), 0.18, 0.1, seg=6)
    m.cyl("mast", (2.0, 0, D + 3.0), (8.5, 0, D + 6.5), 0.12, seg=6)           # derrick boom
    m.box("hatch", 3.5, 7.0, -1.5, 1.5, D, D + 0.6)
    m.cyl("dark", (-0.8, -1.2, D + 0.6), (-0.8, 1.2, D + 0.6), 0.6, seg=8)     # net drum
    return finish(m, L, B, D, "ship")


def small_craft(name="ship-small", L=15.0, B=4.4, D=1.3):
    m = Model(name, SLOTS)
    Hull(m, L, B, D, bow=0.42, stern=0.10, sheer=0.7, n=20, fine=1.7, stern_cut=0.1)
    m.box("house", -L * 0.20, L * 0.16, -B * 0.36, B * 0.36, D, D + 1.9, bevel=0.3)
    m.box("glass", L * 0.16 - 0.03, L * 0.16 + 0.05, -B * 0.30, B * 0.30, D + 0.9, D + 1.7)
    for s in (1, -1):
        m.box("glass", -L * 0.16, L * 0.12, s * (B * 0.36 - 0.03), s * (B * 0.36 + 0.05), D + 0.9, D + 1.7)
    m.cyl("mast", (-L * 0.05, 0, D + 1.9), (-L * 0.05, 0, D + 4.2), 0.08, 0.04, seg=6)
    return finish(m, L, B, D, "ship")


def roro():
    """Ro-ro freight ferry (DFDS Seaways class): enclosed freight decks, bridge and accommodation forward,
    a few trailers on the weather deck aft, stern ramp. Belgia Seaways: 195 m x 26 m."""
    L, B, D = 195.0, 26.0, 9.0
    m = Model("ship-roro", SLOTS)
    h = Hull(m, L, B, D, bow=0.16, stern=0.05, sheer=1.4, stern_cut=0.12)
    # Slab-sided, fully enclosed freight decks (two tiers) up to the weather deck: the tall white
    # box that reads as a ro-ro from above and from the side (DFDS: white upper hull).
    hx1 = L / 2 - 0.16 * L
    fz = D + 12.0
    hb = B / 2 - 0.15
    m.box("house", -L / 2 + 1.5, hx1, -hb, hb, D - 0.2, fz)
    m.box("band", -L / 2 + 1.5, hx1, -hb - 0.05, hb + 0.05, D + 0.4, D + 1.6)                 # hull band
    for i in range(14):                                                                        # freight-deck vents
        xv = -L / 2 + 8 + i * 9.5
        if xv + 5 > hx1 - 4:
            break
        for s in (1, -1):
            m.box("dark", xv, xv + 5.0, s * (hb - 0.02), s * (hb + 0.08), D + 7.4, D + 8.6)
    m.box("hatch", -L / 2 + 2.0, hx1 - 0.5, -hb + 0.5, hb - 0.5, fz, fz + 0.3)                # grey weather deck
    # Full-width accommodation and bridge at the bow end of the box, bridge wings overhanging.
    top = house(m, hx1 - 24, hx1, hb, fz, 3, deck_h=2.8)
    bridge(m, hx1 - 10, hx1 + 0.5, B / 2 + 1.0, top)
    funnel(m, hx1 - 21, top, 6.0, 2.2, y=-B * 0.30)
    funnel(m, hx1 - 21, top, 6.0, 2.2, y=B * 0.30)
    # A few trailers on the aft half of the weather deck, in lanes
    rnd = random.Random(19)
    lanes = 6
    x = -L / 2 + 8
    while x + 13.6 < -L * 0.05:
        for i in range(lanes):
            if rnd.random() < 0.55:
                continue
            y = (i - (lanes - 1) / 2) * 3.6
            m.box("dark", x + 1.0, x + 12.6, y - 1.1, y + 1.1, fz + 0.3, fz + 1.2)
            m.box(f"c{rnd.randint(0, 5)}", x, x + 13.6, y - 1.25, y + 1.25, fz + 1.2, fz + 4.1)
        x += 14.6
    m.box("dark", -L / 2 + 0.8, -L / 2 + 1.6, -B * 0.38, B * 0.38, 1.4, fz - 1.0)            # stern ramp
    mooring_gear(m, h, L)
    return finish(m, L, B, D, "ship")


def pctc():
    """Pure car and truck carrier: a slab-sided box to the top deck, bridge at the bow end of
    the roof, funnel aft. Typical 200 m x 32 m, 30 m air draft."""
    L, B, D = 200.0, 32.0, 8.0
    m = Model("ship-pctc", SLOTS)
    h = Hull(m, L, B, D, bow=0.16, stern=0.05, sheer=0.8, stern_cut=0.1)
    hb = B / 2 - 0.1
    secs = []
    for x in (-L / 2 + 1.0, -L / 2 + 3, L / 2 - 0.16 * L, L / 2 - 0.08 * L, L / 2 - 0.035 * L):
        w = hb if x < L / 2 - 0.16 * L else hb * (1 - ((x - (L / 2 - 0.16 * L)) / (0.13 * L)) ** 2 * 0.55)
        secs.append([(x, -w, D - 0.4), (x, -w, D + 22.0), (x, w, D + 22.0), (x, w, D - 0.4)])
    m.loft("house", secs, smooth=False)
    m.box("band", -L / 2 + 1.0, L / 2 - 0.06 * L, -hb - 0.06, hb + 0.06, D + 2.0, D + 4.0)    # hull band
    m.box("deck", -L / 2 + 1.5, L / 2 - 0.05 * L, -hb + 0.4, hb - 0.4, D + 22.0, D + 22.4)
    xb = L / 2 - 0.10 * L
    bridge(m, xb - 10, xb, hb + 0.3, D + 22.0)
    funnel(m, -L / 2 + 16, D + 22.0, 5.0, 2.4)
    m.box("dark", -L / 2 + 0.6, -L / 2 + 1.1, -B * 0.25, B * 0.25, 1.0, D + 6.0)               # stern ramp
    m.box("dark", -L * 0.05, -L * 0.05 + 20, hb, hb + 0.3, 1.2, D + 4.5)                         # side ramp
    return finish(m, L, B, D, "ship")


def cruise():
    """Cruise ship: tall white superstructure of balcony decks the length of the hull, lifeboats
    along the promenade, funnel aft. Typical 300 m x 37 m."""
    L, B, D = 300.0, 37.0, 10.0
    m = Model("ship-cruise", SLOTS)
    h = Hull(m, L, B, D, bow=0.18, stern=0.04, sheer=1.0, stern_cut=0.08)
    x0, x1 = -L / 2 + 6, L / 2 - 0.13 * L
    decks = 12
    for d in range(decks):
        za = D + d * 2.9
        ins = 0.0 if d < 9 else (d - 8) * 1.5
        a, b = x0 + ins * 2 + (6 if d < 2 else 0), x1 - ins * 3 - max(0, d - 6) * 2.0
        hw = B / 2 - 0.4 - ins
        m.box("house", a, b, -hw, hw, za, za + 2.9)
        if d >= 3:                                                               # balcony glazing
            for s in (1, -1):
                m.box("balcony", a + 1.5, b - 1.5, s * (hw - 0.02), s * (hw + 0.06), za + 0.9, za + 2.2)
        else:
            m.box("glass", a + 2, b - 2, -hw - 0.05, hw + 0.05, za + 1.1, za + 1.9)
    topz = D + decks * 2.9
    bridge(m, x1 - 22, x1 - 12, B / 2 + 1.2, D + 9 * 2.9)
    for s in (1, -1):                                                            # lifeboats
        for i in range(10):
            xb = -L * 0.32 + i * 15
            m.box("crane", xb, xb + 11, s * (B / 2 - 0.2), s * (B / 2 + 1.6), D + 2 * 2.9 + 0.3, D + 2 * 2.9 + 3.0, bevel=0.6)
    funnel(m, -L * 0.30, topz, 10.0, 4.5)
    m.box("deck", -L * 0.12, L * 0.08, -B / 2 + 4, B / 2 - 4, topz, topz + 0.4)
    m.box("disc", -L * 0.05, L * 0.03, -6, 6, topz + 0.4, topz + 0.9)            # pool deck
    mooring_gear(m, h, L)
    return finish(m, L, B, D, "ship")


def barge():
    """Inland motor cargo vessel (Rhine / Elbe class Va): long low hull, hatch covers, wheelhouse
    and accommodation aft. 110 m x 11.4 m."""
    L, B, D = 110.0, 11.4, 3.2
    m = Model("ship-barge", SLOTS)
    h = Hull(m, L, B, D, bow=0.06, stern=0.05, sheer=0.6, fine=1.4, stern_cut=0.2)
    x0, x1 = -L / 2 + 14, L / 2 - 6
    m.box("hull", x0, x1, -B / 2 + 0.15, B / 2 - 0.15, D - 0.1, D + 1.0)                         # hold coaming
    n = int((x1 - x0) // 6.5)
    for i in range(n):
        a = x0 + i * (x1 - x0) / n
        b = a + (x1 - x0) / n - 0.25
        m.box("hatch", a, b, -B / 2 + 0.6, B / 2 - 0.6, D + 1.0, D + 1.6, bevel=0.1)
    m.box("house", -L / 2 + 2, -L / 2 + 12.5, -B / 2 + 0.7, B / 2 - 0.7, D, D + 2.6, bevel=0.15)
    m.box("house", -L / 2 + 7, -L / 2 + 11.5, -2.4, 2.4, D + 2.6, D + 5.2, bevel=0.15)            # wheelhouse
    m.box("glass", -L / 2 + 11.45, -L / 2 + 11.55, -2.1, 2.1, D + 3.6, D + 4.8)
    for s in (1, -1):
        m.box("glass", -L / 2 + 7.4, -L / 2 + 11.1, s * 2.37, s * 2.45, D + 3.6, D + 4.8)
    m.cyl("mast", (-L / 2 + 9.0, 0, D + 5.2), (-L / 2 + 9.0, 0, D + 7.0), 0.1, seg=6)
    m.box("mast", L / 2 - 4.5, L / 2 - 4.2, -1.2, 1.2, D, D + 2.0)                                # bow mast
    m.box("dark", -L / 2 + 13, -L / 2 + 13.4, -B / 2 + 0.5, B / 2 - 0.5, D, D + 0.6)
    return finish(m, L, B, D, "ship")


def build():
    container_large()
    container_feeder()
    tanker()
    bulk()
    bulk("ship-general-cargo", L=110.0, B=18.0, D=6.0, hatches=2, cranes=2)
    ferry()
    ferry_double()
    tug()
    fishing()
    small_craft()
    roro()
    pctc()
    cruise()
    barge()
