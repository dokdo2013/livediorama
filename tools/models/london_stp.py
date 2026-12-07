"""Map- and photo-derived landmarks of the St Pancras / King's Cross scene (london-st-pancras).

  landmark-ldn-stp-shed        St Pancras: Barlow train shed (1868) and the 2007 flat-roofed extension
  landmark-ldn-midland-grand   St Pancras Renaissance Hotel (former Midland Grand Hotel, 1873)
  landmark-ldn-kings-cross     King's Cross: Cubitt's twin-vault station (1852) and the 2012 western concourse

Evidence, measurements and every estimate are listed in docs/fidelity/london-st-pancras.md.
Footprints are the OpenStreetMap outlines from the committed scene map, projected with
`python3 tools/models/footprint.py london-st-pancras "<name>" --axis-deg <bearing>`:
origin = mean of the outline's unique vertices, +X = the bearing, +Y = left of +X, metres, z = 0 street.
Only the published figures quoted below are measurements; every other height is an estimate.
"""
import math
import bmesh
from ldm import Model

# ----------------------------------------------------------------------------------------------
# St Pancras train shed
# OSM "St Pancras International Station" (train_station, height=30.5), axis along the tracks.
# ----------------------------------------------------------------------------------------------
SHED_ANCHOR = (-0.1262844, 51.5313033)
SHED_BEARING = 335.0
SHED_AXIS_EAST = -0.4226182617406992
SHED_AXIS_SOUTH = -0.90630778703665
SHED_FOOTPRINT = [
    (63.43, -71.18), (294.66, -70.50), (292.84, 38.85), (57.83, 35.35), (57.35, 26.40),
    (52.44, 26.40), (55.26, 40.37), (-3.51, 48.67), (-53.20, 52.74), (-53.68, 43.80),
    (-85.05, 42.38), (-88.17, 27.79), (-150.91, 24.95), (-149.45, -48.32), (-152.06, -48.63),
    (-152.25, -56.95), (-49.36, -57.55), (63.82, -54.55),
]
# Wikipedia "St Pancras railway station" (read 2026-12-07): 689 ft (210 m) long, 240 ft (73.2 m)
# wide, 100 ft (30.5 m) high at the apex above the tracks; ribs every 29 ft 4 in (8.94 m), a 24-rib
# roof; the shed floor is elevated about 5 m above the street (undercroft below).
BARLOW_X0, BARLOW_X1 = -152.0, 58.0          # south end at the hotel, north end at the extension
BARLOW_Y0, BARLOW_Y1 = -57.0, 16.2           # east and west walls: the 73.2 m span over platforms 5-10
DECK_Z = 5.0
BARLOW_APEX = DECK_Z + 30.5
RIB_SPACING = 8.94
# The 2007 extension (flat roof, platforms 1-4 and 11-13). Roof height is a photo estimate.
EXT_X0 = 58.0
EXT_ROOF_Z = 17.0
# The range west of the shed (Midland Road side) inside the same outline: low brick range (estimate).
WEST_RANGE_Z = 14.0

# ----------------------------------------------------------------------------------------------
# Midland Grand Hotel. OSM "St Pancras Renaissance London Hotel", same axis as the shed.
# ----------------------------------------------------------------------------------------------
HOTEL_ANCHOR = (-0.1258608, 51.5298196)
HOTEL_AXIS_EAST = SHED_AXIS_EAST
HOTEL_AXIS_SOUTH = SHED_AXIS_SOUTH
HOTEL_FOOTPRINT = [
    (6.86, -17.01), (72.91, -14.96), (75.86, 20.34), (43.97, 28.34), (38.90, 25.35),
    (38.44, 21.74), (34.54, 21.27), (37.04, 29.28), (-29.19, 47.93), (-40.90, 46.52),
    (-41.06, 43.54), (-46.27, 42.91), (-44.90, 30.04), (-38.68, 30.20), (-38.84, 27.22),
    (-25.11, 27.69), (-14.31, 21.89), (-8.42, 16.09), (-7.21, 0.24), (-12.92, -38.36),
    (-11.86, -104.57), (0.28, -104.88), (1.02, -100.64), (9.84, -100.17),
]
# Wikipedia "St Pancras Renaissance London Hotel" (Midland Grand Hotel): clock tower 76 m (249 ft);
# built with four floors below roof level. Eaves, ridge and the west tower are estimates.
HOTEL_EAVES = 24.0
HOTEL_RIDGE = 33.0
CLOCK_TOWER_TOP = 76.0
WEST_TOWER_TOP = 58.0

