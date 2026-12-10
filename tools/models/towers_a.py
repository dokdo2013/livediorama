"""Photo-derived ATC towers for Dubai (DXB), London Heathrow (LHR) and Tokyo Haneda (HND).

Evidence and approximation limits: docs/fidelity/airport-towers-dxb-lhr-hnd.md.
Model axes: +X east, +Y north, +Z up, metres, origin on the ground at the OSM tower position.
Shapes were read from Wikimedia Commons / Flickr CC photographs by an image reviewer; plan sizes
and bearings were then measured on Esri z19 satellite tiles. Heights are published figures;
band heights are photo fractions of those heights, not construction drawings.
"""
import math
from ldm import Model


# Light cladding (LHR/HND shaft, HND rings and podium, DXB ribs) uses the flat 'dark' kind as GRU
# does: the shared 'solid' light floors faces turned from the sun at 0.50, so near-white shafts
# read charcoal in the preview (final review: HND shaft mid/dark grey, DXB ribs dark).
def build():
    build_lhr_tower()
    build_hnd_tower()
    build_dxb_tower()


def _ring(z, r, n, ry=None, rot=0.0):
    ry = r if ry is None else ry
    return [(r * math.cos(rot + i * math.tau / n), ry * math.sin(rot + i * math.tau / n), z) for i in range(n)]


def _polar(z, n, rfun, rot=0.0):
    return [(rfun(rot + i * math.tau / n) * math.cos(rot + i * math.tau / n),
             rfun(rot + i * math.tau / n) * math.sin(rot + i * math.tau / n), z) for i in range(n)]


def _bearing(deg):
    """Compass bearing (0 = north, clockwise) -> model angle (0 = +X east, counter-clockwise)."""
    return math.radians(90.0 - deg)


def _band(m, slot, z0, z1, r, n, out=1.006):
    """Thin skin band (seams, louvres, window strips) just proud of a ring surface."""
    m.loft(slot, [_ring(z0, r * out, n), _ring(z1, r * out, n)], cap_start=False, cap_end=False, smooth=False)


def _rod(m, slot, a, b, rad, seg=4):
    """Thin open strut (no end caps): 2 * seg triangles."""
    m.cyl(slot, a, b, rad, seg=seg, caps=False, smooth=False)


def _mullions(m, slot, z0, r0, z1, r1, n, rad=0.09, rot=0.0):
    for i in range(n):
        a = rot + i * math.tau / n
        _rod(m, slot, (r0 * math.cos(a), r0 * math.sin(a), z0), (r1 * math.cos(a), r1 * math.sin(a), z1), rad, seg=3)


def _slab(m, slot, pts, z0, z1, bottom=False):
    m.loft(slot, [[(x, y, z0) for x, y in pts], [(x, y, z1) for x, y in pts]], cap_start=bottom, smooth=False)


def _fit_height(m, h):
    """The published heights are taken as the overall top including masts (the shared table rule:
    baked mesh top == table height). Scale z so the highest vertex lands exactly on h."""
    top = max(v.co.z for bm, _, _ in m.parts for v in bm.verts)
    for bm, _, _ in m.parts:
        for v in bm.verts:
            v.co.z *= h / top


def _oriented(bearing):
    a = _bearing(bearing)
    ux, uy = math.cos(a), math.sin(a)
    return ux, uy, -uy, ux


# ---- London Heathrow ---------------------------------------------------------------------------
# NATS tower (Richard Rogers Partnership), in service April 2007. 87 m (285 ft) overall
# (Wikipedia "Heathrow Terminal 5" / "History of Heathrow Airport"; OSM node 12886892988
# height=86.87). Photo reading (Commons, 8 photos): white ringed shaft, grey three-armed steel
# collar from which three pairs of cables run to ground anchors, an orange-red drum, a dark
# balcony disc and an outward-flaring teal cab, in a ~16 m teal-glass podium on pilotis.
# Satellite (0.093 m/px): roof 17.7 m, shaft ~4.5 m, rounded-triangle podium ~37 x 35 m with a
# point to the south, anchors at bearings ~314 (32 m), ~52 (34 m) and ~173 (20-25 m).
LHR_H = 87.0
LHR_ARMS = ((314.0, 32.0), (52.0, 34.0), (176.0, 30.0))


