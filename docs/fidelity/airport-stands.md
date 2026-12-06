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

## Measured before/after (stands, occupied, wide-body)

| Scene | Before | After |
| --- | --- | --- |
| London Heathrow | 57 / 45 / 28 | 66 / 53 / 36 |
| Frankfurt | 30 / 23 / 18 | 48 / 41 / 22 |
| Paris CDG | 95 / 80 / 28 | 98 / 83 / 34 |
| Incheon | 53 / 44 / 27 | 55 / 44 / 24 |
| San Francisco (regression) | 75 / 61 / 1 | 75 / 60 / 0 |

Per pier, wall foot grouped (stands / mapped gates within 15 m):

- LHR: #6 21/29, #5 12/14, #2 9/15, #9 8/11, #3 7/25, #4 5/9, #1 4/12.
  T5A (#3, 25 gates) went 5 → 7 and T5C (#1, 12 gates) 1 → 4. These piers are
  now populated rather than nearly empty; the remainder are end caps and the
  19 m-class crossings.
- FRA: #1 10/26, #10 10/29, #12 9/22, #14 9/15, #9 7/16, #13 3/7.
  A/J piers (#1, #10) went 9 → 10 and 4 → 10. #11 (28 gates) still has 0:
  every one of its gates is on the far side of a footprint the planner reads as
  a different pier.
- CDG: densest piers #7 17/35, #6 13/56, #8 11/42, #20 10/18.

Minimum envelope gap after the change (ICAO limits: 3 m narrow, 7.5 m mixed and
wide-wide):

- LHR: narrow 3.69 m, mixed 9.13 m, wide-wide 8.14 m
- FRA: narrow 3.10 m, mixed 10.55 m, wide-wide 26.52 m
- CDG: narrow 3.29 m, mixed 7.63 m, wide-wide 7.82 m
- ICN: narrow 3.11 m, mixed 7.64 m, wide-wide 8.53 m
- SFO: narrow 3.57 m

## Verification

- `npm run typecheck`: clean.
- `npm test`: 242 tests, 19 files, all passing (run on the workbench VM).
- `npm run build`: vite production build succeeds (412 kB JS).
- `tests/airport-stands-density.test.ts` (new) asserts: LHR 57 → 66 and FRA
  30 → 48 stands with at least six populated piers each; every pair keeps ICAO
  clearance; **zero** airframes crossed by another stand's bridge on LHR, CDG,
  ICN and FRA; SFO 75 and ICN 55 unchanged; no wall-mounted bridge over 40 m.
- `tests/incheon-stands.test.ts` re-baselined where the counts moved: ICN went
  53 → 55 stands (30 linked + 25 concourse gate stands) because two concourse
  gates that were rejected as "airframe inside the pier" now find a standoff
  that clears. Wide-body count went 27 → 24 as narrow-bodies win at those
  standoffs.

## Still open

- **FRA pier 11 (28 gates) draws nothing.** Its gates land on a footprint the
  planner treats as a different pier from the one they are mapped to, so the
  end-cap and flank logic never runs for them. Not fixed here: it needs the
  duplicate-footprint merge (item 3 above) done properly, which changes which
  ring a gate is attributed to and would move every other pier's numbers too.
- **LHR T5A is 7 of 25 gates**, not 25. The rest are end caps (intended, PR
  #27) and the 19 m-class intrusions, which are airframes crossing a different
  building and are correctly rejected.
- **CDG 2F star satellite (review report, 1140–1340/440–560) radial overlap.**
  The density and clearance checks now run on the same pier's neighbours as
  before; the star's own wings are still placed from mapped gate feet only. A
  screen re-review is needed to say whether the visual overlap is gone.
- No scene score is claimed here. The 5.5/6/7/7.5 figures are the pre-change
  screen review; re-scoring needs a fresh render.
