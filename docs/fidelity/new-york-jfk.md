# New York JFK: control tower, runway and terminal labels, Jamaica Bay

## Status

- Before: 4.5/10 overall, terrain/water 2/10 (TinySFO=10, `/private/tmp/ldaud/results/new-york-jfk-review.md`, 2026-12-07). The tower stood in the central road loop 604 m from the OSM node, the "13R/31L & 13L/31R" label sat 773 m and 1,272 m from those runways, and Jamaica Bay was missing.
- After: see "Preview review" below. Scores are image-reader estimates from captures, not a measurement.

## Evidence checked 2026-12-07

1. **Position.** [OSM node 5561856349](https://www.openstreetmap.org/node/5561856349): `aeroway=tower`, `name=JFK Control Tower`, `operator=Federal Aviation Administration`, `height=98.4504`, `ele=103.022`. Its base building is [way 284907735](https://www.openstreetmap.org/way/284907735), tagged `man_made=tower` and NYC `height=84.9` without `building=*`, so the airport fetch never picked it up.
2. **Height.** [English Wikipedia](https://en.wikipedia.org/wiki/John_F._Kennedy_International_Airport): "The air traffic control tower, designed by Pei Cobb Freed & Partners and constructed on the ramp-side of Terminal 4, began full FAA operations in October 1994. An Airport Surface Detection Equipment (ASDE) radar unit sits atop the tower. At the time of its completion, the JFK tower, at 320 feet (98 m), was the world's tallest control tower". 98 m to the radome top; antennas stay below it.
3. **Form.** Commons category [John F. Kennedy International Airport, Air Traffic Control Tower](https://commons.wikimedia.org/wiki/Category:John_F._Kennedy_International_Airport,_Air_Traffic_Control_Tower), read by an image model (read-only, empty folder): [JFK Airport Tower 02](https://commons.wikimedia.org/wiki/File:JFK_Airport_Tower_02.JPG), [ControlTowerJFK-July2012-01](https://commons.wikimedia.org/wiki/File:ControlTowerJFK-July2012-01.JPG), [At New York City 2024 154](https://commons.wikimedia.org/wiki/File:At_New_York_City_2024_154.jpg), [JFK Airport Tower and Terminal](https://commons.wikimedia.org/wiki/File:JFK_Airport_Tower_and_Terminal.jpg), [JFK Control Tower](https://commons.wikimedia.org/wiki/File:JFK_Control_Tower.jpg) and two more.
   - Pale precast 13 m square shaft with chamfered corners.
   - A single-band glazed D-shaped mid cab on one side (~0.31–0.40 H) with a deep white soffit.
   - At the top, a three-tier outward-leaning glazed "hull" on the same side and a solid box arm on the opposite side with a chamfered, dark-glazed underside; the shaft core shows between them.
   - A small splayed octagonal cab, a light roof fascia, a light drum and a white radome.
   - Orientation: glazed side towards the ramp/airfield, perpendicular to the base building (210° from east). Inferred from the photos, not surveyed.
4. **Jamaica Bay.** OSM `natural=coastline` ways (Overpass, box 25% larger than the scene), stitched by node id with their direction kept. Coastlines keep land on their left ([wiki](https://wiki.openstreetmap.org/wiki/Tag:natural%3Dcoastline)); reversing every chain and closing it along the box with `scripts/maritime_land.py` gives the water rings, and closed islands inside come back as holes. Result: 4 sea polygons (two main bay bodies, ~4.2 km² and ~8.7 km² inside the box), 3 island holes. An image reader checked a plot against the bay, Grassy Bay and the Thurston Basin: land and water the right way round, no water on the airfield.

## What changed

- `tower` and the `jfk-tower` label: OSM node 5561856349, 98 m.
- `tools/models/jfk.py` → `public/models/landmark-jfk-tower.ldm` (1,407 triangles, 42 KB), `AIRPORT_TOWERS["new-york-jfk"]` with the cab glow at 92 m.
- Base building way 284907735 added to the bundle as a 14 m footprint ("JFK Tower base building", photo estimate), so it draws and blocks stands.
- Runway labels: one per runway on its centre line (`runwayLandmarks: "jfk-rwy-"`), ≤ 1 m off. Terminal labels on footprint interiors (T4, T1, T5) plus a new Terminal 8 label.
- Water: `seaFromCoastline` in `fetch_airport_scene.py`; the committed bundle was refreshed with `scripts/refresh_airport_landmarks.py new-york-jfk --coast=<overpass json>`. The renderer fills water with holes by the even-odd rule in the static ground layer (drawn once, no per-frame geometry).
- Stands: 67 before and after.

## Render vs photo rounds (Blender workbench renders, image reader, read-only)

1. Round 1: 6/10. Squashed top cab, the bowl covered the whole shaft top, dark soffits, mid cab ringing the shaft.
2. Round 2: 7/10. Shaft, bowl, box and mid cab read correctly; spans within ~10%. Remaining: shaft and soffits too dark, radome too small, mid cab too high, box glazing. Fixed after round 2: radome on a drum (~6 m), mid cab lowered 4 m with a deep white soffit, box glass band on the end face and underside, lighter shaft/soffits.

## Preview review

PR #50 preview (head 5a39814), wide / tower close-up (`at=-73.7813011,40.642514,2.0`) / night, read by an image model against the before captures and the photos (read-only, empty folder).

- Scores (TinySFO=10): overall 7.5 (same reviewer's before 6.5), tower likeness 5.5 (before 3), tower placement 8.5 (before 4: in the road loop; now beside the T4 headhouse), labels 7 (before 5), terrain/water 7.5 (before 4.5: no bay), night 7.
- Water: bay, inlets and marsh islands read right; long straight water edges at the frame bottom are the 25% clip box (uncertain), the 04L blast pad meets the water with no bank.
- Found and fixed in the same PR: no tower light at night (the generic beacon is only for scenes without a model; the shared `lit` cab glass, cab glow and red lamp now carry it).
- Not changed: the asymmetric hull/box head reads as stacked discs from the default angle; live flight tags (RPA5779, N2027J) collide with runway labels, which is the shared tag/label resolver; the base block follows OSM way 284907735, about 30 degrees off the T4 grid.
- Night recheck after the fix (head 2dd7430): the clearest of the three, cab glow and lit shaft, base pad and shadow; tower-area night 7/10. A parked aircraft overlaps the cab in screen space from this angle (no ground overlap).

## Remaining gaps

- The ASDE radar is shown as a radome; the box arm and hull plan are simplified.
- Marsh islands outside the closed coastline rings stay land-coloured; Bergen Basin lies mostly west of the scene box.
- Liveries (Delta/JetBlue/American), apron colour and widebody mix are outside this change.