def build_lhr_tower():
    m = Model('landmark-lhr-tower', [
        ('shaft', '#e8eaec', 'dark'), ('seam', '#9aa2a8', 'dark'),
        ('steel', '#c9cdd1', 'solid'), ('drum', '#e04a2f', 'solid'),
        ('deck', '#7d848b', 'dark'), ('glass', '#24504e', 'glass'),
        ('glass2', '#2e6e6a', 'glass'), ('frame', '#b8bec2', 'dark'),
        ('roof', '#9da3a8', 'solid'), ('slab', '#e8eaeb', 'solid'),
        ('podium', '#3e9c8c', 'glass'), ('band', '#2b5d57', 'glass'),
        ('pilotis', '#3b4045', 'dark'), ('cable', '#8e959a', 'dark'),
        ('anchor', '#b9b6ae', 'solid'), ('plant', '#8a8f94', 'dark'), ('port', '#2a2e33', 'dark'),
        ('edge', '#3a4046', 'dark')])
    south = _bearing(180.0)
    tri = lambda k: (lambda t: k * (17.6 + 3.4 * math.cos(3 * (t - south))))
    n = 24
    # Podium (OSM building way 1392144236): rounded triangle pointing south, ~16 m. Dark open
    # ground floor on columns, two teal glass floors with thin white edge slabs, a top floor set
    # back 2.5 m with a darker window band, grey roof and a railing.
    m.loft('pilotis', [_polar(0, n, tri(0.91)), _polar(3.8, n, tri(0.91))], cap_start=False, cap_end=False, smooth=False)
    for i in range(12):
        a = i * math.tau / 12
        r = tri(0.97)(a)
        _rod(m, 'pilotis', (r * math.cos(a), r * math.sin(a), 0), (r * math.cos(a), r * math.sin(a), 3.8), 0.4, seg=3)
    _slab(m, 'slab', [p[:2] for p in _polar(0, n, tri(1.06))], 3.8, 4.2)
    m.loft('podium', [_polar(4.2, n, tri(1.0)), _polar(11.4, n, tri(1.0))], cap_start=False, cap_end=False, smooth=False)
    m.loft('slab', [_polar(7.6, n, tri(1.05)), _polar(7.9, n, tri(1.05))], cap_start=False, cap_end=False, smooth=False)
    for i in range(10):
        a = i * math.tau / 10
        r = tri(1.004)(a)
        _rod(m, 'frame', (r * math.cos(a), r * math.sin(a), 4.2), (r * math.cos(a), r * math.sin(a), 11.4), 0.06, seg=3)
    _slab(m, 'slab', [p[:2] for p in _polar(0, n, tri(1.05))], 11.4, 11.8)
    m.loft('band', [_polar(11.8, n, tri(0.96)), _polar(15.0, n, tri(0.96))], cap_start=False, cap_end=False, smooth=False)
    _slab(m, 'roof', [p[:2] for p in _polar(0, n, tri(0.98))], 15.0, 15.4)
    m.loft('frame', [_polar(16.3, n, tri(0.975)), _polar(16.45, n, tri(0.975))], cap_start=False, cap_end=False, smooth=False)
    for i in range(6):
        a = i * math.tau / 6
        r = tri(0.975)(a)
        _rod(m, 'frame', (r * math.cos(a), r * math.sin(a), 15.4), (r * math.cos(a), r * math.sin(a), 16.4), 0.05, seg=3)
    # Grey plant housing where the shaft meets the roof, on the south-east side.
    ux, uy, px, py = _oriented(135.0)
    _slab(m, 'plant', [(ux * u + px * v, uy * u + py * v) for u, v in ((2.3, -1.5), (6.3, -1.5), (6.3, 1.5), (2.3, 1.5))], 15.4, 19.4)
    # Shaft 15.4-60.5 m: 5.0 m white cylinder with ring joints, a line of dark portholes and a pipe.
    m.loft('shaft', [_ring(15.4, 2.5, 18), _ring(60.5, 2.5, 18)], cap_start=False, cap_end=False)
    for k in range(1, 6):
        z = 15.4 + 7.5 * k
        _band(m, 'seam', z, z + 0.16, 2.5, 18, out=1.012)
    ux, uy, px, py = _oriented(225.0)
    for k in range(6):
        z = 20.0 + 6.5 * k
        _slab(m, 'port', [(ux * u + px * v, uy * u + py * v) for u, v in ((2.3, -0.25), (2.56, -0.25), (2.56, 0.25), (2.3, 0.25))], z, z + 0.5)
    _rod(m, 'slab', (2.62 * ux + 0.9 * px, 2.62 * uy + 0.9 * py, 15.4), (2.62 * ux + 0.9 * px, 2.62 * uy + 0.9 * py, 60.0), 0.12, seg=3)
    # Steel collar 60.5-67.2 m: a grey sleeve and three flat plates, 0.4 m thick, with vertical
    # outer edges at the drum radius, cut diagonally to a point ~1.5 m below the sleeve where the
    # cables attach.
    m.loft('steel', [_ring(60.5, 2.7, 18), _ring(67.2, 2.9, 18)], cap_start=False, cap_end=False, smooth=False)
    tips = []
    for b, reach in LHR_ARMS:
        ux, uy, px, py = _oriented(b)
        w = 0.2
        plate = [(2.6, 61.2), (4.3, 59.0), (4.5, 62.5), (4.5, 67.2), (2.8, 67.2)]
        m.loft('steel', [[(ux * r + px * w, uy * r + py * w, z) for r, z in plate],
                         [(ux * r - px * w, uy * r - py * w, z) for r, z in plate]], smooth=False)
        tips.append(((4.3 * ux, 4.3 * uy, 59.0), (ux, uy, px, py), reach))
    # Orange-red drum 67.2-72.0 m with a 0.4 m dark lip.
    m.loft('deck', [_ring(67.2, 4.6, 20), _ring(67.6, 4.6, 20)], cap_start=False, smooth=False)
    m.loft('drum', [_ring(67.6, 4.5, 20), _ring(72.0, 4.5, 20)], cap_start=False, cap_end=False, smooth=False)
    # Dark saucer walkway 72.0-75.4 m (15.5 m): deep conical underside down to the drum, railing.
    m.loft('deck', [_ring(72.0, 4.5, 24), _ring(74.8, 7.75, 24), _ring(75.4, 7.75, 24)], cap_start=False, smooth=False)
    _mullions(m, 'frame', 72.1, 4.6, 74.8, 7.65, 8, rad=0.08)
    _band(m, 'frame', 76.35, 76.5, 7.6, 24, out=1.0)
    _mullions(m, 'frame', 75.4, 7.6, 76.45, 7.6, 16, rad=0.05)
    # Cab: short grey base band, a lighter bottom glass row, then glazing flaring ~14 degrees
    # outward to the 17.7 m roof (top / bottom width ratio ~1.3).
    m.loft('roof', [_ring(75.4, 5.8, 22), _ring(76.2, 5.85, 22)], cap_start=False, cap_end=False, smooth=False)
    m.loft('glass2', [_ring(76.2, 5.9, 22), _ring(77.2, 6.2, 22)], cap_start=False, cap_end=False, smooth=False)
    m.loft('glass', [_ring(77.2, 6.2, 22), _ring(84.0, 8.0, 22)], cap_start=False, cap_end=False, smooth=False)
    m.loft('glass2', [_ring(84.0, 8.0, 22), _ring(86.6, 8.65, 22)], cap_start=False, cap_end=False, smooth=False)
    _mullions(m, 'frame', 76.2, 5.95, 86.6, 8.7, 22, rad=0.1)
    _band(m, 'frame', 80.4, 80.65, 7.1, 22, out=1.01)
    _band(m, 'frame', 83.9, 84.15, 8.0, 22, out=1.01)
    m.loft('edge', [_ring(86.6, 8.85, 22), _ring(87.2, 8.85, 22)], cap_start=False, cap_end=False, smooth=False)
    m.loft('roof', [_ring(87.2, 8.85, 22), _ring(87.2, 0.5, 22)], cap_start=False, cap_end=False, smooth=False)
    # Short rods round the roof rim, a window-cleaning arm on one side.
    for i in range(8):
        a = i * math.tau / 8 + 0.2
        _rod(m, 'frame', (7.8 * math.cos(a), 7.8 * math.sin(a), 87.2), (7.8 * math.cos(a), 7.8 * math.sin(a), 89.2), 0.07, seg=3)
    m.box('frame', -9.4, -7.6, -0.3, 0.3, 86.4, 87.0)
    # Cable stays: each arm tip carries a pair of cables down to its ground anchor block, clear
    # of the podium (anchors 30-34 m out).
    for tip, (ux, uy, px, py), reach in tips:
        ax, ay = reach * ux, reach * uy
        # Truncated concrete pyramid footing ~4 x 4 x 1.6 m with a steel shoe.
        m.loft('anchor', [[(ax + px * s1 + ux * s2, ay + py * s1 + uy * s2, z) for s1, s2 in ((-k, -k), (k, -k), (k, k), (-k, k))]
                          for k, z in ((2.2, 0.0), (1.0, 1.6))], cap_start=False, smooth=False)
        m.loft('steel', [[(ax + px * s1 + ux * s2, ay + py * s1 + uy * s2, z) for s1, s2 in ((-0.7, -1.0), (0.7, -1.0), (0.7, -0.2), (-0.7, -0.2))]
                         for z in (1.6, 2.8)], cap_start=False, smooth=False)
        for s in (-0.55, 0.55):
            top = (tip[0] + px * s * 0.6, tip[1] + py * s * 0.6, tip[2])
            foot = (ax + px * s - ux * 1.0, ay + py * s - uy * 1.0, 2.6)
            _rod(m, 'cable', top, foot, 0.16)
    _fit_height(m, LHR_H)
    m.export({'class': 'landmark', 'height': LHR_H, 'sources': [
        'https://commons.wikimedia.org/wiki/Category:London_Heathrow_airport_tower',
        'https://commons.wikimedia.org/wiki/File:Heathrow_Air_Traffic_Control_Tower_2009-11-15.jpg',
        'https://commons.wikimedia.org/wiki/File:LHR_Control_Tower.jpg',
        'https://www.openstreetmap.org/node/12886892988']})


