# Culture Station Seoul 284 (구 서울역사), 2026-12-07

Landmark mesh for the `seoul-station` scene. Replaces the generic grey extrusion of the
mapped footprint of the old station building (1925, 사적 제284호), not the KTX concourse.

## Evidence

- Operator description: https://www.seoul284.org/cms/content/view/253 and https://www.seoul284.org/space/menu/256 . Read on 2026-12-07. The building was rebuilt by the South Manchuria Railway in September 1925 as a Renaissance-style station, restored to that form 2009-2011 and opened as a cultural space in 2011. The site separates the published approach from a survey: it gives the storey treatment and the central hall's 12 stone columns, not dimensions.
- Heritage listing (사적 제284호, designated 1981-09-25): https://www.heritage.go.kr/heri/cul/culSelectDetail.do?ccbaCpno=1331102840000 . Quantity/area 2,964 m2 (designated area, not floor area), 1925, "지하1층, 지상 2층의 석재 혼합 벽돌조". The listing text also states the ground floor is handled in Renaissance palace technique while the storey above and the second floor are red brick with granite dressings. Read via the listing page and its description snippet; the interactive page did not render the description body for a plain fetch.
- Encyclopedia entry: https://encykorea.aks.ac.kr (구 서울역사) via search snippet. Confirms 지하 1층 / 지상 2층 stone-and-brick masonry, begun June 1922, completed September 1925, eclectic style, designer Tsukamoto Yasushi.
- English Wikipedia "Seoul Station", Old Seoul Station section: https://en.wikipedia.org/wiki/Seoul_Station . "This red brick building, designed in an eclectic style, features a Byzantine-style central dome and a centralized and symmetrical layout. The floor of the Central Hall on the ground floor was covered with granite and the walls were covered with man-made stone."
- Footprint: OpenStreetMap way 759569673, tags `name=문화역서울284`, `name:en=Culture Station Seoul 284`, `building=yes`, `building:levels=3`, `tourism=museum`, read from `api.openstreetmap.org/api/0.6/map` on 2026-12-07. 24 unique vertices, min-area bounding box 138.13 x 27.79 m, polygon area 2,416.8 m2, long axis bearing 359.6 deg (almost due north). The scene file `public/scenes/seoul-station/data/map-osm.json` carries the same outline as building "Culture Station Seoul 284" with `levels: 3`.
- The mapped outline includes the entrance vestibule projecting east: at x = 0 the ring runs from y = -11.2 (east) to y = +16.1 (west), while the long straight runs sit between y = +2 and y = +16. So the square-facing elevation with the porch is the eastern -Y side, and the old platform side is +Y.

## Changes

- Mesh built by `tools/models/seoul284.py` (added to `tools/models/build_all.py -- seoul284`), exported to `public/models/landmark-seoul284.ldm`. 4,010 triangles, 118 KB.
- Geometry from the mapped outline, in the building's own axes: stone plinth, stone ground floor, granite string course, red brick upper storey, stone cornice and parapet, dark mansard with brick dormers, a central risalit running the full depth of the central bay, a drum with a glazing band, a ribbed dome, lantern and finial, and a three-step porch on the square side. Window bays are laid by spacing along each wall edge, skipping corners.
- Height 27.2 m overall to the finial, of which the dome apex is 25.2 m. These are approximations, see below.
- Placement record in `src/renderer/diorama/seoul284.ts`: anchor 126.971639, 37.555877 (mean of the 24 unique outline vertices), model +X along bearing 359.6 deg. The mesh is centred on that vertex mean, not on the polygon centroid.
- `src/renderer/urban-map-layer.ts`: that one footprint is flagged and its generic extrusion is skipped once the LDM arrives; the baked sprite is drawn in the same back-to-front slot so neighbouring blocks still occlude correctly. The rest of the scene's buildings, labels, tracks and the KTX concourse are untouched, so this stays a single-scene branch rather than a change to the shared building renderer. `landmarkModelsReady` joins the static cache key in `src/scenes/app-controller.ts`, so the flat fallback is replaced once the model loads.
- The landmark label gets a lift of the mesh height plus 2.5 m, so it sits above the dome instead of inside it.

## Unconfirmed

- **Dome apex height, diameter, drum height and roof finish are not confirmed.** No published cornice, ridge, dome or lantern height was found for this building, and the sourced descriptions give none. The 27.2 m overall, 6.0 m dome radius, 25.2 m apex and the dark slate/oxidised-copper roof colour are plausible round values chosen to keep the storey rhythm and the dome prominence that photographs show. They are not measurements. Do not present them as such.
- The 3 storeys in the map data and the listing disagree in counting (the listing says 1 basement / 2 storeys, counted as 3 from the track side). The mesh uses the 3-storey reading for the visible massing.
- Window bay count, dormer spacing, the porch width and the pavilion's exact width are set from spacing, not from photographs measured bay by bay. The 12-column central hall is interior and is not modelled.
- The footprint is mapped data, not a survey. Corner miter offsets are bounded for the sharp wing returns, so the inner roof rings are approximations of the real roof plan.
- The static ground shadow still comes from the footprint ring at the mesh height, so it is a plausible shadow rather than one cast by the actual massing.

