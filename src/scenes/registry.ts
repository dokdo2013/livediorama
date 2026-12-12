import { distanceMeters } from "../core/projection";
import {
  BUSAN_HARBOR_BRIDGE,
  BUSAN_HARBOR_BRIDGE_PYLON_MODEL,
  KOEHLBRAND_BRIDGE,
  KOEHLBRAND_BRIDGE_PYLON_MODEL,
  STONECUTTERS_BRIDGE,
  STONECUTTERS_BRIDGE_PYLON_MODEL,
} from "../renderer/diorama/cable-stayed";
import type {
  GlobalSceneCatalogEntry,
  LandmarkBuildingDef,
  LiveSceneId,
  SceneId,
  SceneManifest,
} from "../types/diorama";
import { YANGSHAN_YARD_SEEDS } from "./yangshan-yards";
import { LB_GATEWAY_SPAN, VINCENT_THOMAS } from "./la-bridges";
import { PANAMA_LOCK_SITES, PANAMA_MULE_TRACKS, PANAMA_TERRAIN } from "./panama-locks";

export const BUSAN_NORTH_PORT_SCENE: SceneManifest = {
  id: "busan-north-port",
  region: "kr-busan",
  domain: "maritime",
  countryCode: "KR",
  code: "KRPUS · N",
  nameEn: "Busan North Port",
  nameKo: "부산항 북항",
  shortEn: "North Port",
  shortKo: "북항",
  bbox: { minLat: 35.068, minLon: 129.028, maxLat: 35.128, maxLon: 129.124 },
  aisBbox: { minLat: 35.055, minLon: 129.015, maxLat: 35.135, maxLon: 129.135 },
  defaultCenter: { lon: 129.069, lat: 35.102 },
  // About 0.28 px/m (was 0.144): Gamman and Sinseondae read as cranes, stacks and berthed ships
  // instead of small terminals among hills. Blind A/B, 2026-12-11, two runs with the order swapped:
  // closer framing won both (8 vs 6 each). Singapore Strait was tested the same way and lost both, so
  // its framing is unchanged.
  defaultZoomScale: 2.18,
  view: { headingDeg: 328, tiltDeg: 45 },
  weatherStation: "RKPK",
  mapUrl: "/scenes/busan-north-port/data/map-osm.json",
  // Copernicus GLO-30 relief, baked once: scripts/bake_terrain.py.
  terrainUrl: "/scenes/busan-north-port/data/terrain.webp",
  sampleReplayUrl: "/scenes/busan-north-port/data/sample-replay.json",
  // Official BPT (Sinseondae/Gamman) and Hutchison Ports Busan berth schedules; no bundled sample,
  // so nothing is shown when the live schedule is unavailable.
  liveBerthsApiUrl: "/api/berths?scene=busan-north-port",
  channelCoords: [
    [129.118, 35.072],
    [129.101, 35.084],
    [129.084, 35.095],
    [129.064, 35.1055],
    [129.054, 35.111],
    [129.048, 35.113],
  ],
  // Container yards are generated from OSM terminal areas and imagery: src/scenes/maritime-yards.ts.
  containerYards: [],
  // 부산항대교 cable-stayed section (60 + 227 + 540 + 227 + 60 m) fitted symmetrically on the
  // centre line of the two mapped carriageways, inside OSM way 496277561. See
  // docs/fidelity/busan-north-port.md.
  bridgeSpan: {
    approachSW: [129.060735, 35.102053],
    p1: [129.062891, 35.103946],
    p2: [129.066947, 35.107508],
    approachNE: [129.069103, 35.109401],
    cableStayed: BUSAN_HARBOR_BRIDGE,
    pylonModel: BUSAN_HARBOR_BRIDGE_PYLON_MODEL,
  },
  zones: [
    { key: "zoneBridge", lon: 129.0642, lat: 35.1056, radiusM: 550 },
    { key: "zonePassenger", lon: 129.0488, lat: 35.1157, radiusM: 750 },
    { key: "zoneJaseongdae", lon: 129.0672, lat: 35.1172, radiusM: 800 },
    { key: "zoneUam", lon: 129.0772, lat: 35.1178, radiusM: 750 },
    { key: "zoneGamman", lon: 129.0788, lat: 35.1068, radiusM: 800 },
    { key: "zoneSinseondae", lon: 129.0928, lat: 35.103, radiusM: 950 },
    { key: "zoneYeongdo", lon: 129.0555, lat: 35.0865, radiusM: 1400 },
    { key: "zoneChannel", lon: 129.104, lat: 35.082, radiusM: 1700 },
  ],
  defaultZoneKey: "zoneInnerHarbor",
};

export const BUSAN_NEW_PORT_SCENE: SceneManifest = {
  id: "busan-new-port",
  region: "kr-busan",
  domain: "maritime",
  countryCode: "KR",
  code: "KRPUS · W",
  nameEn: "Busan New Port",
  nameKo: "부산항 신항",
  shortEn: "New Port",
  shortKo: "신항",
  bbox: { minLat: 34.992, minLon: 128.765, maxLat: 35.098, maxLon: 128.882 },
  aisBbox: { minLat: 34.965, minLon: 128.75, maxLat: 35.105, maxLon: 128.89 },
  // 128.795 / 35.064: the yards sit west of the old centre (their clips span world x -4,694 .. +355 m
  // against 128.811), so the previous default put the terminal on the left of the frame and left the
  // right half empty. Measured on the operating night frame at 1600x1000: the old centre drew 138
  // warm yard-lamp pixels with 79.6 % of the frame under luminance 40; this centre draws 1,073 lamps
  // (7.8x) with 38.1 % dark. Same zoom, same heading, only the centre moves.
  // Nudged north from 35.064: the grey terminal band measured y 195-330 of a 915 px canvas, i.e. the
  // subject sat in the top quarter with hill and open water filling the bottom ("too small in the
  // frame, dead space below it"). Moving the centre SOUTH pushed it further up (y 60-180), so the
  // tilt maps the opposite way - 35.078 brings it down toward the middle.
  defaultCenter: { lon: 128.795, lat: 35.078 },
  // 1.06: the default overview lands at about 0.113 px/m on a 1600 x 1000 window, above the 0.1 where
  // the merged yard blocks and the quay cranes are drawn and the 0.11 where buildings are (0.78 gave
  // 0.083: empty slabs, no cranes, no back-land buildings).
  // Raised from 1.06 after the yard port (#694): at 1.06 the terminal occupies 1.5 % of the frame and
  // the stacks read as texture rather than blocks. 1.30 puts the quay and both container yards across
  // the middle of the frame. Measured before/after on the preview against the same default view.
  defaultZoomScale: 1.3,
  view: { headingDeg: 346, tiltDeg: 45 },
  weatherStation: "RKPK",
  mapUrl: "/scenes/busan-new-port/data/map-osm.json",
  // The OSM fetch closes its land ring along its own clip box; that edge crossed the
  // default view as a ruler-straight fake coastline, so it is pushed off-screen.
  landReachM: { w: 3000 },
  // Copernicus GLO-30 relief, baked once: scripts/bake_terrain.py.
  terrainUrl: "/scenes/busan-new-port/data/terrain.webp",
  sampleReplayUrl: "/scenes/busan-new-port/data/sample-replay.json",
  sampleBerthsUrl: "/scenes/busan-new-port/data/sample-berths.json",
  liveBerthsApiUrl: "/api/berths?scene=busan-new-port",
  channelCoords: [
    [128.786, 34.996],
    [128.796, 35.015],
    [128.802, 35.035],
    [128.795, 35.056],
    [128.798, 35.0725],
    [128.826, 35.0745],
  ],
  // Container yards are generated from OSM terminal areas and imagery: src/scenes/maritime-yards.ts.
  containerYards: [],
  // Ship-to-shore cranes read from Esri World Imagery (0.5 m/px crops along each quay, 2026-12-07;
  // OSM maps none here): one point per crane body on its rail, overlaps between crops removed, and
  // the south quay points fitted to its 78.6 deg rail line. Cranes the imagery does not show are not
  // added. Method and crops: docs/fidelity/busan-new-port.md.
  extraCranes: [
    // North Container Terminal: PNIT, PNC, HJNC (45).
    [128.78544, 35.07800], [128.78635, 35.07800], [128.78728, 35.07800], [128.78776, 35.07800],
    [128.78857, 35.07800], [128.78905, 35.07800], [128.78982, 35.07800], [128.79126, 35.07800],
    [128.79186, 35.07800], [128.79248, 35.07800], [128.79397, 35.07800], [128.79593, 35.07800],
    [128.79817, 35.07800], [128.79987, 35.07800], [128.80056, 35.07800], [128.80144, 35.07800],
    [128.80310, 35.07800], [128.80394, 35.07800], [128.80426, 35.07800], [128.80458, 35.07800],
    [128.80720, 35.07800], [128.80838, 35.07800], [128.80886, 35.07800], [128.80942, 35.07800],
    [128.80973, 35.07800], [128.81034, 35.07800], [128.81211, 35.07800], [128.81247, 35.07800],
    [128.81285, 35.07800], [128.81320, 35.07800], [128.81424, 35.07800], [128.81479, 35.07800],
    [128.81700, 35.07800], [128.81734, 35.07800], [128.82054, 35.07800], [128.82088, 35.07800],
    [128.82121, 35.07800], [128.82153, 35.07800], [128.82186, 35.07800], [128.82471, 35.07800],
    [128.82520, 35.07800], [128.82629, 35.07800], [128.82661, 35.07800], [128.82710, 35.07800],
    [128.82778, 35.07800],
    // South Container Terminal: BCT, BNCT, HPNT (37).
    [128.79378, 35.06468], [128.79441, 35.06478], [128.79751, 35.06529], [128.79784, 35.06535],
    [128.79817, 35.06540], [128.79858, 35.06547], [128.79891, 35.06552], [128.80214, 35.06605],
    [128.80247, 35.06611], [128.80398, 35.06636], [128.80431, 35.06641], [128.80535, 35.06658],
    [128.80763, 35.06696], [128.80839, 35.06709], [128.80880, 35.06715], [128.80923, 35.06723],
    [128.81085, 35.06749], [128.81141, 35.06758], [128.81194, 35.06767], [128.81350, 35.06793],
    [128.81394, 35.06800], [128.81517, 35.06821], [128.81648, 35.06842], [128.81689, 35.06849],
    [128.81752, 35.06859], [128.82101, 35.06917], [128.82134, 35.06922], [128.82164, 35.06927],
    [128.82205, 35.06934], [128.82580, 35.06996], [128.82633, 35.07005], [128.82666, 35.07010],
    [128.82830, 35.07037], [128.82904, 35.07049], [128.83003, 35.07066], [128.83036, 35.07071],
    [128.83069, 35.07077],
    // DGT: nine blue cranes on the finished part of the N-S quay (35.0716-35.082), read from four
    // 0.5 m/px crops along the quay (2026-12-07, docs/fidelity/busan-new-port.md); the quay south of
    // 35.0716 is still caissons and reclamation, and the new pier at its north end has rails only.
    [128.77470, 35.07224], [128.77470, 35.07282], [128.77470, 35.07337], [128.77470, 35.07375],
    [128.77470, 35.07560], [128.77470, 35.07587], [128.77470, 35.07974], [128.77470, 35.08013],
    [128.77470, 35.08052],
  ],
  zones: [
    { key: "zoneNewNorthTerminal", lon: 128.810, lat: 35.0775, radiusM: 2200 },
    // Dongwon Global Terminal (the west container terminal, automated); PNIT's quay east of 128.783
    // belongs to the north terminal.
    { key: "zoneNewWestTerminal", lon: 128.7735, lat: 35.0765, radiusM: 800 },
    { key: "zoneNewSouthTerminal", lon: 128.818, lat: 35.068, radiusM: 1800 },
    { key: "zoneNewFeederPier", lon: 128.855, lat: 35.076, radiusM: 1400 },
    { key: "zoneNewGadeokChannel", lon: 128.796, lat: 35.028, radiusM: 3200 },
    { key: "zoneNewGadeokdo", lon: 128.832, lat: 35.036, radiusM: 2200 },
  ],
  defaultZoneKey: "zoneNewBasin",
};