# ---- Tokyo Haneda ------------------------------------------------------------------------------
# New ATC tower, in service 12 January 2010, 115.7 m overall (MLIT press material
# https://www.mlit.go.jp/common/000056292.pdf). OSM way 319515856 is a 13.4 m circle.
# Photo reading (Commons, 8 photos): plain white untapered cylinder from a low white podium, an
# inverted wedding-cake head (ring 3, recessed louvres, ring 2, recessed pale window band, widest
# ring 1), a collar with a window strip, one outward-leaning dark cab, a flared roof cap, and
# three wedge fins under the head on the entrance face.
# Plan sizes conflict between sources: OSM 13.4 m and the satellite ~14.5 m for the shaft, photo
# ratios ~1.5 x shaft for ring 1, satellite 27 m for the widest ring. The model takes the 27 m
# satellite ring and a 16 m shaft (ring / shaft 1.69) as the compromise.
HND_H = 115.7
HND_AXIS = 151.0   # podium long axis; the entrance and the fins face this way (photo 05 view)


def _tier(m, slot, z0, z1, r, n, bevel=0.35):
    """A white head ring with a rounded (bevelled) top edge."""
    m.loft(slot, [_ring(z0, r, n), _ring(z1 - bevel, r, n), _ring(z1, r - bevel, n)], cap_start=False, cap_end=False, smooth=False)


