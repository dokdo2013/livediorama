"""Yard equipment for maritime scenes: RTG (rubber-tyred gantry) and straddle carrier.

Evidence for the dimensions is in src/renderer/diorama/yard-gen.ts (GANTRY):
RTG spans 23.5 m over 6 container rows plus a truck lane, about 18 m tall (1-over-5);
a straddle carrier covers one row at 14.5 m. Until now both were drawn only as flat
footprints in UrbanMapLayer, which is why the Busan New Port review kept measuring
"no straddle carriers and no yard cranes" even after the 460 gantries landed.

Axes follow ldm.py. For a yard machine +X runs ACROSS the block (the span direction),
+Y runs ALONG it (the travel direction), origin on the ground at the block centre.
"""
from ldm import Model

SLOTS = [
    ('frame', '#e8e4d8', 'solid'),   # portal legs, top girders
    ('boom', '#d9534f', 'solid'),    # trolley beam / mast
    ('house', '#f2f0ea', 'solid'),   # machinery house, cab
    ('dark', '#3a3d42', 'dark'),     # wheels, tyres, spreader
]


def seg(m, slot, a, b, r):
    m.cyl(slot, a, b, r, seg=6, smooth=False)


def rtg(name='yard-rtg'):
    """Rubber-tyred gantry: a portal that straddles six container rows plus a truck lane."""
    m = Model(name, SLOTS)
    span = 23.5 / 2          # half span across the block
    base = 7.0 / 2           # half wheelbase along it
    leg = 0.85
    girder = 15.5            # underside of the top girder
    top = 18.0               # gantry height (1-over-5)

    # Bogies and tyres: eight wheels, two per corner.
    for x in (-span, span):
        for y in (-base, base):
            for dy in (-1.3, 1.3):
                m.box('dark', x - 1.5, x + 1.5, y + dy - 0.55, y + dy + 0.55, 0.0, 1.5)
            m.box('dark', x - 1.7, x + 1.7, y - 2.2, y + 2.2, 1.5, 2.1)      # sill beam

    # Legs (slightly tapered) and the top girders they carry.
    for x in (-span, span):
        for y in (-base, base):
            seg(m, 'frame', (x, y, 2.1), (x * 0.94, y * 0.94, girder), leg)
    for y in (-base, base):
        m.box('frame', -span, span, y - 0.9, y + 0.9, girder, top)

    # Trolley beam across the span, with the trolley and its spreader hanging under it.
    m.box('boom', -span + 1.0, span - 1.0, -1.1, 1.1, top - 1.4, top - 0.2)
    m.box('house', -2.2, 2.2, -1.5, 1.5, top - 3.0, top - 1.4)               # trolley
    for dy in (-0.7, 0.7):
        seg(m, 'dark', (-1.4, dy, top - 3.0), (-1.4, dy, 9.0), 0.12)         # hoist ropes
    m.box('dark', -3.4, 0.6, -1.9, 1.9, 7.4, 9.0)                            # spreader

    # Machinery house at one end, cab at the other, walkway along the waterside leg.
    m.box('house', span - 3.4, span - 0.2, -2.4, 2.4, girder, top + 2.6, bevel=0.15)
    m.box('house', -span + 0.2, -span + 2.6, -1.8, 1.8, girder, girder + 2.8, bevel=0.15)
    m.box('frame', -span, span, base - 0.5, base + 0.5, girder - 0.6, girder)

    m.export({'class': 'yard-equipment', 'kind': 'rtg', 'span': 23.5, 'height': top})


def straddle(name='yard-straddle'):
    """Straddle carrier: one row wide, 1-over-3, 14.5 m tall."""
    m = Model(name, SLOTS)
    half = 1.75              # half width over the container
    base = 3.2
    top = 14.5

    for x in (-half, half):
        for y in (-base, base):
            m.box('dark', x - 0.55, x + 0.55, y - 0.75, y + 0.75, 0.0, 1.3)   # wheel
    for x in (-half, half):
        seg(m, 'frame', (x, -base, 1.3), (x, -base, top - 1.6), 0.30)
        seg(m, 'frame', (x, base, 1.3), (x, base, top - 1.6), 0.30)
    for y in (-base, base):
        m.box('frame', -half, half, y - 0.45, y + 0.45, top - 1.6, top)
    m.box('house', -half, half, -base + 0.2, -base + 2.6, top, top + 2.2, bevel=0.15)
    m.box('dark', -1.2, 1.2, -1.4, 1.4, 6.0, 7.6)                            # spreader

    m.export({'class': 'yard-equipment', 'kind': 'straddle', 'height': top})


def build():
    rtg()
    straddle()
