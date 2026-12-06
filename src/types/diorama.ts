export type ThemeName = "day" | "dusk" | "night";
export type ThemeMode = ThemeName | "auto";
export type Locale = "en" | "ko";
export type SurfaceMode = "explore" | "monitor";
export type SceneId = "busan-north-port" | "busan-new-port";
export type ReplaySpeed = 60 | 180 | 360;
export type ShipCategory =
  | "cargo"
  | "tanker"
  | "passenger"
  | "tug"
  | "fishing"
  | "pleasure"
  | "other";

export interface GeoBBox {
  minLat: number;
  minLon: number;
  maxLat: number;
  maxLon: number;
}

export interface WorldBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  width: number;
  height: number;
}

export interface LightingState {
  night: number;
  dusk: number;
  phase: ThemeName;
}

export interface VesselRecord {
  id: string;
  mmsi: number;
  imo?: number | null;
  name: string;
  callsign?: string;
  flag: string;
  shipType: number;
  length: number;
  beam: number;
  draught?: number;
  destination: string;
  navStatus: number | null;
  lon: number;
  lat: number;
  sog: number;
  cog: number | null;
  heading: number | null;
  seen: string | null;
  track?: [number, number][];
}

export interface RenderedVessel extends VesselRecord {
  x: number;
  y: number;
  heading: number;
  wake: [number, number][];
}

export interface SpottedVessel {
  id: string;
  mmsi: number;
  name: string;
  flag: string;
  shipType: number;
  length: number;
  beam: number;
  destination: string;
  firstSeen: number;
  maxSog: number;
}

export interface HarborWeather {
  station: string;
  tempC: number | null;
  windDir: number | null;
  windKt: number | null;
  visib: number | string | null;
  wx: string;
  raw: string;
  obsTime?: string | null;
}

export interface SampleReplayData {
  scene?: string;
  recordedAt: string;
  weather: HarborWeather | null;
  attribution: string;
  vessels: VesselRecord[];
}

export interface LandmarkDef {
  id: string;
  lat: number;
  lon: number;
  en: string;
  ko: string;
  kind: "bridge" | "terminal" | "park" | "pier" | "island" | "channel" | "station" | string;
}

export interface OsmPolygon {
  pts: [number, number][];
  closed?: boolean;
  kind?: string;
  name?: string;
  nameKo?: string;
}

export interface OsmCrane {
  pt: [number, number];
}

export interface OsmSeamark {
  pt: [number, number];
  kind: string;
  color: string;
  name: string;
}

export interface OsmMapData {
  scene: string;
  bbox: GeoBBox;
  attribution: string;
  landmarks: LandmarkDef[];
  layers: {
    landPolygons: OsmPolygon[];
    coastlines: OsmPolygon[];
    landuse: OsmPolygon[];
    piers: OsmPolygon[];
    breakwaters: OsmPolygon[];
    roads: OsmPolygon[];
    bridges: OsmPolygon[];
    railways: OsmPolygon[];
    buildings: OsmPolygon[];
    cranes: OsmCrane[];
    seamarks: OsmSeamark[];
  };
}

export interface ContainerYardSeed {
  lon: number;
  lat: number;
  cols: number;
  rows: number;
  ang: number;
}

export interface BridgeSpanConfig {
  approachSW: [number, number];
  p1: [number, number];
  p2: [number, number];
  approachNE: [number, number];
}

export interface HarborZoneDef {
  key: string;
  lon: number;
  lat: number;
  radiusM: number;
}

export interface SceneManifest {
  id: SceneId;
  code: string;
  nameEn: string;
  nameKo: string;
  shortEn: string;
  shortKo: string;
  bbox: GeoBBox;
  aisBbox: GeoBBox;
  defaultCenter: { lon: number; lat: number };
  defaultZoomScale?: number;
  weatherStation: string;
  mapUrl: string;
  sampleReplayUrl: string;
  channelCoords: [number, number][];
  containerYards: ContainerYardSeed[];
  extraCranes?: [number, number][];
  bridgeSpan?: BridgeSpanConfig;
  zones: HarborZoneDef[];
  defaultZoneKey: string;
}

export interface HarborEventItem {
  id: string;
  vesselId: string | null;
  time: string;
  key: string;
  vars?: Record<string, string | number> | null;
  kind: "system" | "bridge" | "ferry" | "move" | "berth";
}