# ----------------------------------------------------------------------------------------------
# King's Cross. OSM "London King's Cross Railway Station", axis along the tracks (bearing 2).
# ----------------------------------------------------------------------------------------------
KX_ANCHOR = (-0.1239308, 51.5318336)
KX_AXIS_EAST = 0.03489949670250097
KX_AXIS_SOUTH = -0.9993908270190958
KX_FOOTPRINT = [
    (-97.41, 2.78), (-92.98, 3.63), (-93.54, -12.33), (-100.24, -11.87), (-101.23, -79.12),
    (-94.55, -78.89), (-95.25, -90.69), (150.95, -91.79), (151.60, -78.60), (156.05, -78.45),
    (155.33, -25.81), (153.78, -13.39), (149.33, -13.55), (154.14, 8.10), (31.65, 39.16),
    (18.83, 55.34), (9.69, 61.95), (-1.65, 67.79), (-19.65, 72.71), (-45.21, 71.12),
    (-64.95, 62.12), (-60.28, 56.04), (-79.75, 39.43), (-88.96, 16.24), (-95.71, 18.08),
]
# Wikipedia "King's Cross railway station": two great arched train sheds with a brick south front
# reflecting the arches; 112 ft (34 m) clock tower; 2012 semi-circular western concourse, radius
# 54 m, over 2,000 triangular roof panels, half of them glass. Vault spans below are measured from
# the OSM platform layout; vault and facade heights are estimates.
KX_SOUTH = -94.0
KX_NORTH = 150.0
KX_EAST_SHED = (-84.0, -52.0)     # y range, platforms 0-4
KX_WEST_SHED = (-50.0, -18.0)     # y range, platforms 5-8
KX_VAULT_TOP = 22.0
KX_VAULT_SPRING = 9.0
KX_FRONT_TOP = 21.0
KX_CLOCK_TOP = 34.0
# Western concourse: the mapped outer arc fits a circle of radius about 69.6 m centred at (-28, 3.5)
# (the published 54 m radius is of the roof structure; the mapped outline also takes in the
# perimeter canopy). The roof rises toward the funnel column at the centre (heights estimated).
CONC_CX, CONC_CY = -28.0, 3.5
CONC_EDGE_Z = 7.0
CONC_TOP_Z = 19.0


# ---- helpers -----------------------------------------------------------------------------------
def _ring(pts, z):
    return [(x, y, z) for x, y in pts]


def _prism(m, slot, pts, z0, z1, cap_top=True):
    """Upright prism on a CCW ring (walls + optional top cap)."""
    m.loft(slot, [_ring(pts, z0), _ring(pts, z1)], cap_start=False, cap_end=cap_top, smooth=False)


def _ccw(pts):
    a = sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(pts, pts[1:] + pts[:1]))
    return pts if a > 0 else list(reversed(pts))


def _slab(m, slot, a, b, normal, depth, z0, z1):
    q = [(a[0] + normal[0] * depth, a[1] + normal[1] * depth),
         (b[0] + normal[0] * depth, b[1] + normal[1] * depth), (b[0], b[1]), (a[0], a[1])]
    m.loft(slot, [_ring(q, z0), _ring(q, z1)], cap_start=False, cap_end=False, smooth=False)


def _poly(m, slot, *corners):
    """One flat face (triangle or quad) from (x, y, z) corners."""
    bm = bmesh.new()
    bm.faces.new([bm.verts.new(c) for c in corners])
    m.add_bm(bm, slot, smooth=False)


def _quad(m, slot, a, b, c, d):
    _poly(m, slot, a, b, c, d)


def _pyramid(m, slot, ring, z0, apex):
    """Pyramid roof from a ring at z0 to one apex point (no doubled apex vertices)."""
    bm = bmesh.new()
    top = bm.verts.new(apex)
    base = [bm.verts.new((x, y, z0)) for x, y in ring]
    for i in range(len(base)):
        bm.faces.new((base[i], base[(i + 1) % len(base)], top))
    m.add_bm(bm, slot, smooth=False)


def pointed_profile(half, rise, n, centre_shift=12.0):
    """Two-centred (pointed) arch: list of (offset from the centre line, height) from one springing
    to the apex. Each arc passes the springing and the apex; its centre sits `centre_shift` past
    the centre line and below the springing, which gives the gentle point of the Barlow roof."""
    d = centre_shift
    k = ((half + d) ** 2 - d * d - rise * rise) / (2 * rise)   # centre depth below the springing
    r = math.hypot(half + d, k)
    a0 = math.atan2(k, -half - d)          # angle of the springing seen from the centre (d, -k)
    a1 = math.atan2(rise + k, -d)
    out = []
    for i in range(n + 1):
        t = a0 + (a1 - a0) * i / n
        out.append((d + r * math.cos(t), -k + r * math.sin(t)))
    return out  # starts at (-half, 0), ends at (0, rise)


