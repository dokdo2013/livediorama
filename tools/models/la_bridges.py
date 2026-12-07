"""Los Angeles harbour bridges: Vincent Thomas Bridge tower (steel suspension tower, green) and the
Long Beach International Gateway tower (twin concrete columns, white).

Sources and approximation limits: docs/fidelity/port-of-los-angeles.md.

Published:
- Vincent Thomas Bridge (Wikipedia, Caltrans): suspension bridge, main span 1,500 ft (457 m),
  towers 365 ft (111 m), navigation clearance about 185 ft (56 m), deck 52 ft (16 m) typical.
- Long Beach International Gateway (Wikipedia, Port of Long Beach): cable-stayed, main span
  1,000 ft (305 m), main + back spans 2,000 ft, two 515 ft (157 m) towers of twin concrete
  columns that change from an octagon at the base to a diamond at the top, clearance 205 ft (62 m).
Leg spacing, section sizes, bracing panels, struts and colours are photo estimates.

Both towers export in two pieces cut at the deck surface (`-lower`, `-upper`) like the Busan
pylon, so the runtime paints the part under the deck before the deck and the rest after it.
Axes: +X along the bridge, +Y across the deck, +Z up, z = 0 is the water under the tower centre.
"""
import math
import bmesh
from ldm import Model

# Keep in step with src/renderer/diorama/suspension.ts and the scene's cable-stayed spec.
VTB_NAME = 'landmark-vincent-thomas-tower'
VTB_H = 111.0
VTB_DECK = 62.0      # road surface: 56 m clearance + about 6 m stiffening truss (estimate)
VTB_LEG_Y = 10.0     # leg centre lines = main cable planes (estimate from the 16 m deck)

LBIG_NAME = 'landmark-lb-gateway-tower'
LBIG_H = 157.0
LBIG_DECK = 66.0     # road surface: 62 m clearance + girder depth (estimate)
LBIG_COL_Y = 26.0    # column centre lines outside the six-lane deck (estimate)


def clip(m, z, keep_above):
    for bm, _slot, _smooth in m.parts:
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
        res = bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0, 0, z), plane_no=(0, 0, 1),
                                     clear_inner=keep_above, clear_outer=not keep_above)
        cut = [e for e in res['geom_cut'] if isinstance(e, bmesh.types.BMEdge)]
        if cut:
            bmesh.ops.holes_fill(bm, edges=cut, sides=0)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    m.parts = [p for p in m.parts if len(p[0].faces) > 0]


def rect(cx, cy, z, hx, hy):
    return [(cx - hx, cy - hy, z), (cx + hx, cy - hy, z), (cx + hx, cy + hy, z), (cx - hx, cy + hy, z)]


def strut(m, slot, y0, z0, y1, z1, hx, hz):
    """A brace member between two points on the YZ plane, square section hx (along X)."""
    dy, dz = y1 - y0, z1 - z0
    L = math.hypot(dy, dz)
    ny, nz = -dz / L * hz, dy / L * hz
    secs = []
    for (y, z) in ((y0, z0), (y1, z1)):
        secs.append([(-hx, y + ny, z + nz), (hx, y + ny, z + nz), (hx, y - ny, z - nz), (-hx, y - ny, z - nz)])
    m.loft(slot, secs, smooth=False)


def vtb_tower(name):
    m = Model(name, [
        ('steel', '#3f9a7a', 'solid'),
        ('trim', '#2f7a60', 'solid'),
        ('footing', '#b8b3a8', 'solid'),
        ('beacon', '#e2412f', 'light'),
    ])
    m.box('footing', -9, 9, -16, 16, 0, 5, bevel=0.5)
    for s in (1, -1):
        # Cellular steel leg, slightly tapering, battered a little inward.
        m.loft('steel', [rect(0, s * (VTB_LEG_Y + 0.8), 5, 2.6, 2.0), rect(0, s * VTB_LEG_Y, VTB_H - 2, 2.0, 1.6)], smooth=False)
        m.box('trim', -2.3, 2.3, s * VTB_LEG_Y - 1.9, s * VTB_LEG_Y + 1.9, VTB_H - 2, VTB_H, bevel=0.2)
        # Cable saddle housing on top of the leg.
        m.box('trim', -3.0, 3.0, s * VTB_LEG_Y - 1.4, s * VTB_LEG_Y + 1.4, VTB_H, VTB_H + 1.2, bevel=0.2)
    # Struts: under the deck, at the deck, and the top strut; X bracing in the panels above the deck.
    levels = [30.0, VTB_DECK - 7.5, 80.0, 96.0, VTB_H - 4.0]
    for z in levels:
        m.box('steel', -1.5, 1.5, -VTB_LEG_Y, VTB_LEG_Y, z - 1.2, z + 1.2)
    for za, zb in zip(levels[1:], levels[2:]):
        strut(m, 'steel', -VTB_LEG_Y + 1, za + 1, VTB_LEG_Y - 1, zb - 1, 0.9, 0.6)
        strut(m, 'steel', VTB_LEG_Y - 1, za + 1, -VTB_LEG_Y + 1, zb - 1, 0.9, 0.6)
    m.box('beacon', -0.5, 0.5, VTB_LEG_Y - 0.5, VTB_LEG_Y + 0.5, VTB_H + 1.2, VTB_H + 2.2)
    m.box('beacon', -0.5, 0.5, -VTB_LEG_Y - 0.5, -VTB_LEG_Y + 0.5, VTB_H + 1.2, VTB_H + 2.2)
    return m


