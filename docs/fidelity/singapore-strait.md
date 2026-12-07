# Singapore Strait (city terminals) fidelity notes

## Keppel: retired quay cranes (2026-12-07)

- Dated ground photos (Wikimedia Commons): `Keppel_Container_Terminal.jpg` (2023-01-16) shows a dense
  row of green PSA quay cranes and a partly full yard; `Singapore_Keppel_Terminal.jpg` (2025-05-17)
  shows grass in empty yard slots, RTGs parked in a row and the remaining quay cranes idle with booms
  raised, while Brani across the channel is working ships.
- Esri World Imagery (undated, 0.5 m/px crops 103.8285/103.8355/103.8425, 1.264): no ship-to-shore
  crane on the mainland west quay (about 550 m, one non-container ship), one crane on the mainland
  north quay (about 800 m) beside a bulk carrier; Brani's quays have cranes working container ships.
- Rendering: `retiredQuays` in `src/scenes/crane-terminals.ts` drops the mapped OSM cranes on those
  two mainland quays; the one crane the imagery shows is kept as an extra crane at 103.8367, 1.2678.
  The empty Keppel yard is left empty. Keppel's east face (103.840-103.846) and Brani keep their
  mapped cranes.

## Crane paint

PSA quay cranes are green with white machinery houses in all three dated photos (2023, 2025-05,
2025-10 Pasir Panjang): legs and frame #4f7e5c, boom #5a8862, house #e6e6e2.

## Terrain and land

- `terrain.webp`: Copernicus GLO-30 relief and ESA WorldCover 2021 tree cover (Mount Faber, Kent
  Ridge, Sentosa, Brani), baked by `scripts/bake_terrain.py`.
- The OSM land closes along the fetch box edge (lat 1.3045) inside the default view; `landReachM`
  pushes only that edge 12 km north so it no longer reads as a straight shoreline.

## Labels

- Pasir Panjang and Keppel labels moved from the water onto the terminal land.
- "Singapore Strait TSS" removed: the traffic separation scheme lies south of the southern islands,
  outside this scene's box, and the label sat on the Keppel approach.


## Attempts audit (2026-12-07)

- 전체 after: 5.5 ([PR #61 운영 재검수](https://github.com/dokdo2013/livediorama/pull/61)). 기존 부분점수나 과거 점수를 새 전체 점수로 바꾸지 않았습니다.
- 시도/막힘: OSM 육지/수면 복구 [PR #22](https://github.com/dokdo2013/livediorama/pull/22), 공용 크레인 분류 [PR #24](https://github.com/dokdo2013/livediorama/pull/24), 선박 배치 [PR #36](https://github.com/dokdo2013/livediorama/pull/36), 야드 생성 [PR #39](https://github.com/dokdo2013/livediorama/pull/39), DEM/육지 경계/라벨 [PR #61](https://github.com/dokdo2013/livediorama/pull/61). 막힘: [Keppel 조사](singapore-strait.md)의 영상 날짜 차이·은퇴 야드, [야드 기록](maritime-yards.md#not-done)의 Keppel 제외, 후속 전체 재채점 없음.
- 결함/판정: 기준 부유 컨테이너는 후속 [야드 부분 검수](maritime-yards.md#review-round-4-pr-39-preview-264d552)에서 해소, 전체 7 미달.
