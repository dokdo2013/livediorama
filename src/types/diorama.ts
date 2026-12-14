export type ThemeName = "day" | "dusk" | "night";
export type ThemeMode = ThemeName | "auto";
export type Locale = "en" | "ko";
export type SurfaceMode = "explore" | "monitor";
export type AppViewMode = "scene" | "world";
export type DioramaDomain = "maritime" | "rail" | "aviation" | "transit";
export type SceneStatus = "live" | "blueprint";
export type LiveSceneId =
  | "busan-north-port"
  | "busan-new-port"
  | "seoul-station"
  | "seoul-express-bus"
  | "incheon-airport"
  | "rotterdam-port"
  | "tokyo-station"
  | "san-francisco-airport"
  | "london-heathrow"
  | "dubai-airport"
  | "singapore-strait"
  | "port-of-los-angeles"
  | "panama-canal"
  | "zurich-hb"
  | "new-york-gct"
  | "shinjuku-busta"
  | "tokyo-haneda"
  | "paris-cdg"
  | "frankfurt-airport"
  | "new-york-jfk"
  | "hamburg-port"
  | "sydney-harbour"
  | "hong-kong-port"
  | "london-st-pancras"
  | "shanghai-yangshan"
  | "singapore-changi"
  | "sao-paulo-gru"
  | "istanbul-airport";
/** Every catalogued scene now renders; kept for future blueprint entries. */
export type BlueprintSceneId = never;
export type SceneId = LiveSceneId;
export type CatalogSceneId = LiveSceneId | BlueprintSceneId;
export type ReplaySpeed = 60 | 180 | 360;
/**
 * Where an entity's data comes from. "replay" is a recorded (real, not live) AIS observation;
 * "berth_schedule" / "rail_timetable" come from an official published schedule (no live position);
 * "schedule" / "simulated" are drawn by the diorama itself with no live position behind them.
 * See docs/data-provenance.md.
 */
/** bus_live / bus_timetable: official bus records from /api/buses (TAGO, ODPT, GTFS-JP). */
export type DataSourceOrigin =
  | "ais"
  | "berth_schedule"
  | "rail_timetable"
  | "replay"
  | "gtfs_rt"
  | "adsb"
  | "schedule"
  | "simulated"
  | "bus_live"
  | "bus_timetable"
  | "schedule_taxi";

/** The four provenance classes the UI tells apart (docs/data-provenance.md). */
export type Provenance = "live" | "timetable" | "recorded" | "simulated";

export function provenanceOf(source: DataSourceOrigin | undefined): Provenance {
  switch (source) {
    case "ais":
    case "adsb":
    case "gtfs_rt":
    case "bus_live":
    case "schedule_taxi":
      return "live";
    case "berth_schedule":
    case "bus_timetable":
    case "rail_timetable":
      return "timetable";
    case "replay":
      return "recorded";
    default:
      return "simulated";
  }
}
export type BerthStatus = "berthed" | "scheduled" | "departed";

export type ShipCategory =
  | "cargo"
  | "tanker"
  | "passenger"
  | "tug"
  | "fishing"
  | "pleasure"
  | "other";

export type LandmarkKind =
  | "bridge"
  | "terminal"
  | "park"
  | "pier"
  | "island"
  | "channel"
  | "station"
  | "runway"
  | "concourse"
  /** A secondary airfield tower (apron tower) drawn from the airport landmark table. */
  | "tower";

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

export interface BerthCallRecord {
  id: string;
  terminal: string;
  berth: string;
  side: "P" | "S";
  name: string;
  carrier: string;
  route: string;
  length: number;
  beam: number;
  lon: number;
  lat: number;
  heading: number;
  atb: string;
  atd: string | null;
  berthStatus: BerthStatus;
}

export interface BerthSchedulePayload {
  scene: string;
  recordedAt: string;
  sourcesOk?: string[];
  attribution: string;
  berths: BerthCallRecord[];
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
  source?: DataSourceOrigin;
  terminal?: string;
  berth?: string;
  carrier?: string;
  route?: string;
  atb?: string | null;
  atd?: string | null;
  berthStatus?: BerthStatus;
}

export interface RenderedVessel extends VesselRecord {
  x: number;
  y: number;
  heading: number;
  wake: [number, number][];
  /** Beam drawn when the hull is squeezed into a mapped lock chamber narrower than the ship. */
  displayBeam?: number;
  /**
   * Largest on-screen enlargement of a small hull that stays clear of the drawn land and the
   * other hulls (berth-solver drawScaleLimits). Unset: the readable minimum size applies.
   */
  drawScale?: number;
}

/**
 * Multi-domain discriminated union so Maritime, Rail, and Aviation scenes
 * share one type-safe core engine (time, camera, projection, selection).
 */
export interface MaritimeEntity {
  domain: "maritime";
  id: string;
  name: string;
  lon: number;
  lat: number;
  heading: number;
  speedMps: number;
  altitudeM: 0;
  level: 0;
  source: DataSourceOrigin;
  vessel: RenderedVessel;
}

