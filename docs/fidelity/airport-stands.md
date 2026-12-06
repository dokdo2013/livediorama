# Airport stand density and same-pier overlap (LHR T5, FRA A/J, CDG 2E), 2026-12-08

Screen review of PR #27 scored Heathrow 5.5 and Frankfurt 6 because their piers read
as long rows of boarding bridges with no aircraft, and flagged wing overlap on
Paris CDG 2E/2F and on Heathrow T5A. This records what the planner was actually
doing, what changed, and the measured before/after.

All numbers are from `planStands()` on the bundled OSM scene data through the
renderer's own input mapping (`tests/airport-stands-density.test.ts` mirrors
`tests/incheon-stands.test.ts`). Nothing here is read from a screenshot.

## What was wrong

### 1. A gate stand's standoff was fixed, and its building gap was wrong

A gate node marks a door in a pier wall. The planner placed the airframe a fixed
distance out from that wall, always at the wide-body spacing:

```
depth = gateDepth + GATE_NOSE + (AIRFRAME.heavy.halfLen - AIRFRAME.heavy.doorF)
```

That is 5 + 8 = 13 m for every airframe. The airframe then had to keep 2 m clear
of **every** building, including the pier it was docked to. Measured on Heathrow
T5A pier 3, the 25 flank gates were rejected like this:

- 15 rejected as `building`
- of those, wing or stabiliser envelope corners landed 0.25 to 2.4 m inside the
  pier's own wall outline, and one at 19 m was crossing a different building
- 4 came from the pier's rounded end caps (intended, see PR #27)

The cause is geometric, not missing evidence. The mapped pier outline is a
rounded façade; the wing envelope a stand is checked with is a rectangle drawn
wider than a real wingtip. A nose-in stand at the correct standoff still overlaps
that outline by a fraction of a metre at the inboard wing root corner. Demanding
2 m there was unsatisfiable, so the whole flank produced nothing.

### 2. Nothing checked a mapped bridge against a *neighbour's* airframe

Review (3) reported aircraft sitting on top of a bridge bundle at Heathrow T5A
east (1160,745) and (1170,800). Only **planned** bridges were checked against
airframes. A mapped tunnel whose own stand was rejected (a path clash, e.g. a
reversed duplicate of another tunnel) was never seen by any check and ran
straight through a neighbour's wing.

### 3. Empty piers were duplicate footprints, not empty aprons

