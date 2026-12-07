# Ports of LA & Long Beach: Vincent Thomas Bridge and Long Beach International Gateway

Scene `port-of-los-angeles`. Data `src/scenes/la-bridges.ts`, runtime `src/renderer/diorama/suspension.ts` and the
shared cable-stayed path (`src/renderer/diorama/cable-stayed.ts`), models `tools/models/la_bridges.py`, deck ways
`scripts/build_la_bridges.py`.

## Vincent Thomas Bridge (suspension, 1963)

- Published: main span 1,500 ft (457 m; [de.wikipedia](https://de.wikipedia.org/wiki/Vincent_Thomas_Bridge) 457.5 m),
  towers 365 ft (111 m), overall 6,060 ft (1,848 m), navigation clearance about 185 ft (56 m), 160 blue LED lamps on the
  main cables since 2005 ([Wikipedia](https://en.wikipedia.org/wiki/Vincent_Thomas_Bridge)). Green steel towers with X
  bracing ([Commons](https://commons.wikimedia.org/wiki/Category:Vincent_Thomas_Bridge)).
- Towers: centres of OSM ways [1011852500](https://www.openstreetmap.org/way/1011852500) (San Pedro side) and
  [1011852499](https://www.openstreetmap.org/way/1011852499) (Terminal Island side), both `bridge:support=yes`,
  `height=111`; 454 m apart.
- Deck: OSM ways [159324574](https://www.openstreetmap.org/way/159324574), [159324588](https://www.openstreetmap.org/way/159324588),
  [1150358357](https://www.openstreetmap.org/way/1150358357) are `highway=construction` (`construction=motorway`) during the
  deck works, so the scene fetch had dropped them and only the label stood over the water. They are added to the bridge
  layer and lifted to the deck height over the suspended spans; the approaches climb to it.
- Estimates (photos): deck surface 62 m (56 m clearance + stiffening truss), cable planes ±10 m, side spans 154 m,
  suspender spacing 15.2 m, leg sections and four struts with X bracing above the deck. The green stiffening truss
  under the deck (the bridge's most visible feature in photos) is drawn as a 6.4 m Warren truss band on the side
  facing the viewer, over the whole suspended section.

## Long Beach International Gateway (cable-stayed, opened 5 Oct 2020; replaced the Gerald Desmond Bridge)

- Published ([Wikipedia](https://en.wikipedia.org/wiki/Long_Beach_International_Gateway)): main span 1,000 ft (304.8 m);
  "main span and back spans 2,000 ft" (so 152.4 m back spans); two 515 ft (157 m) towers whose columns change from an
  octagon at the base to a diamond at the top; clearance 205 ft (62.5 m).
- Section: the short sides of OSM way [1433959973](https://www.openstreetmap.org/way/1433959973) (`man_made=bridge`,
  "Long Beach International Gateway"), 610.9 m apart against the published 609.6 m. Towers 152.4 m in from each end.
- Estimates (photos): twin free-standing white columns ±26 m from the axis, deck surface 66 m, deck half width 20 m,
  20 stays per side per plane, anchorage band 100-152 m. Stays are opaque white (at least 1 px) by day and dim at night;
  no coloured flood glow (the tower lighting in photos is a white wash). Label "Long Beach International Gateway" at
  the middle of the main span.
- The reference photo `ref-Gerald_Desmond_Bridge.jpg` used by earlier reviews shows the demolished arch bridge and is
  not evidence for this bridge.

## Cerritos Channel

The review asked about a line across the water at the Cerritos Channel. The rail crossing there is the Henry Ford
Bridge (OSM way [708075741](https://www.openstreetmap.org/way/708075741), `man_made=bridge`); its two tracks
([669441170](https://www.openstreetmap.org/way/669441170), [669441171](https://www.openstreetmap.org/way/669441171))
are `railway=rail`, `bridge=movable` on the Alameda Corridor. The road crossing next to it is the Commodore Schuyler F.
Heim Bridge (Terminal Island Freeway, e.g. [184557639](https://www.openstreetmap.org/way/184557639)).
Rail segments over mapped water (in any harbour scene) are now drawn on a concrete deck slab with a cast shadow instead
of a bare line on the water. No lift towers are drawn: the bridge type is not recorded in OSM beyond `bridge=movable`.
