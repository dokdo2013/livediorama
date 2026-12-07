"""Busan Port International Passenger Terminal (부산항 국제여객터미널, opened 2015): one long white
volume under a silver wave roof that peaks in a louvred prow at the north-east end, dips to a long
trough over the middle and rolls over the south-west end, cut by flowing glass openings.

Sources and approximation limits: docs/fidelity/busan-north-port.md.

Mapped / published: footprint OSM way 368597686 (building=yes, amenity=ferry_terminal, level=-1,5);
the press at completion (Newsis 2015-01-16, Ajunews 2015-08-24): 1 basement + 5 storeys above ground,
about 93,000 m2, the form "a whale swimming and the dynamism of waves".
Read from the Commons photographs (Category:Busan International Passenger Terminal), positions as a
fraction f of the length from the north-east end:
- roof: silver standing-seam metal (#BCC2C7) with a white fascia, highest at the prow tip (f 0.10),
  concave fall to about 0.64 of the prow height at f 0.5, nearly level toward the south-west and a rounded roll-over (f 0.96-1.0) down to 0.48 at the south-west end face; the
  north-east third slopes down toward the sea;
- prow: a forward-leaning dark louvre lattice (#6B747D) with white frame lines, from the top of a low
  north-east block (0.6 of the height, f 0-0.15) up to the tip; the block has horizontal window bands;
- land (north-west) side: white "barcode" fins and dark glass (#2F4D57) from the ground to the low block
  top at f 0.02-0.30, a lens-shaped teal glass wall (#4D7C86) from a point at f 0.30 to a rounded end at
  f 0.80 (top about 24 m), a white band sweeping up from the drop-off deck toward the south-west with ground glass below,
  blue name lettering (#1F50A8) at f 0.35-0.45, a slogan at f 0.82-0.97;
- south-west end: a three-storey glass box under a white canopy slab and a clerestory strip;
- sea (south-east) side: an upper glass band under the roof edge from the prow to f 0.95 with a white
  tongue inside it at f 0.58-0.74,
  a white ribbon sweeping from the quay at f 0.55 up to the south-west end, a white name panel with
  strip windows and the blue name at f 0.25-0.47, framed by a white band rising from the quay
  at f 0.47, and open parking floors at f 0.75-1.0.
Heights are scaled from the photographs against the 284 m mapped length (about +-20 %).

Axes: +X along the building toward the north-east end (bearing 37 deg), +Y to the left of +X (the
land / north-west side), +Z up, z = 0 on the quay. The origin is the centre of the footprint's
extent in these axes; the runtime record is "bpt-intl-passenger-terminal" in
src/renderer/diorama/harbor-landmarks.ts.
"""
import math
import bmesh
from mathutils import Vector
from ldm import Model

NAME = 'landmark-busan-passenger-terminal'
ANCHOR = (129.049029, 35.1174991)
BEARING = 37.0
# Scene projection (busan-north-port bbox centre latitude), so the model matches the runtime ring.
LAT0 = (35.068 + 35.128) / 2

# OSM way 368597686, in way order (closing node dropped).
LONLAT = [
    (129.0496174, 35.1186912), (129.0496464, 35.1187042), (129.0496837, 35.1186926),
    (129.0499272, 35.1184592), (129.0501212, 35.1182886), (129.0501755, 35.118202),
    (129.0497811, 35.1177602), (129.0496921, 35.1176604), (129.0485049, 35.1163302),
    (129.0484411, 35.1162951), (129.0483687, 35.1163091), (129.0481685, 35.1164933),
    (129.0479065, 35.1167295), (129.0478823, 35.1167673), (129.0478577, 35.1168233),
    (129.0482172, 35.1172176), (129.0491528, 35.1181928),
]


def to_model(lon, lat):
    r, d = 6378137.0, math.pi / 180
    east = (lon - ANCHOR[0]) * r * d * math.cos(LAT0 * d)
    north = (lat - ANCHOR[1]) * r * d
    b = BEARING * d
    ax = (math.sin(b), math.cos(b))       # +X in (east, north)
    ac = (-math.cos(b), math.sin(b))      # +Y (left of +X)
    return (east * ax[0] + north * ax[1], east * ac[0] + north * ac[1])


