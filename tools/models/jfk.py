"""New York JFK air traffic control tower (Pei Cobb Freed, FAA operations from October 1994), photo-derived.

Evidence (docs/fidelity/new-york-jfk.md):
- Height: English Wikipedia (John F. Kennedy International Airport): "At the time of its completion, the JFK
  tower, at 320 feet (98 m), was the world's tallest control tower"; ASDE radar unit atop the tower.
  OSM node 5561856349 (aeroway=tower, operator=FAA, height=98.4504).
- Position: OSM node 5561856349. Its base building is OSM way 284907735 (~100 x 37 m); the scene draws that
  footprint as a 14 m mapped building, the model is the tower above it.
- Commons category "John F. Kennedy International Airport, Air Traffic Control Tower" (JFK Airport Tower 02,
  ControlTowerJFK-July2012-01, At New York City 2024 154, JFK Airport Tower and Terminal, JFK Control Tower):
  a plain light-grey 13 m square shaft with chamfered corners, a single-band glazed D-shaped mid cab at ~0.36-0.42 H,
  a three-tier outward-leaning glazed "hull" at ~0.75-0.91 H on the same side, a solid grey box arm on the
  opposite side with a chamfered underside, a small octagonal cab, grey cornice and a white radome.
Local +X is the glazed side. The mesh is turned so the glazed side faces 210 degrees from east (west-south-west,
across the airfield), perpendicular to the base building's long axis: inferred, not surveyed.
"""
import math
import bmesh
from mathutils import Matrix
from ldm import Model

H = 98.0
YAW = math.radians(210.0)
S, C = 6.5, 1.0  # half shaft width, corner chamfer


def shaft(z, k=0.0):
    a, b = S + k, S - C + k * 0.4
    return [(a, -b, z), (a, b, z), (b, a, z), (-b, a, z), (-a, b, z), (-a, -b, z), (-b, -a, z), (b, -a, z)]


def dshape(z, grow=0.0, front=16.0, half=11.0, back=-7.0, n=9):
    """D-shaped pod plan: straight back edge at x=back, semi-ellipse reaching x=front, +-half wide."""
    cx = front - half
    a, b = half + grow, half + grow
    pts = [(back - grow * 0.3, -b, z)]
    for i in range(n):
        t = -math.pi / 2 + i * math.pi / (n - 1)
        pts.append((cx + a * math.cos(t), b * math.sin(t), z))
    pts.append((back - grow * 0.3, b, z))
    return pts


def octo(z, r):
    return [(r * math.cos(math.pi / 8 + i * math.tau / 8), r * math.sin(math.pi / 8 + i * math.tau / 8), z) for i in range(8)]


