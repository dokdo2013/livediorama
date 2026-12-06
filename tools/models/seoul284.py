"""Map- and photo-derived landmark: Culture Station Seoul 284 (구 서울역사, 1925).

Evidence, measurements and everything still unconfirmed are listed in
docs/fidelity/seoul-station.md. Nothing here is survey-grade: the footprint is the
OpenStreetMap outline, the storey, roof and dome heights are approximations, and the
facade subdivision (window bays, dormers, porch) follows photographs only.
"""
import math
from ldm import Model

# --- mapped footprint ---------------------------------------------------------
# OSM way 759569673, tags name="문화역서울284", name:en="Culture Station Seoul 284",
# building:levels=3, tourism=museum, read from api.openstreetmap.org on 2026-12-07.
# The ring below is that outline projected onto the building's own axes and centred on
# the mean of its 24 unique vertices (126.971639, 37.555877):
#   +X = long axis, pointing north (bearing 359.6 deg)
#   +Y = left of +X, the old platform/track side (west)
#   -Y = the Seoul Station square side (east), where the entrance vestibule projects
# Metres, z = 0 at the ground. Length 138.1 m, width 27.8 m, polygon area 2,416.8 m2.
FOOTPRINT = [
    (81.69, 16.13), (-56.35, 16.14), (-56.44, 2.02), (-50.88, 0.22), (-52.04, -5.95),
    (-44.24, -6.00), (-45.30, 1.95), (-36.40, 1.89), (-36.43, -2.52), (-26.41, -2.59),
    (-26.39, 0.94), (-13.03, 0.86), (-9.71, -1.81), (-10.88, -10.63), (10.27, -11.65),
    (10.33, -1.94), (13.69, 0.68), (25.93, -0.28), (28.12, -5.59), (37.02, -5.64),
    (37.08, 3.18), (69.35, 1.21), (69.37, 4.74), (81.62, 4.66),
]

# Direction of the model's +X in the scene's (east, south) ground axes, so a renderer can
# turn the baked sprite to the mapped alignment.
AXIS_EAST = -0.006457673349044196
AXIS_SOUTH = -0.9999791490100767

# --- heights (approximations, see the fidelity note) --------------------------
# The heritage listing describes a 1 basement / 2 storey building, counted as 3 storeys from
# the track side. No published cornice, ridge or dome height was found, so these round values
# keep the storey rhythm and the dome prominence photographs show. Not measurements.
Z_PLINTH = 0.9
Z_GROUND_TOP = 6.0
Z_BAND_TOP = 6.8
Z_CORNICE_BOTTOM = 12.9
Z_CORNICE_TOP = 13.6
Z_MANSARD_MID = 16.6
Z_MANSARD_TOP = 17.6
Z_PAVILION_TOP = 19.4
Z_DRUM_TOP = 21.9
Z_DOME_APEX = 25.2
Z_LANTERN_TOP = 26.4
Z_FINIAL_TOP = 27.2

# Central risalit, and the vestibule that projects east in the mapped outline.
PAVILION_X = 11.2          # half length of the central bay (x from -11.2 to 11.2)
VESTIBULE_Y = -11.65       # mapped east face of the entrance vestibule

# The dome sits over the central hall, just behind (west of) the vestibule, inside the
# main body: photographs show it rising from the roof ridge, not from the porch.
DOME_X, DOME_Y = 0.4, 4.2
DOME_RADIUS = 6.0


def _signed_area(pts):
    a = 0.0
    for i, p in enumerate(pts):
        q = pts[(i + 1) % len(pts)]
        a += p[0] * q[1] - q[0] * p[1]
    return a / 2


