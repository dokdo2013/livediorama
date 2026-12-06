# Maritime scenes: land, water and tunnels

Scope: the shared harbour renderer (`HarborMapLayer`) and the OSM compilers
`scripts/fetch_maritime_scene.py` (Singapore, LA/Long Beach, Panama, Hamburg,
Sydney, Hong Kong) and `scripts/fetch_rotterdam_osm.py`.

## Defects (pre-fix review 2026-12-07, production `d713e0a`)

- **No land in canal scenes.** `landPolygons` were only built when
  `waterMode == "coastline_south"`. Panama, Hamburg, Sydney and Hong Kong had 0 land
  polygons, so the sea backdrop showed through as "land". Review scores for land/water
  against Esri imagery: 1-2/10.
- **LA inner harbour painted as land.** The coastline was correct, but a large OSM
  `landuse=industrial` area spans the harbour water, and the renderer painted landuse
  on top of the sea. 560 of 1,658 open-sea samples sat under it (Main Channel, Fish
  Harbor, Pier 400 slips).
- **Tunnels drawn on the water.** The Overpass queries had no `tunnel` filter. Affected
  examples: Sydney Harbour Tunnel and Metro, the Hong Kong crossings (Cross-Harbour,
  Western Harbour, Airport Railway, Tsuen Wan Line, Central–Wan Chai Bypass), the
  Rotterdam Maastunnel, Willemsspoortunnel and Erasmuslijn, and Hamburg's Elbtunnel (A7).
- **Islands inside water relations were water.** Multipolygon inner rings were ignored.

## What changed

`scripts/maritime_land.py` (pure functions, unit tested in `scripts/test_maritime_land.py`):

