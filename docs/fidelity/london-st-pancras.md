# London St Pancras & King's Cross: landmark fidelity

Scene `london-st-pancras`. Before this change the three station buildings were generic OSM
extrusions (beige boxes with teal walls), the shed hid every Eurostar under an opaque lid, and the
Regent's Canal was missing apart from two basins. Review score before: 6/10 (PR28 preview review,
`/private/tmp/r28c-review/out.txt`, not a measurement of this change).

## Landmark models (tools/models/london_stp.py)

Built with `blender -b -P tools/models/build_all.py -- london_stp`. Footprints are the OSM outlines
of the committed scene map, projected by `python3 tools/models/footprint.py london-st-pancras
"<name>" --axis-deg <bearing>` (origin = mean of the unique outline vertices, +X = bearing, +Y = left
of +X). The renderer places each mesh with the same numbers (`src/renderer/diorama/urban-landmarks.ts`),
and `tests/urban-landmarks.test.ts` checks anchor, axis, ground contact, size and that the mesh stays
inside its outline.

### landmark-ldn-stp-shed: Barlow train shed and the 2007 extension

- Outline: OSM "St Pancras International Station" (building=train_station, height=30.5), 446.9 x
  123.9 m along bearing 335 (the track direction).
- Sources: Wikipedia, "St Pancras railway station", read 2026-12-07,
  https://en.wikipedia.org/wiki/St_Pancras_railway_station
  - shed 689 ft (210 m) long, 240 ft (73.2 m) wide, 100 ft (30.5 m) high at the apex above the tracks;
  - span wall to wall 245 ft 6 in (74.83 m), a rib every 29 ft 4 in (8.94 m), a 24-rib roof;
  - the shed floor is elevated about 5 m above the street (undercroft);
  - the 2007 extension north of the shed is a new flat-roofed shed for the 300 m+ Eurostar trains.
- Placement: the Barlow shed occupies x = -152 to +58 m (210 m) from the hotel end; the OSM platform
  layer puts platforms 5 to 10 under it, which fixes the span between y = -57 and +16.2 m (73.2 m).
  Everything north of x = +58 m is the flat-roofed extension (platforms 1 to 4 and 11 to 13).
- Roof section: a two-centred pointed arch, springing at deck level (5 m) and rising 30.5 m. The
  centre offset (12 m past the centre line) is chosen so the gentle point at the apex shows; it is
  not a measured profile.
- Glazing: slate low on each side and a narrow slate ridge, glass (`clear` slot, alpha 0.34) over
  the middle of each slope, about 60 % of the arc. No published glazed share was found; this is a
  photo estimate.
- Ribs: 24 at 8.94 m centres, painted sky blue as in photographs of the restored roof.
- Extension: flat roof at 17 m (photo estimate) in alternating opaque framing and glazed strips of
  18 m (estimate). Low brick range (14 m, estimate) on the Midland Road side inside the same outline.
- 1,213 triangles, 36 KB.

### landmark-ldn-midland-grand: St Pancras Renaissance Hotel (former Midland Grand Hotel)

- Outline: OSM "St Pancras Renaissance London Hotel" (no height tag), same axis as the shed. The
  long leg along y is the Euston Road front; the clock tower stands at its east end.
- Source: Wikipedia, "St Pancras Renaissance London Hotel", read 2026-12-07,
  https://en.wikipedia.org/wiki/St_Pancras_Renaissance_London_Hotel : clock tower 76 m (249 ft);
  four floors below roof level; 1993 re-roofing in Westmorland green slate (station article).
- Estimates: eaves 24 m, ridge 33 m, west tower 58 m, spirelets along the front, window rhythm one
  bay per 4.2 m on two bands, dormers every second bay. Colours: Nottingham red brick, stone bands,
  green-grey slate.
- The slate roof is lofted on the outline with notches shorter than 6 m dropped, so the ridge ring
  does not fold over itself at the light-well returns.
- 1,988 triangles, 58.7 KB.

### landmark-ldn-kings-cross: King's Cross

- Outline: OSM "London King's Cross Railway Station" (building=train_station, levels 2), bearing 2.
- Source: Wikipedia, "London King's Cross railway station", read 2026-12-07,
  https://en.wikipedia.org/wiki/London_King%27s_Cross_railway_station
  - two great arched train sheds with a brick south front reflecting the arches;
  - 112 ft (34 m) clock tower;
  - 2012 semi-circular western departures concourse: radius 54 m, more than 2,000 triangular roof
    panels, half of them glass; white steel grid roof (Arup).
- Vault spans come from the OSM platform layer: platforms 0 to 4 under the eastern vault
  (y = -84 to -52 m), 5 to 8 under the western vault (y = -50 to -18 m). Vault crown 22 m, springing
  9 m, south front 21 m: estimates.
- Western concourse: the mapped outer arc of the outline fits a circle of radius about 69.6 m about
  (-28, 3.5); the published 54 m is the roof structure, the mapped outline also takes in the
  perimeter. The roof is a checkered diagrid of solid white and glass cells with both diagonal rib
  families, rising from 7 m at the edge to 19 m at the funnel column (heights estimated).
- 1,620 triangles, 48 KB.

### Model review

Orthographic renders of the three meshes (`/private/tmp/ldn-lm-render`) were read by an image model.
Findings fixed: Midland Grand roof faces folding through each other at small notches (roof now on a
simplified ring), King's Cross clock tower too small and the front too thin (8 m tower, 6 m deep
front with piers), the diagrid reading as a pinwheel (now both diagonal families), the funnel column
poking through the roof. Two findings came from the preview camera's 100 m clip distance and were
not model faults.

