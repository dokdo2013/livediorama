# Maritime scenes: quay cranes

Shared fix for every harbour scene (HarborMapLayer). Before this change every OpenStreetMap
`man_made=crane` became the same red ship-to-shore (STS) crane, so Sydney's building-site tower
cranes, Rotterdam's museum cranes and Hamburg's historic HafenCity cranes stood as container
cranes, and cranes mapped twice drew through each other.

## What changed

- `scripts/survey_maritime_cranes.py` fetches the scene cranes with their tags from Overpass and
  writes `src/scenes/crane-survey.ts` (one code per crane, plus the outline of crane ways). The
  scene map files keep only a point per crane and are not edited: the renderer matches each map
  point to the survey by position (12 m around the node, or on/inside the way outline, because each
  importer reduces a crane way to a different point).
- `src/renderer/crane-plan.ts` decides what is drawn, once per scene in the constructor:
  - `crane:type=tower_crane | floor-mounted_crane | travel_lift | auto_crane | mobile_crane`,
    boat hoists: not drawn.
  - `historic`, `disused=yes`, `heritage`, museum operator, or a named crane without a type:
    small historic crane (harbour-crane model at 0.8 scale).
  - `crane:type=gantry_crane` or `seamark:crane:category=container`: STS.
  - `crane:type=portal_crane`: STS inside a container terminal, otherwise a small portal
    (level-luffing) harbour crane. Singapore's PSA quay cranes are tagged portal_crane.
  - Untagged: STS only inside a container terminal, or on a quay row (it and at least 3 other
    distinct crane candidates within 450 m on one line, 10 m tolerance). Otherwise not drawn.
  - Scene policy `sts: false` (Sydney Harbour): no STS at all.
  - A crane standing inside a mapped building footprint is not drawn.
  - Merge: the closest pair nearer than the merge radius is fused until none is left
    (STS 25 m, harbour crane 12 m, historic crane 6 m; a small crane inside an STS portal is
    dropped, the STS keeps its mapped position). No new crane positions are invented.
  - Alignment: STS cranes take the normal of the straight row of STS neighbours within 160 m
    (pointing to the side where the neighbours see water) and snap onto that rail line when the
    mapped point is within 8 m of it. A crane whose waterside legs would stand in mapped water
    steps back onto the quay (at most 20 m).
- `src/scenes/crane-terminals.ts`: terminal areas, STS size and paint per operator (below).
- `tools/models/cranes.py` builds three Blender models baked to sprites like the ships:
  `crane-sts-large` (gauge 30.5 m, outreach 68 m past the waterside rail, backreach 22 m, girder
  50 m, apex 80 m), `crane-sts-medium` (outreach 52 m, backreach 16 m, girder 40 m, apex 66 m) and
  `crane-harbour` (portal level-luffing crane, jib reach 25 m). Slots `legs`, `boom`, `frame`,
  `stripe`, `house` take the operator paint. The trolley, hoist rope, spreader, obstruction lights
  and night floodlights stay animated on top of the sprite. Before the models load (or without
  WebGL) the same dimensions are drawn in strokes.

Real-world reference for the proportions: super-post-Panamax STS cranes reach about 60-70 m past
the waterside rail on a 30.48 m (100 ft) gauge, with 45-52 m lift height; the previous drawing
reached 51 m from the rail and stood 44 m high.

## Counts per scene (tests/cranes.test.ts prints them)

| Scene | Before (all drawn as STS) | After |
| --- | --- | --- |
| busan-north-port | 39 | 36 STS (3 untagged rail ways merged into the gantry nodes) |
| busan-new-port | 22 registry extras | 19 STS (3 removed, see below) |
| rotterdam-port | 16 | 0 STS, 2 harbour, 11 historic (3 floor-mounted not drawn) |
| singapore-strait | 130 | 128 STS (2 merged) |
| port-of-los-angeles | 58 | 42 STS, 3 harbour (7 untagged off any row not drawn, 6 merged) |
| panama-canal | 6 | 6 STS |
| hamburg-port | 78 | 46 STS, 9 harbour (Blohm+Voss, Sandtorkai), 9 historic (5 untagged and 1 floor-mounted not drawn, 8 merged) |
| sydney-harbour | 19 | 0 STS, 1 harbour (17 tower/floor-mounted/boat hoist, 1 untagged not drawn) |
| hong-kong-port | 2 | 0 (2 untagged, outside Kwai Tsing, off any row) |

