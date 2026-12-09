"""Rail landmarks: Zurich HB station building, Landesmuseum Zurich, Tokyo Station Marunouchi building.

Every footprint is the OpenStreetMap outline the scene already renders (read from the committed
scene bundle by osm_footprint.py), so the mesh lands on the mapped building. Heights that OSM or a
cited source gives are used as such; every other height is a photo-based approximation and is
listed as such in docs/fidelity/zurich-hb.md and docs/fidelity/tokyo-station.md.
"""
import math
import os
import sys

# Run with `blender -b -P tools/models/rail_landmarks_b.py`: blender does not add this directory to
# sys.path, so `from ldm import Model` failed with ModuleNotFoundError and none of the rail landmark
# models was ever rebuilt from this file. Same defect nyc_gct.py and opera_house.py had.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from ldm import Model
import arch as A
import osm_footprint as of


def _pts(frame, b):
    return A.ccw(frame.local(b["pts"]))


def _hall_frame(poly):
    """Centre, long axis u and across axis v of a roughly rectangular hall outline."""
    cx = sum(p[0] for p in poly) / len(poly)
    cy = sum(p[1] for p in poly) / len(poly)
    best = None
    for i in range(len(poly)):
        a, b = poly[i], poly[(i + 1) % len(poly)]
        ln = math.hypot(b[0] - a[0], b[1] - a[1])
        if best is None or ln > best[0]:
            best = (ln, (b[0] - a[0]) / ln, (b[1] - a[1]) / ln)
    _, ux, uy = best
    if ux < 0:
        ux, uy = -ux, -uy
    vx, vy = -uy, ux
    us = [(p[0] - cx) * ux + (p[1] - cy) * uy for p in poly]
    vs = [(p[0] - cx) * vx + (p[1] - cy) * vy for p in poly]
    return (cx, cy), (ux, uy), (vx, vy), (min(us), max(us)), (min(vs), max(vs))


# =====================================================================================
# Zurich Hauptbahnhof (OSM relation 5708936 and its building:part ways)
# =====================================================================================
# Heights. OSM: relation 5708936 height=20, Wannerhalle part height=24, Suedtrakt and Nordtrakt
# building:levels=4. de.wikipedia "Zuerich Hauptbahnhof": Bahnhofshalle 131 m long, 43 m wide,
# 26 m high (inside). Eaves and tower heights below are approximations from photographs.
ZRH_EAVE = 18.0
ZRH_CORNICE = 19.0
ZRH_ROOF = 21.5
ZRH_HALL_WALL = 20.0
ZRH_HALL_RIDGE = 27.0
ZRH_QUER_ROOF = 13.0