export interface RailEntity {
  domain: "rail";
  id: string;
  name: string;
  lon: number;
  lat: number;
  heading: number;
  speedMps: number;
  altitudeM: number;
  level: number; // 0 = surface KTX, -1/-2/-3 = underground Metro/AREX/GTX-A
  source: DataSourceOrigin;
  lineCode: string;
  trainNumber: string;
  cars: number;
  nextStation: string;
}

export interface AviationEntity {
  domain: "aviation";
  id: string;
  name: string;
  lon: number;
  lat: number;
  heading: number;
  speedMps: number;
  altitudeM: number; // barometric meters MSL
  level: number;
  source: DataSourceOrigin;
  icao24: string;
  callsign: string;
  aircraftType: string;
  onGround: boolean;
  runway?: string;
}

export interface TransitEntity {
  domain: "transit";
  id: string;
  name: string;
  lon: number;
  lat: number;
  heading: number;
  speedMps: number;
  altitudeM: number;
  level: number;
  source: DataSourceOrigin;
  operator: string;
  routeName: string;
  busClass: "premium" | "honors" | "general" | "city" | "coach";
  bay: string;
  destination: string;
  status: "boarding" | "departing" | "arriving" | "parking";
}

export type DioramaEntity = MaritimeEntity | RailEntity | AviationEntity | TransitEntity;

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
  source?: DataSourceOrigin;
  terminal?: string;
  berth?: string;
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
  cloudCover?: number | null;
  precipMm?: number | null;
  snowCm?: number | null;
  waveHeightM?: number | null;
  wavePeriodS?: number | null;
  seaTempC?: number | null;
  /** Sea cell the marine values come from when the port itself is inland (e.g. "Cuxhaven (Elbe mouth)"). */
  marineAt?: string | null;
  sources?: string[];
  /** METAR state: ok | stale (> 3 h old) | not_issued (station publishes none) | unavailable (upstream down). */
  metarStatus?: "ok" | "stale" | "not_issued" | "unavailable";
  metarAgeMin?: number | null;
  metarObsTime?: string | null;
  omTime?: string | null;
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
  kind: LandmarkKind;
}

export interface OsmPolygon {
  pts: [number, number][];
  closed?: boolean;
  kind?: string;
  name?: string;
  nameKo?: string;
  /** Surveyed height in meters (OSM height), when the map data carries it. */
  height?: number;
  /** Floor count (OSM building:levels), when the map data carries it. */
  levels?: number;
  /** OSM `level` (floor inside a station complex) on bridges, when the map data carries it. */
  level?: string;
  /** OSM `covered=yes` (roofed walkway) on bridges, when the map data carries it. */
  covered?: boolean;
  /** `building:part` volume: separate massing, never merged into the parent building height. */
  part?: boolean;
  /** `building=roof` / `building:part=roof`: platforms canopy or parking deck, drawn thin. */
  canopy?: boolean;
  /** Courtyard rings of an OSM multipolygon building, kept so they can be cut out. */
  holes?: [number, number][][];
  /** OSM relation the footprint was assembled from (multipolygon building). */
  relation?: string;
  /** Building-tagged `amenity=bus_station`: a building, not a flat apron. */
  busStation?: boolean;
  /** Shell kept for identity but not extruded: its `building:part` volumes give the massing. */
  shellOfParts?: boolean;
  /** One per-platform bay of a train shed roof (ridge over the platform, strip width in metres). */
  hallRoof?: { ridge: [[number, number], [number, number]]; width: number; platform?: string };
  /** Bus boarding deck on its OSM outline (Busta Shinjuku 4F). */
  busDeck?: boolean;
  /** Bridge deck height override in metres (0 = street-level road bridge over a rail cutting). */
  lift?: number;
  /** Height of the viaduct deck a platform stands on, metres. */
  elev?: number;
  /** OSM element the feature was added from (scripts/rail_landmarks_b.py, patch_hamburg_speicherstadt.py). */
  source?: string;
  /** Facade colour read from photographs of the building (day tone), e.g. Speicherstadt brick. */
  wallColour?: string;
  /** Roof colour from the mapped roof covering (day tone), e.g. copper patina. */
  roofColour?: string;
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
    /** Static canopy clusters sampled from WorldCover class 10; not individual surveyed trees. */
    forestClusters?: [number, number][];
    /** OSM residential/service/unclassified streets: drawn thin in the static ground layer only. */
    minorRoads?: OsmPolygon[];
    landPolygons: OsmPolygon[];
    waterPolygons?: OsmPolygon[];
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
    /** Main-road tunnels (portal to portal), drawn as a faint covered alignment. Optional. */
    tunnels?: OsmPolygon[];
  };
}

export interface WorldAtlasData {
  attribution: string;
  polygons: [number, number][][];
  borders?: [number, number][][];
}

export interface ContainerYardSeed {
  lon: number;
  lat: number;
  cols: number;
  rows: number;
  ang: number;
  /** Stack spacing along the seed's x and y axes in metres (default 34 x 18). */
  pitch?: [number, number];
  /** Footprint of one stack (or one block bay) in metres (default 26 x 11). */
  stack?: [number, number];
}