def _offset(pts, d):
    """Inward miter offset of a counter-clockwise ring by d metres."""
    out = []
    n = len(pts)
    for i in range(n):
        cur = pts[i]
        prev = pts[(i - 1) % n]
        nxt = pts[(i + 1) % n]
        e1 = (cur[0] - prev[0], cur[1] - prev[1])
        e2 = (nxt[0] - cur[0], nxt[1] - cur[1])
        l1 = math.hypot(*e1) or 1.0
        l2 = math.hypot(*e2) or 1.0
        # A CCW ring's inward normal is the left normal (-ey, ex).
        n1 = (-e1[1] / l1, e1[0] / l1)
        n2 = (-e2[1] / l2, e2[0] / l2)
        bx, by = n1[0] + n2[0], n1[1] + n2[1]
        bl = math.hypot(bx, by)
        if bl < 1e-6:
            bx, by, bl = n1[0], n1[1], 1.0
        bx, by = bx / bl, by / bl
        # Half-angle correction, bounded so the sharp wing returns do not explode.
        cos_half = max(0.45, bx * n1[0] + by * n1[1])
        k = d / cos_half
        out.append((cur[0] + bx * k, cur[1] + by * k))
    return out


def _ring(pts, z):
    return [(x, y, z) for x, y in pts]


def _slab(m, slot, a, b, normal, depth, z0, z1, cap=False):
    """Thin upright slab on wall edge a->b, pushed `depth` out along normal."""
    q = [
        (a[0] + normal[0] * depth, a[1] + normal[1] * depth),
        (b[0] + normal[0] * depth, b[1] + normal[1] * depth),
        (b[0], b[1]),
        (a[0], a[1]),
    ]
    m.loft(slot, [_ring(q, z0), _ring(q, z1)], cap_start=cap, cap_end=cap)