def zurich():
    shell = of.find("zurich-hb", relation="5708936")[0]
    fr = of.Frame(shell["pts"])
    sud = _pts(fr, of.find("zurich-hb", name="Südtrakt")[0])
    wan = _pts(fr, of.find("zurich-hb", name="Wannerhalle")[0])
    nord = _pts(fr, of.find("zurich-hb", name="Nordtrakt")[0])
    whole = _pts(fr, shell)
    quer = A.ccw(of.clip(whole, 1, 0, -53.0))

    m = Model("landmark-zurich-hb", [
        ("stone", "#efe2c2", "solid"),   # sandstone facades (de.wikipedia: Fassaden aus Sandstein)
        ("trim", "#f6f0e0", "solid"),    # cornices, pilasters, attic
        ("roof", "#66707a", "solid"),    # grey roofs of the wings (photo impression)
        # `clear`, not `solid`: the Wannerhalle roof is glazed and a solid one hid every train
        # standing at a platform under it. "The platform roof covers almost all the tracks, and it is
        # opaque enough to hide whatever is under it... the panel says 5 Trains and nothing on the map
        # matches" (Zurich review). `clear` draws the roof in the blended pass, so the trains below
        # stay visible through it, which is what the real glazed shed looks like from above.
        # #b9c2c8, not #7d888d. The Wannerhalle roof covers most of the station footprint, so at
        # the scene's default view it is most of what a viewer sees of the building - and at
        # #7d888d it read as a dark slate block that merged with the Landesmuseum, while the real
        # shed is pale glazing over light steel ("the real HB front is pale sandstone under dark
        # roofs. So it stands out by being the wrong colour" - Zurich review). Raising the tint
        # keeps it glazed and lets the sandstone walls read as sandstone.
        ("hall", "#b9c2c8", "clear"),    # Wannerhalle glazed roof
        ("glass", "#2c3b46", "glass"),   # windows, Querhalle glazing
        ("dark", "#3a3f44", "dark"),     # arcade shadows
        ("figure", "#b8a77a", "solid"),  # attic statues, Helvetia group
    ])

    # --- south and north wings ----------------------------------------------------
    for wing, eave in ((sud, ZRH_EAVE), (nord, ZRH_EAVE - 1.0)):
        A.walls(m, "stone", A.offset(wing, -0.15), 0.0, 1.0)
        A.walls(m, "stone", wing, 1.0, eave)
        A.band(m, "trim", wing, 6.8, 7.5, 0.25)
        A.band(m, "trim", wing, eave, eave + 1.0, 0.45)
        A.window_rows(m, "glass", wing, [(1.6, 6.0), (8.6, 12.0), (13.2, 16.4)], 1.9, 4.6, frame="trim")
        A.hipped(m, "roof", wing, eave + 1.0, 3.2, ZRH_ROOF - (0 if wing is sud else 1.0))

    # Wave roof of the 1996 north-east wing (de.wikipedia: "Das Dach besitzt die Form einer Welle"),
    # laid over the east half of the Nordtrakt. Extent approximate.
    xs = [p[0] for p in nord]
    x0, x1 = 12.0, max(xs) - 2.0
    ys = [p[1] for p in nord]
    y0, y1 = min(ys) + 6.0, max(ys) - 2.0
    grid = []
    for i in range(13):
        x = x0 + (x1 - x0) * i / 12
        row = []
        for j in range(5):
            y = y0 + (y1 - y0) * j / 4
            row.append((x, y, ZRH_ROOF - 0.6 + 1.6 * math.sin(i / 12 * math.pi * 2)))
        grid.append(row)
    A.grid_surface(m, "hall", grid)

    # --- south facade: triumph portal in the axis of Bahnhofstrasse ---------------
    # The mapped portal projection sits between x = 4.8 and 10.8 on the south face.
    px, py = 7.8, -42.6
    m.box("stone", px - 8.0, px + 8.0, py - 3.0, py + 9.0, 0.0, 23.5)
    m.box("trim", px - 8.4, px + 8.4, py - 3.4, py + 9.0, 23.5, 25.0)
    m.box("trim", px - 7.0, px + 7.0, py + 0.5, py + 8.0, 25.0, 27.5)   # attic
    for dx in (-6.6, -4.4, 4.4, 6.6):                                     # colossal pilasters
        m.box("trim", px + dx - 0.55, px + dx + 0.55, py - 0.7, py, 1.0, 22.5)
    A.slab(m, "dark", (px - 3.2, py - 3.0), (px + 3.2, py - 3.0), (0, -1), 0.08, 0.0, 11.5)
    arch = [(px + 3.2 * math.cos(t * math.pi / 8), py - 3.1, 11.5 + 3.2 * math.sin(t * math.pi / 8)) for t in range(9)]
    m.loft("dark", [arch, [(x, y - 0.05, 11.5) for x, y, _ in arch]], cap_start=False, cap_end=False, smooth=False)
    # Helvetia with two seated figures on the attic, four standing figures below.
    m.box("figure", px - 1.0, px + 1.0, py + 2.0, py + 4.0, 27.5, 31.5)
    for dx in (-3.6, 3.6):
        m.box("figure", px + dx - 1.0, px + dx + 1.0, py + 2.0, py + 4.0, 27.5, 29.6)
    for dx in (-5.5, -2.0, 2.0, 5.5):
        m.box("figure", px + dx - 0.4, px + dx + 0.4, py - 1.1, py - 0.3, 22.5, 24.6)
    # Kuppelhalle lantern behind the portal.
    m.loft("stone", [A.disc(px, py + 14.0, 4.6, ZRH_ROOF - 1.0, 8, math.pi / 8),
                     A.disc(px, py + 14.0, 4.6, ZRH_ROOF + 2.0, 8, math.pi / 8)], cap_start=False, cap_end=False, smooth=False)
    A.dome(m, "roof", px, py + 14.0, 4.6, ZRH_ROOF + 2.0, ZRH_ROOF + 6.0, seg=8, rows=4, phase=math.pi / 8)
    m.cyl("trim", (px, py + 14.0, ZRH_ROOF + 6.0), (px, py + 14.0, ZRH_ROOF + 8.0), 0.9, seg=8)

    # Side risalits closing the south facade (mapped projections at x -57..-43 and 40..54).
    for x0r, x1r in ((-57.0, -43.2), (40.6, 54.3)):
        yb = -46.0 if x0r > 0 else -36.4
        m.box("stone", x0r, x1r, yb, yb + 11.0, 0.0, ZRH_EAVE + 2.0)
        m.box("trim", x0r - 0.4, x1r + 0.4, yb - 0.4, yb + 11.4, ZRH_EAVE + 2.0, ZRH_EAVE + 3.0)
        A.pyramid(m, "roof", x0r, x1r, yb, yb + 11.0, ZRH_EAVE + 3.0, ZRH_EAVE + 7.5)

    # --- Wannerhalle (Bahnhofshalle 1871) ---------------------------------------
    (cx, cy), (ux, uy), (vx, vy), (u0, u1), (v0, v1) = _hall_frame(wan)

    def P(u, v, z):
        return (cx + ux * u + vx * v, cy + uy * u + vy * v, z)

    A.walls(m, "stone", wan, 0.0, ZRH_HALL_WALL)
    A.band(m, "trim", wan, ZRH_HALL_WALL - 1.0, ZRH_HALL_WALL, 0.4)
    hw = (v1 - v0) / 2
    vc = (v0 + v1) / 2
    rows = []
    nu = 28
    for i in range(nu + 1):
        u = u0 + (u1 - u0) * i / nu
        row = []
        for j in range(13):
            t = -1 + 2 * j / 12
            row.append(P(u, vc + t * (hw + 0.6), ZRH_HALL_WALL + (ZRH_HALL_RIDGE - ZRH_HALL_WALL) * (1 - t * t)))
        rows.append(row)
    A.grid_surface(m, "hall", rows)
    # Gable ends of the barrel.
    for u in (u0, u1):
        sec = [P(u, vc + (-1 + 2 * j / 12) * hw, ZRH_HALL_WALL + (ZRH_HALL_RIDGE - ZRH_HALL_WALL) * (1 - (-1 + 2 * j / 12) ** 2))
               for j in range(13)]
        base = [P(u, vc + hw, ZRH_HALL_WALL), P(u, vc - hw, ZRH_HALL_WALL)]
        m.loft("stone", [sec, [(x, y, ZRH_HALL_WALL) for x, y, _ in sec]], cap_start=False, cap_end=False, smooth=False)
        del base
    # Seven cross gables across the roof (de.wikipedia: "spannt sich ueber sieben Quergiebel").
    for k in range(7):
        u = u0 + (u1 - u0) * (k + 1) / 8
        for side in (-1, 1):
            vv = vc + side * (hw - 1.0)
            ridge = []
            for s in range(5):
                t = s / 4
                vvv = vc + side * (hw - 1.0 - 9.0 * t)
                tt = (vvv - vc) / hw
                ridge.append(tt)
            m.loft("trim", [
                [P(u - 2.2, vv, ZRH_HALL_WALL), P(u + 2.2, vv, ZRH_HALL_WALL), P(u, vv, ZRH_HALL_WALL + 3.2)],
                [P(u - 1.2, vc + side * (hw - 10.0), ZRH_HALL_WALL + 4.6), P(u + 1.2, vc + side * (hw - 10.0), ZRH_HALL_WALL + 4.6),
                 P(u, vc + side * (hw - 10.0), ZRH_HALL_WALL + 5.6)],
            ], smooth=False)
    # Smoke vents along the ridge (former steam-engine vents) read as a glazed lantern strip.
    m.loft("glass", [[P(u0 + 6, vc - 1.6, ZRH_HALL_RIDGE + 0.05), P(u0 + 6, vc + 1.6, ZRH_HALL_RIDGE + 0.05),
                      P(u0 + 6, vc + 1.6, ZRH_HALL_RIDGE + 0.9), P(u0 + 6, vc - 1.6, ZRH_HALL_RIDGE + 0.9)],
                     [P(u1 - 6, vc - 1.6, ZRH_HALL_RIDGE + 0.05), P(u1 - 6, vc + 1.6, ZRH_HALL_RIDGE + 0.05),
                      P(u1 - 6, vc + 1.6, ZRH_HALL_RIDGE + 0.9), P(u1 - 6, vc - 1.6, ZRH_HALL_RIDGE + 0.9)]], smooth=False)
    # Hall clerestory: oculi and thermal windows along both long walls.
    for k in range(9):
        u = u0 + (u1 - u0) * (k + 0.5) / 9
        for side in (-1, 1):
            nrm = (vx * side, vy * side)
            a = P(u - 2.6, vc + side * (hw + 0.05), 0)
            b = P(u + 2.6, vc + side * (hw + 0.05), 0)
            A.slab(m, "glass", (a[0], a[1]), (b[0], b[1]), nrm, 0.1, 12.5, 17.5)
            A.slab(m, "dark", (a[0], a[1]), (b[0], b[1]), nrm, 0.1, 1.2, 7.0)

    # East facade toward the Limmat: arcaded ground floor with the terrace, two thermal windows,
    # the segmental arch of the hall ceiling, two side towers and the central bell turret.
    eu = u1
    en = (ux, uy)
    for k in range(9):
        v = vc - hw + (2 * hw) * (k + 0.5) / 9
        a = P(eu + 0.05, v - 1.5, 0)
        b = P(eu + 0.05, v + 1.5, 0)
        A.slab(m, "dark", (a[0], a[1]), (b[0], b[1]), en, 0.12, 1.0, 6.4)
    ta, tb = P(eu + 4.0, vc - hw + 1, 0), P(eu + 4.0, vc + hw - 1, 0)
    A.slab(m, "trim", (ta[0], ta[1]), (tb[0], tb[1]), (-ux, -uy), 4.0, 7.0, 7.6, cap=True)   # terrace
    A.slab(m, "trim", (ta[0], ta[1]), (tb[0], tb[1]), (-ux, -uy), 0.4, 7.6, 8.7, cap=True)   # balustrade
    for side in (-1, 1):
        a = P(eu + 0.06, vc + side * 9.5 - 4.5, 0)
        b = P(eu + 0.06, vc + side * 9.5 + 4.5, 0)
        A.slab(m, "glass", (a[0], a[1]), (b[0], b[1]), en, 0.12, 9.5, 15.5)
        t = P(eu - 3.0, vc + side * (hw - 3.0), 0)
        m.box("stone", t[0] - 3.2, t[0] + 3.2, t[1] - 3.2, t[1] + 3.2, 0.0, ZRH_HALL_RIDGE + 2.5)
        m.box("trim", t[0] - 3.5, t[0] + 3.5, t[1] - 3.5, t[1] + 3.5, ZRH_HALL_RIDGE + 2.0, ZRH_HALL_RIDGE + 2.8)
        A.pyramid(m, "roof", t[0] - 3.2, t[0] + 3.2, t[1] - 3.2, t[1] + 3.2, ZRH_HALL_RIDGE + 2.8, ZRH_HALL_RIDGE + 6.0)
        g = P(eu - 1.0, vc + side * 12.0, 0)
        m.box("figure", g[0] - 0.8, g[0] + 0.8, g[1] - 0.8, g[1] + 0.8, ZRH_HALL_WALL + 2.0, ZRH_HALL_WALL + 4.4)
    c = P(eu - 2.0, vc, 0)
    m.box("stone", c[0] - 1.8, c[0] + 1.8, c[1] - 1.8, c[1] + 1.8, ZRH_HALL_RIDGE - 1.0, ZRH_HALL_RIDGE + 3.6)
    A.dome(m, "roof", c[0], c[1], 1.9, ZRH_HALL_RIDGE + 3.6, ZRH_HALL_RIDGE + 6.2, seg=8, rows=3, phase=math.pi / 8)

    # --- Querhalle (1929/30): low glass-and-steel hall over the head platform -------
    if len(quer) >= 3:
        A.walls(m, "trim", quer, 0.0, 1.2)
        A.walls(m, "glass", quer, 1.2, ZRH_QUER_ROOF - 1.0)
        A.band(m, "trim", quer, ZRH_QUER_ROOF - 1.0, ZRH_QUER_ROOF, 0.2)
        A.flat_cap(m, "hall", quer, ZRH_QUER_ROOF)
        qs = [p[1] for p in quer]
        qx = [p[0] for p in quer]
        for k in range(17):
            y = min(qs) + (max(qs) - min(qs)) * (k + 0.5) / 17
            m.box("glass", min(qx) + 3, max(qx) - 3, y - 1.6, y + 1.6, ZRH_QUER_ROOF, ZRH_QUER_ROOF + 0.6)

    m.export({
        "class": "landmark",
        "height": ZRH_HALL_RIDGE + 6.2,
        "anchor": list(fr.anchor),
        "worldAxis": list(fr.axis),
        "sources": ["https://www.openstreetmap.org/relation/5708936",
                    "https://de.wikipedia.org/wiki/Z%C3%BCrich_Hauptbahnhof"],
    })
    return fr


