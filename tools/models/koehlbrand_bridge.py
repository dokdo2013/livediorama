"""Köhlbrandbrücke (Hamburg) pylon: a blue steel diamond with one spike, on a tall concrete pier.

Sources and approximation limits: docs/fidelity/hamburg-port.md.

Published (de.wikipedia 'Köhlbrandbrücke', Stahlbau 44 (1975)): river spans 97.5 + 325 + 97.5 m,
steel pylons standing on 37 m reinforced-concrete piers and reaching 135 m above mean high water,
clearance 53 m, 3.52 m steel box girder with a 17.2 m deck, 88 stays in fans.
Read from the Commons photograph (ref-Köhlbrand_Bridge): blue steel (#3F73B5 lit, #2C5A92 shade),
pale grey concrete piers, legs leave the pier top close together, spread past the deck edges and
join into a single spike at roughly 70-75 % of the height above the deck; one flat beam on the pier.
Leg spread, section sizes, the join height and the pier size are photo estimates.

Exported in two pieces cut at the deck surface (like busan_bridge.py):
  landmark-koehlbrand-bridge-pylon-lower  (water .. deck)
  landmark-koehlbrand-bridge-pylon-upper  (deck .. top)
Axes follow src/renderer/diorama/cable-stayed.ts: +X along the bridge, +Y across, +Z up, z = 0 water.
"""
from ldm import Model
from busan_bridge import clip, rect

# Keep in step with KOEHLBRAND_PYLON_SHAPE and KOEHLBRAND_BRIDGE in src/renderer/diorama/cable-stayed.ts.
NAME = 'landmark-koehlbrand-bridge-pylon'
HEIGHT = 135.0
DECK = 57.0
PIER_TOP = 37.0
PIER_HX, PIER_HY = 6.0, 9.0
LEG_BASE_Y = 5.5
LEG_WIDE_Y, LEG_WIDE_Z = 12.5, 58.0
JOIN_Z = 113.0


def pylon(name):
    m = Model(name, [
        ('steel', '#3f73b5', 'light'),
        ('pier', '#a8a396', 'solid'),
        ('beacon', '#e2412f', 'light'),
    ])
    # Concrete pier with a slightly wider cap.
    m.box('pier', -PIER_HX, PIER_HX, -PIER_HY, PIER_HY, 0, PIER_TOP - 1.2, bevel=0.4)
    m.box('pier', -PIER_HX - 0.6, PIER_HX + 0.6, -PIER_HY - 0.6, PIER_HY + 0.6, PIER_TOP - 1.2, PIER_TOP)
    # Flat steel beam on the pier joining the leg feet.
    m.box('steel', -1.9, 1.9, -LEG_BASE_Y - 1.4, LEG_BASE_Y + 1.4, PIER_TOP, PIER_TOP + 2.6)
    for side in (1, -1):
        m.loft('steel', [
            rect(0, side * LEG_BASE_Y, PIER_TOP, 1.9, 1.5),
            rect(0, side * LEG_WIDE_Y, LEG_WIDE_Z, 1.8, 1.4),
            rect(0, side * 1.0, JOIN_Z, 1.6, 1.2),
        ], smooth=False)
    # Single spike carrying the fan anchorages.
    m.loft('steel', [
        rect(0, 0, JOIN_Z - 3, 1.9, 2.2),
        rect(0, 0, JOIN_Z + 2, 1.8, 1.9),
        rect(0, 0, HEIGHT - 1.0, 1.2, 1.1),
    ], smooth=False)
    m.box('beacon', -0.6, 0.6, -0.6, 0.6, HEIGHT - 1.0, HEIGHT)
    return m


def build():
    sources = [
        'https://de.wikipedia.org/wiki/Köhlbrandbrücke',
        'https://commons.wikimedia.org/wiki/Category:Köhlbrandbrücke',
        'https://www.openstreetmap.org/way/536703976',
    ]
    lower = pylon(NAME + '-lower')
    clip(lower, DECK, keep_above=False)
    lower.export({'class': 'landmark', 'height': DECK, 'sources': sources})
    upper = pylon(NAME + '-upper')
    clip(upper, DECK, keep_above=True)
    upper.export({'class': 'landmark', 'height': HEIGHT, 'sources': sources})
