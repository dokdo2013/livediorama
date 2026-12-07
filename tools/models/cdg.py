"""Paris-Charles de Gaulle "Tour Sud" (south control tower, T2 side), photo-derived massing.

Evidence (docs/fidelity/paris-cdg.md):
- Position: OSM way 52667314 (aeroway=tower, name=Tour Sud), footprint ~10.9 x 10.5 m (area 92 m2).
- Height: French Wikipedia "La tour sud, haute de 75 m" (tour nord 92 m, vigie aire de trafic 60 m).
  OSM way 52667314 carries height=80 (no source tag for the height). Photo scale with the OSM shaft width
  gives ~69-72 m to the top of the saucer, so the saucer top is modelled at 72 m and the antennas reach 75 m.
- Commons photos (Paris Charles de Gaulle Airport Control Tower 2022, CDG Air traffic Control Tower August
  2022 3, Paris-Charles de Gaulle Airport control tower 2017 x2, Tour de controle juin 2023): a 16-sided
  shaft clad in translucent sea-green fritted glass on a square aluminium grid, a lit core showing as a
  brighter stripe on one face, a two-tier tulip-flared dark-green cab, a pale opaque band over the cab, a white
  drum in an open neck ringed by raking struts, and a huge thin off-white saucer about twice the shaft width.
Widths and band heights are photo estimates. Axes: +X east, +Y north, +Z up.
"""
import math
from ldm import Model

N = 16
R = 5.45  # 10.9 m shaft (OSM footprint)
PH = math.pi / N  # vertices off the axes, so one face looks straight north


def ring(z, r, n=N, phase=PH):
    return [(r * math.cos(phase + i * math.tau / n), r * math.sin(phase + i * math.tau / n), z) for i in range(n)]


def panel(m, slot, ang, hw, z0, z1, r0, r1):
    """A thin flat panel on the face whose outward normal points at `ang`."""
    dx, dy = math.cos(ang), math.sin(ang)
    tx, ty = -dy, dx
    sec = lambda z: [(r0 * dx - hw * tx, r0 * dy - hw * ty, z), (r1 * dx - hw * tx, r1 * dy - hw * ty, z),
                     (r1 * dx + hw * tx, r1 * dy + hw * ty, z), (r0 * dx + hw * tx, r0 * dy + hw * ty, z)]
    m.loft(slot, [sec(z0), sec(z1)], smooth=False)