export const SEOUL_STATION_SCENE: SceneManifest = {
  id: "seoul-station",
  region: "kr-seoul",
  // Depths of the underground levels are approximate (station boxes are not surveyed in the map data).
  // The Seoullo deck uses the representative 16 m (MVRDV); "7017" in its name is the years 1970/2017.
  stationLevels: {
    hub: { lon: 126.9707, lat: 37.5545, radiusM: 360 },
    levels: [
      { id: "deck", floor: "RF", label: ["Seoullo 7017 walkway", "서울로 7017 고가보행길"], z: 16, color: "#4f9a5c", kind: "deck", anchor: { lon: 126.9712, lat: 37.5567 } },
      { id: "concourse", floor: "2F", label: ["KTX concourse over the tracks", "KTX 대합실 (선로 위 역사)"], z: 9, color: "#0E4DA4", kind: "concourse", anchor: { lon: 126.9707, lat: 37.5549 } },
      { id: "ground", floor: "1F", label: ["Surface platforms 1 to 14", "지상 승강장 1~14번"], z: 0, color: "#5F5E5A", kind: "ground", anchor: { lon: 126.9712, lat: 37.5528 } },
      { id: "line1", floor: "B2", label: ["Subway Line 1", "지하철 1호선"], z: -10, color: "#0052A4", kind: "underground", match: "line 1\\b|subway line 1" },
      { id: "line4", floor: "B3", label: ["Subway Line 4", "지하철 4호선"], z: -18, color: "#00A5DE", kind: "underground", match: "line 4\\b" },
      { id: "arex", floor: "B7", label: ["Airport Railroad (AREX)", "공항철도"], z: -48, color: "#0090D2", kind: "underground", match: "arex|airport" },
      { id: "gtxa", floor: "B8", label: ["GTX-A", "GTX-A"], z: -60, color: "#9A6292", kind: "underground", match: "gtx|great train" },
    ],
  },
  domain: "rail",
  countryCode: "KR",
  code: "KRSEL · RAIL",
  nameEn: "Seoul Station",
  nameKo: "서울역 플랫폼",
  shortEn: "Seoul Stn",
  shortKo: "서울역",
  bbox: { minLat: 37.541, minLon: 126.958, maxLat: 37.566, maxLon: 126.985 },
  aisBbox: { minLat: 37.541, minLon: 126.958, maxLat: 37.566, maxLon: 126.985 },
  defaultCenter: { lon: 126.9707, lat: 37.5542 },
  defaultZoomScale: 1.48,
  view: { headingDeg: 344, tiltDeg: 45 },
  weatherStation: "RKSS",
  mapUrl: "/scenes/seoul-station/data/map-osm.json",
  sampleReplayUrl: "/scenes/seoul-station/data/sample-trains.json",
  sampleCorridorUrl: "/scenes/seoul-station/data/sample-trains.json",
  channelCoords: [],
  containerYards: [],
  zones: [
    { key: "zoneSeoulConcourse", lon: 126.9707, lat: 37.5547, radiusM: 500 },
    { key: "zoneNamyeongThroat", lon: 126.9712, lat: 37.5445, radiusM: 700 },
  ],
  defaultZoneKey: "zoneSeoulConcourse",
};

export const SEOUL_EXPRESS_BUS_SCENE: SceneManifest = {
  id: "seoul-express-bus",
  region: "kr-seoul",
  // Depths of the underground levels are approximate.
  stationLevels: {
    hub: { lon: 127.0049, lat: 37.5049, radiusM: 330 },
    levels: [
      { id: "bays", floor: "1F", label: ["Boarding bays (Gyeongbu, Yeongdong, Honam)", "승차홈 (경부·영동·호남선)"], z: 0, color: "#5F5E5A", kind: "ground", anchor: { lon: 127.0056, lat: 37.506 } },
      { id: "mall", floor: "B1", label: ["Underground arcade and transfer hall", "지하상가·환승 통로"], z: -6, color: "#B0703C", kind: "concourse", anchor: { lon: 127.0044, lat: 37.5049 } },
      { id: "line3", floor: "B2", label: ["Subway Line 3", "지하철 3호선"], z: -13, color: "#EF7C1C", kind: "underground", match: "line 3\\b" },
      { id: "line7", floor: "B3", label: ["Subway Line 7", "지하철 7호선"], z: -21, color: "#747F00", kind: "underground", match: "line 7\\b" },
      { id: "line9", floor: "B4", label: ["Subway Line 9", "지하철 9호선"], z: -29, color: "#BDB092", kind: "underground", match: "line 9\\b" },
    ],
  },
  domain: "transit",
  countryCode: "KR",
  code: "KRSEL · BUS",
  nameEn: "Seoul Express Bus Terminal",
  nameKo: "서울 고속버스터미널",
  shortEn: "Express Bus",
  shortKo: "고속터미널",
  bbox: { minLat: 37.4985, minLon: 126.9945, maxLat: 37.5125, maxLon: 127.0155 },
  aisBbox: { minLat: 37.4985, minLon: 126.9945, maxLat: 37.5125, maxLon: 127.0155 },
  defaultCenter: { lon: 127.0056, lat: 37.5056 },
  defaultZoomScale: 1.52,
  view: { headingDeg: 14, tiltDeg: 45 },
  weatherStation: "RKSS",
  mapUrl: "/scenes/seoul-express-bus/data/map-osm.json",
  sampleReplayUrl: "/scenes/seoul-express-bus/data/sample-buses.json",
  sampleCorridorUrl: "/scenes/seoul-express-bus/data/sample-buses.json",
  channelCoords: [],
  containerYards: [],
  zones: [
    { key: "zoneGyeongbuTerminal", lon: 127.0058, lat: 37.5060, radiusM: 350 },
    { key: "zoneCentralCity", lon: 127.0036, lat: 37.5043, radiusM: 350 },
  ],
  defaultZoneKey: "zoneGyeongbuTerminal",
};

export const INCHEON_AIRPORT_SCENE: SceneManifest = {
  id: "incheon-airport",
  region: "kr-seoul",
  domain: "aviation",
  countryCode: "KR",
  code: "RKSI · ICN",
  nameEn: "Incheon Int'l Airport",
  nameKo: "인천국제공항",
  shortEn: "Incheon ICN",
  shortKo: "인천공항",
  bbox: { minLat: 37.434, minLon: 126.404, maxLat: 37.492, maxLon: 126.482 },
  aisBbox: { minLat: 37.434, minLon: 126.404, maxLat: 37.492, maxLon: 126.482 },
  defaultCenter: { lon: 126.442, lat: 37.460 },
  defaultZoomScale: 0.96,
  view: { headingDeg: 332, tiltDeg: 45 },
  weatherStation: "RKSI",
  mapUrl: "/scenes/incheon-airport/data/map-osm.json",
  sampleReplayUrl: "/scenes/incheon-airport/data/sample-flights.json",
  sampleFlightsUrl: "/scenes/incheon-airport/data/sample-flights.json",
  channelCoords: [],
  containerYards: [],
  zones: [
    { key: "zoneIcnT1", lon: 126.4512, lat: 37.4492, radiusM: 1200 },
    { key: "zoneIcnT2", lon: 126.4342, lat: 37.4683, radiusM: 1200 },
    { key: "zoneIcnRunwayWest", lon: 126.425, lat: 37.456, radiusM: 2200 },
    { key: "zoneIcnRunwayEast", lon: 126.455, lat: 37.468, radiusM: 2200 },
  ],
  defaultZoneKey: "zoneIcnT1",
};

export const ROTTERDAM_PORT_SCENE: SceneManifest = {
  id: "rotterdam-port",
  region: "nl-rotterdam",
  domain: "maritime",
  countryCode: "NL",
  code: "NLRTM",
  nameEn: "Port of Rotterdam",
  nameKo: "로테르담항",
  shortEn: "Rotterdam",
  shortKo: "로테르담",
  bbox: { minLat: 51.883, minLon: 4.412, maxLat: 51.918, maxLon: 4.504 },
  aisBbox: { minLat: 51.880, minLon: 4.405, maxLat: 51.922, maxLon: 4.510 },
  defaultCenter: { lon: 4.462, lat: 51.901 },
  defaultZoomScale: 1.08,
  view: { headingDeg: 22, tiltDeg: 45 },
  weatherStation: "EHRD",
  mapUrl: "/scenes/rotterdam-port/data/map-osm.json",
  sampleReplayUrl: "/scenes/rotterdam-port/data/sample-replay.json",
  channelCoords: [
    [4.415, 51.901],
    [4.435, 51.900],
    [4.458, 51.9025],
    [4.478, 51.9065],
    [4.496, 51.912],
  ],
  // Container yards are generated from OSM terminal areas and imagery: src/scenes/maritime-yards.ts.
  containerYards: [],
  zones: [
    { key: "zoneRtmErasmus", lon: 4.487, lat: 51.909, radiusM: 750 },
    { key: "zoneRtmWaalhaven", lon: 4.447, lat: 51.8895, radiusM: 1200 },
    { key: "zoneRtmMaashaven", lon: 4.477, lat: 51.8995, radiusM: 850 },
    { key: "zoneRtmNieuweMaas", lon: 4.455, lat: 51.9025, radiusM: 1400 },
  ],
  defaultZoneKey: "zoneRtmNieuweMaas",
};

export const TOKYO_STATION_SCENE: SceneManifest = {
  id: "tokyo-station",
  region: "jp-tokyo",
  stationLevels: {
    hub: { lon: 139.7671, lat: 35.6812, radiusM: 340 },
    levels: [
      { id: "shinkansen", floor: "2F", label: ["Elevated Shinkansen & JR platforms", "고가 신칸센·JR 승강장"], z: 9, color: "#003D82", kind: "concourse", anchor: { lon: 139.7682, lat: 35.6812 } },
      { id: "ground", floor: "1F", label: ["Marunouchi & Yaesu Concourse", "마루노우치·야에스 대합실"], z: 0, color: "#9C5B4A", kind: "ground", anchor: { lon: 139.7662, lat: 35.6812 } },
      { id: "marunouchi", floor: "B1", label: ["Marunouchi Subway Line", "마루노우치선"], z: -10, color: "#E62020", kind: "underground", match: "marunouchi" },
      { id: "keiyo", floor: "B4", label: ["Keiyo Line", "게이요선"], z: -28, color: "#C9242F", kind: "underground", match: "keiyo" },
      { id: "sobu", floor: "B5", label: ["Sobu Rapid / Narita Express", "소부 쾌속·나리타 익스프레스"], z: -36, color: "#0068B7", kind: "underground", match: "sobu|yokosuka" },
    ],
  },
  domain: "rail",
  countryCode: "JP",
  code: "JPTYO · RAIL",
  nameEn: "Tokyo Station",
  nameKo: "도쿄역",
  shortEn: "Tokyo Stn",
  shortKo: "도쿄역",
  bbox: { minLat: 35.6725, minLon: 139.7565, maxLat: 35.6915, maxLon: 139.7785 },
  aisBbox: { minLat: 35.6725, minLon: 139.7565, maxLat: 35.6915, maxLon: 139.7785 },
  defaultCenter: { lon: 139.7671, lat: 35.6812 },
  defaultZoomScale: 1.48,
  view: { headingDeg: 12, tiltDeg: 45 },
  weatherStation: "RJTT",
  mapUrl: "/scenes/tokyo-station/data/map-osm.json",
  sampleReplayUrl: "/scenes/tokyo-station/data/sample-trains.json",
  sampleCorridorUrl: "/scenes/tokyo-station/data/sample-trains.json",
  channelCoords: [],
  containerYards: [],
  zones: [
    { key: "zoneTokyoMarunouchi", lon: 139.7662, lat: 35.6812, radiusM: 450 },
    { key: "zoneTokyoYaesu", lon: 139.7688, lat: 35.6812, radiusM: 450 },
  ],
  defaultZoneKey: "zoneTokyoMarunouchi",
};

export const SAN_FRANCISCO_AIRPORT_SCENE: SceneManifest = {
  id: "san-francisco-airport",
  region: "us-ca",
  domain: "aviation",
  countryCode: "US",
  code: "KSFO · SFO",
  nameEn: "San Francisco Int'l Airport",
  nameKo: "샌프란시스코 공항",
  shortEn: "SFO",
  shortKo: "SFO 공항",
  bbox: { minLat: 37.596, minLon: -122.410, maxLat: 37.644, maxLon: -122.342 },
  aisBbox: { minLat: 37.596, minLon: -122.410, maxLat: 37.644, maxLon: -122.342 },
  defaultCenter: { lon: -122.376, lat: 37.618 },
  defaultZoomScale: 1.05,
  view: { headingDeg: 28, tiltDeg: 45 },
  weatherStation: "KSFO",
  mapUrl: "/scenes/san-francisco-airport/data/map-osm.json",
  sampleReplayUrl: "/scenes/san-francisco-airport/data/sample-flights.json",
  sampleFlightsUrl: "/scenes/san-francisco-airport/data/sample-flights.json",
  channelCoords: [],
  containerYards: [],
  zones: [
    { key: "zoneSfoTerminals", lon: -122.386, lat: 37.6156, radiusM: 950 },
    { key: "zoneSfoRunway28", lon: -122.372, lat: 37.619, radiusM: 1800 },
    { key: "zoneSfoRunway01", lon: -122.375, lat: 37.617, radiusM: 1600 },
  ],
  defaultZoneKey: "zoneSfoTerminals",
};

