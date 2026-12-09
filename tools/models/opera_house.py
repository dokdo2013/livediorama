"""Sydney Opera House: the podium on its mapped outline and the three shell groups.

Sources and approximation limits: docs/fidelity/sydney-harbour.md.

Published (English Wikipedia, Sydney Opera House): 183 m long and 120 m wide, highest roof point 67 m above
sea level, the shells are sections of one sphere (radius 75.2 m), the podium is clad in pink Tarana granite,
the shells in glossy white and matte cream tiles.
OSM relation 9596872 (building outline, 58 nodes) gives the podium: simplified to 1.2 m below. Its
minimum-area rectangle is 170 x 114 m with the long axis on bearing 13 deg. OSM building:part ways 690624100
and 690624152 (glass, layer 2) are the north glass walls of the west and east shell groups, OSM rooms
681504477 (Concert Hall), 681504479 (Joan Sutherland Theatre) and 48629177 (Bennelong) place the groups.

Photo readings (Commons photographs, docs/fidelity/sydney-harbour.md): each main group is three shells
opening north toward the harbour, the lowest in front, rising to the south, plus a smaller shell opening
south toward the steps; the east group is about 0.9 of the west group's height; Bennelong is two small
shells at the south-west corner, about 0.4 of the height. Shell spans, widths and the podium top
(15 m: the OSM note says about 10 m, the photographs about 18 m) are estimates.

Axes (src/renderer/diorama/harbor-landmarks.ts): +X along bearing 13 deg (toward the harbour), +Y to the
left (west), +Z up, z = 0 the quay, origin at the centre of the mapped minimum-area rectangle.
"""
import math
import os
import sys

# Run with `blender -b -P tools/models/opera_house.py`: blender does not add this directory to
# sys.path, so `from ldm import Model` failed with ModuleNotFoundError and the model was never
# rebuilt. Same fix nyc_gct.py needed.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bmesh
from ldm import Model

NAME = "landmark-syd-opera-house"
PODIUM = 15.0           # podium top above the quay (estimate between the OSM note and the photographs)
TOP = 67.0              # published highest roof point

# OSM relation 9596872 outline in model axes (metres), simplified to 1.2 m.
OUTLINE = [(84.9, 22.6), (83.9, 3.5), (65.9, -3.3), (64.7, 0.0), (51.4, -5.0), (51.2, -9.6), (73.7, -19.8),
           (74.1, -39.2), (67.0, -57.1), (37.6, -56.9), (22.6, -50.7), (-61.7, -49.6), (-61.7, -39.9),
           (-84.9, -39.4), (-84.5, 46.7), (21.0, 45.8), (35.6, 52.3), (54.6, 51.8), (54.5, 57.1),
           (73.6, 57.1), (80.9, 41.7)]
STEPS_X = -52.0          # the monumental steps rise from the south edge to here (photos)
STEPS_Y = (-39.4, 16.0)  # east of the Bennelong corner

# The bronze glass between the shells was #4a3a2e, effectively near-black, so the cavities between the
# shell groups read as a dark brown lump and the arches as loose holes cut in the podium (2026-07 Sydney
# close review: 'white sails around a brown hole'). Real bronze glass under floodlight is a warm mid
# tone, not black, and the ribbed undersides are cream. Podium walls were a saturated tan that pushed
# the whole building brown, so they are pulled toward the pale granite the podium top uses.
SLOTS = [
    ("tile", "#f7f5f0", "solid"),
    # 0.69/0.82 of the tile tone, so neighbouring shells separate on screen. The close review asked for
    # exactly this: "the contrast between tones is low, so each group still reads as one white mass...
    # add a dark recessed face or glass panel at each shell's open end, plus a dark seam".
    ("tileShade", "#c9c5bb", "solid"),
    ("glass", "#4a3f33", "glass"),   # bronze glass in the open ends and seams: dark, so the sails read
    ("granite", "#c2a48a", "solid"),
    ("graniteDark", "#b39a80", "solid"),
    ("rib", "#e8e3d6", "solid"),
]


def prism(m, slot, ring, z0, z1):
    bm = bmesh.new()
    vs = [bm.verts.new((x, y, z0)) for x, y in ring]
    face = bm.faces.new(vs)
    bmesh.ops.recalc_face_normals(bm, faces=[face])
    if face.normal.z > 0:
        face.normal_flip()
    ext = bmesh.ops.extrude_face_region(bm, geom=[face])
    top = [v for v in ext["geom"] if isinstance(v, bmesh.types.BMVert)]
    for v in top:
        v.co.z = z1
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    m.add_bm(bm, slot)


def clip_x(m, x, keep_above):
    for bm, _slot, _smooth in m.parts:
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
        res = bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(x, 0, 0), plane_no=(1, 0, 0),
                                     clear_inner=keep_above, clear_outer=not keep_above)
        cut = [e for e in res["geom_cut"] if isinstance(e, bmesh.types.BMEdge)]
        if cut:
            bmesh.ops.holes_fill(bm, edges=cut, sides=0)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    m.parts = [p for p in m.parts if len(p[0].faces) > 0]


def section(x, w, h, z0):
    """Pointed-arch cross section of a shell at station x: half width w, apex h above z0."""
    pts = []
    for k in range(7):
        a = k / 6                          # 0 = west foot, 1 = east foot
        s = 1 - abs(2 * a - 1)             # 0 at the feet, 1 at the apex
        y = w * (1 - 2 * a)
        z = z0 + h * (1 - (1 - s) ** 1.6)  # convex flanks meeting in a point
        pts.append((x, y, z))
    return pts


