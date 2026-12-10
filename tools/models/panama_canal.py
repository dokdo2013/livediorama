"""Panama Canal lock furniture: miter gate pair (Miraflores, Pedro Miguel), Cocoli rolling gate,
and the towing locomotive ('mula') that runs on the lock walls.

Sources and approximation limits: docs/fidelity/panama-canal.md.

Published (Panama Canal Authority 'Design of the locks', Wikipedia 'Panama Canal locks',
'Panama Canal expansion project'):
- original chambers 110 ft (33.53 m) wide; each miter gate has two leaves 65 ft (19.81 m) wide
  and 7 ft (2.13 m) thick that close to a V pointing upstream;
- Neopanamax chambers 55 m wide, closed by rolling (sliding) gates;
- mules run on 5 ft gauge track on the lock walls (rack between the rails on the towing track).
Mule size, gate thickness of the rolling gate and every colour are photo estimates.

Axes: +X = upstream (toward the lake) for gates, forward for the mule; +Y across; +Z up;
z = 0 is the water / ground plane, the wall top is WALL_TOP above it (keep in step with
CANAL_WALL_TOP_M in src/renderer/diorama/canal-locks.ts).
"""
import math
from ldm import Model

WALL_TOP = 12.0  # diorama wall height (real walls about 25 m over the lower pool)
CHAMBER = 33.53
LEAF = 19.81
LEAF_T = 2.13


def miter_gate():
    m = Model('landmark-panama-miter-gate', [
        ('steel', '#4b5157', 'solid'),
        ('walk', '#c9c4b6', 'light'),
        ('rail', '#e8e4da', 'light'),
        ('lamp', '#ffe3a0', 'light'),
    ])
    half = CHAMBER / 2
    apex = math.sqrt(LEAF * LEAF - half * half)  # how far upstream the V points (m)
    for side in (1, -1):
        # Leaf from the hinge on the wall (x = 0, y = side * half) to the mitre at the centre line.
        hx, hy = 0.0, side * half
        tx, ty = apex, 0.0
        ux, uy = (tx - hx) / LEAF, (ty - hy) / LEAF
        nx, ny = -uy * LEAF_T / 2, ux * LEAF_T / 2
        sec = lambda z, dz=0.0: [(hx + nx, hy + ny, z), (tx + nx, ty + ny, z), (tx - nx, ty - ny, z), (hx - nx, hy - ny, z)]
        m.loft('steel', [sec(0.0), sec(WALL_TOP - 0.6)], smooth=False)
        m.loft('walk', [sec(WALL_TOP - 0.6), sec(WALL_TOP)], smooth=False)
        # Hand rails on both edges of the walkway, and vertical ribs on the downstream face.
        for k in (1, -1):
            ox, oy = nx * k * 0.85, ny * k * 0.85
            m.cyl('rail', (hx + ox, hy + oy, WALL_TOP + 1.1), (tx + ox, ty + oy, WALL_TOP + 1.1), 0.09, seg=5, smooth=False)
        for f in (0.2, 0.4, 0.6, 0.8):
            px, py = hx + (tx - hx) * f - nx * 1.08, hy + (ty - hy) * f - ny * 1.08
            m.box('steel', px - 0.25, px + 0.25, py - 0.25, py + 0.25, 0.0, WALL_TOP - 0.6)
        # Gate-operating machinery housing ('bull wheel') on the wall behind the hinge.
        m.box('walk', -6.0, -1.0, side * (half + 2.0), side * (half + 6.5), WALL_TOP, WALL_TOP + 1.4, bevel=0.2)
        m.box('lamp', -0.4, 0.4, side * (half + 1.0) - 0.4, side * (half + 1.0) + 0.4, WALL_TOP, WALL_TOP + 7.5)
    m.export({'class': 'landmark', 'height': WALL_TOP + 7.5, 'sources': [
        'https://en.wikipedia.org/wiki/Panama_Canal_locks', 'https://pancanal.com/en/design-of-the-locks/']})


