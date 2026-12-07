"""Sydney Harbour Bridge: two-hinged steel through-arch, granite-faced abutment towers and four pylons.

Sources and approximation limits: docs/fidelity/sydney-harbour.md.

Published (English Wikipedia, Sydney Harbour Bridge): arch span 503 m, summit 134 m above mean sea level,
two 28-panel arch trusses 18 m deep at the centre and 57 m at the ends next to the pylons, four 89 m
granite-faced pylons, deck 48.8 m wide, clearance 49 m at mid-span, 8 road lanes and 2 rail tracks.
OSM ways 142518160-142518163 map the four pylon tops (25 x 10 m, min_height 59 m, height 89 m) and put the
pylon pairs 565 m apart along the bridge axis and 41 m apart across it.

Estimates (photos, not drawings): truss planes 30 m apart, chord and web sizes, bearing height 6 m, deck
surface 59 m (the mapped pylon tops start at 59 m), abutment tower size, pylon top steps.

The 618 m model is exported as seven pieces along the axis (the rail tracks run on the western side only,
so the two halves are not mirror images and each piece has its own file). One sprite for the whole bridge
would exceed the shared baker's 1024 px cap and lose detail at close zoom.
  s-end u -309..-214 (abutment tower, pylon pair, arch ends)   s-outer -214..-140   s-inner -140..-55
  crown -55..55   n-inner 55..140   n-outer 140..214   n-end 214..309
Each piece is anchored at its centre and cut at the deck surface into `-lower` (drawn before the road deck)
and `-upper` (drawn after the deck and its traffic).

Axes (src/renderer/diorama/harbor-landmarks.ts): +X along the bridge toward the north (Milsons Point) end,
+Y across the deck, +Z up, z = 0 mean sea level, origin at the piece's anchor on the axis.
"""
import math
import bmesh
from ldm import Model

NAME = "landmark-syd-harbour-bridge"
SPAN = 503.0            # between the bearings (published)
HALF = SPAN / 2
PANELS = 28             # per truss (published)
PANEL = SPAN / PANELS
CROWN_TOP = 134.0       # top chord at the crown (published summit)
DEPTH_CROWN = 18.0      # truss depth at the crown (published)
DEPTH_END = 57.0        # truss depth at the ends (published)
BEARING_Z = 6.0         # bottom chord at the bearing pin (estimate)
DECK = 59.0             # road surface (mapped pylon tops start at 59 m; clearance 49 m to the deck underside)
TRUSS_Y = 15.0          # half distance between the two truss planes (estimate, photos)
DECK_HALF = 24.4        # 48.8 m deck (published)
PYLON_U = 282.7         # pylon centre from mid-span (OSM, 565.4 m between the pairs)
PYLON_Y = 20.4          # pylon centre from the axis (OSM, 40.8-41.5 m between a pair)
PYLON_TOP = 89.0        # published
# Keep in step with SYDNEY_BRIDGE_PIECES in src/renderer/diorama/harbor-landmarks.ts.
PIECES = {"s-end": (-309.5, -214.0), "s-outer": (-214.0, -140.0), "s-inner": (-140.0, -55.0),
          "crown": (-55.0, 55.0), "n-inner": (55.0, 140.0), "n-outer": (140.0, 214.0), "n-end": (214.0, 309.5)}

SLOTS = [
    ("steel", "#6d7277", "solid"),
    ("steelLight", "#868b90", "solid"),
    ("granite", "#cfc7b6", "light"),
    ("graniteDark", "#a59d8c", "solid"),
    ("deck", "#8d9093", "solid"),
    ("rail", "#57514b", "solid"),
    ("window", "#3a3d42", "dark"),
    ("beacon", "#e2412f", "light"),
]


def bottom(u):
    """Bottom chord height at distance u from mid-span (parabola through the bearing and the crown)."""
    a = CROWN_TOP - DEPTH_CROWN
    return BEARING_Z + (a - BEARING_Z) * (1 - (u / HALF) ** 2)


def top(u):
    b = BEARING_Z + DEPTH_END
    return b + (CROWN_TOP - b) * (1 - (u / HALF) ** 2)


def beam(m, slot, p0, p1, r):
    """A square member between two points (4-sided tube)."""
    if math.dist(p0, p1) < 1e-3:
        return
    m.cyl(slot, p0, p1, r, seg=4, caps=False, smooth=False)


