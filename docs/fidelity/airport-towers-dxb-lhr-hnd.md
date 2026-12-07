# Control towers and labels: Dubai, Heathrow, Haneda (2026-12-07)

The three scenes drew a generic shaft-and-saucer tower at hand-typed points 95-285 m from the
real towers, and several runway and terminal labels sat hundreds of metres off. This change puts
each tower on its OpenStreetMap aircraft-control feature, bakes a photo-derived Blender model
for it, and moves the labels onto the mapped runways and terminals.

## Positions and heights

| Scene | Before | Now (OSM) | Offset fixed | Height used | Height source |
|---|---|---|---|---|---|
| dubai-airport | 55.3568, 25.2529 | [node 4481230343](https://www.openstreetmap.org/node/4481230343) 55.3576175, 25.2507036 | 258 m | 87 m to the mast tip | [Wikipedia, Control tower](https://en.wikipedia.org/wiki/Dubai_International_Airport#Control_tower) citing Bechtel (87 m, phase two). Roof vs mast tip is not published |
| london-heathrow | -0.4614, 51.4718 | [node 12886892988](https://www.openstreetmap.org/node/12886892988) -0.4655094, 51.4717604 | 285 m | 87 m overall | Wikipedia "Heathrow Terminal 5" / "History of Heathrow Airport" (87 m, 285 ft, in service April 2007); OSM `height=86.87` |
| tokyo-haneda | 139.7848, 35.5512 | [way 319515856](https://www.openstreetmap.org/way/319515856) centre 139.783969, 35.5517247 | 95 m | 115.7 m overall | [MLIT press material](https://www.mlit.go.jp/common/000056292.pdf) ("新管制塔＝115.7m", in service 2010-01-12). OSM `height=140` is not used |

`map-osm.json` was patched in place (only `tower` and `landmarks`; layers are byte-identical) and
`scripts/fetch_airport_scene.py` carries the same values, so a refetch reproduces them.

## Models (`tools/models/towers_a.py`, `blender -b -P tools/models/build_all.py -- towers_a`)

Shapes were read from photographs by an image reviewer working read-only in an empty folder
(Commons category [London Heathrow airport tower](https://commons.wikimedia.org/wiki/Category:London_Heathrow_airport_tower),
Commons category [Airport tower of Tokyo International Airport](https://commons.wikimedia.org/wiki/Category:Airport_tower_of_Tokyo_International_Airport),
for Dubai the Commons photos are tiny so Flickr CC photos were added:
[148868231](https://www.flickr.com/photos/25554176@N00/148868231),
[45430963](https://www.flickr.com/photos/37815397@N00/45430963),
[52060264803](https://www.flickr.com/photos/39551170@N02/52060264803) (2022, navy wrap),
[Commons AN2075671](https://commons.wikimedia.org/wiki/File:Airbus_A330-243,_Emirates_AN2075671.jpg)).
Plan sizes and bearings were then measured on Esri z19 satellite tiles (0.09-0.14 m/px).
Model axes +X east, +Y north; the published height is taken as the overall top including masts
(the table rule: baked mesh top == `AIRPORT_TOWERS` height). Each LDM is under 65 KB.

| Model | Tris / bytes | What it shows |
|---|---|---|
| `landmark-lhr-tower` | 2,054 / 62,960 | Rounded-triangle teal-glass podium (OSM way 1392144236, ~38 m) on dark pilotis with white floor slabs and a set-back top floor; 5 m white ringed shaft with a line of portholes and a pipe; grey sleeve with three flat plates; orange-red drum; dark saucer walkway; three-row teal cab flaring to 17.7 m (satellite); three cable pairs to concrete pyramid footings at bearings 314°, 52°, 176° and 30-34 m (satellite) |
| `landmark-hnd-tower` | 2,076 / 63,268 | 38 x 26 m white podium (satellite, long axis 151°) with entrance canopy, parapet and AC boxes; 16 m white untapered shaft; three wedge fins on the entrance face; inverted wedding-cake head of three bevelled rings (ring 1 = 27 m, satellite) with recessed louvres and a pale window band; light collar; outward-leaning dark cab; flared roof disc with rail masts and antenna cluster |
| `landmark-dxb-tower` | 2,106 / 64,376 | Connector block with blue-green glazing and walkway stubs toward Concourses C and B; navy shaft with a gold crossing-helix wrap and logo panel (the look since ~2022); four curved silver blade ribs with chunky ties and one zig-zag per bay; two teal glazed levels on white decks with railings; flared roof fascia; tripod lattice mast |

These are **photo-derived approximations**, not survey models. Known conflicts:

- HND shaft: OSM 13.4 m and satellite ~14.5 m vs photo proportions ~21 m. The model uses 16 m
  with the satellite 27 m ring 1.
- DXB head: satellite roof 12.8 ± 1.5 m vs photo proportions ~17 m; the model uses ~16 m roof,
  ~13-14 m glass. Whether 87 m is to the roof or the mast tip is unknown (mast tip chosen).
  The navy/gold wrap is from 2022 and 2024 photos; earlier photos show a silver shaft.
- DXB rib bearings: satellite read ribs on the north/south sides (± 20°); the model uses
  0/90/180/270.
- LHR south anchor: satellite 20-25 m and least certain; the model puts it at 30 m so the
  cables clear the podium.

Renderer: `AIRPORT_TOWERS` gains the three entries (lit cab, red roof lamp, fallback boxes) and an
optional `clearance` radius for parked aircraft where the model base reaches past the shaft
(Heathrow cable anchors 37 m, Haneda podium 27 m, Dubai connector 16 m). The tower is baked into
the existing static block cache; nothing is rebuilt per frame.

## Render vs photo reviews (Blender workbench renders, read-only image reviewer)

| Round | LHR | HND | DXB | Main fixes after the round |
|---|---|---|---|---|
| 1 | 5 | 4 | 5 | Cables pierced the podium (anchors moved out, podium corners reduced); HND head rebuilt as 3 rings + louvres + window band; DXB X-bracing to zig-zag, tube ribs to blades |
| 2 | 6.5 | 5 | 6 | LHR collar plates with vertical edges and cable tips below the sleeve, deep saucer walkway, 3-row cab, pyramid footings; HND collar + shorter cab + bevelled roof, podium runs forward of the shaft; DXB thicker shaft and neck with a cone, chunky members, walkways square to the block |
| 3 | 6.5 | 6 | 6.5 | LHR saucer recoloured mid grey (the crown read as a black slab); HND louvre band less recessed (read as a gap). A suspected flipped-normal on DXB ribs was checked on the LDM: closed volume +415 m³, stored normals agree with winding on 368/368 rib triangles; the dark top-view faces are the workbench light. Remaining asks are size conflicts with satellite/OSM (HND shaft, DXB head) kept as documented |

## Labels

Runway labels sit on the stitched OSM centre line 1,100 m in from the first designator's
threshold (as Incheon, PR #20). Terminal labels sit on the pole of inaccessibility of their OSM
outline. `tests/towers-dxb-lhr-hnd.test.ts` checks < 5 m from the centre line and > 40 m inside the
outline.

| Label | Before → after | Anchor |
|---|---|---|
| DXB Runway 12L / 30R | 549 m off → on centre line | 12L end + 1,100 m |
| DXB Runway 12R / 30L | off → on centre line | 12R end + 1,100 m |
| DXB Terminal 3 & Concourse B | between Concourse C and B → Concourse B | 50 m inside |
| DXB Concourse A (new) | — | 50 m inside |
| DXB Terminal 1 & Concourse D | ~1.3 km → OSM Terminal 1 | 60 m inside |
| DXB Terminal 2 | north of the building → inside | 47 m inside |
| HND Runway C (16L / 34R) | 85 m → on centre line | 16L end + 1,100 m |
| HND Offshore Runway D (05 / 23) | 876 m (over water) → on centre line | 05 end + 1,100 m |
| HND Runway A, Runway B (new) | — | 16R / 04 end + 1,100 m |
| HND Terminals 1-3 | inside bbox → pole of outline | 48-75 m inside |
| LHR runways, T2-T5 | 8-9 m → on centre line / pole of outline | 73-98 m inside |

## Stands

The tower moves change no stand: `planStands` with the old point (generic 12.6 m disc), the OSM
site with the new clearance, and no tower at all all give DXB 73, LHR 66, HND 45. The density
floor in `tests/airport-stands-density.test.ts` is unchanged; that test's renderer mirror now reads
`clearance` too.

## Preview reviews (PR #52 preview, read-only image reviewer, TinySFO = 10)

Captures: wide day, tower close-up (`at=<tower lon,lat>,2.0`), night wide and night tower, 1600 x 1000,
compared with the before captures, the photos above and the z19 satellite crop.

| Round (head) | DXB overall / tower | LHR overall / tower | HND overall / tower |
|---|---|---|---|
| before (main) | 5.5 / 2 (grey stub on the taxiway) | 6.0 / label only | 5.8 / small ring on the road median |
| final1 (`8e171a0` + colours) | 6.5 / 6.5 | 6.6 / 7 | 6.4 / 6.5 |
| final2 (`f1032af`) | 6.3 / 6.5 | 6.5 / 7 | 6.3 / 7 |
| final3 (`65e72a0`, label fallback) | 6.2 / 6.5 | 6.6 / 7 | 6.4 / 7 |
| final4 (`167cd17`, runway fallback on lettered runways) | 6.5 / 4.5 (before 5) | 7 / 6 (before 6) | 7 / 6 (before 5.5) |

Fixes from final1: runway labels moved from 600 m to 1,100 m in (they sat on the touchdown-zone
bars); live ADS-B ground targets are kept off tower footprints (HND 87AAEA stood on the podium);
DXB connector block turned onto the 120° concourse axis; LHR podium made a rounded triangle.
Fixes from final2: a crowded terminal, tower or runway label now tries one line up or down (runway
labels: other points on the same centre line) before it is dropped. final2 found LHR Terminal 5,
HND Runway A / Runway C / Terminal 2 and the DXB tower label missing in the wide views because the
old resolver dropped any label whose first spot was taken. final3 still lost DXB 12R/30L and HND
Runway A / C (labels named "Runway A (16R / 34L)" or "12R / 30L" never matched a runway ref); from
`167cd17` any runway label lying on a mapped centre line slides along it, outside the touchdown zones.
final4 (ego captures at 3600 x 2056) found every runway and terminal label on its object, all four HND
runways labelled. Its tower scores are lower than final2 because it judged unzoomed full frames.

Checked and fine in final2 for all three: no floating, no penetration, correct draw order against
terminals, bridges and aircraft, night cab glow on the cab.

Final tower-crop review (1000 x 1000 crops of the `167cd17` captures): no road or pier passes
through a tower body; the HND ramp road and LHR taxiway overlaps are objects behind the tower seen
from the tilted camera. The HND shaft read charcoal and the DXB ribs dark grey: the light cladding
used the shared `solid` material kind, whose sun-facing floor darkens faces turned away from the
light. LHR/HND shafts, HND rings and podium, DXB ribs and ties now use the flat `dark` kind, as the
GRU tower does (PR #32).

## Remaining gaps

- DXB: ribs read straight and widest at the base (photos: bowed, widest about a third up, with
  X-bracing); the gold wrap does not show at preview zoom; shaft unlit at night (the real tower is
  floodlit); the connector between Concourses B and C reads as open apron with walkways.
- LHR: a grey OSM link building runs from the podium into the Terminal 3 pier and meets both
  walls; podium reads about 23 m against ~45 m in photos, cab ~10 m against ~17 m, cable anchors look
  close to the podium edge; a blank grey link wall runs from the podium into the pier.
- HND: shaft shades mid grey although the material is near white; fins and ring gaps do not read at
  preview zoom; podium reads ~22 x 28 m (model 38 x 26 m); bus park and loop road missing.
- All three: the tower sun shadow is still drawn at night and no other building casts one (shared
  renderer behaviour, not changed here); tower labels can touch a parked aircraft's nose; callsign
  chips are resolved separately from place labels.

- Terminal roofs, apron colour, landside fill, airline livery mix and night taxiway lights are
  outside this change (see the ledger rows).
- No measured cab facet counts or construction drawings; DXB height reference and wrap are open.
