# Sydney Harbour: Harbour Bridge, Opera House and Sydney Ferries, 2026-12-07

Baked Blender landmarks placed by `src/renderer/diorama/harbor-landmarks.ts` (table row `sydney-harbour`).

## Sources

- English Wikipedia, Sydney Harbour Bridge (https://en.wikipedia.org/wiki/Sydney_Harbour_Bridge), read 2026-12-07:
  arch span 503 m (504 m in the body text), summit 134 m above mean sea level, two 28-panel arch trusses 18 m deep
  at the centre and 57 m at the ends next to the pylons, four 89 m concrete pylons faced with granite, width
  48.8 m, clearance 49 m at mid-span, 8 road lanes and 2 rail tracks; the railway was built on the western side.
- OSM (api.openstreetmap.org map call, 2026-12-07): pylon tops ways 142518160 (SE), 142518161 (SW), 142518162 (NE),
  142518163 (NW), each about 25 x 10 m, `height=89m`, `min_height=59`. Pair centres: south (151.2092629, -33.8545472),
  north (151.2120868, -33.8500265), 565.4 m apart on bearing 27.5 deg, the two pylons of a pair 40.8-41.5 m apart.
  Bridge rail ways 142518155/142518159 (Down/Up Shore) run on the western side of the road deck.
- English Wikipedia, Sydney Opera House (https://en.wikipedia.org/wiki/Sydney_Opera_House): 183 x 120 m, highest
  roof point 67 m above sea level, shells are sections of a sphere (75.2 m radius), podium clad in pink Tarana
  granite, 1,056,006 glossy white and matte cream tiles in a chevron pattern.
- OSM relation 9596872 (Sydney Opera House, `building=civic`): 58-node outline, minimum-area rectangle 170 x 114 m,
  long axis bearing 13 deg, centre (151.2151246, -33.8571045). Glass `building:part` ways 690624100 and 690624152
  (north walls of the west and east shell groups), rooms 681504477 (Concert Hall), 681504479 (Joan Sutherland
  Theatre), 48629177 (Bennelong). Node 11539300925: mast with "uplights for opera house shells", white floodlight.
- Photographs (Wikimedia Commons, 1280 px): `Sydney Harbour Bridge-16 October 2025.jpg`, `Sydney Opera House 2026.jpg`,
  `Sydney Opera House mid-morning b.jpg`, `Sydney Opera House At Night 2.jpg`, `Sydney Opera House 2018-08-22 hires.jpg`,
  `Sydney Ferries DSC01594.JPG`, read by an image reviewer for the shape notes below.
- Sydney Ferries: English Wikipedia, Freshwater-class ferry (70.4 x 13.06 m; MMSI 503603000 Freshwater,
  503605000 Queenscliff, 503604000 Narrabeen, 503607000 Collaroy) and First Fleet-class ferry (25.4 m; MMSI table of
  the nine ships, 503344800-503345700).

## Harbour Bridge (`tools/models/sydney_bridge.py`)

- Arch: bottom chord a parabola from the bearing pins (6 m, estimate) to 116 m at the crown, top chord from 63 m at
  the end posts to 134 m (so the truss is 57 m deep at the ends and 18 m at the crown), 28 panels, Pratt-style
  diagonals, verticals at every panel point, hangers down to the deck where the bottom chord is above it (the chord
  crosses the deck about 70 m inside each bearing, as on the photographs), top and bottom laterals.
- Truss planes 30 m apart (photo estimate); the 48.8 m deck carries the two rail tracks on the western side, outside
  the trusses. Road surface 59 m: the mapped pylon parts start at 59 m. The published 49 m clearance is to the
  underside of the deck steelwork, which the model shows only as a 3 m girder.
- Pylons: on the mapped centres, 25.2 x 10.2 m shafts with a plinth at deck level, tall recessed arched openings and
  a stepped cap at 89 m; granite `#cfc7b6`. Abutment towers 55 m long under each pylon pair (estimate). The top chord
  runs on level from the end post to the pylon's inner face (photos).
- Steel `#6d7277` (photos show a dark slate grey, about `#4a5058`; the model colour is a little lighter so the lattice
  reads at sprite size).
- Seven pieces along the axis, each cut at the deck into `-lower` and `-upper` (14 files, 4-38 KB each). The two
  halves are not mirror images (tracks on the west), so every piece has its own file. The mapped pylon blocks
  ("Sydney Harbour Bridge - South/North Pylons") are not extruded any more; the model draws the pylons.
- Deck: the road chains between stations -309 and +309 m are lifted to 59 m and ramp down along the rest of the
  bridge ways; generic viaduct piers are not drawn under the arch. The flat rail line on the water under the deck is
  dropped (the model carries the tracks), so trains no longer run across the water surface.
- Night: floodlit model and soft white glow at the crown and warm pools at the pylons. Wikipedia mentions light shows
  on the bridge but not its everyday lighting colours; the colours are unverified.

## Opera House (`tools/models/opera_house.py`)

- Podium: the OSM outline extruded to 15 m (estimate between the OSM note "base ~10 m" and the photographs, about
  18 m), granite `#c2a48a`, a darker plinth band, and the monumental steps cut into its south side east of the
  Bennelong corner (eight treads).
- Shells: west group (Concert Hall) three shells opening north, rising southward to the 67 m peak, and a smaller
  shell opening south toward the steps; east group (Joan Sutherland) the same at about 0.9 of the height; Bennelong
  two small shells at the south-west corner. Group centre lines and north ends come from the OSM glass parts and
  rooms. Shell spans, widths and the overlap between successive shells are estimates. Tiles `#f2efe6`, the
  south-facing shells a shade darker; glass walls `#4a3a2e` (bronze in daylight), edge ribs.
- The chevron tile pattern is not modelled (below sprite resolution).
- Night: cool white floodlit shells (photographs; OSM uplight mast), warm interior glass, glow pools on both groups.

## Sydney Ferries livery (`src/renderer/vessel-liveries.ts`, `FLEET_LIVERIES`)

- Matched by MMSI only (the names Sirius, Supply, Freshwater are common elsewhere).
- Colours from `Sydney Ferries DSC01594.JPG`: hull `#1e6b35`, superstructure and funnel `#ede3be`, funnel top dark.
- Model `ship-ferry-double` (`tools/models/ships.py`): double-ended hull, identical wheelhouse and mast at both ends,
  funnel amidships, two passenger decks. The 25.4 m First Fleet catamarans use the same model scaled.

## Open items

- Bridge night lighting colours and the exact deck steel depth are not confirmed.
- Opera House shell geometry is a readable approximation, not Utzon's spherical-geometry layout.
- RiverCats, Emerald-class and other Sydney Ferries classes keep the generic ferry paint (no MMSI list read).


## Attempts audit (2026-12-07)

- 전체 after: 5.5 ([기준 검수](baseline-2026-12-07.md#sydney-harbour)). 기존 부분점수나 과거 점수를 새 전체 점수로 바꾸지 않았습니다.
- 시도/막힘: OSM 육지/수면 [PR #22](https://github.com/dokdo2013/livediorama/pull/22), 크레인 오분류 교정 [PR #24](https://github.com/dokdo2013/livediorama/pull/24), 선박 충돌/모델 [PR #36](https://github.com/dokdo2013/livediorama/pull/36), Blender 하버브리지·오페라하우스·페리 [PR #66](https://github.com/dokdo2013/livediorama/pull/66), 이름표 높이/셸 흰색 [PR #69](https://github.com/dokdo2013/livediorama/pull/69). 막힘: #69가 인용한 이름표 가림은 수정됐으나 후속 전체 재점수/선박 건물 충돌 재검수 없음.
- 결함/판정: 기준 OVATION 부두 건물 위; 후속 전체 결함 재검수 없음. 7 미달.