# ---- St Pancras shed ---------------------------------------------------------------------------
def build_shed():
    m = Model('landmark-ldn-stp-shed', [
        ('brick', '#8e4a3c', 'solid'),     # Midland red brick side walls
        ('slate', '#7a838a', 'solid'),     # slated lower slopes of the roof
        ('glass', '#a9c3cf', 'clear'),     # roof glazing: translucent so the trains below show
        ('rib', '#8fb8cf', 'solid'),       # Barlow's sky-blue painted ribs (photographs)
        ('screen', '#5e7f8f', 'glass'),    # glazed north gable screen
        ('ext', '#d4d6d3', 'solid'),       # 2007 extension roof framing, light grey steel
        ('extglass', '#b9cbd3', 'clear'),  # extension rooflights
        ('stone', '#cdbfa6', 'solid'),     # stone dressings
    ])
    half = (BARLOW_Y1 - BARLOW_Y0) / 2
    yc = (BARLOW_Y0 + BARLOW_Y1) / 2
    rise = BARLOW_APEX - DECK_Z
    prof = pointed_profile(half, rise, 9)
    # full cross-section from east springing over the apex to the west springing
    left = [(yc + o, DECK_Z + z) for o, z in prof]                 # o from -half .. 0
    right = [(yc - o, DECK_Z + z) for o, z in reversed(prof)][1:]
    section = left + right                                         # 19 points

    # Roof skin by bands: slate low on each side, glass over the broad middle of each slope,
    # a narrow slate ridge. Glazing share is a photo estimate (about 60 % of the arc length).
    def band(slot, i0, i1, x0=BARLOW_X0, x1=BARLOW_X1, lift=0.0):
        pts = section[i0:i1 + 1]
        a = [(x0, y, z + lift) for y, z in pts]
        b = [(x1, y, z + lift) for y, z in pts]
        m.loft(slot, [a, b], cap_start=False, cap_end=False, smooth=False, close=False)
    n = len(section) - 1   # 18 segments, apex at index 9
    band('slate', 0, 3)
    band('glass', 3, 8)
    band('slate', 8, 10)
    band('glass', 10, 15)
    band('slate', 15, n)

    # Ribs: 24 at 8.94 m centres, standing proud of the skin so they read through the glazing.
    count = int((BARLOW_X1 - BARLOW_X0) // RIB_SPACING) + 1
    x = BARLOW_X0 + ((BARLOW_X1 - BARLOW_X0) - (count - 1) * RIB_SPACING) / 2
    for _ in range(count):
        a = [(x - 0.55, y, z + 0.35) for y, z in section]
        b = [(x + 0.55, y, z + 0.35) for y, z in section]
        m.loft('rib', [a, b], cap_start=False, cap_end=False, smooth=False, close=False)
        x += RIB_SPACING

    # Side walls: undercroft and platform-level brick walls along both long sides (height estimate).
    for y in (BARLOW_Y0, BARLOW_Y1):
        m.box('brick', BARLOW_X0, BARLOW_X1, y - 1.2 if y < 0 else y, y if y < 0 else y + 1.2, 0.0, DECK_Z + 6.0)
        m.box('stone', BARLOW_X0, BARLOW_X1, y - 1.4 if y < 0 else y - 0.2, y + 0.2 if y < 0 else y + 1.4,
              DECK_Z + 6.0, DECK_Z + 6.6)
    # North gable: glazed screen under the arch, with a stone sill.
    gable = [(BARLOW_X1, y, z) for y, z in section]
    base = [(BARLOW_X1, y, DECK_Z + 6.6) for y, _ in section]
    m.loft('screen', [base, gable], cap_start=False, cap_end=False, smooth=False, close=False)

    # West range (Midland Road side) inside the outline: low brick block with a slate cap.
    west = _ccw([(-150.91, 24.95), (-88.17, 27.79), (-85.05, 42.38), (-53.68, 43.80), (-53.20, 52.74),
                 (-3.51, 48.67), (52.44, 40.0), (52.44, BARLOW_Y1 + 1.2), (-150.9, BARLOW_Y1 + 1.2)])
    _prism(m, 'brick', west, 0.0, WEST_RANGE_Z, cap_top=False)
    m.loft('slate', [_ring(west, WEST_RANGE_Z)], cap_start=True, cap_end=False, smooth=False)

    # 2007 extension: flat roof on light steel framing, transverse rooflight strips (photo estimate:
    # alternating opaque framing and glazed strips), over platforms 1-4 and 11-13.
    ext = _ccw([(EXT_X0, -71.0), (294.66, -70.50), (292.84, 38.85), (EXT_X0, 35.35)])
    _prism(m, 'ext', ext, DECK_Z + 3.0, EXT_ROOF_Z - 0.6, cap_top=False)
    strip = 18.0
    x0 = EXT_X0
    i = 0
    while x0 < 294.0:
        x1 = min(x0 + strip, 294.0)
        slot = 'ext' if i % 2 == 0 else 'extglass'
        y_lo, y_hi = -70.8, 38.0
        _quad(m, slot, (x0, y_lo, EXT_ROOF_Z), (x1, y_lo, EXT_ROOF_Z), (x1, y_hi, EXT_ROOF_Z), (x0, y_hi, EXT_ROOF_Z))
        x0 = x1
        i += 1
    # Thin framing beams across the glazed strips so the roof still reads as a roof.
    for xb in range(int(EXT_X0) + 9, 294, 18):
        m.box('ext', xb - 0.6, xb + 0.6, -70.8, 38.0, EXT_ROOF_Z, EXT_ROOF_Z + 0.5)
    m.box('ext', EXT_X0, 294.0, -21.0, -19.0, EXT_ROOF_Z, EXT_ROOF_Z + 0.5)
    return m


# ---- Midland Grand Hotel -----------------------------------------------------------------------
def _offset(pts, d):
    out = []
    n = len(pts)
    for i in range(n):
        cur, prev, nxt = pts[i], pts[i - 1], pts[(i + 1) % n]
        e1 = (cur[0] - prev[0], cur[1] - prev[1])
        e2 = (nxt[0] - cur[0], nxt[1] - cur[1])
        l1 = math.hypot(*e1) or 1.0
        l2 = math.hypot(*e2) or 1.0
        n1 = (-e1[1] / l1, e1[0] / l1)
        n2 = (-e2[1] / l2, e2[0] / l2)
        bx, by = n1[0] + n2[0], n1[1] + n2[1]
        bl = math.hypot(bx, by) or 1.0
        bx, by = bx / bl, by / bl
        cos_half = max(0.5, bx * n1[0] + by * n1[1])
        out.append((cur[0] + bx * d / cos_half, cur[1] + by * d / cos_half))
    return out


def _simplify(pts, min_edge):
    """Drop vertices that start an edge shorter than min_edge (keeps the ring's overall shape)."""
    out = list(pts)
    changed = True
    while changed and len(out) > 4:
        changed = False
        for i in range(len(out)):
            a, b = out[i], out[(i + 1) % len(out)]
            if math.hypot(b[0] - a[0], b[1] - a[1]) < min_edge:
                del out[(i + 1) % len(out)]
                changed = True
                break
    return out


def build_hotel():
    m = Model('landmark-ldn-midland-grand', [
        ('brick', '#a24b39', 'solid'),     # Gripper's Nottingham red brick
        ('stone', '#d7c9ae', 'solid'),     # Ancaster stone bands and dressings
        ('slate', '#78818a', 'solid'),     # Westmorland green-grey slate roof
        ('glass', '#3d4b55', 'glass'),     # windows (glow at night)
        ('spire', '#4f575c', 'solid'),     # lead / slate spire caps
        ('clock', '#efe9d8', 'light'),     # clock faces
    ])
    ring = _ccw(list(HOTEL_FOOTPRINT))
    # Walls: brick with a stone plinth and stone string courses.
    _prism(m, 'stone', ring, 0.0, 1.6, cap_top=False)
    _prism(m, 'brick', ring, 1.6, HOTEL_EAVES - 1.0, cap_top=False)
    _prism(m, 'stone', ring, HOTEL_EAVES - 1.0, HOTEL_EAVES, cap_top=False)
    # Steep slate roof: lofted from the eaves ring to an inset ring at the ridge height.
    # The roof is lofted on the outline with its small notches (< 6 m edges) dropped, so the inward
    # offset to the ridge ring cannot fold over itself at the stair and light-well returns.
    roof_ring = _simplify(ring, 6.0)
    m.loft('slate', [_ring(roof_ring, HOTEL_EAVES - 0.05)], cap_start=True, cap_end=False, smooth=False)
    inner = _offset(roof_ring, 4.5)
    m.loft('slate', [_ring(roof_ring, HOTEL_EAVES), _ring(inner, HOTEL_RIDGE)], cap_start=False, cap_end=True,
           smooth=False)

    # Window bays on every long edge: tall Gothic windows on two storey bands (photo rhythm, about
    # one bay every 4.2 m).
    n = len(ring)
    for i in range(n):
        a, b = ring[i], ring[(i + 1) % n]
        ex, ey = b[0] - a[0], b[1] - a[1]
        L = math.hypot(ex, ey)
        if L < 8:
            continue
        nx, ny = ey / L, -ex / L
        bays = int(L // 4.2)
        step = L / bays
        for k in range(bays):
            t0 = k * step + step * 0.28
            t1 = k * step + step * 0.72
            p0 = (a[0] + ex * t0 / L, a[1] + ey * t0 / L)
            p1 = (a[0] + ex * t1 / L, a[1] + ey * t1 / L)
            for z0, z1 in ((3.0, 9.6), (11.6, 20.8)):
                q0 = (p0[0] + nx * 0.08, p0[1] + ny * 0.08)
                q1 = (p1[0] + nx * 0.08, p1[1] + ny * 0.08)
                _quad(m, 'glass', (q0[0], q0[1], z0), (q1[0], q1[1], z0), (q1[0], q1[1], z1), (q0[0], q0[1], z1))
        # Dormers in the slate roof above the long elevations.
        if L > 20:
            for k in range(1, bays, 2):
                t = k * step + step / 2
                c = (a[0] + ex * t / L - nx * 1.6, a[1] + ey * t / L - ny * 1.6)
                d = (ex / L * 1.3, ey / L * 1.3)
                q = [(c[0] - d[0], c[1] - d[1]), (c[0] + d[0], c[1] + d[1]),
                     (c[0] + d[0] - nx * 2.4, c[1] + d[1] - ny * 2.4), (c[0] - d[0] - nx * 2.4, c[1] - d[1] - ny * 2.4)]
                m.loft('brick', [_ring(q, HOTEL_EAVES), _ring(q, HOTEL_EAVES + 3.6)], cap_start=False,
                       cap_end=False, smooth=False)
                _pyramid(m, 'spire', q, HOTEL_EAVES + 3.6, (c[0] - nx * 1.2, c[1] - ny * 1.2, HOTEL_EAVES + 6.0))

    def tower(cx, cy, w, top, body_top, clock):
        h = w / 2
        sq = [(cx - h, cy - h), (cx + h, cy - h), (cx + h, cy + h), (cx - h, cy + h)]
        _prism(m, 'brick', sq, 0.0, body_top, cap_top=False)
        _prism(m, 'stone', [(x + (0.3 if x > cx else -0.3), y + (0.3 if y > cy else -0.3)) for x, y in sq],
               body_top, body_top + 1.2, cap_top=False)
        for z in (HOTEL_EAVES + 2.0, HOTEL_EAVES + 9.0):
            for (ax, ay), (bx, by), nrm in (((cx - h, cy - h * 0.4), (cx - h, cy + h * 0.4), (-1, 0)),
                                            ((cx + h, cy + h * 0.4), (cx + h, cy - h * 0.4), (1, 0)),
                                            ((cx - h * 0.4, cy + h), (cx + h * 0.4, cy + h), (0, 1)),
                                            ((cx + h * 0.4, cy - h), (cx - h * 0.4, cy - h), (0, -1))):
                _slab(m, 'glass', (ax, ay), (bx, by), nrm, 0.08, z, z + 4.5)
        if clock:
            zc = body_top - 4.0
            for nrm in ((-1, 0), (1, 0), (0, 1), (0, -1)):
                fx, fy = cx + nrm[0] * (h + 0.1), cy + nrm[1] * (h + 0.1)
                m.cyl('clock', (fx, fy, zc), (fx + nrm[0] * 0.25, fy + nrm[1] * 0.25, zc), 2.4, seg=12, smooth=False)
        # Steep pyramidal spire with four corner pinnacles.
        _pyramid(m, 'spire', sq, body_top + 1.2, (cx, cy, top))
        for x, y in sq:
            m.cyl('stone', (x, y, body_top + 1.2), (x, y, body_top + 6.0), 0.7, 0.05, seg=4, smooth=False)

    # Clock tower at the east end on Euston Road (OSM east tip), west tower at the Midland Road end.
    tower(-5.8, -97.5, 9.0, CLOCK_TOWER_TOP, CLOCK_TOWER_TOP - 34.0, True)
    tower(-36.0, 38.0, 10.0, WEST_TOWER_TOP, WEST_TOWER_TOP - 16.0, False)
    # Spirelets and gabled bays along the Euston Road front. The real frontage reads as a near-
    # continuous rhythm of gabled bays with a spirelet between them (Wikimedia "St Pancras
    # Renaissance London Hotel" front elevation, read 2026-12-07: five tall gables across the 150 m
    # front, spirelets on the piers); the model had only three, 26 m apart, so at overview zoom the
    # roof read as one flat slab (2026-12-07 review of the 4/10 station score).
    for y in (-88.0, -66.0, -44.0, -22.0, 0.0):
        tower(-10.0, y, 4.2, HOTEL_RIDGE + 10.5, HOTEL_EAVES + 3.6, False)
    # Gable faces between the spirelets: a triangular slope rising over the eaves line, which is what
    # makes the Gothic frontage legible from above rather than only at street level.
    # Brick, not slate: a slate gable matched the roof behind it and read as a dormer instead of a
    # gable wall (2026-12-07 review of this change). The real front is red brick with stone trim, and
    # the face stands upright in the wall plane at the front edge of the range.
    for y in (-77.0, -55.0, -33.0, -11.0):
        y0, y1 = y - 6.6, y + 6.6
        # The front face of the range sits at the westernmost notch of the outline (x = -12.6).
        bottom = [(-12.6, y0, HOTEL_EAVES - 0.4), (-12.6, y1, HOTEL_EAVES - 0.4)]
        ridge = [(-12.6, y, HOTEL_RIDGE + 6.2)]
        # The gable is a vertical wall panel, not a lofted slope: lofting a triangle from two base
        # points to one apex gives it a normal tilted toward the sky, so it caught the light like a
        # roof face and read as a brighter pennant on the wall (2026-12-07 review: 'the gable faces
        # are #b5452f where the wall below is #7a2e25'). A thin prism in the wall plane shades with
        # the facade instead.
        # A triangular prism lying in the wall plane: two thin faces at x = -12.7 and -12.1, so the
        # front face points west like the facade and shades with it, while the outline stays a gable.
        # The gable wall sits just proud of the facade, so its front face is a vertical plane exactly
        # parallel to the wall and shades in the same tone. A lofted triangle recalculates its normals
        # and picked up sky light, which made it a brighter red pennant than the wall (review of this
        # change: gable #b5452f against wall #7a2e25 at 7 -> 6.5).
        m.loft('brick', [
            [(-12.55, y0, HOTEL_EAVES - 0.4), (-12.55, y1, HOTEL_EAVES - 0.4), (-12.55, y, HOTEL_RIDGE + 5.6)],
            [(-12.25, y0, HOTEL_EAVES - 0.4), (-12.25, y1, HOTEL_EAVES - 0.4), (-12.25, y, HOTEL_RIDGE + 5.6)],
        ], cap_start=False, cap_end=False, smooth=False, close=True)
        # A cross-ridge running back into the roof from each apex. Without it the triangle read as a
        # pennant lying on the roof slope rather than a gable with a roof behind it (same review).
        apex = ridge[0]
        back = [(apex[0] + 5.4, y, HOTEL_RIDGE + 1.8)]
        m.loft('slate', [[apex, back[0], (apex[0], apex[1], HOTEL_RIDGE + 1.8)]],
               cap_start=False, cap_end=True, smooth=False)
        # Stone coping along the two slopes: the real front has an Ancaster stone edge on every gable.
        for sx in (y0, y1):
            m.loft('stone', [[(-12.7, sx, HOTEL_EAVES - 0.4), (-12.7, y, HOTEL_RIDGE + 6.2)]],
                   cap_start=False, cap_end=False, smooth=False, close=False)
    return m


# ---- King's Cross ------------------------------------------------------------------------------
def build_kings_cross():
    m = Model('landmark-ldn-kings-cross', [
        ('brick', '#c8ab78', 'solid'),     # yellow London stock brick
        ('roof', '#6d7377', 'solid'),      # slated vault slopes
        ('glass', '#b6ccd6', 'clear'),     # restored vault glazing
        ('rib', '#e4e2dc', 'solid'),       # white diagrid / arched ribs
        ('panel', '#f1f0ec', 'solid'),     # solid diagrid roof panels
        ('cglass', '#93b2c2', 'clear'),    # concourse glass panels
        ('window', '#4a5a63', 'glass'),    # arched windows of the south front
        ('clock', '#efe9d8', 'light'),
        ('stone', '#d9cdb4', 'solid'),
    ])
    # Ranges along the east side and the Western Range between the sheds and the concourse.
    m.box('brick', KX_SOUTH + 2, KX_NORTH, -91.0, KX_EAST_SHED[0], 0.0, 13.0)
    m.box('roof', KX_SOUTH + 2, KX_NORTH, -91.4, KX_EAST_SHED[0] + 0.4, 13.0, 13.6)
    m.box('brick', KX_SOUTH + 2, KX_NORTH - 2, KX_WEST_SHED[1], 2.8, 0.0, 15.0)
    m.box('roof', KX_SOUTH + 2, KX_NORTH - 2, KX_WEST_SHED[1] - 0.4, 3.2, 15.0, 15.6)
    m.box('brick', KX_SOUTH + 2, KX_NORTH, KX_EAST_SHED[1], KX_WEST_SHED[0], 0.0, KX_VAULT_SPRING + 0.8)

    # Two semicircular vaults with a glazed band either side of the crown.
    for y0, y1 in (KX_EAST_SHED, KX_WEST_SHED):
        r = (y1 - y0) / 2
        yc = (y0 + y1) / 2
        rz = KX_VAULT_TOP - KX_VAULT_SPRING
        sec = [(yc - r * math.cos(math.pi * i / 12), KX_VAULT_SPRING + rz * math.sin(math.pi * i / 12))
               for i in range(13)]
        for slot, i0, i1 in (('roof', 0, 3), ('glass', 3, 9), ('roof', 9, 12)):
            pts = sec[i0:i1 + 1]
            a = [(KX_SOUTH + 3.0, y, z) for y, z in pts]
            b = [(KX_NORTH, y, z) for y, z in pts]
            m.loft(slot, [a, b], cap_start=False, cap_end=False, smooth=False, close=False)
        for x in range(int(KX_SOUTH) + 12, int(KX_NORTH), 16):
            a = [(x - 0.4, y, z + 0.25) for y, z in sec]
            b = [(x + 0.4, y, z + 0.25) for y, z in sec]
            m.loft('rib', [a, b], cap_start=False, cap_end=False, smooth=False, close=False)
        # Glazed north gable.
        m.loft('window', [[(KX_NORTH, y, KX_VAULT_SPRING) for y, _ in sec], [(KX_NORTH, y, z) for y, z in sec]],
               cap_start=False, cap_end=False, smooth=False, close=False)
        # South front: brick screen with the great lunette window echoing the vault behind.
        m.box('brick', KX_SOUTH, KX_SOUTH + 6.0, y0, y1, 0.0, KX_FRONT_TOP)
        # Brick piers framing each great arch (photographs: plain buttress piers at either side).
        for yp in (y0, y1 - 3.0):
            m.box('brick', KX_SOUTH - 1.2, KX_SOUTH + 6.0, yp, yp + 3.0, 0.0, KX_FRONT_TOP + 1.2)
        lun = [(KX_SOUTH - 0.1, yc - r * 0.82 * math.cos(math.pi * i / 10),
                6.0 + (KX_FRONT_TOP - 9.5) * math.sin(math.pi * i / 10)) for i in range(11)]
        base = [(KX_SOUTH - 0.1, y, 6.0) for _, y, _ in lun]
        m.loft('window', [base, lun], cap_start=False, cap_end=False, smooth=False, close=False)
    # Central clock tower over the arcade wall (34 m).
    yc = (KX_EAST_SHED[1] + KX_WEST_SHED[0]) / 2
    m.box('brick', KX_SOUTH - 1.6, KX_SOUTH + 6.4, yc - 4.0, yc + 4.0, 0.0, KX_CLOCK_TOP - 6.0)
    m.box('stone', KX_SOUTH - 1.9, KX_SOUTH + 6.7, yc - 4.3, yc + 4.3, KX_CLOCK_TOP - 6.0, KX_CLOCK_TOP - 5.2)
    m.box('brick', KX_SOUTH - 0.4, KX_SOUTH + 4.4, yc - 2.6, yc + 2.6, KX_CLOCK_TOP - 5.2, KX_CLOCK_TOP - 1.4)
    m.cyl('stone', (KX_SOUTH + 2.0, yc, KX_CLOCK_TOP - 1.4), (KX_SOUTH + 2.0, yc, KX_CLOCK_TOP), 2.0, 0.2, seg=8,
          smooth=False)
    m.cyl('clock', (KX_SOUTH - 1.7, yc, KX_CLOCK_TOP - 9.5), (KX_SOUTH - 2.0, yc, KX_CLOCK_TOP - 9.5), 2.6, seg=12,
          smooth=False)

    # Western concourse: a fan of the mapped outer outline about the centre, rising to the funnel.
    outer = [(31.65, 39.16), (18.83, 55.34), (9.69, 61.95), (-1.65, 67.79), (-19.65, 72.71),
             (-45.21, 71.12), (-64.95, 62.12), (-79.75, 39.43), (-88.96, 16.24)]
    # resample the outline as an arc sequence from the north-east end to the south end
    ang = [math.atan2(y - CONC_CY, x - CONC_CX) for x, y in outer]
    a0, a1 = 0.0, math.pi   # from the north end of the west wall round to its south end
    sectors = 16
    rings = 5

    def radius_at(a):
        # interpolate the mapped radius along the outline (clamped at its ends)
        pts = sorted(zip(ang, outer))
        rs = [(t, math.hypot(x - CONC_CX, y - CONC_CY)) for t, (x, y) in pts]
        if a <= rs[0][0]:
            return rs[0][1]
        for (t0, r0), (t1, r1) in zip(rs, rs[1:]):
            if a <= t1:
                return r0 + (r1 - r0) * (a - t0) / (t1 - t0)
        return rs[-1][1]

    grid = []
    for j in range(rings + 1):
        f = j / rings
        row = []
        for i in range(sectors + 1):
            a = a0 + (a1 - a0) * i / sectors
            R = radius_at(a) - 0.8
            r = R * f
            x = CONC_CX + r * math.cos(a)
            y = max(3.2, CONC_CY + r * math.sin(a))
            z = CONC_TOP_Z - (CONC_TOP_Z - CONC_EDGE_Z) * f ** 1.6
            row.append((x, y, z))
        grid.append(row)
    for j in range(rings):
        for i in range(sectors):
            p00, p01 = grid[j][i], grid[j][i + 1]
            p10, p11 = grid[j + 1][i], grid[j + 1][i + 1]
            # Diagrid: triangular panels, alternately solid white and glass (half of them glass).
            # Checkered cells, half glass (the published share), so the diamond grid reads.
            s1 = 'panel' if (i + j) % 2 == 0 else 'cglass'
            s2 = s1
            if j == 0:
                _poly(m, s1, p00, p10, p11)  # the centre row meets at the funnel
                continue
            _poly(m, s1, p00, p10, p01)
            _poly(m, s2, p10, p11, p01)
    # Rib lines over the panel edges (both diagonal families) so the diagrid reads from above.
    for j in range(rings):
        for i in range(sectors):
            for p, q in ((grid[j][i + 1], grid[j + 1][i]), (grid[j][i], grid[j + 1][i + 1])):
                dx, dy = q[0] - p[0], q[1] - p[1]
                L = math.hypot(dx, dy) or 1.0
                ox, oy = -dy / L * 0.35, dx / L * 0.35
                _quad(m, 'rib', (p[0] - ox, p[1] - oy, p[2] + 0.2), (q[0] - ox, q[1] - oy, q[2] + 0.2),
                      (q[0] + ox, q[1] + oy, q[2] + 0.2), (p[0] + ox, p[1] + oy, p[2] + 0.2))
    # Perimeter: low glazed wall under the roof edge.
    edge = grid[rings]
    m.loft('cglass', [[(x, y, 0.0) for x, y, _ in edge], [(x, y, z) for x, y, z in edge]],
           cap_start=False, cap_end=False, smooth=False, close=False)
    # Funnel column at the centre.
    # Funnel column under the roof's high point (stops just under the roof, never through it).
    m.cyl('rib', (CONC_CX, CONC_CY + 6.0, 0.0), (CONC_CX, CONC_CY + 6.0, CONC_TOP_Z - 0.6), 1.2, 5.0, seg=10, smooth=False)
    return m


PLACEMENTS = {
    'landmark-ldn-stp-shed': (SHED_ANCHOR, SHED_AXIS_EAST, SHED_AXIS_SOUTH, BARLOW_APEX),
    'landmark-ldn-midland-grand': (HOTEL_ANCHOR, HOTEL_AXIS_EAST, HOTEL_AXIS_SOUTH, CLOCK_TOWER_TOP),
    'landmark-ldn-kings-cross': (KX_ANCHOR, KX_AXIS_EAST, KX_AXIS_SOUTH, KX_CLOCK_TOP),
}


def build():
    for fn in (build_shed, build_hotel, build_kings_cross):
        fn().export()
