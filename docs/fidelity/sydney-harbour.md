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

## 하버브리지 야간 대비 (2026-12-07, #144)

검수는 밤에 "아치가 사라지고 라벨만 뜬다"고 적었다. 근접 캡처(줌 3.6)로 확인하니 **모델은 정확**했다: 격자 트러스·X 브레이싱·상하현·행어·데크 차량·화강암 주탑, 근접 7.5/10. 결함은 야간 톤 하나였다.

- 측정: 아치 강철 `(46, 65, 90)` vs 옆 바다 `(34, 55, 79)`. 네 단 차이라 개요에서 다리가 물에 녹았다.
- 수정: 야간 steel `#7c8590` → `#c9d2dc`(첫 시도), 차량 불빛과 섞여 너무 밝다는 재검수에 `#b4bfcb`로 10% 낮춤. deck·granite도 함께 올림.
- 점수: 밤 5 → 6.5(첫 시도) → **6**(조정본). 낮 6 유지. 판정용 after 5.5 → 6.0.
- **근거 없이 바꾸지 않은 것:** 조명 색. 이 문서에 "Bridge night lighting colours … not confirmed"로 이미 적혀 있고, Wikipedia는 행사 조명("constantly changing, multi-coloured")만, Wikimedia 사진은 Vivid Sydney·데크 점등 시험 같은 행사 프로그램이라 상시 조명 색 근거가 아니다. 그래서 중립 강철을 유지하고 밝기만 올렸다.

### 남은 격차
- 개요에서 아치가 여전히 작게 읽힌다(구조 힌트 수준), 라벨이 아치 정상에 얹혀 가린다("Sydney Harbour Bridge" 라벨을 위로 올려야 함).
- 항로 차량 불빛이 프레임에서 가장 밝아 시선을 뺏는다.
- 물과 육지 톤이 밤에 가까워 항만 형태가 안 읽힌다.
- 오페라하우스 하우스가 개요에서 갈색 덩어리로 읽힌다(밤에는 흰 번짐).

## 오페라하우스 재질 (2026-12-07, #160)

개요에서 "갈색 덩어리"로 읽히던 원인. 근접(줌 4.0) 5/10이었고 껍질 자체는 흰색이 맞았다.

- **원인:** bronze glass 슬롯이 `#4a3a2e`(거의 검정). 두 껍질 군집 사이 공동(790,300-905,470)이 검은 면이 되고, 기단의 세 아치가 뚫린 구멍처럼 보였다. 기단 벽은 채도 높은 tan(`#a88b72`)이 건물 전체를 갈색으로 끌었다.
- **수정:** glass `#4a3a2e` → `#7d6a55`(홍등 아래 청동유리는 중간 톤), rib `#d8d2c3` → `#e8e3d6`(실물 크림 리브), graniteDark `#a88b72` → `#b39a80`. 야간 기단 `#a79279`/`#8f7a65`, 리브 `#dfe3ea`.
- 재빌드: `landmark-syd-opera-house.ldm` 55.4KB·1872 tris·169.80 x 115.61 x 67.00 m(크기·높이 불변). 운영 200 56,736 B.
- **점수:** 근접 5 → 6.5.
- **남은 격차:** 타일 셰브론·광택 없음(평면 셰이딩이라 회반죽처럼 보임), 작은 아치가 여전히 어둡다(같은 glass 슬롯인데 그림자면이라 안 밝아짐), 서쪽 군집 껍질이 뭉쳐 보임, 껍질 끝 저폴리 각짐, "Sydney Opera House" 라벨이 껍질 끝을 덮음.
