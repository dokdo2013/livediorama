# Hong Kong port: Kwai Tsing quay cranes, Stonecutters Bridge, Star Ferry

Changes for the 2026-12-07 after1 review (3.5/10): no crane at Kwai Tsing (the two OSM crane nodes
were dropped), the Stonecutters Bridge was a flat road with its label 2.5 km away in open water.

## Why the cranes went to zero

The scene map has two OSM crane nodes, [n8661317441](https://www.openstreetmap.org/node/8661317441)
and [n8661317442](https://www.openstreetmap.org/node/8661317442) at 114.1407,22.3273, untagged
(survey code `u`). They stand by the Cheung Sha Wan waterfront east of the container terminals, not
on a container quay. PR #24 only turns untagged cranes into quay cranes inside a terminal area, and
`CRANE_POLICIES["hong-kong-port"]` had no terminals, so both were dropped
(`untagged-outside-terminal`). They stay dropped. OSM maps no quay crane at Kwai Tsing at all.

## Kwai Tsing quay cranes (imagery)

- Esri World Imagery z18 (~0.55 m/px) mosaic 114.106-114.136 E, 22.316-22.346 N, fetched 2026-12-07.
- Quay edges: land-polygon edges of the scene map that face water and lie on the OSM terminal areas
  (relation [10507292](https://www.openstreetmap.org/relation/10507292), rings `r10507292#0/#1`).
- Every quay south of 22.3425 N was resampled into strips (quay horizontal, water on top,
  0.4 m/px, 25 m ticks). Two independent visual readings of all 18 strips found the same **73 quay
  cranes**; positions agree within 9 m for all 73 (the mean is used).
- Pixel cross-check on the same imagery: a red-frame column profile (15 m water .. 35 m inland) or a
  white machinery-house profile (60 m water .. 10 m inland) peaks within ±10 m for **40 of 73**,
  including all 16 red CT9 cranes. The 33 others are dark charcoal or light cranes, which these colour
  profiles cannot separate from asphalt or containers; they rest on the two agreeing visual readings.
- Colours per crane row, median of the crane pixels on the imagery: CT9 red (#8a5453 imagery,
  painted #c23a4e from the review's Commons reference photo `ref-Kwai_Tsing_Container_Terminals.jpg`,
  see also [Category:Kwai Tsing Container Terminals](https://commons.wikimedia.org/wiki/Category:Kwai_Tsing_Container_Terminals)),
  Kwai Chung charcoal (#353739-#454949, photo #3A4046 with white trolley and cabin), Kwai Chung light
  grey/white rows (#dbd6cf-#e2ddd3), one blue-grey row on the north-west quay (#364850).
- `extraCranes` in `HONG_KONG_PORT_SCENE` (73 points) and 10 quay boxes in
  `CRANE_POLICIES["hong-kong-port"]` (`osm: null`, one per row, ±60-70 m around the quay edge) that
  give them the large size and their row colour. The planner snaps them onto the quay edge, booms over
  the water.
- Limits: an imagery snapshot of unknown date, not a live equipment list. The Kwai Chung quays north
  of 22.3425 N are outside the scene. Boom up/down is not modelled. Terminal operator names per row are
  not asserted (the rows are named by quay, not by CT number, except CT9 on Tsing Yi).

## Stonecutters Bridge

Sources: [zh.wikipedia 昂船洲大橋](https://zh.wikipedia.org/wiki/%E6%98%82%E8%88%B9%E6%B4%B2%E5%A4%A7%E6%A9%8B)
(main span 1,018 m, 1,596 m with approaches, clearance 73.5 m, towers 298 m),
[en.wikipedia Stonecutters Bridge](https://en.wikipedia.org/wiki/Stonecutters_Bridge) (Arup: single-pole
towers 24 x 18 m at the base tapering to 7 m at the top, concrete to +175 m, duplex stainless skin on
the top 120 m, footings within 10 m of the seawalls, twin deck), OSM outline
[relation 4045407](https://www.openstreetmap.org/relation/4045407) (outer way 636030220, 1,598 m end to end),
photo `ref-Stonecutters_Bridge.jpg` (Commons Category:Stonecutters Bridge): pale grey round poles
(#C9D0D4 lower, #DCE1E4 upper) ending in a needle, two semi-fan cable planes, light grey deck.

- **Range:** the bridge is inside the scene (bbox minLon 114.112; the west end of the outline is
  114.1124). No bbox change.
- **Placement:** 289 + 1,018 + 289 m on the outline's centre line, main span centred; the mapped water
  runs 328-1,274 m along the axis, so the towers stand 36 m behind both seawalls (published: within
  10 m of the seawall; the map's coastline is a simplification). Imagery at z18 is too oblique at these
  heights to read the footings precisely (top displacement 100-190 m).
- **Model:** `tools/models/stonecutters_bridge.py` → `landmark-stonecutters-bridge-pylon-{lower,upper}.ldm`
  cut at the 77 m deck (73.5 m clearance + girder, estimate). 28 stays per side per plane and the
  180-288 m anchorage band are estimates.
- **Label:** `hk-stone` moved from 114.132,22.3152 (open harbour) to the main span 114.1186,22.3258.

## Harbour tunnels

The scene map has no `tunnels` layer: the Cross-Harbour, Western and Eastern tunnels are dropped by
the importer (PR #22) and nothing is drawn on the water for them (checked in the test).

## Star Ferry

Fleet names from the zh.wikipedia 天星小輪 fleet list (Morning, Night, Twinkling, Golden, World,
Meridian, Solar, Shining, Day, Silver, Northern, Celestial Star). Photo reading of
[Night Star, May 2020](https://commons.wikimedia.org/wiki/File:HK_%E5%A4%A9%E6%98%9F%E6%B8%A1%E6%B5%B7%E5%B0%8F%E8%BC%AA_Star_Ferry_%E5%A4%9C%E6%98%9F_Night_Star_ship_view_May_2020_SS2_07.jpg)
(CC BY-SA 4.0): dark green hull (#1F4A36 paint estimate), near-black boot top (#111614), white
two-deck superstructure (#F2F2EE). Applied only to ferry and small-craft hull classes, so an unrelated
cargo ship named "... STAR" keeps its paint. "Polar Star" and other historical names are left out.

## Not done here

Ship-on-land and container overhang cases, and anchorage barges, are outside this change.

Done in PR #104 (2026-12-07):

- Terrain (Victoria Peak, Stonecutters Island, Kowloon hills): Copernicus GLO-30 relief baked with
  `scripts/bake_terrain.py`, `terrainUrl` on the scene.
- The 280-building cap: replaced by a per-scene budget (`building_count_budget`) that scales with the
  clip-box area and mapped building density, up to 1500, with surveyed tall buildings admitted before
  the size cut. Hong Kong now has 871 buildings.
- IFC/ICC: OSM `height` and `building:levels` are parsed and kept (`extract_building_height`), so the
  renderer uses real heights instead of kind defaults. Hong Kong: height on 175 buildings, levels on
  817, tallest 484 m (ICC).

Preview review of PR #104 (day 6.5, night 6.0, up from 5.5): dense skyline and real hills now read;
remaining gaps are ICC/IFC2 not standing clear of their neighbours, labels on the ground rather than
anchored to their towers, flat building colour, and a straight diagonal edge where the terrain
overlay ends in the south-east.


## Attempts audit (2026-12-07)

- 전체 after: 5.5 ([기존 PR 검수 요약 원장](https://github.com/dokdo2013/livediorama/blob/ecfdf0e984feac826b316287ebc505f9704d428a/docs/fidelity/ledger.md)). 기존 부분점수나 과거 점수를 새 전체 점수로 바꾸지 않았습니다.
- 시도/막힘: OSM 육지/수면 [PR #22](https://github.com/dokdo2013/livediorama/pull/22), 선박 충돌 [PR #36](https://github.com/dokdo2013/livediorama/pull/36), 야드 [PR #39](https://github.com/dokdo2013/livediorama/pull/39), 위성 크레인/Blender 스톤커터스교·스타페리 [PR #68](https://github.com/dokdo2013/livediorama/pull/68), 이름표 높이 [PR #74](https://github.com/dokdo2013/livediorama/pull/74). 막힘: [Not done](hong-kong-port.md#not-done-here)의 지형·IFC/ICC·건물 상한·선박/컨테이너 겹침 사례가 이 작업 밖, 후속 전체 재검수 없음.
- 결함/판정: 후속 씬 전체 결함 없음 검수는 없음. 7 미달.

## Victoria Harbour skyline and Victoria Peak relief (2026-12-07, PR #104)

The 2026-12-07 operational review scored this scene 5.0 and named its largest gap: "빅토리아 하버
스카이라인이 없다". Both causes were in the importer, not in the renderer.

- **Heights were dropped.** `scripts/fetch_maritime_scene.py` wrote buildings as
  `{"pts","closed","kind","name"}` only, so all 280 mapped buildings of this scene had neither
  `height` nor `building:levels` and `estimateBuildingHeight` fell back to the type defaults
  (office 34-80 m). The building record now carries `height` (2-700 m), `building:levels` and
  `building:levels:aboveground`, parsed with the same rules as `scripts/osm_urban_geometry.py`
  (`extract_building_height`).
- **The 280 cap cut the towers.** The cap was a fixed 280 largest footprints; by footprint span the
  skyline towers ranked 500 (ICC), 827 (Two IFC), 858 (Bank of China Tower), 948 (Central Plaza) and
  1134 (The Center), so none of them was in the scene. The count is now a scene budget:
  `BUILDING_MIN_COUNT` 280 at the floor, up to `BUILDING_MAX_COUNT` 1500 from the clip-box area and
  the mapped density (`building_count_budget`), and surveyed tall buildings (height >= 40 m or levels
  >= 12) are kept before the footprint size cut. Hong Kong keeps 871 of 2561 mapped buildings
  (budget 871).
- **Result in `public/scenes/hong-kong-port/data/map-osm.json`:** 871 buildings (was 280), 175 with
  an OSM height (was 0), 817 with levels (was 0), tallest 484.0 m, 89 buildings >= 100 m, 24 >= 200 m.
  No other scene's `map-osm.json` was regenerated.
- **Surveyed heights:** the OSM tags are used as they are. Only Bank of China Tower
  ([way 25604760](https://www.openstreetmap.org/way/25604760)) has no height tag, so its published
  367 m ([en.wikipedia](https://en.wikipedia.org/wiki/Bank_of_China_Tower_(Hong_Kong), top 367.4 m,
  roof 305 m) is applied by way id in `MARITIME_CONFIGS["hong-kong-port"]["buildingHeights"]`.
  Towers used: [ICC way 25590249](https://www.openstreetmap.org/way/25590249) 484 m / 118 F,
  [Two IFC way 25589595](https://www.openstreetmap.org/way/25589595) 415.8 m / 90 F,
  [The Center way 148228888](https://www.openstreetmap.org/way/148228888) 346 m / 73 F,
  [Central Plaza way 27087018](https://www.openstreetmap.org/way/27087018) 309 m / 78 F.
  Published tops for cross-check: ICC 484 m, Two IFC 412 m, Central Plaza 374 m, The Center 346 m
  (en.wikipedia); where OSM's height is lower than the published top the OSM value stays (the roof
  versus the spire differs by design, 309 vs 374 m at Central Plaza).
- **Height ceiling:** `estimateBuildingHeight` capped a surveyed height at 420 m, which would have
  flattened the 484 m ICC. The cap is now 560 m (`MAX_SURVEYED_H`); the estimate path for a building
  with no survey tag is unchanged.
- **Labels:** ICC, Two IFC, Bank of China Tower and Central Plaza are scene landmarks
  (`hk-icc`, `hk-ifc2`, `hk-boc`, `hk-centralplaza`) anchored on the centroid of their OSM footprint,
  so the skyline can be read. The Center stays unlabelled.
- **Terrain:** the scene had no `terrainUrl`. `scripts/bake_terrain.py` baked Copernicus GLO-30 DEM
  tile N22E114 and ESA WorldCover 10 m 2021 v200 tile N21E114 (CC BY 4.0) into
  `public/scenes/hong-kong-port/data/terrain.webp` (278 KB, 1096x997, 10 m/px, max ground 505 m,
  relief share 0.307). Victoria Peak and the Kowloon ridge are in it; the other scenes' terrain
  files were not touched.
- **Green cover:** the first bake painted the 10 m tree-cover class at full alpha, which read as a
  green camouflage pattern over Kowloon and Central (street trees). Green now fades with the relief
  mask (`cover_a = 0.24 + 0.55 * relief`), so hills stay green and the flat city keeps its own tone.
- **Tunnels:** the regenerated map started emitting Hong Kong's harbour crossings into the `tunnels`
  layer, and the existing test requires no tunnel drawn on the water (PR #22). Tunnels that touch
  water are now dropped from the layer, and `dropTunnels` removes this scene's set entirely.

### Skyline review (PR #104 preview vs production, headless Chrome, 1600x1000)

Six images at `--virtual-time-budget=24000`: production `diorama24.live` before the change
(`?wx=CLR&lang=en&scene=hong-kong-port&theme=day|night`, plus `&at=114.1585,22.2868,0.6`) and the
`pr-104.livediorama.pages.dev` preview after it, read by an independent image-reading reviewer
(`claude -p` read-only, no files written).

### PR #106 re-check (terrain overlay)

The same reviewer re-read three bakes of the same aligned day view: bake A (PR #104, hard edge),
bake B (fade across the whole 16.7% margin band) and bake C (fade across the outer half only, shipped
in PR #106). A 5/10 (richest hills, but a straight diagonal cut from about (1000, 989) to
(1580, 879)), B 6/10 (no cut, but the southern and eastern hills wash out and the pale rim widens
three times), **C 8/10** (keeps 85-90% of A's relief at the right edge, no straight cut, rim only
+5-7 brightness and 7-37 px wide). Only bake C is shipped.

A third pass over production before (3/10), production now / PR #104 (#104 merged, 6/10) and the
PR #106 preview (6.5-7/10) scored PR #104 as the bigger gain (about +3, from the surveyed heights)
and PR #106 as about +0.5-1 on top (green blotching gone, relief cut gone). Its remaining list:
East Kowloon and the eastern Island have no buildings, the hill texture smears next to sharp
buildings, Central Ferry Piers draw as hollow frames, label crowding over the Central skyline, all
towers are the same beige box, and the relief is almost invisible at night.

### Scores

- **Before 3.5 / 10, after 6.6 / 10** (first pass), **6.5-7.0 (PR #106 pass)**. Skyline: before none, after a continuous tower band along the
  north shore of Hong Kong Island and dense Kowloon, with a single dominant tower on the West
  Kowloon waterfront next to the "JOHNSON 1" ship label (measured about 2x its neighbours in
  `pr-day`). Night: lit-window towers and red aviation lights make a convincing skyline.
- **Terrain:** before flat, after the Island's spine and the Kowloon hills shading green; at night
  relief is barely visible and the near-overhead camera shows relief only as shading.
- **Defects the same review found after the change:** the close view's terrain texture is low
  resolution and smeared next to sharp buildings; a dark smudge on the hillside about
  (440-510, 790-890); semi-transparent grey arcs over roads about (1160-1300, 695-745) and
  (590-650, 497-515); green land-cover blotches over Kowloon (fixed by the `cover_a` change above,
  so not re-checked in this image set); no single ICC peak is identifiable in the default view; all
  towers are the same beige extrusion, so BOC, Central Plaza and The Center do not read as
  themselves.
- Limits: one reviewer, one browser and one time of day per theme, no night-to-night comparison, and
  the terrain smearing is a consequence of the 10 m/pixel overlay at zoom 0.6. The PR #106 pass put
  the scene at 6.5 (low side of 6.5-7.0), still below the 7 the ledger requires, so the scene stays
  `in-progress`. Capture note: headless Chrome screenshots hung on the preview host after PR #104
  merged, so the PR #104 and PR #106 previews were captured with the ego browser at 1600x1000
  (screenshots were 3600x2056 and were downscaled to 1600x1000 before the read).