def rolling_gate():
    m = Model('landmark-panama-rolling-gate', [
        ('steel', '#5a5f63', 'solid'),
        ('deck', '#bdb8ab', 'light'),
        ('rail', '#e8e4da', 'light'),
        ('niche', '#d6d2c6', 'light'),
    ])
    span, thick = 57.6, 10.0  # gate leaf slightly longer than the 55 m chamber (estimate)
    m.box('steel', -thick / 2, thick / 2, -span / 2, span / 2, 0.0, WALL_TOP - 0.5)
    m.box('deck', -thick / 2, thick / 2, -span / 2, span / 2, WALL_TOP - 0.5, WALL_TOP)
    for k in (1, -1):
        m.cyl('rail', (k * (thick / 2 - 0.3), -span / 2, WALL_TOP + 1.1), (k * (thick / 2 - 0.3), span / 2, WALL_TOP + 1.1), 0.09, seg=5, smooth=False)
    # Truss panels on the faces of the box girder.
    for i in range(-5, 6):
        y = i * span / 11
        for k in (1, -1):
            m.box('steel', k * thick / 2 - 0.2, k * thick / 2 + 0.2, y - 0.3, y + 0.3, 0.0, WALL_TOP - 0.5)
    # Carriage housings at both ends where the gate runs into its recess.
    for k in (1, -1):
        y0, y1 = sorted((k * (span / 2 - 1), k * (span / 2 + 6)))
        m.box('niche', -thick / 2 - 2, thick / 2 + 2, y0, y1, WALL_TOP, WALL_TOP + 1.2, bevel=0.3)
    m.export({'class': 'landmark', 'height': WALL_TOP + 1.2, 'sources': [
        'https://en.wikipedia.org/wiki/Panama_Canal_expansion_project']})


def mule():
    m = Model('landmark-panama-mule', [
        ('body', '#c4c8cc', 'solid'),
        ('dark', '#3d4248', 'solid'),
        ('glass', '#35414d', 'glass'),
        ('stripe', '#2f5f9a', 'solid'),
        ('red', '#c4362f', 'solid'),
        ('lamp', '#fff1c4', 'light'),
    ])
    L, W, H = 16.0, 3.3, 4.2
    z0 = 0.0  # on the rails; the runtime lifts it onto the wall top
    m.box('dark', -L / 2 + 0.6, L / 2 - 0.6, -W / 2 + 0.2, W / 2 - 0.2, z0, z0 + 1.0)  # bogies
    m.box('body', -L / 2 + 3.0, L / 2 - 3.0, -W / 2, W / 2, z0 + 1.0, z0 + 3.1, bevel=0.15)  # machinery bay
    for k in (1, -1):
        x0, x1 = sorted((k * (L / 2 - 3.0), k * (L / 2)))
        m.box('body', x0, x1, -W / 2, W / 2, z0 + 1.0, z0 + H - 0.4, bevel=0.2)  # end cabs
        gx0, gx1 = sorted((k * (L / 2 - 0.05), k * (L / 2 - 2.6)))
        m.box('glass', gx0, gx1, -W / 2 - 0.03, W / 2 + 0.03, z0 + 2.6, z0 + H - 0.7)
        m.box('dark', x0, x1, -W / 2 + 0.2, W / 2 - 0.2, z0 + H - 0.4, z0 + H)
        m.box('lamp', k * L / 2 - 0.1 * k, k * L / 2 + 0.05 * k, -0.4, 0.4, z0 + 1.6, z0 + 2.0)
    m.box('red', -L / 2 + 0.01, L / 2 - 0.01, -W / 2 - 0.02, W / 2 + 0.02, z0 + 1.2, z0 + 1.45)
    m.box('stripe', -L / 2 + 0.01, L / 2 - 0.01, -W / 2 - 0.02, W / 2 + 0.02, z0 + 1.45, z0 + 1.75)
    # Towing winch drum on the roof of the machinery bay.
    m.cyl('dark', (-1.4, 0, z0 + 3.7), (1.4, 0, z0 + 3.7), 0.7, seg=12)
    m.export({'class': 'landmark', 'height': z0 + H, 'sources': [
        'https://en.wikipedia.org/wiki/Panama_Canal_locks#Mules']})


