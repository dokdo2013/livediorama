# São Paulo GRU: blueprint → actual shared aviation scene

## Status

- Before: 0/10. There was no actual render, and the URL fell back to Busan North Port. After: **pending image review**. This is not a completed fidelity score.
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

## Remaining fidelity gaps

- No preview image score, no day/close/night visual review, no browser GPU shader confirmation and no live ADS-B response confirmation. This was a commit-only subtask.
- T2's long curved frontage, T3's pier roof and the cargo terminal use common building stylisation. No measured heights.
- The tower height is a photo estimate. The tower's AIP/DECEA position and height remain unverified.
- Terminal-specific airline placement (Azul at T1 remote stands, LATAM at T3 heavy stands) needs shared planner support.
- The Cantareira ridge and the surrounding Guarulhos urban massing outside the bbox are not represented.