FOOT = [to_model(*p) for p in LONLAT]
X0 = min(p[0] for p in FOOT)
X1 = max(p[0] for p in FOOT)
LEN = X1 - X0
YMAX = 40.0

PROW_H = 46.0      # roof at the north-east prow (photo scale)
# Roof line along the building: (fraction from the north-east end, fraction of PROW_H). The prow
# tip sits at f 0.10 over the low north-east block; read from the land-side photographs.
ROOF = [(0.10, 1.00), (0.14, 0.965), (0.22, 0.86), (0.32, 0.75), (0.40, 0.69), (0.50, 0.645),
        (0.60, 0.635), (0.70, 0.64), (0.80, 0.645), (0.90, 0.655), (1.0, 0.655)]
TWIST = 4.0        # the north-east third falls toward the sea side by up to this much
ROLL_R = 11.5      # length of the roof rolling over the south-west end (f 0.96-1.0)
EAVE = 2.0         # roof edge below the roof line (rounded long edges)
CROWN = 0.9        # roof centre above the roof line (slightly convex across)
ROLL_END = 22.0 + EAVE   # the roof edge meets the south-west end face at 0.48 of the prow height
BLOCK_TOP = 27.6   # low north-east block (0.6 of the prow height)
TIP_F = 0.10       # prow tip (the low block runs from the north-east end to here)
BASE_F = 0.122     # foot of the forward-leaning louvre face on the low block


def inside(x, y, poly):
    c = False
    n = len(poly)
    for i in range(n):
        (ax, ay), (bx, by) = poly[i], poly[(i + 1) % n]
        if (ay > y) != (by > y) and x < ax + (bx - ax) * (y - ay) / (by - ay):
            c = not c
    return c


def ends(y, ring=None):
    """South-west and north-east end lines of a ring at offset y (inside |y| <= 30 the line meets
    only the two ends; beyond it the end lines are extended)."""
    ring = ring or FOOT
    if -30.0 <= y <= 30.0:
        return x_range(ring, y)
    yc, yi = (30.0, 20.0) if y > 0 else (-30.0, -20.0)
    a, b = x_range(ring, yc), x_range(ring, yi)
    k = (y - yc) / (yc - yi)
    return (a[0] + (a[0] - b[0]) * k, a[1] + (a[1] - b[1]) * k)


def frac(x, y=0.0):
    """Fraction of the length from the north-east end."""
    sw, ne = ends(y)
    return (ne - x) / (ne - sw)


def at_f(f, y, ring=None):
    sw, ne = ends(y, ring)
    return ne - f * (ne - sw)


def side_limits(f, ring):
    """Offsets of the two long sides of a ring along the line of constant fraction f."""
    def edge(sign):
        a, b = 0.0, 46.0 * sign
        for _ in range(28):
            c = (a + b) / 2
            if inside(at_f(f, c, ring), c, ring):
                a = c
            else:
                b = c
        return a
    return edge(-1), edge(1)


def section(f, ring, ys_frac):
    lo, hi = side_limits(f, ring)
    out = []
    for k in ys_frac:
        y = lo + (hi - lo) * k if not isinstance(k, tuple) else (lo + k[1] if k[0] == 0 else hi - k[1])
        out.append((at_f(f, y, ring), y))
    return out


# ---- polygon helpers ------------------------------------------------------------------------
def signed_area(poly):
    return 0.5 * sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(poly, poly[1:] + poly[:1]))


def inset(poly, d):
    """Offset a simple polygon inward by d (miter joins)."""
    s = 1.0 if signed_area(poly) > 0 else -1.0
    n = len(poly)
    out = []
    for i in range(n):
        p0, p1, p2 = poly[i - 1], poly[i], poly[(i + 1) % n]

        def nrm(a, b):
            dx, dy = b[0] - a[0], b[1] - a[1]
            L = math.hypot(dx, dy) or 1.0
            return (-dy / L * s, dx / L * s)
        n0, n1 = nrm(p0, p1), nrm(p1, p2)
        bx, by = n0[0] + n1[0], n0[1] + n1[1]
        bl = math.hypot(bx, by) or 1.0
        bx, by = bx / bl, by / bl
        cosh = max(0.35, bx * n1[0] + by * n1[1])
        out.append((p1[0] + bx * d / cosh, p1[1] + by * d / cosh))
    return out


