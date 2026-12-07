# Busta Shinjuku (shinjuku-busta): 4F bus deck, 2026-12-07

## Evidence

- OSM way 137189956: `amenity=bus_station`, `layer=2`, `level=2`, `height=10`,
  `source:height=estimated`, name バスタ新宿. https://www.openstreetmap.org/way/137189956
- Official floor maps (新宿高速バスターミナル株式会社):
  https://shinjuku-busterminal.co.jp/floormap/4f.html (image /images/floormap/4f.jpg) and
  https://shinjuku-busterminal.co.jp/floormap/3f.html . 4F 高速バスのりば: north up, 甲州街道 on
  the north edge, ミライナタワー to the east; a clockwise bus loop over the west two thirds with a
  planted island; bays C7-C9 on the north edge, D10-D12 on the west edge, B4-B6 on the east side of
  the loop, A1-A3 on the south face of the island; waiting area, ticket counters, lockers and the
  information desk in the block east of the loop.
- ja.wikipedia バスタ新宿: built on artificial ground over the JR tracks, 2F pedestrian / 3F taxi
  and arrivals / 4F highway bus departures, 4F has 12 boarding places in areas A-D and 11 waiting
  spaces; buses enter at 2F east of Miraina Tower and climb around the tower to 3F and 4F.

## Changes

- `scripts/rail_landmarks_b.py busta`: the way becomes a `busDeck` building with its OSM height.
- `drawBusDeck`: concrete deck volume with the dark 2F/3F openings, an asphalt loop with clockwise
  lane arrows around a concrete island with a planted bed, curbs and saw-tooth bays for the four
  areas, and a low glazed waiting hall in the east block.
- Coaches at the bays (two of three bays per area) are **illustrative occupancy, not live
  positions**. The official feeds the scene uses carry almost no Busta departures (the only open
  GTFS-JP feed with a Busta stop is Kochi Ekimae Kanko, 2 trips a day; Keio, JR Bus Kanto, Willer
  publish no open data), while Busta handles up to 1,625 departures a day (ja.wikipedia), so the
  bays are shown in use. Live and timetable buses are still drawn on the deck when they come. Buses inside the deck outline are drawn on its surface (lifted by its height)
  instead of under it, and the deck no longer hides them.
- Every bridge in the scene (`trunk`, `secondary`, `service`) is drawn at street level
  (`lift: 0`), in the ground pass so the deck covers them: the roads cross the rail cutting at street level, so they no longer float 9 m up
  as white round-capped strokes with a shadow. The trains still pass under them.

## Approximations

- The deck height is the OSM estimate (10 m). Bay positions and the waiting hall follow the
  proportions of the official map, not a survey. The access ramps around Miraina Tower are drawn
  at street level, not as climbing ramps; a bus entering the deck appears on it without climbing.


## Attempts audit (2026-12-07)

- 전체 after: 3.5 낮·밤 ([기존 PR 검수 요약 원장](https://github.com/dokdo2013/livediorama/blob/ecfdf0e984feac826b316287ebc505f9704d428a/docs/fidelity/ledger.md)). 기존 부분점수나 과거 점수를 새 전체 점수로 바꾸지 않았습니다.
- 시도/막힘: 사진 기반 버스/철도 도장·라벨 [PR #26](https://github.com/dokdo2013/livediorama/pull/26), relation/건물 및 지하선 분리 [PR #28](https://github.com/dokdo2013/livediorama/pull/28), 공식 평면 기반 데크·베이·차량 lift와 교량 지상화 [PR #63](https://github.com/dokdo2013/livediorama/pull/63). 막힘: [씬 기록](shinjuku-busta.md#approximations)의 고가 진입램프 미구현·예시 점유, 기존 원장 검수의 근접 배율 부족.
- 결함/판정: 데크 근접 미검증, 전체 7 미달 [기존 원장 검수 요약](https://github.com/dokdo2013/livediorama/blob/ecfdf0e984feac826b316287ebc505f9704d428a/docs/fidelity/ledger.md).
