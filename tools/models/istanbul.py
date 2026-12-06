"""Istanbul Airport (IST) tulip air traffic control tower, photo-derived massing.

Evidence (docs/fidelity/istanbul-airport.md):
- 90 m overall: iGA press release (2016-10-28) and OSM way 572703385 height=90; 17 floors (Airport Technology).
- Tulip-inspired, aerodynamic form by Pininfarina + AECOM; milled glass-fibre reinforced concrete cladding
  (Interior Design, 2018-11-12).
- Silhouette proportions were measured on Commons "Istanbul airport tower.jpg" (sky/tower pixel runs per row,
  ~12 px per metre): slender stem (~6-7 m) to ~27 m, petals swelling to ~18 m across around 50-55 m, a waist
  below the cab, dark blue cab glazing at roughly 77-85 m and petal tips standing up to 90 m.
Widths, ring heights, fin count and twist are photo estimates, not drawings. Axes: +X east, +Y north, +Z up.
"""
import math
from ldm import Model

N = 24
# (z, radius of the concrete core/body) from the photo profile; metres.
BODY = [(0, 3.5), (12, 3.3), (24, 3.4), (31, 4.4), (38, 6.0), (45, 7.6), (52, 8.4),
        (58, 8.0), (64, 6.9), (70, 6.0), (74, 5.7)]


def body_r(z):
    for (z0, r0), (z1, r1) in zip(BODY, BODY[1:]):
        if z0 <= z <= z1:
            t = (z - z0) / (z1 - z0)
            t = t * t * (3 - 2 * t)
            return r0 + (r1 - r0) * t
    return BODY[-1][1]


def ring(z, r, n=N, phase=0.0):
    return [(r * math.cos(phase + i * math.tau / n), r * math.sin(phase + i * math.tau / n), z) for i in range(n)]


def build():
    m = Model('landmark-ist-tower', [
        ('shaft', '#d9d7d3', 'solid'),    # GFRC core, measured #d2cfce-#dad7d5 in daylight
        ('petal', '#ecebe7', 'solid'),    # brighter sunlit fins
        ('cab', '#8a878d', 'solid'),      # grey equipment floors under the glazing (#8a878d sample)
        ('glass', '#2d4866', 'glass'),    # cab glazing (#284667-#2d4866 samples)
        ('roof', '#cfcfcf', 'solid'),
        ('seams', '#a8a5a1', 'dark')])

    # Core body: stem, swelling bud, waist under the cab.
    m.loft('shaft', [ring(z, r) for z, r in BODY])

    # Six aerodynamic petals wrap the body with a gentle twist, then open above the cab as tulip tips.
    petals, steps = 6, 10
    for k in range(petals):
        a0 = k * math.tau / petals
        secs = []
        for s in range(steps + 1):
            t = s / steps
            z = 26 + t * (90 - 26)
            twist = 0.55 * t                    # ~32 degrees over the height
            if z <= 74:
                r = body_r(z) + 0.45
            else:                               # petals flare out around the glazed cab
                u = (z - 74) / 16
                r = 6.3 + 1.6 * u + 0.6 * u * u
            half = (0.30 + 0.16 * math.sin(math.pi * min(1.0, t * 1.15))) * (1.0 - 0.75 * max(0.0, (z - 84) / 6))
            th = 0.45 + 0.25 * (1 - t)
            a = a0 + twist
            sec = []
            for da, dr in ((-half, 0.0), (half, 0.0), (half * 0.8, th), (-half * 0.8, th)):
                rr = r + dr
                sec.append((rr * math.cos(a + da), rr * math.sin(a + da), z))
            secs.append(sec)
        m.loft('petal', secs)

    # Equipment floors, glazed cab, roof slab; cab glazing between the petal tips.
    m.loft('cab', [ring(72, 5.9), ring(74.5, 6.1), ring(76.5, 6.1)])
    m.loft('glass', [ring(76.5, 5.7, 16), ring(84.5, 6.3, 16)], smooth=False)
    m.loft('roof', [ring(84.5, 6.5), ring(85.4, 6.5), ring(86.2, 4.2)])
    for i in range(16):
        a = i * math.tau / 16
        m.cyl('seams', (5.72 * math.cos(a), 5.72 * math.sin(a), 76.5),
              (6.32 * math.cos(a), 6.32 * math.sin(a), 84.5), .09, seg=4)
    # Floor joints on the stem (17 floors in the technical block and shaft, approximate rhythm).
    for z in (14, 28, 42, 56, 66):
        r = body_r(z) * 1.004
        m.loft('seams', [ring(z, r), ring(z + .25, r)], cap_start=False, cap_end=False)
    # Short mast at the roof centre.
    m.cyl('seams', (0, 0, 86.2), (0, 0, 89.2), .18, .08, seg=6)

    m.export({'class': 'landmark', 'height': 90, 'heightApproximate': False,
              'sources': ['https://www.igairport.aero/en/media-center/press-releases/istanbul-new-airport-atc-tower-breaks-ground/',
                          'https://www.openstreetmap.org/way/572703385',
                          'https://commons.wikimedia.org/wiki/File:Istanbul_airport_tower.jpg']})
