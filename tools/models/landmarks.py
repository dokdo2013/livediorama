"""Photo-derived architectural landmarks. Sources and approximation limits:
docs/fidelity/sfo-control-tower.md (SFO) and docs/fidelity/incheon-airport.md (ICN towers)."""
import math
from ldm import Model


def build():
    build_sfo_tower()
    build_icn_tower()
    build_icn_apron_tower()


def build_sfo_tower():
    m = Model('landmark-sfo-tower', [
        ('aluminium', '#ccd0d6', 'solid'), ('cab', '#2e5753', 'glass'),
        ('waterfall', '#73b5df', 'light'), ('seam', '#929aa4', 'dark'),
        ('roof', '#dfe2e5', 'solid')])
    # +X east/airfield; waterfall on -X west/landside. Heights are metres.
    # 221ft overall is official. Ring widths and cab dimensions are photo estimates.
    levels = [(0,5.3,5.1),(8,5.4,5.2),(20,5.8,5.6),(32,6.5,6.2),
              (43,7.8,7.2),(51,9.3,8.3),(57,11.2,9.5),(60,12.0,10.1)]
    n = 40
    def ring(z, rx, ry):
        return [(rx*math.cos(i*2*math.pi/n), ry*math.sin(i*2*math.pi/n), z) for i in range(n)]
    m.loft('aluminium', [ring(*v) for v in levels])
    # Recessed waterfall reads as a blue ribbon cut into the curved west face.
    for a,b in zip(levels, levels[1:]):
        def band(v):
            z,rx,ry=v
            return [(rx*1.002*math.cos(t),ry*1.002*math.sin(t),z) for t in [math.pi-.24, math.pi, math.pi+.24]]
        m.loft('waterfall', [band(a), band(b)], cap_start=False, cap_end=False, close=False)
    # Delicate horizontal panel joints, not a stack of heavy concrete disks.
    for z in range(10,60,5):
        for a,b in zip(levels,levels[1:]):
            if a[0] <= z <= b[0]:
                t=(z-a[0])/(b[0]-a[0]); rx=a[1]+(b[1]-a[1])*t; ry=a[2]+(b[2]-a[2])*t
                m.loft('seam',[ring(z,rx*1.002,ry*1.002),ring(z+.07,rx*1.002,ry*1.002)],False,False)
                break
    # Small setback faceted cab, not the former 42m diameter saucer.
    def cab(z,rx,ry):
        return [(1.8+rx*math.cos(i*math.tau/16),ry*math.sin(i*math.tau/16),z) for i in range(16)]
    m.loft('roof',[cab(60,7.0,6.0),cab(60.7,7.1,6.1)],smooth=False)
    m.loft('cab',[cab(60.7,6.5,5.5),cab(64.3,7.1,6.0)],smooth=False)
    for i in range(16):
        a=i*math.tau/16
        m.cyl('roof',(1.8+6.5*math.cos(a),5.5*math.sin(a),60.7),
               (1.8+7.1*math.cos(a),6.0*math.sin(a),64.3),.10,seg=4)
    m.loft('roof',[cab(64.3,7.7,6.6),cab(65.0,7.5,6.4)],smooth=False)
    for x,y,h in [(1,0,67.36),(4,1,66.7),(-1,2,66.5),(2,-3,66.7)]:
        m.cyl('seam',(x,y,65),(x,y,h),.10,seg=6)
    m.export({'class':'landmark','height':67.36,'sources':['https://www.flysfo.com/ATCT','https://front.global/project/sfo-control-tower/']})


# ---- Incheon (ICN) -------------------------------------------------------------------------
# Model axes: +X east, +Y north, +Z up, metres, origin at the mapped tower node on the ground.
# The airfield grid runs NE-SW / NW-SE; satellite imagery shows the main cab roof square to
# bearings 34 and 124 degrees, i.e. a square turned 56 degrees from +X.
ICN_GRID = math.radians(56.0)


def _grid(x, y):
    c, s = math.cos(ICN_GRID), math.sin(ICN_GRID)
    return (x * c - y * s, x * s + y * c)