def octa_to_diamond(cy, z, r, t):
    """Column section: regular octagon (t = 0) blending into a diamond (t = 1), radius r."""
    pts = []
    for i in range(8):
        a = (i + 0.5) * math.pi / 4
        ox, oy = r * math.cos(a), r * math.sin(a)
        # Diamond: points on the X / Y axes, flat between them.
        k = i // 2
        ang = k * math.pi / 2 + (math.pi / 4 if i % 2 else 0)
        da = (i % 2) * 0.5
        dx = r * math.cos(k * math.pi / 2) * (1 - da) + r * math.cos((k + 1) * math.pi / 2) * da
        dy = r * math.sin(k * math.pi / 2) * (1 - da) + r * math.sin((k + 1) * math.pi / 2) * da
        pts.append((ox * (1 - t) + dx * t, cy + oy * (1 - t) + dy * t, z))
    return pts


def lbig_tower(name):
    m = Model(name, [
        ('concrete', '#ecebe6', 'light'),
        ('seam', '#cfcdc6', 'light'),
        ('footing', '#b4aea2', 'solid'),
        ('beacon', '#e2412f', 'light'),
    ])
    m.box('footing', -12, 12, -(LBIG_COL_Y + 9), LBIG_COL_Y + 9, 0, 5, bevel=0.6)
    for s in (1, -1):
        secs = []
        for z, r, t in ((5, 6.2, 0.0), (40, 5.4, 0.15), (LBIG_DECK, 4.8, 0.35), (110, 4.0, 0.7), (LBIG_H - 3, 3.0, 1.0)):
            secs.append(octa_to_diamond(s * LBIG_COL_Y, z, r, t))
        m.loft('concrete', secs, smooth=False)
        m.loft('concrete', [octa_to_diamond(s * LBIG_COL_Y, LBIG_H - 3, 3.0, 1.0), octa_to_diamond(s * LBIG_COL_Y, LBIG_H, 1.2, 1.0)], smooth=False)
        for z in (95.0, 125.0):
            m.box('seam', -0.2, 0.2, s * LBIG_COL_Y - 4.2, s * LBIG_COL_Y + 4.2, z, z + 0.4)
        m.box('beacon', -0.5, 0.5, s * LBIG_COL_Y - 0.5, s * LBIG_COL_Y + 0.5, LBIG_H, LBIG_H + 1.0)
    # Deck cross beam between the columns (the girder sits on it).
    m.box('concrete', -4.5, 4.5, -LBIG_COL_Y, LBIG_COL_Y, LBIG_DECK - 9, LBIG_DECK - 3, bevel=0.4)
    return m


def build():
    vtb_src = ['https://en.wikipedia.org/wiki/Vincent_Thomas_Bridge', 'https://www.openstreetmap.org/way/1011852501']
    lb_src = ['https://en.wikipedia.org/wiki/Long_Beach_International_Gateway', 'https://www.openstreetmap.org/way/1433959973']
    for name, make, deck, h, src in ((VTB_NAME, vtb_tower, VTB_DECK, VTB_H, vtb_src), (LBIG_NAME, lbig_tower, LBIG_DECK, LBIG_H, lb_src)):
        lower = make(name + '-lower')
        clip(lower, deck, keep_above=False)
        lower.export({'class': 'landmark', 'height': deck, 'sources': src})
        upper = make(name + '-upper')
        clip(upper, deck, keep_above=True)
        upper.export({'class': 'landmark', 'height': h, 'sources': src})
