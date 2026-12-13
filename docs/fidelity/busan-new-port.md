# Busan New Port fidelity notes

## Quay cranes (2026-12-07)

OpenStreetMap has no crane nodes at Busan New Port, so the ship-to-shore cranes come from imagery,
not from guesses or berth counts.

- Source: Esri World Imagery export (`World_Imagery/MapServer/export`, EPSG:4326, 0.5 m/px), 13 crops of
  800 x 500 m along the North Container Terminal quay (lat 35.0785, lon 128.7865 to 128.829), the
  South Container Terminal quay (128.794 to 128.828 on its 79 deg line) and the DGT quay. The imagery
  date is not published per tile; several crops show mosaic seams between two dates.
- Each crop carried a 100 px pixel ruler. An image-reading pass (Claude, read-only) listed the crane
  body centres on the rail (not the yard RTG/ASC gantries), and the quay edge. Pixels were converted
  to lon/lat from the crop box, duplicates in the overlap between crops (< 22 m along the quay)
  removed, north cranes put on the 35.0780 rail, south cranes on the least-squares rail line
  (78.6 deg).
- Result: 45 north (PNIT, PNC, HJNC), 37 south (BCT, BNCT, HPNT), 3 DGT. Gaps along the rail are
  27-340 m: parked cranes stand 30 m apart in the imagery.
- DGT: only the finished north berth of the N-S quay shows cranes (three); the south of that quay is
  caisson and reclamation work in the imagery, so nothing is drawn there.
- Paint from the same crops: blue with white machinery houses at BNCT (128.8066-128.8197), orange
  east of 128.8197 (HPNT). Other terminals keep the liveries they had (PNIT, PNC) or the theme colour.

## Terrain

`public/scenes/busan-new-port/data/terrain.webp` is the baked Copernicus GLO-30 relief (see
`scripts/bake_terrain.py`): Gadeokdo (Yeondaebong) and the hills behind Ungdong and Songjeong.

## Labels

- DGT label moved from open water (128.7815, 35.075) onto the terminal land (128.765, 35.080).
- The "Feeder Pier" label sat on open water east of the Gadeok bridge with no land within 400 m and no
  source for the pier's position: removed rather than moved to a guessed place.


## Full-scene review round 1 (2026-12-07, production before this PR)

Captures of <https://diorama24.live/?wx=CLR&lang=en&scene=busan-new-port> at 1600 x 1000 (default
overview day and night, `at=128.808,35.0795,1.05` north quay, `at=128.815,35.0685,1.05` south quay)
and Esri World Imagery exports of the same areas went to a read-only Claude review. Overall **6/10**:
land 6, quay cranes 6, yards 6, terrain 6, buildings 4, vessels 7, labels 7, night 5. Findings and
what was done:

- Overview yards were blank beige slabs and the quays looked craneless: the default overview opened at
  0.083 px/m, below the 0.1 where merged yard blocks and quay cranes are drawn. `defaultZoomScale`
  0.78 -> 1.0 (0.107 px/m on 1600 x 1000; the whole port and northern Gadeokdo still fit).