export interface BridgeSpanConfig {
  /** South-west end of the cable-stayed section (lon, lat). */
  approachSW: [number, number];
  /** Pylon centres (lon, lat). */
  p1: [number, number];
  p2: [number, number];
  /** North-east end of the cable-stayed section (lon, lat). */
  approachNE: [number, number];
  /** Real spans, heights and stay layout; without it the generic low pylons are drawn. */
  cableStayed?: import("../renderer/diorama/cable-stayed").CableStayedSpec;
  /** Baked pylon model in public/models (drawn on the static overhead layer). */
  pylonModel?: string;
}

export interface LandmarkBuildingDef {
  /** Baked model in public/models (tools/models). */
  model: string;
  /** OSM element of the footprint. */
  osm: string;
  /** Model origin (lon, lat). */
  anchor: [number, number];
  /** Unit vector of the model's +X axis in ground axes (x east, y south). */
  axis: { east: number; south: number };
  /** Footprint (lon, lat); mapped buildings whose centre is inside it are replaced. */
  footprint: [number, number][];
  /** Overall height of the mesh (m); also the height of its cast shadow. */
  height: number;
  /** Mapped landmark ids whose place name is lifted above the model. */
  labelOver?: { ids: readonly string[]; topM: number };
}

export interface HarborZoneDef {
  key: string;
  lon: number;
  lat: number;
  radiusM: number;
}

export interface SceneManifest {
  id: LiveSceneId;
  domain: DioramaDomain;
  countryCode: string;
  code: string;
  nameEn: string;
  nameKo: string;
  shortEn: string;
  shortKo: string;
  bbox: GeoBBox;
  aisBbox: GeoBBox;
  defaultCenter: { lon: number; lat: number };
  defaultZoomScale?: number;
  /**
   * Fixed diorama camera of the scene: compass bearing at the top of the
   * screen and tilt from straight-down. Omit for the engine default.
   */
  view?: { headingDeg: number; tiltDeg: number };
  weatherStation: string;
  mapUrl: string;
  /** Baked terrain relief overlay (RGBA WebP covering `bbox` grown by TERRAIN_MARGIN_FRAC, north up): scripts/bake_terrain.py. */
  terrainUrl?: string;
  /**
   * Metres to push land-polygon vertices that lie on an edge (n/s/e/w) of the fetched OSM box outward. The
   * extractor closes coastline land along that box, so a scene whose default view reaches past it
   * shows the box edge as a straight fake shore with open sea behind it.
   */
  landReachM?: Partial<Record<"n" | "s" | "e" | "w", number>>;
  /**
   * Metres of relief baked beyond the 20 % bbox margin (`scripts/bake_terrain.py --margin-m`), for a
   * scene whose `landReachM` draws land further out than the default overlay reaches. Set together
   * with the wider `terrainUrl`; the renderer never stretches the overlay.
   */
  terrainMarginM?: number;
  sampleReplayUrl: string;
  sampleCorridorUrl?: string;
  sampleFlightsUrl?: string;
  sampleBerthsUrl?: string;
  liveBerthsApiUrl?: string;
  channelCoords: [number, number][];
  containerYards: ContainerYardSeed[];
  extraCranes?: [number, number][];
  bridgeSpan?: BridgeSpanConfig;
  /** Measured two-tower suspension bridge (towers, main cables, deck height). */
  suspensionBridge?: import("../renderer/diorama/suspension").SuspensionBridgeConfig;
  /** Canal lock flights: chamber walls, gates and towing-locomotive tracks. */
  canalLocks?: import("../renderer/diorama/canal-locks").CanalLocksConfig;
  /** Baked hill shade over the scene bbox. */
  terrainShade?: import("../renderer/diorama/terrain").TerrainShadeConfig;
  /** Ground tone of the open land (default: the palette's land colour). */
  groundCover?: import("../renderer/diorama/terrain").GroundCover;
  /** Baked architectural landmarks that replace the mapped buildings inside their footprint. */
  landmarkBuildings?: LandmarkBuildingDef[];
  /** Region pack id (vehicle mixes, liveries, road paint, rooftops). See src/regions. */
  region?: string;
  /** Vertical structure of a multi-level station or terminal. */
  stationLevels?: import("../renderer/diorama/levels").StationLevelsConfig;
  zones: HarborZoneDef[];
  defaultZoneKey: string;
}

export interface GlobalSceneCatalogEntry {
  id: CatalogSceneId;
  domain: DioramaDomain;
  status: SceneStatus;
  countryCode: string;
  code: string;
  nameEn: string;
  nameKo: string;
  shortEn: string;
  shortKo: string;
  coords: { lon: number; lat: number };
  summaryEn: string;
  summaryKo: string;
  feeds: readonly string[];
  verticalLayers: readonly string[];
}

export interface HarborEventItem {
  id: string;
  vesselId: string | null;
  time: string;
  key: string;
  vars?: Record<string, string | number> | null;
  kind: "system" | "bridge" | "ferry" | "move" | "berth";
}