def _annulus(m, slot, z, r0, r1, n):
    m.loft(slot, [_ring(z, r0, n), _ring(z, r1, n)], cap_start=False, cap_end=False, smooth=False)


def build_hnd_tower():
    m = Model('landmark-hnd-tower', [
        ('shaft', '#e4e6e8', 'dark'), ('seam', '#b4b9be', 'dark'),
        ('ring', '#eef0f1', 'dark'), ('soffit', '#6e7276', 'dark'),
        ('louvre', '#a7acb0', 'dark'), ('office', '#4e7a7c', 'glass'),
        ('glass', '#1e282c', 'glass'), ('frame', '#e8eaec', 'dark'),
        ('podium', '#e4e5e6', 'dark'), ('plant', '#a9adb0', 'dark'),
        ('mast', '#8f959b', 'dark')])
    R = 8.0
    n = 28
    fx, fy, px, py = _oriented(HND_AXIS)

    def box_on(slot, u0, u1, v0, v1, z0, z1):
        _slab(m, slot, [(fx * u + px * v, fy * u + py * v) for u, v in ((u0, v0), (u1, v0), (u1, v1), (u0, v1))], z0, z1)
    # Podium 38 x 26 m, 12 m, running forward from the shaft to the entrance: canopy and four
    # small windows on the front, a narrow taller rear wing, a parapet and air-conditioning boxes
    # round the shaft foot.
    box_on('podium', -15.0, 23.0, -13.0, 13.0, 0.0, 12.0)
    box_on('podium', -15.0, -9.0, -13.0, -5.0, 12.0, 14.4)
    m.loft('frame', [[(fx * u + px * v, fy * u + py * v, z) for u, v in ((-15.0, -13.0), (23.0, -13.0), (23.0, 13.0), (-15.0, 13.0))]
                     for z in (12.0, 12.8)], cap_start=False, cap_end=False, smooth=False)
    box_on('soffit', 22.9, 23.06, -3.0, 3.0, 0.0, 4.2)
    box_on('frame', 23.0, 26.0, -4.0, 4.0, 4.4, 4.9)
    for k in range(4):
        box_on('soffit', 22.9, 23.06, 4.5 + 1.8 * k, 5.6 + 1.8 * k, 6.0, 7.4)
    for k in range(4):
        a = math.radians(45 + k * 90)
        box_on('plant', 9.6 * math.cos(a) - 0.8, 9.6 * math.cos(a) + 0.8, 9.6 * math.sin(a) - 0.8, 9.6 * math.sin(a) + 0.8, 12.0, 13.6)
    # Shaft 12-84.3 m, Ø16 m, no taper: aluminium panels with horizontal joints and faint verticals.
    m.loft('shaft', [_ring(12.0, R, 24), _ring(84.3, R, 24)], cap_start=False, cap_end=False)
    for k in range(1, 4):
        z = 12.0 + k * 18.0
        _band(m, 'seam', z, z + 0.18, R, 24)
    _mullions(m, 'seam', 12.0, R * 1.004, 84.3, R * 1.004, 12, rad=0.06)
    # Three closed wedge fins 74.8-84.3 m, 25 degrees apart on the entrance face: 2.5 m deep at the
    # top tapering to the shaft at the bottom, inside the ring 3 rim.
    for off in (-25.0, 0.0, 25.0):
        ux, uy, qx, qy = _oriented(HND_AXIS + off)
        tri = [((R - 0.3) * ux, (R - 0.3) * uy, 74.8), ((R + 2.6) * ux, (R + 2.6) * uy, 84.3), ((R - 0.3) * ux, (R - 0.3) * uy, 84.3)]
        m.loft('ring', [[(x + qx * 0.5, y + qy * 0.5, z) for x, y, z in tri],
                        [(x - qx * 0.5, y - qy * 0.5, z) for x, y, z in tri]], smooth=False)
    # Inverted wedding cake head (0.73-0.87 H), radii scaled to the 27 m satellite ring.
    m.loft('soffit', [_ring(84.3, R, n), _ring(85.3, 11.1, n)], cap_start=False, cap_end=False, smooth=False)
    _tier(m, 'ring', 85.3, 88.8, 11.1, n)                  # ring 3
    _annulus(m, 'soffit', 88.8, 10.75, 10.85, n)
    m.loft('louvre', [_ring(88.8, 10.85, n), _ring(91.8, 10.85, n)], cap_start=False, cap_end=False, smooth=False)
    for k in range(2):
        _band(m, 'seam', 89.6 + 1.0 * k, 89.75 + 1.0 * k, 10.85, n, out=1.01)
    _annulus(m, 'soffit', 91.8, 10.85, 12.2, n)
    _tier(m, 'ring', 91.8, 94.8, 12.2, n)                  # ring 2
    _annulus(m, 'soffit', 94.8, 11.85, 11.7, n)
    m.loft('office', [_ring(94.8, 11.7, n), _ring(97.3, 11.7, n)], cap_start=False, cap_end=False, smooth=False)
    _mullions(m, 'frame', 94.8, 11.74, 97.3, 11.74, 14, rad=0.07)
    _annulus(m, 'soffit', 97.3, 11.7, 13.5, n)
    _tier(m, 'ring', 97.3, 100.8, 13.5, n)                 # ring 1, widest (27 m)
    _annulus(m, 'ring', 100.8, 13.15, 9.15, n)
    # External ladder on one side of the top ring.
    lx, ly, qx, qy = _oriented(HND_AXIS + 90)
    for s in (-0.4, 0.4):
        _rod(m, 'mast', (lx * 13.6 + qx * s, ly * 13.6 + qy * s, 97.0), (lx * 13.6 + qx * s, ly * 13.6 + qy * s, 100.8), 0.07, seg=3)
    # Light collar 100.8-104.0 m (Ø18.3) with a thin window strip.
    m.loft('ring', [_ring(100.8, 9.15, n), _ring(104.0, 9.15, n)], cap_start=False, cap_end=False, smooth=False)
    _band(m, 'glass', 102.1, 102.6, 9.15, n)
    _annulus(m, 'ring', 104.0, 9.15, 8.2, n)
    # Cab 104.0-109.5 m: dark glass leaning outward ~12 degrees, 18 facets.
    m.loft('glass', [_ring(104.0, 8.25, 18), _ring(109.5, 9.4, 18)], cap_start=False, cap_end=False, smooth=False)
    _mullions(m, 'mast', 104.0, 8.3, 109.5, 9.45, 18, rad=0.1)
    # Roof disc 2.5 m thick with a 45 degree bevel under it, then a raised centre deck and a ring
    # of thin masts every 36 degrees.
    m.loft('ring', [_ring(109.5, 9.4, n), _ring(110.8, 10.7, n), _ring(112.0, 10.7, n), _ring(112.0, 6.0, n),
                    _ring(112.8, 6.0, n)], smooth=False)
    for i in range(8):
        a = i * math.tau / 8 + 0.3
        _rod(m, 'mast', (10.2 * math.cos(a), 10.2 * math.sin(a), 112.0), (10.2 * math.cos(a), 10.2 * math.sin(a), 114.5), 0.08, seg=3)
    # Antenna cluster on the centre deck (above the published 115.7 m roof).
    _rod(m, 'mast', (0, 0, 112.8), (0, 0, 116.8), 0.22)
    for z, w in ((114.8, 1.3), (116.0, 0.9)):
        m.box('mast', -w, w, -0.05, 0.05, z, z + 0.08)
    _fit_height(m, HND_H)
    m.export({'class': 'landmark', 'height': HND_H, 'sources': [
        'https://www.mlit.go.jp/common/000056292.pdf',
        'https://commons.wikimedia.org/wiki/File:Tokyo_International_Airport_Control_Tower.jpg',
        'https://commons.wikimedia.org/wiki/Category:Airport_tower_of_Tokyo_International_Airport',
        'https://www.openstreetmap.org/way/319515856']})