def build():
    m = Model('landmark-cdg-tower', [
        ('shaft', '#8c9d97', 'solid'), ('grid', '#b9c0bb', 'solid'), ('core', '#c9d2c4', 'solid'),
        ('louvre', '#a7aca8', 'solid'), ('glass', '#33504a', 'glass'), ('fin', '#b4bcb8', 'solid'),
        ('band', '#9daba6', 'solid'), ('fascia', '#c9ccca', 'solid'), ('drum', '#ecece8', 'solid'),
        ('strut', '#9a9a9a', 'dark'), ('soffit', '#d6d0c4', 'dark'), ('disc', '#e8e5de', 'solid'),
        ('annex', '#9a9890', 'dark'), ('mast', '#c8c8c8', 'solid')])
    face = R * math.cos(math.pi / N)
    half = R * math.sin(math.pi / N)
    # Glass shaft 0-55 m on a uniform aluminium grid: 16 mullions, a transom every 3.6 m, no floor bands.
    m.loft('shaft', [ring(0.0, R), ring(55.0, R)], smooth=False)
    for i in range(N):
        a = PH + i * math.tau / N
        x, y = (R + 0.03) * math.cos(a), (R + 0.03) * math.sin(a)
        m.cyl('grid', (x, y, 0.0), (x, y, 55.0), 0.1, seg=4, caps=False, smooth=False)
    for k in range(1, 16):
        z = k * 3.6
        m.loft('grid', [ring(z, R + 0.05), ring(z + 0.16, R + 0.05)], cap_start=False, cap_end=False, smooth=False)
    # The lift/stair core shows through the glass as a brighter stripe on the north face.
    panel(m, 'core', math.pi / 2, half * 0.8, 2.0, 54.0, face - 0.02, face + 0.04)
    # One lighter louvre panel at ~0.54 H on the north-east face (the only opaque patch in the photos).
    panel(m, 'louvre', math.pi / 4 + PH, half * 0.8, 37.5, 41.5, face - 0.02, face + 0.06)
    # Tulip cab: the glazing itself flares from the shaft to ~1.11x the shaft at the top, in two tiers.
    m.loft('glass', [ring(55.0, R), ring(59.6, 5.75)], cap_start=False, cap_end=False, smooth=False)
    m.loft('grid', [ring(59.6, 5.8), ring(59.9, 5.82)], cap_start=False, cap_end=False, smooth=False)
    m.loft('glass', [ring(59.9, 5.77), ring(63.7, 6.05)], cap_start=False, cap_end=False, smooth=False)
    # Flush external mullion fins on the flaring glass.
    for (x0, y0, z0), (x1, y1, z1) in zip(ring(55.0, R + 0.06), ring(63.7, 6.11)):
        m.cyl('fin', (x0, y0, z0), (x1, y1, z1), 0.09, seg=4, caps=False, smooth=False)
    # Pale opaque band over the cab, set just inside it, with a thin silver fascia.
    m.loft('band', [ring(63.7, 6.05), ring(63.9, 5.75), ring(65.4, 5.75)], cap_start=False, smooth=False)
    m.loft('fascia', [ring(65.4, 5.95), ring(65.7, 5.95)], smooth=False)
    # Open neck: a white drum with a domed top (~0.43x the shaft) inside a ring of eight raking struts.
    m.cyl('drum', (0, 0, 65.7), (0, 0, 67.4), 2.35, seg=16, smooth=True)
    secs = []
    for k in range(5):
        phi = k * (math.pi / 2) / 5
        secs.append(ring(67.4 + 1.1 * math.sin(phi), 2.35 * math.cos(phi), 16, 0.0))
    m.loft('drum', secs, cap_start=False, smooth=True)
    tan12 = math.tan(math.radians(12))
    soff = lambda r: 68.75 + (r - 3.0) * tan12 if r > 3.0 else 68.75
    for i in range(8):
        a = i * math.tau / 8 + PH
        c, s = math.cos(a), math.sin(a)
        # Y-struts end on the soffit plane, never through the saucer.
        m.cyl('strut', (5.6 * c, 5.6 * s, 65.7), (4.0 * c, 4.0 * s, soff(4.0)), 0.18, seg=4, smooth=False)
        m.cyl('strut', (5.2 * c, 5.2 * s, 66.4), (7.0 * c, 7.0 * s, soff(7.0)), 0.15, seg=4, smooth=False)
    # Saucer ~22 m across: shallow 12-degree soffit cone to a 0.7 m off-white rim, top rising gently to the hub.
    m.loft('soffit', [ring(68.75, 3.0, 32, 0.0), ring(soff(11.0), 11.0, 32, 0.0)], cap_start=True, cap_end=False, smooth=False)
    for r in (6.2, 8.7):
        z = soff(r)
        m.loft('grid', [ring(z - 0.05, r - 0.1, 32, 0.0), ring(z + 0.01, r + 0.1, 32, 0.0)],
               cap_start=False, cap_end=False, smooth=False)
    rim = soff(11.0)
    m.loft('disc', [ring(rim, 11.0, 32, 0.0), ring(rim + 0.7, 11.0, 32, 0.0), ring(rim + 1.15, 6.5, 32, 0.0),
                    ring(rim + 1.4, 1.0, 32, 0.0)], cap_start=False, smooth=False)
    top = rim + 1.4
    # Rooftop whip antennas (the tallest, off-centre near the rim, carries the published 75 m).
    for x, y, h in [(6.4, 1.2, 75.0), (-4.8, 4.0, 74.0), (-1.0, -6.2, 73.6)]:
        m.cyl('mast', (x, y, top - 0.6), (x, y, h), 0.16, seg=4, smooth=False)
    # Low grey one-storey annex on the north side of the pad.
    m.box('annex', -3.0, 3.0, face, face + 5.0, 0.0, 3.5)
    m.export({'class': 'landmark', 'height': 75.0, 'heightApproximate': True,
              'sources': ['https://fr.wikipedia.org/wiki/A%C3%A9roport_de_Paris-Charles-de-Gaulle',
                          'https://www.openstreetmap.org/way/52667314',
                          'https://commons.wikimedia.org/wiki/File:Paris_Charles_de_Gaulle_Airport_Control_Tower.jpg',
                          'https://commons.wikimedia.org/wiki/File:CDG_Air_traffic_Control_Tower,_August_2022_3.jpg']})
