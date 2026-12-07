# Rail / transit OSM input: multipolygon relations, building:part, underground separation

Scope: `scripts/fetch_urban_scene.py` (zurich-hb, new-york-gct, shinjuku-busta,
london-st-pancras), `scripts/fetch_tokyo_station_osm.py`, `scripts/fetch_seoul_express_bus_osm.py`,
the shared `scripts/osm_urban_geometry.py`, and the renderer pieces they feed
(`src/renderer/urban-map-layer.ts`).

## The two defects

1. Every urban extractor read `way` elements only and used `way/or` tags directly. A building whose
   tags live on a multipolygon relation lost its footprint entirely: Tokyo Station Marunouchi
   (relation/4856156), the Marunouchi wings and domes (4856155/4856161/4856154), Shin Marunouchi
   Building (3816171), GranTokyo North Tower (3818454), Zurich HB (5708936), the Landesmuseum
   (4281153, plus 7565 and 405794), Lumine EST Shinjuku (16502754), St Pancras site (1710448) and
   the Honam terminal tower (19611740). `building:part` volumes were dropped as well, so the OSM
   set backs, crowns and domes never reached the renderer, and buildings were cut at 340 per scene
   (ordered by size), which is where several of the missing halls went.
   The Seoul express bus terminal was worse: `amenity=bus_station` was classified as a flat apron
   before the `building` tag was looked at, so way/309352819 (9 floors, h51) and way/356127040
   became ground paint.
2. `layer<0`, `level<0` or `tunnel=yes` platforms and station polygons were written into the
   surface layers, so underground platforms and underground station boxes were painted over the
   mapped roads, buildings and trains (Grand Central, Zurich HB, Tokyo, London). The night pass then
   lit windows on those flat underground lids.

## What changed

- `scripts/osm_urban_geometry.py` (new) holds the shared pieces: tile fetching with the OSM API as
  the primary source and four Overpass mirrors as fallback (per-tile retry, 2×2 subdivision for
  over-dense tiles, `429` backoff), per-relation recovery through `/relation/{id}/full`, multipolygon
  assembly (`outer`/`inner` stitching, reversed members, member tag inheritance with the relation's
  own tags winning), `building:part` extraction, underground tests and tag helpers.
