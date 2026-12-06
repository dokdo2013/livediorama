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
