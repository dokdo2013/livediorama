# Rail and express-coach liveries

2026-12-07. Closes the livery defect in `/private/tmp/ld-work/SUMMARY.md` ("도장" section): every
train and coach drew as `#E4EAF0` body with a `#0B6E87` teal stripe, because
`src/renderer/corridor-sprites.ts` had no entry for SBB, Metro-North, LIRR, MTA, Eurostar, LNER,
Thameslink, Southeastern, any Japanese operator, or any Japanese bus operator.

## What changed

- New `src/renderer/diorama/rail-liveries.ts`: a keyed table of stylised liveries for 27 rail
  services and 15 coach operators, matched from the `lineCode` / `operator` the scene fixtures
  already emit. `corridor-sprites.ts` imports it instead of keeping two inline ladders.
- `tools/models/rail.py`: added a `belt` material slot covering the body between the waist stripe
  and the roof. E5/E7-style two-tone stock cannot be painted with the old four slots, because the
  upper half of the side had no surface of its own. The band defaults to the `body` colour, so
  single-colour stock is unchanged.
- Sprite legibility and label clearance are described under "Rendering" below.

## Evidence

Every entry was read off a real photograph. Colours are the inspector's estimate from that
photo, adjusted toward the sunlit side where a surface was in shade; they are **stylised cues,
not sampled paint constants** and not an official paint specification for any operator.

Method: Wikimedia Commons file search per operator, download the clearest exterior view, then a
contact sheet read by an image-reading model (`claude -p … --allowedTools Read`) asking for
body / upper-body / stripe / roof / nose colours, boundary position and a confidence level. Nine
sheets were read across four passes; panels that turned out to be interiors, screens, or distant
blobs were discarded rather than used.

### Japan (the four reported colour bugs)

