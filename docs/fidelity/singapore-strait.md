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

## 야간 터미널 등불 (2026-12-07, #146·#147)

검수는 밤에 "터미널 floodlight가 큰 노란 얼룩으로 보이고 바다로 번진다"(N1)를 최대 결함으로 지목했다. 세 번 시도 끝에 원인 두 개를 확정했다.

1. **야드 마스트 풀**: `yardMasts` 풀이 반경 82m·코어 알파 0.32. 겹쳐서 퀘이 따라 연속 띠가 됨. → 68m·0.2.
2. **`drawGlow` 스프라이트 배율**: 스프라이트의 밝은 코어가 반경의 ~40%라 배율 2.6으로 그리면 요청 반경의 **6.5배** 헤일로가 생김. `lighter` 합성이라 이웃 램프가 누적돼 한 덩어리. → 스프라이트 알파 곡선을 hot core + 짧은 꼬리(0.16→0.1, 0.42→0.24)로, 배율 1.9.

**부작용과 복구**: 위 두 변경이 배·접안 등불까지 어둡게 만들어 Rotterdam 검수에서 "선박 등불이 사라졌다"는 회귀가 나왔다. 단독 등불은 겹침 문제가 없으므로 `drawLampAtFar`(넓은 스프라이트 + 배율 2.6)로 원래 프로파일을 유지했다. 회귀 해소 확인.

- 측정: Pasir 따뜻한 픽셀 5,886 → 5,138, Keppel 평균 밝기 72.3 → 71.3.
- 점수는 검수자 분산이 컸다(같은 빌드를 5.5와 5.8로). 원장은 보수적으로 6.0(낮 6.5·밤 5.5~6).
- **48px 시도는 되돌림**: 검수 한 명이 5.8, 다른 한 명이 5.5를 줬고 Keppel 띠는 그대로였다. 더 조이면 밝기만 잃는다.

### 남은 격차
- Keppel·Brani 아치와 좌측 퀘는 개요에서 아직 띠로 읽힌다(마스트 간격이 화면상 반경보다 좁다).
- Rotterdam은 퀘이 "구슬 줄"처럼 보이며 장면 최고 밝기다.
- 내륙 빈 면적, 선사 도장, Pasir Panjang 부유 컨테이너는 그대로.

## 야간 벽 밝기 (2026-12-07, #162)

검수: "지형·물은 어두워졌는데 건물 블록은 낮 밝기의 회색·거의 흰 벽으로 남아 어두운 지도 위에 떠 보인다".

- **측정:** 벽 `(805,370)` = `(120,119,119)`, 이웃 건물 `(24,34,32)`.
- **원인:** 이 씬 건물 280동에 OSM 색 필드가 없어 `shadeWallFrom`을 탄다. 그 함수가 재질 캐스트를 조건 없이 적용했다: 따뜻함 20%에 0.3, 차가움 10%에 0.16, **크림 6%에 0.24(`#efe6d6`)**. 부산에서 "같은 탄색 상자"를 깨려고 넣은 것인데, 야간의 어두운 지붕 톤에 크림을 더하면 벽이 평평한 회색으로 들린다.
- **수정:** 야간(0.5 초과)에 캐스트 0, 0.35 이하 구간 0, 황혼은 0.4배. 벽 톤도 0.48 → 0.56으로 살짝 올려 블록이 지면과 완전히 붙지 않게.
- **점수:** 밤 5.5~6 → **7.0**(검수). 벽 `(120,119,119)` → `(40,46,56)`.
- **남은 격차:** 밀집 구역의 작은 저층 건물은 벽이 지면과 거의 같아 창 점무리로만 보인다(저층만 대비를 올리거나 가장자리 하이라이트 필요).

### 무효였던 시도
검수가 지적한 "고요한 물 위 외로운 발광 타원(503,767)-(523,782)"은 재캡처에서 재현되지 않았다. 좌표 주변 43x40 픽셀에 밝은 점이 하나도 없었다. 일시적 렌더 잔상으로 보고 넘어갔다.