def build():
    m = Model('landmark-jfk-tower', [
        ('panel', '#d4d2cb', 'dark'), ('joint', '#bbb8b0', 'dark'), ('soffit', '#e4e4e0', 'dark'),
        ('pglass', '#2a3644', 'glass'), ('mullion', '#8e9499', 'solid'), ('slab', '#e4e4e0', 'solid'),
        ('arm', '#d4d2cb', 'dark'), ('under', '#2a3644', 'glass'), ('glass', '#2a3644', 'glass'),
        ('cmull', '#9ea2a6', 'solid'), ('cornice', '#c9c9c5', 'solid'), ('drum', '#c8c8c4', 'dark'), ('radome', '#f0f0ec', 'solid'),
        ('mast', '#80858a', 'dark')])
    # Shaft 0-89.5 m: pale precast panels, chamfered 13 m square, horizontal joints every 3 m. The core keeps
    # rising between the glazed hull and the box arm up to the cab plinth.
    m.loft('panel', [shaft(0.0), shaft(89.5)], smooth=False)
    for z in [16.0 + 3.0 * k for k in range(6)] + [45.0 + 3.0 * k for k in range(9)]:
        m.loft('joint', [shaft(z, 0.04), shaft(z + 0.12, 0.04)], cap_start=False, cap_end=False, smooth=False)
    # Mid cab 30.3-39.1 m (0.31-0.40 H): glazed side only, D-shaped end, flush with the shaft centreline behind;
    # light sloped soffit, one outward-leaning glazed band, white roof slab, railing.
    mid = dict(front=17.0, half=8.5, back=0.0)
    m.loft('soffit', [dshape(30.3, -4.5, front=10.0, half=4.0, back=0.0), dshape(33.8, 0.0, **mid)], cap_end=False, smooth=False)
    m.loft('pglass', [dshape(33.8, 0.0, **mid), dshape(37.8, 0.8, **mid)], cap_start=False, cap_end=False, smooth=False)
    for p, q in list(zip(dshape(33.8, 0.02, **mid), dshape(37.8, 0.82, **mid)))[1:-1]:
        m.cyl('mullion', p, q, 0.08, seg=4, caps=False, smooth=False)
    m.loft('slab', [dshape(37.8, 0.9, **mid), dshape(39.1, 0.9, **mid)], smooth=False)
    m.box('slab', 10.0, 12.0, -1.5, 1.5, 39.1, 40.3)
    m.cyl('mast', (11.0, 0.0, 40.3), (11.0, 0.0, 44.0), 0.15, seg=4, smooth=False)
    # Upper glazed hull 71.5-86.0 m from the shaft centreline outward: thick light soffit (its lowest point at the
    # outer tip), three outward-leaning glazed tiers split by white slab edges.
    hull = dict(front=16.0, half=11.0, back=0.0)
    m.loft('soffit', [dshape(71.5, -3.5, front=12.0, half=7.5, back=0.0), dshape(73.5, 0.0, **hull)], cap_end=False, smooth=False)
    tiers = [(73.5, 77.3, 0.0, 0.7), (78.1, 81.9, 0.8, 1.5), (82.7, 85.3, 1.6, 2.1)]
    for i, (z0, z1, g0, g1) in enumerate(tiers):
        m.loft('pglass', [dshape(z0, g0, **hull), dshape(z1, g1, **hull)], cap_start=False, cap_end=False, smooth=False)
        for p, q in list(zip(dshape(z0, g0 + 0.02, **hull), dshape(z1, g1 + 0.02, **hull)))[1:-1]:
            m.cyl('mullion', p, q, 0.07, seg=4, caps=False, smooth=False)
        top = tiers[i + 1][0] if i + 1 < len(tiers) else 86.0
        m.loft('slab', [dshape(z1, g1 + 0.1, **hull), dshape(top, g1 + 0.1, **hull)], cap_start=False, cap_end=(i == 2), smooth=False)
    # Solid box arm off the opposite shaft face, 75.0-86.0 m: chamfered bottom edge, dark glazed lower band.
    prof = [(-6.5, 75.0), (-14.5, 75.0), (-18.5, 77.3), (-18.5, 86.0), (-6.5, 86.0)]
    m.loft('arm', [[(x, -6.0, z) for x, z in prof], [(x, 6.0, z) for x, z in prof]], smooth=False)
    # Dark glass over the bottom ~38% of the end face and on the sloped underside.
    m.box('under', -18.56, -18.5, -6.04, 6.04, 77.3, 79.6)
    m.loft('under', [[(-14.5, -6.04, 74.96), (-18.54, -6.04, 77.28), (-18.54, 6.04, 77.28), (-14.5, 6.04, 74.96)],
                     [(-14.3, -6.04, 74.9), (-18.56, -6.04, 77.35), (-18.56, 6.04, 77.35), (-14.3, 6.04, 74.9)]],
           cap_start=False, cap_end=False, smooth=False)
    for z in (82.0, 84.4):
        m.box('joint', -18.56, -6.5, -6.04, 6.04, z, z + 0.15)
    # Cab plinth (the shaft, 3.5 m clear of the roofs), splayed octagonal cab, grey cornice, white radome.
    m.loft('glass', [octo(89.5, 4.9), octo(94.0, 6.5)], cap_start=False, cap_end=False, smooth=False)
    m.loft('cmull', [octo(89.3, 5.6), octo(89.5, 5.6)], smooth=False)
    for p, q in zip(octo(89.5, 4.92), octo(94.0, 6.52)):
        m.cyl('cmull', p, q, 0.1, seg=4, caps=False, smooth=False)
    # Light 1 m roof fascia, a light drum (~0.55x the cab) and a large white radome (~6 m) on it.
    m.loft('cornice', [octo(94.0, 6.2), octo(94.1, 6.9), octo(95.1, 6.9)], smooth=False)
    m.cyl('drum', (0, 0, 95.1), (0, 0, 96.1), 3.5, seg=16, smooth=False)
    secs = []
    for k in range(7):
        phi = k * (math.pi / 2) / 7
        rr, z = 3.0 * math.cos(phi), 96.1 + (H - 96.1) * math.sin(phi)
        secs.append([(rr * math.cos(i * math.tau / 16), rr * math.sin(i * math.tau / 16), z) for i in range(16)])
    m.loft('radome', secs, cap_start=False)
    # Whip antennas round the roof edge stay under the 98 m radome top (the published height).
    for x, y, top in [(6.0, 2.4, 98.0), (-5.8, 2.8, 97.4), (-2.4, -6.0, 97.8), (3.2, -5.6, 97.2), (-6.0, -2.0, 98.0),
                      (5.2, -3.8, 96.9), (-1.0, 6.2, 97.5)]:
        m.cyl('mast', (x, y, 95.1), (x, y, top), 0.15, seg=4, smooth=False)
    rot = Matrix.Rotation(YAW, 3, 'Z')
    for bm, _, _ in m.parts:
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0.0, 0.0, 0.0), matrix=rot)
    m.export({'class': 'landmark', 'height': H,
              'sources': ['https://en.wikipedia.org/wiki/John_F._Kennedy_International_Airport',
                          'https://www.openstreetmap.org/node/5561856349',
                          'https://commons.wikimedia.org/wiki/File:JFK_Airport_Tower_02.JPG',
                          'https://commons.wikimedia.org/wiki/File:ControlTowerJFK-July2012-01.JPG']})
