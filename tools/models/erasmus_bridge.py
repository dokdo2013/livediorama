"""Erasmusbrug (Rotterdam): the bent asymmetric steel pylon, its horizontal base and the back-stay pier.

Sources and approximation limits: docs/fidelity/rotterdam-port.md.

Published (Dutch and English Wikipedia, Erasmusbrug): 802 m long, 33.8 m wide, cable-stayed section 284 m with
a single 139 m bent asymmetric steel pylon ("De Zwaan"), an 89 m bascule span at the southern end, clearance
12.5 m (NAP), 16 pairs of front stays and two sets of back stays, pale blue paint that reads white, lit white
at night. OSM: bridge outline way 315069701; the pylon stands on pier way 448910879, the horizontal base ends on
pier way 448910880 (106 m south-east of it), the main span ends on pier way 931083211 (281 m north-west).

Photo readings (Commons, docs/fidelity/rotterdam-port.md): the lower pylon leans about 20 deg away from the
main span from a footing below the deck up to a knee at 55-58 % of the height; above the knee the shaft is
nearly vertical; the top is cut on a slant with its high point on the main-span side; the front stays anchor
on the main-span face between about 55 % and 93 % of the height; the back stays leave just below the top and
land on the pier at the south end of the horizontal base, which runs at deck level as a deep side girder.
Not seen on the photographs (all side views): whether the lower pylon has one leg or two. The model uses two
legs straddling the deck that join at the knee, the commonly published inverted-Y form; treat it as unverified.

Axes (src/renderer/diorama/harbor-landmarks.ts): +X along the bridge toward the main span (north-west),
+Y to the left, +Z up, z = 0 the river, origin at the pylon pier. Exported as `-lower` (river to deck surface)
and `-upper` (deck surface to the top).
"""
import bmesh
from ldm import Model

NAME = "landmark-rtm-erasmus-pylon"
HEIGHT = 139.0          # published
DECK = 15.0             # deck surface: 12.5 m clearance (published) + girder depth (estimate)
KNEE_Z = 78.0           # 56 % of the height (photos)
KNEE_X = -28.0          # 20 deg lean away from the main span over the lower part (photos)
TOP_X = -31.0           # slight further lean above the knee (photos)
LEG_Y = 23.5            # leg centre line at the footing, either side of the 33.8 m deck (estimate)
BASE_END = -106.0       # south-east end of the horizontal base: pier way 448910880 (OSM)

SLOTS = [
    ("steel", "#dce3ea", "light"),
    ("steelShade", "#c4ced8", "light"),
    ("concrete", "#9a9c98", "solid"),
    ("anchor", "#aeb8c2", "solid"),
    ("beacon", "#e2412f", "light"),
]


def rect(cx, cy, z, hx, hy):
    return [(cx - hx, cy - hy, z), (cx + hx, cy - hy, z), (cx + hx, cy + hy, z), (cx - hx, cy + hy, z)]


def lerp(a, b, t):
    return a + (b - a) * t


