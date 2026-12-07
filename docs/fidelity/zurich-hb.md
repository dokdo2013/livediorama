# Zurich HB (zurich-hb): station building, Landesmuseum, Gleishalle, Limmat, 2026-12-07

Branch `feat/rail-landmarks-zrh-tyo-busta`. Nothing below is survey-grade: outlines are
OpenStreetMap data, heights are OSM tags where present and photo-based approximations otherwise.

## Evidence

- Station shell: OSM relation 5708936 (`building=train_station`, `height=20`) with three
  `building:part` ways named Suedtrakt (`building:levels=4`), Wannerhalle (`height=24`) and
  Nordtrakt (`building:levels=4`, way 492505576). https://www.openstreetmap.org/relation/5708936
- de.wikipedia "Zuerich Hauptbahnhof" (read 2026-12-07), https://de.wikipedia.org/wiki/Z%C3%BCrich_Hauptbahnhof :
  - Bahnhofshalle (Wanner, 1871): 131 m long, 43 m wide, 26 m high; Neo-Renaissance with
    sandstone facades on the south and east sides; roof "spannt sich ueber sieben Quergiebel".
  - South main facade: central triumph portal in the axis of Bahnhofstrasse, two colossal
    pilasters each side, attic with Helvetia and two seated figures (Ernst Rau), four standing
    figures; side wings end in risalits. Kuppelhalle behind the portal with a lantern.
  - East facade toward the Limmat: arcaded ground floor with terrace and balustrade, two thermal
    windows, segmental arch of the hall ceiling, two side towers and a central turret.
  - North-east wing (1996, Baenziger/Weibel) at Museumstrasse: wave-shaped roof.
  - Gleishalle (1929-33): 294 m x 108 m, six roofs of 17.8 m side by side each over two tracks,
    roof lights at the ridge and on both sides, frames every 14 m; two 1997 outer roofs of 240 m.
    Querhalle 108 m x 24 m glass and steel over the head platform.
  - Note: the classical facades are the south and east ones. The north side is the 1996 modern
    wing, so no classical north facade is modelled (the task brief said "north").
- Landesmuseum: OSM relation 4281153 (`building=museum`, `height=25`, one courtyard ring).
  de.wikipedia "Landesmuseum Zuerich", https://de.wikipedia.org/wiki/Landesmuseum_Z%C3%BCrich :
  Gustav Gull, 1898, castle form ("mittelalterliche Schlossanlage"), tuff from Libingen, a courtyard
  entered "durch ein Portal im hohen Turm", the "Ostfluegel mit dem grossen Eingangsturm".
- Limmat surface: OSM relation 1598599 (`natural=water`, `water=river`, 100 members). The scene
  fetch only read water ways, so the river was missing east of the station.
- Gleishalle platforms 4;5 ... 18: OSM multipolygon relations 5832469-5832475 and 5832585
  (`railway=platform`); platform 3 is a plain way (107555897).

## Changes

- `scripts/rail_landmarks_b.py zurich`: adds the Limmat ring (clipped to the scene box, 35 inner
  islands not cut), the eight platform relations, and splits the 43,860 m2 Gleishalle slab
  (`building=roof`, `height=6`) into nine strips between platform midlines (widths 14.6-17.6 m for
  the six inner roofs, 26.8 / 33.4 m for the two outer bays), each with its ridge over its platform.
- `src/renderer/diorama/rail-structures.ts` `drawHallRoof`: per platform a solid pitched roof over
  the platform with a ridge roof light and frames every 14 m, and a faint glazed band over the
  tracks, so trains under the shed stay visible. The generic 6 m translucent canopy is not drawn
  under a shed; platform number badges are drawn after the roofs.
- `tools/models/rail_landmarks_b.py` -> `public/models/landmark-zurich-hb.ldm` (9,277 tris) and
  `landmark-landesmuseum.ldm` (4,744 tris), built on the bundle outlines (`tools/models/osm_footprint.py`).
  Placement in `src/renderer/diorama/urban-landmarks.ts` (vertex mean of the shell, principal axis).
- Station mesh: sandstone wings (eave 18 m), barrel roof of the Wannerhalle on the OSM part
  (walls 20 m = OSM shell height, ridge 27 m from the 26 m interior height), seven cross gables,
  ridge vents, south portal with pilasters, attic figures and the Kuppelhalle lantern, side
  risalits, east facade with arcades, terrace, thermal windows, two towers and the bell turret,
  wave roof on the east half of the Nordtrakt, glazed Querhalle (13 m).
- Landesmuseum mesh: tuff walls, steep slate roofs (ridge 25 m = OSM height) around the courtyard,
  corner turrets on convex outer corners, the east-wing entrance tower with a copper spire.
- All 38 bridges of the scene (Limmat and Sihl crossings) are drawn at street level in the ground
  pass; they floated 9 m up as white round-capped strokes with a shadow.
- The "Limmat River & Bahnhofquai" chip is moved onto the river: the midpoint of the Limmat
  polygon's cross-section at the chip's latitude (8.542282, 47.3782).
- Labels of underground stations ("(B2)") carry a down marker. A train label is dropped when its
  ground point lies under an over-track hall roof (the train is not visible there).

## Approximations (not measurements)

- Eave heights 18 m (wings), Querhalle 13 m, tower and turret heights, the Landesmuseum eave 15.5 m,
  entrance tower 36 m and spire 44 m, the tower position (east wing, inside the outline) and the
  corner turret positions. The cross gables, thermal windows, pilasters and figures are placed by
  the descriptions, not measured bay by bay.
- The 1996 wave roof extent (east half of the Nordtrakt) is not mapped; it is estimated.
- The Gleishalle roof eave is the OSM height 6 m, the ridge 1.6 m above it is an estimate.

## Remaining

- See the ledger row and the PR review for the measured result.
