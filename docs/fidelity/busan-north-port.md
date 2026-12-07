# Busan North Port: Busan Harbor Bridge (부산항대교), 2026-12-07

## Evidence

- OSM way 496277561 (https://www.openstreetmap.org/way/496277561), read from `api.openstreetmap.org/api/0.6/way/496277561/full.json` on 2026-12-07: `man_made=bridge`, `bridge:structure=cable-stayed`, `name=부산항대교`, `wikidata=Q2187707`. The outline is 1,123 m long along its axis (bearing about 42-43 deg) and 23-41 m wide. This is mapped data, not a survey.
- Korean Wikipedia (https://ko.wikipedia.org/wiki/부산항대교): cable-stayed section 1,114 m, pylon about 190 m, deck width 18.2-28.7 m, navigation clearance (형하공간) 64 m, completed April 2014.
- Japanese Wikipedia (https://ja.wikipedia.org/wiki/釜山港大橋): pylon 190 m, clearance from the sea to the deck (桁下高) 60 m.
- Chinese Wikipedia (https://zh.wikipedia.org/wiki/釜山港大桥): main bridge 1,114 m as five spans 60 + 227 + 540 + 227 + 60 m, main span 540 m, height 190 m. It cites a Yooshin Engineering brochure (`yooshin.co.kr/english/Introduction/eng_brochure.pdf`), which is no longer reachable and was not read.
- Spanish and French Wikipedia also give a 540 m main span. Dutch Wikipedia (480 m, written during construction) and Wikidata (longest span 450 m) disagree; 540 m is used because it is the one consistent with the 1,114 m five-span arrangement and with the mapped outline (see below).
- Pylon form (inverted Y / A, pale grey-beige concrete, two-plane semi-fan stays): Commons photos in https://commons.wikimedia.org/wiki/Category:Busanhang_Bridge (2015, 2018, 2020 bridge photos), reviewed by the parent task.

## Placement

- Before: a single white trapezoid 150 m tall (44 m when untilted), stays fanning from one point, generic 20 m viaduct deck, pylons 468 m apart, and the south-west pylon about 80 m north-east of its mapped place, over open water.
- The section is now fitted symmetrically on the centre line of the two mapped carriageways (`Busanhangdaegyojeopsokgogado-ro`, 12.9 m apart) inside the OSM outline: section ends 129.060735, 35.102053 and 129.069103, 35.109401 (1,114 m apart), pylons P1 129.062891, 35.103946 and P2 129.066947, 35.107508 (540 m apart). P1 and P2 are within 5 m of the pylon candidates read from the OSM outline (129.06289, 35.10392 and 129.06696, 35.10752); that candidate pair is 544 m apart, so the published 540 m is kept.
- Symmetric side spans (227 + 60 m each side) are an assumption from the published span list; the actual pier positions were not surveyed. The outline is 9 m longer than the published section, so either end may be off by up to about 5 m.

## Model and rendering

- `tools/models/busan_bridge.py` (Blender, `build_all.py -- busan_bridge`) builds the pylon cut at the 64 m deck surface into two files: `landmark-busan-harbor-bridge-pylon-lower.ldm` (240 triangles, 7.6 KB, 30 x 80 x 64 m) and `landmark-busan-harbor-bridge-pylon-upper.ldm` (108 triangles, 3.8 KB, 11.2 x 43.2 x 126 m, top at 190 m). Pile cap, two straight tapering legs from 30 m either side of the centre line joining at 132 m, under-deck strut at 55-61 m, a single upper shaft for the stay anchorage, cap and obstruction light. Concrete `#e4ded0` (pale grey-beige) instead of pure white, on a softly shaded slot so it stays pale on the shadow side.
- Draw order: deck shadows, then the lower pylon piece (sprite cache blit, after the shadows so they do not cross the legs), then the decks (which hide the legs below them), then deck traffic, then the baked overhead layer with the upper piece and the stays.
- Deck: road chains crossing the stayed section are lifted to a flat 64 m (the published clearance) and ramp smoothly to the ground ends of the same elevated run. Generic viaduct piers are dropped under the stayed span; the real ends and the two auxiliary piers (60 m from each end) are drawn instead.
- Stays: 14 per side, two planes, semi-fan: deck anchors at 12.5 m from the centre line, shaft anchors spread over 140-184 m, the outermost stay highest. Back stays reach the auxiliary pier, main-span stays stop 8 m short of midspan.
- Performance: the upper pylons and stays are painted into a separate static overhead layer (`StaticLayerCache`) that re-bakes only with the scene's static key (lighting step, heading, tilt, model readiness) or when the camera leaves the baked area. Per frame the scene blits that layer once, blits the two cached lower-pylon sprites, and adds the night glow and blinking obstruction lights (two gradients, two dots). All bridge geometry is computed once when the scene loads. The pylon's sun shadow is part of the ground static layer.
- Heights use the scene's existing height exaggeration (`heightScale`), applied identically to deck, pylon mesh (`scale z`) and stays, so they stay aligned at every zoom.
- `landmarkModelsReady` joins the harbor static key: until the LDM loads (or when WebGL is unavailable) a flat inverted-Y outline is baked, then the layer is rebuilt once with the mesh.

## Approximations and open items

- Leg splay, the height where the legs join, section sizes, strut height, pile cap and the anchorage band are photo estimates, not drawings. Footing top is placed 6 m above the sea.
- Clearance: 64 m (ko) vs 60 m (ja). The deck surface uses 64 m; the strut top is kept at 61 m below it.
- Stay count per side (14) is a readable estimate, not the real cable count.
- Night lighting: the bridge has LED lighting, but its colour programme was not confirmed. The previous cool blue-violet glow is kept (now cycling 175-235 deg hue at the pylon) and the baked pylon is shown floodlit pale. Treat colours as unverified.
- Sprite resolution is capped by the shared baker (1024 px), so at the closest zoom the 190 m pylon is upscaled about 2x.

## Preview review (headless Chromium + SwiftShader on the workbench, image-reading reviewer)

- Views: `?scene=busan-north-port&wx=CLR&at=129.0649,35.1057,{1.2|2.4|0.45}`, `theme=day|night`, heading 0/90/180 deg (keyboard `e`). The pylon mesh baked in WebGL in every rotated view (`?debug=models`).
- First pass (single mesh, drawn after the deck) scored 3-7: footing painted over the deck, legs below the deck over it, dark grey pylon, cable moire, heavy night glow. Fixed by the split mesh, the shadow/pylon/deck order, the pale light slot, translucent stays and a smaller glow.
- Final pass: day 7-7.5 (house, close, 90, 180, wide), night 5.5-6. No regressions of the order fixes.
- Remaining: at night the pylon is flat (the baker's light slots are not face-shaded at night) and about 3x brighter than the scene's near-black night deck; the far leg under the deck ends as a short tab above the footing in the house view; night footing tops read slightly violet; a 1 px line at the deck underside at the closest zoom; stay shadows on the water look busy at 90/180 deg. These are self-review scores, not the ledger's final after-score.

# Busan North Port: official berth schedules, 2026-12-07

## Sources (public pages, no login, parsed in `functions/api/_berths_north.js`)

- BPT 부산항터미널 (Sinseondae berths 1-5, Gamman berths 6-8): text list `POST https://info.bptc.co.kr/Berth_status_text_servlet_sw_kr` (`v_time=3days`, 17 columns, EUC-KR) and the graphic berth plan `https://info.bptc.co.kr/content/sw/jsp/berth_g_sw_kr.jsp`, whose `VslMsg(...)` links carry each call's bitt window `F`/`E` in metres. Joined on ship code + call number (`KSRO-25`).
- Hutchison Ports Busan (HBCT, Sin-Gamman berths 1-3 and Gamman 1 A/B): 선석배정현황 `POST https://custom.hktl.com/jsp/T01/sunsuk.jsp` (14 columns, planned berthing/departure, bitt numbers).
- Not used: the International Passenger Terminal page (`busanpa.com/bpt`, 운항정보) is a route timetable ("매일 18:30 (유동적)") with no berth, and those ferries broadcast AIS. data.go.kr 해양수산부_항만시설사용정보 (`CargHarborUse2`) needs a separate 활용신청 for the scene key (`SERVICE_KEY_IS_NOT_REGISTERED_ERROR`); 해양수산부_선박운항정보 (`VsslEtrynd5`) is withdrawn (`NO_OPENAPI_SERVICE_ERROR`).

## Quay lines and bitt origins

- Quay lines are the scene's OSM coastline: Sinseondae west face (129.0939, 35.10741)-(129.09517, 35.09389), 1,504 m; Gamman south face (129.07497, 35.1036)-(129.09031, 35.10361), 1,392 m; Sin-Gamman south-west face (129.06759, 35.10794)-(129.07497, 35.1036), 825 m (published 826 m).
- Checked against live AIS of berthed ships (ais.openwaters.io, 2026-12-07): Sinseondae bitt 0 is the north end (SUNNY ROSE, berth 1, bitt 1-139, AIS 35.10608; KAI HANG 5, berth 5, bitt 1314-1464, AIS 35.09427). Gamman bitt 0 is the west end (EASLINE DALIAN berth 7 and JAKARTA VOYAGER berth 6 at the east, Hutchison's EASLINE KWANGYANG on Gamman 1 at the west end). Hutchison berth 1 is the north-west end of Sin-Gamman (STAR CLIPPER), and its bitt numbers run on from Sin-Gamman into Gamman 1 at about 16 m per bitt.
- Placed hull centres land 40-76 m from the AIS fixes, all on the aft side, which is where the AIS antenna sits (bridge aft). Headings: starboard-to gives 355.6 deg at Sinseondae (AIS 355), 270 deg at Gamman (AIS 269), 305.7 deg at Sin-Gamman (AIS 304).

## Approximations

- BPT calls missing from the berth plan (outside its day window) and every Hutchison call without bitts use a typical berth centre; Hutchison lengths and all beams are size estimates (no length in the source).
- Gamman 1 A/B are placed west/east halves of Gamman 1; which half is A was not confirmed.
- Ships that also appear in AIS are dropped in the client by normalized name (`entities.ts`), so the schedule only fills in ships with no AIS fix.


## Attempts audit (2026-12-07)

- 전체 after: 4.5 (후속 작업 전 운영 재검수) ([PR #61](https://github.com/dokdo2013/livediorama/pull/61)). 기존 부분점수나 과거 점수를 새 전체 점수로 바꾸지 않았습니다.
- 시도/막힘: OSM 경간·좌표 교정과 Blender 분할 주탑/가림 순서 [PR #21](https://github.com/dokdo2013/livediorama/pull/21), 공용 크레인 분류·모델 [PR #24](https://github.com/dokdo2013/livediorama/pull/24), 공용 선박 배치 [PR #36](https://github.com/dokdo2013/livediorama/pull/36), 야드 생성 [PR #39](https://github.com/dokdo2013/livediorama/pull/39), DEM 지형·라벨 [PR #61](https://github.com/dokdo2013/livediorama/pull/61). 막힘: [교량 자체 검수](busan-north-port.md#preview-review-headless-chromium--swiftshader-on-the-workbench-image-reading-reviewer)의 밤 대비·하부 탭, 전체 씬의 후속 점수·동적 관통 재검수 없음.
- 결함/판정: 동적 관통은 기존 [기준 검수](baseline-2026-12-07.md#busan-north-port)에서 미검증. 7 미달, 후속 전체 재검수 없음.