# =====================================================================================
# Landesmuseum Zurich (OSM relation 4281153, height=25)
# =====================================================================================
LM_EAVE = 15.5
LM_RIDGE = 25.0          # OSM height=25
LM_TOWER_TOP = 36.0      # main tower roof, photo-based approximation
LM_SPIRE_TOP = 44.0


def landesmuseum():
    b = of.find("zurich-hb", relation="4281153")[0]
    fr = of.Frame(b["pts"])
    outer = _pts(fr, b)
    holes = [A.ccw(fr.local(h)) for h in b.get("holes", [])]
    m = Model("landmark-landesmuseum", [
        ("stone", "#ebe1c6", "solid"),   # Libingen tuff (de.wikipedia)
        ("trim", "#d6cba9", "solid"),
        ("roof", "#5a6068", "solid"),    # steep slate roofs (photo impression)
        ("glass", "#2c3b46", "glass"),
        ("copper", "#5f8676", "solid"),  # verdigris spire caps (photo impression)
    ])
    A.walls(m, "trim", A.offset(outer, -0.2), 0.0, 1.2)
    A.walls(m, "stone", outer, 1.2, LM_EAVE)
    for h in holes:
        A.walls(m, "stone", list(reversed(h)), 0.0, LM_EAVE)
    A.band(m, "trim", outer, LM_EAVE - 0.6, LM_EAVE, 0.25)
    A.window_rows(m, "glass", outer, [(2.0, 5.2), (7.0, 10.0), (11.6, 14.2)], 1.6, 4.4)
    for h in holes:
        A.window_rows(m, "glass", list(reversed(h)), [(2.0, 5.2), (7.0, 10.0)], 1.6, 5.0)
    # Steep roofs over every wing: eave ring to a ridge ring inset 4.5 m (wings are about 12-16 m deep).
    A.hipped(m, "roof", outer, LM_EAVE, 4.5, LM_RIDGE, holes=holes)

    # Corner turrets on the outer convex corners where two long walls meet (castle silhouette).
    n = len(outer)
    turrets = []
    for i in range(n):
        p, q, r = outer[i - 1], outer[i], outer[(i + 1) % n]
        e1 = (q[0] - p[0], q[1] - p[1])
        e2 = (r[0] - q[0], r[1] - q[1])
        cross = e1[0] * e2[1] - e1[1] * e2[0]
        if cross <= 0:
            continue
        if math.hypot(*e1) < 9 or math.hypot(*e2) < 9:
            continue
        turrets.append(q)
    for tx, ty in turrets[:8]:
        m.cyl("stone", (tx, ty, 0.0), (tx, ty, LM_EAVE + 3.0), 2.4, seg=10, smooth=False)
        m.cyl("roof", (tx, ty, LM_EAVE + 3.0), (tx, ty, LM_EAVE + 9.5), 2.8, 0.05, seg=10, smooth=False)

    # Main entrance tower of the east wing with the gate into the courtyard
    # (de.wikipedia: "Ostfluegel mit dem grossen Eingangsturm"; "Portal im hohen Turm").
    tx, ty = 78.5, 18.0
    m.box("stone", tx - 5.0, tx + 5.0, ty - 5.0, ty + 5.0, 0.0, LM_TOWER_TOP)
    m.box("trim", tx - 5.4, tx + 5.4, ty - 5.4, ty + 5.4, LM_TOWER_TOP - 1.2, LM_TOWER_TOP)
    for nx, ny in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        a = (tx + nx * 5.0 - ny * 1.6, ty + ny * 5.0 + nx * 1.6)
        bb = (tx + nx * 5.0 + ny * 1.6, ty + ny * 5.0 - nx * 1.6)
        A.slab(m, "glass", a, bb, (nx, ny), 0.1, LM_TOWER_TOP - 9.0, LM_TOWER_TOP - 3.0)
    A.slab(m, "glass", (tx + 5.0, ty - 2.2), (tx + 5.0, ty + 2.2), (1, 0), 0.1, 0.0, 7.5)
    A.pyramid(m, "roof", tx - 5.0, tx + 5.0, ty - 5.0, ty + 5.0, LM_TOWER_TOP, LM_TOWER_TOP + 5.0, eave=0.6)
    m.cyl("copper", (tx, ty, LM_TOWER_TOP + 4.0), (tx, ty, LM_SPIRE_TOP), 1.6, 0.05, seg=8, smooth=False)

    m.export({
        "class": "landmark",
        "height": LM_SPIRE_TOP,
        "anchor": list(fr.anchor),
        "worldAxis": list(fr.axis),
        "sources": ["https://www.openstreetmap.org/relation/4281153",
                    "https://de.wikipedia.org/wiki/Landesmuseum_Z%C3%BCrich"],
    })
    return fr


