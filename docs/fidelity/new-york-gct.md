# New York Grand Central (new-york-gct): landmark fidelity

Scene `new-york-gct`, Midtown Manhattan around 42nd Street and Park Avenue.

## Landmark models (tools/models/nyc_gct.py)

Built with `blender -b -P tools/models/build_all.py -- nyc_gct`. Four meshes, each replacing one OSM
outline of the committed scene map. Footprints come from `python3 tools/models/footprint.py
new-york-gct "<name>" [--axis-deg <bearing>]` (origin = mean of the unique outline vertices, +X =
bearing, +Y = left of +X seen from above, z = 0 on the ground, metres). The script keeps the numbers as
`<NAME>_ANCHOR`, `<NAME>_BEARING_DEG`, `<NAME>_AXIS_EAST`, `<NAME>_AXIS_SOUTH`, `<NAME>_HEIGHT` and
`<NAME>_FOOTPRINT` constants. The Manhattan grid gives two bearings: 119 deg (cross streets) and 29 deg
(avenues). GCT and Chrysler use 119, so their 42nd Street front is -Y. MetLife and One Vanderbilt use
29, so +X points uptown and +Y west.

Placement constants (copy into the renderer as they are):

- `landmark-nyc-gct`: anchor (-73.9773340, 40.7525740), bearing 119, axis east 0.8746197071393959,
  south 0.484809620246337, height 45.8 m.
- `landmark-nyc-metlife`: anchor (-73.9767750, 40.7533475), bearing 29 (forced; the script's own pick
  is 28), axis east 0.48480962024633706, south -0.8746197071393957, height 246 m.
- `landmark-nyc-chrysler`: anchor (-73.9753220, 40.7515760), bearing 119, axis east
  0.8746197071393959, south 0.484809620246337, height 319 m.
- `landmark-nyc-one-vanderbilt`: anchor (-73.9786088, 40.7528838), bearing 29, axis east
  0.48480962024633706, south -0.8746197071393957, height 427 m.

Sources read on 2026-12-07:

- OpenStreetMap way 265947358 (GCT), https://api.openstreetmap.org/api/0.6/way/265947358 , and the
  outlines and `building:part` volumes of the other three buildings in
  `public/scenes/new-york-gct/data/map-osm.json`.
- Wikipedia: https://en.wikipedia.org/wiki/Grand_Central_Terminal ,
  https://en.wikipedia.org/wiki/Glory_of_Commerce , https://en.wikipedia.org/wiki/MetLife_Building ,
  https://en.wikipedia.org/wiki/Chrysler_Building , https://en.wikipedia.org/wiki/One_Vanderbilt .