export const LONDON_HEATHROW_SCENE: SceneManifest = {
  id: "london-heathrow",
  region: "gb-london",
  domain: "aviation",
  countryCode: "GB",
  code: "EGLL · LHR",
  nameEn: "London Heathrow",
  nameKo: "런던 히드로 공항",
  shortEn: "Heathrow",
  shortKo: "히드로",
  bbox: { minLat: 51.454, minLon: -0.496, maxLat: 51.486, maxLon: -0.418 },
  aisBbox: { minLat: 51.454, minLon: -0.496, maxLat: 51.486, maxLon: -0.418 },
  // Framed on the whole airport, not the runway pair. Terminal 4 and the cargo area sit south of
  // 09R/27L (the scene bbox runs to lat 51.454) and showed only as partial piers along the bottom
  // edge ("Terminal 4 and cargo are cut off", Heathrow review). Centre moved 0.0025 deg south and the
  // scale eased so T4, the cargo sheds and both runways fit together.
  defaultCenter: { lon: -0.4612, lat: 51.4685 },
  defaultZoomScale: 0.96,
  view: { headingDeg: 0, tiltDeg: 45 },
  weatherStation: "EGLL",
  mapUrl: "/scenes/london-heathrow/data/map-osm.json",
  sampleReplayUrl: "/scenes/london-heathrow/data/sample-flights.json",
  sampleFlightsUrl: "/scenes/london-heathrow/data/sample-flights.json",
  channelCoords: [],
  containerYards: [],
  zones: [
    { key: "zoneLhrTerminals", lon: -0.461, lat: 51.471, radiusM: 1800 },
    { key: "zoneLhrRunways", lon: -0.458, lat: 51.471, radiusM: 2800 },
  ],
  defaultZoneKey: "zoneLhrTerminals",
};

export const DUBAI_AIRPORT_SCENE: SceneManifest = {
  id: "dubai-airport",
  region: "ae-dubai",
  domain: "aviation",
  countryCode: "AE",
  code: "OMDB · DXB",
  nameEn: "Dubai Int'l Airport",
  nameKo: "두바이 국제공항",
  shortEn: "Dubai DXB",
  shortKo: "두바이공항",
  bbox: { minLat: 25.232, minLon: 55.332, maxLat: 25.276, maxLon: 55.402 },
  aisBbox: { minLat: 25.232, minLon: 55.332, maxLat: 25.276, maxLon: 55.402 },
  defaultCenter: { lon: 55.366, lat: 25.253 },
  defaultZoomScale: 1.02,
  view: { headingDeg: 30, tiltDeg: 45 },
  weatherStation: "OMDB",
  mapUrl: "/scenes/dubai-airport/data/map-osm.json",
  sampleReplayUrl: "/scenes/dubai-airport/data/sample-flights.json",
  sampleFlightsUrl: "/scenes/dubai-airport/data/sample-flights.json",
  channelCoords: [],
  containerYards: [],
  zones: [
    { key: "zoneDxbTerminals", lon: 55.360, lat: 25.253, radiusM: 1600 },
    { key: "zoneDxbRunways", lon: 55.371, lat: 25.254, radiusM: 2800 },
  ],
  defaultZoneKey: "zoneDxbTerminals",
};

/** Real map + shared live ADS-B, never a generated flight schedule. */
export const SINGAPORE_CHANGI_SCENE: SceneManifest = {
  id: "singapore-changi", region: "sg-singapore", domain: "aviation", countryCode: "SG",
  code: "WSSS · SIN", nameEn: "Singapore Changi Airport", nameKo: "싱가포르 창이 공항",
  shortEn: "Changi SIN", shortKo: "창이공항",
  bbox: { minLat: 1.308, minLon: 103.966, maxLat: 1.405, maxLon: 104.048 },
  aisBbox: { minLat: 1.308, minLon: 103.966, maxLat: 1.405, maxLon: 104.048 },
  defaultCenter: { lon: 103.9915, lat: 1.3598 }, defaultZoomScale: 0.62,
  view: { headingDeg: 332, tiltDeg: 45 }, weatherStation: "WSSS",
  mapUrl: "/scenes/singapore-changi/data/map-osm.json",
  sampleReplayUrl: "/scenes/singapore-changi/data/sample-flights.json",
  sampleFlightsUrl: "/scenes/singapore-changi/data/sample-flights.json",
  channelCoords: [], containerYards: [], zones: [], defaultZoneKey: "zoneAirport",
};

/** Real OSM airfield + shared live ADS-B, never a generated flight schedule. */
export const SAO_PAULO_GRU_SCENE: SceneManifest = {
  id: "sao-paulo-gru",
  region: "br-sao-paulo",
  domain: "aviation",
  countryCode: "BR",
  code: "SBGR · GRU",
  nameEn: "São Paulo Guarulhos",
  nameKo: "상파울루 과룰류스 공항",
  shortEn: "São Paulo GRU",
  shortKo: "상파울루공항",
  bbox: { minLat: -23.452, minLon: -46.512, maxLat: -23.412, maxLon: -46.438 },
  aisBbox: { minLat: -23.452, minLon: -46.512, maxLat: -23.412, maxLon: -46.438 },
  defaultCenter: { lon: -46.4745, lat: -23.4300 },
  // Framed on the runways and terminals. At 0.9 roughly 60 % of the frame was empty hillside south of
  // the field, which shrank the airport and made the low-detail apron look emptier than it is
  // (production review 2026-12-09: "the wide camera gives roughly 60 % of the frame to empty
  // hillside"). 1.25 keeps both runways, all three terminals and the cargo apron in shot.
  defaultZoomScale: 1.25,
  // Looking north across both runways to T1–T3 and the cargo terminal behind them.
  view: { headingDeg: 6, tiltDeg: 45 },
  weatherStation: "SBGR",
  mapUrl: "/scenes/sao-paulo-gru/data/map-osm.json",
  // Copernicus GLO-30 relief: the Cantareira ridge and the São Paulo plateau north of the field,
  // baked once with scripts/bake_terrain.py (2026-12-07 GRU review: "no mountain range at all").
  terrainUrl: "/scenes/sao-paulo-gru/data/terrain.webp",
  // Baked 8 km past the 20% band so the overlay reaches past the camera edge: the first 0-margin bake
  // ended on a hard rectangle of beige (2026-12-07 GRU review).
  terrainMarginM: 8000,
  sampleReplayUrl: "/scenes/sao-paulo-gru/data/sample-flights.json",
  sampleFlightsUrl: "/scenes/sao-paulo-gru/data/sample-flights.json",
  channelCoords: [],
  containerYards: [],
  zones: [
    { key: "zoneGruTerminals", lon: -46.4810, lat: -23.4270, radiusM: 1300 },
    { key: "zoneGruRunways", lon: -46.4690, lat: -23.4320, radiusM: 2600 },
  ],
  defaultZoneKey: "zoneGruTerminals",
};

export const SINGAPORE_STRAIT_SCENE: SceneManifest = {
  id: "singapore-strait",
  region: "sg-singapore",
  domain: "maritime",
  countryCode: "SG",
  code: "SGSIN",
  nameEn: "Singapore Port & Strait",
  nameKo: "싱가포르항 · 해협",
  shortEn: "Singapore",
  shortKo: "싱가포르",
  bbox: { minLat: 1.242, minLon: 103.758, maxLat: 1.292, maxLon: 103.858 },
  aisBbox: { minLat: 1.225, minLon: 103.745, maxLat: 103.875, maxLon: 103.875 },
  defaultCenter: { lon: 103.806, lat: 1.263 },
  defaultZoomScale: 0.96,
  view: { headingDeg: 24, tiltDeg: 45 },
  weatherStation: "WSSS",
  mapUrl: "/scenes/singapore-strait/data/map-osm.json",
  // Copernicus GLO-30 relief, baked once: scripts/bake_terrain.py.
  terrainUrl: "/scenes/singapore-strait/data/terrain.webp",
  landReachM: { n: 6000, e: 6000 },
  // The one ship-to-shore crane the Esri imagery still shows on Keppel's retired north quay (the other
  // mapped cranes there are dropped by crane-terminals.ts retiredQuays).
  extraCranes: [[103.8367, 1.2678]],
  sampleReplayUrl: "/scenes/singapore-strait/data/sample-replay.json",
  channelCoords: [
    [103.758, 1.258],
    [103.785, 1.251],
    [103.815, 1.246],
    [103.848, 1.252],
  ],
  // Container yards are generated from OSM terminal areas and imagery: src/scenes/maritime-yards.ts.
  containerYards: [],
  zones: [
    { key: "zoneSgPasirPanjang", lon: 103.782, lat: 1.272, radiusM: 1800 },
    { key: "zoneSgKeppel", lon: 103.835, lat: 1.264, radiusM: 1500 },
    { key: "zoneSgStrait", lon: 103.802, lat: 1.248, radiusM: 2800 },
  ],
  defaultZoneKey: "zoneSgStrait",
};

export const PORT_OF_LA_SCENE: SceneManifest = {
  id: "port-of-los-angeles",
  region: "us-ca",
  domain: "maritime",
  countryCode: "US",
  code: "USLAX · PORT",
  nameEn: "Ports of LA & Long Beach",
  nameKo: "LA · 롱비치항",
  shortEn: "LA / Long Beach",
  shortKo: "LA·롱비치",
  bbox: { minLat: 33.716, minLon: -118.294, maxLat: 33.770, maxLon: -118.186 },
  aisBbox: { minLat: 33.700, minLon: -118.305, maxLat: 33.775, maxLon: -118.175 },
  defaultCenter: { lon: -118.245, lat: 33.742 },
  defaultZoomScale: 0.94,
  view: { headingDeg: 0, tiltDeg: 45 },
  weatherStation: "KLGB",
  mapUrl: "/scenes/port-of-los-angeles/data/map-osm.json",
  // The OSM fetch closes its land ring along its own clip box; that edge crossed the
  // default view as a ruler-straight fake coastline, so it is pushed off-screen.
  landReachM: { n: 4000, s: 4000, e: 4000, w: 4000 },
  sampleReplayUrl: "/scenes/port-of-los-angeles/data/sample-replay.json",
  channelCoords: [
    [-118.268, 33.716],
    [-118.270, 33.736],
    [-118.272, 33.752],
    [-118.250, 33.760],
  ],
  // Container yards are generated from OSM terminal areas and imagery: src/scenes/maritime-yards.ts.
  containerYards: [],
  // Long Beach International Gateway (cable-stayed) and Vincent Thomas Bridge (suspension):
  // src/scenes/la-bridges.ts, docs/fidelity/port-of-los-angeles.md.
  bridgeSpan: LB_GATEWAY_SPAN,
  suspensionBridge: VINCENT_THOMAS,
  zones: [
    { key: "zoneLaPier400", lon: -118.258, lat: 33.735, radiusM: 2200 },
    { key: "zoneLbHarbor", lon: -118.210, lat: 33.744, radiusM: 2200 },
    { key: "zoneLaSanPedro", lon: -118.235, lat: 33.720, radiusM: 2600 },
  ],
  defaultZoneKey: "zoneLaSanPedro",
};

export const PANAMA_CANAL_SCENE: SceneManifest = {
  id: "panama-canal",
  region: "pa-panama",
  domain: "maritime",
  countryCode: "PA",
  code: "PA PTY · CANAL",
  nameEn: "Panama Canal (Miraflores)",
  nameKo: "파나마 운하 (미라플로레스)",
  shortEn: "Panama Canal",
  shortKo: "파나마 운하",
  bbox: { minLat: 8.962, minLon: -79.622, maxLat: 9.028, maxLon: -79.562 },
  aisBbox: { minLat: 8.940, minLon: -79.640, maxLat: 9.045, maxLon: -79.545 },
  defaultCenter: { lon: -79.595, lat: 8.994 },
  // About 0.25 px/m (was 0.15): Miraflores and Cocoli read as locks instead of slivers in forest.
  // Blind A/B, 2026-12-11, two runs with the order swapped: closer framing won both (6 vs 5 each).
  defaultZoomScale: 1.70,
  view: { headingDeg: 326, tiltDeg: 45 },
  weatherStation: "MPTO",
  mapUrl: "/scenes/panama-canal/data/map-osm.json",
  // The OSM land closes along lat 8.9455 (the fetch box), 1.8 km south of the scene bbox but still on
  // screen: the tilted ground drew it as a ruler-straight coastline with open water beyond it (2026-12-07
  // review). Push that edge 5 km south, the same fix Singapore Strait uses for its own fetch edge.
  landReachM: { s: 5000 },
  sampleReplayUrl: "/scenes/panama-canal/data/sample-replay.json",
  channelCoords: [
    [-79.575, 8.968],
    [-79.588, 8.984],
    [-79.595, 8.997],
    [-79.605, 9.010],
    [-79.615, 9.020],
  ],
  containerYards: [],
  // Lock walls, gates and mule tracks from OSM; jungle and hill shade: docs/fidelity/panama-canal.md.
  canalLocks: { sites: PANAMA_LOCK_SITES, muleTracks: PANAMA_MULE_TRACKS },
  terrainShade: PANAMA_TERRAIN,
  groundCover: "tropical",
  zones: [
    { key: "zonePanamaMiraflores", lon: -79.595, lat: 8.992, radiusM: 1400 },
    { key: "zonePanamaLake", lon: -79.606, lat: 9.012, radiusM: 1600 },
    { key: "zonePanamaApproach", lon: -79.579, lat: 8.972, radiusM: 1800 },
  ],
  defaultZoneKey: "zonePanamaMiraflores",
};

