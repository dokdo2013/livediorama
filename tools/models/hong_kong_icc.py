"""International Commerce Centre (Hong Kong, West Kowloon).

The scene drew it as a plain rectangular box - "It's a plain rectangular box. The real tower has
notched corners, a gently tapering top and a flared base" (production review of hong-kong-port).

Mapped / published: footprint is the OSM outline the scene already carries (9 vertices, and those
vertices already encode the re-entrant corners: 114.160230/114.160210/114.160180 at 22.30374/22.30370
walk in and out along the north face). Height 484 m, 118 floors (OSM height=484, levels=118).

Read from Commons photographs: a tapering shaft with four chamfered corners, a lightly flared
podium at the base and a crown that steps in a few metres below the roof. Shaft taper and podium
flare amounts are estimates; the outline and the height are not.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import arch as A
from ldm import Model
import osm_footprint as of

SCENE = "hong-kong-port"
NAME = "landmark-hk-icc"
HEIGHT = 484.0
PODIUM_TOP = 34.0          # podium / mall roof (estimate from the Element podium photographs)
SHAFT_TOP = 446.2         # 484 - 37.8 m of crown steps, so the overall height stays the published 484 m
CROWN_HEIGHT = 14.0


def _taper(ring, f):
    """Scale a ring toward its centroid by f."""
    cx = sum(p[0] for p in ring) / len(ring)
    cy = sum(p[1] for p in ring) / len(ring)
    return [(cx + (p[0] - cx) * f, cy + (p[1] - cy) * f) for p in ring]


def _radius(p):
    return math.hypot(p[0], p[1])


def _toward_centroid(ring, p, step):
    """Move p the given number of metres toward the ring centroid."""
    cx = sum(q[0] for q in ring) / len(ring)
    cy = sum(q[1] for q in ring) / len(ring)
    dx, dy = cx - p[0], cy - p[1]
    d = math.hypot(dx, dy) or 1.0
    return (p[0] + dx / d * step, p[1] + dy / d * step)


def build():
    b = of.find(SCENE, name="International Commerce Centre")[0]
    fr = of.Frame(b["pts"])
    outer = A.ccw(fr.local(b["pts"]))
    holes = [A.ccw(fr.local(h)) for h in b.get("holes", [])]

    m = Model(NAME, [
        ("glass", "#9fb6c8", "glass"),        # curtain wall, cool blue-grey in photographs
        ("glassDark", "#6d8599", "glass"),    # shaded faces
        ("frame", "#c3ccd4", "solid"),        # mullion bands and the crown
        ("podium", "#b9bcc0", "solid"),       # granite podium
        ("light", "#ffe2a8", "light"),        # lit crown band at night
    ])

    # Podium: the mapped outline, flared slightly by offsetting outward.
    pod = A.offset(outer, 6.0)
    A.walls(m, "podium", pod, 0.0, PODIUM_TOP)
    A.flat_cap(m, "podium", pod, PODIUM_TOP)

    # Re-entrant corners: the mapped ring only notches ~3 m deep, which is under a pixel at diorama
    # scale ("Cut corners: I can't see them clearly... just two faces, a light left one and a darker
    # right one" - review of the first ICC model). Each notch vertex is pushed a further 4 m toward the
    # centroid, so the corner reads as a third face with its own shading rather than a flat edge.
    shaft = []
    for i, p in enumerate(pod):
        # a vertex whose two neighbours are both further out than it is a notch
        prev, nxt = pod[i - 1], pod[(i + 1) % len(pod)]
        if _radius(p) < _radius(prev) - 1.0 and _radius(p) < _radius(nxt) - 1.0:
            q = _toward_centroid(pod, p, 4.0)
            shaft.append(q)
        else:
            shaft.append(p)

    # Shaft: from the podium roof up, tapering to SHAFT_TOP. Stronger taper than the first version:
    # 1.0 -> 0.74 (was 0.82), which the review asked for ("a stronger taper... would probably push it
    # to 8-9").
    steps = 6
    rings = []
    for i in range(steps + 1):
        t = i / steps
        f = 1.0 - 0.26 * (t ** 1.4)
        rings.append((_taper(shaft, f), PODIUM_TOP + (SHAFT_TOP - PODIUM_TOP) * t))
    # Loft the whole shaft in one call for a clean shell.
    m.loft("glass", [A.ring(r, z) for r, z in rings], cap_start=True, cap_end=False, smooth=False)

    # Mullion bands: thin proud rings every ~28 m, which is what makes the tower read as a curtain
    # wall rather than a box at diorama scale.
    band = 0
    z = PODIUM_TOP + 28.0
    while z < SHAFT_TOP - 10:
        f = 1.0 - 0.18 * (((z - PODIUM_TOP) / (SHAFT_TOP - PODIUM_TOP)) ** 1.4)
        r = A.offset(_taper(pod, f), 0.6)
        A.walls(m, "frame" if band % 3 == 0 else "glassDark", r, z - 1.2, z)
        z += 28.0
        band += 1

    # Crown: three stepped bands with a lit band near the top, then a cap. The first version was one
    # 14 m block (2.9 % of the tower, ~10 px at the usual zoom) and the reviews read the top as "a flat
    # cut on a plain box, with no taper, step or lit cap". Real ICC steps in over the last ~30 m with
    # a lit crown band, so the steps are taller and each one is a visibly different width.
    top_ring = rings[-1][0]
    step_heights = [CROWN_HEIGHT * 0.5, CROWN_HEIGHT * 0.9, CROWN_HEIGHT * 1.3]  # 7, 12.6, 18.2 -> 37.8 m
    widths = [0.96, 0.93, 0.90]
    z = SHAFT_TOP
    prev = top_ring
    for i, (dh, w) in enumerate(zip(step_heights, widths)):
        nxt = _taper(prev, w / (widths[i - 1] if i else 1.0))
        slot = "light" if i == len(step_heights) - 1 else "frame"
        A.walls(m, slot, nxt, z, z + dh)
        # a thin lip between steps so the step is visible as a shadow line, not just a width change
        A.flat_cap(m, "glassDark", nxt, z + dh)
        prev = nxt
        z += dh
    A.flat_cap(m, "frame", _taper(prev, 0.94), z)

    m.export({
        "class": "landmark",
        "height": HEIGHT,
        "sources": [
            "https://www.openstreetmap.org/relation/1663250",
            "https://en.wikipedia.org/wiki/International_Commerce_Centre",
        ],
    })


if __name__ == "__main__":
    build()
