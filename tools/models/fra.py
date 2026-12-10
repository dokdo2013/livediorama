"""Frankfurt Airport DFS control tower (2009-2011), photo-derived massing.

Evidence (docs/fidelity/frankfurt-airport.md):
- Height: German Wikipedia (Flughafen Frankfurt Main): "2009 begann der Bau eines neuen 70 Meter hohen Towers,
  der im April 2011 fertiggestellt ...", with "ein wie ein angehaengter Container wirkendes Technikgeschoss".
  OSM way 643536706 (man_made=tower, building:part, height=70, start_date=2010).
- Position: centroid of OSM way 643536706. The tower rises from the long base building OSM way 129836215
  ("Kontrollturm (340)", ~19 x 92 m), which the scene keeps as a mapped building.
- Commons photos (Frankfurt Airport Tower 02, Frankfurt Airport Tower, DFS-tower and Lufthansa Technik x2,
  Frankfurt Airport Tower 14573348454): a ~6 m raw-concrete shaft with a tall blue DFS banner, an open steel
  escape stair up one side, a wide white-panelled technical box ("container") held off-centre by one diagonal
  strut, a rectangular glazed pavilion pushed forward, a drum, a balcony with a blue LED edge and a 12-sided
  dark cab leaning out ~15 degrees.
Local axes: +X along the base building's long axis (towards the box's long overhang), +Y towards the banner
face. The finished mesh is turned so +X runs along OSM way 129836215 (110 degrees from east): which end and face
point at the apron is inferred from the photos, not surveyed.
"""
import math
import bmesh
from mathutils import Matrix
from ldm import Model

H = 70.0
YAW = math.radians(110.0)


def ring(z, r, n=12, phase=math.pi / 12, cx=0.0, cy=0.0):
    return [(cx + r * math.cos(phase + i * math.tau / n), cy + r * math.sin(phase + i * math.tau / n), z) for i in range(n)]


def rect(z, x0, x1, y0, y1):
    return [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)]


