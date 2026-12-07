# Hamburg port: Köhlbrandbrücke, Elbphilharmonie, yard lanes

Changes for the 2026-12-07 after1 review (3.5/10; yard review 4/10): the Köhlbrand Bridge was a flat
road, the Elbphilharmonie a low beige box, and the generated yards read as one block without lanes.

## Köhlbrandbrücke

Sources:
- [de.wikipedia Köhlbrandbrücke](https://de.wikipedia.org/wiki/K%C3%B6hlbrandbr%C3%BCcke) (citing Boué/Höhne,
  *Der Stromüberbau der Köhlbrandbrücke*, Stahlbau 44 (1975)): river section 97.5 + 325 + 97.5 m, steel
  pylons on 37 m reinforced-concrete piers reaching **135 m above mean high water**, clearance **53 m**,
  3.52 m single-cell steel box with a 17.2 m deck, **88 stays** in fans. Navigation clearance 55.3 m at
  LAT / 51 m at MHW (same article).
- OSM: bridge outline [way 536703976](https://www.openstreetmap.org/way/536703976) (`man_made=bridge`),
  straight carriageways [way 26037500](https://www.openstreetmap.org/way/26037500) and
  [way 101506668](https://www.openstreetmap.org/way/101506668), Köhlbrand water from the scene map.
- Photo: Wikimedia Commons [Category:Köhlbrandbrücke](https://commons.wikimedia.org/wiki/Category:K%C3%B6hlbrandbr%C3%BCcke)
  (review reference `ref-Köhlbrand_Bridge.jpg`). Reading: blue steel (#3F73B5 lit, #2C5A92 shade),
  legs leave the pier top close together, spread past the deck edges and join into one spike at
  roughly 70-75 % of the height above the deck (a diamond with a spike); one flat beam on the pier,
  none above the deck; pale grey concrete piers (#A8A396); dark grey deck (#5A5E63); pale fan stays.
- Esri World Imagery z19 (2026-12-07): both pylon footings on the banks, the computed pylon points
  are 6-13 m (P1) and about 4 m (P2) from the footings read on the imagery; end-to-pylon distances
  read as about 95 m (published 97.5 m).

Placement (`HAMBURG_PORT_SCENE.bridgeSpan`): the 520 m section is laid on the straight carriageway
axis 9.93489,53.52230 → 9.94407,53.52106, centred so the 325 m main span covers the mapped water
(104-390 m along the axis) with both pylons about 20 m inland. Deck surface 57 m = 53 m clearance +
3.52 m box + surfacing (estimate). 11 stays per side per plane (88 published / 8).

Model `tools/models/koehlbrand_bridge.py` → `landmark-koehlbrand-bridge-pylon-{lower,upper}.ldm`,
cut at the deck like Busan. Published: 135 m top, 37 m pier. Estimates: leg spread (5.5 m at the
pier, 12.5 m at 58 m), join height 113 m, section sizes, pier footprint 12 x 18 m.
Drawn by the shared cable-stayed path: lower part blitted before the decks, upper part and stays
baked once into the overhead static layer (no per-frame geometry). Night: floodlit steel tone and
the existing pylon glow/obstruction lights.

## Elbphilharmonie

Sources:
- OSM [way 24981342](https://www.openstreetmap.org/way/24981342): footprint, `height=110`,
  `roof:shape=skillion`, `roof:direction=100`, `roof:height=20`, `roof:colour=white`, `old_name=Kaispeicher A`.
- OSM [node 4510933902](https://www.openstreetmap.org/node/4510933902) "Plaza": `height=37`.
- [de.wikipedia Elbphilharmonie](https://de.wikipedia.org/wiki/Elbphilharmonie); photo
  [Category:Elbphilharmonie](https://commons.wikimedia.org/wiki/Category:Elbphilharmonie)
  (`ref-Elbphilharmonie.jpg`). Reading: orange-red brick base (#B4603E sun, #9A4F35 shade) with small
  punched windows and dark recessed slots splitting the long face into 4-5 blocks; a dark recessed
  plaza band; blue-grey glass (#8FA6C0 / #4F6A8C) in a panel grid with light mullions; white roof
  with one dominant peak about 30 % from the western end and smaller peaks stepping down eastward.

Model `tools/models/elbphilharmonie.py` → `landmark-elbphilharmonie.ldm` (4,894 tris). The footprint
is the OSM outline in model axes (origin 9.9840855,53.5413509, +X bearing 101.6°). Brick to 37 m,
plaza band 37-40.5 m, glass to a wave roof: 110 m top (OSM), lowest about 90 m (110 − roof:height 20),
falling eastward (roof:direction 100). Peak positions between those bounds, window rhythm and floor
band spacing are estimates. The model replaces the mapped extrusions inside the footprint
(`landmarkBuildings`), keeps the building's back-to-front slot and sun shadow in the static block
layer, and its glass glows at night (glass slot, lit).

## Yards

`src/scenes/maritime-yards.ts`: Burchardkai ASC blocks narrower (24 m) with a 13 m crane-rail lane
between blocks (pitch 37 m) and 46 m transfer aisles; Tollerort and Eurogate straddle fields cut into
20 m fields with 10 m driving lanes and 26 m cross lanes, 130 m long. Bearings unchanged (Burchardkai
35°, Eurogate 35° at right angles to the 124-125° quays; Altenwerder 89° at right angles to the N-S
quay). Bays: 2199 → 1920. The lane widths are a rendering pattern read from the same Esri crops, not a
surveyed stack plan.

## Not done here

Speicherstadt brick colours, Landungsbrücken dome building, HADAG ferries, ship-on-land cases
(BERLIN EXPRESS, ELBE BARGE 14), Eurogate crane classification and label collisions are outside this
change. (Speicherstadt and the ship-on-land / overlap cases: see the next section.)

## Ships on land and on each other; Speicherstadt (2026-12-07)

### Small craft drawn over the quay and their neighbours

Cause, measured on the live feed of 2026-12-07 13:26 (`tests/fixtures/live-ais/hamburg-port-4.json`,
220 ships): the berth solver already keeps every *true* hull clear of land and 15 m apart (the
existing live-AIS tests pass), but the renderer drew every hull at least 10 px long. At the house
view (0.21 px/m on a 1600 x 1000 canvas) an 18 m HADAG launch is 3.8 px, so it was drawn 2.6 times
its size (48 m long, 10 m wide). The Landungsbrücken pontoons, the HafenCity / Sandtorhafen boats
and the tug berths hold 15-30 m craft a few metres apart, so the enlarged sprites piled onto each
other and onto the pontoon and quay edges. Without a limit, more than 10 drawn hulls overlap or
touch land in that snapshot (test `hamburg-port-4: without the limit ...`).

Fix (`drawScaleLimits` in `src/renderer/berth-solver.ts`, used by `app-controller.limitDrawScale`
and `VesselRenderer`): a hull is enlarged only as far as the drawn rectangle stays clear of the
drawn land and keeps the same 15 m of clear water (SHIP_GAP) from every other drawn hull as the
solver keeps between true hulls; larger ships choose first. A boat with no room is drawn
nearer its real size. Recomputed when the poses change or the zoom crosses a 25 % step, using the
lower zoom of the step. Tests: every recorded live snapshot of every port, at the house view,
has no enlarged hull on land or on another hull (`small craft drawn at the house view ...`).

### Speicherstadt

`fetch_maritime_scene.py` keeps the 280 largest buildings of the whole port; 3 of the district's
92 mapped blocks survived, so the warehouse district was a near-empty plot.
`scripts/patch_hamburg_speicherstadt.py` adds every building whose centre lies in the Speicherstadt
part of the UNESCO site ([relation 5341494](https://www.openstreetmap.org/relation/5341494), outer
[way 358797462](https://www.openstreetmap.org/way/358797462)) and replaces the 3: 92 blocks with
their OSM height and levels (63 carry both).

Colours:
- OSM tags on the 92: `building:material=brick` on 66, `roof:material=copper` on 33, `roof:colour=grey`
  or metal / tar-paper roofs on most of the rest.
- Photos (Wikimedia Commons [Category:Speicherstadt](https://commons.wikimedia.org/wiki/Category:Speicherstadt)):
  [Weltkulturerbe Speicherstadt Hamburg.jpg](https://commons.wikimedia.org/wiki/File:Weltkulturerbe_Speicherstadt_Hamburg.jpg)
  sunlit brick median #CB8963 (brick with pale mortar);
  [HH-20110315-02-Speicherstadt-cor.jpg](https://commons.wikimedia.org/wiki/File:HH-20110315-02-Speicherstadt-cor.jpg)
  shaded brick #947677; [2010-09-16-Speicherstadt-Hamburg.jpg](https://commons.wikimedia.org/wiki/File:2010-09-16-Speicherstadt-Hamburg.jpg)
  shaded brick #755D53 and copper roof #95A89E. Patches were picked by a separate image review and
  checked again crop by crop; crops that showed sky or compression noise were discarded.
- Used: walls `#A9654A` (between the sunlit and shaded readings, mortar left out; the wall faces are
  then shaded 0.86 x 0.92-1.08 by orientation), copper roofs `#8FA89A`, other roofs `#5E646B`
  (estimate: no clean grey-roof patch in the photos). Dimmed at dusk and night like the regional
  roof tints. Roofs are drawn flat; the gables and turrets are not modelled.


## Attempts audit (2026-12-07)

- 전체 after: 5.0 ([기존 PR 검수 요약 원장](https://github.com/dokdo2013/livediorama/blob/ecfdf0e984feac826b316287ebc505f9704d428a/docs/fidelity/ledger.md)). 기존 부분점수나 과거 점수를 새 전체 점수로 바꾸지 않았습니다.
- 시도/막힘: OSM 육지/수면 [PR #22](https://github.com/dokdo2013/livediorama/pull/22), 크레인 분류 [PR #24](https://github.com/dokdo2013/livediorama/pull/24), 선박 충돌 [PR #36](https://github.com/dokdo2013/livediorama/pull/36), 야드 [PR #39](https://github.com/dokdo2013/livediorama/pull/39), Blender 교량/엘프필하모니·야드 통로 [PR #68](https://github.com/dokdo2013/livediorama/pull/68), 이름표 높이 [PR #74](https://github.com/dokdo2013/livediorama/pull/74). 막힘: [Not done](hamburg-port.md#not-done-here)의 선박 육지 위·크레인 분류·슈파이허슈타트 색; #74 후 전체 재검수 없음.
- 결함/판정: 선박 육지 위/겹침이 [기존 원장 검수](https://github.com/dokdo2013/livediorama/blob/ecfdf0e984feac826b316287ebc505f9704d428a/docs/fidelity/ledger.md)에 남음. 7 미달.