def pylon(name):
    m = Model(name, SLOTS)
    # Footing pier (OSM way 448910879 is about 41 x 52 m) and the back-stay pier at the end of the base.
    m.box("concrete", -16, 16, -27, 27, 0.0, 5.0, bevel=0.6)
    m.box("concrete", BASE_END - 6, BASE_END + 6, -19, 19, 0.0, DECK - 7.5, bevel=0.4)
    # Two lower legs leaning away from the main span, joining at the knee.
    for s in (1, -1):
        secs = []
        for t in (0.0, 0.35, 0.7, 1.0):
            z = lerp(5.0, KNEE_Z, t)
            secs.append(rect(lerp(0.0, KNEE_X, t), s * lerp(LEG_Y, 2.6, t), z, lerp(10.0, 4.2, t), lerp(2.6, 2.2, t)))
        m.loft("steel", secs, smooth=False)
    # Knee block where the legs meet the shaft.
    m.loft("steel", [rect(KNEE_X, 0, KNEE_Z - 6, 4.6, 5.2), rect(KNEE_X - 0.4, 0, KNEE_Z + 4, 4.5, 3.0)], smooth=False)
    # Upper shaft: nearly vertical, tapering, top cut on a slant (high on the main-span side).
    hx0, hx1 = 4.4, 3.2
    top_hi, top_lo = HEIGHT, HEIGHT - 6.0
    m.loft("steel", [
        rect(KNEE_X - 0.4, 0, KNEE_Z + 4, hx0, 2.6),
        rect(lerp(KNEE_X, TOP_X, 0.5), 0, (KNEE_Z + top_lo) / 2, (hx0 + hx1) / 2, 2.3),
        [(TOP_X - hx1, -2.0, top_lo), (TOP_X + hx1, -2.0, top_hi), (TOP_X + hx1, 2.0, top_hi), (TOP_X - hx1, 2.0, top_lo)],
    ], smooth=False)
    # Stay anchorage strip on the main-span face (55-93 % of the height) and the back-stay head.
    z0, z1 = 0.55 * HEIGHT, 0.93 * HEIGHT
    xa = lambda z: lerp(KNEE_X - 0.4, TOP_X, (z - KNEE_Z - 4) / (top_lo - KNEE_Z - 4)) + lerp(hx0, hx1, (z - KNEE_Z - 4) / (top_lo - KNEE_Z - 4))
    m.loft("anchor", [rect(xa(z0) + 0.35, 0, z0, 0.5, 1.6), rect(xa(z1) + 0.35, 0, z1, 0.5, 1.4)], smooth=False)
    m.box("anchor", TOP_X - hx1 - 0.8, TOP_X - hx1 + 0.4, -1.8, 1.8, 0.88 * HEIGHT, 0.94 * HEIGHT)
    m.box("beacon", TOP_X + hx1 - 1.2, TOP_X + hx1, -0.6, 0.6, top_hi, top_hi + 1.0)
    # Horizontal base: a deep side girder each side at deck level, from the pylon to the back-stay pier,
    # deeper at the pylon (9 m) than at its end (6 m); cross girders at both ends.
    for s in (1, -1):
        y = s * 15.6
        secs = []
        for x, depth in ((6.0, 9.0), (BASE_END, 6.0)):
            secs.append([(x, y - 1.4, DECK - depth), (x, y + 1.4, DECK - depth), (x, y + 1.4, DECK - 0.1), (x, y - 1.4, DECK - 0.1)])
        m.loft("steel", secs, smooth=False)
    m.box("steelShade", -6, 6, -15.6, 15.6, DECK - 6.0, DECK - 0.6)
    m.box("steelShade", BASE_END - 3, BASE_END + 3, -15.6, 15.6, DECK - 6.0, DECK - 0.6)
    return m


def clip(m, z, keep_above):
    for bm, _slot, _smooth in m.parts:
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
        res = bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0, 0, z), plane_no=(0, 0, 1),
                                     clear_inner=keep_above, clear_outer=not keep_above)
        cut = [e for e in res["geom_cut"] if isinstance(e, bmesh.types.BMEdge)]
        if cut:
            bmesh.ops.holes_fill(bm, edges=cut, sides=0)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    m.parts = [p for p in m.parts if len(p[0].faces) > 0]


def build():
    sources = [
        "https://nl.wikipedia.org/wiki/Erasmusbrug",
        "https://en.wikipedia.org/wiki/Erasmusbrug",
        "https://www.openstreetmap.org/way/315069701",
        "https://www.openstreetmap.org/way/448910879",
    ]
    lower = pylon(NAME + "-lower")
    clip(lower, DECK, keep_above=False)
    lower.export({"class": "landmark", "height": DECK, "sources": sources})
    upper = pylon(NAME + "-upper")
    clip(upper, DECK, keep_above=True)
    upper.export({"class": "landmark", "height": HEIGHT, "sources": sources})