def _chamfered(z, half, cut, dx=0.0, dy=0.0):
    """Square of half-width `half` with corners cut by `cut`, on the airfield grid (8 points)."""
    h, c = half, min(cut, half * 0.9)
    pts = [(h, -h + c), (h, h - c), (h - c, h), (-h + c, h), (-h, h - c), (-h, -h + c), (-h + c, -h), (h - c, -h)]
    return [(*_grid(x + dx, y + dy), z) for x, y in pts]


def _sphere(m, slot, cz, r, n=24, rings=10):
    secs = []
    for k in range(1, rings):
        a = -math.pi / 2 + k * math.pi / rings
        rr, z = r * math.cos(a), cz + r * math.sin(a)
        secs.append([(rr * math.cos(i * math.tau / n), rr * math.sin(i * math.tau / n), z) for i in range(n)])
    # Close both poles with tiny rings so the dome reaches exactly cz +/- r.
    secs.insert(0, [(0.02 * math.cos(i * math.tau / n), 0.02 * math.sin(i * math.tau / n), cz - r) for i in range(n)])
    secs.append([(0.02 * math.cos(i * math.tau / n), 0.02 * math.sin(i * math.tau / n), cz + r) for i in range(n)])
    m.loft(slot, secs)


def build_icn_tower():
    """ICN main ATC tower (2001), 100.4 m to the radome top (Incheon Airport official blog).

    Proportions read from the 2018 Wikimedia Commons photo (scale = 100.4 m overall) and a
    0.24 m/px satellite tile: pale chamfered-square shaft ~9 m wide, glazed equipment floors,
    a dark recessed waist, a cab flaring outward to the top, an 18.6 m square roof (satellite
    17.7 m) whose sharp corners overhang the cab as pointed eaves, a low rooftop deck and a
    white radome on a drum in the middle of the roof.
    """
    m = Model('landmark-icn-tower', [
        ('shaft', '#d6d8d4', 'solid'), ('trim', '#eef0ee', 'solid'),
        ('glass', '#2e474c', 'glass'), ('cab', '#3a5559', 'glass'),
        ('radome', '#f2f4f5', 'solid'), ('podium', '#cfd3ce', 'solid'),
        ('band', '#566466', 'dark'), ('eave', '#4a565a', 'dark'), ('mast', '#7d848b', 'dark')])
    # Low service podium attached to the south-east face (satellite: walled block SE of the shaft).
    # Its height and extent are uncertain; it is kept low and compact so it reads as a base.
    m.loft('podium', [[(*_grid(x, y), z) for x, y in [(-13, -3), (-13, -23), (13, -23), (13, -3)]]
                      for z in (0, 12)], smooth=False)
    m.loft('trim', [[(*_grid(x, y), z) for x, y in [(-13.3, -2.7), (-13.3, -23.3), (13.3, -23.3), (13.3, -2.7)]]
                    for z in (12, 12.8)], smooth=False)
    # Shaft: ~9 m wide, very slightly narrowing upward.
    m.loft('shaft', [_chamfered(0, 4.5, 1.3), _chamfered(32, 4.4, 1.25), _chamfered(64.5, 4.25, 1.2)], smooth=False)
    m.loft('trim', [_chamfered(64.5, 4.4, 1.2), _chamfered(66, 6.3, 1.6)], smooth=False)
    # Glazed equipment floors 66-80 m with thin floor slabs (about 16.5 m across corners).
    m.loft('glass', [_chamfered(66, 6.2, 1.6), _chamfered(80, 6.2, 1.6)], smooth=False)
    for z in (70.6, 75.2):
        m.loft('trim', [_chamfered(z, 6.35, 1.6), _chamfered(z + 0.4, 6.35, 1.6)], smooth=False)
    # Dark recessed waist 80-82.5 m.
    m.loft('band', [_chamfered(80, 5.9, 1.5), _chamfered(82.5, 5.9, 1.5)], smooth=False)
    # Control cab 82.5-89.5 m, glazing slanting outward towards the top.
    m.loft('cab', [_chamfered(82.5, 6.6, 1.2), _chamfered(89.5, 7.7, 1.2)], smooth=False)
    for i in range(8):
        a = _chamfered(82.5, 6.65, 1.2)[i]; b = _chamfered(89.5, 7.75, 1.2)[i]
        m.cyl('mast', a, b, .12, seg=4)
    # Eave soffit 89.5-91 m spreading to the sharp-cornered roof (18.6 m side, 26 m diagonal),
    # then the roof edge to 92 m.
    m.loft('eave', [_chamfered(89.5, 7.7, 1.2), _chamfered(91, 9.3, 0.0)], smooth=False)
    m.loft('trim', [_chamfered(91, 9.3, 0.0), _chamfered(92, 9.3, 0.0)], smooth=False)
    # Low rooftop deck and drum carrying the radome (6.6 m sphere, top at 100.4 m).
    m.loft('trim', [_chamfered(92, 5.5, 1.0), _chamfered(92.8, 5.0, 1.0)], smooth=False)
    m.cyl('trim', (0, 0, 92.8), (0, 0, 94.6), 1.8, seg=20)
    _sphere(m, 'radome', 97.1, 3.3)
    m.export({'class': 'landmark', 'height': 100.4, 'sources': [
        'https://blog.naver.com/airportpr/224446426684',
        'https://commons.wikimedia.org/wiki/File:Incheon_International_Airport_Air_Traffic_Control_tower_and_terminal_2.jpg',
        'https://www.openstreetmap.org/node/3955261484']})


