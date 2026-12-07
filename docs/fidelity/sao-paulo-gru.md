# São Paulo GRU: blueprint → actual shared aviation scene

## Status

- Before: 0/10. There was no actual render, and the URL fell back to Busan North Port. After: **7.5/10** against TinySFO=10 in the latest PR #32 preview review (round 6, scored independently after rebasing onto #31). Sub-scores: tower 7, terminals/aprons 7, liveries 7, night 6.5. Round 5 scored the near-identical render 8.5, so treat 7.5–8.5 as reviewer variance, not a measured change. These are reviewer estimates from captures, not a finished scene.
- `?scene=sao-paulo-gru` now resolves to a real `SceneManifest`, `LiveSceneId`, catalog live entry and OSM bundle. The scene uses the new `br-sao-paulo` region pack.
- It uses the shared AirportMapLayer, static ground/blocks caches, stand planner and `AIRPORT_TOWERS` table. There is no new animation loop. Woodland is drawn once into the static ground layer.
- Feeds: the shared `/api/flights?scene=sao-paulo-gru` allowlist plus the ADS-B relay scene tuple, SBGR weather and optional AeroAPI airport enrichment.
- The `sample-flights.json` is empty. No invented movements are labelled live. Actual live reception still needs preview/production validation.

## Evidence checked 2026-12-07