export const ZURICH_HB_SCENE: SceneManifest = {
  id: "zurich-hb",
  region: "ch-zurich",
  stationLevels: {
    hub: { lon: 8.5402, lat: 47.3779, radiusM: 320 },
    levels: [
      { id: "ground", floor: "1F", label: ["Main Terminus Hall (Tracks 3–18)", "지상 대합실 승강장 (3~18번)"], z: 0, color: "#9C5B4A", kind: "ground", anchor: { lon: 8.5402, lat: 47.3779 } },
      { id: "museum", floor: "B1", label: ["Bahnhof Museumstrasse (Tracks 41–44)", "무제움슈트라세 지하역 (B1)"], z: -11, color: "#1C5AA6", kind: "underground", match: "museumstrasse" },
      { id: "szu", floor: "B1", label: ["SZU Sihltal / Uetliberg (Tracks 21–22)", "SZU 지하역 (B1)"], z: -15, color: "#D97706", kind: "underground", match: "szu" },
      { id: "loewen", floor: "B2", label: ["Bahnhof Löwenstrasse (Tracks 31–34)", "뢰벤슈트라세 통과 지하역 (B2)"], z: -24, color: "#C8102E", kind: "underground", match: "lowenstrasse|löwen" },
    ],
  },
  domain: "rail",
  countryCode: "CH",
  code: "CHZRH · RAIL",
  nameEn: "Zurich HB",
  nameKo: "취리히 중앙역",
  shortEn: "Zurich HB",
  shortKo: "취리히역",
  bbox: { minLat: 47.3720, minLon: 8.5260, maxLat: 47.3860, maxLon: 8.5495 },
  aisBbox: { minLat: 47.3720, minLon: 8.5260, maxLat: 47.3860, maxLon: 8.5495 },
  defaultCenter: { lon: 8.5382, lat: 47.3786 },
  defaultZoomScale: 1.42,
  view: { headingDeg: 342, tiltDeg: 45 },
  weatherStation: "LSZH",
  mapUrl: "/scenes/zurich-hb/data/map-osm.json",
  sampleReplayUrl: "/scenes/zurich-hb/data/sample-trains.json",
  sampleCorridorUrl: "/scenes/zurich-hb/data/sample-trains.json",
  channelCoords: [],
  containerYards: [],
  zones: [
    { key: "zoneZrhHall", lon: 8.5402, lat: 47.3779, radiusM: 450 },
    { key: "zoneZrhGleisfeld", lon: 8.5318, lat: 47.3812, radiusM: 700 },
  ],
  defaultZoneKey: "zoneZrhHall",
};

export const NEW_YORK_GCT_SCENE: SceneManifest = {
  id: "new-york-gct",
  region: "us-nyc",
  stationLevels: {
    hub: { lon: -73.9772, lat: 40.7527, radiusM: 320 },
    // Every Metro-North, subway and LIRR track here is underground in OSM: open the levels preview.
    openOnLoad: true,
    levels: [
      { id: "ground", floor: "1F", label: ["Main Concourse & 42nd Street", "메인 대합실 · 42번가"], z: 0, color: "#B89B5E", kind: "ground", anchor: { lon: -73.9772, lat: 40.7527 } },
      { id: "upper", floor: "B1", label: ["Metro-North Upper Level", "메트로노스 상부 승강장"], z: -10, color: "#0039A6", kind: "underground", match: "mnr upper" },
      { id: "lower", floor: "B2", label: ["Metro-North Lower & Lexington 4/5/6", "메트로노스 하부 · 렉싱턴 4/5/6호선"], z: -20, color: "#00933C", kind: "underground", match: "mnr lower|lexington" },
      { id: "line7", floor: "B3", label: ["MTA 7 Flushing Express", "지하철 7호선 (플러싱)"], z: -30, color: "#B933AD", kind: "underground", match: "line 7" },
      { id: "madison", floor: "B4", label: ["Grand Central Madison (LIRR Cavern)", "그랜드센트럴 매디슨 (LIRR 심층)"], z: -48, color: "#0078C8", kind: "underground", match: "lirr|madison" },
    ],
  },
  domain: "rail",
  countryCode: "US",
  code: "USNYC · RAIL",
  nameEn: "Grand Central Terminal",
  nameKo: "뉴욕 그랜드센트럴",
  shortEn: "Grand Central",
  shortKo: "그랜드센트럴",
  bbox: { minLat: 40.7475, minLon: -73.9845, maxLat: 40.7615, maxLon: -73.9695 },
  aisBbox: { minLat: 40.7475, minLon: -73.9845, maxLat: 40.7615, maxLon: -73.9695 },
  // Framed on the headhouse from 42nd Street. The front is its identifying feature and the MetLife
  // tower stands 101 m north of the terminal centre, so a camera north of the building sees the back
  // and a camera straight above sees the tower on top of it. Centre moved 0.0027 deg south of the
  // front line (lat 40.75198) so the facade faces the viewer with the tower behind it.
  // Framed on the terminal between MetLife and 42nd Street. headingDeg is the bearing that points to
  // the TOP of the screen (0 = north-up), so 29 puts 42nd Street at the bottom and looks north at the
  // headhouse with the MetLife tower behind it. #276 turned this to 209, which points the top of the
  // screen south and therefore draws the tower in FRONT of the terminal - the opposite of the intent.
  // Framed south of the old centre so the 42nd Street front is inside the frame. The terminal's
  // outline runs to lat 40.75198 on its south edge, and a centre at 40.7535 pushed that edge below
  // the bottom of the map - a zoom-18 capture showed the stone facade at 0 px while the roof behind
  // filled 710 px, with the MetLife tower covering 75 % of it. heading stays 29 (screen-up = north)
  // and tilt stays 45, so MetLife still reads behind the headhouse; only the centre moves.
  defaultCenter: { lon: -73.9769, lat: 40.7522 },
  defaultZoomScale: 1.48,
  // 209 deg: from the south-south-west, looking north at the 42nd Street front. The old 29 deg
  // pointed the camera north, i.e. at the BACK of the headhouse, so the Beaux-Arts front, its three
  // arches and the clock were never in view and every review read the terminal as "a low block with
  // a green roof" however wide the pavilion was made (#254/#259/#260 measured 31 -> 45 -> 83 % of the
  // body with no visible change, because the front faced away).
  // 209 deg looking north at the 42nd Street front, 32 deg tilt (was 45): a lower angle keeps the
  // MetLife tower behind the headhouse instead of above it.
  view: { headingDeg: 29, tiltDeg: 45 },
  weatherStation: "KLGA",
  mapUrl: "/scenes/new-york-gct/data/map-osm.json",
  sampleReplayUrl: "/scenes/new-york-gct/data/sample-trains.json",
  sampleCorridorUrl: "/scenes/new-york-gct/data/sample-trains.json",
  channelCoords: [],
  containerYards: [],
  zones: [
    { key: "zoneGctConcourse", lon: -73.9772, lat: 40.7527, radiusM: 420 },
    { key: "zoneGctParkTunnel", lon: -73.9738, lat: 40.7575, radiusM: 600 },
  ],
  defaultZoneKey: "zoneGctConcourse",
};

export const SHINJUKU_BUSTA_SCENE: SceneManifest = {
  id: "shinjuku-busta",
  region: "jp-tokyo",
  stationLevels: {
    hub: { lon: 139.7006, lat: 35.6886, radiusM: 280 },
    levels: [
      { id: "deck4", floor: "4F", label: ["Highway Bus Departure Deck (A–D)", "4층 고속버스 출차 덱 (A~D홈)"], z: 16, color: "#1E78C8", kind: "deck", anchor: { lon: 139.7006, lat: 35.6886 } },
      { id: "deck3", floor: "3F", label: ["Arrival Deck & Taxi Stand", "3층 하차장 · 택시 승강장"], z: 9, color: "#2F8A5B", kind: "concourse", anchor: { lon: 139.7006, lat: 35.6890 } },
      { id: "ground", floor: "1F", label: ["JR Shinjuku Station Rail Throat", "지상 JR 신주쿠역 선로"], z: 0, color: "#5F5E5A", kind: "ground", anchor: { lon: 139.7004, lat: 35.6902 } },
    ],
  },
  domain: "transit",
  countryCode: "JP",
  code: "JPTYO · BUS",
  nameEn: "Busta Shinjuku",
  nameKo: "바스타 신주쿠",
  shortEn: "Shinjuku Bus",
  shortKo: "신주쿠 버스타",
  bbox: { minLat: 35.6835, minLon: 139.6925, maxLat: 35.6955, maxLon: 139.7090 },
  aisBbox: { minLat: 35.6835, minLon: 139.6925, maxLat: 35.6955, maxLon: 139.7090 },
  defaultCenter: { lon: 139.7006, lat: 35.6890 },
  defaultZoomScale: 1.56,
  view: { headingDeg: 0, tiltDeg: 45 },
  weatherStation: "RJTT",
  mapUrl: "/scenes/shinjuku-busta/data/map-osm.json",
  sampleReplayUrl: "/scenes/shinjuku-busta/data/sample-buses.json",
  sampleCorridorUrl: "/scenes/shinjuku-busta/data/sample-buses.json",
  channelCoords: [],
  containerYards: [],
  zones: [
    { key: "zoneShinjukuDeck", lon: 139.7006, lat: 35.6886, radiusM: 350 },
    { key: "zoneShinjukuKoshu", lon: 139.6968, lat: 35.6894, radiusM: 500 },
  ],
  defaultZoneKey: "zoneShinjukuDeck",
};

export const TOKYO_HANEDA_SCENE: SceneManifest = {
  id: "tokyo-haneda",
  region: "jp-tokyo",
  domain: "aviation",
  countryCode: "JP",
  code: "RJTT · HND",
  nameEn: "Tokyo Haneda Airport",
  nameKo: "도쿄 하네다 공항",
  shortEn: "Haneda",
  shortKo: "하네다",
  bbox: { minLat: 35.518, minLon: 139.742, maxLat: 35.576, maxLon: 139.818 },
  aisBbox: { minLat: 35.518, minLon: 139.742, maxLat: 35.576, maxLon: 139.818 },
  defaultCenter: { lon: 139.784, lat: 35.548 },
  defaultZoomScale: 0.96,
  view: { headingDeg: 336, tiltDeg: 45 },
  weatherStation: "RJTT",
  mapUrl: "/scenes/tokyo-haneda/data/map-osm.json",
  sampleReplayUrl: "/scenes/tokyo-haneda/data/sample-flights.json",
  sampleFlightsUrl: "/scenes/tokyo-haneda/data/sample-flights.json",
  channelCoords: [],
  containerYards: [],
  zones: [
    { key: "zoneHndTerminals", lon: 139.784, lat: 35.550, radiusM: 1800 },
    { key: "zoneHndRunways", lon: 139.795, lat: 35.544, radiusM: 2800 },
  ],
  defaultZoneKey: "zoneHndTerminals",
};

export const PARIS_CDG_SCENE: SceneManifest = {
  id: "paris-cdg",
  region: "fr-paris",
  domain: "aviation",
  countryCode: "FR",
  code: "LFPG · CDG",
  nameEn: "Paris Charles de Gaulle",
  nameKo: "파리 샤를 드 골 공항",
  shortEn: "Paris CDG",
  shortKo: "파리 CDG",
  bbox: { minLat: 48.990, minLon: 2.515, maxLat: 49.028, maxLon: 2.596 },
  aisBbox: { minLat: 48.990, minLon: 2.515, maxLat: 49.028, maxLon: 2.596 },
  // Framed so all four runways fit. CDG's runways span lat 48.9929 (08R/26L) to 49.0267 (09L/27R),
  // and the centre at 49.009 left the southern runway off the bottom of the frame: "the fourth runway
  // is off the bottom of the frame, so only three of the four show" (CDG review). Centre moved to the
  // airfield's own middle and the scale pulled back until both pairs fit.
  // 2.5592 rather than 2.5600: at 0.86 scale the left end of 09R/27L sat right against the info panel
  // ("the 09R/27L threshold sits right against the panel edge", CDG review). Nudging the centre west
  // keeps that threshold clear of the panel.
  defaultCenter: { lon: 2.5592, lat: 49.0100 },
  defaultZoomScale: 0.86,
  view: { headingDeg: 356, tiltDeg: 45 },
  weatherStation: "LFPG",
  mapUrl: "/scenes/paris-cdg/data/map-osm.json",
  sampleReplayUrl: "/scenes/paris-cdg/data/sample-flights.json",
  sampleFlightsUrl: "/scenes/paris-cdg/data/sample-flights.json",
  channelCoords: [],
  containerYards: [],
  zones: [
    { key: "zoneCdgTerminals", lon: 2.560, lat: 49.009, radiusM: 2000 },
    { key: "zoneCdgRunways", lon: 2.560, lat: 49.009, radiusM: 3200 },
  ],
  defaultZoneKey: "zoneCdgTerminals",
};