## Verification

- `blender -b -P tools/models/build_all.py -- seoul284` builds the LDM; the parsed bounds are 138.7 x 30.1 x 27.2 m, min z = 0.
- Workbench: strict typecheck clean, 89 tests pass, production build clean. New tests: `tests/seoul284.test.ts` (mesh sits on the outline vertex mean, axis alignment, footprint detection, baked size and slots) and `tests/seoul284-placement.test.ts` (the sprite blit maps one sprite metre to one drawn metre at four heading/tilt pairs, so the landmark cannot shear or drift off its outline).
- Four orthographic renders of the baked mesh were inspected for overall massing: dome centred over the central hall, long wings either side, porch toward the square. In-scene camera framing, night lighting and the replacement of the fallback are **not** visually verified yet: the parent task reviews the PR preview near `?scene=seoul-station&at=126.971631,37.555906,3`.
- Before-review scores from the parent (overall 3/10, old station 1.5/10, night 3/10) are references for that later review, not a measurement of this change.

## PR14 preview review 1 (2026-12-07)

- Model loads in place of the grey box, position, size and orientation match the footprint. Old station 1.5 -> 3.5, scene 4.0 -> 4.1.
- Review: from the house camera the dark mansard dominated, so the building read as a dark train car; dome looked pale; no small towers; no night lighting; label sat on the dome.
- Changes: slate roof lifted (#646b72), brick saturated (#a8503d), verdigris dome (#5a8473), two small corner turrets with domed caps beside the dome on the square side, lit glazing at night, label lifted 14 m above the mesh. Turret size/cap and colours are photo-impression approximations, not measurements. Mesh now 4,486 triangles, 132 KB.

## Seoullo 7017 deck and 284 roof tone (feat/fidelity-seoullo, 2026-12-07)

### Sources

- MVRDV project page, https://www.mvrdv.com/projects/208/seoullo-7017-skygarden (read 2026-12-07): 1,024 m long park, 645 tree pots, about 228 species and sub-species in 50 families, "the 16m elevated steel and concrete structure".
- Seoul Metropolitan Government, "숫자로 보는 서울로 7017": https://mediahub.seoul.go.kr/news/article/newsArticlePrintPopup.do?articleNo=1078264 and https://news.seoul.go.kr/citybuild/archives/234594 (read 2026-12-07):
  - 1,024 m in total: 810 m main viaduct and 214 m at grade toward Hoehyeon. Width 10.3 m. The highest section is 17 m above the road.
  - Main viaduct: 46 m retaining-wall section (Malli-dong side), 686 m steel plate girder, 78 m retaining-wall section (Toegye-ro side). 28 piers on the main line, 36 supports in total with the ramps.
  - 645 round pots in 66 sizes; the largest is 4.8 m across (15 m round).
  - Night: 111 integrated poles with 5 lights each (555 lights); 551 of the 645 tree pots carry a ring light. The design concept is a deep-blue floor with white light on the trees. The pole LEDs can show almost any colour.
  - Railings: 1,086 tempered clear glass panels, 1.4 to 3 m high, 2,171 m in total.
- MVRDV press photographs read with an image model: https://www.mvrdv.com/media/uploads/Webreszie_1(1).jpg (dusk) and https://www.mvrdv.com/media/uploads/Webreszie_6(1).jpg (day). They show round, pale grey concrete-like pots, small ones about 0.8 to 1.2 m, mid ones 1.5 to 2.5 m and tree pots 3 to 4 m. The pots sit in irregular clusters of 3 to 6 across the full width, with 2 to 4 m walking strips winding between them. The deck is light grey and the railings are thin light grey posts with glass infill. At dusk a saturated blue ring glows at the base of almost every pot and a blue line runs along the deck edges. The poles carry white point lights.
- The official site seoullo7017.co.kr / seoullo7017.seoul.go.kr did not resolve (DNS) on 2026-12-07, so the city news articles above stand in for it.
- seoul284.org official photographs (https://www.seoul284.org/cms/content/view/253) were read for the old-station roof tone. The clear front photograph shows a warm mid slate grey: the sunlit slope is about #716d6c, the steep upper band about #55595e, with no blue cast. A side photograph that only shows slivers of roof reads darker, about #676159 in sun and #3c4240 in shade.

### Changes

- `src/renderer/diorama/seoullo.ts` holds the sourced figures and a pure, deterministic layout.
  - Deck height is 16 m (MVRDV). It was a 17 m constant, and `stationLevels` used `z: 17`. "7017" in the name is the years 1970 and 2017. The city's 17 m is the highest point, so 16 m is used as one representative height for the whole deck, see the limits below. Deck width is 10.3 m (was 10).
  - The continuous green band on the deck is gone. Round pots are laid along the mapped deck centre lines at the official density, 645 per 1,024 m. In this scene that is 652 pots on about 1,049 m of mapped deck. They come in clusters of 3 to 6 with a walking strip of at least 2.4 m kept free beside each cluster, at diameters from 0.8 to 4.8 m: about 47 % of 0.8 to 1.2 m, 43 % of 1.5 to 2.5 m and 7 % of 3 to 4.8 m. They stay 0.35 m clear of the railing and never overlap. Pots of 2.6 m and wider get a tree canopy, and 551/645 of them get a ring light.
  - Piers stand at the official mean span of the girder section (686 m / 29 spans, about 23.7 m) instead of at every mapped vertex.
  - Glass railing: a thin pale top rail at 1.4 m along both deck edges.
  - Night: blue LED rings at the base of the lit pots and a blue glow along both deck edges, fading in with `palette.night`.
- `src/renderer/urban-map-layer.ts` plans the pots, edges and piers once in the constructor. The Path2D objects are built once on the first overhead draw. Each frame only translates them by the camera's up vector for each height, which is about six fills or strokes, and recomputes no geometry. Planning takes about 27 ms in Node on the workbench and happens once per scene load.
- `tools/models/seoul284.py`: the roof slot went from `#646b72` / `dark` to `#76716e` / `solid`. The `dark` kind compresses the sun/shade contrast and is darkened further at night, and the old base had a blue cast. Together these made the mansard read as navy-black. The new tone shades to the photographed warm mid slate grey. `public/models/landmark-seoul284.ldm` was rebuilt with `blender -b -P tools/models/build_all.py -- seoul284`: 4,486 tris, 132.0 KB, 138.73 x 30.12 x 27.20 m.

### Limits and unconfirmed

- **Pot positions are not surveyed.** The layout comes from a hash. The count per metre, the size mix and the clustering follow the sources, but no individual pot claims to be where a real pot stands, and the 66 official sizes are approximated by a continuous range. The 0.8 m minimum and the share of each size class come from reading photographs, not from a published list. The 0.9 m pot wall height and the 2.4 m canopy lift are photo impressions.
- **The deck height is one representative value.** The city gives 17 m for the highest section and MVRDV 16 m for the structure. No per-section profile was found. In reality the 46 m and 78 m retaining-wall sections at the ends ramp toward grade, but they are drawn at 16 m like the rest. The 214 m at-grade arm toward Hoehyeon is only drawn where the map marks it as a bridge.
- **The blue is from the photographs, not from a specification.** The city describes the concept as a deep-blue floor, white light on the trees and ring lights on 551 pots. It also says the LEDs can take almost any colour, so the actual colour on a given night may differ. The 555 white pole lights are not drawn.
- The deck colour stays the shared `bridgeDeck` palette colour. The photographs show a light grey deck, and that colour is close to it at day.
- Pot rim, planting, canopy and LED colours (`#dcdad3`, `#6e9850`, `#4f8a46`, rgb 64,120,255) are photo impressions, not measured colours.
- 284 roof: `#76716e` is a fit to compressed web JPEG pixels from one front photograph, so it is a tone match within the photographed range, not a measured material colour. The test mirrors the day branch of the sprite shader on the CPU to check that the upward roof faces land in the photographed luminance range (85 to 140). In-scene day and night screenshots of the new roof and of the Seoullo deck have **not** been reviewed yet: the parent task reviews the PR preview.

### Verification

- New tests in `tests/seoullo.test.ts` (7):
  - Sourced height and width, and the station-levels deck at the same height.
  - The mapped deck is found in the scene file.
  - Pots keep the official density, stay inside the 10.3 m deck, do not overlap, follow the size mix and carry ring lights at about the 551/645 share.
  - The layout is deterministic and planned once in the layer constructor.
  - The railing offset equals half the width.
  - The pier span is correct.
  - The 284 roof slot is `solid`, warm rather than blue, and lands in the photographed luminance band.
- Workbench: strict typecheck clean, 12 files / 118 tests pass, production build clean.
- A top-down plan of the 653 pots from the first layout was checked with an image model: none crosses a deck edge, none overlaps another, and the bend is fine. It also found that the walking strip did not stay continuous across clusters, so the strip side now holds for runs of three clusters (652 pots after that change: 569 lit, 51 with canopies, 46 piers).
