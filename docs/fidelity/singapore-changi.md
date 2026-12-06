# Singapore Changi: blueprint → actual shared aviation scene

## Status

- Before: 0/10, no actual render, URL fell back to Busan North Port. PR #30 preview review: **6/10** (TinySFO = 10). Follow-up PR #35 preview review: **7/10**, see "Follow-up 2026-12-07" below.
- Real `SceneManifest`, `LiveSceneId`, catalog live entry and OSM bundle now resolve `?scene=singapore-changi`.
- Shared AirportMapLayer, static caches, stand planner and model tower table, no new animation loop.
- Shared `/api/flights?scene=singapore-changi` allowlist + ADS-B relay scene tuple; WSSS weather and optional AeroAPI airport enrichment. Empty sample-flights asset, no invented movements labelled live. Actual live reception awaits preview/production validation.

## Evidence checked 2026-12-07

1. Official [airport map](https://www.changiairport.com/en/at-changi/map.html) and [terminal guides](https://www.changiairport.com/en/at-changi/terminal-guides.html): T1, T2, T3, T4, Jewel. [T2 guide](https://www.changiairport.com/en/at-changi/terminal-guides/terminal-2.html) describes architecture and landscape. The interactive map onboarding/cookie overlay did not yield a calibrated plan, so geometry comes from OSM rather than traced pixels.
2. OSM map API 3×3 bbox tiles (1.308,103.966,1.405,104.048). Compiled by `scripts/fetch_airport_scene.py singapore-changi`, including terminal multipolygons, runways, taxiways, apron rings, 87 bridge paths and 132 gate nodes. 3 Changi runways (02L/20R, 02C/20C, 02R/20L), 815 taxiway ways, 376 building shapes after filtering. Adjacent Changi East airbase runway 03/21 is deliberately excluded; planned T5 shapes and Jewel Basement are not shown as completed above-ground terminals.
3. [OSM way 173010406](https://www.openstreetmap.org/way/173010406), version 11 (2026-11-15): `aeroway=tower`, `service=aircraft_control`, height=78. Footprint-centre approximation 103.9893323,1.3591715. T1 north, T2 southeast, T3 west, T4 farther south; Jewel north of the tower. Positions are map-derived, not surveyed.
4. Official [5 things about the control tower](https://nowboarding.changiairport.com/discover-changi/things-about-changi-control-tower.html), 2024-09-09: **81m above mean sea level**, between runway 1 and runway 2; upper three storeys assembled at ground level then lifted. 81m is not silently treated as AGL. Model uses OSM's 78m height, still not an official building-height survey.
5. [Commons tower photograph](https://commons.wikimedia.org/wiki/File:Changi_Airport_control_tower.jpg) examined in browser: slender warm concrete shaft, flared multi-storey head, dark glazed upper cab, pale cap. Blender `tools/models/changi.py` → `landmark-changi-tower.ldm`, 1,380 triangles, ~41KB, 24×24×78m. Widths, ring elevations and colours are photo approximations; no exact architectural restoration claim. No Commons image is redistributed.
6. [Esri World Imagery viewer](https://www.arcgis.com/apps/mapviewer/index.html?layers=10df2279f9684e4a9f6a7f08febac2a9&center=103.989,1.359&level=15) opened as corroborative context, but calibrated satellite measurement was not obtained. Do not cite it as dimensional evidence.
7. Official [airline information](https://www.changiairport.com/en/fly/airline-information.html) index checked. Singapore Airlines / Scoot dedicated `sin` profile and SIA/TGW identity mapping, navy/gold and yellow/black stylised fin cues in GPU and Canvas paths. Profile is a hub identity mix, **not measured traffic shares or real gate/terminal allocation**. Exact logos, actual terminal airline allocation and current livery photography remain unverified, so labels do not assert them.

## Validation

- Workbench `hana-4019f872-0df0-4f41-a053-42b649fb6903`: TypeScript strict check, 293/293 Vitest tests, production Vite build and Python 17/17 passed.
- Common ring normalization / stand regression includes Changi: 43 valid plans with open bridges, 43 with closed rings enabled, 87 bridge geometries. No alternate planner.
- New tests: manifest/URL resolution, catalog status, live allowlists, empty replay, coordinate ordering, landmarks, dedicated profile/identification and LDM physical dimensions. CI is still required after parent integration.
- Local OSM requests hit 429; workbench network completed all tiles. Optional raw tile cache prevents repeated completed downloads on rerun.

## Remaining fidelity gaps

- Jewel still uses OSM massing, not its distinctive glass toroidal dome, lattice or Rain Vortex. T1–T4 roofs/facades use common stylisation; no measured heights beyond source tags.
- Three runways are geographic features, not a claim that all are simultaneously open for civil operations. T5/airbase planned/construction details deliberately not simulated.
- No preview image score, no day/night visual regression, no browser GPU shader confirmation or live ADS-B response confirmation in this commit-only subtask. Parent must validate preview and deployment before claiming it is live in production.
- Landmark labels and apron fleet distribution need actual screenshot inspection. 43 stand plans do not establish every gate's physical accuracy.


## Follow-up 2026-12-07 (fix/changi-followup)

Review of PR #30 preview (6/10) listed Jewel massing, tower scale, bridges/stands, labels, night lighting and the "4-runway" log. Evidence and changes:

1. **Jewel dome.** [OSM way 744520551](https://www.openstreetmap.org/way/744520551): `height=37`, `roof:shape=dome`, `roof:height=27`, `roof:material=glass`, `roof:colour=#516272`; footprint PCA 204 × 152 m, long axis 26.2° south of east, area 24,600 m². [Wikipedia, Jewel Changi Airport](https://en.wikipedia.org/wiki/Jewel_Changi_Airport): toroidal glass-and-steel roof of 9,000+ panes spanning 200 × 150 m, sloped oculus as the mouth of the 40 m Rain Vortex; "at night, the glowing dome is visible from surrounding areas". [OSM way 720156415](https://www.openstreetmap.org/way/720156415) (HSBC Rain Vortex pool, ~22 m across) puts the oculus 11.7 m off the footprint centroid. Blender `tools/models/changi.py` → `public/models/landmark-changi-jewel.ldm` (2,012 triangles, 59.5 KB, within the 65 KB landmark budget): 10 m wall + 27 m dome rolling over to a 37 m crown near the rim, roof dishing into an off-centre oculus with a glowing water column, diagrid lattice of two 16-rib spiral families, concrete plinth. Profile curve, oculus radius and rib count are approximations, not a survey. Drawn through the shared airport landmark table (`extra`, static block cache, one baked sprite per heading/zoom bucket); the OSM block is no longer extruded but keeps its footprint for the ground shadow, stand obstacles and picking. At night the dome glass uses the lit-interior shader path and a warm ground halo.
2. **Control tower scale.** [OSM way 173010406](https://www.openstreetmap.org/way/173010406) v11 still `height=78` (its building:parts reach 81 m with `roof:shape=dome`, consistent with the official 81 m AMSL figure). Kept 78 m. The tower goes through the same `drawTowerModel` path as SFO/ICN (sprite metres × zoom, height × sin(tilt)); a test now checks every airport model's baked height equals its table height. On the PR #30 tower capture the tower measures ~128 px against ~50 px for Jewel's 37 m wall (ratio 2.6 incl. cap), i.e. no half-scale bug; the review's ~85 px estimate compared the shaft to Jewel's whole silhouette.
3. **Stands and bridges (data side, shared planner untouched).**
   - Duplicate outline: unnamed [way 744653030](https://www.openstreetmap.org/way/744653030) (`aeroway=terminal`, layer 3, level 1) lies 99.9% inside T1 [way 26561741](https://www.openstreetmap.org/way/26561741). It was extruded twice and offered to the planner as a second terminal. Excluded via `excludeWayIds`.
   - Closed rings: none in Changi data (87 open jet_bridge ways).
   - Over-long bridges: 8 mapped jet_bridge ways exceed 60 m (A1 68 m, A2 73 m, A14 61 m, A15 71 m, A16 63 m, ways 173011342 61 m, 173011345 69 m, 547383912 93 m, the last at T4 tagged `highway=footway` with four segments). Planned bridge length p90 at the other mapped airports is 21–53 m (LHR max 38, HND 46, JFK 50, CDG 49 m). Without calibrated imagery these cannot be told apart from fixed walkways plus a bridge, so they are omitted (`maxJetBridgeM: 60`) rather than drawn as 60–93 m tubes. Their gates get no invented stand.
   - Taxiway intrusion: the renderer now drops a planned stand whose airframe envelope comes within 3 m of a mapped taxiway centre line (Changi C26 at the T1 north pier end; 1 SFO and 2 FRA stands also), as a bounding-box filtered pass after `planStands`; `planStands` itself and its runtime are unchanged.
   - Result: 87 → 79 bridges, 43 → 38 stands, longest drawn bridge 55 m, nearest airframe-to-taxiway 3 m+. The two "wing overlap" pairs in the review are 46–48 m apart and pass the planner's footprint clearance; they stay.
4. **T3 piers.** OSM T3 is one `building:part` outline ([way 173010413](https://www.openstreetmap.org/way/173010413)) with two small bumps on the airside face and no separate pier geometry; no A/B pier shape is invented.
5. **Labels.** Terminal labels moved to the pole of inaccessibility of each OSM outline (≥85 m inside every wall). Tower label shortened to "Changi Control Tower" (height in the callout). Labels that would land on a large baked landmark (Jewel's dome) move to their own foot. Runway labels named exactly `Runway <ref>` follow the view along the centre line, so 02R/20L is named where it is visible. Jewel label sits above the dome (height + 14 m).
6. **Night lighting.** Taxiway lamps (shared, all airports, baked in the static ground layer, sampled once): green centre-line lamps every 30 m, blue edge lamps every 60 m at ±12.5 m, skipped on aprons. Terminal roof lights read warm at night. Jewel dome glows with a ground halo. Tower cab glow and a steady red obstruction lamp (`cabZ`). The "unknown white dot" was the 20C approach-light flasher sitting alone on the extended centre line (confirmed against the night capture: a row of dim dots ending at the flasher on the 02C/20C extension); approach lights now draw steady white barrettes with a soft sequenced flasher.
7. **Log.** "Running 4-runway airfield timetable replay" was a shared string; it no longer names a runway count, and scenes with an empty timetable (Changi) log "Live ADS-B only, no timetable replay".

### Review of PR #35 preview: 7/10

Captures `/private/tmp/sin-fu-{wide,tower,t3,night}.png` (day 0.62 / 2.0 / 1.5, night 0.9), read-only Claude review against TinySFO = 10.

- Fixed: Jewel torus and oculus, Jewel night glow, T1/T3 labels inside their roofs, 02R/20L label, taxiway intrusion, 4-runway log, tower cab light.
- Partly: one long bridge (~85 px in the tower view) and two near-touching wing pairs remain within the planner's clearance; blue edge lamps read, green centre lamps blend with the yellow line; approach lights still read as a row of dots; tower label tail touches the Jewel outline.
- Tower height: the reviewer again read the cab as lower than Jewel's crown. That is perspective (Jewel is 117 m behind the tower, so its far rim rises higher on screen); the model is 78 m and Jewel 37 m on the same scale (test `scales every airport tower model by the same metre rule`).
- Remaining (top 5): fragmented apron polygons with ground gaps; no terminal window or landside street lighting at night; Rain Vortex water column barely visible and diagrid reads irregular; one long bridge, two near wing pairs, one stand without a clear bridge; HUD counter 0 vs parked aircraft, log in KST vs SGT clock, "TIMETABLE LIVE" badge vs live-only log.
