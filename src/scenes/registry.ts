import { distanceMeters } from "../core/projection";
import type { SceneId, SceneManifest } from "../types/diorama";

export const BUSAN_NORTH_PORT_SCENE: SceneManifest = {
  id: "busan-north-port",
  code: "KRPUS · N",
  nameEn: "Busan North Port",
  nameKo: "부산항 북항",
  shortEn: "North Port",
  shortKo: "북항",
  bbox: { minLat: 35.068, minLon: 129.028, maxLat: 35.128, maxLon: 129.124 },
  aisBbox: { minLat: 35.055, minLon: 129.015, maxLat: 35.135, maxLon: 129.135 },
  defaultCenter: { lon: 129.069, lat: 35.102 },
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
  code: "KRPUS · W",
  nameEn: "Busan New Port",
  nameKo: "부산항 신항",
  shortEn: "New Port",
  shortKo: "신항",
  bbox: { minLat: 34.992, minLon: 128.765, maxLat: 35.098, maxLon: 128.882 },
  aisBbox: { minLat: 34.965, minLon: 128.75, maxLat: 35.105, maxLon: 128.89 },
  defaultCenter: { lon: 128.812, lat: 35.042 },
  defaultZoomScale: 0.62,
  weatherStation: "RKPK",
  mapUrl: "/scenes/busan-new-port/data/map-osm.json",
  sampleReplayUrl: "/scenes/busan-new-port/data/sample-replay.json",
  channelCoords: [
    [128.786, 34.996],
    [128.796, 35.015],
    [128.802, 35.035],
    [128.795, 35.056],
    [128.798, 35.072],
    [128.822, 35.074],
  ],
  containerYards: [
    { lon: 128.798, lat: 35.0815, cols: 8, rows: 3, ang: 0.0 },
    { lon: 128.813, lat: 35.0818, cols: 9, rows: 3, ang: 0.0 },
    { lon: 128.826, lat: 35.0815, cols: 7, rows: 3, ang: 0.0 },
    { lon: 128.814, lat: 35.0612, cols: 8, rows: 3, ang: 0.05 },
    { lon: 128.826, lat: 35.0615, cols: 7, rows: 3, ang: 0.0 },
  ],
  extraCranes: [
    // North Container Terminal (PNIT / PNC / BNCT) quay cranes
    [128.791, 35.0782],
    [128.795, 35.0782],
    [128.799, 35.0782],
    [128.803, 35.0782],
    [128.807, 35.0782],
    [128.811, 35.0782],
    [128.815, 35.0782],
    [128.819, 35.0782],
    [128.823, 35.0782],
    [128.827, 35.0782],
    // South Container Terminal (HJNC / HPNT) quay cranes
    [128.805, 35.0652],
    [128.809, 35.0652],
    [128.813, 35.0652],
    [128.817, 35.0652],
    [128.821, 35.0652],
    [128.825, 35.0652],
    [128.829, 35.0652],
    // Automated West Terminal quay cranes
    [128.786, 35.0792],
    [128.788, 35.0812],
    [128.79, 35.083],
  ],
  zones: [
    { key: "zoneNewNorthTerminal", lon: 128.815, lat: 35.0785, radiusM: 1500 },
    { key: "zoneNewWestTerminal", lon: 128.792, lat: 35.074, radiusM: 1200 },
    { key: "zoneNewSouthTerminal", lon: 128.82, lat: 35.064, radiusM: 1400 },
    { key: "zoneNewFeederPier", lon: 128.855, lat: 35.076, radiusM: 1400 },
    { key: "zoneNewGadeokChannel", lon: 128.796, lat: 35.028, radiusM: 2800 },
    { key: "zoneNewGadeokdo", lon: 128.83, lat: 35.035, radiusM: 2200 },
  ],
  defaultZoneKey: "zoneNewBasin",
};

export const SCENE_LIST: readonly SceneManifest[] = [
  BUSAN_NORTH_PORT_SCENE,
  BUSAN_NEW_PORT_SCENE,
];

export const SCENE_MAP: Record<SceneId, SceneManifest> = {
  "busan-north-port": BUSAN_NORTH_PORT_SCENE,
  "busan-new-port": BUSAN_NEW_PORT_SCENE,
};

export function getSceneManifest(id: SceneId): SceneManifest {
  return SCENE_MAP[id] ?? BUSAN_NORTH_PORT_SCENE;
}

export function isSceneId(value: string | null | undefined): value is SceneId {
  return value === "busan-north-port" || value === "busan-new-port";
}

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