def shell(m, yc, xb, xf, w, h, slot="tile", tone=0):
    """One shell from its back foot xb to its open front xf (xf < xb opens to the south).

    The ridge rises from the back foot over a spherical-looking curve to the apex above the open front,
    where the glass wall fills the pointed arch.
    """
    n = 8
    secs = []
    for i in range(n + 1):
        t = i / n
        x = xb + (xf - xb) * t
        # 3.4, not 0.9. The exponent shapes the ridge profile along the shell: below 1 the rise bulges
        # out early, so the shell crowned early and rounded over ("the shells look like rounded humps or
        # eggs, not sails... each shell should rise to a sharp tip with a clean ridge line"). Above 1
        # the rise stays low and then climbs steeply to the tip, which is the sail's straight leading
        # edge.
        rise = h * math.sin(t * math.pi / 2) ** 3.4
        half = w * (0.45 + 0.55 * t ** 0.8)
        secs.append([(p[0], p[1] + yc, p[2]) for p in section(x, half, max(rise, 0.3), PODIUM)])
    use = slot if tone % 2 == 0 else ("tileShade" if slot == "tile" else slot)
    m.loft(use, secs, cap_start=False, cap_end=False, smooth=True)
    # Glass wall inside the open front, set back a little, with a rib along the shell edge.
    d = 1 if xf > xb else -1
    g0 = [(p[0] - d * 1.2, p[1] * 0.9 + yc * 0.1, PODIUM + (p[2] - PODIUM) * 0.94) for p in section(xf, w, h, PODIUM)]
    g1 = [(p[0] - d * 0.4, p[1], p[2]) for p in g0]
    m.loft("glass", [g0, g1], cap_start=True, cap_end=True, smooth=False)
    edge = [(p[0], p[1] + yc, p[2]) for p in section(xf, w, h, PODIUM)]
    for a, b in zip(edge[::2], edge[2::2]):
        m.cyl("rib", a, b, 0.55, seg=4, caps=False, smooth=False)


def group(m, yc, front, shells, back_shell):
    """Shells in a row along -X from `front`: (depth, half width, height) each, lowest first."""
    x = front
    for i, (depth, w, h) in enumerate(shells):
        shell(m, yc, x - depth, x, w, h, tone=i)
        # 0.86, not 0.62: at 0.62 the next shell's back foot landed inside the one in front, so the
        # three shells merged into one rounded mass and the review counted "about 2 large shells and 1
        # small one" - the layered sail silhouette was lost. The real groups overlap only at their
        # ridges: each shell's foot starts just behind the previous shell's crest.
        x -= depth * 0.86
    depth, w, h = back_shell
    shell(m, yc, x + 6, x + 6 - depth, w, h, "tileShade")


def build():
    m = Model(NAME, SLOTS)
    # Podium on the mapped outline; the steps are cut out of it and built separately.
    prism(m, "granite", OUTLINE, 0.0, PODIUM)
    clip_x(m, STEPS_X, keep_above=True)
    podium = Model("tmp", SLOTS)
    prism(podium, "granite", OUTLINE, 0.0, PODIUM)
    clip_x(podium, STEPS_X, keep_above=False)
    # Of the southern strip keep the Bennelong corner (west of the steps) and the south-east wing.
    for bm, slot, smooth in podium.parts:
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0, STEPS_Y[1], 0), plane_no=(0, 1, 0),
                               clear_inner=True, clear_outer=False)
        bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        m.parts.append((bm, slot, smooth))
    m.box("granite", -61.7, STEPS_X, -49.6, STEPS_Y[0], 0.0, PODIUM)
    # Granite plinth band at the water's edge, and dark window bands round the podium (photos).
    prism(m, "graniteDark", OUTLINE, 0.0, 2.2)
    # Monumental steps: eight treads from the south edge up to the podium top.
    n = 8
    for i in range(n):
        x0 = -84.9 + (STEPS_X + 84.9) * i / n
        m.box("granite", x0, STEPS_X, STEPS_Y[0], STEPS_Y[1], 0.0, PODIUM * (i + 1) / n)
    # West group (Concert Hall), tallest shell 67 m; east group (Joan Sutherland) about 0.9 of it.
    lift = TOP - PODIUM
    group(m, 24.0, 82.0, [(30.0, 20.0, lift * 0.55), (36.0, 23.0, lift * 0.82), (40.0, 25.0, lift)],
          (24.0, 17.0, lift * 0.5))
    group(m, -36.0, 73.0, [(28.0, 17.0, lift * 0.5), (33.0, 20.0, lift * 0.74), (37.0, 22.0, lift * 0.9)],
          (22.0, 15.0, lift * 0.45))
    # Bennelong: two small shells at the south-west corner, the front one opening north-west.
    shell(m, 31.0, -70.0, -42.0, 11.0, (TOP - PODIUM) * 0.32)
    shell(m, 31.0, -50.0, -74.0, 9.0, (TOP - PODIUM) * 0.22, "tileShade")
    m.export({"class": "landmark", "height": TOP, "sources": [
        "https://en.wikipedia.org/wiki/Sydney_Opera_House",
        "https://www.openstreetmap.org/relation/9596872",
    ]})


if __name__ == "__main__":
    build()
