# Singapore Changi: blueprint → actual shared aviation scene

## Status

- Before: 0/10, no actual render, URL fell back to Busan North Port. After: **pending image review**, not a completed fidelity score.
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
