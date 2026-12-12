"""Busan Harbor Bridge (부산항대교) pylon: an inverted-Y (A-shaped) concrete tower.

Sources and approximation limits: docs/fidelity/busan-north-port.md.

Published: overall pylon height about 190 m, cable-stayed section 1,114 m in spans
60 + 227 + 540 + 227 + 60 m, navigation clearance 60-64 m, pale grey-beige concrete.
Leg splay, the height where the legs join, section sizes and the footing are photo estimates.

The pylon is exported in two pieces cut at the deck surface, so the runtime can paint the part
below the deck before the deck (footing, lower legs, strut) and the part above it after:
  landmark-busan-harbor-bridge-pylon-lower  (sea .. deck)
  landmark-busan-harbor-bridge-pylon-upper  (deck .. top)

Axes follow the runtime placement record (src/renderer/diorama/cable-stayed.ts):
  +X = along the bridge (toward Gamman / north-east), +Y = across the deck, +Z up,
  z = 0 is the sea surface under the pylon centre.
"""
import bmesh
from ldm import Model

# Keep in step with BUSAN_PYLON_SHAPE and BUSAN_HARBOR_BRIDGE in src/renderer/diorama/cable-stayed.ts.
NAME = 'landmark-busan-harbor-bridge-pylon'
HEIGHT = 190.0          # pylon top above the sea (published, approximate)
DECK = 64.0             # deck surface (published clearance 64 m ko / 60 m ja)
FOOTING_TOP = 6.0       # pile cap above the sea (estimate)
LEG_BASE_Y = 30.0       # leg centre line offset at the footing (estimate)
JOIN_Z = 132.0          # where the two legs meet the single upper shaft (estimate)
JOIN_Y = 3.6            # leg centre line offset where it enters the shaft
CROSSBEAM = (55.0, 61.0)  # under-deck strut; deck girder sits on it


def rect(cx, cy, z, hx, hy):
    """Axis-aligned rectangle section around (cx, cy) at height z, counter-clockwise."""
    return [(cx - hx, cy - hy, z), (cx + hx, cy - hy, z), (cx + hx, cy + hy, z), (cx - hx, cy + hy, z)]


def leg_y(z):
    t = (z - FOOTING_TOP) / (JOIN_Z - FOOTING_TOP)
    return LEG_BASE_Y + (JOIN_Y - LEG_BASE_Y) * t


def pylon(name):
    # Concrete is a 'light' slot: the baker shades it softly (0.72-1.0) so the pale concrete
    # reads pale instead of the dark side faces a 'solid' slot gets.
    m = Model(name, [
        ('concrete', '#e4ded0', 'light'),
        ('footing', '#b4aea2', 'solid'),
        ('seam', '#b9b3a6', 'light'),
        ('beacon', '#e2412f', 'light'),
    ])
    m.box('footing', -15, 15, -40, 40, 0, FOOTING_TOP, bevel=0.8)
    for side in (1, -1):
        m.loft('concrete', [
            rect(0, side * LEG_BASE_Y, FOOTING_TOP, 5.4, 4.2),
            rect(0, side * leg_y((FOOTING_TOP + JOIN_Z) / 2), (FOOTING_TOP + JOIN_Z) / 2, 4.8, 3.7),
            rect(0, side * JOIN_Y, JOIN_Z, 4.3, 3.2),
        ], smooth=False)
    z0, z1 = CROSSBEAM
    m.box('concrete', -4.0, 4.0, -leg_y(z0), leg_y(z0), z0, z1, bevel=0.3)
    m.loft('concrete', [
        rect(0, 0, JOIN_Z - 8, 5.6, 6.4),
        rect(0, 0, JOIN_Z + 4, 5.5, 5.2),
        rect(0, 0, HEIGHT - 2.2, 4.6, 3.8),
    ], smooth=False)
    m.box('concrete', -4.9, 4.9, -4.1, 4.1, HEIGHT - 2.2, HEIGHT - 1.2)
    m.box('beacon', -0.7, 0.7, -0.7, 0.7, HEIGHT - 1.2, HEIGHT)
    # Cable anchor housings. The real pylon carries two fans of stays that leave the shaft above the
    # deck and arrive at a saddle band near the top; without them the tower reads as a plain concrete
    # A-frame and the deck cables appear to end in mid-air. v1 of this model had no anchors at all
    # (kept at public/models/history/...__v1.ldm). Heights follow the forced-arrangement spacing of a
    # 540 m main span: the lowest stay sits just above the deck, the highest under the cap.
    # Thin bands rather than boxes: the model ships inside a 20 KB budget (tests/busan-harbor-bridge),
    # and six boxes on two faces took it to 41.7 KB.
    for i in range(5):
        z = DECK + 12.0 + i * 20.0
        if z > HEIGHT - 14.0:
            break
        t = (z - (JOIN_Z + 4)) / max(1.0, (HEIGHT - 2.2 - (JOIN_Z + 4)))
        hy = 5.2 + (3.8 - 5.2) * min(1.0, max(0.0, t)) + 0.5
        m.box('seam', -1.5, 1.5, -hy, hy, z, z + 0.7, seg=0)
    # Faint lift lines on the shaft, as on the photos.
    for z in (150.0, 170.0):
        t = (z - (JOIN_Z + 4)) / (HEIGHT - 2.2 - (JOIN_Z + 4))
        hx = 5.5 + (4.6 - 5.5) * t + 0.08
        hy = 5.2 + (3.8 - 5.2) * t + 0.08
        m.box('seam', -hx, hx, -hy, hy, z, z + 0.35)
    return m


def clip(m, z, keep_above):
    """Cut every part at height z, keep one side and close the cut."""
    for bm, _slot, _smooth in m.parts:
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
        res = bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0, 0, z), plane_no=(0, 0, 1),
                                     clear_inner=keep_above, clear_outer=not keep_above)
        cut = [e for e in res['geom_cut'] if isinstance(e, bmesh.types.BMEdge)]
        if cut:
            bmesh.ops.holes_fill(bm, edges=cut, sides=0)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    m.parts = [p for p in m.parts if len(p[0].faces) > 0]


def build():
    sources = [
        'https://ko.wikipedia.org/wiki/부산항대교',
        'https://ja.wikipedia.org/wiki/釜山港大橋',
        'https://zh.wikipedia.org/wiki/釜山港大桥',
        'https://www.openstreetmap.org/way/496277561',
    ]
    lower = pylon(NAME + '-lower')
    clip(lower, DECK, keep_above=False)
    lower.export({'class': 'landmark', 'height': DECK, 'sources': sources})
    upper = pylon(NAME + '-upper')
    clip(upper, DECK, keep_above=True)
    upper.export({'class': 'landmark', 'height': HEIGHT, 'sources': sources})