def y_range(poly, x):
    ys = []
    n = len(poly)
    for i in range(n):
        (ax, ay), (bx, by) = poly[i], poly[(i + 1) % n]
        if (ax - x) * (bx - x) <= 0 and ax != bx:
            ys.append(ay + (by - ay) * (x - ax) / (bx - ax))
    if len(ys) < 2:
        return None
    return min(ys), max(ys)


def x_range(poly, y):
    xs = []
    n = len(poly)
    for i in range(n):
        (ax, ay), (bx, by) = poly[i], poly[(i + 1) % n]
        if (ay - y) * (by - y) <= 0 and ay != by:
            xs.append(ax + (bx - ax) * (y - ay) / (by - ay))
    if len(xs) < 2:
        return None
    return min(xs), max(xs)


def hash01(i):
    v = math.sin(i * 12.9898 + 4.1414) * 43758.5453
    return v - math.floor(v)


# ---- roof line ------------------------------------------------------------------------------
def _pchip():
    xs = [k[0] for k in ROOF]
    ys = [k[1] * PROW_H for k in ROOF]
    h = [xs[i + 1] - xs[i] for i in range(len(xs) - 1)]
    dl = [(ys[i + 1] - ys[i]) / h[i] for i in range(len(h))]
    m = [dl[0]] + [0.0] * (len(xs) - 2) + [dl[-1]]
    for i in range(1, len(xs) - 1):
        if dl[i - 1] * dl[i] > 0:
            w1, w2 = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
            m[i] = (w1 + w2) / (w1 / dl[i - 1] + w2 / dl[i])

    def f(t):
        t = min(max(t, 0.0), 1.0)
        for i in range(len(h)):
            if t <= xs[i + 1] or i == len(h) - 1:
                u = (t - xs[i]) / h[i]
                h00, h10 = 2 * u ** 3 - 3 * u ** 2 + 1, u ** 3 - 2 * u ** 2 + u
                h01, h11 = -2 * u ** 3 + 3 * u ** 2, u ** 3 - u ** 2
                return h00 * ys[i] + h10 * h[i] * m[i] + h01 * ys[i + 1] + h11 * h[i] * m[i + 1]
    return f


PROFILE = _pchip()


def roof_z(x, y):
    sw, ne = ends(y)
    t = (ne - x) / (ne - sw)
    z = PROFILE(t)
    sea = min(1.0, max(0.0, (YMAX - y) / (2 * YMAX)))
    z -= TWIST * max(0.0, 1.0 - t / 0.35) * sea
    d = x - sw
    if d < ROLL_R:
        k = max(0.0, d / ROLL_R)
        z = ROLL_END + (z - ROLL_END) * math.sqrt(max(0.0, 1 - (1 - k) ** 2))
    return z


def wall_top(x, y):
    return roof_z(x, y) - EAVE


def soffit(x, y):
    return roof_z(x, y) - EAVE - 0.6


def slant_z(x, y):
    """Forward-leaning louvre face: the low block top at BASE_F up to the roof underside at TIP_F."""
    f = frac(x, y)
    if f >= BASE_F:
        return BLOCK_TOP
    k = min(1.0, (BASE_F - f) / (BASE_F - TIP_F))
    return BLOCK_TOP + k * (soffit(x, y) - BLOCK_TOP)


def stations(x0, x1, step):
    n = max(2, int(math.ceil((x1 - x0) / step)))
    return [x0 + (x1 - x0) * i / n for i in range(n + 1)]


# ---- mesh helpers ---------------------------------------------------------------------------
def quads(m, slot, faces):
    """faces: list of (pts, outward) with outward a 3-vector; winding is fixed per face."""
    if not faces:
        return
    bm = bmesh.new()
    for pts, outward in faces:
        a, b, c = Vector(pts[0]), Vector(pts[1]), Vector(pts[2])
        n = (b - a).cross(c - b)
        if n.length < 1e-9 and len(pts) > 3:
            n = (c - b).cross(Vector(pts[3]) - c)
        if n.dot(Vector(outward)) < 0:
            pts = list(reversed(pts))
        try:
            bm.faces.new([bm.verts.new(Vector(p)) for p in pts])
        except ValueError:
            pass
    m.add_bm(bm, slot)