# =====================================================================================
# Tokyo Station Marunouchi building (OSM relation 4856156)
# =====================================================================================
# Massing from the OSM building:part relations inside the shell (tags read 2026-12-07):
#   4856157, 4856162, 4856163, 4856164: height 22, roof:height 5, slate, gabled/hipped (wings)
#   4856165: height 22, roof:height 5, hipped (north end)
#   4856158 (two rings): height 28, roof:height 11, roof:shape=pyramidal (dome-hall pavilions)
#   4856159 (two rings): height 36, roof:height 9, roof:shape=dome (north and south domes)
#   building:colour #B22222, building:material brick, roof:colour black, roof:material slate.
# ja.wikipedia 東京駅: red brick with granite, 3 storeys, octagonal dome halls at the north and south
# exits, domes re-roofed in copper (2012). Window rows, bands and the lantern are photo-based.
TYO_EAVE = 17.0      # 22 - roof:height 5
TYO_ROOF = 22.0
TYO_PAV_EAVE = 17.0  # 28 - 11
TYO_PAV_TOP = 28.0
TYO_DRUM = 27.0      # 36 - 9
TYO_DOME = 36.0
TYO_FINIAL = 37.5


def tokyo():
    b = of.find("tokyo-station", relation="4856156")[0]
    fr = of.Frame(b["pts"])
    body = _pts(fr, b)
    pav = [_pts(fr, x) for x in of.find("tokyo-station", relation="4856158")]
    domes = [_pts(fr, x) for x in of.find("tokyo-station", relation="4856159")]
    m = Model("landmark-tokyo-marunouchi", [
        ("brick", "#b22222", "solid"),   # OSM building:colour #B22222, Fukaya brick facing
        ("stone", "#f2ede2", "solid"),   # Inada granite bands and window dressings
        ("roof", "#3d4147", "solid"),    # OSM roof:colour black, roof:material slate
        ("dome", "#4a4f56", "solid"),    # OSM roof:colour black, roof:material slate: dark slate grey
        ("glass", "#2a3540", "glass"),
    ])
    A.walls(m, "stone", A.offset(body, -0.2), 0.0, 1.4)
    A.walls(m, "brick", body, 1.4, TYO_EAVE)
    for z0, z1 in ((6.2, 7.0), (11.6, 12.2)):
        A.band(m, "stone", body, z0, z1, 0.22)
    A.band(m, "stone", body, TYO_EAVE, TYO_EAVE + 0.8, 0.45)
    A.window_rows(m, "glass", body, [(2.2, 5.6), (7.8, 11.0), (13.0, 16.0)], 1.7, 3.9, frame="stone")
    A.hipped(m, "roof", body, TYO_EAVE + 0.8, 3.0, TYO_ROOF)

    # Dome-hall pavilions: brick up to the eave, pyramidal slate roofs (OSM roof:shape=pyramidal).
    for ring in pav:
        A.walls(m, "brick", ring, 0.0, TYO_PAV_EAVE)
        A.band(m, "stone", ring, TYO_PAV_EAVE, TYO_PAV_EAVE + 0.8, 0.45)
        A.roof_to_apex(m, "roof", A.offset(ring, -0.4), TYO_PAV_EAVE + 0.8, TYO_PAV_TOP, "pyramidal", rows=2)
    # Domes: brick drum up to 27 m with a window ring, copper dome to 36 m, lantern finial.
    for ring in domes:
        cx, cy = A.centroid(ring)
        A.walls(m, "brick", ring, 0.0, TYO_DRUM)
        A.band(m, "stone", ring, TYO_DRUM - 0.8, TYO_DRUM, 0.4)
        A.band(m, "stone", ring, 21.0, 21.6, 0.25)
        A.window_rows(m, "glass", ring, [(22.4, 25.6)], 1.5, 3.2, min_len=3.0, frame="stone")
        A.roof_to_apex(m, "dome", A.offset(ring, -0.3), TYO_DRUM, TYO_DOME - 0.6, "dome", rows=6)
        m.cyl("dome", (cx, cy, TYO_DOME - 0.8), (cx, cy, TYO_DOME), 1.2, 0.8, seg=8, smooth=False)
        m.cyl("stone", (cx, cy, TYO_DOME), (cx, cy, TYO_FINIAL), 0.25, 0.05, seg=6, smooth=False)

    # Imperial entrance porch on the plaza side (mapped porch at x 2.8..10.1).
    m.box("stone", 2.8, 10.1, 9.0, 17.7, 0.0, 7.0)
    m.box("roof", 2.4, 10.5, 8.6, 18.1, 7.0, 8.2)

    m.export({
        "class": "landmark",
        "height": TYO_FINIAL,
        "anchor": list(fr.anchor),
        "worldAxis": list(fr.axis),
        "sources": ["https://www.openstreetmap.org/relation/4856156",
                    "https://www.openstreetmap.org/relation/4856159",
                    "https://www.openstreetmap.org/relation/4856158",
                    "https://ja.wikipedia.org/wiki/%E6%9D%B1%E4%BA%AC%E9%A7%85"],
    })
    return fr


def build():
    for fn in (zurich, landesmuseum, tokyo):
        fr = fn()
        print(fn.__name__, "anchor", fr.anchor, "axis", fr.axis)


if __name__ == "__main__":
    zurich()
    landesmuseum()
    tokyo()
