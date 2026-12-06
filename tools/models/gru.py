"""GRU (São Paulo/Guarulhos) ATC tower, photo-derived massing. See docs/fidelity/sao-paulo-gru.md.

Evidence: Wikimedia Commons photographs (2007 portrait, 2013 apron panorama, 2024 landside view).
- Shaft: plain exposed-concrete square prism, ~6 m (OSM way 777586119 footprint 6x6 m), no taper,
  with a dark recessed slot running down the visible corner.
- Head: dark inverted-pyramid soffit, a concrete equipment level with a slit window band, a narrow
  balcony slab with railings, one outward-leaning tinted glass cab (faceted; 8 sides used, a
  hexagon is the alternative reading), a thick overhanging roof fascia, a low plant plinth and a
  white spherical radome, with thin whip antennas beside it.
- Height: no published figure was found. ~48 m to the radome top (photo scale range 43-56 m,
  cab roof ~42 m). OSM's untagged-source height=27.45 on the footprint conflicts with every photo
  scale cue and is not used. heightApproximate is set.
"""
import math
from ldm import Model

H = 48.0


def _oct(z, rx, ry, cx=0.0):
    """Faceted head plan: wide front/back faces (+-X airside/landside), canted corners."""
    pts = []
    for i in range(8):
        a = math.pi / 8 + i * math.tau / 8
        pts.append((cx + rx * math.cos(a) / math.cos(math.pi / 8), ry * math.sin(a) / math.cos(math.pi / 8), z))
    return pts


def _sq(z, h):
    return [(h, h, z), (-h, h, z), (-h, -h, z), (h, -h, z)]


def _sq8(z, h):
    """The shaft square sampled on the head's eight facet rays (loft-compatible with _oct)."""
    pts = []
    for i in range(8):
        a = math.pi / 8 + i * math.tau / 8
        k = h / max(abs(math.cos(a)), abs(math.sin(a)))
        pts.append((k * math.cos(a), k * math.sin(a), z))
    return pts


def build():
    m = Model('landmark-gru-tower', [
        ('shaft', '#ece6da', 'dark'), ('slot', '#4a4540', 'dark'),
        ('soffit', '#8a847a', 'solid'), ('head', '#e4ded2', 'dark'),
        ('slit', '#2b2b2b', 'dark'), ('rail', '#c8c8c4', 'solid'),
        ('glass', '#1e2a2e', 'glass'), ('mullion', '#3a3f42', 'dark'),
        ('roof', '#d8d3c9', 'solid'), ('plant', '#a9a399', 'solid'),
        ('radome', '#f4f1e9', 'solid'), ('mast', '#8a8f93', 'dark')])
    # Shaft 0-33 m: 6 m square of light weathered concrete, faint panel joints every ~3.3 m.
    # The shared 'solid' light floors faces turned from the sun at 0.50, which kept the shaft's
    # viewer-facing side charcoal however light the paint. Shaft and head concrete use the flat
    # 'dark' kind (floor 0.62, as the scene's own building prisms) so both faces read as the light
    # grey concrete of the photos. Measured preview pixel: (72,69,63) -> (95,92,86) with lighter paint.
    m.loft('shaft', [_sq(0, 3.0), _sq(33.0, 3.0)], smooth=False)
    for sx, sy in [(1, 1), (-1, 1), (-1, -1), (1, -1)]:
        # Dark recessed corner slot (about 1/8 of the face width), full shaft height.
        x0, x1 = sorted((sx * 2.62, sx * 3.03))
        y0, y1 = sorted((sy * 2.62, sy * 3.03))
        m.box('slot', x0, x1, y0, y1, 0.0, 33.0)
    for z in range(4, 33, 3):
        m.loft('slot', [_sq(z, 3.015), _sq(z + 0.06, 3.015)], cap_start=False, cap_end=False, smooth=False)
    # Inverted-pyramid soffit flaring from the shaft to the head outline.
    m.loft('soffit', [_sq8(33.0, 3.0), _oct(35.0, 6.4, 5.9)], cap_start=False, smooth=False)
    # Concrete equipment level with a slit window band.
    m.loft('head', [_oct(35.0, 6.4, 5.9), _oct(37.2, 6.4, 5.9)], smooth=False)
    m.loft('slit', [_oct(35.7, 6.43, 5.93), _oct(36.7, 6.43, 5.93)], cap_start=False, cap_end=False, smooth=False)
    # Narrow balcony slab, then railings around the cab base.
    m.loft('head', [_oct(37.2, 6.75, 6.25), _oct(38.0, 6.75, 6.25)], smooth=False)
    ring = _oct(38.0, 6.65, 6.15)
    for (x0, y0, _), (x1, y1, _) in zip(ring, ring[1:] + ring[:1]):
        for t in (0.0, 0.34, 0.67):
            px, py = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
            m.cyl('rail', (px, py, 38.0), (px, py, 39.05), 0.04, seg=4, smooth=False)
    m.loft('rail', [_oct(39.0, 6.67, 6.17), _oct(39.1, 6.67, 6.17)], cap_start=False, cap_end=False, smooth=False)
    # Single glazed cab leaning outward (~12 degrees). Lit warm at night via AIRPORT_TOWERS lit + cabZ.
    m.loft('glass', [_oct(38.0, 5.7, 5.2), _oct(42.0, 6.55, 6.05)], smooth=False)
    lo, hi = _oct(38.0, 5.72, 5.22), _oct(42.0, 6.57, 6.07)
    for a, b in zip(lo, hi):
        m.cyl('mullion', a, b, 0.07, seg=4, smooth=False)
    # Thick overhanging roof fascia.
    m.loft('roof', [_oct(42.0, 7.1, 6.6), _oct(43.0, 7.1, 6.6)], smooth=False)
    # Rooftop plant plinth carrying the radome.
    m.box('plant', -2.6, 2.6, -2.3, 2.3, 43.0, 43.4)
    # White spherical radome, ~5.4 m diameter, top at 48 m.
    r = 2.7
    cz = H - r * math.sin(5 * math.pi / 12)  # flat cap of the last ring lands exactly on H
    secs = []
    for k in range(1, 12):
        phi = -math.pi / 2 + k * math.pi / 12
        rr, z = r * math.cos(phi), cz + r * math.sin(phi)
        secs.append([(rr * math.cos(i * math.tau / 20), rr * math.sin(i * math.tau / 20), z) for i in range(20)])
    m.loft('radome', [[(0.6 * x, 0.6 * y, 43.4) for x, y, _ in secs[0]]] + secs)
    # Thin whip antennas at the roof edge on either side of the radome.
    for x, y, top in [(5.6, 3.2, 47.2), (-5.6, -3.2, 47.0), (-5.0, 3.6, 45.6)]:
        m.cyl('mast', (x, y, 43.0), (x, y, top), 0.07, seg=4, smooth=False)
    m.export({'class': 'landmark', 'height': H, 'heightApproximate': True,
              'sources': ['https://commons.wikimedia.org/wiki/File:AeroportoGuarulhos_Torre2.jpg',
                          'https://commons.wikimedia.org/wiki/File:Torre_de_Controle_do_Aeroporto_Internacional_de_Guarulhos.jpg',
                          'https://www.openstreetmap.org/node/2591652102']})