- Open sea west and south-west of DGT where the imagery shows reclaimed ground: OSM maps it only as
  two `landuse=construction` areas named 매립지 ([w1184916604](https://www.openstreetmap.org/way/1184916604),
  [w1184916605](https://www.openstreetmap.org/way/1184916605)); the coastline still runs along the old
  shore. An Esri crop (128.735-128.800, 35.045-35.100) with the rings overlaid read 80% and 88% filled
  ground behind dikes, so `scripts/patch_busan_new_port_land.py` adds both as land (grey fill).
- A green light stood 367 m inside the DGT yard (128.7678, 35.0776; an old shore light the reclamation
  left inland): sea marks more than 150 m inside the land are dropped (only this one).
- Back land too sparse (buildings 4/10): the compiler kept only footprints of 70 m or more, so 8 of the
  Yongwon/Ungdong apartment blocks survived. The patch adds the OSM buildings of 25 m or more outside
  the container terminals (389, 269 of them apartments), from Overpass; the terminals keep their
  generated yards untouched (bay count unchanged).
- Crane paint for the terminals that had none, from 0.3 m/px Esri crops read for sunlit girder colour:
  HJNC pale steel blue with white houses (11 cranes in two crops, 128.8195-128.8290), DGT royal blue
  with white houses (4 cranes, 128.7725-128.7770), BCT off-white with a few rust-red members (7 cranes,
  128.7930-128.7995; hazy, medium confidence). PNIT's crop read pale pink with a blue house roof, which
  can be its white-and-red paint mixed with the pink containers below; it keeps the photo-based livery.
- Not changed, checked against imagery: the crane gaps on the south quay (128.8176-128.8210) are in
  the imagery too (parked cranes in groups); the fairway dashes stop at the BCT shore (zoomed crop).
- Left: cranes over the deckhouses of two berthed ships (berth solver), Jinudo green from the ESA
  WorldCover tree/grass classes, no window light at overview zoom, the toast in night captures.

## Full-scene review round 2 (PR #92 preview, ddf9dd9)

Same captures plus a DGT close-up (`at=128.765,35.075,0.5`). Overall still **6/10** (land 7, cranes 5,
yards 6, terrain 7, buildings 4, vessels 6, labels 7, night 5). Of the round-1 bugs the inland green
light, the sea over the DGT reclamation, the empty overview yards and the night toast are gone.
Findings and what was done:

- Back land still empty at the overview: buildings are drawn only above 0.11 px/m and the overview
  sat at 0.107. `defaultZoomScale` 1.0 -> 1.06 (0.113 px/m); a test holds it above 0.11.
- DGT showed one crane: four new 0.5 m/px crops along the quay (128.770-128.782, 35.0635-35.0875;
  the export stretches each box to the image aspect, so latitudes come from the overlaps between
  crops) read nine blue cranes with white houses at 128.7747, 35.0722-35.0805; south of 35.0716 the
  quay is caissons, and the new pier at the north end has rails only. The three old points are
  replaced by the nine.
- A quay crane over a berthed ship's deckhouse (south quay): the berth solver now slides a ship of
  120 m or more up to 60 m along the quay so no crane lane (28 m) covers the deckhouse that
  vessel-sprites draws (hull 0.52-0.86 toward the stern), before falling back to the nearest clear
  spot (all port scenes).
- Reviewer misreads, checked: "HJNC painted like PNC" and "PNIT without red top" pointed at PNC
  cranes (the north close-up centred on 128.808 shows only PNC); round 3 adds PNIT, HJNC, BCT and
  DGT close-ups.
- Left: shadow direction (global sun model), Jinudo green (ESA WorldCover classes), night lighting
  of the yards and back land, DGT berth for the berthed MSC DIANA in the log.

## Full-scene review round 3 (PR #92 preview, 610a4fd)

Captures as before plus PNIT, HJNC, BCT and DGT close-ups at zoom 1.05, with 0.3 m/px Esri crops of
each quay. Overall **6.5/10** (land 7, cranes 6, yards 7, terrain 7, buildings 5, vessels 5, labels 7,
night 5). Gone: DGT single crane (nine now), inland light, empty overview yards; PNIT reads white with
red tops; apartments now stand behind PNC. Findings and what was done:

- Crane still over a berthed ship's deckhouse: the ships are drawn from baked models, and
  ship-container-large (230 m and over) has its accommodation and bridge forward (0.37-0.47 of the
  half length toward the bow) and the funnel casing aft (-0.68 to -0.57), not the flat sprite's aft
  house the solver assumed. The berth solver now keeps crane lanes off the model's superstructure
  (`superstructureZones`) and may slide up to 90 m.
- HJNC and BCT paint read like PNC: HJNC uses the darker steel-blue reading (#7d97ad, the west crop's
  #7890A5) and BCT keeps off-white legs with the rust-red upper members (frame and band #9a4a3e).
- The activity log put PNIT's ships "near West Automated Terminal": that zone was centred on PNIT
  (128.786). It now sits on DGT (128.7735, 35.0765, 800 m); PNIT falls in the north terminal zone.
- Left: no ships at HJNC, BCT and DGT (the berth-schedule feed covers PNIT, PNC, BNCT and HPNT only),
  the north-east industrial estate (OSM has few buildings there), DGT yard aisles, Jinudo colour,
  yard floodlighting at night, the reclamation south of DGT's yard.

## Full-scene review round 4 (PR #92 preview, e752505)

Same eight captures and crops. Overall **7/10** (land 7, cranes 7.5, yards 6.5, terrain 7, buildings 5,
vessels 7, labels 7.5, night 5). Gone: crane over a deckhouse (EDISON clear, PRESIDENT JQ ADAMS about
12 px clear), the PNIT ships logged at the west terminal, HJNC paint like PNC, BCT paint like HJNC.
Still open:

- Shadows fall south (global sun model, all scenes; not changed here).
- DGT yard reads as one slab without aisles; the quay steps back into water south of the yard and the
  reclamation and islet south-west of DGT are sea (OSM coastline).
- Jinudo green (ESA WorldCover classes), the north-east industrial estate empty (few OSM buildings),
  a paving seam where BCT meets BNCT, the fairway dashes ending at the BCT quay wall, no cranes on
  HJNC's east third, dark yards at night, no ships at HJNC, BCT and DGT (berth feed).
- Reviewer note left as is: PNIT's crop reads pink-red lattice with a blue house roof, which may be
  the pink containers below; PNIT keeps its photo-based white and red.

## Attempts audit (2026-12-07)

- 전체 after: 4.5 (후속 작업 전 운영 재검수) ([PR #61](https://github.com/dokdo2013/livediorama/pull/61)). 기존 부분점수나 과거 점수를 새 전체 점수로 바꾸지 않았습니다.
- 시도/막힘: 공용 크레인 모델/운영사색 [PR #24](https://github.com/dokdo2013/livediorama/pull/24), 공용 선박 배치 [PR #36](https://github.com/dokdo2013/livediorama/pull/36), 야드 생성 [PR #39](https://github.com/dokdo2013/livediorama/pull/39), 위성 판독 크레인·DEM 지형·라벨 [PR #61](https://github.com/dokdo2013/livediorama/pull/61). 막힘: [야드 검수](maritime-yards.md#review-round-4-pr-39-preview-264d552)는 부분점수만, [크레인 조사](busan-new-port.md)의 위성 날짜·일부 도장 미확정, 후속 전체 재검수 없음.
- 결함/판정: 후속 전체 씬 결함 검수 없음. 7 미달.

## Merge and shadow follow-up (2026-12-07)

Facts read back from GitHub on 2026-12-07:

- PR #92 merged 2026-12-07T05:42:14Z, merge commit `7dfc7974b4aef7a60fc7218a7fada3ef3ddb8a00`. Head `5fd8ac3`
  ran verify (success), preview (success), GitGuardian (success), deploy (skipped).
- The one direction defect on the round 4 list, "shadows fall south", was not the solar model: every
  model sprite baked to a bitmap (quay cranes, berthed ships) added its own cast shadow with a fixed
  screen offset `vec2(0.30, 0.22)`. PR #139 fixed it but never started CI (its head predated the
  wrangler pin in #140), so it was superseded by PR #143, merged 2026-12-07T21:15:47Z (merge commit
  `a1ff99c49ff37933b206348f7d67b79f5ac6b244`): `spriteCastFor` rotates the scene sun's offset into
  screen-ground axes and feeds `uCast`, `map-layer` and `vessel-sprites` pass the same cast the static
  layer uses, the bake key includes the direction, and a zero-strength cast draws nothing (night).

So on `main` today the crane and hull shadows follow the sun at every hour. The ledger keeps
`after 7.0 (PR #92)` and stays `in-progress` only because the remaining list below is still open and
the round 4 numbers came from a preview build, not from a production capture after the merge:

- DGT yard reads as one slab without aisles; the quay steps back into water south of the yard and the
  reclamation and islet south-west of DGT are sea (OSM coastline).
- Jinudo green (ESA WorldCover classes), the north-east industrial estate empty (few OSM buildings),
  a paving seam where BCT meets BNCT, the fairway dashes ending at the BCT quay wall, no cranes on
  HJNC's east third, dark yards at night, no ships at HJNC, BCT and DGT (berth feed).

## Production re-review 2026-12-10

Captures taken on 2026-12-10 13:08-13:10 KST from the production build at `https://diorama24.live/?scene=busan-new-port`
(headless Chrome for Testing 159 with SwiftShader, 2304x1316, virtual time budget 22 s) after PR #92 merged
(7dfc797) and PR #143 merged (a1ff99c). Files: `~/.hana/work/bnp/rev5/{wide,north,south,dgt,night}.png`,
cameras wide = scene overview, north = `at=128.808,35.0795,1.05`, south = `at=128.815,35.0685,1.05`,
dgt = `at=128.765,35.075,0.5`, night = overview with `theme=night`.

**Overall 7.1** (previous 7.0 on the PR #92 preview). Per item, old → new: land/quay outline 7 → 7.5,
quay cranes 7.5 → 8, container yards 6.5 → 6.5, terrain/hills/island 7 → 7, buildings/roads/bridges
5 → 5.5, vessels 7 → 7, labels/UI 7.5 → 7.5, night lighting 5 → 5.

**Shadow direction is fixed in production.** Crane and hull shadows now throw up-right on screen
(toward north-north-east), away from the 13:08 KST sun in the south-south-west, not the fixed
screen bottom-right offset: south.png HPNT-side crane body (1380-1400, 578-668) with its shadow at
(1415-1475, 566-662), offset about (+60, -100) px; dgt.png crane shadows land on the water at
(1600-1660, 636-676), (1600-1640, 716-800), (1680-1730, 455-520). Building shadows fall behind the boxes
where the camera cannot see them, so they stay unverified.

**The ten defects from the PR #92 round**, checked against these captures:

- GONE: open water SW of DGT (land and the islet now fill dgt 430-1300, 260-1250 and wide 330-700, 30-480);
  "(1 vessels)" plural error; the left panel hiding the western fifth (panel still covers 16-331, 16-856,
  about 14% of the width, but DGT is fully visible from x 540).
- PARTLY: DGT yard one slab with no aisles (rows read, no block aisles, dgt 1315-1560, 425-830);
  NE industrial estate empty (west half still bare, wide 1650-1950, 140-450); paving seam BCT/BNCT
  (colour seam gone, a 30 px step remains in the outline at south 1020-1050, 1025-1070); no cranes on
  HJNC east third (cranes now reach about x 1500, wide 1505-1600, 410-445 still bare and unlit at night).
- STILL: DGT quay steps back into water, about a 90 px notch at dgt 1440-1550, 840-890; Jinudo green
  instead of sand, wide 1880-2280, 590-730; the fairway dashes running into the BCT land instead of
  turning into the basin, wide 915-940, 680-900.

**New defects seen in the production captures:** the weather line reads "Rain" while every day capture
has hard sunlit shadows (candidate: precipitation does not dim the cast strength; the shadow path was
not read, only the pixels); night yards are still unlit apart from the crane-row halos
(night 870-1600, 250-580); DGT crane groups sit on a separate apron 100-150 px off the yard instead of
evenly along the quay (dgt 1530-1730, 450-840); the west reclamation is one flat polygon without tidal
channels or construction plots (dgt 430-1130, 260-1140).

The scene stays `in-progress`: 7.1 is above the 7 bar but the confirmed defects above are geometric
(the DGT quay notch, the fairway running into land), so the ledger's done condition is not met.

## Independent re-review measured (2026-12-12, production `19ac8ef`)

Three independent image reads of the operating capture scored 6/10, 5/10 and 5/10 and listed
eight defects. Each one was re-measured against the pixels and the source data. Two hold, six do not.

Capture: production `https://diorama24.live/?scene=busan-new-port`, headless Chrome for Testing,
`--window-size=1600,1000`, so the drawing viewport is 1600x913 and the bottom 87 px is page
background (`--canvas-bg` #79AEC2), not canvas.

- **"The map stops at a hard edge, flat blue below" — capture tool.** The inner viewport is 913 px
  tall, so rows 913-999 of a 1000 px capture are page background. Raising the window to 1600x1200
  moves the band to the same 87 px (rows 1113-1199 are background, the map fills to 1112). The same
  token shows the same band height on `seoul-station`. Already recorded above; not a scene defect.
- **"North quay hulls sit in the crane and apron strip" — disproved.** The shoreline was fitted on
  14 empty columns between hulls: `y = 0.1711x + 170.6`. Hull top edges sit 0 to +1 px from that line
  and hull bottoms 2 to 5 px south of it, i.e. the hulls are in the water. Same method on the south
  quay: hull bottoms cross the quay edge by at most 1-2 px, crane feet stand on the apron south of
  the hulls.
- **"Ships are about half the size they should be" — within 5 px.** At zoom 0.1387 px/m a 366 m hull
  draws 51 px and a 295 m hull 41 px, against the 55-60 px the review expected. `getEffectiveDimensions`
  already rejects the AIS 511/63 saturation values. Hull height is 6-9 px at the default zoom, which
  is why they read as colour bands (already recorded, not a defect).
- **"A long thin slab floats alone in open water" — a real 44 m mole, drawn flat and 6 px tall.**
  The thin band is the OSM coastline `way 415759544` (`natural=coastline`): 11 nodes, a closed
  628 x 44 m box round 128.7896-128.7941, 35.0478-35.0482, which the fetch joins into a ring and the
  layer paints with the land colour in the `landPolygons` pass. Along its south edge runs
  `way 415759543` `man_made=breakwater`, a 587 m straight way that `drawStatic` step 6 strokes at
  `lineWidth = 18` metres. At the default view 0.1387 px/m that is a slab 87 px long and 6.1 px tall,
  of which the breakwater stroke is 2.5 px. The real structure is the 628 m long, 44 m wide rubble mole
  at the west entrance of the approach channel, so the proportion is right; what is wrong is that the
  44 m width is painted flat in the land colour and the mole has no height of its own, so it reads as a
  detached slab on the water. Not a stroke-width bug.
- **"The BCT pier is mostly empty" — outside the terminal.** The bct yard part is generated for
  128.7966-128.8050, 35.0612-35.0662 at fill 0.6 (`src/scenes/maritime-yards.ts`). The bare area in
  the capture is the fairway and the DGT reclamation, not the BCT yard.
- **"DGT stacks are squeezed into a narrow strip" — confirmed.** In the 2x crop of day.png
  (x300-620, y40-340) the stacks occupy about x438-578, y340-565 while the paved west and north of
  them is empty. The dgt part clips 128.7694-128.7745, 35.0716-35.0818, the western part of the OSM
  polygon only. Same root as the "DGT yard has no aisles" item already listed.

Score stays at **after 8.0**. The two items that hold are both continuations of defects already
recorded (breakwater stroke width, DGT yard west of the clip), and neither is what keeps the scene
from 7: the DGT quay notch and the fairway dashes running into the BCT land are still open. The scene
stays `in-progress`.

## DGT quay edge straightened onto the imagery (2026-12-12)

The "DGT quay steps back into water" defect recorded above is an OSM mapping artefact, not a real
recess. OSM way 574764661 draws the terminal's south-east quay with a jog:

    128.77327,35.06927 -> 128.77355,35.07037 -> 128.77390,35.07037 -> 128.77463,35.07130
    -> 128.77457,35.07129 -> 128.77458,35.07150 -> 128.77503,35.07150 -> 128.77500,35.08217

Esri World Imagery z18 over 128.77213-128.77761, 35.06823-35.07384 was measured on 2026-12-12: the
water-to-quay face was located row by row (scan from the water side to the first 25-pixel bright run,
523 rows) and is one vertical line at lon **128.77490-128.77500** from lat 35.0682 to 35.0738, with no
jog, no recess and no corner anywhere on that reach. Against that face the jog sits in the water:
node 226 at -150 m, 229 at -123 m, 230 at -92 m, 231 at -29 m, 232 at -35 m. Only the closing node
128.77503,35.07150 is on the face.

So the renderer was drawing the quay where the water is, which is exactly the notch the review saw
(the 2x crop of the operating capture at `at=128.7726,35.0768,0.55`, box (715,685)-(850,760)).

`scripts/straighten_dgt_quay.py` moves those eight water-side nodes onto the face, 8 m east of it
(drawn edge lon 128.77504, the paved side, so the drawn quay never cuts into water) and keeps the
closing node and the rest of the ring. Only the two rings that carry the jog change
(`landPolygons[21]` and `coastlines[21]`); no other layer moves. `tests/dgt-quay-line.test.ts` holds
the shape: no jog node left, the run vertical on one longitude and 0-20 m east of the face, the OSM
nodes either side of the run intact.

The quay moving east of the old OSM line adds 2 yard bays inside the dgt clip (241 -> 243, scene total
2377 -> 2379), so `tests/maritime-yards.test.ts` records the new count.

### Re-review of the straightened edge (PR #730 preview, head a8d8dd3)

Preview capture at the same camera (`at=128.7726,35.0768,0.55`) against the operating one:

- The square step the review saw is gone. Water pixels inside the same crop box (x140-460, y60-260 of
  the 2x crop) fall 38,617 -> 14,128, and the water-to-quay edge is one vertical line there.
- What is left is the mole. South-west of the terminal the edge still bends away as a diagonal, and
  Esri World Imagery z17 (128.7690-128.7760, 35.0640-35.0720) confirms it: a rock seawall runs from
  the south end of the straight quay south-west to the shore, closing the south side of the reclaimed
  land. It is not a mapping artefact and not part of the container quay, so it stays.
- The drawn face sits 8 m inside the measured quay face (drawn edge lon 128.77504 against a face of
  128.77490-128.77500), i.e. on the pavement, so the render never cuts into water along the berth.

## DGT south apron (2026-12-12)

The dgt yard part clipped at 35.0716, but the terminal's apron and stacks continue south to 35.0704.
Esri World Imagery z16 over 128.7655-128.7805, 35.0695-35.0835 (read 2026-12-12) puts the stacks at
lon 128.76963-128.77355, lat 35.07182-35.08170 and the paved ground below them at lon
128.76840-128.77494, lat 35.07042-35.07169, with about 45 % of the whole paved area stacked. All of
it is inside the OSM terminal ring w864163962, so the clip was the only thing keeping it empty.

`maritime-yards.ts` gains a `dgt-south` part over 128.7694-128.7745, 35.0703-35.0716, same `asc`
layout, bearing 90 and block length as the part above, so the new blocks continue the same grid:
+15 bays, +3 blocks, +2 masts (scene total 2379 -> 2394 bays, 444 -> 447 yard machines).
`tests/maritime-yards.test.ts` records the new bay count; every other part is unchanged.

### Fill of the new south rows (2026-12-12, after #731)

The first cut used `fill: 0.55`, and the operating capture at `at=128.7715,35.0710,0.7` (main
`3c6e4ff`) showed the new rows only filling the north half of the apron box, with bare paving from
about y 490 down to the quay tip at y 800. The imagery read puts about 45 % of the whole paved area
stacked, but that includes the aisles between blocks, so the block-level fill is higher. Raised to
`fill: 0.85`: dgt-south goes 15 -> 24 bays (scene 2394 -> 2403, yard machines 447).

### Operating check after #733 (main ed4d20f)

Capture at `at=128.7715,35.0710,0.7` after the fill change. The dgt-south part now draws
3 blocks / 24 bays, and the operating frame shows them as a block cluster at the north end of the
apron box (2x crop x620-1000 y420-740, cluster at x188-495 of the crop, top edge). What stays bare is
the strip south of 35.0704, which the imagery marks as unpaved construction land, so no further
stacking belongs there.

One caveat for whoever reads these captures next: at the scene's default zoom (0.139) the renderer
draws `yardBlockPrisms` (one merged block per yard block) and only switches to per-bay prisms with
gantries above `YARD_BAY_ZOOM = 0.42`. So at the default view a filled yard reads as flat coloured
slabs, and an image read can call it "bare paving" unless it looks for the block tops and their
orange equipment. The block prisms for dgt-south are there (3 of 359) and inside the default frame.

## Stale 2016 "park" over the warehouse estate (2026-12-12)

OSM way 415867498 (`leisure=park`) covers lon 128.7749-128.7840, lat 35.0834-35.0975 behind the
north-east terminals. It was mapped in 2016 (changeset 39129163) while that ground was still being
reclaimed. Esri World Imagery z17 over 128.7650-128.7790, 35.0820-35.0930 (read 2026-12-12) shows no
park or grass there: warehouse roofs in rows, truck yards, container stacks, parking and roads, with
winter tree strips only along the roads and the seawall slope.

The scene was therefore painting a green park and generating tree clusters over a working logistics
estate, which is one of the large "empty grey or beige patches" the default-view review flags.

`scripts/drop_busan_stale_park.py` removes that one polygon (landuse 33 -> 32, park 17 -> 16). Other
park polygons are untouched: they were not verified in this pass, and dropping unverified areas would
be worse than leaving them. Yard counts are unchanged (2403 bays, 447 yard machines).

## DGT north apron (2026-12-12)

Between the gate road at 35.0799 and the dense stacks at 35.0830 the imagery (Esri z16,
128.7605-128.7755 x 35.0745-35.0925, read 2026-12-12) shows short, sparse container rows and a few
small buildings, not bare ground. The dgt part covered that band at the same density as the dense
yard above it, which overstates it and leaves the top of the terminal looking either empty or too
uniform depending on the zoom.

`maritime-yards.ts` splits it out as `dgt-north` over 128.7694-128.7745, 35.0799-35.0816 at fill 0.35,
same grid and bearing, and the `dgt` clip now ends at 35.0799 so nothing overlaps (there is a test
that no two bays share ground). Result: dgt 243 -> 198 bays, dgt-north 16, scene 2403 -> 2374 bays,
441 yard machines.

## Default-view review: what is a real defect (2026-12-12)

Two independent reads of the operating default view (main `882da26`, `at` default, 1600x1000, bottom
87 px band excluded) scored it 5/10 and listed four defects each. Checked one by one:

- **"DGT back land is a large empty flat grey slab" — the slab is real reclaimed fill.** Esri World
  Imagery z16 over 128.7490-128.7705, 35.0800-35.0945 (read 2026-12-12) shows the middle of that area
  as unfinished reclamation: grey preloaded plots with drain grids and dikes on the west block, tan
  earth fill with surcharge plots and haul tracks on the east block, brown scrub on the south, and one
  warehouse under construction. 38 % of the crop is bare fill; only the east part (x 1380+) is finished
  port land. So the scene is right to draw it empty. What is missing is the *texture* of a fill plot
  (drain grid, dike lines, plot edges), not structures.
- **"Open water is one flat blue with nothing on it, dashes look like debug overlays" — partly real.**
  The moving-vessel count is low because the AIS sample for this scene carries 10 vessels, 5 of them
  with no length (drawn as nothing); berths add 15. The dashes are the mapped fairway centreline, drawn
  at 0.28 alpha over the water (recorded earlier as correct-by-data but visually heavy at this zoom).
- **"Hills are a blurry low-resolution texture" — real and already recorded.** `terrain.webp` is
  1493x1652 relief shaded once; at 0.139 px/m a Gadeokdo ridge is 100-200 px, so the raster reads
  smeared. Replacing the raster with procedural shading plus instanced trees is a scene-scale job
  (already listed as the remaining gap in the ledger).
- **"Berthed ships not readable, cranes are thin white spikes" — real and already recorded.** At
  0.139 px/m a 295 m hull is 41 px long and 6-9 px tall; crane girders are 1-2 px. This is the zoom
  ceiling the ledger documents (frame definition pins zoom to fit DGT + HPNT + Gadeokdo).

So of eight flagged items, one was a false positive (the fill slab is real), two are already-recorded
gaps with a known structural cause, and one is partly real (fairway dashes too strong at this zoom).

## Night re-review after the fill texture (2026-12-12, main a7a5f1c)

Production night capture, default view, bottom 87 px band excluded: **6/10**, three defects flagged.

- **"Crane and quay floodlights show as fuzzy vertical smears" — the sprite glow, not a geometry bug.**
  At 0.139 px/m a quay crane is 10-20 px wide and its boom lamp halo is wider than the crane body, so
  the halo reads as a vertical smear. This is the same zoom ceiling the daytime reads hit.
- **"Soft glow blobs float off the DGT quay over the water" — disproved at 4x.** The 4x crop
  (x550-710, y200-360) shows every glow sitting on a gantry crane with red obstruction lights under
  it; the halo spills a little onto the water beside it, which is what a lamp over a quay does. None
  floats over open water.
- **"Large flat reclaimed slabs have no surface detail or lighting" — real, and the reason the fill
  dikes were added.** The texture is drawn now (preview and production both measure a 2.9 % pixel
  change inside the fill box against the previous build), but at 0.139 px/m it reads as a faint grid
  rather than as plots, and the site has no night lighting of its own. Real construction sites are lit
  by a few tall work lights; that is a smaller next step than restyling the terrain.

The fill tone check passes: the fill area (about x332-470, y200-410) is a dim muted tan and is no
longer the brightest thing in the frame (recorded as "correct" in the night read).

## Terrain raster at 5 m (2026-12-12)

The operating review's first item is that the ground is a low-resolution raster with no tree, building
or road edges at close range. `terrain.webp` was baked at `PX_M = 10` m: 1493 x 1652 for this scene's
bbox, so one terrain pixel is 10 m and a close view magnifies it 6-10x.

`scripts/bake_terrain.py` gains `--px-m`. Baked for this scene at 5 m from the same sources
(Copernicus GLO-30 DEM tiles N34/N35 E128/E129, ESA WorldCover 10 m 2021 N33E126 and N33E129):

    2986 x 3304 px, 5.0 m/px, max ground 394.9 m, relief share 0.079, forest 0.153, 936 KB (was 350 KB)

The 10 m land cover cannot gain class detail from a finer grid, but the class edges and the hillshade
are now sampled twice as finely, which is what removes the pixel stair at close zoom. Other scenes keep
the 10 m default; only this scene's bake changes.

## Street lamps were zero on every port road (2026-12-12)

The night review's remaining item is "no street lamps along roads that light the ground". The cause was
in the lamp generator, not in the roads:

```
for (const chain of this.roadChains) {
  if (chain.kind === "secondary" || ...) continue;   // skips the default class
```

Every drivable road is graded trunk/primary/secondary by the compiler and everything else falls back to
`"secondary"`, and the lamp pass then skipped `"secondary"` and `"trunk"` alike. Busan North Port has
260 secondary, 142 tertiary, 43 primary and 26 trunk chains, so the whole scene produced **0 lamps**.
The same bug hit any port whose roads are mostly secondary.

The gate is now the road's own length (>= 180 m) and the scene's 1800-lamp budget, not the road class.
Measured lamp counts after the change: busan-north-port 0 -> 711, busan-new-port -> 256,
hamburg-port -> 552, singapore-strait -> 1327. The generator runs once into the static layer, so the
per-frame cost is unchanged, and the 1800 cap still bounds it.

## Street-lamp pools were invisible at port zooms (2026-12-12, main 365529d)

#743 gave the ports street lamps (Busan North Port 0 -> 711) but the operating night frame still showed
none. The pass was running: 711 lamps generated, every one on land, camera zoom 0.35 over the 0.25
gate, lamps spread across the whole frame (14-19 per 200 px cell). Two constants kept them invisible:

- **pool radius 17 world metres** = a 6 px disc at 0.35 px/m, and 2.4 px at Busan New Port's 0.139
- **pool alpha 0.34**, so a 6 px disc over a dark road moved the pixel by under one grey step

The pool is now `11 / max(0.12, zoom)` world metres, i.e. a constant ~11 px on screen, with a bright
core (0.62 x night) falling to 0 at the rim. Measured on the preview against the previous production
build: 3.46 % of the frame changes, and the independent read finds "soft warm amber round glows that
repeat along the road edges and light up the street surface" in the lower-left district
(x340-900, y560-1100) and along the east roads (x1380-2000, y60-650), where the old frame had only
tiny dim grey-white dots.

## Default-view "drawn wrong" items, checked (2026-12-12, main 8388caa)

A read of the operating default view (main `8388caa`) listed three things as rendering defects. Each
was cropped and re-read at 3-4x:

- **"A white dashed line runs across open water and clips the island's west shore" (840-985, 690-1040) —
  correct by construction.** At 3x (x880-1060, y660-880) the dashes follow the labelled "Approach
  Channel" and read as a fairway centreline; the line ends at the port quay at its top and passes close
  to the island without crossing it. This is `channelCoords` stroked as a dashed centreline, which is
  what a nautical chart shows.
- **"Short white dashes float loose in the basin" (1030-1095, 450-525)** — the same channel line where it
  crosses the basin, not a separate object.
- **"The blue DGT cranes stand beyond the quay edge with their feet over water" (720-785, 260-395) —
  disproved at 4x.** Under every leg base of all three crane groups the colour is grey apron inside the
  beige quay-edge strip; only the booms and the cast shadows reach out over the water.

So of the three, none is a geometry bug. The remaining real items at this scene are the ones already in
the ledger: the relief raster's softness (now 5 m, still bilinear over 30 m DEM), the DGT cargo area
being genuinely 25 % stacked in the imagery, and the zoom ceiling.

## Tree cover attempt (2026-12-12, closed without merge)

The default-view review's biggest item is the hills: "smeared green blobs", no tree clumps, a third of
the frame. The tree pass only plants inside OSM `park` / `recreation_ground` polygons, and this scene's
16 parks + 7 grass areas are **all in the north** (screen y 0-500); Gadeokdo (south, y 700-1050) has no
park or forest polygon, so nothing was planted there.

Six changes were made and measured, each against a fresh preview capture:

1. `bake_terrain.py --px-m 5` plus a `forest.png` mask written beside `terrain.webp` (WorldCover
   forest+scrub probability, 1493x1652, 17.3 % non-zero, 130 KB) — mask serves 200 on the preview.
2. Mask load no longer flips `terrainSettled` (it was baking the ground before the relief arrived).
3. Removed `decoding = "async"` from the mask (the same trap that kept `terrain.webp` from drawing, #708).
4. Added `treeRevision` to the static-layer cache key so the bake repeats after planting.
5. Tree draw gate 0.28 -> 0.09 (this scene draws at 0.139) and a canopy radius floor.
6. Darker canopies (0.58 -> 0.42 of the park tone) and a bigger floor (1.5 -> 2.2 px / zoom).

Measured result: the preview bundle changed (`map-layer` chunk contains `forest.png`, asset hash moves),
and the hill box changed by 32,095 pixels — but a 6x read of that box shows the change is **all
hillshade band**, with **0** individual canopies. At 0.139 px/m a 4-5 m canopy is 0.6 px, and the
hillshade wash behind it varies by more than the canopy tone, so canopies cannot read as separate trees
at this zoom.

Closed without merge, per the rule that a change whose effect cannot be confirmed is not merged. The
useful part is kept for the next attempt: the mask bake and the planting code are written and
understood; what a future attempt needs is a different visual language at this zoom (clustered
canopy **patches** several pixels wide, or a crisper relief) rather than more individual trees.

## Water depth bands (2026-12-12)

The default-view review: "the water is one flat blue with no shallows or depth gradient". The layer had
a single `seaShallow` ring of `coastHaloWidthM` (8-42 m) on each land ring, which at this zoom is a 1-6 px
edge and leaves the whole basin one tone.

Three wider, fainter rings are stroked under it (5.5x, 3.2x and 1.9x the halo width at 0.10, 0.14 and
0.20 alpha, day only), so the tone falls off with distance from the shore instead of ending on a line.
The static layer bakes it, so the per-frame cost is unchanged.

### Measured result of the depth bands

Reads kept calling the gradient "faint", so it was measured instead of judged by eye: same crop, same
camera, sampling a 50 m patch of water against the western quay and a 200 m patch of open basin.

| build | shore water | open basin | difference |
|---|---|---|---|
| before | (121,174,194) | (101,141,153) | -20 / -33 / -41 |
| after (34 halo widths) | (121,174,194) | (108,147,157) | -13 / -27 / -37 |

So the bands do lighten the water next to the quays, but the change is small because the basin's own
`seaMid`/`seaDeep` gradient already carries most of the tone and the shelf can only push it toward the
shallow tone. Making it read as a clear depth gradient would need the basin fill itself to be depth-driven
(a water-depth raster), which is a different data source, not another alpha tweak.

## Ship and crane placement re-verified (2026-12-12, main 3e41fb0)

The ledger's two recorded defects were re-checked on the operating build, at close cameras over the
south quay (`at=128.812,35.069,1.2`) and over the north quay (`129.0945,35.0992,2.2` for the north port).

- **"Ship hulls on the quay / apron"**: NO in both ports. Every hull lies in the water alongside the
  quay edge.
- **"Crane legs through a hull"**: the first read flagged the Busan New Port south quay
  (x1105-1520, y625-700). A 4x and then 6x crop of the same area shows the waterside legs running down
  past the quay-edge line and **ending on the grey apron**; only the upper parts of the legs overlap the
  dark hull and container stacks behind them, which is the normal overlap of a quay crane standing
  behind a berthed ship. No foot ends on a hull.

The berth solver's own test (`tests/vessel-berths.test.ts`, 47 cases across eight ports) passes, so the
geometry the review sees and the geometry the code intends agree.

## Container blocks get a top and side face (2026-12-12)

A close read of the south quay: the blocks' heights vary, but "each block is drawn as the same striped
container pattern in one brightness ... no lighter top face set against a darker side face".

The block path filled the whole footprint with one `top` tone and only varied the wall pass, which is
skipped for stacks at this zoom. Now a stack in a tilted view draws three parts:

- the footprint in `shade(top, 0.72)` (the shaded base)
- the roof plate in `top`
- the visible near walls in `shade(top, 0.78)`, each wall being the footprint edge extruded along the
  camera's up vector, the same construction the building walls use

The camera's own `up` decides which edges are the near ones, so the shading follows the view instead of
being baked to one direction.

### The stepped bands were a regression: one faint shelf instead

The five-ring shelf from the previous entry read as "jagged, staircase-like depth bands ... a rendering
artifact rather than sea, no stepped contours" on the next capture. Each ring is a stroke of the land
polygon, so its edges follow the coast's straight segments and every ring adds a visible edge pair.

Replaced with a single 9x-halo-width stroke at 0.14 alpha: one soft shelf near the shore with no stepped
edges. A real depth gradient needs a water-depth raster, not more rings.


## Production canopy review (2026-12-13)

PR #757 merged `6258cea13751c1bc3be69a76d7573e44e11d294a`: static WorldCover class-10
canopy-cluster coordinates travel in the map data, avoiding browser image-mask loading and cache
invalidation. 1800 sampled coordinates, 1199 south of latitude 35.05, with road/bridge/building and
whole-crown coast clearance. These glyphs represent canopy clusters, not surveyed individual trees.
PR CI passes 81 files including the existing yard bake call/time caps and three new coverage,
land-only/determinism and default-foreground visibility tests. No separate production load test.

Production curl saw all coordinates while the persistent browser initially showed no canopies.
`/scenes/*` has `max-age=3600, stale-while-revalidate=86400`, and the map URL had not changed.
PR #758 (`73cec951d6d5c9d24b7026dabfb859dfa67abdd5`) versions this scene's map URL with
`?v=forest-6258cea`. After deployment, the same browser's fresh captures **do** show canopies.
This supports a stale scene-data cache explanation, rather than proving prior async-image theories.

Ego production captures (not headless Chrome): `/private/tmp/prod758-day.png`,
`/private/tmp/prod758-hill.png`, `/private/tmp/prod758-night.png`; day/night use the default view,
hill uses `at=128.83,35.03,1.3`, all `wx=CLR`. Independent claude Read-only image review:

- TREES=yes: distinct shaded round crowns and attached shadows, including the southern foreground.
- Day overview **7/10**, hill closeup **7/10**, night overview **6/10**.
- Confirmed canopy/road/water/terminal overlap or floating geometry: **none**.
- Uncertain candidates: pale blue patch/structure at far southeast edge, fine path-like lines and ramp
  landing. They are not confirmed defects and need a closer capture, not automatic dismissal.
- Remaining detail gaps: repeated rounded crown shape/spacing, soft ground texture; at night the
  natural forest is dark and hill shapes separate poorly. Unlit forest is not itself a geometry bug.

Earlier preview review returned day7.5/night7/close6. The production scores above supersede those
for this record; preview quality is not substituted for operating quality. Keep the ledger's judging
score **6/10** and `in-progress`, since the night/overall detail gap is not closed. Done remains27/28.

Previous #749 statement that 0.6px canopies made this impossible was not established by runtime
observation; the static-coordinate approach now demonstrates visible canopies. Do not repeat that
hypothesis as a proven limitation. Static layers still bake once; the new glyphs add bounded static
bake work and map bytes, not a new per-frame drawing pass.


## RTG mesh connected and production-verified (2026-12-13)

PR #761 merged `4d6ceb286a2de4537827b8882d5c71b0674af526`; main CI/deploy succeeded.
The existing `yard-rtg.ldm` asset had no renderer reference: close yards drew hand-stroked frames.
It now blits a cached model sprite in the static block bake, using +X across the block and +Y along
travel. Rail-centre span23.5m and wheelbase7m, not tyre bounding-box size, set the scale. Model
availability joins the existing cache readiness key. There is no added per-frame geometry pass.
ASC and straddle keep their old frame path: CTT straddle inspection had unresolved perching/scale
candidates, so that rollout was removed rather than claimed verified.

Production serves `assets/index-CgxdAloH.js`. Ego captures at `at=128.808,35.081,2.6`, wx=CLR:
`/private/tmp/prod761-day.png` and `/private/tmp/prod761-night.png`. Independent Read-only review:

- Real 3D gold portal legs, raised dark top frame, white trolley/cab block, dark wheel pairs visible;
  not translucent rectangles or flat bars. Separate cab details cannot be resolved at this scale.
- Front wheels land on the lane strips; frames span across rows consistently.
- Confirmed container penetration or floating equipment: none. Rear wheels hidden by stacks remain
  unverified, not assumed correct. No distinct RTG contact shadows were identified.
- **Yard close-up only:** day7.5/10, night7/10. These are not whole-scene scores and do not replace
  the ledger's overall judging6/10. Wide overview retains its previous representation.
- Remaining gaps: identical machine pose/shape, modest height above stacks, gold frame contrast under
  amber yard wash, and ASC/straddle frame-only presentation.

VM typecheck and77 focused tests passed; final headb248c8f PR verify/preview succeeded. The Node
suite has no browser WebGL and uses the fallback path, so those tests alone cannot prove the mesh
appearance; production image inspection above provides that separate evidence.


## Wet-only fairway production verification (2026-12-13)

PR #764 merged `386bf29f16216767c512ebd40afff213fd6fe3d1`; main CI/deploy succeeded.
Production serves `assets/index-CQoHWu_Z.js`.

Correction to earlier image-only dismissal: the original channelCoords actually cross the current
land polygons. In segments2/3, 125/568 of1001 samples lie inland; (128.795,35.056) is solid land.
A label saying Approach Channel does not establish that every polyline segment is water.

`wetLineRuns` samples the existing line at10m, requiring centre and four cardinal12m clearance
points on water, once at map construction. Only retained water runs are rendered; no replacement
navigational route is invented and no land check is added to animation frames. VM typecheck+78
focused tests pass, including actual BCT crossing, retained segment-quarter water checks, synthetic
split/bend and existing75 yard time/call caps. PR full verify/preview passed.

Ego production at `at=128.795,35.056,0.6`, wx=CLR, day/night:
`/private/tmp/prod764-day.png`, `/private/tmp/prod764-night.png`. Independent Read-only review PASS:

- No dash crosses BCT yard/quay or Gadeokdo land; day/night agree.
- Last north-quay dash near (911,412-413) stops before shoreline highlight at415-416 and land at417.
- South run starts4-6px below the quay land and remains6-10px from island water-edge highlights.
- Disconnected runs intentionally remain disconnected: no invented chord over land.
- No obvious new geometry regressions. At normal zoom a dash can appear to touch the shore, but no
  inspected dash pixels lie on land; boundary accuracy remains limited by mapped shore geometry.

This closes the verified fairway land-crossing item only, not the scene's other visual-detail gaps.
Whole-scene judging6/10 and in-progress remain unchanged.


## ASC portal visibility: production check and limits (2026-12-13)

PR #769 merged `a3cd5ec830870b9200d3282e1985f5819558b686`; main CI/deploy succeeded.
ASC remains a separate procedural portal, not the RTG mesh. Existing generic frames already had legs;
the change makes the support strokes heavier and the night girder lighter, adds ground-level bogie
blocks and separates ASC handling. Shared RTG scaling is a refactor preserving nominal dimensions,
not a correction to an existing ASC/RTG mix-up (an earlier explanation incorrectly implied one).

VM typecheck+81 focused tests and full PR verify/preview passed. Ego final preview at
`at=128.812,35.066,2.6`, day/night: `/private/tmp/pr769final-day.png`, night.png. Read-only review
identified Π frames, traced legs to lane colour and identified dark bogie blocks; no confirmed
floating/penetration, far-side legs hidden. Preview verdict Ship.

Production ego uses the same at/theme/wx parameters: `/private/tmp/prod769-day.png`, night.png.
Independent Read-only review confirms upper girders and trolley, good day/night contrast, no visible
upper-structure clipping. **Ground bogies and full leg-to-ground contact were NOT confirmed** at the
production screenshot scale; rear legs remain hidden. Do not substitute the preview verdict for
production evidence. No confirmed floating/penetration is also not proof of all contacts being clear.

Remaining gaps: foreshortened support strokes, indistinct ground bogies/rails, generic trolley oval,
uncertain rear support contact. The night pale frame vs daytime pink is intentional contrast styling,
not proof that the real terminal changes its paint. No whole-scene score change or done promotion.

## Viewport label verification and repeated review (2026-12-13)

PR #771 (`47b61d153ee1c8a17b5e1fa28c8870bac58478f6`) passed PR CI and main CI/deploy
(run 49006897893). Harbor labels are not drawn when their measured box extends beyond the viewport;
anchors are not moved. A draw-path regression test exercises the actual HPNT label at all four edges.

The custom-domain captures showed a clipped HPNT pill even after deployment. They did not include the
right and bottom HUD controls, which were present in the DOM. In the same browser session the canvas
reported 1680 × 2056 rendering pixels while the custom-domain PNG was only 1075 × 1316. The label in
that cropped image is not evidence of clipping at the application's actual viewport edge. The full
1680 × 2056 captures from the production Pages alias include the right/bottom HUD and show the same
Korean HPNT name fully visible at `at=128.795,35.064,0.28` and absent at `at=128.795,35.064,0.288`.
Both production hosts served `assets/index-BwmWCjgO.js` and byte-identical `assets/map-layer-DWesZOEC.js`
(SHA-256 `3f334e54708ed6b37befc7e850cf58175bd7ca17e033637bedf18ed69c79b81d`).
Evidence: `/private/tmp/ld771-pages-fit.png`, `/private/tmp/ld771-pages-edge.png`.

Two independent reads of the same pre-fix custom-domain capture pair returned day 6 and 6.5,
night 5.5 and 5. They measure reviewer variation on a partial frame, not a new whole-scene score.
Soft terrain, repetitive crowns and flat reclaimed surfaces remain review candidates. The suggested
south-yard depth expansion is not supported by the existing satellite comparison: actual stack areas
fit the current parts, with vacant transfer and truck staging areas outside. No score or status change.

## BNCT B2 hull alignment: production verification (2026-12-13)

[PR #773](https://github.com/dokdo2013/livediorama/pull/773) merged at
`7e103bde75b72bd33f3f9e903bc4ceaefc4fc750`; main verify/deploy run 49010637745 passed.
Both production hosts served `assets/index-C7q4QOAv.js`, matching the preview.

The [official BNCT schedule](https://info.bnctkorea.com/esvc/vessel/berthScheduleT) identified OOCL
BERLIN as a 366.47 m ship at B2, port-side alongside. Using that call's adapter coordinates,
the solved OBB clears land, but rounding its screen heading to a 5° sprite bucket crosses the mapped
shore. With 0.5° buckets it clears land again. The smaller bucket applies to long stopped hulls;
moving and smaller hulls retain their prior bucket, and static caches are unchanged.

At `at=128.815,35.067,2.6`, Korean/day/CLR, the 1668 × 2078 complete frames are
`/private/tmp/bnp773-prod.png`, `/private/tmp/bnp773-preview.png`, and `/private/tmp/bnp773-post.png`.
An independent image read of the enlarged preview showed the water gap below the red hull, absent
before. The post-deploy reader found the same thin blue-grey strip, but could not distinguish water
in shadow from concrete by eye. Pixel sampling resolved the local comparison: at x=905 the
lowest red hull pixel was y=757 before and y=744 in preview and after deployment; after deployment,
y=747–748 are cool blue-grey (98,125,134 and 97,125,133), above the warmer edge. At the uncovered
control x=1040 the edge pixels were unchanged. This verifies the inspected BNCT B2 stretch only,
not every ship, bearing, crane contact or lighting condition.

The separate full-frame production comparison before #773 against the loaded [TinySFO](https://tinysfo.com/)
reference scored day 5.5/10 and night 6/10 (night judged without a TinySFO night reference).
An independent read without the reference scored 6.5 and 6. Major remaining differences are flat apron
surfaces, soft hillshade, repetitive tree crowns and orange bands across the night stacks. The
BNCT [official equipment photos](https://www.bnctkorea.com/terminal/equipment) show thin poles but
are insufficient to identify the high-mast fixture crown; no mast shape is inferred from them.
The previous overall verdict of 6/10 and in-progress status are unchanged; this was a local fix.

## Localized yard lighting: production verification (2026-12-13)

[PR #775](https://github.com/dokdo2013/livediorama/pull/775) merged at `b3fc7f62fae4969680965683118e3cb93c1d8305`; main verify and deploy succeeded (49012297043). Both production hosts served `assets/index-v84C6oO1.js`, matching the preview. Workbench typecheck and 76 maritime yard tests passed.

Only Busan New Port replaces the orange block-footprint wash with localized pools on the pavement under the existing masts. The lighting remains in the static ground bake; this is not a measurement of fixture output. In matching production day-independent night/CLR views (default framing, BNCT `128.812,35.066,2.6`, DGT `128.766,35.078,0.8`), the orange bands are gone and the pools stay on land in the inspected areas. The independent production image review scored wide night **5.5 → 7.5**, BNCT close **5 → 8**, DGT close **4.5 → 7.5**. Preview wide night was **6 → 7.5** in a separate review. Captures: `/private/tmp/bnp-light-{base,post}-{wide,bnct,dgt}.png`.

Remaining: weaker stack-row contrast at wide zoom, no localized light falloff on adjacent stack faces, repetitive DGT pools. This was a night-only review; the whole-scene verdict remains **6/10, in-progress**, with daytime terrain and surface-detail gaps not addressed.

## Gadeokdo contour review (2026-12-13)

[#777](https://github.com/dokdo2013/livediorama/pull/777) reduced high-ground DEM smoothing. Same-camera preview fell from 6.5 to 6 overall by day and 5 to 4.5 at the hill. Stronger contrast exposed grid-aligned steps without improving ridge or valley legibility. Closed without merge.

[#778](https://github.com/dokdo2013/livediorama/pull/778) kept the Copernicus DEM smoothing and hillshade, replacing the hard cell-edge contours with soft 50 m contours (100 m index lines). The separate preview review scored hill close-up 5→6; daytime overview was 7→7 in that paired review, with no visible yard or shoreline regression. This is a local line-rendering improvement, not a new whole-scene judgment.

Main `bba03656f1adcede33c69eb71b6245062ec21bf2` verified and deployed in run 49014843012. Both production hosts returned terrain SHA-256 `9705db89f46b073d89eedb6fca9e770bfd3c8e15fa4efac2a05c90902109deb7`, equal to main. Independent production image review at `128.83,35.03,1.3` found continuous curves in place of broken or stepped lines, no clear new seam or stairs, and busier parallel contours locally. Captures: `/private/tmp/bnp777-base-hill.png`, `/private/tmp/bnp778-post-hill.png`, `/private/tmp/bnp778-post-wide.png`. Soft relief and sparse surface detail remain; overall verdict 6/10 and in-progress unchanged.

## BNCT landside parking review (2026-12-13)

[#780](https://github.com/dokdo2013/livediorama/pull/780) tested a short pale coping strip on the B2 quay. The aerial comparison did not establish a visible improvement (near 5→5, wide 6→6); closed without merge. The inspected Esri crop did not resolve rails or paint reliably enough to map them.

[#781](https://github.com/dokdo2013/livediorama/pull/781) added the lot east of the BNCT admin area, using the [official terminal layout](https://www.bnctkorea.com/terminal/layout) for the use and Esri World Imagery (bbox 128.804,35.0615,128.822,35.0676) for the footprint and row axes. Occupancy and colours are illustrative. It stays in the static ground bake. Preview scored 6→7 close and 7→7 wide. Main `6791ca8dc52ea8bd3e3b9f9527a7d3e1d8c6cc11` verify/deploy succeeded (49017866110); both production hosts served `assets/index-CjzE7Jzb.js`. Same-camera operation (`128.8204,35.0644,2.6`, day/CLR, `/private/tmp/bnp781-post-close.png`) shows the lot, with no visible overlap with rail, road or buildings in this view. Existing pole contact is uncertain. Access paving and clearer parking rows remain incomplete; the scene remains 6/10 and in progress.

## Deep terrain shadows: production verification (2026-12-13)

[PR #783](https://github.com/dokdo2013/livediorama/pull/783) preserves the DEM, smoothing and contours but compresses the strongest baked shadow opacity. Main `48f4e5214423faf5aa5710e32a08bed7ced6d585` passed verify and deploy (49019728981). The two production hosts and main agreed on terrain SHA-256 `d859c6726bd7492ab54deffba3d9305b37639a124a517f1a99908932e7d5a9ed`.

Same-camera production review against TinySFO: hill close-up **5→6.5**, daytime overview **6→7**, night overview **6.5→6.5–7**. The darkest slopes retain more green detail without losing their shape. This is not the separate preview's 8.5 daytime score. Captures: `/private/tmp/ld783-{base,post}-{hill,day,night}.png`. The review flagged unchanged rounded road ends and possible terrain seams; a lighter corner patch in the post hill frame was not identified. Below-7 night and unresolved visual candidates keep the scene in progress.

## Gadeok Tunnel south approaches: measured constraint (2026-12-13)

The two visible rounded road ends in the `128.83,35.03,1.3` daylight view project to approximately (598,388) and (600,338) in `/private/tmp/ld783-post-hill.png`. They match the compiled trunk road endpoints and the south endpoints of [OSM way 129308870](https://www.openstreetmap.org/way/129308870) and [241191699](https://www.openstreetmap.org/way/241191699). An Esri World Imagery crop (bbox `128.8248,35.0346,128.8273,35.0372`) shows a short eastern entrance and a longer covered western approach in a cut. It does not establish the precise mouth positions under the cover, cross-section, grade, or current traffic status. GLO-30 samples over the first 60 m into the hillside rise from about 68 to 88 m and 76 to 96 m respectively; their spacing cannot resolve a surveyed cut or opening.

[#760](https://github.com/dokdo2013/livediorama/pull/760) rejected an isolated frame. [#785](https://github.com/dokdo2013/livediorama/pull/785) tried different cover lengths with short earth-return faces in the static ground bake. Same-camera day/night preview at `128.827,35.0356,2.6` connected the roads visually (local day 3→5, night 3→5.5), but both mouths still read as standalone boxes and new wing faces appeared suspended. Closed without merge; no production change or scene score promotion. More surface panels cannot establish a credible entrance cut without compatible local terrain geometry. Preview evidence: `/private/tmp/ld785-{base,next}-{day,night}.png`.

## Daylight water colour: production review (2026-12-13)

[#787](https://github.com/dokdo2013/livediorama/pull/787), merge `9f073d77e03effaab215f4ff45e4cdc88ab2296b`, passed main verify/deploy (49023530146). Both production hosts served `assets/index-BQPPJ4tr.js`. The [Esri World Imagery crop](https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?bbox=128.781,35.015,128.851,35.081&bboxSR=4326&imageSR=4326&size=1150,1300&format=jpg&f=image) supports a muted blue-green daylight tone, not a depth inference; straight photographic mosaic seams were not reproduced. The update also softens wave ticks and the broad daylight shore halo without changing coastal geometry or the night palette.

Same-camera production review (`/private/tmp/ld787-{base,post}-{day,night,quay}.png`): day overview 6.5→7.5, water colour 5→7, night overview 7→7. This review used Esri, not a new comprehensive TinySFO adjudication. Night differences were consistent with live vessels or blinking lights; no visible shoreline regression. Shore and quay clarity remained adequate, though the preview reader saw slightly less quay contrast. Blue inland features remain unclassified in this review. White apron chevrons paired with oval shadows match the gull drawing path (`drawGulls`, separate from the vessel wake path); no confirmed wake over the quay in these frames. This does not prove all wake or terrain candidates are resolved. Scene status unchanged.

## Tree cast shadows and TinySFO review (2026-12-13)

[#789](https://github.com/dokdo2013/livediorama/pull/789), merge `bbaebeb92a325bba02e83f622c53f13e2b0c59a1`, passed main verify/deploy (49025463598). At zero solar shadow strength the renderer now skips the displaced tree shadow discs without removing crowns. Trees and cranes already used the same solar vector; this change does not reverse either vector. Both production hosts served `assets/index-BSoek7ku.js`.

Same-camera Gadeokdo daylight comparison (`128.83,35.03,1.3`, CLR): six 80×80 tree patches in `/private/tmp/ld789-{before,preview,post}.png` changed by more than two channel levels at 282–584 pixels each; each patch matched exactly between preview and deployed output. The preview reader saw offset shadows disappear and crowns remain, but the deployed visual read could not separate all remaining dark patches from canopy or terrain shading. These measurements confirm the local rendered change, not removal of all dark discs. No adverse change was visible in the night preview pair.

Separate whole-scene review of the previous #787 production build against TinySFO: **6/10 overall, 6.5 day, 5.5 night**, with no confirmed geometry defect in the four inspected frames. Texture and canopy repetition, soft terrain at close zoom and low night contrast remain. No new whole-scene score was assigned to #789.

## BNCT automated stacking cranes: production verification (2026-12-13)

[#791](https://github.com/dokdo2013/livediorama/pull/791) replaces the BNCT `south-asc` frame with a Blender-baked red box-girder ARMG (648 triangles, 19,856 bytes). The [official BNCT equipment photo](https://www.bnctkorea.com/resources/images/terminal/equipment/img_equip03.jpg) supports the red frame, solid beam, railing and pale sign plates. Dimensions follow the nominal yard layout; bogies and hoist are schematic. Other ASC yards retain their previous frames. The model uses the existing static block bake.

The first clearance check found two overlapping support envelopes. The final layout conservatively retains 27 of 31 candidate poses. Its focused checks report zero stack/support intersections, zero support/support intersections, and zero wet support samples; typecheck and 86 focused tests passed. This is geometric evidence for the tested envelopes, not measured rail alignment.

Final preview ARMG-only ratings were day 3→7.5 and night 2→7. Main `aa6f7139a1b8f11ac4c29a59267bf783506f34b4` passed verify and deploy ([49028517984](https://github.com/dokdo2013/livediorama/actions/runs/49028517984)). The production asset SHA-256 matched main on both hosts: `abe0b3b791e218f368791b11d1ffb78827468efe2e40a932379d5b5c1e609587`. Production day and night captures (`/private/tmp/ld791-post-day.png`, `/private/tmp/ld791-post-night.png`) at `128.812,35.066,2.6` show the same red portals as the final preview, without visible clipping. The feet are hidden by stacks at this angle, so physical ground contact is not independently visible. No new whole-scene score or status change.

## Whole-scene re-review after BNCT ARMG (2026-12-13)

Production bundle `assets/index-BjG4sOCm.js`, main `b02425bafc939a2f1f7605726b6da81e00ba6048` (verify/deploy run 49029310205). Full overview day/night and Gadeokdo/BNCT close frames: `/private/tmp/bnp792-{day,night,hill,yard}.png`; TinySFO reference: `/private/tmp/bnp-tinysfo-loaded.png`. The independent image read scored **5/10 overall, 5.5 day, 4.5 night** (no TinySFO night reference). This is a new holistic read, not the earlier ARMG-only preview score or a controlled measurement of the ARMG change. The scene stays in progress.

- Reclamation tint: the cited orange-brown area still contrasts with the surroundings at night, but the assertion that it skips night tint is contradicted by identical-position samples: (200,900) RGB (216,204,163)→(61,56,47); (100,860) (212,200,160)→(59,53,45). No palette change is justified by that claim alone.
- The two rounded road ends are the known Gadeok Tunnel approaches. The missing terrain-integrated mouths remain a fidelity gap; #760 and #785 did not resolve it. The result is not a new mapped road disconnect.
- Red BNCT equipment is ARMG, not RTG. The image read suspected clips at its legs, but did not resolve ground or rail contact. The #791 support-envelope test found zero intersections with generated stacks in the tested placements; that does not establish all projected contacts.
- Missing daytime mast heads, the apron boundary step and possible distant vessel overlap remain distinct review items. The night report's missing pools is not evidence that the ground-lighting pass is absent: #775 verified pools in separate closer night frames. These frames still show weak night landform separation and sparse surface detail at overview scale.

## Night relief composite: production verification (2026-12-13)

[#794](https://github.com/dokdo2013/livediorama/pull/794), merge `537277efc65f95df1e11721aa9076999c3e7969d`, passed main verify/deploy (49031236925). The Busan New Port night terrain uses one bounded, dimmed terrain image draw in the existing static cache. The daylight asset, shoreline geometry and yard lighting are unchanged. Production served `assets/index-DcmIMtfY.js`.

Same-camera production comparisons (`/private/tmp/ld794-{base,post}-{wide,hill,day}.png`) scored night hill close-up 5.5→6.5 and night overview 6.5→6.5. Contours were easier to follow near Gadeokdo; the reviewer did not see a wide-scale relief gain or a new visible shoreline issue. Two pre-existing bright patches remained. In the same 500 × 700 pixel sample (x=800–1299, y=500–1199), 88.35% of night close-up pixels and 16.25% of night overview pixels changed; the day sample was identical. The night comparisons still include live animation, and the percentages are not a score or scene-wide parity check. The whole-scene TinySFO score was not reassigned.

## Gadeokdo night canopy contrast (2026-12-13)

[#798](https://github.com/dokdo2013/livediorama/pull/798) brightens the upper forest crown in close night views without moving the crowns or changing their shape. Main `bf87a2f9d5c8677018a236f6fe725c0950739c2e` passed verify and deploy (49033593169); production served `assets/index-BbknFsvF.js`.

At `128.83,35.03,1.3` (CLR, manual night theme), the matched preview comparison scored the crowns alone 4→7/10. The deployed image showed the same separation from dark ground; the matched daylight comparison showed no visible change. Captures: `/private/tmp/ld798-{base,pr,post}-{night,day}.png`. Automatic night mode and other cameras were not tested. #796 flattened the crowns and reduced night contrast; #797 preserved the dome but showed no material gain. Neither was merged. No new whole-scene score or completion change.

## Whole-scene review after night canopy update (2026-12-13)

Production bundle `assets/index-BbknFsvF.js`, main `3025e317651d810934636c6f636a65d243719b28`. Read-only review of `/private/tmp/bnp799-{day,night,yard,hill}.png` against `/private/tmp/bnp-tinysfo-loaded.png`: **6/10 overall, 6.5 day, 5.5 night**. The night score has no TinySFO night reference. This is a fresh visual opinion, not a controlled measurement of the canopy change. Largest gaps are close terrain texture, surface detail, and night yard readability. The previously sampled night tint issue was not reproduced as an unchanged material; the localized mast pools verified in #775 need not be legible in the wide view.

The wide road-end candidate near (1355,1395) projects within 31 m of the northern connections of the known Gadeok Tunnel bores ([129308870](https://www.openstreetmap.org/way/129308870), [241191699](https://www.openstreetmap.org/way/241191699)); the second marker at (1395,1330) does not match a road endpoint within 110 m. The western candidate near (850,1772) projects within 15 m of the surface ends of Geoga-daero that connect exactly to the mapped undersea tunnel ways [31610441](https://www.openstreetmap.org/way/31610441) and [241191660](https://www.openstreetmap.org/way/241191660), both `tunnel=yes`, `layer=-1`. These connections are not broken in the source map; entrance detail is still missing in the render. Approximate screenshot coordinates are not a survey of portal geometry. Quay overlap, beam shapes and inland water colour observations were not established as new geometry defects. Scene remains in progress.

## Manual night solar shadows (2026-12-13)

[#801](https://github.com/dokdo2013/livediorama/pull/801) raised the overview pavement-light intensity without enlarging the pools. Same-camera preview review found no meaningful readability gain (night overview 6→6); it closed unmerged. The DGT shadow difference in those captures was not attributed to the intensity change.

[#802](https://github.com/dokdo2013/livediorama/pull/802), `a8d2b8d0e8ba069ba590c08c625ec662ca918b3b`, passed main verify and deploy (49037082753). Both production hosts served `assets/index-C1nDG9AE.js`. Manual maritime night now suppresses the daytime solar cast; crane and ship sprites do not substitute a default directional shadow when there is no solar cast.

At DGT (`128.766,35.078,0.8`, CLR), the long crane shadows crossing the pavement disappeared in the preview and in production, while the local mast pools remained visible. The daytime control preserved visible crane shadows. The container-yard edge was too dark to verify every shadow; automatic theme switching was not tested. The Busan North Port preview showed no apparent lighting or silhouette regression. Evidence: `/private/tmp/ld802-{base,pr,post}-{night,day}.png` and `/private/tmp/ld802-north-{base,pr}.png`. No new TinySFO whole-scene score.

## BNCT parking imagery extent correction (2026-12-13)

[#804](https://github.com/dokdo2013/livediorama/pull/804) uses the actual Esri export extent for the 2400 × 995 source: `128.804,35.06081875,128.822,35.06828125`. The server expanded the requested latitude bounds to match the aspect ratio; using the request bounds had distorted the existing parking trace. Main `11329f432498d4bffbce461c096d5ba064ba42da` passed verify and deploy (49039161059); production served `assets/index-b5Wz4KtU.js`. The matched daytime view (`128.8204,35.0644,2.6`, `/private/tmp/ld804-preview.png` and `/private/tmp/ld804-post.png`) showed the same lot outline and illustrative car placement, without visible overlap with the adjacent building, tracks or road. This does not establish exact field clearance or a new scene score.

The separate pavement candidate south of the tracks matches the vicinity of [OSM way 1149343021](https://www.openstreetmap.org/way/1149343021) and [1149343022](https://www.openstreetmap.org/way/1149343022), still tagged `highway=construction` when checked. Neither an open road nor traffic routing was added.

## Fixed navigation lights (2026-12-13)

[PR #807](https://github.com/dokdo2013/livediorama/pull/807), merge `683bc8274a52d03b06b750cbdacf9c3a938ddb61`, passed [main verify and deploy](https://github.com/dokdo2013/livediorama/actions/runs/49042120938). The map provides fixed light positions and colours but not surveyed sweeping sectors. The change removes synthetic rotating wedges and allows the five mapped fixed-light origins to use point markers even where the water-only buoy check previously hid them. The western and eastern breakwater heads are [OSM 4167256572](https://www.openstreetmap.org/node/4167256572) and [4167256573](https://www.openstreetmap.org/node/4167256573), tagged flashing red and yellow respectively.

Production bundle `assets/index-Dye4BUiP.js`. At `128.7906,35.04797,1.0`, the three night captures show stationary red and yellow markers, observed lit, dim and lit again. Neither those frames nor the night overview showed a sweeping wedge. These few samples do not establish the real flash period, pattern, or synchronization. Captures: `/private/tmp/ld807-post{1,2,3,-wide}.png`. No new whole-scene score.

## BNCT transfer-pad preview and yard alignment (2026-12-13)

[PR #809](https://github.com/dokdo2013/livediorama/pull/809) passed CI but was closed without merging. In the matched daylight view (`128.814,35.064,1.5`, CLR), the reader scored the locality 6.5 before and 5.5 in preview: the trial hatching did not meet the rendered storage-block ends and looked like markings on the access strip. This is not a new whole-scene score.

To distinguish a paint placement error from a yard-layout mismatch, the 225 generated `south-asc` bay footprints on main `be4af1b` were projected back onto the [Esri World Imagery export](https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?bbox=128.804,35.06081875,128.822,35.06828125&bboxSR=4326&imageSR=4326&size=2400,995&format=jpg&f=image), using the actual image extent recorded above. A read-only paired review of the aerial and footprint overlay found that the generated grid stops short of the landside rows, crosses visible row/gantry lanes, and occupies a central paved break. Thirteen approximate transfer-pad centres give apparent neighbouring pitches of about 34–39 m within the two readable groups, versus the generator's nominal 32 m. Along the generator's 170° axis, those centres lie roughly 97–119 m beyond the landside edge of the nearest generated occupied lane. These are sample offsets, not a surveyed block-to-pad correspondence or a single shift to apply to all rows. Evidence: `/private/tmp/bnct-compare.RoIhkf/compare.jpg` and `/private/tmp/ld809-{base,pr}.png`.

Fit individual storage rows, their ends and the central gap from imagery before reconsidering paint. Neither the rejected paint nor the diagnostic changed production geometry or vehicle routing.

## BNCT block pitch and bearing in production (2026-12-13)

[#811](https://github.com/dokdo2013/livediorama/pull/811), merge `7f46629c79e773216c5b6d4ef312f339d8796271`, passed [main verify and deploy](https://github.com/dokdo2013/livediorama/actions/runs/49046505005). Production and preview both served `assets/index-B93LJbWH.js`. For BNCT only, the static yard pitch changed from 32 to 37.5 m and the bearing from 170° to 169°, based on repeated patterns in the Esri export linked above. The existing land and clearance rules are unchanged. Generated bays in this part changed from 225 to 193.

The matched daylight and night preview review (`128.814,35.064,1.5`, CLR) scored the yard locally 4→5 day and 3.5→4.5 night. The wider gaps separate the blocks, but the landside ends remain short and uneven. Overlay intersection with the limited empty-pavement sample decreased from 8 to 5 bays (28.9% to 16.3% of the sample area). This sample is not an established through-corridor and does not warrant a permanent exclusion. In matched production captures the spacing carried over, with no new obvious stack or crane intersection in the inspected crops. Evidence: `/private/tmp/ld811-matched-{base,pr}-{day,night}.png` and `/private/tmp/ld811-post-{day,night}.png`. No transfer paint, routing change, or new whole-scene score.

## BNCT central paving: historical imagery check (2026-12-13)

The [official terminal layout](https://www.bnctkorea.com/terminal/layout) is schematic and does not designate a permanent central gap. Official gallery [photo 15](https://www.bnctkorea.com/upload/gallery/img_gallery15.jpg) corroborates the landside arrangement (truck transfer space at block ends next to an access road), but does not establish its precise footprint. [Photo 18](https://www.bnctkorea.com/upload/gallery/img_gallery18.jpg) shows a much narrower lane between gantries; it could not be matched to the broad Esri strip using fixed landmarks.

As a separate check, the same longitude/latitude sample polygon from the preceding review was placed on ArcGIS World Imagery Wayback zoom-18 mosaics. In the releases dated 2018-06-06 (8249), 2022-06-08 (44710), and 2024-05-09 (52930), the image reader saw container tops within the outlines; in the 2026-05-28 release (10842) the surface appeared bare. These are release dates, not acquisition dates. The mosaics use the same Web Mercator tile grid, but metre-scale registration of the imagery was not independently established. [Wayback viewer](https://livingatlas.arcgis.com/wayback/); comparison: `/private/tmp/bnct-historical.jqAvn5/full-around.jpg`.

The sample is not reliable evidence for a permanent exclusion or road. Keep the generated occupancy and routing unchanged on this evidence. For future geometry changes, use fixed markings and rail alignments to fit the row ends, not the occupied extent in any single image. No new scene score.

## Stack-face lighting preview and quay check (2026-12-13)

[#814](https://github.com/dokdo2013/livediorama/pull/814) tested a bounded, directional night tint on container faces facing existing yard masts. Verify and preview passed. Paired night overview and BNCT/DGT close views did not show a meaningful improvement in yard or stack readability; repeated close captures at the same locale and native pixel scale agreed. Closed without merging. Daylight comparison showed no apparent regression. No production geometry, light levels, or whole-scene score changed. Comparison: `/private/tmp/ld814-native.yNzSHb/pair.jpg`.

The production BNCT and DGT close views still show mast points and localized yard pools. A separate night capture aimed at the BNCT quay (`128.814,35.0684,1.1`, CLR) shows ship-to-shore crane silhouettes and red points at their tops; the land-side crop alone was not evidence of missing cranes. The [official BNCT dusk photograph](https://www.bnctkorea.com/upload/gallery/img_gallery09.jpg) shows ground lighting but is not a brightness reference or a measurement of the light falling on stack faces. The overview's yard contrast remains weak.

## Gadeokdo canopy continuity trials (2026-12-13)

[#816](https://github.com/dokdo2013/livediorama/pull/816) added colour variation to dense WorldCover forest in the terrain bake. Verify and preview passed; the matched daylight, night and overview comparisons and a native-resolution crop showed subtle tonal variation but no meaningful improvement in canopy continuity. It closed unmerged.

[#817](https://github.com/dokdo2013/livediorama/pull/817) tested denser canopy placement in a Gadeokdo close-up window, retaining existing land and obstacle checks. The first preview produced an obvious rectangular density seam. The revised preview (`ff9e99b`) feathered the boundary and reduced visible grid banding, but the overview still showed an artificial dense patch. The same paired review rated local day 5→7, local night 5→6.5, and the overview crop 6→4. The revision passed verify and preview but closed unmerged. Sources: [ESA WorldCover](https://esa-worldcover.org/en/data-access) and the Gadeokdo aerial context above. Captures: `/private/tmp/ld817-v2-review.rv7hrz/pair.jpg`. These are local preview scores, not a new whole-scene verdict. No production asset changed. Future density changes should follow mapped forest stands rather than a camera window.

## WorldCover forest-stand infill in production (2026-12-13)

[#819](https://github.com/dokdo2013/livediorama/pull/819), merge `4ab615b7224d3c4152ed5067719107e23428732f`, passed [main verify and deploy](https://github.com/dokdo2013/livediorama/actions/runs/49055011780). The [ESA WorldCover](https://esa-worldcover.org/en/data-access) tree-cover class constrains the infill instead of the close camera window. The existing 1,800 centres are preserved and 2,400 illustrative centres added. Existing road/building/shore checks and the static ground bake are retained. The preview and both production hosts served `assets/index-DfOT3XiJ.js` and the same versioned map SHA-256 `9a4e5ad032dd911221ab8d490916fa4321b08b1353de511e610046ace1f041da`.

Matched preview review scored Gadeokdo crops wide 6→6.5, close day 5→6, and close night 5→5.5. Separate operational review reproduced the density gain, with no obvious rectangular seam or road/shore encroachment in the visible crops. Individual crowns still read as dots over smooth terrain in places. Workbench ground-bake timing with a stub canvas was 65.5→65.7 ms median in one close framing; ellipse calls increased from 766 to 1,834. The stub measures CPU-side traversal, not browser raster or frame time. Evidence: `/private/tmp/ld819-review.PG8GLA/pair.jpg`, `/private/tmp/ld819-clearance.WIhUtJ/pair.jpg`, `/private/tmp/ld819-post-review.WQqL1l/pair.jpg`. No new whole-scene score.

## Whole-scene review after WorldCover infill (2026-12-13)

Production `assets/index-DfOT3XiJ.js`: matched scene settings (CLR, English), overview day/night, BNCT yard and quay, and Gadeokdo close views, compared by a read-only image reviewer against TinySFO day and [BNCT's dusk photograph](https://www.bnctkorea.com/upload/gallery/img_gallery09.jpg). The long-exposure photo is not a brightness standard. Evidence: `/private/tmp/ld820-whole-{day,night,yard,quay,hill}.png`, `/private/tmp/ld819-post-night.png`, and `/private/tmp/ld820-overall.eRS80U/{day,night}.jpg`.

**Overall approximately 6/10, day 6/10, night 5.5/10.** The overview still reads as a port, but BNCT's apron and rear areas lack surface detail at close range, the Gadeokdo canopy still reads as repeated crowns over smooth ground, and the night scene has weaker pavement and stack separation than the reference. The overview and quay views do show lighting; low contrast does not establish missing fixtures. Bare areas and possible missing buildings were not verified as geometry errors from these crops. This is a new holistic review, not a controlled before/after measurement of the canopy change. Status remains in progress.

## BNCT landside gate canopy evidence

[OSM way 415787392](https://www.openstreetmap.org/way/415787392), tagged `building=roof`, matches a narrow pale roof across the gate lanes in the georeferenced Esri export above. The [official terminal layout](https://www.bnctkorea.com/terminal/layout) lists a gate and [gallery photo 16](https://www.bnctkorea.com/upload/gallery/img_gallery16.jpg) shows the open-sided canopy. A small offset between the mapped and photographed edges has not been attributed to either imagery parallax or mapping error, so the mapped footprint is unchanged. The rendered height, posts and colours are illustrative. No lane routing or lighting is inferred.

### BNCT gate canopy production verification

[#822](https://github.com/dokdo2013/livediorama/pull/822), merge `78e4ad267fd1aae95f7f8959b3c970bf8c9dd756`, passed [main verify and deploy](https://github.com/dokdo2013/livediorama/actions/runs/49058916597). Both production and preview served `assets/index-D8PJ7sFS.js`. In the same-camera daylight and night checks (`128.81677,35.06373,4`, CLR), the selected 340 × 400 px canopy crop matched preview exactly. The separate operational oblique view shows open sides and a row of slender supports, with no visible road or rail overlap or obvious floating. Footing contact could not be established visually at this scale. The revised preview scored 6/10 locally; the preceding paired revision had been rated 5→6. Remaining gaps include the gate pavement and lane markings, exact column placement, and weak overhead/night readability. These are local observations, not a new whole-scene score. Captures: `/private/tmp/bnct-gate-822-post-{day,night,oblique}.png`.

### BNCT gate apron trial

The Esri export above and [official photo 16](https://www.bnctkorea.com/upload/gallery/img_gallery16.jpg) show pavement continuing under and around the gate into the yard. The rail-side break is visible, but there is no separate paved rectangle under the roof. The static fill approximates the approach surface, merges into the existing yard material and leaves the rail corridor clear. It does not mark individual lanes, create a road, or change routing. Source trace: 2× crop of the 2400 × 995 Esri export beginning at pixel (1470,420), extent as documented above.

### BNCT gate apron in production

[#824](https://github.com/dokdo2013/livediorama/pull/824), merge `f515a1128d68ed265cd0629eb62b3f5a377b7516`, passed [main verify and deploy](https://github.com/dokdo2013/livediorama/actions/runs/49060974191). The first preview scored 6/10 locally against the 3/10 bare-ground baseline in the same review, but left a visible sand wedge at the yard join. The revised preview scored 8/10 in a separate local review: the wedge was no longer visible and the rail stayed clear. Production and preview served `assets/index-C58lACnD.js`; matched day and night 600 × 380 px crops at `128.81677,35.06373,4` were pixel-identical. No lane markings or routing changes. This is not a whole-scene reassessment. Evidence: `/private/tmp/ld824-v2-review.Az9zMM/pair.png` and `/private/tmp/ld824-prod-pair.png`.

## DGT automated yard cranes in production

[#826](https://github.com/dokdo2013/livediorama/pull/826), merge `50d248aff8e54dd83776829558e643c5dd3e67af`, passed [main verify and deploy](https://github.com/dokdo2013/livediorama/actions/runs/49062942433). The [DGT equipment photos](https://www.dgtbusan.com/DGT/terminal/equipment) informed the orange braced portal, trolley, white plates and cable reel. Dimensions and positions are illustrative. The Blender mesh has 420 triangles. Production and preview serve `assets/index-BFyGoEfs.js` and identical `yard-dgt-armg.ldm` (13,068 bytes, SHA-256 `3673c8085063a09a62297037c5b20d61d65833921cf8a974974875592f8fe6cd`).

The paired preview scored the local crane depiction 5→6.5 by day and 3→6 at night, without a visible overview regression. A daytime contrast difference in the initial deployed comparison did not reproduce in successive same-camera recaptures: the sampled 550 × 380 px crop then matched exactly, as did the original night crop. Geometry tests for 51 DGT machines found no sampled support points over water and no support collisions with stacks or other supports. The images did not establish ground contact because the lower legs were obscured by stacks. Night contrast and visible wheel detail remain limited. Evidence: `/private/tmp/ld826-review.aupIey/views.jpg`, `/private/tmp/ld826-sync-{pr,prod}.png`, and `/private/tmp/ld826-post-review.0QNOSu/pair.jpg`. No new whole-scene score.

## Whole-scene review after the BNCT apron and DGT ARMG (2026-12-13)

On production `assets/index-BFyGoEfs.js`, a read-only image review of separate daytime and nighttime overviews and BNCT, DGT and Gadeokdo close-ups rated the scene **6/10 overall (day 5.5, night 6.5)** against TinySFO's daytime detail. There was no TinySFO night capture in this comparison. These are fresh visual scores rather than controlled before/after scores for either change.

A much smaller composite had scored 4.5 overall and described DGT as a single slab and BNCT's rear features as absent. A larger crop shows distinct DGT stack groups and night mast pools, and rail, a road, a building and parking behind BNCT. Keep the readability findings, not those inferred absences. No geometry error was confirmed by these frames; thinner blue/grey lines and apparent overlaps are candidates, not verified defects. The main gaps remain the readability of yard block gaps, flat close-up surfaces, repeated crowns, and weak contrast on night stacks. Status remains in progress. Review captures: `/private/tmp/bnp827-full.OltbG1/` and `/private/tmp/ld827-native.skEhOj/detail.jpg`.

## DGT storage-row length trial

[#829](https://github.com/dokdo2013/livediorama/pull/829) tested a 300 to 400 m nominal run length in the main DGT yard. In an Esri footprint overlay, the existing generated bays stop short of visible stacks toward the quay. This is evidence of a difference in coverage, not a survey of fixed stack limits. The [official layout](https://www.dgtbusan.com/DGT/terminal/layout) and georeferenced imagery did not establish a permanent exclusion; several wide east–west bands show repeated slot markings, and one is partly occupied in the Wayback comparisons.

The trial passed verify and preview, but matched day and night images after loading scored **6→5/10 locally**: rows and orange ARMG frames were harder to distinguish, and the upper apron looked narrower. Apparent stack/gantry overlaps were not confirmed as physical intersections. Closed without merging. No change to the operating yard, routing or whole-scene score. Evidence: `/private/tmp/dgt-overlay.VjuAGg/compare.jpg`, `/private/tmp/dgt-crossband.FmwTOA/` and `/private/tmp/dgt829-ready.Y3BRon/pair.jpg`.

## Gadeokhaean-ro west canal bank

The blue taper in the BNCT landside view matches [OSM canal 574811534](https://www.openstreetmap.org/way/574811534). The two apparent road stubs belong to [Gadeokhaean-ro, way 241191695](https://www.openstreetmap.org/way/241191695), which the map records as continuous here. [Esri imagery](https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?bbox=128.8106,35.05945,128.8146,35.06105&bboxSR=4326&imageSR=4326&size=1000,400&format=jpg&f=image) shows the surface road beside the canal, rather than crossing its visible open section. The existing 12 m over-water cutoff removed the dry bank road from the static draw. This change uses the road casing half-width for the identified bank segment against that canal only. The water polygon, off-bank clipping, road geometry and traffic routing are unchanged. The narrow eastward feature was not surveyed or added.

### Gadeokhaean-ro canal bank in production

[#831](https://github.com/dokdo2013/livediorama/pull/831), merge `8b8a055f8f37c5fe8a6c5354c8faa5181e425a75`, passed [main verify and deploy](https://github.com/dokdo2013/livediorama/actions/runs/49068645207). The matched daytime view (`128.8126,35.06025,3`, CLR) shows the previously interrupted road continuing along the north bank. The 1000 × 400 px crop matched between production and preview, both serving `assets/index-B6G2SBdt.js`. The road and canal are visually separate at this scale; slight contact between their outlines at the tapered end was not resolved. No water geometry or routing changed. Evidence: `/private/tmp/ld831-{base,pr,post}.png`. This is not a new whole-scene score.

## Southern reclamation surface preview outcome

The [Esri export](https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?bbox=128.751,35.0605,128.7675,35.078&bboxSR=4326&imageSR=4326&size=990,1050&format=jpg&f=image) over the southern construction polygon shows branching tonal patterns, not a uniform plot grid. Two [Wayback](https://livingatlas.arcgis.com/wayback/) releases showed broadly similar branching but not identical fine branches. The imagery does not establish current water extent, and a straight mosaic edge was excluded from the reference.

[#833](https://github.com/dokdo2013/livediorama/pull/833) replaced the plot strokes on that one polygon with a coarse tonal trace. Verify and preview passed, but the paired local review found a trade-off: daytime resemblance to the aerial's coarse pattern improved 3→5/10, while the surface's readability as soil fell 6→4/10. The continuous grey V read as a road or smear, and the rest of the fill lost detail. Night and wide views showed no discernible improvement. Closed without merging. Production terrain, water and routing were unchanged. Evidence: `/private/tmp/ld833-review.DvdpgL/pair.jpg` and `/private/tmp/bnp-fill-history.lFcs29/history.jpg`.

## Attempts audit after #831 (2026-12-13)

Production `assets/index-B6G2SBdt.js` (main `5a6dce9`, after #831). A fresh read-only image review of day/night overviews and BNCT, DGT and Gadeokdo close views against TinySFO (`/private/tmp/bnp835-review.6sx7BU/`) scored **5/10 overall, day 5.5, night 4.5**. Confirmed geometry defects: **none**. The candidates were checked at zoom 4 with the panel collapsed (`/private/tmp/bnp835-armg.EJuQa3/`): every BNCT and DGT yard gantry shows two legs (no floating beams), the white chevrons with grey ovals are birds with their shadows, and crane/ship overlaps are perspective with legs on the quay. Unresolved but not established as defects: leg-to-ground contact hidden by stacks, gantry shadows, and light-pole bases.

The whole-scene score has stayed between 5 and 7 since 2026-12-12 (#757: day 7/night 6; #792: 5; #799: 6; #819: 6; #826: 6; now 5). Local changes that each scored better in matched previews did not move it. The scene stays **in progress**: refuting individual candidates does not overrule the whole-scene score. Attempts so far against the gaps that keep it below 7:

1. **Ground surface (flat yards and reclamation).** Construction fill tint and night tint (#486, #540, merged). Imagery-derived BNCT transfer-pad hatching [#809](https://github.com/dokdo2013/livediorama/pull/809): local 6.5→5.5, closed. Aerial-traced tonal bands on the southern fill [#833](https://github.com/dokdo2013/livediorama/pull/833): resemblance 3→5 but soil readability 6→4, closed. *Blocker:* at overview scale, procedural markings derived from imagery read as roads or stray paint. Photoreal ground would mean baking aerial imagery into the product, and the Esri/Wayback imagery used as evidence is not licensed for that.
2. **Yard readability (stacks, aisles, equipment).** Top/side faces on blocks (#536), BNCT block bearing and pitch from imagery (#811, close 4→5), RTG Blender mesh (#761), BNCT ARMG and DGT orange ARMG Blender models (#826, local day 5→6.5, night 3→6), gate canopy and apron (#822, #824). DGT row-length extension [#829](https://github.com/dokdo2013/livediorama/pull/829): 6→5, closed. *Blocker:* at the default camera a block is a few pixels wide, so adding stack length or equipment reduces aisle contrast rather than adding detail. Merged equipment models are readable only at zoom ≥1.5.
3. **Vegetation and terrain (Gadeokdo).** DEM relief (#61) and 5 m terrain raster, WorldCover forest-stand infill (#819, 5→6), night relief composite (#794, hill 5.5→6.5), night crown contrast (#798, crowns 4→7). Flattened crowns (#796, worse) and dome tweak (#797, no gain): closed. *Blocker:* the repeated-crown look comes from the shared tree sprite set. Replacing it would affect every scene, which is outside a one-scene PR.
4. **Night.** Yard lamp parameters (#442): measured no effect, because the yard sits at the left of the default view. Localised mast pools (#775, verified at close range), crane boom glow and obstruction lights (#448, #449). *Blocker:* reviewers score the overview, where pools are sub-pixel. The remaining look is a uniform navy grade, and changing it would alter all night scenes.

Remaining gaps (unchanged): flat close-range surfaces, sparse generic warehouse and depot buildings, no lane or berth markings or truck queues, flat water and quay faces, repetitive canopy, and weak night stack separation.

## Yard equipment survey by terminal (2026-12-13)

Esri World Imagery exports, about 400 m wide and north-up (`/private/tmp/bnp-equip.DALphd/`), read without operator names:

- **North container terminal** (crops at 128.792, 128.808 and 128.826, lat 35.0805): yellow to pale-cream RTGs spanning east–west blocks parallel to the quay, about 12–15 per crop. Rendered as the `yard-rtg` Blender mesh with the default RTG yellow.
- **South terminal east** (128.827, 35.0685): yellow RTGs parallel to the quay, about 10. The quay cranes are salmon/red-orange. Rendered as `yard-rtg`.
- **BNCT** (128.813, 35.067): pink/salmon-red gantries spanning blocks perpendicular to the quay, with transfer strips at the quay ends, about 14. Rendered as the `yard-bnct-armg` mesh.
- **BCT** (128.800, 35.064): **orange** rail-mounted stacking cranes perpendicular to the quay, with striped transfer zones, about 15–20. The ledger previously drew them with BNCT's pink procedural frame; now they use the orange `yard-dgt-armg` Blender mesh.
- **DGT** (128.772, 35.076): orange/salmon gantries perpendicular to the east quay, about 19, several per block. Rendered as `yard-dgt-armg`.

The BCT change re-uses the existing static sprite cache. No per-frame geometry was added. The support-clearance test (`tests/bnct-armg-clearance.test.ts`) now covers the BCT machines too.

### BCT ARMG in production, and conflicting poses slide instead of dropping

[#837](https://github.com/dokdo2013/livediorama/pull/837), merge `5ce240b9338c64195c93755c02120db32e342108`, passed main verify and deploy (run 49073995657). Production served `assets/index-C-XFREqK.js`. The preview review scored the BCT view day 6→7.5, close 5.5→7 and night 6→7. The production after-review confirmed orange 3D frames on the BCT blocks with no confirmed overlap or floating geometry, scoring day 6.5→7, close 6→7 and night 6→6.5. Neither comparison used matching cameras: the "before" captures had a narrower viewport. The production review also found four blocks with no gantry. The cause was measured, not guessed: the ARMG envelope check dropped 6 of the 30 generated BCT poses (24 drawn, compared with 30 before #837). Poses on adjacent blocks were abreast on nearly coincident rails. Now a conflicting pose travels along its own rails, within the stacked part of its block, to the nearest clear spot, and is dropped only when no clear spot exists. With this change, BCT draws all 30, BNCT 27 and DGT 81. Support clearance is unchanged: wet 0, stack hits 0, support hits 0. Evidence: `/private/tmp/ld837-post.RIMkq7/`.

## Gadeok land tunnel bores from OSM (2026-12-13)

The whole-scene review after #838 (`/private/tmp/bnp839-review.PZHywU/`, 4.5/10 overall, day 5, night 4) confirmed one geometry defect: in the `128.83,35.03,1.3` view, the two raised Geoga-daero approaches end in rounded caps in mid-air. The OSM API shows that ways [129308870](https://www.openstreetmap.org/way/129308870) and [241191699](https://www.openstreetmap.org/way/241191699) are the tunnel bores themselves (`tunnel=yes`, `layer=-1`). They run from the south mouths at about 35.0357/35.0361 to the north mouths at about 35.0482/35.0487, joining the surface ways 415770217/31610418 and 241191665/129308869. The scene map had no `tunnels` layer: it was generated before the tunnel layer existed, and Overpass now refuses this host. So the two bores are added to `map-osm.json` from the OSM API geometry, and the map URL version is bumped. The existing tunnel pass draws the covered alignment as a faint dashed line, with dark mouths at both ends, in the static ground layer. This is a different mechanism from #760 (an isolated frame) and #785 (cover panels). A test checks that both bores join road ends within 15 m and stay on land.

### Gadeok tunnel in production, and the night dash tone

[#839](https://github.com/dokdo2013/livediorama/pull/839), merge `e3ee18706345668aa8b4e891d8e06fde1338a55d`, passed main verify and deploy (run 49076635312). Production served `assets/index-DkegsdqI.js`. In the preview review, local scores went hill 5→7.5, close 4→7 and night 5→6, and the floating caps now read as tunnel entries. The production after-review at `128.827,35.0356,2.6` and `128.83,35.03,1.3` confirmed that both approaches end at dark portal mouths (`/private/tmp/ld840-review.MQQzLp/`). The mouths still sit on flat ground short of the slope, with no headwall or cut.

[#840](https://github.com/dokdo2013/livediorama/pull/840) darkens the dashes at night only, to a shade below the ground at alpha 0.2. The first revision also lowered the day alpha from 0.34 to 0.24. The dashes then vanished over the Gadeokdo canopy (hill 6.5→5.5), so the day tone was restored. In the final same-host preview, night improved from about 5 to 7 and the hill view was unchanged at 8. The dashes stay readable near the mouths and fade across the hill at night (`/private/tmp/ld840b-review.5Vdvuf/`). This also applies to the Shanghai Yangshan tunnels. It is not a new whole-scene score.

## Construction fill night hue (2026-12-13)

Whole-scene review after #840 (`/private/tmp/bnp842-review.y43FaZ/`, production `assets/index-B9l5daRc.js`): **5/10 overall, day 5.5, night 4.5**, no confirmed geometry defect. Like the two reviews before it, it singled out the reclaimed fill west of DGT as staying orange-brown at night. It is darkened, but it keeps its hue: same-pixel samples are day (214,202,162) → night (60,55,46), while the surrounding night ground is (43,50,61). The night end of the construction fill mix changes from the warm earth `#3B352A` to a neutral `#3A3D42`. Daylight colour is unchanged.
## Crane floodlight on the night water (2026-12-13)

The last three whole-scene reviews described the night basin as one flat teal, with "no light reflected under the crane glows". Each seaward quay crane now gets a soft warm pool on the water off its boom, centred 0.45 × outreach beyond the waterside rail, elongated seaward, and drawn only where that point is water. The pool is part of the static night ground layer, so berthed hulls and the per-frame crane glow draw over it. The pool positions are computed once per layer. A test checks that every pool is on water and that there is at most one per STS crane.

The first revision centred the pool at 0.45 × outreach with radius 46 m and core alpha 0.2. The preview review scored it unchanged (BNCT night 6.5→6.5, wide 6.5→6.5): berthed hulls covered most pools, and the rest blended into the existing crane halos. The revision moves the centre to just past the boom tip (0.95 × outreach), with radius 62 m and core alpha 0.32.

## Whole-scene review after the night fill and water pools (2026-12-13)

[#842](https://github.com/dokdo2013/livediorama/pull/842) (merge `de22516f8e5f820438b558f4aefd9d29942fc7b7`, run 49078817810) and [#843](https://github.com/dokdo2013/livediorama/pull/843) (merge `8f77bf014b0d5deb2e67f6f28fee9882dd9e8d5b`, run 49079531945) passed main verify and deploy. Production served `assets/index-CRtTd8ri.js`. The #842 preview review scored night 8 and day 9 for the fill alone. The #843 revision scored DGT night 6.5→7.5, with BNCT night and the night overview unchanged at 7. The first #843 revision, a pool at 0.45 × outreach, showed no change and was replaced. The production DGT night view matched the #843 preview pools.

A fresh read-only production review of day and night overviews, BNCT day and night, DGT night, and Gadeokdo day and night against TinySFO (`/private/tmp/bnp844-review.eh8i60/`) scored **5.5/10 overall, day 5, night 6**. The reviewer reported one confirmed defect: neighbouring DGT quay cranes overlapping. Measured on main `8f77bf0`, the 9 DGT STS cranes (all `large`, leg footprint 18 m along the quay) are at least 30.1 m apart along the quay, so no leg footprints overlap. The apparent tangle comes from tall frames overlapping in the oblique view. The geometry defect count stays at none. Remaining candidates: yard-crane legs against stack edges (the clearance tests report 0 hits), the bright bar at the north-west corner of the DGT reclamation, and tree scale against containers. The top gaps are unchanged: flat empty backland and reclamation by day, bare north hills, flat water, little road and town lighting, and over-bright tree crowns at night. Status remains in progress.

## Forest canopy in the terrain margin (2026-12-13)

The last three whole-scene reviews named the bare north and north-west hills as a top daytime gap. They lie outside the map bbox (north of 35.098), but the terrain image is drawn 20 % beyond the bbox on every side (`TERRAIN_MARGIN_FRAC`), so the default overview shows them as smooth hillshade with no canopy. ESA WorldCover 2021 (`/private/tmp/wc-bnp`) measures 43–60 % tree cover (class 10) in most of that northern band and 91–97 % in several 0.01° cells near 35.110–35.115, against 0 canopy centres before this change. `scripts/bake_busan_forest.py` now runs the same five-sample interior-vote rule over the margin band only (46 m grid, 26 m minimum spacing, cap 2,000) and appends those centres after the unchanged 4,200 bbox centres. Result: 1,841 north, 455 west, 33 east and 6 south (bytes of the bbox prefix and all other layers are identical). After the existing land, shore and road/building checks, the layer plants 5,776 clusters, 1,837 of them north of the bbox. The map URL version is bumped. Layer construction on the workbench: median 337→461 ms (5 runs), a one-time cost at scene load. The static ground bake draws the extra crowns once.

### Margin canopy in production

[#845](https://github.com/dokdo2013/livediorama/pull/845), merge `b1e3f8b626077ccb30a2941983606254a626dc0a`, passed main verify and deploy (run 49081647707). Production served `assets/index-CgRhswhf.js` with 6,200 canopy centres in the versioned map. The preview review scored day overview 7→8, night overview 7→7.5 and the northern hills at `128.80,35.105,1.2` 4→6.5 (`/private/tmp/ld845-review.rQUoj7/`). It found no straight density edge and no crowns on roads, buildings, water, the port or the reclamation, and the new crowns do not glow at night. The production after-capture matched the preview (`/private/tmp/ld845-post.CYrXG8/`). Remaining weaknesses: close up, the margin stands read as evenly spaced parkland rather than closed forest; a few crowns touch unmapped hill tracks; and the grey-green crowns are lighter than the dark lower slopes. The reviewer read that last point as "pale shadow discs", but an enlarged crop shows the shadows are darker than the ground (`/private/tmp/ld845-disc-crop.png`). This is not a new whole-scene score.
## OSM minor streets (2026-12-13)

The whole-scene reviews keep describing the apartment districts as boxes "on bare ground" with no street grid. The scene map kept only tertiary and above. OSM API extracts of the bbox (`/private/tmp/bnp-osm.jJHbDS/`) contain 376 residential, 85 service, 8 unclassified and 2 living-street ways, 171.6 km clipped to the bbox, after skipping tunnels, bridges, areas, driveways and parking aisles. `scripts/add_minor_roads.py` writes them to a separate `minorRoads` layer. The renderer draws them thin (5 m, service 3.6 m) under the main roads in the static ground layer, clipped off the water by the existing road clipping. They also act as forest obstacles, which removes 101 canopy clusters from streets (5,776→5,675). They are not used for traffic, street lamps, crosswalks or yard clearances. The map URL version is bumped.

## OSM farmland and orchards on Gadeokdo (2026-12-13)

The #847 preview review said Gadeokdo's flat lowland, now carrying its minor streets, read as "a ghost street plan". OSM has 19 farmland ways and 1 orchard there (about 200 ha, for example [w415774451](https://www.openstreetmap.org/way/415774451), 48.7 ha). The scene map had dropped them. `scripts/add_farmland.py` adds them to `landuse` from the same OSM API extracts. The renderer gives `farmland` and `orchard` a dry-field or orchard tone mixed with the park colour. Like the construction fill after #842, the tone follows the night level toward a neutral dark. Thin furrow rows run along each field's longest edge every 8 m (orchard rows: dashes every 6 m), are drawn after the feathered land-use composite, and are skipped below 3 px spacing. No other scene has these kinds, which a test checks. The map URL version is bumped.

The first preview review scored Gadeokdo south 6→7, Gadeokdo north 7.5 (from 6), night 6→6 and the overview unchanged at 8 (`/private/tmp/ld848-review.SZPpTU/`). It found no fields on water or roads. It did find existing canopy clusters standing in the middle of fields, and the night field tone slightly warm against the cool grade. The revision skips canopy clusters inside farmland polygons (orchards keep theirs) and moves the night end of the field tone to a cooler `#2C3238`. Very large fields still show one furrow direction with no plot breaks.

## Minor streets kept off the yards (2026-12-13)

Production review after #848 (`assets/index-BfQUF573.js`, `/private/tmp/bnp849-review.Muz9ht/`): **5.5/10 overall, day 6, night 5**. The one confirmed defect was a BNCT terminal road that disappears under the white reefer block and reappears on the other side. It is OSM service way [w415867542](https://www.openstreetmap.org/way/415867542), one of the #847 minor streets, drawn under the generated yard. The OSM internal ways of the container terminals do not follow the generated stack layout, and several in the north and south terminals are tagged `residential`. A minor street that touches any generated block, bay or stack is now left out: 471→428 ways. All 43 removed ways are inside the terminals (lat 35.080–35.083 north, 35.062–35.072 south and BNCT). Town streets are unchanged. A test checks that no minor street runs under a yard prism.

## Terrain bake without the 30 m facets (2026-12-13)

The review after #848 called out "blocky raster steps" in the northern hillshade and "stair-stepped" field edges. The bake reproduces the committed overlay (`--px-m 5 --contour-detail --soft-shadows`, max channel difference 50 from WebP loss, mean 0.42). It upsamples the 30 m GLO-30 analysis grid bilinearly, and only blurs 1.5 px (7.5 m) afterwards. Bilinear interpolation is continuous but its slope jumps at every cell edge, and the hillshade is a slope image, so the 30 m cells showed as facets. Land-cover classes are 10 m cells feathered by 0.8 px (4 m), which left 2-pixel stairs on the 5 m grid. Both blurs are now set in metres: 17.5 m for the elevation and 8 m for the cover classes. Same flags, same bounds and size (2,986 × 3,304); bytes 948,722→908,452. An enlarged before/after crop review (`/private/tmp/bnp-terrain-cmp.T0nlCy/`) scored the northern tiles 5→7 and 4→7 with ridges and contours intact, and the Gadeokdo control unchanged at 8. Some grid-aligned shading edges remain softer but visible. The terrain URL version is bumped.

### Smoothed terrain in production, measured at matched resolution

[#851](https://github.com/dokdo2013/livediorama/pull/851), merge `fa3a37cb97b6e5f34aad7a1b76a39e395f7df679`, passed main verify and deploy (run 49086565803). Production `assets/index-CR74UtpE.js` requests `terrain.webp?v=smooth-relief-1` (908,452 bytes, the new bake). The preview review scored the northern views 6→8 and 5→7.5, with night unchanged at 7 (`/private/tmp/ld851-review.uVe36p/`). Those pairs were not matched: `diorama24.live` captures at 1075 × 1316 in this browser, while `*.livediorama.pages.dev` captures at 1680 × 2056, so part of the difference was framing. A matched pair on the same host type (`pr-850` before #851 vs `livediorama.pages.dev` after, both 1680 × 2056, `/private/tmp/ld851z-{old,new}-{n1,n2}.png`) differs by a mean of 0.8–0.9 levels per pixel; only 0.03–0.15 % of pixels change by more than 8 levels. The bake change is real in the asset (mean 2–7 levels in the northern crops) but subtle on screen. Treat the preview scores as an upper bound. This is not a new whole-scene score. Future paired captures should use `livediorama.pages.dev` as the production side.

## Ungdong warehouses from imagery (2026-12-13)

The reviews call the DGT backland "nearly empty apart from a few boxes". In a production capture at `128.778,35.092,1.5` (`/private/tmp/bnp-dgtback-prod.png`), the render drew 9 boxes on the west bank of the canal, where the Esri imagery shows about 28 large warehouses (`/private/tmp/bnp-backland.VH115E/dgtback.jpg`, `wide.jpg`). OSM maps only some of them. 26 roof outlines were read from two Esri exports and checked on an overlay against the map's buildings (red) and roads (yellow); the overlay showed the existing outlines aligned with their roofs. Boxes that the narrower export cut at its edge were remeasured on the wider one. `scripts/add_imagery_buildings.py` adds them as `industrial` buildings tagged `src: esri-imagery-2026-12-13`. A box is skipped if it overlaps a mapped building or is crossed by a mapped road (4 m inset): 25 were added and 1 was already mapped. Positions are axis-aligned and illustrative to about 10–25 m, and heights use the renderer's industrial default. The empty BNCT backland is left as it is: the imagery shows graded, unbuilt parcels with no parking or warehouses (`bnctback.jpg`). The map URL version is bumped.

## Whole-scene review after the Ungdong warehouses (2026-12-13)

[#853](https://github.com/dokdo2013/livediorama/pull/853), merge `3aca63dadf6d2ac8f7f807c69ffb51914c4e8949`, passed main verify and deploy (run 49088817642). `livediorama.pages.dev` served `assets/index-iksdXsyL.js`. The #853 preview review, with both sides captured at 1680 px, scored the Ungdong close view 3→7.5, the day overview 6→7.5 and the night overview 6.5→7 (`/private/tmp/ld853-review.xWZ2Xk/`). The production Ungdong view matched the preview one for one.

The fresh whole-scene review used the same capture resolution (`/private/tmp/bnp854-review.6oCKF8/`: Ungdong, day/night overviews, BNCT day/night, DGT night, Gadeokdo, northern hills, against TinySFO). It scored **5.5/10 overall, day 6, night 5**. It reported one confirmed defect: an expressway deck "stopping in open air" at the northern Gadeok tunnel mouths. A 3× crop (`/private/tmp/bnp854-portal.LAfvX4/`) shows both carriageways ending directly at the dark mouth bars, with no gap and no cast shadow beyond them. The connecting OSM ways are surface trunk roads, not bridges. What remains is the known portal-styling limit (#760, #785): the mouth reads as a flat end cap rather than an opening cut into a slope. The geometry defect count stays at none. Candidates (touching warehouse pairs, quay cranes near ship superstructures, a light pole beside a stack) were not established. Ranked gaps: flat empty ground and aprons, identical warehouse boxes, tree scale and variety, night road and yard lighting, and no apron vehicles. Status remains in progress.
## Ungdong roof colours from imagery (2026-12-13)

The review after #853 ranked "identical warehouse boxes" second among the gaps: all ~35 Ungdong warehouses shared the regional roof tone. The Esri export of the district shows grey, dark solar, white, orange, blue and purple roofs. `scripts/add_roof_colours.py` samples the median colour inside the inner 60 % of each industrial footprint (12 × 12 samples), mixes it 35 % toward a neutral grey, clamps lightness to 0.42–0.78 and saturation to 0.32, and writes `roofColour`. Buildings that already have a mapped colour are untouched. 43 buildings in the export extent (128.758–128.792, 35.0813–35.1000) got a colour; walls follow from the roof through the existing `shadeWallFrom`, and night uses the existing `mappedTone`. A test bounds brightness and saturation and checks the colours vary. The map URL version is bumped.

The first preview review (`/private/tmp/ld855-review.qxxWmR/`, both sides at 1680 px) scored the Ungdong close view 6→8.5 and the day overview 7→7.5, with roofs matching their aerial counterparts (orange, dark solar, white, purple-blue). Night fell 7→6: mapped roof colours were only darkened, so warm roofs stayed olive or maroon in the navy grade and dark solar roofs went below the ground. Mapped roof colours now pull toward the night building tone (62 % at full night, 30 % at dusk), keeping a trace of their own colour. This path also covers Hamburg's 92 OSM-mapped roof colours.


## Street lamps along the whole road (2026-12-13)

The latest whole-scene reviews say the roads are unlit at night apart from the bridge and the interchange. Measured on main: Busan New Port had 256 street lamps over 103.9 km of drivable road chains, one per ~400 m. 82.9 km of that road is in surface edges longer than 110 m. Lamps were placed only at chain vertices 55 m or more apart, but `buildChain` subdivides only raised edges, and OSM ways are node-sparse, so long straight roads got one lamp at each end and nothing between. Lamps now walk each chain's length. The spacing is 55 m, widened to keep at most ~2,400 per scene so every road shares the budget. The old 1,800 cap spent its budget on the first chains in order. A lamp is skipped on raised decks, which keep their own deck lights, and on drawn water. Counts: Busan New Port 256→1,635, Busan North Port 711→1,920, Hamburg 552→1,008, Singapore 1,327→2,023. The pools are still drawn in the static night layer only from zoom 0.25.
## Ungdong roof colours in production (2026-12-13)

[#855](https://github.com/dokdo2013/livediorama/pull/855), merge `5faf221dcd68eabec2dd36eddc54a4693f181d2c`, passed main verify and deploy (run 49090946558). `livediorama.pages.dev` served `assets/index-BlMVPBVG.js`. The revision preview review (`/private/tmp/ld855b-review.nUM5zb/`) scored Ungdong night 6 (base) → 3 (first revision) → 8, with day unchanged from the first revision (close 8.5, overview 7.5). The Hamburg night overview stayed at 7 with no visible change at that distance. Production matched the preview by day and at night at the same resolution (`/private/tmp/ld855-post.Ikob9v/`). The three terracotta roofs keep a faint reddish cast at night. This is not a new whole-scene score.

## Street lamps in production and whole-scene review after the street lamps (2026-12-13)

[#857](https://github.com/dokdo2013/livediorama/pull/857), merge `30bc54b44fbc2f1d5e3c38183381733da8a4f8d6`, passed main verify and deploy (run 49092212665). `livediorama.pages.dev` served `assets/index-CPo00ASp.js`. The paired preview night review (`/private/tmp/ld857-review.1MToqU/`) scored Ungdong 5.5→7, Gadeokdo hill 6→7, Busan North Port 7.5→8 and BNCT 7→7. It found no lamps on water, yards or forest. At Busan North Port's wide zoom the evenly spaced pools read slightly as a bead chain. Production matched the preview in Ungdong and on the hill (`/private/tmp/ld857-post.ZwCaJk/`). Minor streets and terminal-internal roads still have no lamps.

A fresh whole-scene review at the same resolution (`/private/tmp/bnp858-review.7vmgiD/`) scored **5.3/10 overall, day 5.6, night 4.9**, with no confirmed geometry defect. Its ranked gaps: tree crowns about 2–3× too large and all the same shape, over blurry terrain; flat hinterland lots and bare aprons; night stacks going near-black, dark minor roads and no water reflections; no apron vehicles or markings; plain warehouse roofs. Candidates to check later: touching Ungdong warehouse pairs, the "Ungdong Logistics" label sitting on the apartment towers, and the "DGT Automated (T7)" label placed off the yard. The whole-scene score moves within reviewer variance (5–6 since #831), and local paired gains have not lifted it. Status remains in progress.
## Canopy clusters split into smaller crowns at close zoom (2026-12-13)

The whole-scene review after #857 ranked tree scale first: crowns of 35–45 px at zoom 1.5, about the width of a container block, all the same dome. A canopy-cluster centre stands for a forest patch: its radius is 12–18 m. From zoom 0.5 each cluster is now drawn as three smaller crowns around its centre (radius 0.44–0.60 of the cluster, height 0.78–1.12, tone ±10 %), which cover the same patch. Below zoom 0.5 the single dome stays, because the split crowns would be under a pixel at the overview; the default overview is unchanged. Only Busan New Port carries canopy clusters. This is draw-time only, in the static ground bake: the data and the cluster tests are unchanged. Earlier canopy attempts that changed density inside a camera window (#817) or baked tone variation into the terrain were rejected. This attempt changes crown size and shape at the scene's existing positions.

The first preview review (`/private/tmp/ld859-review.C57Ch0/`) scored Gadeokdo day 6→7.5, northern hills 6→7.5, BNCT 6.5→7.5 and the hill at night 5.5→6, with the overview unchanged at 8. It noted a repeated three-lobed "clover" shape, cover reduced to about 65–75 % of the old dome, and speckled bright crowns at night. The revision draws 2, 3 or 4 crowns per cluster with an uneven spread, sizes them to cover the old dome's ground, and gives the split crowns a third of the night crown highlight.

## Night stacks keep their colour (2026-12-13)

Both whole-scene reviews after #853 and #857 described the yards at night as near-black. Measured on production (`/private/tmp/bnp-stack-{night,day}.png`): a red stack at day (132, 95, 82) renders at night as (53, 40, 36), while the night ground beside it is (44, 52, 64). The stacks were darker than the ground and their colour had gone. Night stacks are now shaded to 0.55 of their day tone instead of 0.42 (stripes and unstriped blocks alike, and the default stack tone rises to `#41526A`). A test checks that a red container stays red, sits above the night ground in brightness and stays below 70 % of its day brightness. The change is in the static night bake.

## Whole-scene review after #861 and the uniform night stack tone (2026-12-13)

[#861](https://github.com/dokdo2013/livediorama/pull/861), merge `f0ce7f2a604202d06a1a52f93835f79e05299b62`, passed main verify and deploy (run 49096024518). `livediorama.pages.dev` served `assets/index-D7QznQEn.js`. The paired preview review scored the BNCT yard at zoom 3 6→7.5, zoom 1.5 6→6.5, and the night overview unchanged at 7, with pixel samples showing stacks above the night ground (for example (91,70,56) and (112,112,107) against a (45,53,65) ground).

A fresh whole-scene review (`/private/tmp/bnp862-review.hSXfxR/`) scored **5.5/10 overall, day 5.5, night 6.0**, with no confirmed geometry defect. It reported the PNIT stacks turning uniformly blue at night. Cause: a generated block without bay stripes took one fixed night tone regardless of its own colour. Blocks that carry a colour now keep it at the same night shade, and the fixed tone is the fallback only. A test checks that plain blocks carry many colours in Busan New Port and Busan North Port. Remaining ranked gaps: apron and reclaimed-land ground detail, terminal vehicles, plain warehouse roofs, terrain and water, and road lighting coverage beyond the main roads.

## Lamps on the town and terminal lanes (2026-12-13)

#857 lit the main drivable roads, and the reviews after it still said "most roads are dark" and "the Ungdong grid is unlit" (#858, #862). The OSM minor-street layer from #847 (428 ways in Busan New Port) now carries its own lamps: one every 110 m or more, on alternating sides (service lanes 5 m, others 7 m), skipped on drawn water, and capped at 900 lamps so the total stays under 3,000. The town grid reads as lit streets without competing with the arterial rows. A test checks that the minor grid is lit near most of its lanes, that the total stays bounded and that no lamp stands on water.

## Crane reflection on the water: attempt closed (2026-12-13)

Four revisions of [#864](https://github.com/dokdo2013/livediorama/pull/864) tried to replace the round crane glow with a reflection on the water, and every one was rejected in preview review. Production was never changed.

1. A hand-built streak past the boom tip: "hard-edged floating shapes, one drawn on land" (a crane's boom axis pointed inland).
2. Probing the water along the boom axis and drawing the contiguous wet run: no land spill, but in the close quay view the run headed away from the camera and read as a vertical light pillar (overview 8/10, close 3/10).
3. Routing the run toward the viewer: the close view then showed nothing, because from the land side the water lies beyond the quay and a viewer-side run falls on the apron.
4. Capping the drawn run by its length on screen (46 px): no pillar and no land spill, but the effect is invisible under the existing crane glow at both DGT and BNCT.

*Blocker:* the scene cameras look from the land side, so a seaward reflection has almost no water in front of the crane and a viewer-side one lands on the quay. Making the effect read would mean either moving the default cameras offshore or raising the glow above the level the night reviews already accepted. The round glow stays as the crane's floodlight and the water stays unreflective; that remains a fidelity gap, not a defect.

## Criterion 2 audit: five attempt families and why they stop short (2026-12-13)

Goal criterion 2 covers a scene that stays below 7/10: at least three structurally different attempts must be recorded with the reason each is blocked. Busan New Port has five. The latest matched-resolution whole-scene review is **5.8/10 overall, day 6.2, night 5.4**, with no confirmed geometry defect (`/private/tmp/bnp863-review.m9OE1E/`).

1. **Ground and apron surface (imagery-derived paint).** Merged: construction fill tint and its night hue (#486, #540, #842), the OSM minor-street grid (#847, town 5→6.5) and farmland with furrows (#848, Gadeokdo 6.5→8.5). Closed: BNCT transfer-pad hatching (#809), aerial tonal bands on the south fill (#833). *Blocker:* at overview scale, paint traced from imagery reads as roads or stains, and photoreal ground would mean baking licensed aerial imagery into the product.
2. **Yard equipment and stack readability.** Merged: block top/side faces (#536), BNCT block bearing and pitch (#811), RTG mesh (#761), BNCT and DGT ARMG meshes (#826), gate canopy and apron (#822, #824), the ARMG slide-instead-of-drop fix (#838), BCT's orange ARMG (#837), night stack colour (#861) and per-block colour at night (#862, night overview 6→8). Closed: DGT row-length extension (#829). *Blocker:* at the default camera a block is a few pixels wide, so more equipment or longer rows trade aisle contrast for bulk.
3. **Terrain, canopy and vegetation.** Merged: DEM relief (#61), 5 m raster, WorldCover stand infill (#819), night relief composite (#794), night crown contrast (#798), canopy in the terrain margin (#845), metre-based bake smoothing (#851) and split crowns at close zoom (#859, Gadeokdo 6.5→8.5). Closed: density window (#817), flattened crowns (#796), dome tweak (#797). *Blocker:* the remaining repeated-crown look needs a new shared tree sprite set for every scene, which is outside a one-scene PR.
4. **Night lighting and grading.** Merged: localised mast pools (#775), crane boom and obstruction lights (#448, #449), measured yard lamp parameters (#442), the crane water pools (#843), road lamps along the full road length (#857, Ungdong 5.5→7, North Port 7.5→8), minor-street lamps (#863) and mapped roof colours at night (#855). Closed: crane reflections on the water (#864, four revisions). *Blocker for reflections:* the scene cameras look from the land side, so a seaward reflection has almost no water in front of the crane, and a viewer-side one falls on the quay. The round glow stays.
5. **Map data completion (buildings and streets).** Merged: Ungdong warehouses read from imagery (#853, close view 3→7.5), imagery roof colours (#855, close 6→8.5). *Blocker:* what remains (apron trucks, dock doors, rooftop plant, lane paint) is not in OSM and is too fine to read reliably in the available Esri exports at the scene's working zoom. Adding it procedurally risks repeating #809 and #833: markings that read as artefacts.

Remaining gaps by the last review's ranking: apron vehicles and lane paint, warehouse rooftop detail, water depth and shoreline texture, and town building detail. Status stays in progress; the ≥7 rule is not met.
## Vehicles on the aprons and town lanes (2026-12-13)

The whole-scene reviews ranked "aprons have no trucks, yard tractors or lane markings" second, and after #847 the town lanes existed as paint only. Measured: the traffic model's road classes were motorway, trunk, primary and secondary, so every service, unclassified and residential chain was skipped. In Busan New Port the BNCT apron alone has 5 minor ways and 2 main ways (8.6 km), and BCT and DGT have none mapped.

The scene now builds a separate `minorRoadChains` set from the OSM minor-street layer (428 ways after #849; over 50 km of drivable minor street) and hands it to ambient traffic. Traffic gains three slow, sparse classes: service (7 m/s, one shuttle per ~190 m), unclassified and residential. The main-road lane count is unchanged. A test asserts the minor chains exist, total over 50 km and add lanes.

### Apron traffic in production

[#867](https://github.com/dokdo2013/livediorama/pull/867), merge `be939e9fedb2448162e6ed3838abc867fc0e04c0`, passed main verify and deploy (run 49107684400). Both hosts served `assets/index-vFgg24cx.js`. The preview review scored the BNCT apron 8, the Yongwon grid 7 and the overview 7, with production showing no road vehicles in that frame at all; it added about 9 trucks on the apron service road, 12 on the roads below it and 15 in the town (only on drawn roads).

The two things a still could not settle were checked in production. At zoom 6, two captures four seconds apart differ on 0.43 % of pixels, so the vehicles move. A native-resolution crop of the rail corridor shows every vehicle on the road beside the tracks with 32–95 px clearance, and no vehicle overlapping the track (`/private/tmp/ld867-rail-east.png`). The production apron capture matches the preview within 0.36 % of pixels (live traffic positions).
