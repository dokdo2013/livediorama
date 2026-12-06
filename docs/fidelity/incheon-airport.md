# Incheon Airport (ICN): control towers and labels, 2026-12-07

## What was wrong

- The main control tower was a hard-coded cylinder and saucer at 126.4482, 37.4525 (the
  landmark `icn-tower` and a renderer fallback). Nothing stands there; the mapped tower is about
  1.1 km north-west.
- The concourse apron tower was not drawn at all.
- Runway labels floated off their runways: 15L was about 0.9 km and 15R about 0.75 km east of
  their centre lines, over the cargo area. The "Cargo Terminal Complex" label sat between the two
  runways, while the cargo terminals are at about 126.459 to 126.474 E.
- One apron service loop ("Cargo Terminal Ramp") ran across runways 15L/15R.
- Any OSM building whose name contained "Tower" was raised to at least 98 m as a control tower,
  which lifted the Grand Hyatt Incheon West Tower hotel (mapped height 51 m) to 98 m.

## Evidence

- Main tower position: OSM node 3955261484 (`aeroway=tower`, `service=aircraft_control`,
  name "ICN tower 2"), 37.4609978, 126.4405567, read from `api.openstreetmap.org/api/0.6/node`
  on 2026-12-07.
- Main tower height 100.4 m: Incheon Airport official blog, 2026-10-19,
  https://blog.naver.com/airportpr/224446426684 ("인천공항의 주 관제탑 높이가 무려 100.4m").
  The same post gives the T2 apron tower (제2계류장관제탑) as 94.2 m, 13 floors.
- Apron tower position: OSM node 14418350840 (`man_made=tower`, name "계류장 관제탑"),
  37.4564881, 126.4446284, on the north-west side of the concourse.
- Shape: Wikimedia Commons photo, 2018-10-08, CC BY-SA 4.0 (Christophe95),
  https://commons.wikimedia.org/wiki/File:Incheon_International_Airport_Air_Traffic_Control_tower_and_terminal_2.jpg ,
  with the main tower on the left and the apron tower in the distance on the right. Also Esri
  World Imagery tiles at z18/z19 (0.47 and 0.24 m/px) around both OSM nodes. Both were read by an
  image-capable reviewer, which reported, with 100.4 m as the scale:
  - Main tower: pale chamfered-square shaft about 10 to 11 m wide, glazed floors from about 66 m,
    a recessed waist near 80 m, a cab from about 82 m flaring outward to the top, a square roof
    17.7 m a side on the satellite image (25 m diagonal) whose corners read as pointed eaves, and a
    white radome on a raised roof structure, top 100.4 m. A low podium stands against the
    south-east face. Satellite shadow about 177 m long towards bearing 346 degrees (sun elevation
    about 30 degrees with 100.4 m).
  - The OSM main tower node is about 7 m north-north-east of the shaft centre found from the
    shadow and the off-nadir lean (high confidence). The apron tower node is about 15 m off
    (medium confidence). Positions keep the OSM nodes; the offsets are below what the scene
    shows at its zoom levels.
  - Apron tower: free-standing round tower at the concourse's north-west wall, cab about 15 to
    16 m across, radome 5 to 8 m, total height about 58 to 64 m from its shadow (calibrated with
    the main tower in the same image), so about 36 to 41 m above the concourse roof.
- Runways: centre lines are the scene's own OSM runway ways (`layers.runways`).
- Cargo: named OSM buildings "Cargo Terminal A/B/C-Wing", "Korean Air Cargo Terminal",
  "Asiana Cargo Terminal", "AACT 1st Cargo Terminal" and "Korean Air Cargo Transport Agency";
  their centroid mean is 126.4657, 37.4665. The apron service loop now uses the OSM apron
  "화물계류장1".

## Changes

- `tools/models/landmarks.py`: `landmark-icn-tower` (992 triangles, 29.9 KB, 100.4 m) and
  `landmark-icn-apron-tower` (1,512 triangles, 44.9 KB, 62 m), built with Blender 5.3 through
  `build_all.py -- landmarks`. The main tower roof is turned to the airfield grid (sides facing
  bearings 34 and 124 degrees, as on the satellite image). `landmark-sfo-tower.ldm` rebuilt
  byte-identical.
- `src/renderer/airport-map-layer.ts`: an airport landmark table `AIRPORT_TOWERS` replaces the
  SFO-only branch. SFO keeps its entry and behaviour (model, 16.8 m shadow, blue waterfall at
  night, same fallback boxes). ICN gets the main tower model and the apron tower as an extra tower
  with its own label (`kind: "tower"`), shadow, callout and depth-sorted block item. Scenes not in
  the table keep the generic shaft, saucer and rotating beacon.
- Towers are drawn into the static ground and block caches only. `landmarkModelsReady`, part of
  the static cache key, now waits for every model in the scene's table, so the low-detail fallback
  is replaced once both ICN models arrive. No per-frame geometry is added; the rotating beacon is
  no longer drawn on model towers (the photo shows a radome, not a beacon).
- `public/scenes/incheon-airport/data/map-osm.json` and `scripts/fetch_incheon_airport_osm.py`:
  `tower` = OSM node and 100.4 m, tower landmark moved and renamed "(100.4m)", apron tower
  landmark added, runway labels moved onto each centre line 450 m in from the threshold of the
  first designator (15L, 15R, 16L, 16R, all north-west ends), cargo label moved to the cargo
  terminals.
- Only buildings with `kind=tower` or a name matching "control tower", "ATC" or "관제탑" are
  raised to tower height.

## Approximations and limits

- The main tower's shaft, floor bands, cab flare, eave overhang, rooftop plant deck, radome size
  and the podium (26 x 20 x 12 m) are photo and satellite estimates, not drawings. The podium in
  particular is uncertain in height and extent and the mapped OSM data has no footprint for it.
- The apron tower height (62 m) is a shadow estimate; no published figure was found. Its
  ~5 m ribbed shaft, ~11 m glazed sub-cab, ~15 m cab and radome size are approximate.
- The image reviewer compared four Blender preview rounds with the photo. Its last remaining
  notes: the real roof eaves look a little wider and sharper than the 18.6 m square roof
  (kept close to the 17.7 m satellite measurement on purpose), and the real apron tower shaft
  may be slimmer still.
- The T2 apron tower (94.2 m, between gates 250 and 251 per Namuwiki) is not modelled. OSM has an
  untagged `man_made=tower` building (way 669365550) near T2 that may be it; not verified.
- Before/after scene screenshots and FPS were not measured in this change. Blender previews were
  compared against the photo by an image reviewer; the browser view (day, night, rotation,
  fallback replacement, depth order against the concourse) still needs a preview check.
