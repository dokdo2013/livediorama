"""Quay cranes for the maritime scenes. Evidence and limits: docs/fidelity/maritime-cranes.md.

Axes follow ldm.py, with one crane-specific convention: +X points from the quay toward the
water (the boom's outreach side), +Y runs along the quay rail, origin is on the ground midway
between the two rails. The animated trolley, hoist and spreader are drawn by the runtime on
top of the baked sprite, so the dimensions below are mirrored in src/renderer/crane-plan.ts
(CRANE_SPECS) and checked by tests/cranes.test.ts.

Slots are recoloured per operator livery at runtime: legs, boom, frame (A-frame and stays),
stripe (warning band on the A-frame top), house (machinery house), dark (bogies, rails).
"""
from ldm import Model

SLOTS = [('legs', '#d9534f', 'solid'), ('boom', '#d9534f', 'solid'), ('frame', '#d9534f', 'solid'),
         ('stripe', '#f2f0ea', 'solid'), ('house', '#f2f0ea', 'solid'), ('dark', '#3a3d42', 'dark')]

# name: (rail gauge, half leg spacing along the quay, girder height, apex height,
#        outreach beyond the waterside rail, backreach beyond the landside rail)
STS = {
    # Super-post-Panamax (24-25 rows across): ~68 m outreach, ~50 m under the girder.
    'crane-sts-large': (30.5, 9.0, 50.0, 80.0, 68.0, 22.0),
    # Post-Panamax (18-20 rows across), older berths: ~52 m outreach.
    'crane-sts-medium': (30.5, 8.5, 40.0, 66.0, 52.0, 16.0),
}


def seg(m, slot, a, b, r):
    m.cyl(slot, a, b, r, seg=6, smooth=False)


def sts(name, gauge, half_w, gz, apex_z, outreach, back):
    m = Model(name, SLOTS)
    g = gauge / 2
    x_back = -g - back
    x_tip = g + outreach
    leg = 0.95
    for x in (-g, g):
        for y in (-half_w, half_w):
            m.box('dark', x - 1.4, x + 1.4, y - 2.6, y + 2.6, 0.0, 1.6)          # bogie
            m.box('legs', x - leg, x + leg, y - leg, y + leg, 1.6, gz)          # leg
        # sill beam along the rail and the top portal beam
        m.box('legs', x - 0.8, x + 0.8, -half_w, half_w, gz * 0.30, gz * 0.30 + 2.2)
        m.box('legs', x - 1.0, x + 1.0, -half_w - 1.0, half_w + 1.0, gz - 3.0, gz)
    for y in (-half_w, half_w):
        # cross-portal beam over the lanes and a landside diagonal brace
        m.box('legs', -g, g, y - 0.9, y + 0.9, gz - 3.2, gz)
        seg(m, 'legs', (-g, y, gz * 0.30 + 2.2), (-g + gauge * 0.42, y, gz - 3.2), 0.45)
    # Twin box girders of the trolley runway, from the machinery house to the boom tip.
    for y in (-2.7, 2.7):
        m.box('boom', x_back, x_tip, y - 0.8, y + 0.8, gz, gz + 3.2)
    for x in range(int(x_back) + 4, int(x_tip), 8):
        m.box('boom', x - 0.25, x + 0.25, -2.7, 2.7, gz + 2.8, gz + 3.2)
    # Boom tip is slimmer (the hinged part over the water).
    m.box('boom', x_tip - 3.0, x_tip, -3.5, 3.5, gz + 0.4, gz + 2.8)
    # Machinery house at the back end of the girder.
    m.box('house', x_back, x_back + 13.0, -5.2, 5.2, gz + 3.2, gz + 9.0, bevel=0.3)
    m.box('dark', x_back + 1.0, x_back + 12.0, -5.25, 5.25, gz + 3.6, gz + 4.2)
    # A-frame: legs from both portal tops meet at the apex above the waterside rail. The tubes are
    # 1.9 m across so the operator paint (Gamman's red A-frame with a white band, HHLA's blue
    # frame) still covers a couple of pixels in the review-scale diorama, where a 0.75 m radius
    # tube came out 2 px wide and the colour could not be seen at all.
    apex_x = g - 5.0
    split1, split2 = 0.62, 0.82
    for y0, y1 in ((-half_w * 0.8, -2.4), (half_w * 0.8, 2.4)):
        for x0 in (g, -g):
            a = (x0, y0, gz + 3.2)
            b = (apex_x, y1, apex_z)
            lerp = lambda t: tuple(a[i] + (b[i] - a[i]) * t for i in range(3))
            seg(m, 'frame', a, lerp(split1), 0.95)
            seg(m, 'stripe', lerp(split1), lerp(split2), 0.98)
            seg(m, 'frame', lerp(split2), b, 0.95)
    # Apex cap: painted as the warning band so the top colour reads even where the frame tubes are
    # thinner than a pixel pair (the Busan Gamman and HHLA liveries both put white/orange up here).
    m.box('frame', apex_x - 2.4, apex_x + 2.4, -3.4, 3.4, apex_z - 2.2, apex_z - 0.6)
    m.box('stripe', apex_x - 2.6, apex_x + 2.6, -3.6, 3.6, apex_z - 0.6, apex_z + 1.0)
    # Forestays to the boom and the backstay to the house.
    for y in (-2.4, 2.4):
        for t in (0.42, 0.92):
            seg(m, 'frame', (apex_x, y, apex_z - 0.8), (g + outreach * t, y, gz + 3.2), 0.32)
        seg(m, 'frame', (apex_x, y, apex_z - 0.8), (x_back + 6.0, y, gz + 9.0), 0.32)
    m.export({'class': 'crane', 'gauge': gauge, 'halfWidth': half_w, 'girderZ': gz, 'apexZ': apex_z,
              'outreach': outreach, 'backreach': back})