export const FRANKFURT_AIRPORT_SCENE: SceneManifest = {
  id: "frankfurt-airport",
  region: "de-germany",
  domain: "aviation",
  countryCode: "DE",
  code: "EDDF · FRA",
  nameEn: "Frankfurt Airport",
  nameKo: "프랑크푸르트 공항",
  shortEn: "Frankfurt",
  shortKo: "프랑크푸르트",
  bbox: { minLat: 50.012, minLon: 8.515, maxLat: 50.056, maxLon: 8.602 },
  aisBbox: { minLat: 50.012, minLon: 8.515, maxLat: 50.056, maxLon: 8.602 },
  // Framed on the whole airfield. The runways span lon 8.4971 (07L/25R, beyond the A3) to 8.5870
  // (07C/25C), and the centre at 8.560 put 07L/25R's west end behind the info panel and cut T2 at the
  // right edge ("the left panel covers the west end of 07L/25R, and T2 is cut off at the right edge",
  // Frankfurt review). Centre moved 0.006 deg west and the scale eased so all four runways, T1/T2 and
  // the cargo belt fit.
  defaultCenter: { lon: 8.5540, lat: 50.0380 },
  defaultZoomScale: 0.88,
  view: { headingDeg: 340, tiltDeg: 45 },
  weatherStation: "EDDF",
  mapUrl: "/scenes/frankfurt-airport/data/map-osm.json",
  sampleReplayUrl: "/scenes/frankfurt-airport/data/sample-flights.json",
  sampleFlightsUrl: "/scenes/frankfurt-airport/data/sample-flights.json",
  channelCoords: [],
  containerYards: [],
  zones: [
    { key: "zoneFraTerminals", lon: 8.575, lat: 50.050, radiusM: 1800 },
    { key: "zoneFraRunways", lon: 8.555, lat: 50.035, radiusM: 3000 },
  ],
  defaultZoneKey: "zoneFraTerminals",
};

export const NEW_YORK_JFK_SCENE: SceneManifest = {
  id: "new-york-jfk",
  region: "us-nyc",
  domain: "aviation",
  countryCode: "US",
  code: "KJFK · JFK",
  nameEn: "New York JFK Airport",
  nameKo: "뉴욕 JFK 공항",
  shortEn: "New York JFK",
  shortKo: "뉴욕 JFK",
  bbox: { minLat: 40.618, minLon: -73.816, maxLat: 40.668, maxLon: -73.742 },
  aisBbox: { minLat: 40.618, minLon: -73.816, maxLat: 40.668, maxLon: -73.742 },
  defaultCenter: { lon: -73.781, lat: 40.642 },
  defaultZoomScale: 0.98,
  view: { headingDeg: 32, tiltDeg: 45 },
  weatherStation: "KJFK",
  mapUrl: "/scenes/new-york-jfk/data/map-osm.json",
  sampleReplayUrl: "/scenes/new-york-jfk/data/sample-flights.json",
  sampleFlightsUrl: "/scenes/new-york-jfk/data/sample-flights.json",
  channelCoords: [],
  containerYards: [],
  zones: [
    { key: "zoneJfkTerminals", lon: -73.784, lat: 40.644, radiusM: 1600 },
    { key: "zoneJfkRunways", lon: -73.776, lat: 40.638, radiusM: 2800 },
  ],
  defaultZoneKey: "zoneJfkTerminals",
};

/**
 * Elbphilharmonie on OSM way 24981342 (height 110 m, plaza 37 m). The mesh (tools/models/
 * elbphilharmonie.py) is built in these axes: origin midway between the west and east end
 * mid-points, +X toward the east end (bearing 101.6 deg). See docs/fidelity/hamburg-port.md.
 */
export const ELBPHILHARMONIE: LandmarkBuildingDef = {
  model: "landmark-elbphilharmonie",
  osm: "w24981342",
  anchor: [9.9840855, 53.5413509],
  axis: { east: 0.97943, south: 0.20176 },
  footprint: [
    [9.9832434, 53.5415472], [9.9848669, 53.5416212], [9.9848696, 53.5416015], [9.9848731, 53.5415755],
    [9.9848749, 53.5415622], [9.9849204, 53.541225], [9.9849674, 53.540877], [9.9832643, 53.5413583],
    [9.9832477, 53.5415012],
  ],
  height: 110,
  labelOver: { ids: ["ham-elbphil"], topM: 118 },
};

export const HAMBURG_PORT_SCENE: SceneManifest = {
  id: "hamburg-port",
  region: "de-germany",
  domain: "maritime",
  countryCode: "DE",
  code: "DEHAM",
  nameEn: "Port of Hamburg",
  nameKo: "함부르크항",
  shortEn: "Hamburg",
  shortKo: "함부르크",
  bbox: { minLat: 53.505, minLon: 9.910, maxLat: 53.552, maxLon: 10.008 },
  aisBbox: { minLat: 53.495, minLon: 9.895, maxLat: 53.560, maxLon: 10.020 },
  defaultCenter: { lon: 9.956, lat: 53.535 },
  defaultZoomScale: 1.02,
  view: { headingDeg: 8, tiltDeg: 45 },
  weatherStation: "EDDH",
  mapUrl: "/scenes/hamburg-port/data/map-osm.json",
  // The OSM fetch closes its land ring along its own clip box; that edge crossed the
  // default view as a ruler-straight fake coastline, so it is pushed off-screen.
  landReachM: { n: 4000, s: 4000, e: 4000, w: 4000 },
  sampleReplayUrl: "/scenes/hamburg-port/data/sample-replay.json",
  channelCoords: [
    [9.912, 53.544],
    [9.940, 53.543],
    [9.968, 53.544],
    [9.988, 53.540],
  ],
  // Container yards are generated from OSM terminal areas and imagery: src/scenes/maritime-yards.ts.
  containerYards: [],
  // Köhlbrandbrücke river section (97.5 + 325 + 97.5 m) on the straight carriageways of OSM ways
  // 26037500/101506668 (bridge outline way 536703976), the 325 m main span centred on the mapped
  // Köhlbrand water. Esri imagery puts both pylon footings within 6-13 m of these points.
  // See docs/fidelity/hamburg-port.md.
  bridgeSpan: {
    approachSW: [9.934698, 53.522326],
    p1: [9.936135, 53.522132],
    p2: [9.940926, 53.521485],
    approachNE: [9.942363, 53.521291],
    cableStayed: KOEHLBRAND_BRIDGE,
    pylonModel: KOEHLBRAND_BRIDGE_PYLON_MODEL,
  },
  landmarkBuildings: [ELBPHILHARMONIE],
  zones: [
    { key: "zoneHamBurchard", lon: 9.934, lat: 53.528, radiusM: 1600 },
    { key: "zoneHamElbe", lon: 9.966, lat: 53.542, radiusM: 1800 },
  ],
  defaultZoneKey: "zoneHamElbe",
};

export const SYDNEY_HARBOUR_SCENE: SceneManifest = {
  id: "sydney-harbour",
  region: "au-sydney",
  domain: "maritime",
  countryCode: "AU",
  code: "AUSYD",
  nameEn: "Sydney Harbour",
  nameKo: "시드니 하버",
  shortEn: "Sydney",
  shortKo: "시드니항",
  bbox: { minLat: -33.872, minLon: 151.186, maxLat: -33.834, maxLon: 151.246 },
  aisBbox: { minLat: -33.880, minLon: 151.175, maxLat: -33.825, maxLon: 151.260 },
  defaultCenter: { lon: 151.213, lat: -33.855 },
  defaultZoomScale: 1.12,
  view: { headingDeg: 348, tiltDeg: 45 },
  weatherStation: "YSSY",
  mapUrl: "/scenes/sydney-harbour/data/map-osm.json",
  // The OSM fetch closes its land ring along its own clip box; that edge crossed the
  // default view as a ruler-straight fake coastline, so it is pushed off-screen.
  landReachM: { n: 4000, s: 4000, e: 4000, w: 4000 },
  sampleReplayUrl: "/scenes/sydney-harbour/data/sample-replay.json",
  channelCoords: [
    [151.201, -33.860],
    [151.211, -33.856],
    [151.218, -33.853],
    [151.236, -33.848],
  ],
  containerYards: [],
  zones: [
    { key: "zoneSydCircularQuay", lon: 151.212, lat: -33.859, radiusM: 1100 },
    { key: "zoneSydPortJackson", lon: 151.224, lat: -33.852, radiusM: 1800 },
  ],
  defaultZoneKey: "zoneSydCircularQuay",
};

export const HONG_KONG_PORT_SCENE: SceneManifest = {
  id: "hong-kong-port",
  region: "hk-hongkong",
  domain: "maritime",
  countryCode: "HK",
  code: "HKHKG",
  nameEn: "Hong Kong Victoria Harbour",
  nameKo: "홍콩 빅토리아 하버 · 항만",
  shortEn: "Hong Kong",
  shortKo: "홍콩항",
  bbox: { minLat: 22.278, minLon: 114.112, maxLat: 22.342, maxLon: 114.188 },
  aisBbox: { minLat: 22.270, minLon: 114.100, maxLat: 22.350, maxLon: 114.200 },
  // The harbour itself, between ICC on the Kowloon side (114.16015, 22.30341, 484 m) and IFC2 on
  // Hong Kong Island (114.15929, 22.28526, 415.8 m). The old centre (114.152, 22.304) put the default
  // camera on empty reclaimed land west of the towers, so the scene's own opening frame showed no
  // skyline at all: "wide.png is framed wrong. It shows a close view of empty reclaimed land. There is
  // no harbour skyline and no Hong Kong Island across the water" (production review). Centring on the
  // water and tilting a little more north shows the skyline the ledger's remaining items are about.
  defaultCenter: { lon: 114.1595, lat: 22.2945 },
  defaultZoomScale: 1.02,
  view: { headingDeg: 95, tiltDeg: 48 },
  weatherStation: "VHHH",
  mapUrl: "/scenes/hong-kong-port/data/map-osm.json",
  // The OSM fetch closes its land ring along its own clip box; that edge crossed the
  // default view (and the phone view) as a ruler-straight fake coastline. 4 km clears both.
  landReachM: { n: 4000, s: 4000, e: 4000, w: 4000 },
  // Copernicus GLO-30 relief of Hong Kong Island and Kowloon (Victoria Peak, Stonecutters), baked
  // once: scripts/bake_terrain.py. The 4 km band matches the land push below, so the relief reaches
  // where the pushed land does instead of ending in a straight diagonal.
  terrainUrl: "/scenes/hong-kong-port/data/terrain.webp",
  terrainMarginM: 4000,
  sampleReplayUrl: "/scenes/hong-kong-port/data/sample-replay.json",
  channelCoords: [
    [114.122, 22.332],
    [114.134, 22.312],
    [114.152, 22.293],
    [114.178, 22.291],
  ],
  // Container yards are generated from OSM terminal areas and imagery: src/scenes/maritime-yards.ts.
  containerYards: [],
  // Stonecutters Bridge: 289 + 1,018 + 289 m (1,596 m published) on the centre line of the OSM
  // bridge outline (relation 4045407, 1,598 m end to end), the main span centred on it, so the
  // towers stand behind both seawalls as published. See docs/fidelity/hong-kong-port.md.
  bridgeSpan: {
    approachSW: [114.112579, 22.330349],
    p1: [114.114745, 22.328686],
    p2: [114.122374, 22.322831],
    approachNE: [114.124539, 22.321168],
    cableStayed: STONECUTTERS_BRIDGE,
    pylonModel: STONECUTTERS_BRIDGE_PYLON_MODEL,
  },
  // Kwai Tsing quay cranes: OSM maps none. 73 crane centres read from Esri World Imagery strips
  // along every quay in the scene (two independent readings agree on all 73 within 9 m; red-frame
  // or white machinery-house pixels confirm 40, all 16 red CT9 cranes among them). An imagery
  // snapshot of unknown date, not a live equipment list: docs/fidelity/hong-kong-port.md.
  extraCranes: [
    [114.12250, 22.34079], [114.12271, 22.34014], [114.12290, 22.33958], [114.12311, 22.33898],
    [114.12319, 22.33873], [114.12481, 22.33856], [114.12650, 22.33906], [114.12725, 22.33928],
    [114.12762, 22.33939], [114.12810, 22.33953], [114.12859, 22.33968], [114.12884, 22.33944],
    [114.12912, 22.33858], [114.12928, 22.33813], [114.12948, 22.33751], [114.12949, 22.33704],
    [114.12904, 22.33691], [114.12837, 22.33671], [114.12716, 22.33636], [114.12605, 22.33603],
    [114.12550, 22.33587], [114.12491, 22.33570], [114.12440, 22.33521], [114.12467, 22.33442],
    [114.12475, 22.33418], [114.12488, 22.33380], [114.12501, 22.33341], [114.12519, 22.33288],
    [114.12540, 22.33224], [114.12570, 22.33136], [114.12597, 22.33056], [114.12605, 22.33031],
    [114.12638, 22.32931], [114.12780, 22.32869], [114.12876, 22.32897], [114.12907, 22.32906],
    [114.13013, 22.32937], [114.13041, 22.32946], [114.13080, 22.32957], [114.13298, 22.33021],
    [114.13338, 22.33033], [114.13532, 22.32759], [114.13504, 22.32751], [114.13472, 22.32741],
    [114.13348, 22.32705], [114.13268, 22.32681], [114.13172, 22.32653], [114.13097, 22.32631],
    [114.12896, 22.32572], [114.12829, 22.32553], [114.12801, 22.32544], [114.12555, 22.32472],
    [114.12505, 22.32457], [114.12465, 22.32446], [114.12438, 22.32438], [114.12411, 22.32430],
    [114.11575, 22.32884], [114.11600, 22.32912], [114.11618, 22.32932], [114.11676, 22.32997],
    [114.11696, 22.33020], [114.11735, 22.33195], [114.11727, 22.33218], [114.11612, 22.33557],
    [114.11603, 22.33582], [114.11581, 22.33649], [114.11564, 22.33700], [114.11555, 22.33725],
    [114.11546, 22.33752], [114.11533, 22.33789], [114.11525, 22.33814], [114.11472, 22.33969],
    [114.11446, 22.34048],
  ],
  zones: [
    { key: "zoneHkVictoria", lon: 114.164, lat: 22.290, radiusM: 1800 },
    { key: "zoneHkKwaiTsing", lon: 114.126, lat: 22.328, radiusM: 2000 },
  ],
  defaultZoneKey: "zoneHkVictoria",
};

