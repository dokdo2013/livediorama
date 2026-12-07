# Busan New Port fidelity notes

## Quay cranes (2026-12-07)

OpenStreetMap has no crane nodes at Busan New Port, so the ship-to-shore cranes come from imagery,
not from guesses or berth counts.

- Source: Esri World Imagery export (`World_Imagery/MapServer/export`, EPSG:4326, 0.5 m/px), 13 crops of
  800 x 500 m along the North Container Terminal quay (lat 35.0785, lon 128.7865 to 128.829), the
  South Container Terminal quay (128.794 to 128.828 on its 79 deg line) and the DGT quay. The imagery
  date is not published per tile; several crops show mosaic seams between two dates.
- Each crop carried a 100 px pixel ruler. An image-reading pass (Claude, read-only) listed the crane
  body centres on the rail (not the yard RTG/ASC gantries), and the quay edge. Pixels were converted
  to lon/lat from the crop box, duplicates in the overlap between crops (< 22 m along the quay)
  removed, north cranes put on the 35.0780 rail, south cranes on the least-squares rail line
  (78.6 deg).
- Result: 45 north (PNIT, PNC, HJNC), 37 south (BCT, BNCT, HPNT), 3 DGT. Gaps along the rail are
  27-340 m: parked cranes stand 30 m apart in the imagery.
- DGT: only the finished north berth of the N-S quay shows cranes (three); the south of that quay is
  caisson and reclamation work in the imagery, so nothing is drawn there.
- Paint from the same crops: blue with white machinery houses at BNCT (128.8066-128.8197), orange
  east of 128.8197 (HPNT). Other terminals keep the liveries they had (PNIT, PNC) or the theme colour.

## Terrain

`public/scenes/busan-new-port/data/terrain.webp` is the baked Copernicus GLO-30 relief (see
`scripts/bake_terrain.py`): Gadeokdo (Yeondaebong) and the hills behind Ungdong and Songjeong.

## Labels

- DGT label moved from open water (128.7815, 35.075) onto the terminal land (128.765, 35.080).
- The "Feeder Pier" label sat on open water east of the Gadeok bridge with no land within 400 m and no
  source for the pier's position: removed rather than moved to a guessed place.


## Attempts audit (2026-12-07)

- 전체 after: 4.5 (후속 작업 전 운영 재검수) ([PR #61](https://github.com/dokdo2013/livediorama/pull/61)). 기존 부분점수나 과거 점수를 새 전체 점수로 바꾸지 않았습니다.
- 시도/막힘: 공용 크레인 모델/운영사색 [PR #24](https://github.com/dokdo2013/livediorama/pull/24), 공용 선박 배치 [PR #36](https://github.com/dokdo2013/livediorama/pull/36), 야드 생성 [PR #39](https://github.com/dokdo2013/livediorama/pull/39), 위성 판독 크레인·DEM 지형·라벨 [PR #61](https://github.com/dokdo2013/livediorama/pull/61). 막힘: [야드 검수](maritime-yards.md#review-round-4-pr-39-preview-264d552)는 부분점수만, [크레인 조사](busan-new-port.md)의 위성 날짜·일부 도장 미확정, 후속 전체 재검수 없음.
- 결함/판정: 후속 전체 씬 결함 검수 없음. 7 미달.