| Service | Entry | Read from |
| :--- | :--- | :--- |
| N700S / Tokaido | white body, white nose, blue window-line band | https://commons.wikimedia.org/wiki/File:Line_scan_photo_of_Shinkansen_N700A_Series_Set_G13_in_2017,_car_01.png |
| E5 / Tohoku | tokki-green upper half, white lower, pink boundary line | https://commons.wikimedia.org/wiki/File:Series-E5-U2_Hayabusa-30.jpg |
| E6 / Komachi | red upper body and roof, white lower, silver line | https://commons.wikimedia.org/wiki/File:E6_series_Z2_Komachi_20221031.jpg |
| E7 / W7 / Hokuriku | sky-blue upper body, ivory lower, copper line, blue nose | https://commons.wikimedia.org/wiki/File:JRW-Series-W7_W3.jpg |
| E235 Yamanote | stainless body, uguisu-green (#80C241) doors and upper panels | https://commons.wikimedia.org/wiki/File:Line_scan_photo_of_Yamanote_line_E235_series_dllu_01.jpg |
| Tokyo Metro Marunouchi | yellow body, red cantrail band | https://commons.wikimedia.org/wiki/File:Tokyo-Metro_Series1000-1008_Marunouchi-Line.jpg |
| Chuo Rapid (JC) | stainless body, orange-vermilion band | line colour `#F15A22` in https://ja.wikipedia.org/wiki/日本の鉄道ラインカラー一覧 |
| Keihin-Tohoku (JK) | stainless body, sky-blue band | line colour `#00B2E5`, same page |
| Sobu Rapid / Yokosuka (JO) | cream body, blue band (横須賀色) | line colour `#0067C0`, same page |
| Keiyo (JE) | stainless body, wine-red band | line colour `#C9252F`, same page |
| Ueno-Tokyo (JT/JU) | stainless body, Shonan green + orange | same page |

The five JR East commuter entries already existed in the old inline ladder and are kept so those
services do not regress. Unlike the entries above they are read from **documented line colours**, not
from a photograph of the individual train, because the car bodies are plain stainless and the paint
in question is a line-colour band. That is why they are grouped separately here.

Written sources cross-checking the photo reads, both via the Japanese Wikipedia article text:

- E5: 上部「常盤グリーン」/下部「飛雲ホワイト」/境界「はやてピンク」 — https://ja.wikipedia.org/wiki/新幹線E5系電車
- E7/W7: 車体上部色が空色/車体色がアイボリーホワイト/中央の帯が銅色および空色 — https://ja.wikipedia.org/wiki/新幹線E7系電車
- E6: 上部「茜色」/下部「飛雲ホワイト」/「アローシルバー」の帯 — https://ja.wikipedia.org/wiki/新幹線E6系電車
- N700S: 白地に青帯を踏襲 — https://ja.wikipedia.org/wiki/新幹線N700S系電車
- E235: 山手線のラインカラーである黄緑6号（ウグイス色） — https://ja.wikipedia.org/wiki/JR東日本E235系電車
- Line colour values — https://ja.wikipedia.org/wiki/日本の鉄道ラインカラー一覧

Reported bugs now covered by regression tests: N700S nose is white, not `#003D82`; E5 green
covers the upper half, not only the roof; E7 belt is sky blue, not navy `#1A5296`; E235 stripe is
`#80C241`, not `#9ACD32`.

### Korea

| Service | Entry | Read from |
| :--- | :--- | :--- |
| Mugunghwa | cream body, red window band, blue line, dark blue cab | https://commons.wikimedia.org/wiki/File:DL_Mugunghwa_Train.jpg |
| ITX-Saemaeul | red upper body, silver lower panels, charcoal cab cap | https://commons.wikimedia.org/wiki/File:ITX-Saemaeul.jpg |
| KTX-Sancheon | white body, periwinkle car-end bands | https://commons.wikimedia.org/wiki/File:KTX-Sancheon.jpg |
| SRT | ivory body, deep purple belt, aubergine roof | https://commons.wikimedia.org/wiki/File:SRT_train_130000_Series.jpg |

Mugunghwa's red-primary / blue-secondary scheme is also stated in the Korean Wikipedia lead:
https://ko.wikipedia.org/wiki/무궁화호 .

Still no entry, deliberately, because no usable exterior photograph was obtained: **KTX-Cheongryong**,
**KTX-Eum (EMU-260)**, **ITX-Maeum**, Seoul **Line 1** / **Line 4**, **AREX**, **GTX-A**. These keep
the neutral default. The launch-ceremony photo found for EMU-320 shows people and signboards, not a
livery, so it was not used.

### Switzerland, Germany, France

| Service | Entry | Read from |
| :--- | :--- | :--- |
| SBB IC2000 | white upper body, charcoal inter-deck band, red doors | https://commons.wikimedia.org/wiki/File:Double_Deck_Intercity_(IC)_train_at_Zurich_Hauptbahnhof.JPG |
| RABe 501 Giruno | white body, black window band, red nose | https://commons.wikimedia.org/wiki/File:SBB_RABe_501_017.jpg |
| SZU | red body over the whole side, grey roof | https://commons.wikimedia.org/wiki/File:30_SZU_Bt_986_Zuerich_Leimbach_120415.jpg |
| DB ICE 4 | white body, dark window band, red sill stripe and nose | https://commons.wikimedia.org/wiki/File:Buttenheim_DBAG_Class_412-20230407-RM-162955.jpg |
| TGV Lyria | white power car, red band sweeping down the nose | https://commons.wikimedia.org/wiki/File:TGV_Lyria_4721_in_Zürich_HB.jpg |

The SZU identification is the weakest link: the first photo found for it shows an SBB S-Bahn
locomotive in front, and the second is small. Both are consistent with red stock, which is what the
entry paints, but the SZU-specific detail (door and logo treatment) is not resolved.

### United States and United Kingdom

| Service | Entry | Read from |
| :--- | :--- | :--- |
| Metro-North M8 | brushed stainless, red stripe below the windows, dark skirt | https://commons.wikimedia.org/wiki/File:Tracks_3_and_5_platforms_at_Stamford_station,_September_2018.JPG |
| LIRR M7 | stainless, yellow front band | https://commons.wikimedia.org/wiki/File:LIRR_M7_railcar.JPG |
| MTA subway (R160) | unpainted stainless, copper trim | https://commons.wikimedia.org/wiki/File:NYC_Subway_R160_Train.JPG |
| Eurostar e320 | silver-grey body, navy window panel, yellow line and nose | https://commons.wikimedia.org/wiki/File:Eurostar_e320,_Paris_Nord_01.jpg |
| LNER Azuma | white body, red band at window height, yellow-gold nose tip | https://commons.wikimedia.org/wiki/File:British_Rail_Class_800_'Azuma'_of_LNER_at_Leeds_railway_station_(5th_July_2019)_003.jpg |
| Thameslink 700 | white body, blue doors, yellow front mask | https://commons.wikimedia.org/wiki/File:015_The_Class_700_Of_Thameslink_At_Finsbury_Park.jpg |
| Southeastern 395 Javelin | navy body, orange cantrail line, yellow nose | https://commons.wikimedia.org/wiki/File:St_Pancras_railway_station_MMB_31_395018.jpg |
| London Underground S Stock | silver body, red doors and cab, navy skirt band | https://commons.wikimedia.org/wiki/File:Amersham_station_MMB_18_S_Stock.jpg |

The NYC subway cars are unpainted stainless steel, so the "livery" is really the route bullet, which
a 5-px sprite cannot carry. The entry therefore paints bare stainless with the copper door trim and
lets the line stay grey rather than inventing a colour. Thameslink's door blue was the least certain
read (the door is mostly glass) and is flagged low confidence.

### Express coaches

| Operator | Entry | Read from |
| :--- | :--- | :--- |
| Willer Express | white body, pink skirt and roof, black mask | https://commons.wikimedia.org/wiki/File:Willer_Express_1008_Ponta_Express.jpg |
| JR Bus Kanto | pearl white, grey swoosh | https://commons.wikimedia.org/wiki/File:JR-Bus-Kanto-D674-05501_in_Osaka_Highway_bus_station.jpg |
| Odakyu | white body, red waist block with pinstripes | https://commons.wikimedia.org/wiki/File:OdakyuHakone1501.jpeg |
| Keio | white body, black glass band, red swoosh | https://commons.wikimedia.org/wiki/File:Chuo-Highway-Bus-Keio-Dentetsu.jpg |
| Airport Limousine | white upper, orange-red lower third | https://commons.wikimedia.org/wiki/File:Airport_Limousine_Bus_Narita_Intl._Airport_South_Wing.jpg |
| Alpico | white body, multicolour rear bars | https://commons.wikimedia.org/wiki/File:ALPICO_Kotsu_10695.jpg |
| Fujikyu | white body, green (the article calls the standard scheme "グリーンベルト") | https://commons.wikimedia.org/wiki/File:Fujikyu_Matsuda_Branch.jpg |
| Dongyang Express | white body, mid-blue rear swoosh | https://commons.wikimedia.org/wiki/File:Dongyang_Express_4025.JPG |
| Dongbu Express | cream upper over olive-green lower | https://commons.wikimedia.org/wiki/File:Dongbu_Express_Hyundai_Universe_Express_Noble_1175.jpg |
| Kumho Express | white upper, red-orange lower half | https://commons.wikimedia.org/wiki/File:Kumho_Bus_Lines_1001.JPG |
| Chunil Express | champagne-gold body, cream/brown swooshes | https://commons.wikimedia.org/wiki/File:Chunil_Express_9711.JPG |
| Hanil Express | champagne-gold body, maroon/white sweeps | https://commons.wikimedia.org/wiki/File:Hanil_Express_5025.JPG |
| Honam Express | white body, red band under the windows | https://commons.wikimedia.org/wiki/File:Honam_Express_5024.JPG |
| Samhwa Express | all-over red-orange | https://commons.wikimedia.org/wiki/File:Incheon_Bus_9501.JPG |
| Songnisan Express | white upper, red lower rising to the rear | https://commons.wikimedia.org/wiki/File:Kumho_Songnisan_Buslines_8213.JPG |

Fujikyu's green is taken from the operator article's own description of the standard グリーンベルト
scheme (https://ja.wikipedia.org/wiki/富士急行) plus the depot photo; the photo alone was too distant
to read a stripe, so the accent colour is the least certain of the coach entries.

The review had reported Dongyang as orange and Dongbu as green from the old table, and the summary
said the photographs show white+blue and white+red/blue. Three separate Dongbu photographs
(1112, 1126, 3156, Universe Express Noble 1175) all show a cream-over-green two-tone with no red or
blue paint, so the entry follows the photographs and the summary's "white + red + blue" is not
adopted.

No entry, kept on the neutral defaults: **Jungang Express** (no usable exterior photograph).

## Rendering

- **Two-tone stock.** The `belt` slot is painted `livery.belt` for E5, E6, E7, Eurostar, LNER and
  Mugunghwa, and set equal to `body` for everything else, so single-colour stock is unchanged. The
  flat canvas fallback paints the same upper half, so a WebGL-less client is not left with a
  different train.
- **Coaches.** `bus-coach` exposes `body` (lower box), `roof` (top box) and `accent` (flank stripe).
  Dongbu's cream-over-green is the only two-tone coach, and it uses `body` + `roof` rather than the
  rail `belt`, because that is the slot pair the coach mesh actually has.
- **Sprite size.** At the rail max zoom of 2.6 a 3.9 m body is ~5 px, which collapsed body, belt and
  stripe into one dot. `corridorLiveryStretch` scales the model 1x → 1.7x across its cross-section
  between zoom 0.9 and 1.05. Length is never scaled, so coupled cars keep their spacing.
- **No collision with traffic thinning.** The stretch returns exactly 1 at or below zoom 0.9, which
  is the same boundary the existing `wide` enlargement and `room` thinning in
  `src/renderer/diorama/traffic.ts` use. Vehicles are never stretched and enlarged at once, and
  zoomed-out vehicle counts are untouched.
- **Label clearance.** `corridorLabelLift` puts labels above the stretched roof instead of at a flat
  17 px, which was inside the sprite once a car was enlarged. The 17 px floor is preserved.

## Validation

Workbench VM (`shell target=workbench`, clone `~/.hana/clones/livediorama-fidelity-rail-livery`,
branch `feat/rail-liveries`), after `npm install --ignore-scripts --no-package-lock`:

- `npm run typecheck` (`tsc --noEmit`): clean.
- `npm test`: 22 files / 266 tests pass, including 30 new ones.
- `npm run build` (`vite build`): succeeds, `dist/assets/index-kbeHG7QB.js` 419.84 kB.

New tests, all against the codes the shipped fixtures actually emit rather than invented ones:

- `tests/rail-liveries.test.ts` — 28 fixture line codes and 16 fixture operators resolve to the
  expected entry or deliberately to null; every colour is a 6-digit hex; the neutral default is
  returned for the uncommitted services listed above; the four reported colour bugs are pinned
  (N700S white nose, E5 upper half, E7 sky-blue belt, E235 `#80C241`); a coach class cannot repaint
  an operator with a photograph; each Japanese operator now gets a distinct stripe; and the
  disambiguation cases (`Line 7` = NYC not Tokyo, `Metro-North` ≠ Tokyo Metro, `Keihin-Tohoku` ≠
  Tohoku Shinkansen, `Slice Line` ≠ ICE).
- `tests/rail-livery-slots.test.ts` — reads the shipped `.ldm` headers and asserts every colour key
  the renderer writes exists as a material slot, that `belt` sits between the stripe and the roof in
  the baked geometry, and that the two-tone set is exactly the six expected entries.

`tools/models/check_rail_slots.py` reports the same slot extents from inside Blender
(`train-shinkansen-car`: body 0.55–3.60, belt 1.95–3.24, stripe 1.64–1.95, roof 3.24–3.61).

**Not verified:** the rendered result. No headless WebGL is available here (no Playwright/Puppeteer,
`glslangValidator` absent, port 3090 belongs to the harness), so the sprite was not drawn and
screenshotted. Slot geometry, colour keys, selection logic and stretch maths are covered by tests;
whether the paint *reads* well at 9 px is an eyeball judgement that needs the PR preview. PR CI,
preview screenshots, image-model re-inspection and merge remain. `airfield.ts` /
`urban-map-layer.ts` were deliberately not touched, and `docs/fidelity/ledger.md` was left alone.

## Limitations

- Colours are one inspector's read of one photograph per operator, adjusted by eye out of shade.
  They are not official brand values and will not match a paint chip.
- One reference photo per operator. An operator with several schemes in service (Willer's livery
  differs by vehicle, and the photo used carries a promotional wrap) is represented by a single
  simplified scheme.
- No logos, wordmarks, route bullets or advertising wraps are drawn. Geometries are unchanged.
- Low-confidence reads: Fujikyu green, Thameslink door blue, SZU identification, E6 roof extent.
- Seoul Line 1/Line 4, AREX, GTX-A, KTX-Eum, KTX-Cheongryong, ITX-Maeum and Jungang Express still
  draw the neutral default. That is the requested behaviour for unsupported combinations, not an
  oversight.

## Follow-up after the PR #26 GPU review

The GPU review (`/private/tmp/rail-pr26-review/out.txt`) blocked merge on labels being eaten by
buildings and roofs in Zurich and London, and flagged two coach sizing questions. Three changes
here; the paint itself is untouched, per the instruction not to change unreadable liveries.

**Labels are now a single last overlay.** Before, train labels were drawn with the bodies and again
after the over-track roofs, so Zurich's S2/S7/S12/Effretikon chips (and London's "...rden) ·
Boarding") were painted under buildings, the station roof and the Seoullo deck. Now every surface,
underground and pulled-level pass sets `skipLabels`, and one `labelsOnly` pass runs after
`urban.drawOverhead()` and the deck traffic. Bodies keep their original depth order; only the chips
move. Three supports were added:

- `clampLabelToViewport` keeps a chip fully inside the canvas, so an edge chip is no longer cut off.
- `dropLabelsOverRects` drops a vehicle chip that would sit on a landmark chip, fed by
  `UrbanMapLayer.lastLandmarkLabelRects`. Number/landmark collisions are avoided, not just clipped.
- The pulled-station-level pass passes the same `offsetOf`, so a moved train's chip moves with it.

`app-controller.ts` was touched only at those draw calls, and `corridor-sprites.ts` only at the label
pass, to keep the diff off the concurrent rail-relation work.

**Coach size was double-stretched (a real bug).** `drawBus` computed its draw size as
`radius * 2 * zoom * big * stretch`, but `radius` is derived from the scale handed to the baker and
therefore already includes `stretch`. At close zoom that made every coach 1.7x oversized: 118 px
instead of 69.5 px in this scene. That is what the review saw as Kumho #822 being bigger than its
neighbours. It is not a real vehicle-class difference: `sample-buses.json` carries no per-vehicle
length, width or height field at all (checked against the fixture: `bay, busClass, destination,
destinationKo, domain, id, name, nameKo, operator, operatorKo, phaseOffset, routeName,
routeNameKo, source, speedMps, stopRatio, track`), and the renderer sizes every coach from the single
`bus-coach` model. The Samhwa #709 contact with the neighbouring cream coach came from the same
oversize. Fixed by extracting `coachSpritePx`, which applies zoom and `big` only. The enlargement cap
itself was not lowered, because the oversize was an arithmetic error rather than a needed limit.

**Tested against the real renderer.** `tests/corridor-label-overlay.test.ts` drives
`CorridorSpriteRenderer.draw` with a recording 2D context, which is a Node-side check of the label
pipeline: chips are emitted only by the `labelsOnly` pass; a sweep of 221 vehicles across the scene
includes raw chip positions that fall outside the canvas, and every emitted chip lands inside it;
and a chip overlapping a landmark rectangle is dropped. The clamp test was confirmed to fail with the
clamp removed (1412.9 > 1280), so it guards the regression rather than passing vacuously.

Still not verified: the rendered paint. WebGL is unavailable in this environment (no Playwright
package, no `glslangValidator`, and port 3090 belongs to the harness), so no scene screenshot was
taken. The review's remaining judgement, whether each livery reads at 9 px, needs a preview capture.

## HUD-safe labels (after the PR26b review)

The PR26b review confirmed the roof-clipping fix and the coach-size fix, and left one defect:
in Zurich `S 6 (Küsnacht ZH)` sat behind the left panel and `S 11 (Seuzach)` was half cut at the
top while also touching a panel. The clamp only knew the canvas edge, not the chrome.

- `hudObstacleRects` turns the four HUD containers (`ld-hud__top-left`, `top-right`,
  `bottom-center`, `bottom-right`) into label obstacles. The canvas is sized in CSS pixels and
  scaled by `dpr` through the context transform, and `getBoundingClientRect()` already reports
  CSS pixels, so the device pixel ratio must **not** be applied here. A test pins that, because
  multiplying by dpr would push the safe area off every panel on a retina screen.
- `dodgeLabelFromRects` shifts a chip by the smallest single move that clears every panel and
  stays on screen, then re-checks. If no move fits, it returns null and the chip is dropped
  rather than hidden under chrome. A vertical dodge still keeps the chip above its own roof.
- Obstacles are kept separate from `avoid`: a HUD panel may be dodged, another layer's label
  may not be covered at all.

Tests in `tests/corridor-label-hud.test.ts` (7 cases) cover the DPR misconception, viewport
clipping and empty rects, the dodge, the drop fallback, a 390x844 at dpr 3 phone screen filled
with 60 vehicles, the unchanged path when no obstacles are passed, and roof clearance after a
nudge. Both regressions were checked to fail when reintroduced: with the clamp only, 23 chips sat
under panels on the phone screen; with a dpr multiplier, the rects came out as 36/984 instead of
12/328.

Code paint and feeds are unchanged in this follow-up. Not verified here: the rendered result.
WebGL and a browser screenshot are unavailable in this environment, so whether the nudged chips
look right in Zurich still needs the parent's final GPU pass.
