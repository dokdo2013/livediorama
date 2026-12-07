# Paris CDG: Tour Sud control tower, runway and terminal labels

## Status

- Before: 4.5/10 overall (TinySFO=10, `/private/tmp/ldaud/results/paris-cdg-review.md`, 2026-12-07). The tower data point was 212 m from Tour Sud, its 75 m label belonged to Tour Centrale, no tower model was visible, and both runway labels named two runways.
- After: see "Preview review" below. Scores are image-reader estimates from captures, not a measurement.

## Evidence checked 2026-12-07

1. **Which tower.** CDG has three ATC towers in OSM: [Tour Sud way 52667314](https://www.openstreetmap.org/way/52667314) (`aeroway=tower`, `tower:type=aircraft_control`, `height=80`, footprint 10.9 × 10.5 m, 92 m²), Tour Centrale way 52667507 (`height=75`, between T1 and T2) and Tour Nord way 52667519 (`height=90`). Tour Sud stands landside of Terminal 2E/2F and controls the south pair (08L/26R, 08R/26L). The scene's old point (2.5712, 49.0046) was 212 m from Tour Sud.
2. **Height.** [French Wikipedia](https://fr.wikipedia.org/wiki/A%C3%A9roport_de_Paris-Charles-de-Gaulle): "La tour sud, haute de 75 m … la tour nord, haute de 92 m … la vigie aire de trafic, haute de 60 m". OSM's `height=80` has no height source (its `source` tag is the 2019 cadastre outline). Photo scale using the OSM shaft width gives about 69–72 m to the saucer top, which fits 75 m with the antennas and not 80 m (an 80 m tower would need a ~12.5 m shaft). The model is 75 m to the antenna tip, saucer top ~71 m.
3. **Form.** Commons photos read by an image model (read-only, empty folder): [Paris Charles de Gaulle Airport Control Tower (2022)](https://commons.wikimedia.org/wiki/File:Paris_Charles_de_Gaulle_Airport_Control_Tower.jpg), [CDG Air traffic Control Tower, August 2022 3](https://commons.wikimedia.org/wiki/File:CDG_Air_traffic_Control_Tower,_August_2022_3.jpg), [Paris-Charles de Gaulle Airport control tower (2017)](https://commons.wikimedia.org/wiki/File:Paris-Charles_de_Gaulle_Airport_control_tower.jpg) and its (1) twin, [Tour de contrôle (juin 2023)](https://commons.wikimedia.org/wiki/File:Tour_de_contr%C3%B4le_-_a%C3%A9roport_Paris-Charles-de-Gaulle_(juin_2023).jpg). Two other photos in the category show Tour Nord and Tour Centrale and were set aside.
   - 16-sided shaft clad in translucent sea-green fritted glass on a uniform aluminium grid (transom every 3.6 m), a lit core stripe on one face, one opaque louvre panel.
   - Two-tier dark-green cab whose glazing flares out like a tulip to ~1.1× the shaft, a pale opaque band above.
   - Open neck: a white domed drum ringed by eight raking Y-struts.
   - A thin off-white saucer about 22 m across (2× the shaft) with a 12° conical soffit and radial panel joints; whip antennas on top.

## What changed

- `tower` and the `cdg-tower` label: OSM way 52667314 centroid (2.5735082, 49.0034516), 75 m. Label "CDG Tour Sud Control Tower (75m)".
- `tools/models/cdg.py` → `public/models/landmark-cdg-tower.ldm` (1,940 triangles, 58 KB), `AIRPORT_TOWERS["paris-cdg"]` with the cab glow at 60 m. Fallback boxes for the loading frame.
- Runway labels: the two pair labels (77 m and 462 m from 09R/27L and 09L/27R) are replaced by one label per runway at the mid-point of its mapped centre line (`runwayLandmarks: "cdg-rwy-"`), ≤ 1 m off.
- Terminal labels on the widest interior point of their OSM footprints: T1 (89 m clear of every wall), 2E on Hall K, a separate 2F label.
- Stands: 99 before and after; the tower stands landside and blocks none.

## Render vs photo rounds (Blender workbench renders, image reader, read-only)

1. Round 1: 6/10. Dark disc, flat plate instead of a saucer, free-standing cab fins, too many dark panels, tiny antennas. (Part of the darkness was the render's AgX transform, switched to Standard for round 2.)
2. Round 2: 7/10. Proportions within ~3% (shaft 10.5 m, disc 1.95× shaft, cab position). Remaining: colours read darker than the photos, strut spread wider than the photos, cab-top frame not light enough.

## Preview review

PR #50 preview (`pr-50.livediorama.pages.dev`, head 5a39814), captures wide / tower close-up (`at=2.5735082,49.0034516,2.0`) / night, read by an image model against the before captures and the photos (read-only, empty folder). Live METAR fog washed out the after captures, so before/after is not like for like.

- Scores (TinySFO=10): overall 7.0 (same reviewer's before 6.5), tower likeness 5, tower placement 7.5 (before 3), labels 6.5 (before 5), terrain/water 7, night 6.5.
- No penetration, floating or orientation defect at the tower; it stands on its own pad between the central road and 2E.
- Found and fixed in the same PR: the tower disappeared at night (no lit cab). The three new towers now use the shared `lit` cab glass with the existing cab glow and red obstruction lamp.
- Not changed: the tower reads as a small dark post with a white puck at the default zoom (models are drawn at true metres, the same rule as SFO/ICN/GRU), tower and 2E/2F labels sit within ~120 px of each other (the shared resolver keeps them apart), runway labels follow the centre line towards the view centre by design (shared logic, so on screen they can land near a threshold).
- Outside this PR: aircraft overlap at the 2F piers, unlabelled 2A-2D, L, M, 2G and T3.
- Night recheck after the fix (head 2dd7430, `theme=night` tower close-up): the cab shows as a glowing disc with a halo, label clean above it; tower-area night 6/10. The red lamp is 1-2 px at that zoom and was not confirmed.

## Remaining gaps

- Saucer profile and strut spread are simplified; the annex at the foot is not confirmed by the photos.
- Terminal roofs, apron colours, T2 aircraft and Air France livery are outside this change (see the 2026-12-07 baseline review).
