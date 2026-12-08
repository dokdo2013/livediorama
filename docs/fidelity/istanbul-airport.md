# Istanbul Airport (IST / LTFM): blueprint → actual shared aviation scene

## Status

- Before: 0/10, no actual render, URL fell back to Busan North Port. After: **5.5/10** (PR #34 preview review of head 897b1bd: day wide 5.5, pier D close-up 7, night wide 5, tower alone 4.5; TinySFO = 10). Not done.
- Real `SceneManifest` (`tr-istanbul` region pack), `LiveSceneId`, catalog live entry and OSM bundle now resolve `?scene=istanbul-airport`.
- Shared AirportMapLayer, static ground/building caches, common stand planner and the `AIRPORT_TOWERS` model table. No new animation loop and no per-frame geometry.
- Shared `/api/flights?scene=istanbul-airport` allowlist + ADS-B relay scene tuple, LTFM weather, optional AeroAPI airport enrichment. Empty sample-flights asset: no invented movement is labelled live. Actual live reception awaits preview/production validation.

## Evidence checked 2026-12-07

1. Official site [istairport.com](https://www.istairport.com/en) and its [airport map page](https://www.istairport.com/en/airport/maps/airport-map). The map is an interactive widget without a calibrated plan in the HTML, so geometry comes from OSM, not traced pixels.
2. OSM map API 3×3 bbox tiles (41.240,28.690,41.310,28.815), compiled by `scripts/fetch_airport_scene.py istanbul-airport` on the workbench (local egress hit OSM 429). Result: 6 runways, 832 taxiway ways, 26 aprons, 89 gate nodes, 1 bridge way, 380 building shapes after the common filter (273 KB bundle).
3. Runways, OSM way versions as fetched:
   - [16R/34L way 495799542](https://www.openstreetmap.org/way/495799542) 3,750 m × 60 m; [16L/34R way 584275419](https://www.openstreetmap.org/way/584275419) 3,750 m × 45 m.
   - [17L/35R way 584275418](https://www.openstreetmap.org/way/584275418) 4,100 m × 60 m; [17R/35L way 612294181](https://www.openstreetmap.org/way/612294181) 4,100 m × 45 m.
   - [18/36 way 779050479](https://www.openstreetmap.org/way/779050479) 3,060 m × 45 m.
   - [09 way 1537639378](https://www.openstreetmap.org/way/1537639378) v6 (2026-12-02): 2,820 m concrete, `note=Departure only`; `construction=yes` was removed in v5 (2026-11-15).
   - Cross-check: [Wikipedia Istanbul Airport, Runways](https://en.wikipedia.org/wiki/Istanbul_Airport#Runways) gives the same lengths/widths and "six runways (four main and two backups)", 09/27 2,819 m and projected to move east. Rendering six features is a map statement, not a claim that all are open simultaneously.
4. Terminal: [OSM way 687768729](https://www.openstreetmap.org/way/687768729) v74, `aeroway=terminal`, "İstanbul Havalimanı Terminal Binası", architecture Grimshaw, opened 2018-10-29. One terminal building (Wikipedia: one terminal in service, concourses A, B, D, F, G; C and E attached to the main terminal; G domestic; 143 boarding bridges). Pier labels are **derived from mapped gate refs** (A 11, B 27, D 17, F 17, G 9 gates; C/E 4 each folded into the terminal), not hand-placed. Pier G carries the "domestic" note from Wikipedia. JETEX-iGA (way 1461816142) is a separate small GA terminal kept as an ordinary building.
5. Tower: [OSM way 572703385](https://www.openstreetmap.org/way/572703385) v4 (2026-08-05): `man_made=tower`, `tower:type=air_traffic_control`, `height=90`, name "Hava trafik kontrol kulesi"; footprint centre 28.71763, 41.2840563 (footprint ≈12×23 m), between runway pairs 17 and 18 north-west of the terminal. Height corroborated by the [iGA press release, 2016-10-28](https://www.igairport.aero/en/media-center/press-releases/istanbul-new-airport-atc-tower-breaks-ground/) (90 m, Pininfarina + AECOM, tulip inspiration) and [Airport Technology](https://www.airport-technology.com/news/newsconstruction-of-atc-tower-begins-at-istanbul-new-airport-turkey-5654194/) (90 m, 17 floors). [Interior Design, 2018-11-12](https://interiordesign.net/projects/istanbul-new-airport-debuts-with-tulip-inspired-control-tower-by-pininfarina-and-aecom/): 295 ft tower, milled glass-fibre reinforced concrete cladding.
   - The OSM tower footprint is excluded from the building layer so the renderer's generic 98 m tower lift cannot draw a second tower over the model. A second `aeroway=tower` footprint ([way 596215848](https://www.openstreetmap.org/way/596215848), no height, south-east apron) is kept as an ordinary low building because its height is not published.
5b. Terminal parts and gates (why the scene needed IST-specific compile steps):
   - The outline way 687768729 is also mapped as 73 `building:part` ways (piers `height=27`, 3 levels; elevated gate-front parts `building=roof`, `min_height=10`, `height=25`, `building:colour=#5d8da2`, e.g. ways [1282537127](https://www.openstreetmap.org/way/1282537127), [1342731052](https://www.openstreetmap.org/way/1342731052)). Drawn as separate blocks they doubled the terminal and walled off every gate (7 stands planned). `foldTerminalParts` folds parts whose centre or any vertex lies inside the outline into it and keeps the tallest part height.
   - Gate nodes mark hold-room doors 2.5–70 m inside the ~100 m wide piers. OSM also maps each stand as `aeroway=parking_position` with the gate's ref: 66/89 gates match one within 120 m. Their bearing (near end → far end of the stand line) becomes the gate `direction` (`directionSource=parking_position`), and the gate is moved along that bearing to where it leaves the outline (`osmPt` keeps the mapped node). 23 gates without a stand line keep the common wall-normal rule.
   - Shared fix: OSM `direction` is a compass bearing, but the renderer used it as a math angle (90° off in world axes x east / y south). No bundled scene carried a direction before IST, so `compassToWorldRad` changes no other scene's stands (all stand regressions unchanged).
   - Result through the common planner (after main #31 clearance search): 60 stands (59 gate-mounted), was 2 before these steps; 0 airframe envelope vertices inside any building or tower.
6. Tower shape: Commons [Istanbul airport tower.jpg](https://commons.wikimedia.org/wiki/File:Istanbul_airport_tower.jpg) (2021, CC BY-SA 3.0 de), [Tower of Istanbul Airport.jpg](https://commons.wikimedia.org/wiki/File:Tower_of_Istanbul_Airport.jpg) (2020) and ["Lalekule"](https://commons.wikimedia.org/wiki/File:Istanbul_Airport_%22Lalekule%22.jpg) (2019). Per-row sky/tower pixel runs gave: slender stem (~7 m), bud swelling to ~19 m across around 50 m, a waist under the cab, grey equipment floors (#8a878d), dark blue glazing (#284667–#2d4866), sunlit GFRC #d2cfce–#dad7d5. Blender `tools/models/istanbul.py` → `landmark-ist-tower.ldm`: 1,976 triangles, 58.6 KB (under the 65 KB tower budget), 21.1 × 21.1 × 90 m. Sturdy white stem (~8 m) rising almost straight to ~40 m, then a tulip/trumpet flare with six twisted petal ribs to its widest white lip (~19.6 m) directly under the cab at 72 m, leaning ~2.2 m to one side (cantilevered lip); grey equipment ring, lower glazed tier, white eave, upper glazed tier, roof disc, antenna deck and mast. PR #34 reviews: cut 1 was grey with petal tips rising past the cab like horns; cut 2 had a mid-height bulb on a thin stick stem (the bluish shadow side of the stem had been counted as sky in the per-row profile); cut 3 read as a near-straight cylinder with a dark disc on the roof (grey antenna deck), so the flare was doubled and the deck made white. Petal count, twist, lean, ring heights and widths remain **photo estimates**, not drawings. No Commons image is redistributed.
7. Airlines (stylised fin cues, not exact logos):
   - Turkish Airlines (TK/THY): IST hub ([Wikipedia](https://en.wikipedia.org/wiki/Turkish_Airlines)); white fuselage, red fin `#C70A0C` and white disc with red wild goose from [Commons logo SVG](https://commons.wikimedia.org/wiki/File:Turkish_Airlines_logo_2019_compact.svg); colour checked on [TC-LLC 787-9 at IST](https://commons.wikimedia.org/wiki/File:Turkish_Airlines_Boeing_787-9.jpg).
   - AJet (VF/TKJ): Turkish Airlines low-cost subsidiary, bases Ankara, Antalya and **Sabiha Gökçen** ([Wikipedia](https://en.wikipedia.org/wiki/AJet)), with some IST routes (IST destination table). Navy `#002554` + blue `#008FDA` from [logo SVG](https://commons.wikimedia.org/wiki/File:AJet_logo.svg), checked on [TC-OHF photo](https://commons.wikimedia.org/wiki/File:Hannover_Airport_AJet_Boeing_737-8_MAX_TC-OHF_(DSC3048).jpg).
   - Pegasus (PC/PGT): Sabiha Gökçen-centred; Istanbul Airport appears only as one of many bases ([Wikipedia](https://en.wikipedia.org/wiki/Pegasus_Airlines)). Yellow-orange fin from [TC-RDJ at SAW](https://commons.wikimedia.org/wiki/File:Pegasus_Airlines_TC-RDJ_Airbus_A320neo_at_Sabiha_G%C3%B6k%C3%A7en_%C4%B0nternational_Airport_18.04.2025_01.jpg), red `#E31F26` from the [logo SVG](https://commons.wikimedia.org/wiki/File:Pegasus_Airlines_logo.svg). **Not parked on IST stands**; only recognised when live ADS-B shows PGT.
   - The `ist` stand profile (5 TK : 1 AJet) expresses hub identity, **not measured traffic share or real stand allocation**.

## Validation

- Workbench `hana-245a661a-8c0a-4c91-be64-89d0c89ae6fe`: TypeScript strict check, 307/307 Vitest tests, production Vite build; `hana-ce8d45df-6dd7-44d7-9c47-02d8bb4a4a0e`: Python 17/17. CI is still required after parent integration.
- New `tests/istanbul-scene.test.ts`: manifest/URL resolution, region pack, catalog status, live allowlists, empty replay, all six runways with OSM widths and lengths, west/east ordering, single terminal, gate-derived pier labels, no duplicate tower footprint, airline identification/profile, LDM physical dimensions.
- Common stand regression includes IST (gate-only fallback, one mapped bridge way). No alternate planner.

## Remaining fidelity gaps

- Terminal roof is the common stylised glass treatment; the real Grimshaw roof's skylight grid, the long landside canopy and the star-shaped pier ends are not modelled beyond the OSM footprint. No measured heights.
- Only one jet-bridge way is mapped in OSM; bridges are the planner's gate-mounted stand-ins at 50 gates, not mapped bridge geometry. 23 gates lacking a stand line and remote (bus) stands are not parked.
- Cargo (Turkish Cargo) and Turkish Technic hangar areas use the common building style; no SmartIST/cargo branding.
- Terrain: no DEM; Black Sea coast and former quarry lakes come from OSM coastline/water only.
- No preview image score, no day/night visual regression, no browser GPU shader confirmation or live ADS-B response confirmation in this commit-only subtask. Parent must validate preview and deployment before claiming it is live in production.
- PR #34 preview review (897b1bd) open defects: tower lacks the real asymmetric twisted tulip surface and round drum podium (podium is the OSM building outline), stem still slender (~7.5:1 vs ~4.5:1); wide-zoom label declutter hides 16L/34R, 17R/35L and piers A/D/F; a live callsign label can sit on the 16R/34L runway label; suspected airframe/structure overlaps at the pier D root and pier F tip; night terminal reads dark.


## Attempts audit (2026-12-07)

- 전체 after: 5.5 ([PR #34 검수](istanbul-airport.md#status)). 기존 부분점수나 과거 점수를 새 전체 점수로 바꾸지 않았습니다.
- 시도/막힘: OSM 실제 씬/게이트 기반 스탠드·라벨, Blender 튤립 관제탑, 공용 도장·ADS-B 연결 [PR #34](https://github.com/dokdo2013/livediorama/pull/34), 공용 야간 벽/창 [PR #73](https://github.com/dokdo2013/livediorama/pull/73). 막힘: [검수](istanbul-airport.md#remaining-fidelity-gaps)의 꼬인 튤립·원형 기단/지붕 미복원·겹침 의심, #73 후 재점수 없음.
- 결함/판정: pier D/F 기체/구조물 겹침 의심 [잔여 검수](istanbul-airport.md#remaining-fidelity-gaps). 7 미달.

## 야간 지면 대비 (2026-12-07, #152)

검수: 밤에 "forest·land·road가 배경과 몇 단 차이뿐이라 활주로 등불 없이는 비행장 형태가 사라진다".

- **측정:** 밤 forest `(37,45,58)`, road `(37,45,58)`로 완전히 같은 값. map land 야간 톤은 `#1C2635`.
- **첫 시도가 틀렸다:** `TROPICAL` 야간 톤을 벌렸는데 Istanbul에 아무 변화가 없었다. 이유는 이 씬이 **landuse가 0개**이고 숲이 `parks`로 오며, 공항 레이어(`airport-map-layer`)가 자체 톤표(`tones()`)를 쓰기 때문이다. 해양 레이어의 `TROPICAL` 경로를 안 탄다.
- **확정:** 공항 톤표 `grass` 야간 `#182C2B` → `#24433A`(1차, 밤 5→7) → `#213D35`(5% 낮춤) → `#1F3634`(청회색).
- **점수:** 미리보기 밤 7, 운영 재검수 밤 6. 같은 빌드를 다르게 본 것이라 원장은 보수적으로 6.0.
- **남은 격차:** 공항 안 grass와 바깥 `parks`가 여전히 비슷해 경계가 형태로만 읽힌다. 활주로 포장이 grass와 가까워 등불이 꺼지면 구분이 안 된다(포장을 조금 밝혀야 함). 녹색 임계등이 grass 위에서 대비가 약해졌다.

## 2026-12-07 다섯 회차 (#192~#196)

1. **UTC+3:** 터키는 2016년부터 연중 UTC+3(서머타임 없음). `getSceneTimezone`에 `TR` 케이스가 없어 경도 폴백으로 UTC+2가 됐고 시간대 조명도 1시간 어긋났다. `TRT`(180분) 추가.
2. **없는 활주로 3개 제거:** 씬에 활주로 6개가 있었는데 OSM 원본(28.72-28.76, 41.25-41.28) 확인 결과 IST 필드에는 **17L/35R(way 584275418)·17R/35L(612294181)·18/36(779050479) 세 개뿐**. 09/27은 터미널 남쪽, 16R/34L·16L/34R은 약 2km 서쪽으로 **bbox가 넓어 다른 이스탄불 비행장 활주로까지 수집**된 것. 세 개와 그 라벨 제거.
3. **택시레인 페이드:** OSM `taxilane`을 줌과 무관하게 전부 같은 굵기로 그려 터미널 위에 노란 격자가 됐다. zoom 0.5 미만에서 알파·굵기 감소. 0.3(텍스처로 읽힘)·0.55(op와 같음) 측정 후 **0.45** 확정.
4. **포장 없는 택시웨이 제거:** 택시웨이 832개 vs apron 26개(3.39km², 필드 7.98×5.40km)로 **820개가 apron 밖**에서 시작해 맨땅에 선만 그려졌다. apron 위 또는 활주로 260m 이내만 유지. **포장을 지어내지 않고 선을 지웠다.** 6배 크롭으로 apron 위 획 무손실 확인(8/10).
5. **활주로 라벨 3개:** 라벨 우선순위가 활주로를 일반 POI(320)로 두어 터미널·관제탑에 밀렸다. `terminal`과 같은 550으로. 셋 다 표시.

**남은 격차:** 관제탑 비대칭 꼬임·원형 기단 미복원, T1 ANA색·T2 남쪽 겹침 후보.