- Wikimedia Commons photographs, read with an image model for facade rhythm, proportions and colour
  (ratios from perspective photos, about 10 to 15 % uncertain):
  `File:42nd Street Facade, Grand Central Terminal, October 2025.jpg`,
  `File:GCT Aerial-Untapped New York-Michelle Young.jpg`,
  `File:Image-Grand central Station Outside Night 2.jpg`, `File:MetLife Building.jpg`,
  `File:Chrysler Building by David Shankbone Retouched.jpg`,
  `File:One Vanderbilt from Empire State Building.jpg`, `File:One Vanderbilt 2023Sept1.jpg`,
  `File:One Vanderbilt April 2023.jpg` (all under https://commons.wikimedia.org/wiki/ ).

### landmark-nyc-gct: Grand Central Terminal headhouse

- Outline: OSM way 265947358, `building=train_station`, `height=45.8`,
  `building:facade:colour=#F7E8D1`, `roof:colour=#A4BE93`, `start_date=1913`. 120.6 x 104.3 m,
  12,376 m2. The mesh body is an axis-aligned rectangle 116.4 x 99.6 m kept at least 0.9 m inside the
  outline (the outline's south edge kinks by 1.9 m).
- Published (Wikipedia): Stony Creek granite base, Indiana limestone above; on 42nd Street a trio of
  60 x 30 ft (18.3 x 9.1 m) arched windows with ten fluted Doric columns, a pair either side of each
  narrow bay between the arches; a 13 ft (4.0 m) clock in a round broken pediment; above it the Glory
  of Commerce group (Coutan, 1914), 48 ft (15 m) tall and 66 ft (20 m) wide per the "Glory of Commerce"
  article (the GCT article calls it 48 ft wide); Main Concourse 275 x 120 ft (84 x 37 m), 125 ft
  (38 m) high inside; "the station is about 125 feet (38 m) tall".
- Modelled: three arched windows 9.1 m wide with crowns at 24.3 m in stone surrounds, ten columns
  (four pairs plus a single column closing each end of the pavilion), narrow bays with a tall window
  under an oculus, entablature, cornice at 31 m, attic, clock (4.0 m face, `light` slot, gilt rim),
  Glory of Commerce as blocked-out masses (Mercury standing at the top centre in front of an eagle with
  spread wings, two seated figures either side) reaching the OSM height of 45.8 m. Copper hip roofs run
  round the perimeter range over open light courts; the Main Concourse is a raised block with a low hip
  roof and two pale skylight panels (aerial photo). West (Vanderbilt Avenue) and east fronts carry
  three tall arched windows each, the north front a row of tall windows.
- Estimates: the cornice height (31 m) comes from the 42nd Street photo, where the top of the group
  sits at about 1.47 x the cornice height (45.8 / 1.47); base line 8.4 m, column tops 25.8 m, attic
  33.5 m and central attic 36.6 m are photo ratios of that cornice. Arch spacing 19 m, perimeter range
  depth 15 m, court roof 18 m, concourse eave 36 m and ridge 41.5 m, the concourse position (centred
  on the Park Avenue axis, x = -0.9 m, where the viaduct splits in the scene's bridge layer), clock rim
  width, window counts on the side and north fronts, and every sculpture mass are estimates.
- Colours: limestone #dccdb2 (OSM facade colour and sunlit photo #C9BCA6), granite #b7aa98, copper
  #8fb09a (OSM roof colour #A4BE93, aerial lit #C3CE99 / shade #526A60), skylights #d9d6c8, glazing
  #30363b (`glass`, lit at night).
- Not modelled, by design: the Park Avenue Viaduct round the building (the map's bridge layer draws
  it) and the Vanderbilt statue at street level.
- 1,936 triangles, 57.5 KB.

### landmark-nyc-metlife: MetLife Building (former Pan Am Building)

- Outline: OSM "MetLife Building" (`height=246`, `building:levels=59`), 113.7 x 90.9 m along bearing 29,
  10,000 m2, with parts: tower 59 levels / 246 m, base 6 levels / 30 m (whole outline), 8 levels / 38 m.
- Published (Wikipedia, CTBUH-derived): 808 ft (246 m), 59 storeys (10 base + 49 tower per CTBUH,
  9 + 50 in contemporary sources); elongated octagonal tower plan with the long axis parallel to 45th
  Street; facade recessed at the mechanical 21st and 46th storeys, each surrounded by a colonnade at
  16 ft (4.9 m) centres; light-tan precast Mo-Sai panels 6 x 13.67 ft round 4 x 8 ft windows; vertical
  mullions about 13 in (0.33 m) proud; original 15 ft Pan Am lettering on the north and south faces.
- Modelled: the OSM base parts at 30 and 38 m, the tower on the OSM tower outline (pulled 1.0 m in so
  the mullions stay inside the shell), one window row per storey at (246 - 38) / 51 = 4.08 m,
  mullions 0.35 m proud, dark recessed bands at floors 21 and 46 with columns across them, a dark
  crown band over the top 6 % and a light sign band (4.6 m, the published lettering height) on the
  straight middle run of the north and south faces.
- Estimates: mullions are drawn on the 4.9 m colonnade spacing, 1.1 m wide, not one per 6 ft panel
  (size budget); recess depth 2.0 m; crown band share and sign position (photo). The sign is a plain
  bright band, no letters.
- Colours: precast #cac5b7 (photo sunlit #A9ABAD to #B0AFAA, lifted to read as light tan from above),
  recess #5d6065 (`dark`), glazing #3a4048 (`glass`), sign #eef2f5 (`light`).
- 2,126 triangles, 62.9 KB.

### landmark-nyc-chrysler: Chrysler Building

- Outline: OSM "Chrysler Building" shell, 63.9 x 62.7 m along bearing 119, 3,568 m2, with 27
  `building:part` volumes: 15, 50, 70, 80 and 90 m podium wings, a 199/200 m shaft, a 227 to 229 m
  cross, crown squares at 235, 242, 249 and 256 m and a 282 m part.
- Published (Wikipedia): 1,046 ft (319 m) to the tip; setbacks at floors 16, 18, 23, 28 and 31; white
  brick with grey-and-black brick bands; above the 60th floor the plan funnels into a Maltese cross;
  crown of seven radiating terraced arches in Nirosta steel with triangular windows; eagle gargoyles
  at the 61st-floor corners; spire "185 feet high and 8 feet square at its base".
- Modelled: podium wings on the OSM part rectangles and heights; shaft on the OSM 199 m part outline
  with chamfered corners, narrow window columns and dark stripes on the chamfers; eagles projecting
  diagonally from the four corners at the shaft top; the cross arms (OSM 227 to 229 m) end in the
  lowest arch on each face; five more stacked cross vaults at the OSM crown squares and a top tier at
  the 282 m part, each with five radiating triangular windows per face; a four-sided spire 8 ft square
  at the base to 319 m.
- Estimates: the eagle level is taken as the shaft top (199 m) and the eagles' 5.5 m projection;
  tiers 1, 6 and 7 half widths and the 268 m sixth tier; the spire base at 263 m inside the crown
  (263 + 56 = 319 m); the 24th to 27th floor zigzag band drawn as a dark ring at 74 to 79.5 m; window
  strip width 1.0 m at 3.6 m spacing. The 15 m low parts on the west and east sides follow the OSM parts
  and read as deep slots between the wings from some angles.
- Colours: white brick #e2dcc6 (photo #E4DFC8), dark bands #5a5246, Nirosta #c3c8cb, glazing #2f3a44.
- 1,669 triangles, 49.5 KB.

### landmark-nyc-one-vanderbilt: One Vanderbilt

- Outline: OSM "One Vanderbilt" (`height=397`, `building:levels=73`), 61.3 x 65.5 m along bearing 29,
  3,899 m2, with parts at 12, 75, 315, 330, 350 and 397 m.
- Published (Wikipedia): roof 1,301 ft (397 m), spire to 1,401 ft (427 m); "massing composed of four
  distinct shapes" tapering as they rise, with pavilions at different heights below the spire; a
  wedge-shaped void in the base; set 10 ft (3 m) back from the street; the Vanderbilt Avenue lobby
  ceiling slopes from 50 to 110 ft (15 to 34 m) west to east; glass with terracotta spandrels.
- Modelled: four closed volumes rising vertically to the 75 m podium line and then tapering, each
  ending in a sloped glass top whose high point is its mapped roof height (315 m Madison side, 330 m
  Vanderbilt and 42nd, 350 m north-east, 397 m centre), with white screens round the crown; the
  Vanderbilt volume's soffit follows the published 15 to 34 m lobby slope over lobby glazing held 3 m
  back from 42nd Street and Vanderbilt Avenue; the 75 m L-shaped podium on Madison and 43rd and the
  12 m block at 43rd and Vanderbilt (OSM parts); a spire from 388 to 427 m.
- Estimates: the volumes' base and top rectangles (the tops use the extents of the mapped roof
  parts), the 75 m taper start, crown rises of 18 to 30 m, spandrel bands every 9 m on one shared grid
  (the real spandrels are one per storey, 4.4 to 7.3 m), the spire position and base radius 1.8 m, and
  the 3 m setback applied to the 12 m block.
- Colours: glass #7f8e9b (photo lit #8A9BAB to #BAC4C9), terracotta #e2ddd3 (photo #E2DED6), screens
  #e6eaed, crown glass #9fb0bd (`glass`), spire #d0d8e0.
- 1,442 triangles, 42.9 KB.

### Model review

- Bounds: every vertex of each mesh lies inside its OSM outline (no vertex more than 0.05 m outside),
  min z = 0, and the max z equals the `height` constant (45.8, 246, 319, 427 m).
- Three review passes of 45-degree orthographic Blender renders (backface culling on, magenta
  background) against the Commons photos with an image model. Fixed along the way: GCT attic piercing
  the roof slope, buried concourse arches, missing clock rim, squat sculpture group; MetLife
  dark facade and unreadable recesses; Chrysler squat crown, thin eagles; One Vanderbilt flat boxy
  crown, hairline spire, open crown volumes with see-through faces, a gap between the Madison volume
  and the podium, and the 12 m block standing detached under the soffit. Last pass: no enclosed holes
  or floating pieces; resemblance scores GCT 6, MetLife 7, Chrysler 6, One Vanderbilt 6 out of 10.
- A small notch remains at ground level on the 42nd Street / Madison corner of One Vanderbilt; it is
  the 3 m lobby setback under the soffit, not a gap in the mesh.

#### 42nd Street pavilion width (2026-12-07, PR #83)

The pavilion was 56 m of a 116.4 m body (48 %), so in the running scene it read as a small inset piece
(2 to 4 of 10 in scene review). Re-measured from the Commons frontal photo, scaled against the
published 33 x 60 ft windows and 13 ft clock: pavilion about 275 ft = 84 m, arch centres at 0.17 /
0.50 / 0.83 of that width, so 27.7 m apart, 12 columns in six pairs.

- `GCT_PAV_HALF = 42.0`, `GCT_ARCH_DX = 27.7`; pavilion now 84 m of 116.4 m (72 %).
- Column pairs clear of the 11 m arch mouldings; ends closed.
- Arch glazing sill 6.0 -> 9.6 m so the glass no longer hangs below the granite base ledge.

Orthographic south render review after the change (three queries): 3 arched windows with dark glazing,
6 column pairs, symmetric within 10 to 20 px, clock and sculpture in place: 7/10 for the facade,
up from 4 to 5. Remaining: the base under the arches is blank (no street-level entrances), the attic
block only covers the centre bay, the sculpture is a blocked-out mass, and the two outer corner
slivers of glass poke past the wing walls.

`?at=lon,lat,zoom` deep links to an exact view; rail scenes cap zoom at 6 px/m, so the 30 m facade
still occupies only about 100 to 250 px in the running scene. Scene-capture scores of the facade
therefore understate the model: judge facade geometry on the orthographic renders, and scene
readability separately.

### Remaining gaps

- GCT: the roof is read from one oblique aerial photo; the real roof is flatter behind the parapet
  than the hip rings suggest. The sculpture is blocked out, not figure-accurate. The OSM outline covers
  only the southern 104 m of the 722 ft (220 m) headhouse the article describes; the rest is mapped as
  other buildings.
- MetLife: no wordmark or globe logos, no rooftop antennas; mullion spacing is coarser than the real
  6 ft panel grid.
- Chrysler: in the Blender reference renders the shaft reads darker than the photographed white brick
  (window columns and studio lighting); the in-scene sprite shading has not been checked. The 61st
  floor height and the crown tier sizes above the mapped squares are not measurements.
- One Vanderbilt: the observation-deck glass boxes (Summit), the crown's diagonal steel and the
  Vanderbilt Avenue canopy details are not modelled; the taper is a straight interpolation.
- None of the four meshes has been checked in the running scene yet (placement, night lighting,
  label position).

## Renderer

- The four meshes replace their OSM outlines through `src/renderer/diorama/urban-landmarks.ts`
  (same path as Culture Station Seoul 284). Every `building:part` volume whose centre falls inside a
  replaced outline (the Chrysler crown tiers, One Vanderbilt's setbacks, MetLife's podium parts) is
  hidden while the mesh is drawn, so the generic part extrusions do not poke through it.
- Landmark labels inside a replaced outline are pinned above the mesh, capped at 90 m so a
  skyscraper's chip does not leave the screen.
- `tests/urban-landmarks.test.ts` checks for each mesh: one outline replaced, anchor on the outline
  vertex mean, ground contact, published height, size under 70 KB, and that the mesh stays inside its
  outline.

## Empty default view

Every Metro-North, subway and LIRR track in the scene is mapped underground (`tunnel=yes` or
`layer<0`; the compiled map has no surface tracks at all), so the plain surface view showed no
train. The scene now opens with the station levels pulled out as a light preview
(`stationLevels.openOnLoad`, a 40 % veil instead of the full one): the B1 to B4 slabs with their live
trains sit beside the headhouse, and the city stays readable. The first press of Levels, a tab or a
level step turns it into the normal levels view. `?levels=0` opens the plain surface view and
`?levels=1` opens the preview on any multi-level station.


## Attempts audit (2026-12-07)

- 전체 after: 미검수 (#70 이후 전체 after 없음) ([PR #70](https://github.com/dokdo2013/livediorama/pull/70)). 기존 부분점수나 과거 점수를 새 전체 점수로 바꾸지 않았습니다.
- 시도/막힘: 사진 기반 도장 [PR #26](https://github.com/dokdo2013/livediorama/pull/26), OSM relation/building:part·지하선/가림 순서 [PR #28](https://github.com/dokdo2013/livediorama/pull/28), Blender 네 랜드마크/층 분리 기본뷰 [PR #70](https://github.com/dokdo2013/livediorama/pull/70). 막힘: #70이 인용한 이전 전체 4.5, [모델 검수](new-york-gct.md#model-review)의 시설 점수는 전체 아님; #70 이후 전체 검수 없음.
- 결함/판정: Blender 모델 검수만 있음, 전체 씬 결함 없음은 미확인.
