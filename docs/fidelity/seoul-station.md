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

## Seoullo follow-up: branches, station passage, night LEDs, 284 roof (fix/seoullo-followup, 2026-12-07)

PR15 preview review left four defects: the stair and lift links still drew as the old green bar, an
L-shaped green walkway sat on the KTX concourse roof, the night LEDs fused the deck into one neon
tube, and the 284 mansard still read as charcoal.

### Sources

- OSM API `api/0.6/map` (bbox 126.9660,37.5540,126.9760,37.5580) and `api/0.6/relation/7307085/full`, read 2026-12-07.
- Seoullo branches: unnamed `bridge=yes, layer=1` pedestrian and footway ways that start on the Seoullo deck
  or on another such way: 495003429, 495011618, 495011620, 495011621, 495011622, 495011625, 767089221,
  767089222, 781442236 (hangs off 767089221), 1275296580, 1385817991. They lead to `highway=steps` ways tagged
  `level=0;1` (for example 495011618 -> 495011619, 386023650, 495003432) and to neighbouring buildings.
  1275296580 ends on a vertex of the concourse outline (126.96947, 37.55632).
- The "L-shaped green branch on the concourse" is **not part of Seoullo**. It is the surveyed station passage
  331947402, 331947866, 331947861, 331947864, 331947858, 331947849: `highway=footway, bridge=yes, layer=1,
  level=2, source=survey`, three of them `covered=yes`. It runs from the steps 331947401 on the west side
  (126.96975) east to 126.9713 and continues at `level=2` (331947846, 331947844, 331947403) to the steps
  331947404 on the east side. The concourse relation 7307085 is `building=train_station, layer=5,
  building:levels=6`; its over-track outer ring 331969674 has its south edge at latitude 37.55513, so most
  of the passage runs about 9 m south of that edge, and its west end (331947402) enters the ring's
  south-west notch. Layer 1 against layer 5 and `level=2` (the concourse floor, not its roof) mean the
  passage is under and beside the concourse roof, not on it.

### Changes

- Data: `scripts/fetch_seoul_station_osm.py` now keeps OSM `level` and `covered=yes` on bridges, and
  `public/scenes/seoul-station/data/map-osm.json` was patched with those two tags for the six passage ways
  (matched by end points to the OSM API read; no other feature changed). `OsmPolygon` gained `level` and
  `covered`.
