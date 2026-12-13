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


def bnct_armg(name='yard-bnct-armg'):
    """BNCT official equipment photo 03: solid red portal, deep beam, white sign plates.

    Nominal span, base and height follow the current yard layout, not photo measurements.
    Rail bogies are schematic and the hoist is stowed above the stack clearance envelope.
    """
    m = Model(name, SLOTS + [('sign', '#e5e5df', 'solid')])
    for x in (-15, 15):
        for y in (-5, 5):
            m.box('dark', x-.65, x+.65, y-1.10, y+1.10, 0, 1.2)
            m.box('frame', x-.85, x+.85, y-.85, y+.85, 1.2, 22.0)
        m.box('frame', x-.9, x+.9, -5.9, 5.9, 1.2, 2.45)
        m.box('boom', x-1.0, x+1.0, -5.9, 5.9, 21.3, 23.0)
    for y in (-4.45, 4.45):
        m.box('frame', -16.1, 16.1, y-.77, y+.77, 20.7, 24.0)
        outside = y + (.78 if y > 0 else -.78)
        for x, width in [(-8.4,3.2), (-3.4,2.0), (2,3.8), (8.6,3.0)]:
            m.box('sign', x-width/2, x+width/2, outside-.04, outside+.04, 22.35, 23.12)
        seg(m, 'frame', (-15.7, outside, 24.9), (15.7, outside, 24.9), .09)
        for x in (-15.6, -10, -5, 0, 5, 10, 15.6):
            seg(m, 'frame', (x,outside,24), (x,outside,24.9), .09)
    m.box('boom', -7.3, -3.7, -5.05, 5.05, 24.0, 25.45)
    for y in (-.85, .85):
        seg(m, 'dark', (-5.5,y,24), (-5.5,y,19.25), .075)
    m.box('dark', -6.75, -4.25, -1.5, 1.5, 18.65, 19.25)
    m.export({'class': 'yard-equipment', 'kind': 'armg', 'span': 30, 'height': 24})


def dgt_armg():
    """DGT official ARMG photos: orange braced portal, white plates, dark cable reel.

    Dimensions are nominal scene dimensions, not a survey of the machine.
    """
    m = Model('yard-dgt-armg', SLOTS + [('sign', '#e5e5df', 'solid'), ('spreader', '#d6ab37', 'solid')])
    for x in (-17, 17):
        for y in (-5, 5):
            m.box('dark', x-.6, x+.6, y-.95, y+.95, 0, 1.2)
            seg(m, 'frame', (x,y,1.2), (x,y*.74,21.1), .70)
        m.box('frame', x-.8, x+.8, -6, 6, 1.2, 2.35)
        seg(m, 'frame', (x,-4.7,3), (x,3.8,15.8), .30)
        m.box('boom', x-.9, x+.9, -2.0, 1.7, 2.35, 4.5)
    m.cyl('dark', (17.55,0,4.4), (17.95,0,4.4), 1.55, seg=12)
    for y in (-3.8,3.8):
        m.box('frame', -17.8, 17.8, y-.67, y+.67, 20.6, 24)
        sign_y = y + (.69 if y > 0 else -.69)
        for x in (-7,0,7):
            m.box('sign', x-1.7, x+1.7, sign_y-.04, sign_y+.04, 22.15, 23.1)
    m.box('frame', -4.1, -.4, -4.55, 4.55, 24, 25.5)
    for y in (-.8,.8):
        seg(m, 'dark', (-2.25,y,24), (-2.25,y,19.25), .075)
    m.box('spreader', -3.5,-1,-1.5,1.5,18.65,19.25)
    m.export({'class': 'yard-equipment', 'kind': 'armg', 'span': 34, 'height': 24})


def build():
    rtg()
    straddle()
    bnct_armg()
    dgt_armg()