/** OSM coastlines and roads; imagery-checked yards and Phase IV quay cranes; no invented berth occupancy. */
export const SHANGHAI_YANGSHAN_SCENE: SceneManifest = {
  id: "shanghai-yangshan",
  // Neutral right-driving pack until Shanghai-specific vehicle liveries are surveyed.
  region: "generic",
  domain: "maritime",
  countryCode: "CN",
  code: "CNSHA",
  nameEn: "Shanghai Yangshan Deep-Water Port",
  nameKo: "상하이 양산 심수항",
  shortEn: "Yangshan",
  shortKo: "상하이항",
  bbox: { minLat: 30.595, minLon: 121.990, maxLat: 30.680, maxLon: 122.125 },
  aisBbox: { minLat: 30.570, minLon: 121.960, maxLat: 30.700, maxLon: 122.155 },
  // The crane line is the subject, so the frame centres on it rather than on the bbox's north-west
  // corner. The scene's 217 crane nodes span lon 122.0432-122.0888, lat 30.6052-30.6386, centre
  // ~122.0660, 30.6219. The old centre (122.050, 30.635) pushed the whole terminal into the
  // bottom-left corner behind the info panel and the AIS bar; the review asked to "frame the default
  // camera so the crane line is visible rather than in the bottom-left corner".
  defaultCenter: { lon: 122.0660, lat: 30.6230 },
  // The review measured the centred default view "too far out to see the cranes as cranes" and said
  // "zooming in about one step on the same centre would probably bring it to 8-9", so the scale goes
  // up one step (0.80 -> 1.15) with the centre unchanged.
  defaultZoomScale: 1.15,
  view: { headingDeg: 8, tiltDeg: 45 },
  weatherStation: "ZSPD",
  mapUrl: "/scenes/shanghai-yangshan/data/map-osm.json",
  sampleReplayUrl: "/scenes/shanghai-yangshan/data/sample-replay.json",
  // Channel points locate the observation area only, not a navigation chart.
  channelCoords: [[122.005, 30.602], [122.055, 30.610], [122.100, 30.622]],
  // Yard areas and block directions from Esri imagery and OSM yard gantry cranes (generated).
  containerYards: YANGSHAN_YARD_SEEDS,
  // Phase IV quay cranes: OSM maps none on this quay. Positions of the 28 machinery houses read
  // from Esri World Imagery (~0.5 m/px) and cross-checked against red-frame blobs on the same
  // imagery (25 of 28 within 10 m along the quay). See docs/fidelity/shanghai-yangshan.md.
  extraCranes: [
    [122.0109, 30.6561], [122.0118, 30.6558], [122.0121, 30.6557], [122.0140, 30.6553],
    [122.0144, 30.6552], [122.0148, 30.6551], [122.0151, 30.6550], [122.0158, 30.6548],
    [122.0166, 30.6547], [122.0176, 30.6544], [122.0184, 30.6542], [122.0192, 30.6540],
    [122.0200, 30.6538], [122.0218, 30.6534], [122.0222, 30.6533], [122.0236, 30.6529],
    [122.0245, 30.6527], [122.0250, 30.6526], [122.0261, 30.6523], [122.0268, 30.6521],
    [122.0274, 30.6520], [122.0279, 30.6519], [122.0282, 30.6518], [122.0299, 30.6513],
    [122.0306, 30.6512], [122.0312, 30.6510], [122.0319, 30.6508], [122.0324, 30.6507],
  ],
  zones: [
    { key: "zoneYangshanPhase4", lon: 122.025, lat: 30.654, radiusM: 1800 },
    { key: "zoneYangshanEast", lon: 122.075, lat: 30.628, radiusM: 2400 },
    { key: "zoneDonghaiBridge", lon: 122.002, lat: 30.670, radiusM: 1600 },
  ],
  defaultZoneKey: "zoneYangshanPhase4",
};

/**
 * Istanbul Airport (LTFM / IST): OSM airfield with all mapped runways, the single Grimshaw terminal and
 * the Pininfarina/AECOM tulip tower. Shared live ADS-B only, never a generated flight schedule.
 * Evidence: docs/fidelity/istanbul-airport.md.
 */
export const ISTANBUL_AIRPORT_SCENE: SceneManifest = {
  id: "istanbul-airport", region: "tr-istanbul", domain: "aviation", countryCode: "TR",
  code: "LTFM · IST", nameEn: "Istanbul Airport", nameKo: "이스탄불 공항",
  shortEn: "Istanbul IST", shortKo: "이스탄불공항",
  bbox: { minLat: 41.240, minLon: 28.690, maxLat: 41.310, maxLon: 28.815 },
  aisBbox: { minLat: 41.240, minLon: 28.690, maxLat: 41.310, maxLon: 28.815 },
  // About 0.16 px/m on a 1600 px frame (was 0.08): the airport fills the frame and the terminal, piers
  // and runways read as objects. Blind A/B on production deep links, 2026-12-11, two runs with the
  // order swapped: closer framing won both (8 vs 3, 8 vs 4) - the whole-bbox view left the airport a
  // small island in empty beige.
  defaultCenter: { lon: 28.738, lat: 41.266 }, defaultZoomScale: 1.24,
  view: { headingDeg: 300, tiltDeg: 45 }, weatherStation: "LTFM",
  mapUrl: "/scenes/istanbul-airport/data/map-osm.json",
  sampleReplayUrl: "/scenes/istanbul-airport/data/sample-flights.json",
  sampleFlightsUrl: "/scenes/istanbul-airport/data/sample-flights.json",
  channelCoords: [], containerYards: [],
  zones: [
    { key: "zoneIstTerminal", lon: 28.7426, lat: 41.2632, radiusM: 1500 },
    { key: "zoneIstRunways", lon: 28.7175, lat: 41.2815, radiusM: 3200 },
  ],
  defaultZoneKey: "zoneIstTerminal",
};

export const LONDON_ST_PANCRAS_SCENE: SceneManifest = {
  id: "london-st-pancras",
  region: "gb-london",
  stationLevels: {
    hub: { lon: -0.1250, lat: 51.5318, radiusM: 320 },
    levels: [
      { id: "ground", floor: "1F", label: ["St Pancras (Eurostar) & King's Cross", "세인트 판크라스(유로스타)·킹스크로스"], z: 0, color: "#9C433B", kind: "ground", anchor: { lon: -0.1250, lat: 51.5319 } },
      { id: "thameslink", floor: "B1", label: ["Thameslink Low Level Platforms", "템즈링크 지하 승강장 (B1)"], z: -12, color: "#E6007E", kind: "underground", match: "thameslink" },
      { id: "victoria", floor: "B2", label: ["London Underground Victoria Line", "런던 지하철 빅토리아선 (B2)"], z: -22, color: "#0098D4", kind: "underground", match: "victoria" },
      { id: "piccadilly", floor: "B3", label: ["London Underground Piccadilly Line", "런던 지하철 피카딜리선 (B3)"], z: -32, color: "#003688", kind: "underground", match: "piccadilly" },
      // Circle, Metropolitan, Hammersmith & City and Northern share the deep King's Cross box.
      { id: "subsurface", floor: "B2", label: ["Circle, Metropolitan & Hammersmith lines", "서클·메트로폴리탄·햄머스미스선"], z: -26, color: "#FFD329", kind: "underground", match: "circle|metropolitan|hammersmith" },
      { id: "northern", floor: "B4", label: ["London Underground Northern Line", "런던 지하철 노던선 (B4)"], z: -38, color: "#000000", kind: "underground", match: "northern" },
    ],
  },
  domain: "rail",
  countryCode: "GB",
  code: "GBLON · RAIL",
  nameEn: "St Pancras & King's Cross",
  nameKo: "런던 세인트 판크라스 · 킹스크로스",
  shortEn: "St Pancras",
  shortKo: "세인트판크라스",
  bbox: { minLat: 51.5255, minLon: -0.1355, maxLat: 51.5405, maxLon: -0.1145 },
  aisBbox: { minLat: 51.5255, minLon: -0.1355, maxLat: 51.5405, maxLon: -0.1145 },
  // Framed on the whole station, not the track throat. The Renaissance hotel front (lat 51.5293-51.5305)
  // sat below the bottom edge at 51.5326, so the identifying facade and most of the clock tower were
  // out of frame and the view read as "a big glass shed beside a big glass shed" (production review
  // 2026-12-09). Centre moved 160 m south, and the scale pulled back to keep the shed, the hotel and
  // the King's Cross vaults in one shot.
  defaultCenter: { lon: -0.1251, lat: 51.5315 },
  defaultZoomScale: 1.95,
  view: { headingDeg: 10, tiltDeg: 45 },
  weatherStation: "EGLL",
  mapUrl: "/scenes/london-st-pancras/data/map-osm.json",
  sampleReplayUrl: "/scenes/london-st-pancras/data/sample-trains.json",
  sampleCorridorUrl: "/scenes/london-st-pancras/data/sample-trains.json",
  channelCoords: [],
  containerYards: [],
  zones: [
    { key: "zoneStpConcourse", lon: -0.1250, lat: 51.5319, radiusM: 450 },
    { key: "zoneStpThroat", lon: -0.1255, lat: 51.5378, radiusM: 650 },
  ],
  defaultZoneKey: "zoneStpConcourse",
};

export const SCENE_MAP = {
  "busan-north-port": BUSAN_NORTH_PORT_SCENE,
  "busan-new-port": BUSAN_NEW_PORT_SCENE,
  "seoul-station": SEOUL_STATION_SCENE,
  "seoul-express-bus": SEOUL_EXPRESS_BUS_SCENE,
  "incheon-airport": INCHEON_AIRPORT_SCENE,
  "rotterdam-port": ROTTERDAM_PORT_SCENE,
  "tokyo-station": TOKYO_STATION_SCENE,
  "san-francisco-airport": SAN_FRANCISCO_AIRPORT_SCENE,
  "london-heathrow": LONDON_HEATHROW_SCENE,
  "dubai-airport": DUBAI_AIRPORT_SCENE,
  "singapore-changi": SINGAPORE_CHANGI_SCENE,
  "sao-paulo-gru": SAO_PAULO_GRU_SCENE,
  "singapore-strait": SINGAPORE_STRAIT_SCENE,
  "port-of-los-angeles": PORT_OF_LA_SCENE,
  "panama-canal": PANAMA_CANAL_SCENE,
  "zurich-hb": ZURICH_HB_SCENE,
  "new-york-gct": NEW_YORK_GCT_SCENE,
  "shinjuku-busta": SHINJUKU_BUSTA_SCENE,
  "tokyo-haneda": TOKYO_HANEDA_SCENE,
  "paris-cdg": PARIS_CDG_SCENE,
  "frankfurt-airport": FRANKFURT_AIRPORT_SCENE,
  "new-york-jfk": NEW_YORK_JFK_SCENE,
  "hamburg-port": HAMBURG_PORT_SCENE,
  "sydney-harbour": SYDNEY_HARBOUR_SCENE,
  "hong-kong-port": HONG_KONG_PORT_SCENE,
  "london-st-pancras": LONDON_ST_PANCRAS_SCENE,
  "shanghai-yangshan": SHANGHAI_YANGSHAN_SCENE,
  "istanbul-airport": ISTANBUL_AIRPORT_SCENE,
} as const satisfies Record<LiveSceneId, SceneManifest>;

export const SCENE_LIST: readonly SceneManifest[] = Object.values(SCENE_MAP);

export function getSceneManifest(id: SceneId): SceneManifest {
  return SCENE_MAP[id] ?? BUSAN_NORTH_PORT_SCENE;
}

export function isSceneId(value: string | null | undefined): value is LiveSceneId {
  return typeof value === "string" && value in SCENE_MAP;
}

/** Resolve local standard/seasonal timezone offset & short label for any global hub. */
export function getSceneTimezone(
  scene: Pick<SceneManifest, "countryCode" | "defaultCenter">
): { offsetMin: number; label: string } {
  switch (scene.countryCode) {
    case "KR":
      return { offsetMin: 540, label: "KST" };
    case "JP":
      return { offsetMin: 540, label: "JST" };
    case "SG":
      return { offsetMin: 480, label: "SGT" };
    case "HK":
      return { offsetMin: 480, label: "HKT" };
    case "AU":
      return { offsetMin: 660, label: "AEDT" };
    case "AE":
      return { offsetMin: 240, label: "GST" };
    case "TR":
      // Turkey has stayed on UTC+3 all year since 2016 (no daylight saving). The longitude fallback
      // rounded Istanbul to UTC+2, so the clock row and any time-of-day lighting were an hour off
      // (2026-07 Istanbul review).
      return { offsetMin: 180, label: "TRT" };
    case "NL":
    case "CH":
    case "DE":
    case "FR":
      return { offsetMin: 60, label: "CET" };
    case "GB":
      return { offsetMin: 0, label: "GMT" };
    case "CN":
      return { offsetMin: 480, label: "CST" };
    case "PA":
      return { offsetMin: -300, label: "EST" };
    case "US":
      return scene.defaultCenter.lon > -95
        ? { offsetMin: -300, label: "EST" }
        : { offsetMin: -480, label: "PST" };
    default: {
      const approxHours = Math.round(scene.defaultCenter.lon / 15);
      return {
        offsetMin: approxHours * 60,
        label: approxHours >= 0 ? `UTC+${approxHours}` : `UTC${approxHours}`,
      };
    }
  }
}