def build_icn_apron_tower():
    """ICN concourse apron tower (OSM node 14418350840, '계류장 관제탑').

    No published height was found. Satellite shadow (same image as the main tower, whose
    100.4 m sets the sun elevation) and off-nadir lean give roughly 58-64 m to the radome top;
    the model uses 62 m. Slender pale ribbed round shaft (~5 m), short soffit, a narrower
    glazed sub-cab (~10-11 m) under a ~15 m round cab with a thin white rim, and a white radome on a short drum.
    """
    m = Model('landmark-icn-apron-tower', [
        ('shaft', '#d4d8d8', 'solid'), ('trim', '#eef0ee', 'solid'),
        ('glass', '#2e474c', 'glass'), ('cab', '#3a5559', 'glass'),
        ('radome', '#f2f4f5', 'solid'), ('mast', '#7d848b', 'dark')])
    n = 28

    def ring(z, r):
        return [(r * math.cos(i * math.tau / n), r * math.sin(i * math.tau / n), z) for i in range(n)]
    m.loft('shaft', [ring(0, 2.45), ring(42, 2.35)])
    for i in range(8):
        # Vertical ribs (kept plumb so nothing dips below the ground plane).
        a = i * math.tau / 8
        m.cyl('trim', (2.35 * math.cos(a), 2.35 * math.sin(a), 0), (2.35 * math.cos(a), 2.35 * math.sin(a), 42), .22, seg=4)
    m.loft('trim', [ring(42, 2.45), ring(44, 5.0)])
    m.loft('glass', [ring(44, 5.0), ring(49.5, 5.6)], smooth=False)
    m.loft('trim', [ring(49.5, 5.6), ring(50.0, 6.8)])
    m.loft('cab', [ring(50.0, 6.8), ring(55.0, 7.4)], smooth=False)
    for i in range(0, n, 2):
        a = ring(50.0, 7.05)[i]; b = ring(55.0, 7.45)[i]
        m.cyl('mast', a, b, .10, seg=4)
    m.loft('trim', [ring(55.0, 7.7), ring(55.8, 7.6)])
    m.cyl('trim', (0, 0, 55.8), (0, 0, 57.2), 1.8, seg=20)
    _sphere(m, 'radome', 59.5, 2.5)
    m.export({'class': 'landmark', 'height': 62.0, 'sources': [
        'https://www.openstreetmap.org/node/14418350840',
        'https://commons.wikimedia.org/wiki/File:Incheon_International_Airport_Air_Traffic_Control_tower_and_terminal_2.jpg']})
