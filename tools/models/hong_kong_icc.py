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
SHAFT_TOP = 470.0         # shaft tapers to here, then the crown steps in
CROWN_HEIGHT = 14.0


def _taper(ring, f):
    """Scale a ring toward its centroid by f."""
    cx = sum(p[0] for p in ring) / len(ring)
    cy = sum(p[1] for p in ring) / len(ring)
    return [(cx + (p[0] - cx) * f, cy + (p[1] - cy) * f) for p in ring]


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

    # Shaft: from the podium roof up, tapering to SHAFT_TOP. A few rings so the taper is smooth.
    steps = 6
    rings = []
    for i in range(steps + 1):
        t = i / steps
        # Taper 1.0 -> 0.82, easing in over the lower third like the photographs.
        f = 1.0 - 0.18 * (t ** 1.4)
        rings.append((_taper(pod, f), PODIUM_TOP + (SHAFT_TOP - PODIUM_TOP) * t))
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

    # Crown: step in and cap.
    top_ring = rings[-1][0]
    crown = _taper(top_ring, 0.94)
    A.walls(m, "frame", crown, SHAFT_TOP, SHAFT_TOP + CROWN_HEIGHT / 2)
    A.walls(m, "light", _taper(crown, 0.97), SHAFT_TOP + CROWN_HEIGHT / 2, SHAFT_TOP + CROWN_HEIGHT)
    A.flat_cap(m, "frame", _taper(crown, 0.9), SHAFT_TOP + CROWN_HEIGHT)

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
