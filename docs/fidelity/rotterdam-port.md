# Port of Rotterdam (city reach): Erasmusbrug and water labels, 2026-12-07

## Sources

- Dutch Wikipedia, Erasmusbrug (https://nl.wikipedia.org/wiki/Erasmusbrug), read 2026-12-07: 284 m cable-stayed
  bridge with a 139 m bent asymmetric steel pylon ("De Zwaan"), an 89 m bascule bridge between Kop van Zuid and the
  pylon, the paint reads white but is a pale "baby blue", the bridge is lit white at night.
- English Wikipedia, Erasmusbrug (https://en.wikipedia.org/wiki/Erasmusbrug): 802 m long, 33.8 m wide, main span
  285 m, clearance 12.5 m, completed 1996, 16 pairs of front stay cables and 2 sets of back stay cables (photo caption).
- OSM (api.openstreetmap.org map call, 2026-12-07): bridge outline way 315069701 (`man_made=bridge`, wikidata
  Q1348188); bridge piers (`bridge:support=pier`) way 448910879 (pylon pier, centre 4.487227, 51.908902, 41 x 52 m),
  way 448910880 (4.488571, 51.908426, 106 m south-east: the end of the horizontal base), way 448910881 (bascule),
  way 931083211 (4.483783, 51.910270, 281 m north-west: end of the main span); seamark nodes 4462104484 (fixed span,
  clearance 12.5 m NAP, width 270 m) and 6501795561 (opening span, width 50.1 m).
- Photographs (Commons): `Erasmusbrug, September 2019.jpg`, `Erasmusbrug (15284241616).jpg`,
  `Erasmus bridge Rotterdam 2018 2.jpg`, and the scene's Esri satellite crop (pylon shadow).
- Water labels: Nominatim / OSM relation 1727547 (Maashaven, `water=harbour`, centre 4.4860941, 51.8977998) and
  waterway way 782692317 (Waalhaven).

## Erasmusbrug (`tools/models/erasmus_bridge.py`)

- Placed on the pylon pier; the axis (bearing 302 deg) runs through the base pier and the north pier, which are 106 m
  and 281 m from the pylon (284 m published main span). The OSM outline curves past the north pier, so its end-to-end
  bearing (310 deg) is not used.
- Photo readings: the lower pylon leans about 20 deg away from the main span from below the deck to a knee at 55-58 %
  of the height (78 m), the shaft above is nearly vertical, the top is cut on a slant with its high point on the
  main-span side, the front stays anchor between about 55 % and 93 % of the height, the back stays leave just below
  the top and land on the pier at the end of the horizontal base, a deep side girder (9 m at the pylon, 6 m at its
  end) at deck level. The satellite shadow puts the pylon foot at the image centre, consistent with the OSM pier.
- Not visible on any photograph (all are side views): one or two lower legs. The model uses two legs straddling the
  deck that join at the knee (the commonly described form), unverified.
- Deck surface 15 m: the published 12.5 m clearance plus a girder depth estimate. Road chains between stations -250
  and +465 m within 24 m of the axis are lifted to it.
- Stays: 16 per plane on two planes at the deck edges (16.9 m from the axis), deck anchors spread from 22 to 258 m
  along the main span; back stays 3 per plane to the base pier. Drawn as lines on the static overhead layer.
- Colour `#dce3ea` (sunlit) / `#c4ced8`; at night the model is baked floodlit white with a soft white glow (Dutch
  Wikipedia: "In het donker wordt de brug wit aangelicht"). Red obstruction lamp at the top: assumption.
- Two pieces: `landmark-rtm-erasmus-pylon-lower` (river to deck, 9 KB) and `-upper` (deck to top, 4 KB).

## Labels

- "Maashaven" moved from Katendrecht (4.477, 51.8995, on land) to the centre of the OSM harbour relation.
- "Waalhaven Basin" moved from the quay (4.447, 51.8895) onto the basin (4.4409, 51.8919).
- "Nieuwe Maas Channel" moved onto the river (4.4513, 51.9005); "Erasmus Bridge" over its navigation span
  (4.4856, 51.9096), which also separates it from the Kop van Zuid label (was 33 px apart in the wide view).
- Checked in `tests/harbor-landmarks.test.ts`: all four are inside the scene's water polygons.

## Open items

- Willemsbrug (red, two portal pylons) is still a flat deck.
- Bascule span joints and the counterweight basement are not drawn.


## Attempts audit (2026-12-07)

- 전체 after: 6.0 ([기준 검수](baseline-2026-12-07.md#rotterdam-port)). 기존 부분점수나 과거 점수를 새 전체 점수로 바꾸지 않았습니다.
- 시도/막힘: OSM 육지/수면 [PR #22](https://github.com/dokdo2013/livediorama/pull/22), 크레인 분류/Blender [PR #24](https://github.com/dokdo2013/livediorama/pull/24), 선박 충돌 배치 [PR #36](https://github.com/dokdo2013/livediorama/pull/36), 야드 [PR #39](https://github.com/dokdo2013/livediorama/pull/39), Blender 에라스뮈스교·라벨 [PR #66](https://github.com/dokdo2013/livediorama/pull/66), 라벨 높이 [PR #69](https://github.com/dokdo2013/livediorama/pull/69). 막힘: [잔여](rotterdam-port.md#open-items)의 Willemsbrug·개폐부, 후속 전체 점수/충돌 재검수 없음.
- 결함/판정: 기준 크레인 중첩/선박 안벽 걸침; 공용 수정 후 전체 재검수 없음. 7 미달.

## HUD provenance (2026-12-07, #156)

검수 지적: "Road vehicles 설명이 80px 칼럼으로 7줄, 배지 아래는 비어 있음", "Simulated (live-measured flow)가 모순".

- **원인:** `.ld-provenance__row`가 flex row + `flex-shrink: 0` 배지. `.ld-provenance__detail`에 `min-width: 0`만 있고 `flex`가 없어 배지 옆 남는 폭을 안 썼다.
- **3회 시도:** ① `flex: 1` → 배지가 길어지면 여전히 굶었다(설명 사라짐) ② `flex: 1 1 0` → 6줄로만 줄었다 ③ **배지 위·설명 아래 세로 스택** → 2줄, 패널 75px 절약.
- 교훈: `flex: 1`은 `flex-grow: 1`만이라 flex-basis가 auto면 자식의 max-content가 먼저 계산된다. **폭을 나눠 갖게 하려면 `flex: 1 1 0`**이고, 애초에 한 줄에 다 못 넣는 문장은 **세로로 쌓는 것**이 맞다.
- 라벨: `Simulated (live-measured flow)` → `Simulated, live-tuned speeds`(한국어는 이미 명확해 그대로).

## Kop van Zuid 육지 + AIS 속도 상한 (2026-12-07, #184·#185)

**육지 결함:** "Katendrecht/Kop van Zuid가 물로 그려지고 타워가 물 위에 선다".

- 첫 시도(물 폴리곤 0번에 hole)는 화면 변화 0. **실제로 그 지점을 덮는 것은 폴리곤 10번(13점)** 이었고 hole이 5점짜리 좁은 조각이라 건물 16동을 못 담았다.
- 그 지점에 OSM `commercial` landuse(9점)가 정확히 있고 그 안에 매핑 건물 16동이 있다 → 그 외곽선을 폴리곤 10번 hole로(5점→9점), 0번에도 추가.
- 6.5 → **7.0**. 남은 격차: 부두 색이 주변과 비슷해 얇은 슬라브로 읽힘, 부두 끝까지 육지가 닿는지 불명, 물 위 얇은 검은 선 두 개.

**AIS 속도:** MSTX 7이 내항에서 26.7kt(주변 1.3~9kt의 3~5배). `entities.ts`가 `existing.sog = v.sog ?? 0`으로 무제한 수용했다. `AIS_SOG_CAP_KT = 30` 초과 시 이전 값 유지. **한계:** 상한일 뿐 타당성 모델이 아니다. 정박선의 15kt 같은 값은 못 걸러낸다(위치 변화량 대조가 필요, 별도 작업). 전 항만 공통.