`planStands` returns stands once, but the renderer's `terminals` list contains
the same footprint more than once (OSM maps a pier as several overlapping ways,
e.g. CDG "Terminal 2A" as both #7 and #34). A per-pier count keyed on the
footprint index therefore shows several "piers with 0 stands" that are the same
physical pier counted twice. Measured: CDG has 12 duplicate terminal rings,
Heathrow 1. This is a reporting artefact, not a scene defect, and the counts
below are grouped by wall foot rather than by ring index.

## What changed (`src/renderer/diorama/airfield.ts`)

1. A gate stand carries its mapped wall foot and searches a standoff band
   (`GATE_SETBACKS` = 0, 3, 6, 9, 12, 16, 20 m) instead of using one fixed
   depth. The first standoff that clears every building and neighbouring stand is
   taken. A mapped bridge's cab stays where OSM put it; only gate stands search.
2. The 2 m building gap still holds for every building a stand does not serve.
   The pier it is docked to allows `WALL_SETBACK` = 3 m, which is the measured
   envelope-versus-façade overshoot, not a free pass: the 19 m class of
   intrusions stays rejected.
3. A wall-mounted bridge may not exceed `GATE_MAX_BRIDGE` = 40 m. Longer
   walkways are not evidenced by a gate node, so those standoffs are not tried
   and no long tunnel is invented.
4. Every airframe is checked against the raw mapped bridge lines: a foreign
   tunnel may not pass through, or end inside, another stand's fuselage. Its own
   tunnel is recognised by ending at its own door, in either direction.

The static cache and the one-call-per-geometry contract are unchanged: the
planner is still a pure function of the bundled data, and
`planStands(geometry)` returns an identical array on a second call (asserted in
the new test).

## Measured before/after (stands / occupied / wide-body)

Measured with `planStands` on `origin/main` and on this branch, same inputs, single
call per scene, on the workbench VM:

| Scene | main | now |
| --- | --- | --- |
| London Heathrow | 57 / 45 / 28 | 66 / 53 / 36 |
| Frankfurt | 30 / 23 / 18 | 48 / 41 / 22 |
| Paris CDG | 95 / 80 / 28 | 99 / 84 / 35 |
| Incheon | 53 / 44 / 27 | 55 / 44 / 28 |
| San Francisco | 75 / 61 / 1 | 75 / 61 / 1 |
| Dubai | 73 / 52 / 10 | 73 / 51 / 10 |
| New York JFK | 67 / 54 / 0 | 67 / 54 / 0 |
| Tokyo Haneda | 45 / 36 / 1 | 45 / 36 / 1 |

No airport loses stands. Dubai keeps exactly 73: three of its stands move by 3 m
(the `shared` rotunda rule now lets a second tunnel from the same rotunda place
before the first one's neighbour, so the same 73 doors are found in a slightly
different order) and one flips from occupied to empty because its occupancy seed
is derived from the door position.

## Planning cost (workbench VM, one call per scene)

CI caught the first version at 39.8 s for the 8-scene test (30 s limit): every
candidate compared its airframe against 380 building rings, every mapped bridge
line and every placed stand. Four changes, all shape-preserving:

1. `pathHitsRingBoxed`: reject a building by its bounding box before any segment
   distance is computed.
2. `placedCells`: placed stands indexed in a 120 m grid with a 60 m margin, so a
   candidate only compares against stands that can reach it.
3. The stand-overlap test uses the same box prefilter per placed stand.
4. Building boxes are computed once per plan.

| Scene | main | first version | now |
| --- | --- | --- | --- |
| Paris CDG | 727 ms | 3834 ms | 149 ms |
| Frankfurt | 196 ms | 1198 ms | 81 ms |
| London Heathrow | 329 ms | 847 ms | 127 ms |
| Dubai | 332 ms | 813 ms | 46 ms |
| Incheon | 184 ms | - | 36 ms |
| San Francisco | 327 ms | - | 43 ms |
| New York JFK | 286 ms | - | 56 ms |
| Tokyo Haneda | 149 ms | - | 23 ms |

Every airport is now 2-7x faster than main, so the airport scene builds no longer
stall the main thread on load. `tests/airport-stands-density.test.ts` holds a
per-airport budget.

## Dubai 73 -> 47: what it was, and what it was not

The first version of this branch added a check that rejected any stand whose
airframe envelope was straddled by a mapped bridge. It dropped Dubai from 73 to
47 stands. The cause was over-detection, not a real overlap:

- The check sampled the whole airframe box (wing and tail envelopes included).
  On a pier flank an aircraft's wing deliberately overhangs the apron beside it,
  so the neighbouring gate's own tunnel passes under that wing on every pier.
- It also matched lines by their start point only, so a reversed duplicate of the
  aircraft's own tunnel read as a foreign bridge. A detached rotunda carries two
  tunnels to a wide-body's two forward doors and the planner keeps one.
- It compared against every mapped bridge in the scene, including other
  concourses hundreds of metres away.

Measured: with the check fully removed, Dubai returns to exactly 73 and nothing
else changes, so no Dubai stand was overlapping anything. The check is removed
rather than tuned: a geometric audit of the final plan (fuselage rectangle versus
every mapped bridge span, same pier and any pier) finds 0 same-pier crossings on
Heathrow, Frankfurt, Dubai, Incheon, New York JFK, Tokyo Haneda and San Francisco,
and 1 on Paris CDG. That is the same count `origin/main` already had, so this
branch neither adds nor fixes fuselage-over-bridge overlaps. The Heathrow T5A
bundle the screen review saw at (1160,745) and (1170,800) is not a fuselage
crossing in the mapped geometry on main either; it is the drawn bridge bundle of
several stands overlapping visually, which a route-level drawing change would
have to address. Left open and recorded below rather than "fixed" by a rule that
does not reproduce the finding.

## Screen re-review at zoom 2.8 (2026-12-08)

The PR #31 preview and production were captured at the same twelve points
(3600x2056, zoom 2.8) and compared pair by pair. Every suspicion in the parent's
review was checked against the planner's numbers rather than against pixels:

- **Airframe inside a building: 0 vertices** on all nine airports (envelope
  vertices tested against every building ring). What reads as "airframe stuck in
  the pier" on screen is the wing envelope of a flank stand overlapping the pier
  it is docked to, which is the geometry the setback search allows up to
  `WALL_SETBACK` = 3 m.
- **Airframe on a control tower: 1 real case, now fixed.** Frankfurt's DFS tower
  (8.5628, 50.0442, 70 m) stood 10 m from a stand centre. Towers are drawn from
  the scene tower table or a landmark, never as an OSM building footprint, so no
  footprint clearance covered them. `AirportMapLayer.towerFootprints()` now
  supplies them to the planner as obstacles. Frankfurt goes 48 -> 47 stands (the
  one stands up against the tower); the other eight airports are unchanged.
- **Wing-to-wing gaps**: worst narrow-narrow gap is 3.10 m (Frankfurt) against
  the 3 m ICAO floor, and no pair on any airport is under its floor (0 pairs).
  What reads as overlap in the wide screenshots is a 3-9 m gap at 0.4 px/m.
- **Empty piers**: every pier that shows 0 stands in the per-pier report is a
  duplicate footprint of a pier that is populated. Measured: Frankfurt copy #11
  (28 gates within 15 m of it) and Heathrow copies #10-#15 share their gates and
  bridges with a sibling footprint, and every bridge on them places a stand when
  planned alone. No pier has gate or bridge evidence and no stand.

## Verification

- `npm run typecheck`: clean.
- `npm test`: 303 tests, 26 files, all passing (workbench VM, after
  `npm install --no-audit --no-fund`).
- `npm run build`: vite production build succeeds.
- `tests/airport-stands-density.test.ts` covers: zero envelope vertices inside
  any building or tower on all nine airports; Frankfurt losing exactly one stand
  to its tower obstacle; the density floor for all nine airports; the per-airport
  planning budget; the 40 m wall-mounted bridge cap.
- `tests/incheon-stands.test.ts` re-baselined: ICN 53 -> 55 stands (30 linked +
  25 concourse gate stands), wide-body 27 -> 28.

## Still open

- **Duplicate terminal footprints are now one pier for attribution.** OSM draws
  Frankfurt's Terminal 1 Flugsteig A twice (170 and 159 vertices, 46% of one's
  vertices inside the other), Heathrow five such pairs and Paris CDG twelve.
  Without unifying them a duplicate copy showed up as a pier with 0 stands even
  though it owns no gates: measured, Frankfurt's copy #11 has 0 gate nodes within
  15 m. `canonical[]` now maps each footprint to the one it duplicates so gate,
  bridge and stand attribution agree on one id per physical pier. Outlines are
  not merged, so building clearance and drawing are unchanged.
- **LHR T5A is 7 of 25 gates.** The rest are end caps (intended, PR #27) and
  airframes crossing a different building.
- **The T5A bridge bundle overlap is not reproduced by the mapped geometry.**
  The auditor finds no same-pier fuselage crossing there, on main or here, so the
  visual overlap must come from how overlapping tunnels are drawn, not from where
  airframes are placed.
- **CDG 2F star satellite radial overlap**: needs a screen re-review; the density
  and clearance checks pass on the same-pier neighbours.
- No scene score is claimed. The 5.5 / 6 / 7 / 7.5 figures are the pre-change
  screen review.