- Branches: `seoulloBranchFlags` in `src/renderer/diorama/seoullo.ts` decides once, from geometry, which
  footbridges belong to the deck network (end point within the 10.3 m deck plus 1.5 m mapping slack, or
  within 1.5 m of another branch's end, never a `level=*` way). In this scene that is the 11 ways above,
  196 m in total. They are drawn at the 16 m deck height as grey decks with the same glass top rail as the
  main deck (railing paths built once with the other Seoullo paths), without the green strip.
- No green strip on any footbridge in a scene that carries Seoullo. The strip was a generic stand-in; no
  mapped footbridge here (branches, station passage, the Daewoo-Hilton link) is documented as planted.
  Scenes without Seoullo keep it unchanged.
- Station passage: `level=*` footbridges in a scene with an over-track concourse are baked into the
  static roof layer just before the concourse roofs, at the generic 7 m footbridge height, with a 3 m wall
  and roof box on the `covered=yes` segments. The concourse now hides it where it stands in front. Its
  ground shadow moved with it, so no dark L lands on the roof either.
- Roof pass fix: since PR #13 the `"roofs"` static pass also repainted the city grid, parks, roads, tracks and
  platforms, because it only excluded `"blocks"`. That layer is composited over the surface trains. The
  ground now belongs to the `"all"` and `"ground"` passes only.
- Night LEDs: the 2.2 m glow on every ring and on both deck edges is gone. Each lit pot gets a 0.2 m ring
  0.08 m out from the pot wall and a 0.5 m halo at 12 % alpha, so rings of pots more than about half a metre
  apart stay separate; tightly packed pots (0.3 m minimum gap) still touch, as the clusters do in the dusk
  photograph. The deck edges keep a 0.15 m line at 30 % alpha. The Seoullo and branch decks darken by up to
  30 % at night so the rings read on a dark floor. The LED colour moved from rgb(64,120,255) to a deeper
  ultramarine rgb(52,86,255), further from the pale blue-white of the lit rails (#7C93B0).
- 284 roof: the base went from `#76716e` to `#8e8985`. The CPU mirror of the sprite shader puts the mean
  lit tone of the upward roof faces at about 134 (PR15: about 111), inside the 85 to 140 band of the front
  photograph. LDM rebuilt with `blender -b -P tools/models/build_all.py -- seoul284`: 4,486 tris, 132.0 KB,
  138.73 x 30.12 x 27.20 m.
- 284 against the deck: in plan the north end of the mapped 284 outline (latitude 37.55661) is 8.5 m from
  the Seoullo centre line, so 3.3 m from the deck edge. The building really stands that close; there is no
  plan overlap to fix. Its north wing rises above the 16 m deck, though, and the deck was always painted
  over every building, so from the default view the deck seemed to rest on the 284 roof. When the station
  is nearer the viewer than the nearest deck point (one dot product with `camera.towardViewer()`), the
  cached 284 sprite is painted once more after the deck, so the wing hides the deck behind it. Viewed from
  the north the deck stays on top.

### Performance

- Branch flags, branch railing edges and the deck point next to 284 are computed once (constructor or
  first use). The railing paths join the existing Path2D cache. The passage is baked into the static roof
  layer. Per frame the only additions are two strokes of cached paths and, when 284 is in front, one
  `drawImage` of the already cached mesh sprite. No geometry is built per frame.

### Limits and unconfirmed

- Branch widths are not in OSM; they use the generic 6 m footbridge width. Branches are drawn flat at 16 m
  although the stair and lift ends step down; the steps themselves are not drawn. Branches get no pots: the
  645 official pots are counted on the main deck, and no source splits them per branch.
- The passage height (7 m generic) and the 3 m roof box are not sourced; OSM gives only `level=2`.
- The LED widths, alphas and the ultramarine are photo impressions, not a specification. The city notes
  the LEDs can change colour.
- The re-paint of 284 is a two-way front/back decision on one point. At oblique headings where only part
  of the wing is in front of the deck, either the whole wing or none of it is drawn over the deck.
- In-scene screenshots of these changes have not been reviewed in this branch; the parent task reviews the
  PR preview.

### Verification

- `tests/seoullo-followup.test.ts` (7 tests): branch detection on the scene file (at least 10 ways, all
  footway or pedestrian, none named, none with `level`, the 781442236 chain found, the Daewoo-Hilton link
  excluded), branch railing planned once, the six `level=2` passages with three `covered`, passages moved
  into the roof pass and the ground kept out of that pass (spied `drawCityGrid`), LED widths and colour,
  and the 284 front/back decision for north and south views.
- `tests/seoullo.test.ts`: the 284 roof luminance must now exceed 125 (PR15 value about 111).
- Workbench: strict typecheck clean, 13 files / 125 tests pass, production build clean.


## Attempts audit (2026-12-07)

- 전체 after: 6.0 ([기준 검수 PR #18](baseline-2026-12-07.md#seoul-station)). 기존 부분점수나 과거 점수를 새 전체 점수로 바꾸지 않았습니다.
- 시도/막힘: OSM relation 복원 [본역 기록](seoul-station-main.md), Blender 문화역284 [조사](seoul-station.md), 서울로 데크·야간 LED 및 가림 순서 [PR #18](https://github.com/dokdo2013/livediorama/pull/18). 막힘: [검수](baseline-2026-12-07.md#seoul-station)의 야간 대비·수목 라벨 가림·입면/높이.
- 결함/판정: 수목/열차 라벨 가림·북익/deck 순서 재확인 [기준 검수](baseline-2026-12-07.md#seoul-station). 7 미달.

## 야간 덱 톤 (2026-12-07, #154)

검수 최대 결함: "역 덱이 밤에 주변보다 밝은 평평한 회색 슬래브로 보여 주인공이 미완성처럼 보인다".

- **측정:** 덱 `(87,96,108)` vs 주변 건물 `(52,59,68)`.
- **원인:** `urban-map-layer`가 Seoullo 덱을 `shade(palette.bridgeDeck, 1 - 0.3 * palette.night)`로 칠한다. `bridgeDeck` 야간값이 `#33445A`라 0.7배만 해도 밝다.
- **수정:** `1 - 0.55 * night`. Seoullo 덱만 적용, 다른 보도교는 그대로.
- **점수:** 밤 5 → 6, 낮 6.5 유지. 원장 6.0 → 6.5.
- **남은 격차:** 서울스퀘어 옆 밝은 슬래브(램프·착지로 보임)는 같은 경로가 아니라 여전히 밝다, 동쪽 구간이 철도 선처럼 읽힌다, 범례 문구가 80px 칼럼으로 눌린다, 디스패치 로그 마지막 줄 잘림, 서울 도착 열차에 "Boarding" 표기, 경로선이 선로를 벗어남, 플랫폼 "1" 배지 중복, 지붕 가장자리에 정체불명 메시.