Before the change, cranes closer than 25 m: Hamburg 21 pairs, Los Angeles 14, Rotterdam 9. After:
no STS crane is within 25 m of any other drawn crane in any scene (tested).

## Paint (only where a source backs it; otherwise the theme's default crane red)

| Terminal | Paint | Source |
| --- | --- | --- |
| Busan North, Sinseondae (east row) | red frame, white details | Sinseondae photo 2018 used in the Busan review, BPA terminal pages (https://www.busanpa.com/index.bpa?menuCd=DOM_000000103001003002) |
| Busan North, Gamman / Sin-Gamman (south and diagonal rows) | blue legs and girder, red A-frame with white band | Busan Harbor Bridge terminal photo 2018 used in the Busan review |
| Busan New Port PNIT | white structure, red top | photo set named in the port review (task brief) |
| Busan New Port PNC | white structure, light blue top | photo set named in the port review (task brief) |
| Hamburg HHLA (Burchardkai, Tollerort, Altenwerder) | blue legs and A-frame, orange boom | Wikimedia Commons Port_of_Hamburg (Hamburg review) |
| Hamburg Eurogate | orange | same photo (Hamburg review) |
| Hamburg historic cranes | white | Elbphilharmonie reference photo (Hamburg review) |
| PSA Singapore (Pasir Panjang, Keppel, Brani, Tanjong Pagar) | grey-green legs and A-frame, white boom | Esri satellite crops in the Singapore review |

Terminal areas are simplified convex hulls of OSM terminal polygons: Burchardkai r15625871,
Tollerort w131265593, Altenwerder r8448069, Eurogate r9203441, Pasir Panjang r15401088, Keppel
w75483216, Brani w428878457, Tanjong Pagar r18007975, Pier 400 r9256990, Pier 300 w666016405,
Evergreen r14285488, Yusen r14285489, China Shipping w667263478, Yang Ming w667288015, TraPac
w667288516, Balboa w330811048, DGT w864163962. OSM has no terminal areas for Busan North (only the
Yeongdo shipyard) and PNIT/PNC, so those are small hand-drawn boxes around each crane row.

## Limits

- Liveries are per terminal, from the review photos; individual cranes of mixed fleets (the green
  crane in the Busan bridge photo, the white/grey far group in the Sinseondae photo, LA's
  white-teal and white-light-blue terminals) are not reproduced. The Busan North split between
  Sinseondae and Gamman is by row, not verified crane by crane.
- Busan New Port: the three registry points labelled "DGT west quay" stood on PNIT's west face, a
  tug berth with no STS in the satellite image, and were removed. DGT's real quay cranes have no
  surveyed positions and are not drawn. HJNC, HPNT and BNCT keep the default paint.
- Hong Kong Kwai Tsing and LA Everport/YTI have no OSM crane points, so they stay empty; no
  crane is invented.
- Singapore: the Keppel north quay cranes the review saw missing on the satellite image are still
  drawn (OSM keeps them, no dated source for their removal).
- Hamburg: a few `gantry_crane` areas inside terminals (e.g. 9.9148,53.5395 at Burchardkai,
  9.9508,53.5329 at Tollerort) may be rail or yard gantries; they are drawn as STS because OSM tags
  them as gantry cranes. Altenwerder's crane rows are drawn where OSM maps them.
- Water tests use the map's water polygons. Scenes without land polygons (Hamburg, Panama,
  Sydney, Hong Kong) only know water polygons, so the step-back from water is weaker there.
- The survey must be refreshed (`python3 scripts/survey_maritime_cranes.py`) when the scene maps
  are re-fetched with new crane points; unmatched map points are treated as untagged.