## Renderer

- `src/renderer/diorama/urban-landmarks.ts`: one record per baked landmark (model, OSM outline name,
  anchor, axis, height, inspector line). The Seoul 284 mesh moved onto the same path.
  `UrbanMapLayer` draws the mesh in the outline's back-to-front slot and hides every mapped volume
  whose centre lies inside a replaced outline (King's Cross shops and roof parts), decided once.
- `clear` slot kind (`src/renderer/models/sprites.ts`): the sprite bake draws opaque slots first,
  then the clear glazing blended on top without depth writes, so the baked sprite keeps partial alpha
  where only glass covers the ground. Trains under the shed roof show through it; their chips are no
  longer dropped as hidden (`seeThrough`).
- Landmark labels inside a replaced outline sit above the mesh height so they do not cover the
  facade or the clock tower.
- Over-track halls are painted in the roofs pass after the trains. A baked landmark nearer the viewer
  than an adjoining hall is repainted after it, so the hotel is not covered by the shed.

## Regent's Canal

The canal area is mapped only as multipolygon relation 3297055 (natural=water, water=canal, outer
way 140635072); the canal itself is not a closed way, so the urban compiler, which read water ways
only, dropped it. `scripts/osm_urban_geometry.py` now reads water multipolygons (outer ring clipped
to the scene bbox, inner rings as holes) and `scripts/patch_scene_water.py london-st-pancras 3297055`
added it to the committed map without recompiling the other layers. Source:
https://www.openstreetmap.org/relation/3297055 (API read 2026-12-07).

## Remaining gaps

- Heights other than the published figures above are estimates; the hotel's west tower in
  particular has no published height.
- The hotel facade is one brick prism with window slabs: no gables, no Gothic arch heads.
- The Barlow roof profile and its glazed share are photo estimates.
- The gasholder frames north of the canal are not modelled (OSM maps the Gasholder Apartments as
  buildings only).


## Attempts audit (2026-12-07)

- 전체 after: 미검수 (#70 이후 전체 after 없음) ([PR #70](https://github.com/dokdo2013/livediorama/pull/70)). 기존 부분점수나 과거 점수를 새 전체 점수로 바꾸지 않았습니다.
- 시도/막힘: 사진 기반 도장 [PR #26](https://github.com/dokdo2013/livediorama/pull/26), OSM relation·지하선 분리 [PR #28](https://github.com/dokdo2013/livediorama/pull/28), Blender 셰드/호텔/킹스크로스·투명 지붕 공용 렌더러·운하 [PR #70](https://github.com/dokdo2013/livediorama/pull/70). 막힘: [씬 기록](london-st-pancras.md)의 이전 전체 6, 모델 검수 이후 전체 after 검수 없음.
- 결함/판정: Blender 모델 검수만 있음, 전체 씬 결함 없음은 미확인.

## 호텔 박공 (2026-12-07, #141)

검수는 미들랜드 호텔을 "낮은 벽돌 띠"로 읽었고 그것이 씬 전체 점수를 가장 끌어내리는 항목이었다. 근접 확대(줌 4.5)로 확인하니 **모델은 정확히 있었다**: 고딕 범위·망사르 지붕·첨탑·76 m 시계탑이 다 있고 근접 7/10. 문제는 개요에서 정면이 거리 높이에서만 읽힌다는 것이다.

내용 (검수 4회 반복):
1. 첨탑 3개(26 m 간격) → 박공 5개(22 m 간격). 근거: Wikimedia 호텔 정면 사진, 기둥마다 첨탑·그 사이 박공이 이어지는 리듬. 근접 7 → 7.5.
2. 박공을 지붕색(`slate`)으로 만든 첫 시도는 지붕에 묻혀 dormer로 읽혔다 → 벽돌색.
3. 능선·석재 코핑 추가(실물 박공의 Ancaster 석재 테두리).
4. **핵심 원인**: `loft`가 `recalc_face_normals`로 삼각형 노멀을 다시 계산해 위(하늘)를 향했고, 그래서 벽(#7a2e25)보다 밝은 적색(#b5452f)으로 빛을 받았다. 박공을 벽면과 평행한 닫힌 프리즘으로 바꿔 같은 톤이 되게 했다. 7 → 7.5(근접)·7(운영).

- 모델: `landmark-ldn-midland-grand.ldm` 60,068 → 68,828 B, 2280 tris, 122.13 x 152.85 x 76.00 m(높이 불변이라 배치·시계탑 상단 유지).
- 운영 확인: `models/landmark-ldn-midland-grand.ldm` 200 68,828 B, 번들 `assets/index-DtJor6mL.js`.
- **남은 격차**: 동쪽 박공 3개가 slate 스파이어처럼 보임(벽돌면이 더 높아야), 서쪽 탑이 시계탑보다 짧음, shed 지붕과 호텔 지붕 겹침(850-1000, 230-350), 측익/정면 지붕 이음 노치.

### 확인했지만 고치지 않은 것
- 차량 겹침 지적(765-835, 700-750): 5배 확대 크롭에서 버스 1대만 있고 겹침 없음. 검수자 오인.
- 박공에 창이 없다는 지적: 실물 정면 박공도 창이 적고 석재 테두리가 본체라 그대로 둠.