/**
 * Global multi-domain catalog powering the World Atlas Explorer.
 * Includes Live maritime dioramas plus Rail and Aviation blueprints ready for contribution.
 */
export const GLOBAL_SCENE_CATALOG: readonly GlobalSceneCatalogEntry[] = [
  {
    id: "busan-north-port",
    domain: "maritime",
    status: "live",
    countryCode: "KR",
    code: "KRPUS · N",
    nameEn: "Busan North Port",
    nameKo: "부산항 북항",
    shortEn: "North Port",
    shortKo: "북항",
    coords: { lon: 129.069, lat: 35.102 },
    summaryEn: "Live AIS ferries and cargo ships, official BPT/Hutchison berth schedules, Busan Harbor Bridge night LEDs, and 6h timelapse.",
    summaryKo: "실시간 AIS 여객선·화물선, BPT·허치슨 공식 선석배정, 부산항대교 야경 조명, 6시간 타임랩스.",
    feeds: ["BPT/Hutchison Berth Schedules", "Open Waters AIS", "NOAA METAR (RKPK)", "OpenStreetMap"],
    verticalLayers: ["Sea Surface (0m)", "Bridge Overhead Span"],
  },
  {
    id: "busan-new-port",
    domain: "maritime",
    status: "live",
    countryCode: "KR",
    code: "KRPUS · W",
    nameEn: "Busan New Port",
    nameKo: "부산항 신항",
    shortEn: "New Port",
    shortKo: "신항",
    coords: { lon: 128.811, lat: 35.056 },
    summaryEn: "Official PNIT/PNC/HPNT/BNCT berth schedules + Gadeokdo channel AIS + animated STS cranes.",
    summaryKo: "PNIT·PNC·HPNT·BNCT 공식 선석배정 + 가덕수도 실시간 AIS + 안벽 크레인 가동.",
    feeds: ["PNIT/PNC/HPNT/BNCT Berth Schedules", "Open Waters AIS", "NOAA METAR (RKPK)"],
    verticalLayers: ["Sea Surface (0m)", "Container Quay Cranes"],
  },
  {
    id: "seoul-station",
    domain: "rail",
    status: "live",
    countryCode: "KR",
    code: "KRSEL · RAIL",
    nameEn: "Seoul Station",
    nameKo: "서울역 플랫폼",
    shortEn: "Seoul Stn",
    shortKo: "서울역",
    coords: { lon: 126.9707, lat: 37.5547 },
    summaryEn: "14 surface KTX/ITX platforms layered above Metro Line 1/4, AREX, and deep GTX-A.",
    summaryKo: "지상 KTX·ITX 14개 승강장과 지하 1·4호선·공항철도·GTX-A 다층 레일 디오라마.",
    feeds: ["Seoul Open Data Live Subway", "KORAIL Official Timetable (TAGO)", "OpenStreetMap Rail", "NOAA METAR (RKSS)"],
    verticalLayers: ["L0 Surface (KTX / ITX)", "B1 Metro Lines 1 & 4", "B2 AREX / B3 GTX-A"],
  },
  {
    id: "seoul-express-bus",
    domain: "transit",
    status: "live",
    countryCode: "KR",
    code: "KRSEL · BUS",
    nameEn: "Seoul Express Bus Terminal",
    nameKo: "서울 고속버스터미널",
    shortEn: "Express Bus",
    shortKo: "고속터미널",
    coords: { lon: 127.0049, lat: 37.5049 },
    summaryEn: "Gyeongbu & Central City sawtooth bus bays, staging yards, and Banpo expressway ramps.",
    summaryKo: "경부선·센트럴시티 톱니형 승차홈, 박차장, 반포대로 고속버스 진입 램프 디오라마.",
    feeds: ["MOLIT TAGO Express Bus (live arrivals + timetable)", "OpenStreetMap Roads", "NOAA METAR (RKSS)"],
    verticalLayers: ["Concourse & Sawtooth Bays (0m)", "Staging Yard & Banpo IC Ramps"],
  },
  {
    id: "incheon-airport",
    domain: "aviation",
    status: "live",
    countryCode: "KR",
    code: "RKSI · ICN",
    nameEn: "Incheon Int'l Airport",
    nameKo: "인천국제공항",
    shortEn: "Incheon ICN",
    shortKo: "인천공항",
    coords: { lon: 126.4407, lat: 37.4602 },
    summaryEn: "Four parallel runways (15/33 & 16/34), T1/T2 aprons, and live ADS-B approach traffic.",
    summaryKo: "4개 평행 활주로(15/33·16/34), 1·2여객터미널 주기장, 실시간 ADS-B 이착륙 항적.",
    feeds: ["adsb.lol / OpenSky ADS-B", "NOAA METAR (RKSI)", "OpenStreetMap Airfield"],
    verticalLayers: ["Ground Apron & Taxiways", "Runways (0m AGL)", "Approach Airspace (0..3000m MSL)"],
  },
  {
    id: "tokyo-station",
    domain: "rail",
    status: "live",
    countryCode: "JP",
    code: "JPTYO · RAIL",
    nameEn: "Tokyo Station",
    nameKo: "도쿄역",
    shortEn: "Tokyo Stn",
    shortKo: "도쿄역",
    coords: { lon: 139.7671, lat: 35.6812 },
    summaryEn: "Tokaido & Tohoku Shinkansen nose-to-nose platforms with Yamanote & Marunouchi lines.",
    summaryKo: "도카이도·도호쿠 신칸센 승강장과 야마노테선·마루노우치선 다층 교차 운행.",
    feeds: ["Shinkansen / JR Timetable", "NOAA METAR (RJTT)", "OpenStreetMap Rail"],
    verticalLayers: ["2F Elevated Shinkansen & JR", "1F Marunouchi Concourse", "B1 Marunouchi / B4 Keiyo / B5 Sobu"],
  },
  {
    id: "shinjuku-busta",
    domain: "transit",
    status: "live",
    countryCode: "JP",
    code: "JPTYO · BUS",
    nameEn: "Busta Shinjuku",
    nameKo: "바스타 신주쿠",
    shortEn: "Shinjuku Bus",
    shortKo: "신주쿠 버스타",
    coords: { lon: 139.7006, lat: 35.6886 },
    summaryEn: "Japan's busiest highway bus terminal perched directly above Shinjuku Station's rail throat.",
    summaryKo: "신주쿠역 선로 상부에 올라선 일본 최대 고속버스 터미널의 4층 출차 덱.",
    feeds: ["ODPT Toei Bus (live)", "GTFS-JP Highway Bus Timetable", "NOAA METAR (RJTT)", "OpenStreetMap"],
    verticalLayers: ["4F Departure Deck", "3F Arrival & Taxi Deck", "1F JR Rail Throat"],
  },
  {
    id: "singapore-strait",
    domain: "maritime",
    status: "live",
    countryCode: "SG",
    code: "SGSIN",
    nameEn: "Singapore Port & Strait",
    nameKo: "싱가포르항 · 해협",
    shortEn: "Singapore",
    shortKo: "싱가포르",
    coords: { lon: 103.806, lat: 1.263 },
    summaryEn: "Pasir Panjang & Keppel mega container piers facing the world's busiest shipping strait.",
    summaryKo: "세계 최대 환적 항로 싱가포르 해협과 파시르판장·케펠 컨테이너 터미널.",
    feeds: ["Open Waters AIS (Live)", "NOAA METAR (WSSS)", "OpenStreetMap"],
    verticalLayers: ["Strait TSS Lanes (0m)", "Container Quay Cranes"],
  },
  {
    id: "dubai-airport",
    domain: "aviation",
    status: "live",
    countryCode: "AE",
    code: "OMDB · DXB",
    nameEn: "Dubai Int'l Airport",
    nameKo: "두바이 국제공항",
    shortEn: "Dubai DXB",
    shortKo: "두바이공항",
    coords: { lon: 55.366, lat: 25.253 },
    summaryEn: "Non-stop A380 waves across dual parallel runways 12/30 with 198 jet bridges and live ADS-B.",
    summaryKo: "동서양을 잇는 A380 기단의 듀얼 활주로 12/30과 198개 탑승교, 실시간 ADS-B.",
    feeds: ["adsb.fi / OpenSky ADS-B", "NOAA METAR (OMDB)", "OpenStreetMap Airfield"],
    verticalLayers: ["Concourse A/B/D Aprons", "Runways 12/30", "Gulf Approach"],
  },
  {
    id: "rotterdam-port",
    domain: "maritime",
    status: "live",
    countryCode: "NL",
    code: "NLRTM",
    nameEn: "Port of Rotterdam",
    nameKo: "로테르담항",
    shortEn: "Rotterdam",
    shortKo: "로테르담",
    coords: { lon: 4.462, lat: 51.901 },
    summaryEn: "Europe's busiest port: live AIS barges & cargo vessels along Nieuwe Maas, Waalhaven, and Erasmus Bridge.",
    summaryKo: "유럽 최대 항만: 니우에 마스 수로·발하번·에라스무스 다리의 실시간 AIS 선박 행렬.",
    feeds: ["Open Waters AIS (Live)", "NOAA METAR (EHRD)", "OpenStreetMap"],
    verticalLayers: ["Nieuwe Maas & Waalhaven (0m)", "Erasmus Bridge Span"],
  },
  {
    id: "london-heathrow",
    domain: "aviation",
    status: "live",
    countryCode: "GB",
    code: "EGLL · LHR",
    nameEn: "London Heathrow",
    nameKo: "런던 히드로 공항",
    shortEn: "Heathrow",
    shortKo: "히드로",
    coords: { lon: -0.461, lat: 51.471 },
    summaryEn: "90-second arrival cadence over West London into Terminals 2–5 with live ADS-B and EGLL METAR.",
    summaryKo: "90초 간격으로 이어지는 서런던 착륙 행렬과 2~5터미널, 실시간 ADS-B·EGLL 기상.",
    feeds: ["adsb.fi / OpenSky ADS-B", "NOAA METAR (EGLL)", "OpenStreetMap Airfield"],
    verticalLayers: ["Terminals 2–5 & Taxiways", "Runways 09/27", "Thames Approach"],
  },
  {
    id: "zurich-hb",
    domain: "rail",
    status: "live",
    countryCode: "CH",
    code: "CHZRH · RAIL",
    nameEn: "Zurich HB",
    nameKo: "취리히 중앙역",
    shortEn: "Zurich HB",
    shortKo: "취리히역",
    coords: { lon: 8.5402, lat: 47.3779 },
    summaryEn: "Clock-face SBB intercity pulse departures across 26 surface tracks plus B1/B2 underground stations.",
    summaryKo: "매시 정각·30분 스위스 SBB 정시 펄스 출발과 지하 1·2층 통과역(Durchgangsbahnhof).",
    feeds: ["SBB Clock-face Timetable", "NOAA METAR (LSZH)", "OpenStreetMap Rail"],
    verticalLayers: ["1F Terminus Hall", "B1 Museumstrasse & SZU", "B2 Löwenstrasse"],
  },
  {
    id: "new-york-gct",
    domain: "rail",
    status: "live",
    countryCode: "US",
    code: "USNYC · RAIL",
    nameEn: "Grand Central Terminal",
    nameKo: "뉴욕 그랜드센트럴",
    shortEn: "Grand Central",
    shortKo: "그랜드센트럴",
    coords: { lon: -73.9772, lat: 40.7527 },
    summaryEn: "44 stacked commuter platforms beneath Midtown Manhattan linking Metro-North, MTA 4/5/6/7, and LIRR Madison.",
    summaryKo: "맨해튼 지하 복층 44개 승강장으로 쏟아지는 메트로노스·MTA 지하철·LIRR 매디슨 심층역.",
    feeds: ["MTA GTFS-RT (Subway, Metro-North, LIRR)", "NOAA METAR (KLGA)", "OpenStreetMap Rail"],
    verticalLayers: ["1F Main Concourse", "B1/B2 Metro-North & 4/5/6", "B3 Line 7 / B4 LIRR Madison"],
  },
  {
    id: "panama-canal",
    domain: "maritime",
    status: "live",
    countryCode: "PA",
    code: "PA PTY · CANAL",
    nameEn: "Panama Canal (Miraflores)",
    nameKo: "파나마 운하 (미라플로레스)",
    shortEn: "Panama Canal",
    shortKo: "파나마 운하",
    coords: { lon: -79.595, lat: 8.994 },
    summaryEn: "Neopanamax vessels stepping through Miraflores & Cocoli locks between Pacific and Miraflores Lake.",
    summaryKo: "태평양과 미라플로레스 호수를 오르내리는 네오파나막스 갑문 통과 디오라마.",
    feeds: ["Open Waters AIS (Live)", "NOAA METAR (MPTO)", "OpenStreetMap Waterways"],
    verticalLayers: ["Miraflores & Cocoli Locks", "Miraflores Lake & Pedro Miguel"],
  },
  {
    id: "port-of-los-angeles",
    domain: "maritime",
    status: "live",
    countryCode: "US",
    code: "USLAX · PORT",
    nameEn: "Ports of LA & Long Beach",
    nameKo: "LA · 롱비치항",
    shortEn: "LA / Long Beach",
    shortKo: "LA·롱비치",
    coords: { lon: -118.245, lat: 33.742 },
    summaryEn: "San Pedro Bay mega container piers (Pier 400 & Pier J), Vincent Thomas Bridge, and live AIS.",
    summaryKo: "미주 최대 물동량 산페드로만 피어 400·롱비치 부두와 실시간 AIS 선박 행렬.",
    feeds: ["Open Waters AIS (Live)", "NOAA METAR (KLGB)", "OpenStreetMap"],
    verticalLayers: ["San Pedro Basin (0m)", "Container Cranes & Vincent Thomas Bridge"],
  },
  {
    id: "san-francisco-airport",
    domain: "aviation",
    status: "live",
    countryCode: "US",
    code: "KSFO · SFO",
    nameEn: "San Francisco Int'l Airport",
    nameKo: "샌프란시스코 공항",
    shortEn: "SFO",
    shortKo: "SFO 공항",
    coords: { lon: -122.376, lat: 37.618 },
    summaryEn: "Tiny SFO homage: side-by-side 28L/28R San Francisco Bay approaches, 01L/01R departures, 136 jet bridges, and live KSFO METAR.",
    summaryKo: "Tiny SFO 오마주: 샌프란시스코만 28L·28R 동시 평행 착륙, 01L·01R 교차 이륙, 136개 탑승교와 실시간 KSFO 기상.",
    feeds: ["adsb.fi / OpenSky ADS-B", "NOAA METAR (KSFO)", "OpenStreetMap Airfield"],
    verticalLayers: ["Bay Shoreline & Aprons", "Intersecting Runways 28/01", "Bay Approach (0..2500m MSL)"],
  },
  {
    id: "tokyo-haneda",
    domain: "aviation",
    status: "live",
    countryCode: "JP",
    code: "RJTT · HND",
    nameEn: "Tokyo Haneda Airport",
    nameKo: "도쿄 하네다 공항",
    shortEn: "Haneda",
    shortKo: "하네다",
    coords: { lon: 139.784, lat: 35.548 },
    summaryEn: "Four Tokyo Bay runways including the offshore D-Runway pier bridge, 116m tower, and live ADS-B.",
    summaryKo: "도쿄만 인공섬 D활주로와 4개 활주로, 116m 관제탑을 갖춘 일본 최대 항공 허브.",
    feeds: ["adsb.fi / OpenSky ADS-B", "NOAA METAR (RJTT)", "OpenStreetMap Airfield"],
    verticalLayers: ["Tokyo Bay Aprons", "Runways A/B/C/D", "Bay Approach"],
  },
  {
    id: "paris-cdg",
    domain: "aviation",
    status: "live",
    countryCode: "FR",
    code: "LFPG · CDG",
    nameEn: "Paris Charles de Gaulle",
    nameKo: "파리 샤를 드 골 공항",
    shortEn: "Paris CDG",
    shortKo: "파리 CDG",
    coords: { lon: 2.560, lat: 49.009 },
    summaryEn: "Iconic circular Terminal 1 satellites and dual parallel pairs (08/26 & 09/27) with live ADS-B.",
    summaryKo: "원형 제1터미널 위성동과 남북 4개 평행 활주로를 오가는 유럽 핵심 항공 허브.",
    feeds: ["adsb.fi / OpenSky ADS-B", "NOAA METAR (LFPG)", "OpenStreetMap Airfield"],
    verticalLayers: ["Circular T1 & T2 Concourses", "North/South Runway Pairs"],
  },
  {
    id: "frankfurt-airport",
    domain: "aviation",
    status: "live",
    countryCode: "DE",
    code: "EDDF · FRA",
    nameEn: "Frankfurt Airport",
    nameKo: "프랑크푸르트 공항",
    shortEn: "Frankfurt",
    shortKo: "프랑크푸르트",
    coords: { lon: 8.560, lat: 50.038 },
    summaryEn: "Lufthansa 747-8 mega hub with three parallel 07/25 runways plus dedicated Runway 18 West departures.",
    summaryKo: "루프트한자 B747-8 거점: 07/25 3중 활주로와 서측 18 이륙 전용 활주로.",
    feeds: ["adsb.fi / OpenSky ADS-B", "NOAA METAR (EDDF)", "OpenStreetMap Airfield"],
    verticalLayers: ["T1/T2 Aprons", "Runways 07/25 & 18 West"],
  },
  {
    id: "new-york-jfk",
    domain: "aviation",
    status: "live",
    countryCode: "US",
    code: "KJFK · JFK",
    nameEn: "New York JFK Airport",
    nameKo: "뉴욕 JFK 공항",
    shortEn: "New York JFK",
    shortKo: "뉴욕 JFK",
    coords: { lon: -73.781, lat: 40.642 },
    summaryEn: "Jamaica Bay transatlantic gateway: four intersecting runways (13/31 & 04/22) and live ADS-B waves.",
    summaryKo: "자메이카만 대서양 관문: 13/31·04/22 교차 4활주로와 실시간 ADS-B 이착륙 행렬.",
    feeds: ["adsb.fi / OpenSky ADS-B", "NOAA METAR (KJFK)", "OpenStreetMap Airfield"],
    verticalLayers: ["Central Terminal Area", "Runways 13/31 & 04/22"],
  },
  {
    id: "hamburg-port",
    domain: "maritime",
    status: "live",
    countryCode: "DE",
    code: "DEHAM",
    nameEn: "Port of Hamburg",
    nameKo: "함부르크항",
    shortEn: "Hamburg",
    shortKo: "함부르크",
    coords: { lon: 9.956, lat: 53.535 },
    summaryEn: "Elbe river container terminals (Burchardkai), Elbphilharmonie, Köhlbrand Bridge, and live AIS.",
    summaryKo: "엘베강 부르하르트카이 컨테이너 부두·엘프필하모니·쾰브란트 대교와 실시간 AIS.",
    feeds: ["Open Waters AIS (Live)", "NOAA METAR (EDDH)", "OpenStreetMap"],
    verticalLayers: ["Elbe Fairway (0m)", "Köhlbrand Bridge & Cranes"],
  },
  {
    id: "sydney-harbour",
    domain: "maritime",
    status: "live",
    countryCode: "AU",
    code: "AUSYD",
    nameEn: "Sydney Harbour",
    nameKo: "시드니 하버",
    shortEn: "Sydney",
    shortKo: "시드니항",
    coords: { lon: 151.213, lat: -33.855 },
    summaryEn: "Circular Quay ferries weaving beneath Sydney Harbour Bridge past the Opera House peninsula.",
    summaryKo: "시드니 하버브리지 아래를 오가는 서큘러 키 페리와 오페라하우스 반도 라이브 디오라마.",
    feeds: ["Open Waters AIS (Live)", "NOAA METAR (YSSY)", "OpenStreetMap"],
    verticalLayers: ["Port Jackson Ferry Lanes", "Sydney Harbour Bridge"],
  },
  {
    id: "hong-kong-port",
    domain: "maritime",
    status: "live",
    countryCode: "HK",
    code: "HKHKG",
    nameEn: "Hong Kong Victoria Harbour",
    nameKo: "홍콩 빅토리아 하버 · 항만",
    shortEn: "Hong Kong",
    shortKo: "홍콩항",
    coords: { lon: 114.152, lat: 22.304 },
    summaryEn: "Star Ferry crossings across Victoria Harbour linked to Kwai Tsing mega container piers and Stonecutters Bridge.",
    summaryKo: "빅토리아 하버 스타페리 항로와 콰이칭 컨테이너 부두·스톤커터스 대교 디오라마.",
    feeds: ["Open Waters AIS (Live)", "NOAA METAR (VHHH)", "OpenStreetMap"],
    verticalLayers: ["Victoria Harbour (0m)", "Stonecutters Bridge & Kwai Tsing"],
  },
  {
    id: "london-st-pancras",
    domain: "rail",
    status: "live",
    countryCode: "GB",
    code: "GBLON · RAIL",
    nameEn: "St Pancras & King's Cross",
    nameKo: "런던 세인트 판크라스 · 킹스크로스",
    shortEn: "St Pancras",
    shortKo: "세인트판크라스",
    coords: { lon: -0.1252, lat: 51.5326 },
    summaryEn: "Twin Victorian rail cathedrals linking Eurostar HS1, LNER East Coast, Thameslink, and deep Tube lines.",
    summaryKo: "유로스타 HS1·LNER 고속열차와 지하 템즈링크·런던 지하철 4층 환승 디오라마.",
    feeds: ["Realtime Trains (St Pancras, King's Cross)", "TfL Unified API", "NOAA METAR (EGLL)", "OpenStreetMap Rail"],
    verticalLayers: ["1F St Pancras & King's Cross", "B1 Thameslink", "B2 Victoria / B3 Piccadilly"],
  },
  {
    id: "singapore-changi",
    domain: "aviation",
    status: "live",
    countryCode: "SG",
    code: "WSSS · SIN",
    nameEn: "Singapore Changi Airport",
    nameKo: "싱가포르 창이 공항",
    shortEn: "Changi SIN",
    shortKo: "창이공항",
    coords: { lon: 103.9915, lat: 1.3644 },
    summaryEn: "Jewel Changi dome framed by T1–T4 aprons and triple parallel tropical runways.",
    summaryKo: "주얼 창이 돔을 중심으로 펼쳐진 1~4터미널과 3개 평행 활주로 디오라마.",
    feeds: ["adsb.fi / OpenSky ADS-B", "NOAA METAR (WSSS)"],
    verticalLayers: ["Jewel & Terminals", "Runways 02/20"],
  },
  {
    id: "shanghai-yangshan",
    domain: "maritime",
    status: "live",
    countryCode: "CN",
    code: "CNSHA",
    nameEn: "Shanghai Yangshan Deep-Water Port",
    nameKo: "상하이 양산 심수항",
    shortEn: "Yangshan",
    shortKo: "상하이항",
    coords: { lon: 122.064, lat: 30.628 },
    summaryEn: "World's #1 automated container island linked to mainland China via the 32.5km Donghai Bridge.",
    summaryKo: "동하이 대교로 연결된 양산 4단계 자동화 터미널과 동하이교 남측 해상 구간.",
    feeds: ["Open Waters AIS (coverage dependent)", "NOAA METAR (ZSPD)", "OpenStreetMap"],
    verticalLayers: ["Automated Quay Basin", "Donghai Bridge Approach"],
  },
  {
    id: "istanbul-airport",
    domain: "aviation",
    status: "live",
    countryCode: "TR",
    code: "LTFM · IST",
    nameEn: "Istanbul Airport",
    nameKo: "이스탄불 공항",
    shortEn: "Istanbul IST",
    shortKo: "이스탄불공항",
    coords: { lon: 28.7519, lat: 41.2753 },
    summaryEn: "Mega Eurasian hub by the Black Sea: parallel runways, one vast terminal and the tulip control tower.",
    summaryKo: "유럽·아시아·아프리카를 잇는 흑해 연안 평행 활주로와 튤립 관제탑의 초대형 허브 디오라마.",
    feeds: ["adsb.fi / OpenSky ADS-B", "NOAA METAR (LTFM)"],
    verticalLayers: ["Mega Terminal Aprons", "Runways 16/34 & 17/35 & 18/36"],
  },
  {
    id: "sao-paulo-gru",
    domain: "aviation",
    status: "live",
    countryCode: "BR",
    code: "SBGR · GRU",
    nameEn: "São Paulo Guarulhos",
    nameKo: "상파울루 과룰류스 공항",
    shortEn: "São Paulo GRU",
    shortKo: "상파울루공항",
    coords: { lon: -46.473, lat: -23.4356 },
    summaryEn: "South America's busiest aviation gateway connecting São Paulo with every continent.",
    summaryKo: "남미 최대 항공 관문 상파울루 과룰류스 평행 활주로·1~3터미널 디오라마.",
    feeds: ["adsb.fi / OpenSky ADS-B", "NOAA METAR (SBGR)"],
    verticalLayers: ["Terminals 1–3", "Runways 10/28"],
  },
];

export function classifyHarborZone(
  lon: number,
  lat: number,
  scene: SceneManifest = BUSAN_NORTH_PORT_SCENE
): string {
  let bestKey = scene.defaultZoneKey;
  let bestDist = Infinity;
  for (const z of scene.zones) {
    const d = distanceMeters(lon, lat, z.lon, z.lat);
    if (d <= z.radiusM && d < bestDist) {
      bestDist = d;
      bestKey = z.key;
    }
  }
  return bestKey;
}
