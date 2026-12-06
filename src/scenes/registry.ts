import { distanceMeters } from "../core/projection";
import type {
  GlobalSceneCatalogEntry,
  LiveSceneId,
  SceneId,
  SceneManifest,
} from "../types/diorama";

export const BUSAN_NORTH_PORT_SCENE: SceneManifest = {
  id: "busan-north-port",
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
  defaultZoomScale: 1.12,
  view: { headingDeg: 328, tiltDeg: 45 },
  weatherStation: "RKPK",
  mapUrl: "/scenes/busan-north-port/data/map-osm.json",
  sampleReplayUrl: "/scenes/busan-north-port/data/sample-replay.json",
  channelCoords: [
    [129.118, 35.072],
    [129.101, 35.084],
    [129.084, 35.095],
    [129.064, 35.1055],
    [129.054, 35.111],
    [129.048, 35.113],
  ],
  containerYards: [
    { lon: 129.0815, lat: 35.1068, cols: 7, rows: 3, ang: 0.0 },
    { lon: 129.0745, lat: 35.1072, cols: 6, rows: 3, ang: 0.0 },
    { lon: 129.0978, lat: 35.0985, cols: 6, rows: 3, ang: 1.52 },
    { lon: 129.0772, lat: 35.1202, cols: 5, rows: 2, ang: 0.08 },
  ],
  bridgeSpan: {
    approachSW: [129.06142, 35.10265],
    p1: [129.06348, 35.10446],
    p2: [129.06699, 35.10754],
    approachNE: [129.06905, 35.10935],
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
  domain: "maritime",
  countryCode: "KR",
  code: "KRPUS · W",
  nameEn: "Busan New Port",
  nameKo: "부산항 신항",
  shortEn: "New Port",
  shortKo: "신항",
  bbox: { minLat: 34.992, minLon: 128.765, maxLat: 35.098, maxLon: 128.882 },
  aisBbox: { minLat: 34.965, minLon: 128.75, maxLat: 35.105, maxLon: 128.89 },
  defaultCenter: { lon: 128.811, lat: 35.056 },
  defaultZoomScale: 0.78,
  view: { headingDeg: 346, tiltDeg: 45 },
  weatherStation: "RKPK",
  mapUrl: "/scenes/busan-new-port/data/map-osm.json",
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
  containerYards: [
    // PNIT / PNC / HJNC North Quay yards (strictly north of lat 35.07763 wall)
    { lon: 128.792, lat: 35.0806, cols: 7, rows: 3, ang: 0.0 },
    { lon: 128.809, lat: 35.0806, cols: 10, rows: 3, ang: 0.0 },
    { lon: 128.826, lat: 35.0806, cols: 7, rows: 3, ang: 0.0 },
    // HPNT / BNCT / BCT South Quay yards (strictly south of angled south quay wall)
    { lon: 128.825, lat: 35.0672, cols: 7, rows: 3, ang: -0.19 },
    { lon: 128.812, lat: 35.0650, cols: 7, rows: 3, ang: -0.19 },
  ],
  extraCranes: [
    // PNIT (T1) North Quay
    [128.787, 35.0779],
    [128.791, 35.0779],
    [128.795, 35.0779],
    // PNC (T2) North Quay (B4..B9)
    [128.800, 35.0779],
    [128.8035, 35.0779],
    [128.807, 35.0779],
    [128.8105, 35.0779],
    [128.814, 35.0779],
    [128.8175, 35.0779],
    // HJNC (T3) North Quay East
    [128.822, 35.0779],
    [128.826, 35.0779],
    [128.830, 35.0779],
    // HPNT (T4) & BNCT (T5) South Quay (angled line 128.805,35.0667 -> 128.832,35.0713)
    [128.8295, 35.0706],
    [128.826, 35.0700],
    [128.8225, 35.0694],
    [128.819, 35.0688],
    [128.8145, 35.0680],
    [128.810, 35.0672],
    [128.806, 35.0665],
    // DGT (T7) Automated West Quay
    [128.7848, 35.0788],
    [128.7845, 35.0806],
    [128.7832, 35.0822],
  ],
  zones: [
    { key: "zoneNewNorthTerminal", lon: 128.810, lat: 35.0775, radiusM: 2200 },
    { key: "zoneNewWestTerminal", lon: 128.786, lat: 35.077, radiusM: 1100 },
    { key: "zoneNewSouthTerminal", lon: 128.818, lat: 35.068, radiusM: 1800 },
    { key: "zoneNewFeederPier", lon: 128.855, lat: 35.076, radiusM: 1400 },
    { key: "zoneNewGadeokChannel", lon: 128.796, lat: 35.028, radiusM: 3200 },
    { key: "zoneNewGadeokdo", lon: 128.832, lat: 35.036, radiusM: 2200 },
  ],
  defaultZoneKey: "zoneNewBasin",
};

export const SCENE_MAP = {
  "busan-north-port": BUSAN_NORTH_PORT_SCENE,
  "busan-new-port": BUSAN_NEW_PORT_SCENE,
} as const satisfies Record<LiveSceneId, SceneManifest>;

export const SCENE_LIST: readonly SceneManifest[] = Object.values(SCENE_MAP);

export function getSceneManifest(id: SceneId): SceneManifest {
  return SCENE_MAP[id] ?? BUSAN_NORTH_PORT_SCENE;
}

export function isSceneId(value: string | null | undefined): value is LiveSceneId {
  return typeof value === "string" && value in SCENE_MAP;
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
    summaryEn: "Live AIS ferries, cargo ships, Busan Harbor Bridge night LEDs, and 6h timelapse.",
    summaryKo: "실시간 AIS 여객선·화물선, 부산항대교 야경 조명, 6시간 타임랩스.",
    feeds: ["Open Waters AIS", "NOAA METAR (RKPK)", "OpenStreetMap"],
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
    summaryEn: "Official PNIT/PNC/HPNT berth schedules + Gadeokdo channel AIS + animated STS cranes.",
    summaryKo: "PNIT·PNC·HPNT 공식 선석배정 + 가덕수도 실시간 AIS + 안벽 크레인 가동.",
    feeds: ["PNIT/PNC/HPNT Berth Schedules", "Open Waters AIS", "NOAA METAR (RKPK)"],
    verticalLayers: ["Sea Surface (0m)", "Container Quay Cranes"],
  },
  {
    id: "seoul-station",
    domain: "rail",
    status: "blueprint",
    countryCode: "KR",
    code: "KRSEL · RAIL",
    nameEn: "Seoul Station",
    nameKo: "서울역 플랫폼",
    shortEn: "Seoul Stn",
    shortKo: "서울역",
    coords: { lon: 126.9707, lat: 37.5547 },
    summaryEn: "14 surface KTX/ITX platforms layered above Metro Line 1/4, AREX, and deep GTX-A.",
    summaryKo: "지상 KTX·ITX 14개 승강장과 지하 1·4호선·공항철도·GTX-A 다층 레일 디오라마.",
    feeds: ["Seoul Metro realtimePosition", "KORAIL / TAGO Schedule", "OpenStreetMap Rail"],
    verticalLayers: ["L0 Surface (KTX / ITX)", "B1 Metro Lines 1 & 4", "B2 AREX / B3 GTX-A"],
  },
  {
    id: "incheon-airport",
    domain: "aviation",
    status: "blueprint",
    countryCode: "KR",
    code: "RKSI · ICN",
    nameEn: "Incheon Int'l Airport",
    nameKo: "인천국제공항",
    shortEn: "Incheon ICN",
    shortKo: "인천공항",
    coords: { lon: 126.4407, lat: 37.4602 },
    summaryEn: "Four parallel runways (15/33 & 16/34), T1/T2 aprons, and ADS-B approach traffic.",
    summaryKo: "4개 평행 활주로(15/33·16/34), 1·2여객터미널 주기장, ADS-B 이착륙 항적.",
    feeds: ["OpenSky / airplanes.live ADS-B", "IIAC Flight Status OpenAPI", "METAR (RKSI)"],
    verticalLayers: ["Ground Apron & Taxiways", "Runways (0m AGL)", "Approach Airspace (0..3000m MSL)"],
  },
  {
    id: "tokyo-station",
    domain: "rail",
    status: "blueprint",
    countryCode: "JP",
    code: "JPTYO · RAIL",
    nameEn: "Tokyo Station",
    nameKo: "도쿄역",
    shortEn: "Tokyo Stn",
    shortKo: "도쿄역",
    coords: { lon: 139.7671, lat: 35.6812 },
    summaryEn: "Tokaido & Tohoku Shinkansen nose-to-nose platforms with Yamanote & Marunouchi lines.",
    summaryKo: "도카이도·도호쿠 신칸센 승강장과 야마노테선·마루노우치선 교차 운행.",
    feeds: ["ODPT Public Transit Open Data", "OpenStreetMap Rail"],
    verticalLayers: ["L1 Elevated Shinkansen", "L0 JR Conventional", "B1/B2 Subway"],
  },
  {
    id: "san-francisco-airport",
    domain: "aviation",
    status: "blueprint",
    countryCode: "US",
    code: "KSFO · SFO",
    nameEn: "San Francisco Airport",
    nameKo: "샌프란시스코 공항",
    shortEn: "SFO",
    shortKo: "SFO 공항",
    coords: { lon: -122.379, lat: 37.6213 },
    summaryEn: "Dual parallel bay approaches (28L/28R) honoring the Tiny SFO inspiration.",
    summaryKo: "Tiny SFO 오마주: 샌프란시스코 만 28L/28R 동시 평행 착륙 디오라마.",
    feeds: ["OpenSky ADS-B", "FAA SWIM / METAR (KSFO)"],
    verticalLayers: ["Ground Taxiways", "Crosswind Runways", "Bay Approach (0..2500m MSL)"],
  },
  {
    id: "rotterdam-port",
    domain: "maritime",
    status: "blueprint",
    countryCode: "NL",
    code: "NLRTM",
    nameEn: "Port of Rotterdam",
    nameKo: "로테르담항",
    shortEn: "Rotterdam",
    shortKo: "로테르담",
    coords: { lon: 4.132, lat: 51.949 },
    summaryEn: "Maasvlakte II automated deep-water terminals and Nieuwe Waterweg inland barges.",
    summaryKo: "유럽 최대 컨테이너 허브 마스블락테 II 자동화 터미널과 내륙 바지선 항로.",
    feeds: ["Open Waters AIS", "Port of Rotterdam Open API"],
    verticalLayers: ["Sea & River Surface (0m)", "Storm Surge Barrier"],
  },
  {
    id: "singapore-strait",
    domain: "maritime",
    status: "blueprint",
    countryCode: "SG",
    code: "SGSIN",
    nameEn: "Singapore Port & Strait",
    nameKo: "싱가포르항·해협",
    shortEn: "Singapore",
    shortKo: "싱가포르",
    coords: { lon: 103.8198, lat: 1.2644 },
    summaryEn: "Pasir Panjang & Tuas Mega Port facing the world's busiest shipping lane.",
    summaryKo: "세계 최대 환적 항로 싱가포르 해협과 투아스·파시르판장 메가 터미널.",
    feeds: ["Open Waters AIS", "MPA Singapore Open Data"],
    verticalLayers: ["Strait TSS Lanes (0m)", "Anchorages"],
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
