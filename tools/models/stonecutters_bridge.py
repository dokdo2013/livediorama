"""Stonecutters Bridge (昂船洲大橋, Hong Kong) tower: a tapering single pole, concrete below and
stainless-steel skinned above.

Sources and approximation limits: docs/fidelity/hong-kong-port.md.

Published: towers 298 m (zh.wikipedia), 73.5 m clearance, main span 1,018 m and 1,596 m with the
side spans; tower base 24 m x 18 m tapering to 7 m diameter at the top, concrete to +175 m and a
duplex stainless-steel skin over the top 120 m (en.wikipedia, Arup). Read from the Commons photo
(ref-Stonecutters_Bridge): pale grey to white round poles ending in a slender needle, two cable
planes. Which base dimension runs along the bridge, the footing block and the needle are estimates.

Exported in two pieces cut at the deck surface (like busan_bridge.py):
  landmark-stonecutters-bridge-pylon-lower  (ground .. deck)
  landmark-stonecutters-bridge-pylon-upper  (deck .. top)
Axes follow src/renderer/diorama/cable-stayed.ts: +X along the bridge, +Y across, +Z up.
"""
import math
from ldm import Model
from busan_bridge import clip

# Keep in step with STONECUTTERS_BRIDGE in src/renderer/diorama/cable-stayed.ts.
NAME = 'landmark-stonecutters-bridge-pylon'
HEIGHT = 298.0
DECK = 77.0
SKIN = 175.0
TOP_R = 3.5
NEEDLE = 290.0
BASE = (12.0, 9.0)  # half sizes along / across at the foot (24 x 18 m)


def ellipse(z, rx, ry, n=20):
    return [(rx * math.cos(2 * math.pi * i / n), ry * math.sin(2 * math.pi * i / n), z) for i in range(n)]


def radii(z):
    t = min(1.0, z / NEEDLE)
    return BASE[0] + (TOP_R - BASE[0]) * t, BASE[1] + (TOP_R - BASE[1]) * t


def tower(name):
    m = Model(name, [
        ('concrete', '#c9d0d4', 'light'),
        ('steel', '#dce1e4', 'light'),
        ('footing', '#9fa4a6', 'solid'),
        ('beacon', '#e2412f', 'light'),
    ])
    m.box('footing', -16, 16, -13, 13, 0, 4, bevel=0.6)
    zs = [4, 40, 80, 120, SKIN]
    m.loft('concrete', [ellipse(z, *radii(z)) for z in zs], smooth=True)
    zs = [SKIN, 220, 260, NEEDLE]
    m.loft('steel', [ellipse(z, *radii(z)) for z in zs], smooth=True)
    # Faint joint where the steel skin starts.
    rx, ry = radii(SKIN)
    m.loft('footing', [ellipse(SKIN - 0.5, rx + 0.12, ry + 0.12), ellipse(SKIN + 0.5, rx + 0.12, ry + 0.12)], smooth=True)
    m.loft('steel', [ellipse(NEEDLE, TOP_R, TOP_R, 12), ellipse(HEIGHT - 1.2, 0.9, 0.9, 12)], smooth=True)
    m.box('beacon', -0.6, 0.6, -0.6, 0.6, HEIGHT - 1.2, HEIGHT)
    return m


def build():
    sources = [
        'https://zh.wikipedia.org/wiki/昂船洲大橋',
        'https://en.wikipedia.org/wiki/Stonecutters_Bridge',
        'https://www.openstreetmap.org/relation/4045407',
    ]
    lower = tower(NAME + '-lower')
    clip(lower, DECK, keep_above=False)
    lower.export({'class': 'landmark', 'height': DECK, 'sources': sources})
    upper = tower(NAME + '-upper')
    clip(upper, DECK, keep_above=True)
    upper.export({'class': 'landmark', 'height': HEIGHT, 'sources': sources})