def ring_band(m, slot, ring, keep, zlo, zhi, step=4.0, min_h=0.15):
    """Vertical band on the ring's edges where keep(x, y, nx, ny) holds; z limits are functions."""
    faces = []
    s = 1.0 if signed_area(ring) > 0 else -1.0
    n = len(ring)
    for i in range(n):
        a, b = ring[i], ring[(i + 1) % n]
        L = math.hypot(b[0] - a[0], b[1] - a[1])
        if L < 1e-3:
            continue
        nx, ny = (b[1] - a[1]) / L * s, -(b[0] - a[0]) / L * s   # outward
        k = max(1, int(math.ceil(L / step)))
        for j in range(k):
            p = (a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k)
            q = (a[0] + (b[0] - a[0]) * (j + 1) / k, a[1] + (b[1] - a[1]) * (j + 1) / k)
            mid = ((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)
            if not keep(mid[0], mid[1], nx, ny):
                continue
            pl, ph = zlo(*p), zhi(*p)
            ql, qh = zlo(*q), zhi(*q)
            if ph - pl < min_h and qh - ql < min_h:
                continue
            ph, qh = max(ph, pl), max(qh, ql)
            faces.append(([(p[0], p[1], pl), (q[0], q[1], ql), (q[0], q[1], qh), (p[0], p[1], ph)], (nx, ny, 0)))
    quads(m, slot, faces)


def roof_fracs():
    fs = stations(TIP_F + 0.001, 0.22, 0.012) + stations(0.22, 0.90, 0.032)[1:] + stations(0.90, 0.998, 0.007)[1:]
    return fs


def roof_shell(m, slot, ring):
    """One continuous silver skin from the prow tip to the south-west roll-over: slices of constant
    fraction with rounded long edges and a slight crown."""
    secs = []
    for f in roof_fracs():
        (xa, y0), (xb, ya), (xm, ym), (xc, yb), (xd, y1) = section(f, ring, [0.0, (0, 1.8), 0.5, (1, 1.8), 1.0])
        crown = CROWN * min(1.0, (y1 - y0) / 60)
        top = [(xa, y0, roof_z(xa, y0) - EAVE), (xb, ya, roof_z(xb, ya) - 0.45), (xm, ym, roof_z(xm, ym) + crown),
               (xc, yb, roof_z(xc, yb) - 0.45), (xd, y1, roof_z(xd, y1) - EAVE)]
        bot = [(xd, y1, soffit(xd, y1)), (xa, y0, soffit(xa, y0))]
        secs.append(top + bot)
    m.loft(slot, secs, smooth=False)


def flat_block(m, slot, ring, f0, f1, z):
    secs = []
    for f in stations(f0, f1, 0.01):
        (xa, y0), (xd, y1) = section(f, ring, [0.0, 1.0])
        secs.append([(xa, y0, z - 0.4), (xd, y1, z - 0.4), (xd, y1, z), (xa, y0, z)])
    m.loft(slot, secs, smooth=False)


# ---- building -------------------------------------------------------------------------------
def building(name):
    m = Model(name, [
        ('skin', '#e4e6e2', 'solid'),
        ('roof', '#bcc2c7', 'solid'),
        ('glass', '#4d7c86', 'glass'),
        ('glassDark', '#2f4d57', 'glass'),
        ('fin', '#f0f1ee', 'solid'),
        ('louvre', '#9aa3aa', 'solid'),
        ('opening', '#3a4148', 'dark'),
        ('sign', '#1f50a8', 'solid'),
    ])
    WALL = inset(FOOT, 0.9)
    FAC = inset(FOOT, 0.7)       # glass on the wall
    FIN = inset(FOOT, 0.55)      # fins and bands in front of the glass
    ROOFR = inset(FOOT, 0.6)     # roof edge flush with the bands

    F = frac
    land = lambda nx, ny: ny > 0.75
    sea = lambda nx, ny: ny < -0.75
    sw_end = lambda nx, ny: nx < -0.6
    ne_end = lambda nx, ny: nx > 0.6
    on = lambda side, f0, f1: (lambda x, y, nx, ny: side(nx, ny) and f0 <= F(x, y) <= f1)
    const = lambda z: (lambda x, y: z)

    # Walls: the hall up to the roof edge, the low north-east block up to its flat top.
    ring_band(m, 'skin', WALL, lambda x, y, nx, ny: True, const(0.0),
              lambda x, y: wall_top(x, y) if F(x, y) >= BASE_F else BLOCK_TOP, step=6.0)
    roof_shell(m, 'roof', ROOFR)
    flat_block(m, 'roof', WALL, 0.002, BASE_F + 0.004, BLOCK_TOP)
    # White fascia under the roof edge along both long sides.
    ring_band(m, 'fin', FIN, lambda x, y, nx, ny: (land(nx, ny) or sea(nx, ny)) and BASE_F <= F(x, y) <= 0.96,
              lambda x, y: wall_top(x, y) - 2.2, lambda x, y: wall_top(x, y) - 0.1, step=8.0)

    # ---- north-east prow: a forward-leaning louvre face over the low block, side triangles ----
    ring_band(m, 'louvre', FIN, lambda x, y, nx, ny: (land(nx, ny) or sea(nx, ny)) and TIP_F <= F(x, y) <= BASE_F + 0.01,
              slant_z, lambda x, y: wall_top(x, y) - 0.2, step=3.0)
    lo = max(side_limits(TIP_F, FIN)[0], side_limits(BASE_F, FIN)[0])
    hi = min(side_limits(TIP_F, FIN)[1], side_limits(BASE_F, FIN)[1])
    face, strips = [], []
    ys = stations(lo, hi, 8.0)
    for ya, yb in zip(ys, ys[1:]):
        pa0, pb0 = (at_f(BASE_F, ya, FIN), ya), (at_f(BASE_F, yb, FIN), yb)
        pa1, pb1 = (at_f(TIP_F, ya, FIN), ya), (at_f(TIP_F, yb, FIN), yb)
        face.append(([(*pa0, BLOCK_TOP), (*pb0, BLOCK_TOP), (*pb1, soffit(*pb1)), (*pa1, soffit(*pa1))], (1, 0, 0.6)))
        for k in (0.36, 0.7):
            def pt(p0, p1, kk):
                return (p0[0] + (p1[0] - p0[0]) * kk + 0.25, p0[1], BLOCK_TOP + (soffit(*p1) - BLOCK_TOP) * kk)
            strips.append(([pt(pa0, pa1, k), pt(pb0, pb1, k), pt(pb0, pb1, k + 0.05), pt(pa0, pa1, k + 0.05)], (1, 0, 0.6)))
    for y in ys[1:-1]:
        p0, p1 = (at_f(BASE_F, y, FIN), y), (at_f(TIP_F, y, FIN), y)
        a0 = (p0[0] + 0.3, y - 0.3, BLOCK_TOP)
        b0 = (p0[0] + 0.3, y + 0.3, BLOCK_TOP)
        a1 = (p1[0] + 0.3, y - 0.3, soffit(*p1))
        b1 = (p1[0] + 0.3, y + 0.3, soffit(*p1))
        strips.append(([a0, b0, b1, a1], (1, 0, 0.6)))
    quads(m, 'louvre', face)
    quads(m, 'fin', strips)
    ring_band(m, 'fin', FIN, lambda x, y, nx, ny: F(x, y) < BASE_F + 0.01 and (land(nx, ny) or sea(nx, ny) or ne_end(nx, ny)),
              const(BLOCK_TOP - 1.0), const(BLOCK_TOP), step=8.0)
    # Horizontal window bands of the low block.
    for zf in (4.0, 10.2, 16.4, 22.4):
        ring_band(m, 'glassDark', FAC, lambda x, y, nx, ny: F(x, y) < TIP_F and (ne_end(nx, ny) or sea(nx, ny)),
                  const(zf), const(zf + 2.4), step=8.0)

    # ---- land (north-west) facade ----
    # Drop-off deck: white edge, ground-floor glass below it.
    ring_band(m, 'glass', FAC, on(land, 0.30, 0.97), const(1.2), const(6.4), step=40.0)
    ring_band(m, 'fin', FIN, on(land, 0.30, 0.62), const(7.0), const(8.1), step=40.0)
    # "Barcode": white fins alternating with dark glass from the ground to the low block top.
    bx1 = X1 - 0.02 * LEN
    bx0 = X1 - 0.30 * LEN
    ring_band(m, 'glassDark', FAC, lambda x, y, nx, ny: land(nx, ny) and bx0 < x < bx1,
              const(0.6), const(BLOCK_TOP - 1.0), step=8.0)
    fins = []
    x = bx1 - 0.3
    i = 0
    while x > bx0 + 1.0:
        w = 1.5 + 1.6 * hash01(i)
        r, r2 = y_range(FIN, x), y_range(FIN, x - w)
        if r and r2:
            fins.append(([(x, r[1], 0.4), (x - w, r2[1], 0.4), (x - w, r2[1], BLOCK_TOP),
                          (x, r[1], BLOCK_TOP)], (0, 1, 0)))
        x -= w + 2.6 + 2.2 * hash01(i + 7)
        i += 1
    quads(m, 'fin', fins)

    # White band sweeping up from the deck edge toward the south-west end, ground glass below it.
    def band_lo(x, y):
        f = min(max(F(x, y), 0.62), 0.985)
        return 7.0 + (15.2 - 7.0) * (f - 0.62) / (0.985 - 0.62)
    ring_band(m, 'fin', FIN, on(land, 0.62, 0.985), band_lo, lambda x, y: band_lo(x, y) + 2.3, step=4.0)
    ring_band(m, 'glass', FAC, on(land, 0.62, 0.97), const(6.4), lambda x, y: band_lo(x, y) - 0.2, step=4.0)

    # Lens-shaped glass wall: a point near the deck at f 0.30, top 24 m at f 0.57, rounded end at f 0.80.
    def lens_lo(x, y):
        f = F(x, y)
        return 8.6 if f < 0.62 else max(8.6, band_lo(x, y) + 2.6)

    def lens_hi(x, y):
        f = F(x, y)
        lo = lens_lo(x, y)
        if f <= 0.30 or f >= 0.80:
            return lo
        if f < 0.57:
            return lo + (0.52 * PROW_H - lo) * math.sin(math.pi / 2 * (f - 0.30) / 0.27) ** 0.8
        top = 0.52 * PROW_H - 2.0 * min(1.0, (f - 0.57) / 0.17)
        if f > 0.75:
            return lo + (top - lo) * math.sqrt(max(0.0, 1 - ((f - 0.75) / 0.05) ** 2))
        return top
    ring_band(m, 'glass', FAC, on(land, 0.30, 0.80), lens_lo, lens_hi, step=4.0)
    bands = []
    for zf in (14.0, 19.6):
        for xa in stations(X1 - 0.80 * LEN, X1 - 0.30 * LEN, 6.0)[:-1]:
            xb = xa + 0.50 * LEN / math.ceil(0.50 * LEN / 6.0)
            ra, rb = y_range(FIN, xa), y_range(FIN, xb)
            if not (ra and rb):
                continue
            if min(lens_hi(xa, ra[1]), lens_hi(xb, rb[1])) < zf + 0.9 or max(lens_lo(xa, ra[1]), lens_lo(xb, rb[1])) > zf - 0.5:
                continue
            bands.append(([(xa, ra[1], zf), (xb, rb[1], zf), (xb, rb[1], zf + 0.45), (xa, ra[1], zf + 0.45)], (0, 1, 0)))
    quads(m, 'fin', bands)
    # Blue lettering: the name over the lens, the slogan toward the south-west end (3 m tall).
    ring_band(m, 'sign', FIN, on(land, 0.35, 0.45), const(23.8), const(26.8), step=40.0)
    ring_band(m, 'sign', FIN, on(land, 0.82, 0.97), const(25.0), const(27.4), step=40.0)

    # ---- south-west end: glass box, white canopy slab, clerestory glass under the roll-over ----
    ring_band(m, 'glass', FAC, lambda x, y, nx, ny: sw_end(nx, ny), const(1.2), const(17.6), step=5.0)
    ring_band(m, 'fin', FIN, lambda x, y, nx, ny: sw_end(nx, ny), const(17.6), const(19.4), step=10.0)
    ring_band(m, 'glass', FAC, lambda x, y, nx, ny: sw_end(nx, ny), const(19.8),
              lambda x, y: wall_top(x, y) - 0.4, step=5.0)

    # ---- sea (south-east) facade ----
    ring_band(m, 'glass', FAC, on(sea, TIP_F, 0.55), const(1.4), const(7.2), step=40.0)
    ring_band(m, 'fin', FIN, on(sea, TIP_F, 0.25), const(7.6), const(8.4), step=40.0)
    ring_band(m, 'glassDark', FAC, on(sea, TIP_F, 0.25), const(12.0), const(14.2), step=40.0)
    # Upper glass band swelling into an eye at f 0.55-0.72.
    def up_lo(x, y):
        f = F(x, y)
        base = 0.45 * PROW_H
        if f > 0.55:
            s = min(1.0, (f - 0.55) / 0.17)
            base -= 4.5 * math.sin(math.pi * s) ** 0.7
        return base

    def up_hi(x, y):
        f = F(x, y)
        top = min(0.65 * PROW_H, wall_top(x, y) - 2.6)
        if f > 0.55:
            s = min(1.0, (f - 0.55) / 0.17)
            return up_lo(x, y) + (top - up_lo(x, y)) * math.sin(math.pi * s) ** 0.5 if s < 1 else up_lo(x, y)
        return top
    ring_band(m, 'glass', FAC, on(sea, TIP_F, 0.58), up_lo, up_hi, step=4.0)
    # Past f 0.58 the band runs on under the fascia to the south-west end, with a white tongue
    # (rounded toward the south-west) inside it at f 0.58-0.74.
    ring_band(m, 'glass', FAC, on(sea, 0.58, 0.95), lambda x, y: wall_top(x, y) - 7.0,
              lambda x, y: wall_top(x, y) - 2.3, step=4.0)

    def tongue(x, y, sign):
        s = min(max((F(x, y) - 0.58) / 0.16, 0.0), 1.0)
        g = math.sin(math.pi * s ** 0.7) ** 0.6 if 0 < s < 1 else 0.0
        return wall_top(x, y) - 4.65 + sign * 1.9 * g
    ring_band(m, 'fin', FIN, on(sea, 0.58, 0.74), lambda x, y: tongue(x, y, -1), lambda x, y: tongue(x, y, 1), step=3.0)
    # Rounded white name panel (f 0.25-0.47) with strip windows and the blue name, framed below by
    # a white band rising from the quay at f 0.47 to 12 m at f 0.25.
    for zf in (9.4, 12.9):
        ring_band(m, 'glassDark', FAC, on(sea, 0.30, 0.45), const(zf), const(zf + 1.0), step=40.0)
    ring_band(m, 'sign', FIN, on(sea, 0.31, 0.44), const(15.6), const(18.4), step=40.0)

    def counter(x, y):
        f = min(max(F(x, y), 0.25), 0.47)
        return 12.0 * (0.47 - f) / 0.22
    ring_band(m, 'fin', FIN, on(sea, 0.25, 0.47), counter, lambda x, y: counter(x, y) + 3.0, step=4.0)
    # White ribbon from the quay at f 0.55 up to the south-west end, glass below, parking at f 0.75-1.
    def rib(x, y):
        f = min(max(F(x, y), 0.55), 0.98)
        return 0.55 * PROW_H * (f - 0.55) / 0.43
    ring_band(m, 'fin', FIN, on(sea, 0.55, 0.985), rib, lambda x, y: rib(x, y) + 3.7, step=4.0)
    ring_band(m, 'glass', FAC, on(sea, 0.55, 0.985),
              lambda x, y: 11.8 if F(x, y) > 0.75 else 1.2, lambda x, y: min(19.0, rib(x, y) - 0.2), step=4.0)
    for z0 in (0.4, 4.2, 8.0):
        ring_band(m, 'opening', FAC, on(sea, 0.75, 0.99), const(z0), const(z0 + 3.0), step=70.0)
    cols = []
    for f in (0.78, 0.82, 0.86, 0.90, 0.94):
        x = X1 - f * LEN
        r, r2 = y_range(FIN, x), y_range(FIN, x - 0.9)
        if r and r2:
            cols.append(([(x, r[0], 0.0), (x - 0.9, r2[0], 0.0), (x - 0.9, r2[0], 11.4), (x, r[0], 11.4)], (0, -1, 0)))
    quads(m, 'fin', cols)
    return m


def build():
    m = building(NAME)
    m.export({
        'class': 'landmark',
        'height': PROW_H,
        'sources': [
            'https://www.openstreetmap.org/way/368597686',
            'https://commons.wikimedia.org/wiki/Category:Busan_International_Passenger_Terminal',
            'https://www.newsis.com/view/?id=NISX20150116_0013418399',
            'https://www.ajunews.com/view/20150824125518937',
        ],
    })
