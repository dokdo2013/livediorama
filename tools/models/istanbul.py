"""Istanbul Airport (IST) tulip air traffic control tower, photo-derived massing.

Evidence (docs/fidelity/istanbul-airport.md):
- 90 m overall: iGA press release (2016-10-28) and OSM way 572703385 height=90; 17 floors (Airport Technology).
- Tulip-inspired, aerodynamic form by Pininfarina + AECOM; white milled glass-fibre reinforced concrete
  cladding (Interior Design, 2018-11-12).
- Silhouette from Commons "Istanbul airport tower.jpg" / "Tower of Istanbul Airport.jpg": a sturdy white stem
  (~55-60 % of the top width) rising almost straight to ~45 m, then flaring like a tulip / trumpet to its widest
  lip directly under the cab (~72 m), with twisted petal ribs running up the flare. On it: grey equipment ring,
  two dark-blue glazed tiers separated by a white eave, a white roof disc and an antenna deck up to 90 m.
  (PR #34 reviews 1-2 rejected a first cut with a mid-height bulb and a thin stick stem: the bluish shadow side
  of the stem had been counted as sky in the per-row pixel profile.)
Widths, ring heights, petal count and twist are photo estimates, not drawings. Axes: +X east, +Y north, +Z up.
"""
import math
from ldm import Model

N = 20
# (z, radius of the concrete core/body) from the photo profile; metres. Ends in the trumpet flare.
BODY = [(0, 4.4), (8, 4.1), (20, 4.0), (34, 4.1), (44, 4.5), (52, 5.3), (58, 6.3),
        (63, 7.4), (67, 8.5), (70, 9.4), (72, 9.8)]


def body_r(z):
    for (z0, r0), (z1, r1) in zip(BODY, BODY[1:]):
        if z0 <= z <= z1:
            t = (z - z0) / (z1 - z0)
            t = t * t * (3 - 2 * t)
            return r0 + (r1 - r0) * t
    return BODY[-1][1]


def lean(z):
    """The flare and cab sit slightly off the stem axis (cantilevered lip on one side in the photos)."""
    return 0.0 if z <= 40 else min(1.0, (z - 40) / 32) ** 2 * 2.2


def ring(z, r, n=N, phase=0.0):
    dx = lean(z)
    return [(dx + r * math.cos(phase + i * math.tau / n), r * math.sin(phase + i * math.tau / n), z) for i in range(n)]


def build():
    m = Model('landmark-ist-tower', [
        ('shaft', '#fbfaf7', 'solid'),    # white GFRC core (photo #d2cfce-#dad8d7 under overcast sky)
        ('petal', '#ffffff', 'solid'),    # brighter white fins
        ('cab', '#8a878d', 'solid'),      # grey equipment rings under / between the glazing (#8a878d sample)
        ('glass', '#2d4866', 'glass'),    # cab glazing (#284667-#2d4866 samples)
        ('roof', '#f4f3f0', 'solid'),     # white eave, roof disc
        ('seams', '#c9c7c2', 'dark')])

    # Core body: stem, swelling bud, waist and the trumpet flare that carries the cab.
    m.loft('shaft', [ring(z, r) for z, r in BODY])

    # Petals: ONE closed shell whose radius varies with the angle, giving six lobes and six grooves
    # in the silhouette. Detached individual lobes were tried twice and failed both times (a lobe
    # standing clear of the core showed background straight through the shell, and a narrowed tip
    # self-intersected into a floating fragment — 2026-12-07 model review). A single closed loft
    # cannot have a gap, and the groove depth is what makes the outline read as petals.
    petals = 6
    twist = 0.7                      # ~40 degrees of twist from stem to lip
    steps = 7
    secs = []
    for s in range(steps + 1):
        t = s / steps
        # The shell runs past the slab edge (74.5 m) so the rim stands above it like a petal cup.
        z = t * 73.2
        # Groove depth has to read in the outline but the crown must stay inside the scene's width
        # budget (the scene test caps the model at 22 m across for a 90 m tower).
        groove = 0.08 + 0.30 * t
        proud = 0.15 + 0.45 * t      # the shell stands off the core near the lip, inside the width cap
        sec = []
        n = petals * 7
        for i in range(n):
            a = twist * t + i * math.tau / n
            # A pointed crest and a narrow groove: cos alone gives a sinusoidal ripple that reads as
            # a smooth blob at low angular resolution, so the profile is shaped for lobes.
            ph = petals * (a - twist * t) % math.tau
            lobe = 1.0 - 1.7 * min(abs(ph), abs(ph - math.tau)) / math.pi
            r = body_r(z) + proud + groove * lobe
            sec.append((lean(z) + r * math.cos(a), r * math.sin(a), z))
        secs.append(sec)
    m.loft('petal', secs)


    # Cab stack on the flare: equipment ring, lower glazed tier, white eave, grey band,
    # upper glazed tier (outward-sloped), roof disc, antenna deck and mast.
    m.loft('roof', [ring(72, 9.7), ring(72.8, 7.4)])
    m.loft('cab', [ring(72.8, 7.0), ring(74, 6.8)])
    m.loft('glass', [ring(74, 6.2, 16), ring(78.6, 6.8, 16)], smooth=False)
    m.loft('roof', [ring(78.6, 7.7), ring(79.4, 7.7), ring(79.6, 6.4)])
    m.loft('cab', [ring(79.6, 6.4), ring(82, 6.3)])
    m.loft('glass', [ring(82, 5.7, 16), ring(86, 6.4, 16)], smooth=False)
    m.loft('roof', [ring(86, 6.9), ring(86.9, 6.9), ring(87.2, 3.6)])
    m.loft('roof', [ring(87.2, 3.0, 12), ring(87.9, 3.0, 12)])
    for z0, z1, r0, r1 in ((74, 78.6, 6.22, 6.82), (82, 86, 5.72, 6.42)):
        for i in range(12):
            a = i * math.tau / 12
            m.cyl('seams', (lean(z0) + r0 * math.cos(a), r0 * math.sin(a), z0), (lean(z1) + r1 * math.cos(a), r1 * math.sin(a), z1), .08, seg=3)
    # Floor joints on the stem and bud (17 floors, approximate rhythm).
    for z in (14, 28, 42, 56, 66):
        r = body_r(z) * 1.004
        m.loft('seams', [ring(z, r), ring(z + .25, r)], cap_start=False, cap_end=False)
    m.cyl('seams', (lean(88.2), 0, 88.2), (lean(90), 0, 90), .16, .06, seg=6)

    m.export({'class': 'landmark', 'height': 90, 'heightApproximate': False,
              'sources': ['https://www.igairport.aero/en/media-center/press-releases/istanbul-new-airport-atc-tower-breaks-ground/',
                          'https://www.openstreetmap.org/way/572703385',
                          'https://commons.wikimedia.org/wiki/File:Istanbul_airport_tower.jpg']})