1. **OSM airfield.**
   - Source: OSM map API, 3×2 bbox tiles (-23.452,-46.512,-23.412,-46.438), compiled by `scripts/fetch_airport_scene.py sao-paulo-gru`.
   - Contents: 2 runways, 302 taxiways, 29 aprons, 52 bridge ways and 171 gate nodes. 380 building shapes remain after the shared cap and filter. There are 46 woodland/scrub polygons (`natural=wood|scrub`, GRU opt-in).
   - Aerodrome: [relation 5141542](https://www.openstreetmap.org/relation/5141542), `icao=SBGR`, `ele=750`.
   - Terminals: [T1 way 207717532](https://www.openstreetmap.org/way/207717532), [T2 way 121476832](https://www.openstreetmap.org/way/121476832), [T3 way 383877066](https://www.openstreetmap.org/way/383877066) and [Terminal de Cargas relation 11126191](https://www.openstreetmap.org/relation/11126191).
2. **Runway designators.**
   - The brief said 09L/27R and 09R/27L. Current OSM ([way 5367900](https://www.openstreetmap.org/way/5367900), [way 5367899](https://www.openstreetmap.org/way/5367899)) and [OurAirports runways.csv](https://davidmegginson.github.io/ourairports-data/runways.csv) both use **10L/28R** (3,700 m) and **10R/28L** (3,000 m × 45 m). The renumbering follows magnetic variation.
   - [English Wikipedia](https://en.wikipedia.org/wiki/S%C3%A3o_Paulo/Guarulhos_International_Airport) gives 10L/28R as 60 m wide after the 2015 A380 widening, and also uses the historical "09L/27R" name for that work.
   - The scene uses the current designators. 09/27 appears only as history.
   - The official DECEA [AISWEB SBGR](https://aisweb.decea.mil.br/?i=aerodromos&codigo=SBGR) page reset the connection from this network, so AIP text was not read.
3. **Control tower position.**
   - OSM has no `aeroway=tower` or `tower:type=aircraft_control` at GRU.
   - [Node 2591652102](https://www.openstreetmap.org/node/2591652102/history) was created in 2013 as "Airport Tower" (v1–v5). It was retagged `tower:type=observation` from Bing in 2018/2020.
   - It sits on the 6×6 m [way 777586119](https://www.openstreetmap.org/way/777586119) (`roof:shape=dome`) between T2 and T3. That matches the photos below: the tower rises between T2 and T3, with a radome on top.
   - That 6 m stub is dropped from the building layer (`dropBuildingsNearTowerM`) so the model does not stand on a plain extruded box. Position is map-derived, not surveyed.
4. **Tower height.**
   - No published height was found (Bing/DDG searches; GRU and DECEA sites unreachable).
   - The OSM footprint carries `height=27.45` without a source. That conflicts with every photo scale cue and is not used.
   - Photo-scale estimate: about 42 m to the cab roof and about **48 m** to the radome top (range 43–56 m). The tower is about 2× the T2 height in the 2013 panorama.
   - `heightApproximate` is set, and the labels say "~48m (photo estimate)".
5. **Tower form.**
   - Photos examined:
     - [2007 portrait](https://commons.wikimedia.org/wiki/File:AeroportoGuarulhos_Torre2.jpg) (PD)
     - [2024 landside view](https://commons.wikimedia.org/wiki/File:Torre_de_Controle_do_Aeroporto_Internacional_de_Guarulhos.jpg) (CC BY-SA 4.0)
     - [2013 T2/tower/T3 panorama](https://commons.wikimedia.org/wiki/File:Terminal_2,_Torre_de_Controle_e_Terminal_3_(Em_constru%C3%A7%C3%A3o,_inaugurado_em_maio_de_2014_a_1%C2%BA_fase)_no_Aeroporto_Internacional_de_S%C3%A3o_Paulo-Guarulhos_(GRU_Airport)_-_panoramio.jpg) (CC BY-SA 3.0)
     - [night view](https://commons.wikimedia.org/wiki/File:Aeroporto_de_Guarulhos_%C3%A0_noite.jpg)
   - Shaft: a plain weathered-concrete square prism, about 6 m, with no taper and a dark recessed corner slot.
   - Head: a dark inverted-pyramid soffit, a concrete equipment level with a slit window band, and a narrow balcony with railings. Above that is one outward-leaning tinted glass cab, then a thick overhanging roof fascia. A plant plinth carries a white spherical radome, with thin whip antennas.
   - Model: `tools/models/gru.py` → `landmark-gru-tower.ldm`, 1,214 triangles, 36.5 KB, 13.9×12.9×48 m.
   - Approximations: the cab is 8-sided (a hexagon is the alternative reading). Colours, ring elevations and widths are photo approximations. No Commons image is redistributed.
6. **Terminal airline allocation.**
   - The [GRU official site](https://www.gru.com.br/pt/institucional/sobre-gru-airport/terminais) returned 403 (Azion edge) from this network.
   - Secondary source: [Passageiro de Primeira, updated 2026-11-19](https://passageirodeprimeira.com/qual-terminal-companhia-aeroporto-de-guarulhos/):
     - T1: Azul domestic only.
     - T2: GOL/LATAM domestic, plus Azul and GOL international among others.
     - T3: international, including LATAM.
   - Wikipedia agrees: T1 has no jet bridges and is used only by Azul domestic.
   - So Azul is **not** the main airline at GRU's bridge stands. The `gru` stand profile weights LATAM and GOL 2:2 and Azul 1.
   - This is a hub identity mix. It is not measured traffic share and not per-terminal stand allocation (the shared planner has no terminal assignment).
7. **Liveries (photo-derived, not logos).** Sources: [LATAM PR-TYI at GRU](https://commons.wikimedia.org/wiki/File:PR-TYI_at_GRU_airport.jpg) (2022), [GOL 737 MAX 8 PR-XMA](https://commons.wikimedia.org/wiki/File:BOEING_737_MAX_8_PR-XMA_GOL_LINHAS_A%C3%89REOS_.jpg) and [Azul E195-E2](https://commons.wikimedia.org/wiki/File:Embraer_E195-E2_da_Azul_no_Aeroporto_Internacional_de_Belo_Horizonte-Confins_MG.JPG) (2026).
   - **LATAM (pattern 15):** white body, indigo fin, two coral bands rising aft. The colours use LATAM's indigo/coral brand values.
   - **GOL (pattern 16):** orange fin with a grey/white leading-edge wedge.
   - **Azul (pattern 17):** navy fin, belly and nacelles, with a cyan/green/yellow/orange/magenta pixel-mosaic cluster.
   - The patterns are implemented in both the GPU shader and the Canvas fallback.
   - Identification uses LATAM group ICAO prefixes (TAM/LAN/LPE/LNE/LXP/LAP/LTG/LCO), plus GLO and AZU, each followed by a flight number.
   - The rear-fuselage indigo/orange sweeps and the Azul lime cheatline are not modelled.
8. **Region pack `br-sao-paulo`.**
   - Road paint follows the Brazilian CTB convention: yellow between opposing flows, white lane lines. Taxis are white. Roofs mix clay tile and fibre-cement, with blue fibreglass water tanks.
   - Vehicle shares are a stylisation, not counts.
9. **Terrain.**
   - The Serra da Cantareira lies north/north-west of the airport ([Wikipedia](https://en.wikipedia.org/wiki/S%C3%A3o_Paulo/Guarulhos_International_Airport) notes the 1996 crash into the range on approach), outside this scene bbox.
   - The shared airport renderer has no elevation layer, so the ridge is **not** drawn. Inventing relief without a DEM would be fabricated.
   - Only mapped woodland and scrub inside the bbox is shown, as a darker canopy tone.

## Validation

- After rebasing onto Changi (#30), workbench `hana-4ff53bc3-c415-4938-8a9b-9159598a76d1`: TypeScript strict check passed, Vitest 311/311 (26 files) passed, and the production Vite build passed. A test walks the shader `uPattern` chain and the Canvas fallback to prove Changi 13/14 and GRU 15–17 never share a branch and an unknown id 18 draws no mark. Workbench `hana-ce5b82f4-c2b9-4d86-a054-7f50a59b5051`: Python unittest 17/17 passed.
- The shared stand regression now includes GRU: 37 stands, 52 bridge geometries, with closed rings adding nothing and losing nothing. No alternate planner.
- New `tests/gru-scene.test.ts` covers:
  - manifest/URL resolution, region pack, catalog status, live allowlists and the empty replay;
  - runway designators, lengths and widths;
  - terminal west→east order, the tower between T2 and T3, and removal of the tower stub;
  - woodland, the LATAM/GOL/Azul identification and profile;
  - the LDM physical dimensions.
- CI is still required after parent integration.

## Preview review (PR #32)

- Captures: `pr-32.livediorama.pages.dev/?scene=sao-paulo-gru&theme=day|night&wx=CLR&at=-46.4745,-23.43,0.9`, plus tower close-ups at zoom 3, 5 and 7 and T3 at 2.2. They were reviewed read-only by Claude against the Commons tower and livery photos.
- **Round 1, 5/10.** The tower was hidden behind the T3 west connector, leaving only a dark stub. The cause was that footprints sort by centroid, and T3's centroid lies nearer the viewer than the tower base.
  - Fix: `slenderDrawDepth` draws a tower after any footprint it stands in, or that a ray from its base away from the viewer crosses within its projected height. A synthetic L-pier test covers this.
  - The T2/T3 labels sat on apron and were moved to the widest interior point of their footprints, with a test.
  - The shared fallback log no longer says "4-runway".
- **Round 2, 7.5/10.** The tower was visible, and the overlap with the connector was judged correct. The shaft still read as charcoal.
- **Round 3, 8/10.** Lighter paint only moved the shaft pixel from (72,69,63) to (95,92,86). The shared solid light floors viewer-facing faces at 0.50.
  - Shaft and head concrete now use the flat material (floor 0.62).
  - The cab glazing is taller. At night the cab uses the shared `lit` + `cabZ: 40` glow and red obstruction lamp from #35.
- **Round 4, 8.5/10.** Shaft pixel (135,132,124). Reported: no overlap, clipping, floating or orientation defects.
- **Round 5, 8.5/10 (after rebasing onto #35).** No regression. Night rose to 8.5 with the shared taxiway lamps and cab glow; tower 8.0, terminals 7.5, liveries 7.5. No confirmed overlap, clipping, floating or orientation defects.
  - Two possible cases were checked against the data. The tower point lies inside no building footprint, so it does not pass through the annex roof. The low shapes inside T2 are OSM kerb canopies (`building=roof`, 1-2 levels) and the people-mover station, not misplaced blocks.

- **Round 6, 7.5/10 (after rebasing onto #31).** #31's tower footprints, stand spatial index and taxiway filter are kept alongside `slenderDrawDepth`. Versus v5: no regression and no new overlap, clipping, floating or orientation defect. A few remote-pier aircraft shifted by a few pixels and touch nothing.
  - The reviewer called the shaft dark again, but the sampled shaft pixel is (135,132,124) in v4, v5 and v6 alike. The lower score is reviewer variance on the same render.
  - GRU added to the #31 stand checks: 37 stands, 0 airframe envelope vertices inside a building or tower, 25 ms plan time, density floor 37.

## Remaining fidelity gaps

- T3's long east pier has no bridges or aircraft. The shared stand planner rejects 20 of GRU's bridges on `doorPath`, and of the 22 bridges near T3 only 5 become stands. A shared-planner fix is needed; no T3-only stand list was faked.
- The cargo terminal uses the passenger glass/solar roof treatment. The tower head is simplified: one equipment ring, no second office tier, and the masts are thin.
- Live ADS-B reception is not confirmed. The HUD counts only live aircraft, not decorative parked ones.
- T2's long curved frontage, T3's pier roof and the cargo terminal use common building stylisation. No measured heights.
- The tower height is a photo estimate. The tower's AIP/DECEA position and height remain unverified.
- Terminal-specific airline placement (Azul at T1 remote stands, LATAM at T3 heavy stands) needs shared planner support.
- The Cantareira ridge and the surrounding Guarulhos urban massing outside the bbox are not represented.

## Round: 칸타레이라 산맥 (2026-12-07, #129·#130)

앞선 검수에서 "칸타레이라 산맥 미표현"은 확정된 결함이었다. 원인은 모델이 아니라 **공항 씬에 지형 패스가 아예 없었다**는 것이다: 지형 overlay는 해양 `MapLayer`만 그렸고 공항은 `AirportMapLayer`를 쓴다. GRU는 프레임 끝까지 평평한 베이지로 남았다.

- 지형 굽기: `scripts/bake_terrain.py sao-paulo-gru --margin-m 8000`, Copernicus GLO-30 + WorldCover `S24W048`. 결과 2658 x 2223 px, 10 m, 최고 1149.6 m, 2,040,402 B, bounds -46.605124,-23.531865 ~ -46.344876,-23.332135.
- 마진 0으로 구운 첫 bake는 화면에 단단한 사각 경계(베이지)를 남겼고, 20 km는 9.1 MB로 컸다. 8 km에서 2 MB로 경계가 프레임 밖으로 나갔다.
- 공항 레이어에 지형 패스를 넣고 `landmarkModelsReady` 정적 키에 `terrainSettled`를 포함해 한 번만 다시 굽게 했다. `terrainUrl`·`terrainMarginM`은 생성자 인자로 받는다(공항 레이어에는 scene manifest가 없었다).
- 색: overlay가 WorldCover 색을 함께 실어 multiply만 하면 베이지가 초록이 되고 구아룰류스 산업 지대가 농지로 읽혔다. `saturate(0)`로 명암만 남기고, `contrast(1.55) brightness(1.42) blur(1px)`로 평지 중간톤을 흰색 근처로 올려 평지는 밝게, 능선만 어둡게 남겼다.
- 검수: 운영 6.0 → PR #130 7.0 (낮), 밤 7.5. 능선 A(330,0-760,130)·B(760,0-1150,170)에서 계곡 주름이 읽힌다. 남은 지적: 그림자가 중립 회색이라 북쪽이 약간 차갑다, T1 과대·화물 라벨 위치는 미해결.

### relief 다섯 회차 (2026-12-07, #132)

앞선 4회차까지의 실패 원인은 렌더러가 아니라 **굽기 쪽 두 곳**이었다.

1. `relief = smoothstep(10, 45, h)`가 **절대 고도** 기준. GRU 고원은 700~1400 m라 전 지역이 relief 1이 되어 평지에도 틴트·커버·컨투어가 칠해졌다. → 씬 자체 저지대(2백분위)를 빼서 판정. 해수면 씬은 값이 그대로다. `reliefShare` 1.0 → 0.736.
2. 평지에도 수십 m 기복이 있어 여전히 얼룩이 남았다. → 60 m 데드존 추가. `reliefShare` 0.736 → 0.261.

렌더러: alpha 0.7, 낮 `saturate(0) contrast(1.3) brightness(1.55) blur(1px)`, 밤 `contrast(1.2) brightness(1.08)`.

- 미리보기 #132 재검수: 낮 7.5·밤 7.5, 60 m 경계에 하드 엣지 없음, 야간 결함 없음.
- **운영 재검수는 6.5**로 갈렸다("평지 blotches 남음, 북쪽 능선이 스머지"). 같은 빌드에서 검수자가 다르게 본 것이며, 원장은 보수적으로 운영값 6.5를 쓴다.
- 남은 격차: 평지 얼룩(데드존을 더 올리거나 기울기 임계값을 높여야), 북쪽 능선이 화면에서 차지하는 면적(패널에 가림), 그림자가 중립 회색이라 차갑게 보임.
