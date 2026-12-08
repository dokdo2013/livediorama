# Shanghai Yangshan Deep-Water Port: real-scene minimum

Status: **in-progress**. PR #29 review: **4/10**; PR #33 follow-up review: **6/10** (5.5-6.5), TinySFO = 10, image-reading review, not a measurement.
This is not a claim of TinySFO fidelity or validated current AIS coverage.

## Sources inspected 2026-12-07

- OSM API map tiles, WGS84 bbox `121.990,30.595,122.125,30.680`. `scripts/fetch_maritime_scene.py shanghai-yangshan --map-only --osm-tiles --cache=<dir>` uses the common `maritime_land.py` coastline/multipolygon pipeline. Overpass endpoints returned 502/empty responses; direct OSM 2×2 tiles succeeded after 429 backoff. A second cached collection reproduced the 86.1 KiB map. Attribution: OpenStreetMap contributors (ODbL).
- [SIPG Shangdong Branch official company description](https://shangdong.portshanghai.com.cn/gsgk/index.jhtml), published 2020-06-16. Explicitly locates Phase IV **south of Donghai Bridge, at the westernmost end** of Yangshan; reclaimed from Kezhushan and the two Wugui islands. States 2.23 million m², seven berths, 2,350 m quay, average 15.5 m berth depth, remotely controlled double-trolley quay cranes, AGVs and automated rail-mounted yard cranes. These facts describe the terminal, not measured current equipment positions.
- [SIPG 50 Million TEUs news, 2024-12-25](https://en.portshanghai.com.cn/LatestNews/4310.jhtml), [official photo](https://en.portshanghai.com.cn/u/cms/www/202412/25130729nm8q.png). Confirms Phase IV automated terminal operation, photo evidence only; no coordinate surveying from the photo.
- [Esri World Imagery geographic export](https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?bbox=121.99,30.595,122.125,30.68&bboxSR=4326&imageSR=4326&size=1200,800&format=jpg&f=image), inspected in ego, screenshot `/private/tmp/yangshan-esri.png`. Basemap imagery date/ground resolution not established; not redistributed as game geometry. Coordinates are taken from OSM, not Chinese GCJ-02 map pins.
- [Commons Yangshan Deepwater Port category](https://commons.wikimedia.org/wiki/Category:Yangshan_Deepwater_Port), [Panorama Yangshan](https://commons.wikimedia.org/wiki/File:Panorama_Yangshan.jpg), [Port of Shanghai, Yangshan Deep-water Harbour Zone, 02](https://commons.wikimedia.org/wiki/File:Port_of_Shanghai,_Yangshan_Deep-water_Harbour_Zone,_02.jpg). The category contains older 2013 photos; these are historical appearance references, not a current Phase IV inventory. No source photos copied into runtime assets.

## Implemented

- `?scene=shanghai-yangshan` now has its own manifest, runtime SceneId, live world card, server-side allowlist, map URL, AIS bbox and ZSPD weather. Generic maritime controller, shared AIS adapter and normal empty-feed state are reused without a new polling or fake vessel path. CN time is explicitly UTC+8/CST.
- OSM-derived **15 land polygons, 1 inland-water polygon, 15 coastlines, 26 landuse polygons, 19 pier/quay features, 14 bridge lines, 32 road lines, 86 building masses, 217 crane nodes, 26 seamarks**. Importer drops four tunnel roads. Natural islands, reclaimed east and west terminal areas, harbour/industrial ground and the southern Donghai sea viaduct are now actual map geometry, not a Busan stand-in.
- The Phase IV label/zone is at the reclaimed **west island (122.025,30.654)**. The old blueprint coordinate is near the eastern terminals and cannot stand in for Phase IV. Donghai southern-approach label is on the **western sea curve (122.002,30.670)**, not the east island access road. Label positions are cartographic estimates, not berth survey coordinates.
- 217 crane positions come from actual tagged OSM nodes (152 `gantry_crane`, 65 `portal_crane`), captured in `tests/fixtures/yangshan-cranes-osm.json` and joined to the existing crane survey/classifier. No registry `extraCranes`, no newly invented equipment rows. Existing geometry checks decide which are quay cranes; OSM yard gantries are not an authoritative STS inventory.
- Empty archived replay, **zero invented AIS observations**. The provider may return no live ships. `live` means the scene is implemented with the common live data path, not guaranteed receiver coverage.
- The existing shared `HarborMapLayer` and controller static layer cache remain unchanged. Existing shared crane sprites are reused. No new per-frame geometry or scene-specific draw loop.

## Tests and remaining gaps

- Workbench strict typecheck, **299 Vitest tests / 24 files**, production Vite build and **17 Python tests** passed (workbench `hana-04b661bf-a44c-464b-b28d-202cf226d9a0`). Initial `npm ci` failed because this repo has no lockfile; used `npm install --package-lock=false` without adding one. An initial regional-pack test caught the absent Shanghai pack: use the existing neutral right-driving `generic` pack rather than borrowing Hong Kong's left-hand traffic/livery.
- Fixtures test Phase IV west island, east quay apron and Dayangshan as land; the deep-water approach, bridge sea crossing and inter-island channel as water. Own manifest/world-card/allowlist/timezone, renderer construction, bridge line presence, empty replay and source-node crane positions are covered.
- No new preview server was started. PR preview/production URL and day/close/night visual review are the parent integration step. No visual score is asserted.
- Yard **ground extents** are OSM landuse, not a fabricated container block grid. Individual Phase IV rail rows/AGVs, exact crane orientation/livery/scale and current counts remain unverified. `containerYards: []` deliberately avoids filling water or natural islands with invented stacks.
- Bridge is the OSM southern sea approach using the shared generic elevated-road rendering. **No Blender Donghai pylon model added**: the principal cable-stayed navigation span is well north of this terminal bbox; an arbitrary terminal-side pylon would be misleading. Whole 32.5 km bridge, exact viaduct heights, substructure and piers are not reconstructed.
- Building heights and roofs use existing generic estimates, not a surveyed terminal architecture model. Renderer cropping/surface data beyond the bbox has the same limitations as the shared OSM pipeline.
- Commit is for parent cherry-pick only. Push, PR, CI, merge and deployment intentionally remain with the parent integration task.

## Follow-up 2026-12-07: bridge, reclamation, Phase IV, night, labels

PR #29 preview review (4/10) found: the Donghai Bridge stopping on the main island, a stray line in
the north-east, the whole north-east reclamation filled as land, no Phase IV cranes, empty yards,
no port lighting at night, two labels, and pale ellipses on the water. Changes:

- **Donghai Bridge gap = Xiaoyangshan Tunnel.** OSM ways 288011769/288011774 (`tunnel=yes`,
  `tunnel:name:en=Xiaoyangshan Tunnel`) carry the bridge under the hill between the Kezhushan-side
  viaduct and the `bridge=yes` viaduct 10411013/288011768. The importer now keeps main-road tunnels
  in a `tunnels` layer, drawn as a dashed covered alignment with dark portal mouths, and imports the
  hill above it (`natural=bare_rock`/`scrub`/`wood`, 36 rock areas). The viaduct across the island's
  back area stays elevated: OSM tags it `bridge=yes`, `layer=1`.
- **Stray line removed.** OSM way 1530859755 (`man_made=breakwater`, 2 nodes, 2.3 km across open
  water) shows no structure in Esri World Imagery or the EOX Sentinel-2 cloudless mosaics 2023, 2024
  and 2025 (brightness profiles across the line are flat to +-2 levels). Dropped by way id.
- **North-east reclamation.** OSM's coastline closes it as one block. Esri and all three Sentinel-2
  mosaics show open sea in its north-east part (mean colour equal to the sea sample in every image),
  a tidal flat behind a thin causeway, and a pond on the east seawall. The importer cuts the land
  ring to the fill that is visible in all of them (`seaCuts`), adds the pond as a basin and the
  causeway/seawall as breakwaters. Two diked cells further west (pale pits, possibly shallow water)
  stay land: the imagery is not conclusive. Probe points cover sea, flat, pond and fill.
- **Phase IV quay cranes: imagery, not OSM.** OSM maps no crane on this quay. 28 machinery-house
  positions were read from Esri World Imagery (~0.5 m/px) and cross-checked against red-frame blobs
  detected on the same imagery (25 of 28 within 10 m along the quay; the 3 western ones are
  vision-only). A quay box (`osm: null`) gives them the large size and the red-frame/white-house paint
  seen on the imagery. Counts and positions are an imagery snapshot of unknown date, not a live
  equipment inventory. The official SIPG description (seven berths, 2,350 m quay) is consistent.
- **Yards.** `scripts/build_yangshan_yards.py` writes `src/scenes/yangshan-yards.ts`:
  - Phase IV: 51 ASC blocks perpendicular to the quay, inside the yard outline read from Esri,
    block axis N18E from a structure-tensor orientation of the imagery (stripes N18-22E; quay
    normal N15.5E).
  - Phases I-III: block rows parallel to the quay, only within 230 m of an OSM yard gantry crane
    node and inside OSM harbour/industrial landuse; axis from the OSM quay crane line (matches the
    120-126 degree stripes on the imagery). Two imagery-reviewed exclusions (an unmapped warehouse
    roof, a trailer park).
  - Every bay is on OSM land, outside water/rock/buildings, 16 m clear of roads/bridges/tunnels and
    behind the quay apron. The bay pattern (pitch, tiers, colours) is a rendering pattern, not a
    surveyed stack inventory. Imagery placement review of the seeds: Phase IV 8.5/10, Phases
    I-III 7/10 before the exclusions.
- **Night.** Yard floodlight pools come from the yard seeds (one pool per area: seeds inside an
  existing pool add none) and are baked in the static ground layer as in the other ports. Raised
  decks get lamp positions precomputed once (every 60 m, alternating sides); the overhead pass only
  fills them.
- **Labels** from OSM names: Kezhushan Bridge (`man_made=bridge` 1193094941), Xiaoyangshan Tunnel,
  Lesser Yangshan Island (relation 11591982), Dazhitou Island, Shenjiawan, the reclamation
  (`landuse=construction`). The east label moved off the elevated road onto the yard and reads
  "Phases I-III": Wikipedia (Yangshan Port, construction phases) gives nine berths for Phases I-II
  and seven for Phase III, but no quay positions, so no per-phase labels are placed.
- **Pale ellipses.** The screen-fixed cloud veil of the shared atmosphere is now only drawn with
  fog or precipitation. In clear air it read as stains on open water (all scenes).
- **Vessels.** Still no archived or invented AIS: the imagery shows ships at the Phase IV berths,
  but a snapshot of unknown date is not a live berth state and is not drawn.

Remaining: per-phase terminal boundaries and operator paint for Phases I-III; inland
empty-container depots; exact stack heights and counts; Donghai Bridge navigation span (outside this
bbox); live AIS coverage of the area is unverified.

### PR #33 preview review (2026-12-07)

Captures `/private/tmp/ys-fu-{wide,phase4,east,night}-r2.png` (local, not published) of
`pr-33.livediorama.pages.dev`, read-only `claude -p` review against TinySFO: **6/10 (5.5-6.5)**.
Confirmed: fog ellipses gone, Donghai Bridge reads continuous through the tunnel, ~25 Phase IV quay
cranes with perpendicular blocks, NE water/land boundary, deck lamps and yard glow at night.
Remaining: Phases I-III quay cranes drawn much smaller than Phase IV; east yard rows look scattered
and touch one L-shaped building; containers turn uniformly dark at night and the tunnel dash is too
bright; a dangling ramp end and an isolated pier line (OSM data); terminal labels over containers;
no vessels.


## Attempts audit (2026-12-07)

- 전체 after: 6.0 (5.5~6.5) ([PR #33 검수](shanghai-yangshan.md#pr-33-preview-review-2026-12-07)). 기존 부분점수나 과거 점수를 새 전체 점수로 바꾸지 않았습니다.
- 시도/막힘: OSM 실제 씬 구현 [PR #29](https://github.com/dokdo2013/livediorama/pull/29), 위성 판독 크레인·야드/암반 언덕·수면 경계 [PR #33](https://github.com/dokdo2013/livediorama/pull/33), 터널/야간 조명·라벨 렌더링 [후속 기록](shanghai-yangshan.md#follow-up-2026-12-07-bridge-reclamation-phase-iv-night-labels). 막힘: [PR #33 검수](shanghai-yangshan.md)의 크레인 스케일·불규칙 야드·고가 램프 끝·야간 단색·AIS 미수신.
- 결함/판정: 동쪽 L자 건물/야드 겹침 등 기존 원장 잔여, 7 미달.

## Phase IV 라벨 앵커 (2026-12-07, #167)

검수: "Phase IV 라벨이 컨테이너 야드 하단을 덮어 일부 행이 안 보인다."

- **첫 시도가 틀렸다:** `scene.zones` 앵커를 옮겼는데 미리보기에서 라벨이 **픽셀 단위로 그대로**였다. 번들에서 `zoneYangshanPhase4`를 grep하면 i18n 정의·scene 정의 4회뿐이고 소비 0회. `"Yangshan Phase IV"`로 찾으니 실제 소스가 나왔다.
- **진짜 소스:** `map-osm.json` 최상위 `landmarks`의 `ys-phase4`(`lat 30.654, lon 122.025`). 우연히 zone 앵커와 같은 값이었다. 라벨은 landmark 좌표에 그려진다.
- **수정:** `ys-phase4` → `lat 30.6488, lon 122.0205`(퀴 남쪽 해안 바로 아래). 3D STS 크레인은 `crane-terminals.ts`의 ring을 따르므로 영향 없음.
- **두 번째 조정:** 처음엔 30.6452로 너무 내려 라벨이 물 위에 떠 "어느 터미널인지 모호"해졌다(6.5). 해안에 붙여 7.8.
- **점수:** 6.0 → **6.5(원장, 보수적)**, 미리보기 7.8. 운영 지도에 `30.6488, 122.0205` 반영 확인.
- **남은 격차:** Kezhushan Bridge 라벨과 같은 높이라 한 쌍으로 읽힌다(8px 왼쪽·4px 아래로 더 벌리면 완전 분리). `ys-east`(Phases I~III)는 이미 물 위 앵커지만 터미널이 그 지점을 넘어 스택 위에 얹힌다.
