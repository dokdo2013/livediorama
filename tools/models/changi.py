"""Changi tower photo-derived massing. Widths are photo estimates; 78m AGL is OSM-tagged, not surveyed.
Official airport states 81m AMSL, not AGL. See docs/fidelity/singapore-changi.md.
"""
import math
from ldm import Model


def build():
    build_tower()
    build_jewel()


def build_tower():
    m = Model('landmark-changi-tower', [
        ('shaft', '#d5bda3', 'solid'), ('cab', '#82918f', 'solid'),
        ('glass', '#334f50', 'glass'), ('roof', '#c7c9be', 'solid'),
        ('seams', '#ac9a88', 'dark')])
    # Slender warm concrete shaft and the flared, three-storey upper head.
    def ring(z, r):
        return [(r*math.cos(i*math.tau/32), r*math.sin(i*math.tau/32), z) for i in range(32)]
    m.loft('shaft', [ring(0,4.6),ring(7,3.8),ring(60,3.8),ring(64,5.4)])
    m.loft('cab', [ring(63,5.1),ring(65,8),ring(69,11.2),ring(72,11.2)])
    m.loft('glass', [ring(72,10.8),ring(76,11.6)], smooth=False)
    m.loft('roof', [ring(76,12),ring(77,11.8),ring(78,9.5)])
    for z,r in [(65,8.1),(68,10.5),(71,11.3)]:
        m.loft('seams',[ring(z,r),ring(z+.22,r)])
    for i in range(16):
        a=i*math.tau/16
        m.cyl('roof',(10.8*math.cos(a),10.8*math.sin(a),72),
              (11.6*math.cos(a),11.6*math.sin(a),76),.13,seg=4)
    m.export({'class':'landmark','height':78,'heightApproximate':True,
              'sources':['https://nowboarding.changiairport.com/discover-changi/things-about-changi-control-tower.html',
                         'https://commons.wikimedia.org/wiki/File:Changi_Airport_control_tower.jpg']})


# ---- Jewel Changi ----------------------------------------------------------------------------
# Evidence (docs/fidelity/singapore-changi.md):
# - OSM way 744520551: height=37, roof:shape=dome, roof:height=27, roof:material=glass,
#   roof:colour=#516272. Footprint 204 x 152 m along an axis 26.2 deg south of east (PCA of the way).
# - Wikipedia "Jewel Changi Airport": toroidal glass-and-steel roof spanning 200 x 150 m, a sloped
#   oculus as the mouth of the 40 m Rain Vortex.
# - OSM way 720156415 (HSBC Rain Vortex pool, ~22 m across): centre 11.7 m off the footprint
#   centroid toward the short axis, so the oculus is off-centre.
# Model axes: +X east, +Y north, metres, origin at the footprint area centroid on the ground.
JEWEL_AXIS = math.radians(-26.2)
JEWEL_A, JEWEL_B = 100.0, 75.0          # semi-axes of the ground ellipse (200 x 150 m)
JEWEL_OC = (0.85, -11.66)               # oculus centre in the footprint's (major, minor) frame
JEWEL_OC_R = 11.0                       # oculus mouth radius (pool ~22 m across)


def _jewel_ring(s, z, n, grow=0.0):
    """Ring at radial parameter s (0 = oculus lip, 1 = outer wall foot), turned onto the map axis."""
    t = s * s * (3 - 2 * s)
    cu, cv = JEWEL_OC[0] * (1 - t), JEWEL_OC[1] * (1 - t)
    a = JEWEL_OC_R + (JEWEL_A - JEWEL_OC_R) * s + grow
    b = JEWEL_OC_R + (JEWEL_B - JEWEL_OC_R) * s + grow
    ca, sa = math.cos(JEWEL_AXIS), math.sin(JEWEL_AXIS)
    pts = []
    for i in range(n):
        q = i * math.tau / n
        u, v = cu + a * math.cos(q), cv + b * math.sin(q)
        pts.append((u * ca - v * sa, u * sa + v * ca, z))
    return pts


