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

## Limits

- This patch is data plumbing and massing, not a landmark model. Tokyo Station is now a real
  footprint with its domes as roof volumes, but the neo-baroque facade, the Zurich HB hall roof and
  the St Pancras shed are still generic extrusions. Those need per-scene baked models, as Culture
  Station Seoul 284 has.
- Courtyard holes are cut in the roof cap only, not in the wall pass: a wall segment of an inner ring
  is still drawn from the outer ring, which is right for a hollow block but wrong for a colonnade.
- A part is attached by its centroid. A part whose centroid sits in a courtyard but whose walls
  belong to the shell stays free-standing.
- Overage: the bundles grew (new-york-gct 189 → 729 KB, zurich-hb 284 → 663 KB) because a real city
  has thousands of buildings. Static-layer baking is unchanged; the extra massing is baked once per
  camera signature.
- No preview deployment, no after-capture and no image review in this change, so no score is claimed.
  `docs/fidelity/ledger.md` was not touched by this branch.
- Sample timetables were regenerated with the scenes (same code path, same seeds); their vehicle
  counts are unchanged (tokyo 12, shinjuku 8 buses, zurich 11, New York 10, London 10).