def build():
    m = Model('landmark-fra-tower', [
        ('concrete', '#c9c7c1', 'dark'), ('pour', '#a6a39b', 'dark'), ('stair', '#5e6366', 'dark'),
        ('banner', '#23449e', 'solid'), ('text', '#e8ecf5', 'solid'), ('box', '#e4e7ea', 'dark'),
        ('joint', '#bfc3c7', 'solid'), ('rail', '#7a7f84', 'dark'), ('hvac', '#c8cacc', 'solid'),
        ('strut', '#cfd2d5', 'dark'), ('slab', '#b9bdc1', 'dark'), ('pglass', '#5c6872', 'glass'),
        ('mullion', '#3a3f44', 'dark'), ('pmull', '#b0b4b8', 'solid'), ('fascia', '#eceeef', 'solid'), ('drum', '#c9c7c1', 'dark'),
        ('soffit', '#2f3438', 'dark'), ('led', '#4a86ff', 'light'), ('glass', '#30363b', 'glass'),
        ('roof', '#bfc3c6', 'solid'), ('mast', '#8a8f93', 'dark')])
    # Shaft 0-51.5 m: ~6 m square of board-formed concrete with faint pour lines every ~7 m.
    # The real tower's pour lines are about 3.5 m apart, but at the airport overview (0.113 px/m) that
    # spacing lands on 5 px and the anti-aliased seams merge into a striped shaft: "the shaft's dark
    # banded texture doesn't look like a smooth concrete shaft ... more like a lattice" (Frankfurt
    # operating review 2026-12-10, tower 2/10). Halving the count keeps a concrete read without the
    # moire; the seams are a surface cue, not structure.
    m.box('concrete', -3.0, 3.0, -3.0, 3.0, 0.0, 51.5)
    for k in range(1, 8):
        z = k * 7.0
        m.loft('pour', [rect(z, -3.03, 3.03, -3.03, 3.03), rect(z + 0.08, -3.03, 3.03, -3.03, 3.03)],
               cap_start=False, cap_end=False, smooth=False)
    # Tall blue "DFS Deutsche Flugsicherung" banner (0.15-0.62 H) on the -Y face, the one seen with the strut
    # to the right; the white lettering reads as one thin strip over its lower part at diorama scale.
    m.box('banner', -1.6, 0.0, -3.07, -3.0, 0.15 * H, 0.62 * H)
    m.box('text', -1.02, -0.58, -3.1, -3.07, 0.15 * H + 1.5, 0.15 * H + 1.5 + 0.45 * 0.47 * H)
    # Open galvanised switchback stair off the -X face (the short-overhang end, opposite the strut), 0.3 m
    # clear of the shaft, under the box: two outer columns, landings every 3.6 m, flights parallel to the banner.
    sx0, sx1, sy0, sy1 = -8.0, -3.3, -2.6, 2.6
    for y in (sy0, sy1):
        m.cyl('stair', (sx0, y, 0.0), (sx0, y, 51.5), 0.16, seg=4, caps=False, smooth=False)
    for k in range(14):
        z0 = k * 3.6
        yl = sy0 + 1.3 if k % 2 == 0 else sy1 - 1.3
        m.box('stair', sx0, sx1, sy0, sy1, z0 + 3.45, z0 + 3.6)
        m.box('stair', sx1 - 0.1, sx1 + 0.3, -0.4, 0.4, z0 + 3.45, z0 + 3.6)  # landing tie to the shaft
        m.cyl('stair', (sx0 + 0.5, yl, z0 + 0.55), (sx1 - 0.5, yl, z0 + 3.45), 0.5, seg=4, smooth=False)
        m.cyl('stair', (sx0, sy0, z0 + 0.9), (sx1, sy0, z0 + 2.7), 0.05, seg=4, caps=False, smooth=False)
    m.box('stair', sx0, sx1, sy0, sy1, 49.0, 51.5)  # small enclosed top landing under the box
    # Technical box ("container"), 28.5 x 12 x 6.3 m, 7.5 m past the stair end and 15 m past the other.
    bx0, bx1, by0, by1, bz0, bz1 = -10.5, 18.0, -6.0, 6.0, 51.5, 57.8
    m.box('box', bx0, bx1, by0, by1, bz0, bz1)
    for zz in (52.7, 53.9, 55.1, 56.3, 57.5):
        m.loft('joint', [rect(zz, bx0 - 0.02, bx1 + 0.02, by0 - 0.02, by1 + 0.02),
                         rect(zz + 0.05, bx0 - 0.02, bx1 + 0.02, by0 - 0.02, by1 + 0.02)],
               cap_start=False, cap_end=False, smooth=False)
    x = bx0 + 3.0
    while x < bx1 - 0.5:
        for y in (by0 - 0.03, by1):
            m.box('joint', x - 0.03, x + 0.03, y, y + 0.03, bz0, bz1)
        x += 3.0
    # One diagonal strut from the shaft to the box underside on the long-overhang side.
    # Two flat light-grey blades in a V from the shaft (0.64 H) to the underside's long edges at 0.81 of the length.
    xs = bx0 + 0.81 * (bx1 - bx0)
    for y in (by0 + 0.6, by1 - 0.6):
        m.loft('strut', [[(3.0, -0.5, 0.64 * H - 0.5), (3.0, 0.5, 0.64 * H - 0.5), (3.0, 0.5, 0.64 * H + 0.5), (3.0, -0.5, 0.64 * H + 0.5)],
                         [(xs, y - 0.5, bz0 - 0.5), (xs, y + 0.5, bz0 - 0.5), (xs, y + 0.5, bz0), (xs, y - 0.5, bz0)]], smooth=False)
    # Roof of the box: perimeter railing, HVAC boxes at both ends, a small antenna mast.
    m.loft('rail', [rect(58.8, bx0 + 0.1, bx1 - 0.1, by0 + 0.1, by1 - 0.1),
                    rect(58.9, bx0 + 0.1, bx1 - 0.1, by0 + 0.1, by1 - 0.1)], cap_start=False, cap_end=False, smooth=False)
    for px, py in [(bx0 + 0.1, by0 + 0.1), (bx1 - 0.1, by0 + 0.1), (bx1 - 0.1, by1 - 0.1), (bx0 + 0.1, by1 - 0.1),
                   (4.0, by0 + 0.1), (4.0, by1 - 0.1)]:
        m.cyl('rail', (px, py, bz1), (px, py, 58.9), 0.05, seg=4, caps=False, smooth=False)
    m.box('hvac', -9.6, -7.4, -4.6, -2.4, bz1, 59.6)
    m.box('hvac', 14.2, 16.4, -4.8, -2.8, bz1, 59.4)
    m.box('hvac', 14.6, 16.8, 2.4, 4.6, bz1, 59.7)
    m.cyl('mast', (17.2, 4.8, bz1), (17.2, 4.8, 62.0), 0.12, seg=4, smooth=False)
    # Glazed pavilion 16 x 12 m on the box roof, pushed towards +X and 2.5 m out past the banner face.
    m.box('slab', -5.0, 11.0, -3.5, 7.0, bz1 - 1.0, 58.6)
    m.box('pglass', -4.8, 10.8, -3.3, 6.8, 58.6, 63.0)
    for i in range(11):
        x = -4.8 + i * 1.56
        m.cyl('pmull', (x, 6.82, 58.6), (x, 6.82, 63.0), 0.06, seg=4, caps=False, smooth=False)
    for i in range(1, 8):
        y = -3.3 + i * 1.26
        for x in (-4.82, 10.82):
            m.cyl('pmull', (x, y, 58.6), (x, y, 63.0), 0.06, seg=4, caps=False, smooth=False)
    m.box('fascia', -6.5, 12.5, -5.0, 8.5, 63.0, 63.5)
    # Concrete drum, balcony on a dark sloped soffit with a blue LED edge, railing.
    m.cyl('drum', (0, 0, 63.5), (0, 0, 64.9), 3.4, seg=12, smooth=False)
    m.loft('soffit', [ring(64.9, 3.4), ring(65.2, 7.4)], cap_end=False, smooth=False)
    m.loft('led', [ring(65.2, 7.42), ring(65.3, 7.42)], cap_start=False, cap_end=False, smooth=False)
    m.loft('drum', [ring(65.3, 7.4), ring(65.5, 7.4)], smooth=False)
    # Thin column carrying the catwalk where it overhangs the box, on the stair side.
    m.cyl('strut', (-6.9, 1.2, bz1), (-6.9, 1.2, 65.2), 0.22, seg=6, smooth=False)
    m.loft('rail', [ring(66.5, 7.32), ring(66.6, 7.32)], cap_start=False, cap_end=False, smooth=False)
    for p in ring(65.5, 7.32):
        m.cyl('rail', p, (p[0], p[1], 66.6), 0.05, seg=4, caps=False, smooth=False)
    # Twelve-sided cab, glass leaning out ~15 degrees, dark mullions, flat roof with a thin dark rim.
    m.loft('glass', [ring(65.5, 6.65), ring(69.4, 7.2)], cap_start=False, cap_end=False, smooth=False)
    for a, b in zip(ring(65.5, 6.67), ring(69.4, 7.22)):
        m.cyl('mullion', a, b, 0.08, seg=4, caps=False, smooth=False)
    m.loft('roof', [ring(69.4, 7.3), ring(69.6, 7.9), ring(70.0, 7.9)], smooth=False)
    # Roof kit: a small railed lattice platform at the rear edge, whip antennas, lightning rods.
    for px, py in [(3.6, -5.4), (5.4, -5.4), (5.4, -3.6), (3.6, -3.6)]:
        m.cyl('mast', (px, py, 70.0), (px, py, 72.0), 0.06, seg=4, caps=False, smooth=False)
    for px, py, top in [(-5.5, 2.0, 71.6), (-4.0, -4.8, 71.4), (0.5, 6.0, 71.5), (-1.0, 0.3, 71.8)]:
        m.cyl('mast', (px, py, 70.0), (px, py, top), 0.06, seg=4, smooth=False)
    # Whip antennas included, the drawn mesh measures 72.4 m against the published 70 m: scale the whole
    # tower uniformly so its top is 70 m (the shaft comes out at 5.8 m, the photo estimate).
    top = max(v.co.z for bm, _, _ in m.parts for v in bm.verts)
    rot = Matrix.Rotation(YAW, 3, 'Z')
    for bm, _, _ in m.parts:
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0.0, 0.0, 0.0), matrix=rot)
        bmesh.ops.scale(bm, vec=(H / top, H / top, H / top), verts=bm.verts)
    m.export({'class': 'landmark', 'height': H,
              'sources': ['https://de.wikipedia.org/wiki/Flughafen_Frankfurt_Main',
                          'https://www.openstreetmap.org/way/643536706',
                          'https://commons.wikimedia.org/wiki/File:Frankfurt_Airport_Tower_02.jpg',
                          'https://commons.wikimedia.org/wiki/File:Frankfurt_Airport_DFS-tower_and_Lufthansa_Technik.jpg']})