- **Coastline to land.** OSM coastlines have land on the left
  ([wiki](https://wiki.openstreetmap.org/wiki/Tag:natural%3Dcoastline)). Ways are
  stitched by node id with their direction kept, then clipped to a box 25% larger than
  the scene bbox, so panning to the edge does not show bare sea. Each clipped run is
  closed counter-clockwise along the box edge to the next run, which gives the land
  rings. Closed counter-clockwise rings are islands. A box with no coastline uses the
  scene default: land for `canal_waterways`, sea for `coastline_south`.
- **Water areas.** `natural=water` and `waterway=riverbank|dock|canal` ways and
  multipolygon relations are clipped to the same box. Relation inner rings are kept as
  `holes`, so islands stay land. A way that already belongs to a relation is not drawn
  twice. Covered water and `tunnel=culvert` water are dropped.
- **Underground.** A way is dropped when it has `tunnel=*` (except `no` and
  `building_passage`) or `location=underground|underwater`. `layer<0` on its own is
  ambiguous in OSM. It can mean an immersed-tunnel approach, a road under an overpass,
  or an open cutting. Those ways are dropped only where a vertex or segment midpoint
  falls on water, and are kept on land.
- **Query.** All `landuse` values are now fetched. Before, only 7 values were fetched,
  so Hamburg, Panama and LA had lost kinds that the tile fallback used to include.
  Overpass now tries overpass-api.de, overpass.kumi.systems and maps.mail.ru twice each,
  then falls back to OSM API tiles. `--cache=DIR` stores the raw answer and
  `--map-only` leaves `sample-replay.json` untouched.

Renderer (`src/renderer/map-layer.ts`), minimal:

- Water polygons draw their `holes` with the even-odd rule. `isLand` honours holes too.
- Landuse is clipped to the union of the land polygons, so harbour-spanning port or
  industrial areas no longer cover the sea. Land rings are rewound to one orientation,
  so a single nonzero clip path is their union. All of this is drawn into the static
  cache as before.
- Crane code is untouched.

`OsmPolygon.holes` was added to `src/types/diorama.ts`.

## Before → after counts

Layer counts in `public/scenes/<id>/data/map-osm.json`:

| scene | land | water | landuse | piers | roads | bridges | rails | buildings | cranes | seamarks |
|---|---|---|---|---|---|---|---|---|---|---|
| singapore-strait | 11→22 | 143→224 | 291→291 | 168→168 | 2667→2382 | 134→117 | 119→22 | 280→280 | 130→130 | 22→22 |
| port-of-los-angeles | 5→9 | 15→29 | 63→82 | 369→369 | 793→729 | 78→75 | 430→430 | 280→280 | 58→58 | 138→138 |
| panama-canal | 0→1 | 106→66 | 65→65 | 22→22 | 30→30 | 10→10 | 37→35 | 265→265 | 6→6 | 79→78 |
| hamburg-port | 0→1 | 284→306 | 383→383 | 285→292 | 968→958 | 112→112 | 1199→817 | 280→280 | 78→78 | 933→964 |
| sydney-harbour | 0→1 | 142→189 | 284→284 | 447→447 | 559→509 | 106→106 | 257→155 | 280→280 | 19→19 | 962→962 |
| hong-kong-port | 0→25 | 72→178 | 202→202 | 69→69 | 4219→4153 | 633→633 | 395→148 | 280→280 | 2→2 | 209→223 |
| rotterdam-port | 1→1 | 134→132 | 369→369 | 306→306 | 579→563 | 18→18 | 153→120 | 237→237 | 16→16 | 554→554 |

Where the drops come from:

- **Rails.** The drops are `tunnel=yes` subway and rail plus, in Hamburg, the
  `disused`, `abandoned`, `razed`, `platform` and `proposed` ways that only the old
  tile-based run contained. Hamburg `rail` went 784→785.
  - Hong Kong: Kowloon and Island-line MTR.
  - Singapore: 95 underground MRT ways.
  - Sydney: City Circle, Metro, and the Pyrmont light-rail tunnel.
  - Rotterdam: Willemsspoortunnel and metro.
- **Roads.** The drops are tunnels such as the Western Distributor and Cahill
  underpasses, Central Kowloon Bypass, Central–Wan Chai Bypass and the Maastunnel.
- **Water polygon count.** The count changes because relations are now drawn once with
  holes, instead of once per member way, and because rings are clipped to the box.
- **Singapore bridges.** All 117 bridge-tagged ways in today's OSM answer are in the
  bridge layer. The old file was built from an older snapshot.
- **Buildings and cranes.** These are unchanged, at the 280 cap. Cranes are a separate
  work item.
- **Rotterdam.** The committed file keeps the previous landuse, buildings, piers, cranes
  and seamarks. Only roads, railways, bridges and water were replaced from the rebuilt
  output. Today's `fetch_rotterdam_osm.py` query fetches a narrower building set
  (127 vs 237), so a full re-run would have dropped buildings. That query was left
  unchanged.

## Verification

- `tests/maritime-land.test.ts`
  - 35 hand-picked land/water points over 7 scenes, each checked against Esri imagery.
    All pass after the fix. 12 were wrong before: every land point in Panama, Hamburg,
    Sydney and Hong Kong.
  - 12 OSM tunnel probes (Hamburg 1, Sydney 2, Hong Kong 6, Rotterdam 3). Each probe
    is the midpoint of a `tunnel=yes` segment, with at least 60 m of water around it.
    The test requires no road or railway within 25 m. Before the fix the nearest line
    was 0-5 m away. After the fix it is 79 m or more.
  - Fixture: `tests/fixtures/maritime-surface-probes.json`.
- `scripts/test_maritime_land.py` covers stitching, clipping, coastline closure (north
  coast, channel cut into land, strait, island, no-coast default), relation holes,
  underground and `layer<0` rules, and an end-to-end `build_map_layers` run on a
  synthetic Overpass answer.
- Image review: Claude Read compared the Esri satellite image with a mask painted in
  renderer order. Land/water scores before → after, in this order: Panama 1→8,
  Hamburg 2→8, Sydney 1→9, Hong Kong 1→9, Singapore 8.5→9, Rotterdam 8→8, LA 3→8
  (Main Channel, West Basin and the Pier 300 slip are water again).
  No red or purple line crosses open water after the fix in any scene. The review did
  not find a land/water regression.

## Known limits

- Coastlines and water polygons are only as precise as OSM, simplified with
  Douglas-Peucker at about 4-5 m. Remaining mismatches from the review:
  - Panama: Balboa terminal drainage strip, Cocolí river line, lock walls inside lake
    polygons.
  - Hong Kong: Central ferry pier fingers, Hung Hom seawall.
  - Sydney: a few bay heads 20-30 px too long.
  - Singapore: Sentosa Cove canal and golf ponds wider than the imagery.
  - Hamburg: Spreehafen strip unclear.
- Untagged short rail or road bridges (LA Cerritos Channel lift bridge, Hamburg
  harbour rail) still draw as ground lines over narrow water.
- Locks are still water polygons. Lock walls, gates and mule tracks need a dedicated
  model.
- Ships placed on land, stack yards over water and terminal labels are separate work
  items. This change only fixes the ground under them.