def build():
    miter_gate()
    rolling_gate()
    mule()
    bridge_of_americas()

def bridge_of_americas():
    """Bridge of the Americas (1962): a steel through-arch over the canal, no towers.

    Published (Wikipedia 'Bridge of the Americas'): total length 1,654 m, main arch span 344 m,
    clearance 61.3 m above high water, four lanes. The arch is a tied arch: the deck hangs from two
    ribs that spring from the deck ends, with no pylons and no cables, which is what separates it from
    the Centennial Bridge upstream. At diorama scale the ribs read as two thin arcs above the deck.
    """
    m = Model('landmark-panama-bridge', [
        ('deck', '#9aa0a6', 'solid'),
        ('steel', '#8d9298', 'solid'),
        ('rib', '#b9bec4', 'solid'),
        ('hanger', '#7c8288', 'solid'),
        ('pier', '#b3aca0', 'solid'),
        ('road', '#4a4e54', 'solid'),
        ('lamp', '#fff1c4', 'light'),
    ])
    SPAN, RISE, DECK_W, DECK_T = 344.0, 61.3, 22.0, 2.4
    z = DECK_T
    # Deck across the span and the approach boxes either side.
    m.box('deck', -SPAN / 2, SPAN / 2, -DECK_W / 2, DECK_W / 2, 0.0, z)
    m.box('road', -SPAN / 2, SPAN / 2, -DECK_W / 2 + 0.6, DECK_W / 2 - 0.6, z, z + 0.35)
    for k in (-1, 1):
        a, b = sorted((k * SPAN / 2, k * (SPAN / 2 + 120.0)))
        m.box('deck', a, b, -DECK_W / 2, DECK_W / 2, 0.0, z)
        m.box('road', a, b, -DECK_W / 2 + 0.6, DECK_W / 2 - 0.6, z, z + 0.35)
        # Approach pier under the deck end.
        m.box('pier', k * SPAN / 2 - 6, k * SPAN / 2 + 6, -DECK_W / 2, DECK_W / 2, 0.0, 0.0)
    # Two arch ribs, one either side of the deck, springing from the deck ends.
    seg = 24
    for sy in (-DECK_W / 2 + 1.2, DECK_W / 2 - 1.2):
        prev = None
        for i in range(seg + 1):
            t = i / seg
            x = -SPAN / 2 + SPAN * t
            # parabolic rise, apex at mid-span
            y = z + RISE * (4 * t * (1 - t))
            if prev is not None:
                (px, py) = prev
                m.box('rib', min(px, x), max(px, x), sy - 0.7, sy + 0.7, min(py, y) - 0.5, max(py, y) + 0.5)
            prev = (x, y)
    # Hangers from each rib down to the deck.
    for i in range(2, seg - 1, 2):
        t = i / seg
        x = -SPAN / 2 + SPAN * t
        y = z + RISE * (4 * t * (1 - t))
        for sy in (-DECK_W / 2 + 1.2, DECK_W / 2 - 1.2):
            m.box('hanger', x - 0.25, x + 0.25, sy - 0.25, sy + 0.25, z, y)
    # Road lamps along the deck edges.
    for i in range(0, 11):
        x = -SPAN / 2 + SPAN * i / 10
        for sy in (-DECK_W / 2 + 0.9, DECK_W / 2 - 0.9):
            m.box('lamp', x - 0.4, x + 0.4, sy - 0.4, sy + 0.4, z + 0.35, z + 0.8)
    m.export({'class': 'landmark', 'height': z + RISE, 'sources': [
        'https://en.wikipedia.org/wiki/Bridge_of_the_Americas',
        'https://www.openstreetmap.org/way/27209370']})

