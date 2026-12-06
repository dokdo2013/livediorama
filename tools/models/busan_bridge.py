"""Busan Harbor Bridge (부산항대교) pylon: an inverted-Y (A-shaped) concrete tower.

Sources and approximation limits: docs/fidelity/busan-north-port.md.

Published: overall pylon height about 190 m, cable-stayed section 1,114 m in spans
60 + 227 + 540 + 227 + 60 m, navigation clearance 60-64 m, pale grey-beige concrete.
Leg splay, the height where the legs join, section sizes and the footing are photo estimates.

Axes follow the runtime placement record (src/renderer/diorama/cable-stayed.ts):
  +X = along the bridge (toward Gamman / north-east), +Y = across the deck, +Z up,
  z = 0 is the sea surface under the pylon centre.
"""
from ldm import Model

# Keep in step with BUSAN_PYLON_SHAPE and BUSAN_HARBOR_BRIDGE in src/renderer/diorama/cable-stayed.ts.
HEIGHT = 190.0          # pylon top above the sea (published, approximate)
FOOTING_TOP = 6.0       # pile cap above the sea (estimate)
LEG_BASE_Y = 30.0       # leg centre line offset at the footing (estimate)
JOIN_Z = 132.0          # where the two legs meet the single upper shaft (estimate)
JOIN_Y = 3.6            # leg centre line offset where it enters the shaft
CROSSBEAM = (55.0, 61.0)  # under-deck strut; deck girder sits on it (clearance 60-64 m)


def rect(cx, cy, z, hx, hy):
    """Axis-aligned rectangle section around (cx, cy) at height z, counter-clockwise."""
    return [(cx - hx, cy - hy, z), (cx + hx, cy - hy, z), (cx + hx, cy + hy, z), (cx - hx, cy + hy, z)]


def build():
    m = Model('landmark-busan-harbor-bridge-pylon', [
        ('concrete', '#d9d3c5', 'solid'),
        ('footing', '#aaa498', 'solid'),
        ('seam', '#9d978b', 'dark'),
        ('beacon', '#e2412f', 'light'),
    ])

    # Pile cap / footing sitting on the sea.
    m.box('footing', -14, 14, -38, 38, 0, FOOTING_TOP, bevel=0.8)

    # Two inclined legs (straight, tapering), from the footing to the shaft.
    for side in (1, -1):
        m.loft('concrete', [
            rect(0, side * LEG_BASE_Y, FOOTING_TOP, 4.6, 3.4),
            rect(0, side * (LEG_BASE_Y + (JOIN_Y - LEG_BASE_Y) * 0.5), (FOOTING_TOP + JOIN_Z) / 2, 4.1, 3.0),
            rect(0, side * JOIN_Y, JOIN_Z, 3.7, 2.7),
        ], smooth=False)

    # Strut under the deck girder, between the legs.
    def leg_y(z):
        t = (z - FOOTING_TOP) / (JOIN_Z - FOOTING_TOP)
        return LEG_BASE_Y + (JOIN_Y - LEG_BASE_Y) * t
    z0, z1 = CROSSBEAM
    m.box('concrete', -3.4, 3.4, -leg_y(z0), leg_y(z0), z0, z1, bevel=0.3)

    # Single upper shaft (cable anchorage zone), tapering to the top.
    m.loft('concrete', [
        rect(0, 0, JOIN_Z - 8, 4.9, 5.6),
        rect(0, 0, JOIN_Z + 4, 4.8, 4.4),
        rect(0, 0, HEIGHT - 2.2, 4.0, 3.2),
    ], smooth=False)
    # Shallow cap and the red obstruction light on top.
    m.box('concrete', -4.3, 4.3, -3.5, 3.5, HEIGHT - 2.2, HEIGHT - 1.2)
    m.box('beacon', -0.7, 0.7, -0.7, 0.7, HEIGHT - 1.2, HEIGHT)

    # Faint construction joints that read as lift lines on the photos.
    for z in (30.0, 90.0, 150.0, 170.0):
        if z < JOIN_Z:
            for side in (1, -1):
                y = side * leg_y(z)
                m.box('seam', -4.45, 4.45, y - 3.3, y + 3.3, z, z + 0.35)
        else:
            t = (z - (JOIN_Z + 4)) / (HEIGHT - 2.2 - (JOIN_Z + 4))
            hx = 4.8 + (4.0 - 4.8) * t + 0.08
            hy = 4.4 + (3.2 - 4.4) * t + 0.08
            m.box('seam', -hx, hx, -hy, hy, z, z + 0.35)

    m.export({
        'class': 'landmark',
        'height': HEIGHT,
        'sources': [
            'https://ko.wikipedia.org/wiki/부산항대교',
            'https://ja.wikipedia.org/wiki/釜山港大橋',
            'https://zh.wikipedia.org/wiki/釜山港大桥',
            'https://www.openstreetmap.org/way/496277561',
        ],
    })