def harbour(name='crane-harbour'):
    """Rail-mounted portal level-luffing crane (general cargo, shipyard, museum quays)."""
    m = Model(name, [('legs', '#d9534f', 'solid'), ('boom', '#d9534f', 'solid'),
                     ('house', '#f2f0ea', 'solid'), ('dark', '#3a3d42', 'dark')])
    g, w, ph = 3.2, 3.0, 9.0
    for x in (-g, g):
        for y in (-w, w):
            m.box('dark', x - 0.7, x + 0.7, y - 1.2, y + 1.2, 0.0, 0.9)
            seg(m, 'legs', (x, y, 0.9), (x * 0.55, y * 0.55, ph), 0.35)
    m.box('legs', -g * 0.7, g * 0.7, -w * 0.7, w * 0.7, ph - 0.8, ph)
    m.cyl('legs', (0, 0, ph), (0, 0, ph + 1.2), 2.2, seg=12, smooth=False)
    m.box('house', -3.0, 2.4, -1.9, 1.9, ph + 1.2, ph + 5.0, bevel=0.2)
    m.box('dark', -5.2, -3.0, -1.6, 1.6, ph + 1.6, ph + 4.0)              # counterweight
    m.box('house', 1.0, 2.6, -0.8, 0.8, ph + 2.2, ph + 4.0)                # cab
    seg(m, 'boom', (0.6, 0, ph + 5.0), (-0.2, 0, ph + 13.0), 0.35)        # A-mast
    for y in (-0.6, 0.6):
        seg(m, 'boom', (1.6, y, ph + 2.0), (23.0, y * 0.4, ph + 11.0), 0.32)  # jib
    seg(m, 'boom', (-0.2, 0, ph + 13.0), (23.0, 0, ph + 11.2), 0.12)      # luffing tie
    seg(m, 'boom', (23.0, 0, ph + 11.0), (25.0, 0, ph + 10.4), 0.22)      # jib nose
    m.export({'class': 'crane', 'portalHeight': ph, 'jibReach': 25.0})


def build():
    for name, spec in STS.items():
        sts(name, *spec)
    harbour()
