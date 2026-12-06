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