- Assembly never invents geometry: a member way outside the fetch, a missing node, an unclosed ring
  or a degenerate ring raises `RingError` and the relation is reported in `compile.rejectedRelations`
  instead of being silently closed. This keeps the Seoul Station rule (PR #13) for every scene.
- `building:part` volumes are separate massing volumes with their own `height`/`building:levels`.
  Nothing is summed into the parent height. `building=roof` and `building:part=roof` (Tokyo domes,
  Seoul platform roofs, parking decks) are flagged `canopy` and drawn as a translucent thin roof.
- A shell whose footprint is ≥85 % covered by its own parts is flagged `shellOfParts`: it stays in
  the bundle (its OSM relation is the building's identity) but is not extruded twice, so the setback
  and crown are not hidden by a second flat box.
- No building cap. Buildings are ordered near-to-far from the scene centre, relations first, so a
  future budget would trim the outskirts rather than the station.
- `amenity=bus_station` with a `building` tag is a building (`busStation: true`); the apron under it
  stays an apron when nothing else claimed it. The platform roof way/356129682 is a `canopy`.
- Underground platforms go to a new `layers.undergroundPlatforms` list (`underground: true`,
  `layer`), and an underground station relation (Grand Central 11171793 is
  `layer=-2` + `location=underground`) is counted in `compile.undergroundBuildingsSkipped` instead of
  becoming a flat lid over the map. Roads and buildings with `layer<0`/`tunnel=yes` are skipped.
- Each bundle now carries `compile`: source, building count, part count, relation building count,
  shells replaced, underground counts, rejected relations with reasons, and the relation inventory.

Renderer (`src/renderer/urban-map-layer.ts`):

- Multipolygon courtyards (`holes`) are cut out of the roof cap by winding the inner rings the other
  way, so the hole renders under the default nonzero fill rule.
- `building:part` volumes are attached to the smallest extruded shell containing them
  (`attachBuildingParts`) and drawn immediately after it; parts of a shell replaced by parts sort by
  depth on their own. Unparented parts stay free-standing buildings (nothing is dropped).
- Canopies draw with translucent walls and roof, no night window bands and no roof clutter, so the
  platforms and trains under a platform roof stay readable.
- The invented 160 m "city grid" is gone (test updated): the ground is the land tone plus the mapped
  roads, which removes a fake street grid the map never had.

## Scenes regenerated (2026-12-07, OSM API primary, mirrors as fallback)

Buildings before → after / relation buildings now in the bundle / parts / rejected:

- tokyo-station: 341 → 2127 buildings, 99 relation buildings, 38 parts, 0 rejected.
- shinjuku-busta: 340 → 1501, 106 relation buildings, 86 parts, 1 rejected (relation/16506771, no
  outer ring).
- zurich-hb: 340 → 2682, 21 relation buildings, 57 parts, 1 rejected (relation/1479226, member way
  104474401 outside the fetch).
- new-york-gct: 340 → 3074, 8 relation buildings, 1768 parts, 1 underground station box skipped
  (relation/11171793).
- london-st-pancras: 340 → 1364, 21 relation buildings, 95 parts, 0 rejected.
- seoul-express-bus: 453 → 578, 33 relation buildings, 15 parts, 0 rejected.

Underground separation: tokyo 48 platforms and 104 tracks, shinjuku 23 / 163, zurich 1 / 86,
New York 46 / 421, London 18 / 112. New York now has zero surface tracks and zero surface
platforms: everything it maps is underground and only the x-ray layer and the levels view draw it.

Other layers kept: surface track, road, bridge, park, water, apron and stop counts are unchanged
except where an underground feature moved to the underground list (New York platforms 46 → 0
surface) and where the roads of a `tunnel=yes` way stopped being surface paint (zurich 1511 → 1371,
tokyo 492 → 486, london 1176 → 1128). No layer became empty.

## Follow-up after the first visual review (PR28 captures)

The six-scene capture review found four things inside this patch's scope. All four are fixed here:

1. **Underground features glowing through the blocks (GCT).** Grand Central maps its whole throat
   as `layer=-1` + `tunnel=yes`, and every switch node in the box belongs only to those ways. All
   192 signals were therefore below ground but were still drawn as surface LEDs, which read as an
   underground yard shining through the blocks north of the terminal. `surface_signals()` now keeps
   a node only when at least one way using it is at ground level (or no way uses it, the common
   standalone signal). GCT drops to 0 surface signals, Tokyo 109 → 51, Shinjuku 109 → 64, London
   154 → 129; Zurich already had surface main-line signals and stays at 160.
2. **Tube trains on the St Pancras surface approaches.** `fetchLondonTfl` folded Circle,
   Metropolitan, Hammersmith & City and Northern departures into the single `Thameslink` line code.
   The level matcher then had one crowded below-ground corridor, and the overflow pass in
   `ingestLiveTrains` filled whatever track was free, including Eurostar surface tracks. Each Tube
   line now keeps its own line code, the registry gained `subsurface` (Circle, Metropolitan,
   Hammersmith & City) and `northern` levels, and ingestion never places a vehicle across the
   surface/underground boundary: a line whose level is unknown counts as urban rail (below ground).
3. **Tokyo label and badge positions.** The Keiyo train was picked by corridor index, so it sat on
   whatever chain came third and its label landed over the Imperial Palace approach. Underground
   corridors are now matched by OSM line name, the stop point is the train's own platform hall from
   the bundle (京葉1;京葉2 at 139.76506, 35.67768), and `stop_ratio` can take that centre. Keiyo now
   stops at 139.76464, 35.67779 and Sōbu at 139.76548, 35.68185. The platform badges were built
   from `railway=platform` polygons that belong to Yurakucho and Kanda (730 to 1,237 m away), so the
   23 station tracks now get islands from their own `railway=platform_edge` lines: every one of the
   20 refs sits 22 to 123 m from the hall, and the neighbouring stops' polygons stay in the bundle
   untouched.
4. **Water was never drawn.** The Zurich bundle has carried the Limmat and Sihl since before this
   PR (9 polygons), but `UrbanMapLayer` had no water pass at all, so they read as land and bridges
   floated on dry ground. Water polygons are now drawn first on the ground, in `palette.seaShallow`,
   under parks, aprons, tracks and buildings. Tokyo and the Seoul bus terminal have no mapped river
   inside their boxes, so nothing is invented for them. The Han at Seoul Station is outside that
   scene's bundle and remains a separate gap.

Also fixed in the live feed: the Swiss stationboard sometimes reports the operator with the
category repeated in lower case (`SOB-sob IR 35`). `swissOperatorName()` trims the suffix, so the
label reads `SOB IR 35`.

### Static bake cost with a real city

Building counts went from 340 to 1,364 to 3,074 per scene. `tests/rail-urban-bake.test.ts` measures
one full ground + blocks + roofs bake on a 1,280 × 800 viewport:

- new-york-gct: 3,074 buildings, 12.1 ms
- zurich-hb: 2,682 buildings, 9.2 ms
- tokyo-station: 2,127 buildings, 7.6 ms
- london-st-pancras: 1,364 buildings, 4.5 ms

The static cache still bakes once per camera/light signature, so a full rebuild costs a few
milliseconds and the extra city does not add per-frame work. Numbers measured under Node in the
workbench VM, not in a browser and not against production.

### Verification

typecheck, 298 vitest tests (25 files), vite build, 18 python tests and `node --check` on the rail
function all pass in the workbench VM. New coverage:
`tests/rail-underground-separation.test.ts` (surface signals, live-level placement both ways,
Keiyo hall, platform badge distance, water presence, every bundled underground line having a
level), `tests/rail-urban-bake.test.ts` (bake budget) and the new python cases for
`surface_signals`, `strip_polygon`, `platform_edge_polygons` and the building-passage rule.
No preview deployment and no after-capture review in this change, so no visual score is claimed;
the parent thread owns the capture review. `docs/fidelity/ledger.md` was not touched.

## Second review round: the render-order regressions

The preview review of 8c043b9 (captures `/private/tmp/r28c-*.png`, report
`/private/tmp/r28c-review/out.txt`) found four more defects. All are fixed in this branch, and each
one was re-checked with fresh captures (`r28d`, `r28e`, `r28f`, `r28g`) and an image review of the
new frames.

1. **Seoul block numbers flooded the frame.** `drawApartmentNumber` paints an invented hash number on
   every apartment slab. The scene now names those blocks from OSM ("101동", "403동"), so the
   invented number landed on top of the real name and repeated across the frame. A scene whose
   buildings already carry a block name (three or more `^\d+동$`) no longer gets the invented
   numbers, and a named building never gets one. Zurich and the other scenes keep them.
2. **The GCT camera was reported as near-vertical.** This branch does not touch the camera: the diff
   of `src/scenes/registry.ts` against main has no `view`, `tiltDeg`, `defaultZoomScale` or
   `defaultCenter` change, and a same-window capture of production and the preview gives an
   identical content box (2026×1052 vs 3167×1644, height/width 0.519 for both, ratio 1.000). The
   flatter look comes from the real OSM massing filling the frame at the scene's own 45° house view.
   A test pins tilt 45, heading 29, zoomScale 1.48.
3. **Underground trains were painted twice.** The surface pass filtered by the vehicle's own level
   only while a station level was pulled out, so a below-ground train whose line code did not match
   a level regex was drawn in both passes; the label pass had no filter at all. Below ground is now
   the vehicle level OR the scene level registry, for bodies and for chips. With the London Tube
   line codes from the previous commit, the Victoria, Piccadilly and H&C departures also stop
   overflowing onto the Eurostar approaches.
4. **Surface vehicles were painted after every building.** A bus in a terminal bay, or a train under
   a shed, therefore appeared on the roof. `UrbanMapLayer.hiddenByBuildings()` now decides whether a
   building hides a vehicle, and those vehicles are painted in the pass before the building layer.
   The test is the swept prism of the footprint (lifted roof ring plus the quad each edge sweeps
   between ground and roof), not a convex hull: the hull of the L-shaped Seoul terminal covered the
   open notch of the L and hid buses standing in plain sight. A vehicle a building hides also loses
   its label (`labelHiddenByBuildings`), because the chip is painted last and would float over the
   roof that hides the body.

Measured on the live positions in Seoul over a full cycle: 218 of 640 samples stand behind a
building, 422 are in the open, and no bus is hidden for its whole cycle.

Remaining after this round, stated plainly: a bus standing in a bay behind the tall terminal
frontage is correctly hidden, so the bay looks emptier than the HUD count suggests. That is the
honest result of the render order, not a missing vehicle, but showing those bays needs either a
cut-away or a lower terminal frontage, neither of which is in this patch.

## Limits

- This patch is data plumbing and massing, not a landmark model. Tokyo Station is now a real
  footprint with its domes as roof volumes, but the neo-baroque facade, the Zurich HB hall roof and
  the St Pancras shed are still generic extrusions. Those need per-scene baked models, as Culture
  Station Seoul 284 has.
- Courtyard holes are cut in the roof cap only, not in the wall pass: a wall segment of an inner ring
  is still drawn from the outer ring, which is right for a hollow block but wrong for a colonnade.
- A part is attached by its centroid. A part whose centroid sits in a courtyard but whose walls
  belong to the shell stays free-standing.
- Overage: the bundles grew (new-york-gct 189 → 722 KB, zurich-hb 284 → 668 KB) because a real city
  has thousands of buildings. Static-layer baking is unchanged; the extra massing is baked once per
  camera signature, measured at 4.5 to 12 ms per full bake for 1,364 to 3,074 buildings.
- A live departure is placed by line level, not by line geometry: a surface line code lands on a
  surface corridor and an unknown or below-ground code on a below-ground one. That is coarse. It
  cannot tell which of two below-ground corridors a given Tube train uses, so a Victoria train may
  still ride the Piccadilly corridor's track shape.
- The Tokyo platform islands are built from `platform_edge` centrelines as 2.2 m half-width strips,
  which approximates the island shape. Real platform widths and ends are not modelled.
- Water is drawn as a flat `seaShallow` fill; there is no depth gradient, shoreline treatment or
  reflection. Rivers outside a scene's OSM box (the Han at Seoul Station) are still missing.
- No preview deployment, no after-capture and no image review in this change, so no score is claimed.
  `docs/fidelity/ledger.md` was not touched by this branch.
- Sample timetables were regenerated with the scenes (same code path, same seeds); their vehicle
  counts are unchanged (tokyo 12, shinjuku 8 buses, zurich 11, New York 10, London 10).