def _bays(length, width, spacing):
    """Offsets of `width`-wide bays along an edge, clear of both corners."""
    count = max(1, int(length // spacing))
    step = length / count
    out = []
    for i in range(count):
        t0 = i * step + (step - width) / 2
        if t0 < 0.8 or t0 + width > length - 0.8:
            continue
        out.append((t0, t0 + width))
    return out


def build():
    m = Model('landmark-seoul284', [
        ('stone', '#d9d3c4', 'solid'),   # pale granite plinth, ground floor, cornices
        ('brick', '#a8503d', 'solid'),   # red brick upper storey and dormer cheeks (saturated so it reads from above)
        ('trim', '#c8c1ae', 'solid'),    # granite window surrounds and pavilion attic
        # Slate mansard. The official seoul284.org front photo shows a warm mid slate grey (sunlit slope
        # about #716d6c, steep upper band about #55595e), not blue-black. 'solid' keeps the sun/shade
        # contrast of the other walls instead of the compressed, darkened 'dark' kind.
        # The base sits one step above the photographed sunlit tone (#76716e in PR15 read as charcoal
        # in the scene next to the brick): the sprite shading averages the slopes down to about the
        # photo's sunlit luma, so the mansard reads as slate grey rather than merging with the brick.
        ('roof', '#8e8985', 'solid'),
        ('dome', '#5a8473', 'solid'),    # verdigris copper dome shell and lantern (photo impression)
        ('glass', '#2c3b46', 'glass'),   # windows and dormer glazing
    ])

    pts = list(FOOTPRINT)
    if _signed_area(pts) < 0:
        pts.reverse()

    # --- elevations: rusticated stone below, red brick above -------------------
    # 1. Plinth, only just proud of the wall line.
    m.loft('stone', [_ring(_offset(pts, -0.12), 0.0), _ring(pts, Z_PLINTH)], cap_start=False)
    # 2. Stone ground floor. The listing puts the Renaissance palace treatment on floor 1.
    m.loft('stone', [_ring(pts, Z_PLINTH), _ring(pts, Z_GROUND_TOP)], cap_start=False, cap_end=False)
    # 3. Granite string course.
    m.loft('stone', [_ring(_offset(pts, -0.18), Z_GROUND_TOP), _ring(_offset(pts, -0.18), Z_BAND_TOP)],
           cap_start=False, cap_end=False)
    # 4. Red brick storey above it.
    m.loft('brick', [_ring(pts, Z_BAND_TOP), _ring(pts, Z_CORNICE_BOTTOM)], cap_start=False, cap_end=False)
    # 5. Heavy stone cornice and parapet.
    m.loft('stone', [_ring(_offset(pts, -0.30), Z_CORNICE_BOTTOM), _ring(_offset(pts, -0.30), Z_CORNICE_TOP)],
           cap_start=False, cap_end=False)

    # --- mansard roof ---------------------------------------------------------
    m.loft('roof', [
        _ring(_offset(pts, 0.30), Z_CORNICE_TOP),
        _ring(_offset(pts, 1.70), Z_MANSARD_MID),
        _ring(_offset(pts, 2.70), Z_MANSARD_TOP),
    ], cap_start=False)

    # --- facades --------------------------------------------------------------
    n = len(pts)
    for i in range(n):
        a = pts[i]
        b = pts[(i + 1) % n]
        ex = b[0] - a[0]
        ey = b[1] - a[1]
        length = math.hypot(ex, ey)
        if length < 3.0:
            continue
        # A CCW ring's outward normal is the right normal (ey, -ex).
        nx, ny = ey / length, -ex / length
        long_face = abs(ny) > 0.5  # the two long elevations
        def at(t):
            return (a[0] + ex * t / length, a[1] + ey * t / length)
        # Ground-floor openings, tall and close set on the long elevations.
        for t0, t1 in _bays(length, 2.2 if long_face else 1.8, 3.9 if long_face else 4.4):
            _slab(m, 'glass', at(t0), at(t1), (nx, ny), 0.10, 1.35, 5.35)
        # Window surrounds, read as the pale stone dressings around brick openings.
        for t0, t1 in _bays(length, 1.5 if long_face else 1.2, 4.3 if long_face else 5.4):
            if long_face:
                _slab(m, 'trim', at(t0 - 0.18), at(t1 + 0.18), (nx, ny), 0.08, 7.6, 11.0)
            _slab(m, 'glass', at(t0), at(t1), (nx, ny), 0.12, 7.75, 10.85)
        if not long_face:
            continue
        # Dormers standing out of the mansard slope.
        for t0, t1 in _bays(length, 1.25, 5.2):
            _slab(m, 'brick', at(t0 - 0.12), at(t1 + 0.12), (nx, ny), 0.72,
                  Z_CORNICE_TOP + 0.15, Z_MANSARD_MID + 0.55, cap=True)
            _slab(m, 'glass', at(t0), at(t1), (nx, ny), 0.78,
                  Z_CORNICE_TOP + 0.55, Z_MANSARD_MID + 0.15)

    # --- central risalit, drum, dome, lantern ---------------------------------
    # The pavilion runs the full depth of the central bay, so its east face is the mapped
    # vestibule face and its roof carries the dome.
    px0, px1 = -PAVILION_X, PAVILION_X
    py_west = 16.13
    py_east = VESTIBULE_Y
    m.box('brick', px0, px1, py_east, py_west, Z_CORNICE_TOP, Z_PAVILION_TOP - 1.5)
    m.box('trim', px0 + 0.8, px1 - 0.8, py_east + 0.8, py_west - 0.8, Z_PAVILION_TOP - 1.5, Z_PAVILION_TOP)
    # Pavilion elevations: three tall windows toward the square, then an attic band.
    for t in (-4.8, 0.0, 4.8):
        _slab(m, 'glass', (t - 1.05, py_east), (t + 1.05, py_east), (0, -1), 0.06,
              Z_CORNICE_TOP + 0.7, Z_PAVILION_TOP - 1.9)
    _slab(m, 'glass', (px0 + 2.6, py_east + 0.8), (px1 - 2.6, py_east + 0.8), (0, -1), 0.06,
          Z_PAVILION_TOP - 1.2, Z_PAVILION_TOP - 0.35)

    # Drum with a glazing band, then the dome shell as a lat/long cap.
    seg = 24
    def circle(z, r, cx=DOME_X, cy=DOME_Y):
        return [(cx + r * math.cos(i * math.tau / seg), cy + r * math.sin(i * math.tau / seg), z)
                for i in range(seg)]
    m.loft('stone', [circle(Z_PAVILION_TOP, DOME_RADIUS * 0.94), circle(Z_DRUM_TOP - 1.9, DOME_RADIUS * 0.94)],
           cap_start=False, cap_end=False)
    m.loft('glass', [circle(Z_PAVILION_TOP + 0.5, DOME_RADIUS * 0.96), circle(Z_DRUM_TOP - 2.4, DOME_RADIUS * 0.96)],
           cap_start=False, cap_end=False)
    m.loft('stone', [circle(Z_DRUM_TOP - 1.9, DOME_RADIUS), circle(Z_DRUM_TOP, DOME_RADIUS)],
           cap_start=False, cap_end=False)
    ribs = 8
    dome = []
    for k in range(ribs + 1):
        t = k / ribs * (math.pi / 2)
        dome.append(circle(Z_DRUM_TOP + (Z_DOME_APEX - Z_DRUM_TOP) * math.sin(t),
                           max(DOME_RADIUS * math.cos(t), 0.01)))
    m.loft('dome', dome, cap_start=False)
    # Lantern and finial.
    m.loft('dome', [circle(Z_DOME_APEX - 0.25, 1.10), circle(Z_LANTERN_TOP - 0.15, 1.10)],
           cap_start=False, cap_end=False)
    m.loft('glass', [circle(Z_DOME_APEX + 0.3, 1.15), circle(Z_LANTERN_TOP - 0.7, 1.15)],
           cap_start=False, cap_end=False)
    m.loft('roof', [circle(Z_LANTERN_TOP - 0.15, 1.25), circle(Z_LANTERN_TOP, 0.42)])
    m.cyl('trim', (DOME_X, DOME_Y, Z_LANTERN_TOP), (DOME_X, DOME_Y, Z_FINIAL_TOP), 0.10, seg=6)

    # Two small corner turrets flank the dome on the square side (official photo shows
    # small towers beside the dome). Size and cap shape are photo-impression approximations.
    for tx in (px0 + 1.7, px1 - 1.7):
        ty = py_east + 1.7
        m.box('brick', tx - 1.5, tx + 1.5, ty - 1.5, ty + 1.5, Z_PAVILION_TOP - 1.5, Z_PAVILION_TOP + 2.2)
        m.box('trim', tx - 1.7, tx + 1.7, ty - 1.7, ty + 1.7, Z_PAVILION_TOP + 2.2, Z_PAVILION_TOP + 2.6)
        cap = []
        for k in range(5):
            t = k / 4 * (math.pi / 2)
            cap.append(circle(Z_PAVILION_TOP + 2.6 + 2.0 * math.sin(t), max(1.6 * math.cos(t), 0.01), tx, ty))
        m.loft('dome', cap, cap_start=False)

    # --- entrance porch on the square side ------------------------------------
    # Sits against the pavilion's east face, with its own roof slab and three steps.
    pz = Z_GROUND_TOP + 0.6
    m.box('stone', -6.2, 6.2, py_east, py_east + 3.4, 0.0, pz)
    for t in (-3.4, 0.0, 3.4):
        _slab(m, 'glass', (t - 1.15, py_east), (t + 1.15, py_east), (0, -1), 0.06, 0.9, 6.2)
    m.box('stone', -6.8, 6.8, py_east - 0.35, py_east + 3.4, pz, pz + 0.5)
    _slab(m, 'glass', (-4.4, py_east), (4.4, py_east), (0, -1), 0.06, pz + 0.9, pz + 3.4)
    for k in range(3):
        m.box('stone', -6.9, 6.9, py_east - 0.45 - k * 0.55, py_east + 0.4, 0.0, pz - k * 0.75)

    m.export({
        'class': 'landmark',
        'height': Z_FINIAL_TOP,
        'sources': ['https://www.seoul284.org/cms/content/view/253',
                    'https://www.seoul284.org/space/menu/256'],
        'worldAxis': [round(AXIS_EAST, 6), round(AXIS_SOUTH, 6)],
        'footprintAreaM2': round(abs(_signed_area(pts)), 1),
    })