def truss(m):
    """Both arch trusses over the whole span, laterals, hangers and the deck girder."""
    us = [-HALF + i * PANEL for i in range(PANELS + 1)]
    for y in (TRUSS_Y, -TRUSS_Y):
        for i in range(PANELS):
            u0, u1 = us[i], us[i + 1]
            beam(m, "steel", (u0, y, top(u0)), (u1, y, top(u1)), 1.9)
            beam(m, "steel", (u0, y, bottom(u0)), (u1, y, bottom(u1)), 2.2)
            # Pratt-style web: diagonals fall toward mid-span, as on the photographs.
            if abs(u0) > abs(u1):
                beam(m, "steelLight", (u0, y, top(u0)), (u1, y, bottom(u1)), 0.75)
            else:
                beam(m, "steelLight", (u0, y, bottom(u0)), (u1, y, top(u1)), 0.75)
        for u in us:
            beam(m, "steelLight", (u, y, bottom(u)), (u, y, top(u)), 0.9)
            # Hangers down to the deck where the arch is above it.
            if bottom(u) > DECK + 1.5:
                beam(m, "steelLight", (u, y, bottom(u) - 0.5), (u, y, DECK - 0.4), 0.55)
    # Top and bottom laterals: a cross beam at every panel point, X bracing in every second panel.
    for i, u in enumerate(us):
        beam(m, "steel", (u, TRUSS_Y, top(u)), (u, -TRUSS_Y, top(u)), 0.8)
        beam(m, "steel", (u, TRUSS_Y, bottom(u)), (u, -TRUSS_Y, bottom(u)), 0.8)
        if i < PANELS and i % 2 == 0:
            u1 = us[i + 1]
            beam(m, "steelLight", (u, TRUSS_Y, top(u)), (u1, -TRUSS_Y, top(u1)), 0.45)
            beam(m, "steelLight", (u, -TRUSS_Y, top(u)), (u1, TRUSS_Y, top(u1)), 0.45)
    # Deck girder under the road surface across the whole span, rail tracks on the western side.
    m.box("deck", -310, 310, -DECK_HALF, DECK_HALF, DECK - 3.2, DECK - 0.35)
    for y in (17.2, 21.6):
        m.box("rail", -310, 310, y - 1.8, y + 1.8, DECK - 0.35, DECK - 0.15)
    # End panels: the top chord runs on level from the end post to the pylon's inner face (photos).
    face = PYLON_U - 12.6
    for s in (1, -1):
        for y in (TRUSS_Y, -TRUSS_Y):
            beam(m, "steel", (s * HALF, y, top(HALF)), (s * face, y, top(HALF)), 1.9)
            beam(m, "steelLight", (s * face, y, top(HALF)), (s * face, y, DECK), 0.9)
            beam(m, "steelLight", (s * HALF, y, bottom(HALF)), (s * face, y, top(HALF)), 0.75)


def abutment_and_pylons(m, s):
    """Abutment tower and pylon pair at the end where u has sign s."""
    u0, u1 = s * 254.0, s * 309.0
    lo, hi = min(u0, u1), max(u0, u1)
    m.box("graniteDark", lo, hi, -27.5, 27.5, 0.0, 4.0, bevel=0.6)
    m.box("granite", lo + 1.0, hi - 1.0, -26.5, 26.5, 4.0, DECK - 3.2, bevel=0.4)
    # Bearing seats under the bottom chords.
    for y in (TRUSS_Y, -TRUSS_Y):
        m.box("graniteDark", s * HALF - 4, s * HALF + 4, y - 4.5, y + 4.5, 0.0, BEARING_Z, bevel=0.3)
    for y in (PYLON_Y, -PYLON_Y):
        c = s * PYLON_U
        # Plinth at deck level, shaft with tall recessed arches, stepped cap (photos).
        m.box("granite", c - 13.6, c + 13.6, y - 5.9, y + 5.9, DECK - 3.2, DECK + 5.0, bevel=0.3)
        m.box("granite", c - 12.6, c + 12.6, y - 5.1, y + 5.1, DECK + 5.0, PYLON_TOP - 6.5, bevel=0.2)
        m.box("granite", c - 11.6, c + 11.6, y - 4.6, y + 4.6, PYLON_TOP - 6.5, PYLON_TOP - 3.0, bevel=0.2)
        m.box("granite", c - 9.8, c + 9.8, y - 3.9, y + 3.9, PYLON_TOP - 3.0, PYLON_TOP - 0.6, bevel=0.2)
        m.box("graniteDark", c - 8.8, c + 8.8, y - 3.4, y + 3.4, PYLON_TOP - 0.6, PYLON_TOP)
        for side in (1, -1):
            # Two tall arched openings on the long faces, one on each end face.
            for k in (-1, 1):
                m.box("window", c + k * 5.6 - 2.1, c + k * 5.6 + 2.1, y + side * 5.1 - 0.12, y + side * 5.1 + 0.12,
                      DECK + 9.0, PYLON_TOP - 11.0)
            m.box("window", c + side * 12.6 - 0.12, c + side * 12.6 + 0.12, y - 1.9, y + 1.9, DECK + 9.0, PYLON_TOP - 11.0)


def clip(m, normal, value, keep_above):
    """Cut every part with the plane normal . p = value, keep one side and close the cut."""
    co = tuple(n * value for n in normal)
    for bm, _slot, _smooth in m.parts:
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
        res = bmesh.ops.bisect_plane(bm, geom=geom, plane_co=co, plane_no=normal,
                                     clear_inner=keep_above, clear_outer=not keep_above)
        cut = [e for e in res["geom_cut"] if isinstance(e, bmesh.types.BMEdge)]
        if cut:
            bmesh.ops.holes_fill(bm, edges=cut, sides=0)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    m.parts = [p for p in m.parts if len(p[0].faces) > 0]


def shift(m, dx):
    for bm, _slot, _smooth in m.parts:
        for v in bm.verts:
            v.co.x -= dx


def piece(key, part):
    lo, hi = PIECES[key]
    anchor = (lo + hi) / 2
    m = Model(f"{NAME}-{key}-{part}", SLOTS)
    truss(m)
    abutment_and_pylons(m, 1)
    abutment_and_pylons(m, -1)
    clip(m, (1, 0, 0), lo, keep_above=True)
    clip(m, (1, 0, 0), hi, keep_above=False)
    clip(m, (0, 0, 1), DECK, keep_above=(part == "upper"))
    shift(m, anchor)
    return m


def build():
    sources = [
        "https://en.wikipedia.org/wiki/Sydney_Harbour_Bridge",
        "https://www.openstreetmap.org/way/142518160",
        "https://www.openstreetmap.org/way/142518162",
    ]
    for key in PIECES:
        for part in ("lower", "upper"):
            m = piece(key, part)
            m.export({"class": "landmark", "height": CROWN_TOP, "sources": sources})