def _jewel_profile():
    """(s, z) from the outer wall foot over the crest down to the oculus lip.
    10 m wall (37 m height - 27 m dome roof:height), a quarter-ellipse facade rolling over to the
    37 m crown near the rim, then the roof dishes down into the oculus (the toroid)."""
    sc, sw = 0.72, 0.985
    prof = [(1.0, 0.0), (0.995, 5.0), (sw, 10.0)]
    for k in range(1, 7):
        f = k / 6
        s = sw - (sw - sc) * f
        prof.append((s, 10.0 + 27.0 * math.sqrt(max(0.0, 1 - (1 - f) ** 2))))
    for k in range(1, 7):
        f = k / 6
        s = sc * (1 - f)
        prof.append((s, 25.0 + 12.0 * math.sqrt(max(0.0, 1 - f ** 2))))
    return prof


def build_jewel():
    m = Model('landmark-changi-jewel', [
        ('glass', '#516272', 'glass'), ('lattice', '#d9dfe3', 'solid'),
        ('plinth', '#c9c4ba', 'solid'), ('vortex', '#bfe4ff', 'light'),
        ('oculus', '#e8ecef', 'solid')])
    n = 40
    prof = _jewel_profile()
    m.loft('glass', [_jewel_ring(s, z, n) for s, z in prof], cap_start=False, cap_end=False)
    # Sloped oculus mouth: the lip falls 5 m and narrows into the waterfall.
    lip = _jewel_ring(0.0, 25.0, n)
    ox = sum(p[0] for p in lip) / n
    oy = sum(p[1] for p in lip) / n
    throat = [(ox + (p[0] - ox) * 0.62, oy + (p[1] - oy) * 0.62, 19.0 + 2.5 * math.sin(i * math.tau / n))
              for i, p in enumerate(lip)]
    m.loft('oculus', [lip, throat], cap_start=False, cap_end=False)
    m.cyl('vortex', (ox, oy, 0.0), (ox, oy, 21.0), 6.5, 4.8, seg=12)
    # Concrete plinth ring at the wall foot.
    m.loft('plinth', [_jewel_ring(1.0, 0.0, n, 0.6), _jewel_ring(1.0, 1.6, n, 0.6)], cap_start=False, cap_end=False)
    # Steel lattice: meridian ribs and a few hoops standing just proud of the glass.
    lift = 0.18
    # Diagrid: two spiral rib families crossing in diamonds, as on the real grid shell.
    for fam in (-1, 1):
        for r in range(16):
            q0 = r * math.tau / 16
            secs = []
            for s, z in prof[::2] + ([prof[-1]] if len(prof) % 2 == 0 else []):
                q = q0 + fam * 1.1 * (1 - s)
                t = s * s * (3 - 2 * s)
                cu, cv = JEWEL_OC[0] * (1 - t), JEWEL_OC[1] * (1 - t)
                a = JEWEL_OC_R + (JEWEL_A - JEWEL_OC_R) * s
                b = JEWEL_OC_R + (JEWEL_B - JEWEL_OC_R) * s
                ca, sa = math.cos(JEWEL_AXIS), math.sin(JEWEL_AXIS)
                pts = []
                for dq in (-0.005, 0.005):
                    u, v = cu + (a + lift) * math.cos(q + dq), cv + (b + lift) * math.sin(q + dq)
                    pts.append((u * ca - v * sa, u * sa + v * ca, z + lift))
                secs.append(pts)
            m.loft('lattice', secs, cap_start=False, cap_end=False, close=False)
    for s, z in prof[3::4]:
        m.loft('lattice', [_jewel_ring(s, z + lift, n, lift), _jewel_ring(s, z + lift + 0.35, n, lift)],
               cap_start=False, cap_end=False)
    m.export({'class': 'landmark', 'height': 37, 'heightApproximate': True,
              'sources': ['https://www.openstreetmap.org/way/744520551',
                          'https://www.openstreetmap.org/way/720156415',
                          'https://en.wikipedia.org/wiki/Jewel_Changi_Airport']})
