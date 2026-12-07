# Frankfurt Airport: DFS control tower, runway and terminal labels

## Status

- Before: 4.5/10 overall (TinySFO=10, `/private/tmp/ldaud/results/frankfurt-airport-review.md`, 2026-12-07). The tower was a squat disc on the Pier A tip, 362 m from the OSM tower; one label covered 07C/25C and 07R/25L (252 m and 266 m off), 07L/25R and Terminal 3 had none.
- After: see "Preview review" below. Scores are image-reader estimates from captures, not a measurement.

## Evidence checked 2026-12-07

1. **Which tower.** OSM around FRA has several towers: the new DFS tower [way 643536706](https://www.openstreetmap.org/way/643536706) (`man_made=tower`, `building:part`, `height=70`, `start_date=2010`, note "neuer Tower, Höhe geschätzt", 15 × 15 m, 174 m²) standing on [way 129836215](https://www.openstreetmap.org/way/129836215) "Kontrollturm (340)" (19 × 92 m base building), the old tower way 1023400630 at Cargo City Süd ("alter Tower, benutzt zur Flugfeldüberwachung bis 2011"), and two RAMPCO apron towers (nodes 9918050254, 7180097019). The scene uses way 643536706. The old point (8.5628, 50.0442) was 362 m away.
2. **Height.** [German Wikipedia](https://de.wikipedia.org/wiki/Flughafen_Frankfurt_Main): "2009 begann der Bau eines neuen 70 Meter hohen Towers, der im April 2011 fertiggestellt …", "Eine Besonderheit des neuen Towers ist sein wie ein angehängter Container wirkendes Technikgeschoss", "Der alte Tower (Inbetriebnahme 1956) wurde in den Bau integriert". 70 m is used; the OSM height is marked as an estimate.
3. **Form.** Commons category [Frankfurt Airport DFS-tower](https://commons.wikimedia.org/wiki/Category:Frankfurt_Airport_DFS-tower), read by an image model (read-only, empty folder): [Frankfurt Airport Tower 02](https://commons.wikimedia.org/wiki/File:Frankfurt_Airport_Tower_02.jpg), [Frankfurt Airport Tower](https://commons.wikimedia.org/wiki/File:Frankfurt_Airport_Tower.JPG), [Frankfurt Airport Tower (14573348454)](https://commons.wikimedia.org/wiki/File:Frankfurt_Airport_Tower_(14573348454).jpg), [DFS-tower and Lufthansa Technik](https://commons.wikimedia.org/wiki/File:Frankfurt_Airport_DFS-tower_and_Lufthansa_Technik.jpg) and two more. One photo in the parent category (EDDF 7589) shows a different tower and was set aside.
   - A ~6 m raw board-formed concrete shaft with a tall blue "DFS Deutsche Flugsicherung" banner.
   - An open galvanised switchback stair off the short-overhang end.
   - The "container": a white-panelled technical box 28.5 × 12 × 6.3 m, off-centre (7.5 m / 15 m overhangs), carried by a V of two flat light-grey struts.
   - A rectangular glazed pavilion on the box roof, a concrete drum, a balcony with a blue LED edge, and a 12-sided dark cab leaning out ~15°.
   - Orientation: the box's long axis follows the base building (110° from east). Which end and face point at the apron is inferred from the photos, not surveyed.

## What changed

- `tower` and the `fra-tower` label: OSM way 643536706 centroid (8.5580596, 50.0453469), 70 m.
- `tools/models/fra.py` → `public/models/landmark-fra-tower.ldm` (1,978 triangles, 59 KB), `AIRPORT_TOWERS["frankfurt-airport"]` with the cab glow at 65.5 m. The drawn mesh with antennas measured 72.4 m, so the tower is scaled uniformly to 70 m (shaft 5.8 m, the photo estimate). The base building stays the mapped OSM footprint.
- Runway labels: one per runway on its centre line (`runwayLandmarks: "fra-rwy-"`), 07L/25R included, ≤ 1 m off.
- Terminal labels on footprint interiors: T1 on Pier B (74 m clear), T2 on Pier D/E, new Terminal 3 label (122 m clear).
- Stands: 47 → 48. The old tower point on the Pier A tip took one flank stand; on the OSM site the tower takes none. `tests/airport-stands-density.test.ts` floor 48, no-loss check for CDG, FRA and JFK.

## Render vs photo rounds (Blender workbench renders, image reader, read-only)

1. Round 1: 6/10. Dark colours (partly the render transform), stair turned 90°, a single round strut instead of a V, banner on the wrong face, pavilion overhang hanging down.
2. Round 2: 7/10. Box underside at 0.73 H, box depth 0.10 H, box 4.8× the shaft, strut angle and banner band all match. Remaining: stair face/orientation (fixed after round 2: off the short-overhang end, flights parallel to the banner, columns added), banner colour, cab roof fascia.

## Preview review

PR #50 preview (head 5a39814), wide / tower close-up (`at=8.5580596,50.0453469,2.0`) / night, read by an image model against the before captures and the photos (read-only, empty folder).

- Scores (TinySFO=10): overall 6.5 (same reviewer's before 6.0), tower placement 8 (before 3: a drum on the Pier A tip; now at the Lufthansa Technik hangar with the fuel tanks to the south-west, as in the photos), tower likeness 5 (before 2), labels 7.5 (before 5), terrain/water 6, night 6.5.
- Uncertain: the tower may touch the hangar's east gable; OSM puts the shaft 13 m from Flugzeughalle 5, which is how it stands in the photos.
- Found and fixed in the same PR: no lit cab at night (shared `lit` cab glass now on).
- Not changed: at diorama scale the container box, V strut and banner read weakly, so the model passes for a generic round-cab tower from some angles. Dense green taxiway centre-line lamps come from main, not this PR.
- Night recheck after the fix (head 2dd7430): cab glow and a lit band on the shaft visible, label clean; tower-area night 5/10 (thin, low contrast against the hangar roof). Shaft-to-hangar contact still uncertain.

## Remaining gaps

- No stair landing detail or lattice platform on the cab roof; the old 1956 tower inside the base building is not modelled.
- Forest, apron colours, closed-polygon bridges and the Lufthansa livery are outside this change.


## Attempts audit (2026-12-07)

- 전체 after: 6.5 ([PR #50 검수](frankfurt-airport.md#preview-review)). 기존 부분점수나 과거 점수를 새 전체 점수로 바꾸지 않았습니다.
- 시도/막힘: OSM 위치/라벨 복구, Blender DFS 관제탑 교체 [PR #50](https://github.com/dokdo2013/livediorama/pull/50), 공용 스탠드/관제탑 충돌 차단 [PR #31](https://github.com/dokdo2013/livediorama/pull/31), 도장 [PR #23](https://github.com/dokdo2013/livediorama/pull/23), 야간 벽/창 [PR #73](https://github.com/dokdo2013/livediorama/pull/73). 막힘: [검수](frankfurt-airport.md#preview-review)의 작은 컨테이너·V지지대/현수막·격납고 접촉 미확인, 후속 전체 재검수 없음.
- 결함/판정: 격납고 접촉 미확인 [검수](frankfurt-airport.md#preview-review), 전체 7 미달.