# ---- Dubai ------------------------------------------------------------------------------------
# 87 m ATC tower (Wikipedia "Dubai International Airport" citing Bechtel), phase two (~2008), on
# the Concourse B-C connector (OSM node 4481230343). Whether 87 m is to the roof or the mast tip
# is not published: this model takes 87 m to the mast tip (roof at 75.5 m).
# Photo reading (Flickr CC + Commons, 11 photos): slim round shaft inside a pointed-oval cage of
# four curved silver blade ribs with horizontal ties and zig-zag bracing, a stacked cab of two
# teal glazed levels each on a white deck with railing, an outward-flaring roof fascia and a
# lattice mast on a tripod. The shaft carries a navy wrap with a gold circle-lattice pattern and
# a gold logo near the top since ~2022 (Flickr 2022, Commons 2024); earlier photos show silver.
# Satellite (0.135 m/px): roof 12.8 +/- 1.5 m, head shadow ~15 m, ribs bowing north and south.
DXB_H = 87.0
DXB_RIBS = (30.0, 120.0, 210.0, 300.0)   # square to the concourse axis (120/300) like the connector


def _rib_r(z):
    """Cage rib radius: 11.4 m at the foot, widest 12.4 m at ~17 m (70-75 % down the span),
    curving in to 7.0 m under the cab at 61 m."""
    if z <= 17.0:
        return 11.4 + 1.0 * math.sin(z / 17.0 * math.pi / 2)
    t = (z - 17.0) / 44.0
    return 12.4 - 5.4 * (1 - math.cos(t * math.pi / 2)) ** 1.15


