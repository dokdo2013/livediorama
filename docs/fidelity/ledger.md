# Scene fidelity ledger

TinySFO = 10. Scores require image-reading review, not pixel statistics. Pending means not audited, not complete.

| Scene | Status | Real-world evidence | Before / after | Changes | Remaining gaps |
| --- | --- | --- | --- | --- | --- |
| busan-north-port | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| busan-new-port | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| seoul-station | in-progress | [Korail station page](https://www.korail.com/ticket/train/stationGuide/station/view?stationSeq=10279273), [OSM relation 7307085](https://www.openstreetmap.org/relation/7307085), [문화역서울284 소개](https://www.seoul284.org/cms/content/view/253), [공간안내](https://www.seoul284.org/space/menu/256), [사적 제284호](https://www.heritage.go.kr/heri/cul/culSelectDetail.do?ccbaCpno=1331102840000), [OSM way 759569673](https://www.openstreetmap.org/way/759569673), [MVRDV Seoullo 7017](https://www.mvrdv.com/projects/208/seoullo-7017-skygarden) | 3.0 / 4.0 after PR #13 (main station 2 -> 5; old station 1.5, night 3.0 before; 284 landmark not yet re-reviewed) | PR #13: modern station recovered from OSM relation 7307085 (3 outer rings, importer reads relations), over-track concourse painted after trains/canopies, teal curtain wall, train labels above roof. This change: photo-derived baked Culture Station Seoul 284 landmark (stone ground floor, red brick, mansard and dormers, central dome and lantern) replacing the generic extrusion | Dome height and diameter unconfirmed; concourse roof plan, facade bays and height (6-level estimate) unreconstructed; Seoullo 7017: deck 16 m / 10.3 m, 645-per-1,024 m round pots (hash layout, not surveyed), ring/edge blue LEDs and 284 roof tone done on feat/fidelity-seoullo but not yet preview-reviewed; per-section deck profile and pole lights still missing; Seoul Square facade; label overlaps by Seoullo and east viaduct |
| seoul-express-bus | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| incheon-airport | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| tokyo-station | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| shinjuku-busta | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| singapore-strait | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| dubai-airport | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| rotterdam-port | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| london-heathrow | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| zurich-hb | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| new-york-gct | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| panama-canal | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| port-of-los-angeles | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| san-francisco-airport | in-progress | [SFO official maps](https://www.flysfo.com/maps), [satellite](https://www.google.com/maps/@37.6155,-122.3895,17z/data=!3m1!1e3), [TinySFO](https://tinysfo.com/) | 4.5 / 6.0 provisional (apron 3 / 5; night 6) | Curved bounded taxiway lead-ins, footprint clipping, subtle hatch instead of red boxes, bounded stand pavement to nearby taxilane | Disconnected concrete patches, terminal/garage geometry, aircraft and bridge overlaps, surface texture, liveries, night review |
| tokyo-haneda | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| paris-cdg | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| frankfurt-airport | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| new-york-jfk | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| hamburg-port | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| sydney-harbour | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| hong-kong-port | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| london-st-pancras | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| singapore-changi | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| shanghai-yangshan | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| istanbul-airport | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |
| sao-paulo-gru | pending | Not researched | Not reviewed / not reviewed | None audited | Real-world research, five views, image review, scene-specific detail |

## SFO apron pass, 2026-12-07

- Before image review: Claude read wide + two close views with TinySFO and satellite reference; 4.5/10 overall and 3/10 markings. Night was captured but not scored in this review.
- Before captures: `/private/tmp/sfo-before-wide.png`, `sfo-before-close1.png`, `sfo-before-close2.png`, `sfo-before-night.png`. Reference and report are local review artifacts, not public assets.
- Paint reference: [FAA AC 150/5340-1M](https://www.faa.gov/documentLibrary/media/Advisory_Circular/150-5340-1M.pdf). Vocabulary only, not surveyed SFO stand placement. No invented cross-stand roads.
- Geometry is planned once at construction and reused by the existing static-layer cache. Workbench typecheck, 62 tests and production build pass. PR CI 47684259550 passed. Image-reading review v2: overall 6.5/10, markings 6/10, night 6/10. This is provisional and below completion threshold. Empty stands had paint but no concrete, so their lead-ins left the paved area. All planned stands are now paved. Final review (Claude vision, v3): overall 6.0, markings 5, night 6; red boxes gone, empty stands paved, at most one or two short lead-in tips still touch grass at apron edges.
- Reviewer suspected tower/garage penetration. This is not accepted as a confirmed physical error without checking SFO tower architecture; do not remove a real rooftop tower based on pixels alone.

- v2 review is not a scene completion: floating pad candidates and existing bridge/aircraft overlaps remain. Visual scores are subjective; v1/v2 images were hard to distinguish, so the apparent 5.5→6.5 gain is uncertain. Final all-stands paving review pending.
- v3 review also notes: removing the paired red boxes is a simplification (SFO does have red stand markings in satellite imagery); apron/lane texture and hold-short/boundary markings remain far below TinySFO; night pavement and grass read almost the same colour. Bridge and aircraft overlaps at Intl A west end, T1 east and T3 north piers remain unresolved. Supervisor-suspected tower label position is unverified against SFO architecture and was not changed on a guess.

## SFO ground aircraft follow-up (PR11)

- Confirmed code path: `app-controller` draws `aviationStore.update()` traffic after terminal blocks. Those live/replay positions previously bypassed `planStands`, so a safe static stand did not protect against a second telemetry aircraft crossing its bridge, its parked model or a roof.
- Ground sprites no longer receive the airborne minimum screen-size enlargement. Their drawn model length now matches world metres used in collision checks. Decorative fallback silhouettes were also larger than narrowbody planning dimensions and are now bounded by the planned airframe length.
- A render-only ground-traffic filter checks actual model length/span against all building rings, retained bridges, decorative occupied aircraft and previously accepted ground traffic. Aircraft with unsafe positions are omitted, not snapped to an invented gate; raw telemetry, route/gate context and flight list remain unchanged. Airborne traffic is unchanged. This intentionally does not claim a surveyed gate assignment from noisy ADS-B coordinates.
- T1 west: the earlier planner can suppress bridges due to wrong-side/wing approach, duplicates/crossings, detached terminal endpoints, aircraft/building and aircraft/aircraft collisions. This pass does not restore them without gate-specific survey evidence. Official reference: https://www.flysfo.com/maps ; scene geometry: bundled OSM `public/scenes/san-francisco-airport/data/map-osm.json`. The representative bundled-map fixture retains 75 of 133 open bridge candidates, unchanged by this follow-up; it is not a gate-by-gate completeness claim.
- Workbench typecheck, 91 tests and production build passed. Includes enclosed-roof, edge intersection, bridge penetration, occupied-aircraft collision and clear-taxilane cases. Post-change preview image review remains pending; no fidelity score or all-scenes completion claim.

### PR11 repeated-frame geometry cache

- Precompute immutable building rings and decorative occupied aircraft footprints once in the airport constructor. Cache the ground visibility decision by exact ground id/position/heading/type and loaded per-type model dimensions. New telemetry array identity, route/callsign changes and airborne movement do not trigger sorting, footprint generation or polygon collision checks. Ground movement, membership and model readiness do invalidate the decision; exact coordinates avoid unsafe quantised collision-boundary reuse.
- Cached values are visible ids only. Every frame returns fresh telemetry objects in input order, so labels and live route data do not freeze. The HUD flight count and source store remain the actual telemetry total, including ground aircraft omitted from the map due to unsafe footprints; displayed count is not a count of visible aircraft sprites.
- Workbench typecheck and 95 tests passed, including new-array cache reuse, fresh metadata, model readiness, exact-coordinate and heading invalidation, airborne-only movement, ground removal and unchanged source count tests. This is a repeat-frame cache guarantee, not a measured frame-time claim; moving ground geometry still requires collision recomputation.