def build_dxb_tower():
    m = Model('landmark-dxb-tower', [
        # Gold lifted from #c9a54a to #e8c469. The wrap is a 0.6 m ribbon on an 8.8 m shaft, and at the
        # closest camera the review measured "the intended gold accent doesn't come through, so the
        # shaft is mostly navy and grey and looks generic rather than like DXB" - the slot's own
        # brightest value under the shared shade (1.12 x #c9a54a = (225,184,82)) was still close to the
        # navy it sits on. #e8c469 reaches (255,220,118) at the top of the range and stays clearly gold
        # at the shaded end.
        ('shaft', '#24325a', 'solid'), ('gold', '#e8c469', 'solid'),
        ('rib', '#dfe2e4', 'dark'), ('tie', '#c9cdd1', 'dark'),
        ('deck', '#e6e8e8', 'solid'), ('glass', '#2f4a48', 'glass'),
        ('glass2', '#4f7f84', 'glass'), ('frame', '#d6d9db', 'dark'),
        ('drum', '#d0d3d5', 'solid'), ('band', '#4a4f55', 'dark'),
        ('podium', '#2c6e86', 'glass'), ('trim', '#e2e4e4', 'solid'),
        ('mast', '#8f959b', 'dark')])
    n = 20
    # Connector block the tower stands on (light roof, blue-green glazing, white trim), square to
    # the ribs, with glazed walkway bridges butting its west and east faces toward Concourse C
    # and Concourse B.
    ax_u, ax_v, ax_p, ax_q = _oriented(120.0)
    rot = lambda u, v: (ax_u * u + ax_p * v, ax_v * u + ax_q * v)
    blk = [rot(u, v) for u, v in ((-15.0, -13.5), (15.0, -13.5), (15.0, 13.5), (-15.0, 13.5))]
    _slab(m, 'podium', blk, 0.0, 8.6)
    _slab(m, 'trim', [(x * 1.03, y * 1.03) for x, y in blk], 8.6, 9.6)
    m.loft('trim', [[(x * 1.01, y * 1.01, z) for x, y in blk] for z in (4.2, 4.6)], cap_start=False, cap_end=False, smooth=False)
    for sx in (-1.0, 1.0):
        sec = lambda x: [(*rot(x, s1), z) for s1, z in ((-2.6, 3.6), (2.6, 3.6), (2.6, 7.8), (-2.6, 7.8))]
        m.loft('podium', [sec(sx * 15.0), sec(sx * 25.0)], cap_start=False, smooth=False)
        for x in (18.5, 22.0):
            m.loft('trim', [sec(sx * x), sec(sx * (x + 0.4))], cap_start=False, cap_end=False, smooth=False)
    # Shaft Ø8.8 m to 47 m, a 5 m cone, Ø11.4 m neck to the cab deck.
    m.loft('shaft', [_ring(9.6, 4.4, n), _ring(47.0, 4.4, n), _ring(52.0, 5.7, n), _ring(61.0, 5.7, n)], cap_start=False, cap_end=False, smooth=False)
    # Gold circle-lattice wrap on the lower shaft (since ~2022): two families of crossing helices.
    for sgn in (1, -1):
        for k in range(6):
            a0 = k * math.tau / 6
            pts = [(10.0 + 34.0 * t / 10, a0 + sgn * math.pi * t / 10) for t in range(11)]
            # Ribbon half-width 0.75 m instead of 0.3 m: at the closest camera the 0.6 m band was
            # sub-pixel on an 8.8 m shaft, so "make the lower-shaft lattice clearly gold ... so it shows
            # at zoom 3" needed width as well as colour.
            lo = [(4.46 * math.cos(a), 4.46 * math.sin(a), z - 0.75) for z, a in pts]
            hi = [(4.46 * math.cos(a), 4.46 * math.sin(a), z + 0.75) for z, a in pts]
            m.loft('gold', [lo, hi], cap_start=False, cap_end=False, smooth=False, close=False)
    # Flush gold logo panel on the neck.
    la = _bearing(210.0)
    m.loft('gold', [[(5.76 * math.cos(la + d), 5.76 * math.sin(la + d), z) for d in (-0.3, -0.15, 0.0, 0.15, 0.3)] for z in (53.6, 56.6)],
           cap_start=False, cap_end=False, smooth=False, close=False)
    # Four curved silver blade ribs: ~2.2 m radial depth at the foot tapering to 1.2 m at the top,
    # ~1 m thick.
    zs = [0.0, 6.0, 12.0, 17.0, 24.0, 31.0, 38.0, 44.0, 50.0, 55.0, 58.5, 61.0]
    for b in DXB_RIBS:
        ux, uy, px, py = _oriented(b)
        secs = []
        for z in zs:
            # The rib tapers from 2.2 m at the base to 1.2 m at the top, which at the tower's 1.5 px/m
            # is 3.3 px down to 1.8 px - the upper half fell under the width where the diorama's line
            # rendering keeps an edge, so the legs faded out going up ("the frame is thin and gets lost
            # against the core at this zoom"). Held at 2.0 m (3 px) so the whole leg reads.
            d = max(1.0, 1.1 - 0.5 * z / 61.0)
            w = 0.85
            r = _rib_r(z)
            secs.append([(ux * (r + s2) + px * s1, uy * (r + s2) + py * s1, z) for s1, s2 in ((-w, -d), (w, -d), (w, d), (-w, d))])
        m.loft('rib', secs, smooth=False)
        # Chunky horizontals at 13, 26, 39 and 50 m and a single zig-zag diagonal in each bay.
        lv = (13.0, 26.0, 39.0, 50.0)
        rs = lambda z: 4.4 if z <= 47 else 5.7
        for z in lv:
            # Bracing radius 0.45 -> 0.75 m. Measured against the tower at zoom 3.0: a 1.7 m rib
            # reads as 2-3 px, so the frame is about 1.5 px/m there, and this member at 0.9 m diameter
            # was ~1.4 px - the review measured "bracing members are about 1 px or less, which is why
            # they mostly disappear". 1.5 m puts it just over 2 px, which is the smallest width that
            # survives the diorama's line rendering.
            _rod(m, 'tie', (ux * rs(z), uy * rs(z), z), (ux * (_rib_r(z) - 0.8), uy * (_rib_r(z) - 0.8), z), 1.1)
        for k in range(3):
            z0, z1 = lv[k], lv[k + 1]
            a = (_rib_r(z0) - 0.8, z0) if k % 2 == 0 else (rs(z0), z0)
            c = (rs(z1), z1) if k % 2 == 0 else (_rib_r(z1) - 0.8, z1)
            _rod(m, 'tie', (ux * a[0], uy * a[0], a[1]), (ux * c[0], uy * c[0], c[1]), 1.0)
    # Lower deck with railing, lower glazing, upper deck with railing (1 m beyond the glass),
    # main cab leaning slightly outward, then the flared roof fascia. Glass Ø ~13-14 m (between
    # the 12.8 m satellite roof read and the photo proportions).
    m.loft('deck', [_ring(60.4, 5.7, 24), _ring(61.0, 7.4, 24), _ring(62.6, 7.4, 24)], cap_start=False, smooth=False)
    _mullions(m, 'frame', 62.6, 7.3, 63.7, 7.3, 16, rad=0.07)
    _band(m, 'frame', 63.55, 63.72, 7.3, 24, out=1.0)
    m.loft('glass2', [_ring(62.6, 6.2, 16), _ring(66.2, 6.5, 16)], cap_start=False, cap_end=False, smooth=False)
    _mullions(m, 'frame', 62.6, 6.25, 66.2, 6.55, 16, rad=0.08)
    m.loft('deck', [_ring(66.2, 6.5, 24), _ring(66.6, 7.6, 24), _ring(68.7, 7.6, 24)], cap_start=False, smooth=False)
    _mullions(m, 'frame', 68.7, 7.5, 69.8, 7.5, 16, rad=0.07)
    _band(m, 'frame', 69.65, 69.82, 7.5, 24, out=1.0)
    m.loft('glass', [_ring(68.7, 6.5, 16), _ring(72.6, 6.9, 16)], cap_start=False, cap_end=False, smooth=False)
    _mullions(m, 'frame', 68.7, 6.55, 72.6, 6.95, 16, rad=0.09)
    m.loft('drum', [_ring(72.6, 7.0, 24), _ring(75.1, 8.1, 24), _ring(75.5, 8.1, 24)], smooth=False)
    _band(m, 'band', 73.6, 73.9, 7.45, 24, out=1.01)
    # Lattice mast on a tripod spread to ~0.6 x the roof radius, cross-arms near the top, to 87 m.
    for i in range(3):
        a = math.pi / 6 + i * math.tau / 3
        _rod(m, 'mast', (4.8 * math.cos(a), 4.8 * math.sin(a), 75.5), (0.35 * math.cos(a), 0.35 * math.sin(a), 80.5), 0.14, seg=3)
    _rod(m, 'mast', (0, 0, 79.8), (0, 0, DXB_H), 0.22)
    for z in (81.5, 83.5, 85.2):
        m.box('mast', -1.1, 1.1, -0.06, 0.06, z, z + 0.1)
        m.box('mast', -0.06, 0.06, -0.8, 0.8, z + 0.5, z + 0.6)
    m.export({'class': 'landmark', 'height': DXB_H, 'heightApproximate': True, 'sources': [
        'https://en.wikipedia.org/wiki/Dubai_International_Airport#Control_tower',
        'https://www.flickr.com/photos/25554176@N00/148868231',
        'https://www.flickr.com/photos/37815397@N00/45430963',
        'https://www.flickr.com/photos/39551170@N02/52060264803',
        'https://commons.wikimedia.org/wiki/File:Airbus_A330-243,_Emirates_AN2075671.jpg',
        'https://www.openstreetmap.org/node/4481230343']})
