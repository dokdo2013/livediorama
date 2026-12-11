import { SCENE_LIVERY_PROFILES, standLivery, drawTailPattern, type AirportLiveryProfile, type AirlineLivery } from "./diorama/airline-liveries";
export type { AirportLiveryProfile } from "./diorama/airline-liveries";
import { LocalProjection } from "../core/projection";
import type { RenderedAircraft } from "../core/aviation-entities";
import type { Gateboard, GateboardAircraft } from "../adapters/adsb-flights";
import { isHeavyAircraft, matchGateAircraft, normalizeGateRef, parkingCacheKey } from "./diorama/gateboard";
import { aircraftModel, getAirlineLivery } from "./aircraft-sprites";
import type { DioramaCamera } from "../core/camera";
import type { ResolvedMapPalette } from "./palette";
import { canopyPattern } from "./diorama/terrain";
import { sceneOverlay } from "../design-system/scene-tokens";
import type { ShadowCast } from "./diorama/sun";
import { pickLocale } from "../i18n";
import { quantisePpm, sharedModelSprites } from "./models/sprites";
import { TERRAIN_MARGIN_FRAC } from "./map-layer";
import {
  centroid,
  estimateBuildingHeight,
  hash01,
  openRing,
  pointInPolygon,
  shade,
  signedArea,
  type Pt,
} from "./diorama/geometry";
import { planApronPaint, planStandSlab, type ApronPaint, type PaintSegment } from "./diorama/apron-markings";
import type { CalloutTarget } from "./diorama/callout";
import {
  AIRFRAME,
  bridgeRingCenterline,
  groundFootprintClear,
  GroundTrafficVisibilityCache,
  standFootprints,
  boxRing,
  drawPrism,
  mixHex,
  nearestOnPolys,
  planRoofCells,
  planStands,
  retractedBridge,
  type GateInput,
  type RoofCell,
  compassToWorldRad,
} from "./diorama/airfield";
import type { LabelCandidate } from "./vessel-sprites";
import type { GeoBBox, LandmarkDef, OsmPolygon } from "../types/diorama";

export interface AirportRunwayFeature {
  pts: [number, number][];
  closed?: boolean;
  ref?: string;
  width?: number;
}

export interface AirportTaxiwayFeature {
  pts: [number, number][];
  ref?: string;
}

export interface AirportGateFeature {
  pt: [number, number];
  ref?: string;
  /** Tagged gate direction in degrees (the way the gate faces), when OSM carries one. */
  direction?: number;
}

export interface AirportRemoteStandFeature {
  pt: [number, number];
  ref: string;
  /** Nose-in compass heading in degrees (0 = north, clockwise), derived from OSM parking_position. */
  headingDeg: number;
  kind?: "cargo" | "remote";
}


export interface AirportMapData {
  scene: string;
  domain: "aviation";
  /** Runway refs whose north/start end is departure-only (no approach-lighting row there). */
  departureOnlyNorthRunways?: string[];
  /** Runway refs whose far/end point is departure-only (no approach-lighting row there). */
  departureOnlySouthRunways?: string[];
  liveryProfile?: AirportLiveryProfile;
  tower?: { lon: number; lat: number; height?: number };
  bbox: GeoBBox;
  attribution: string;
  landmarks: LandmarkDef[];
  layers: {
    coastlines?: OsmPolygon[];
    water?: OsmPolygon[];
    runways: AirportRunwayFeature[];
    taxiways: AirportTaxiwayFeature[];
    aprons: OsmPolygon[];
    jetBridges?: OsmPolygon[];
    roads: Array<OsmPolygon & { tunnel?: boolean; layer?: string }>;
    parking?: OsmPolygon[];
    parks: OsmPolygon[];
    buildings: OsmPolygon[];
    gates: AirportGateFeature[];
    /** Real OSM aeroway=parking_position remote & cargo apron stands (no boarding bridges). */
    remoteStands?: AirportRemoteStandFeature[];
  };
}

type PrismColors = { top: string; sideLit: string; sideDark: string };

/** A photo-derived Blender landmark that replaces the generic airfield tower. Evidence: docs/fidelity/. */
export interface AirportTowerModel {
  /** `public/models/<model>.ldm`, built by tools/models/landmarks.py. */
  model: string;
  /** Overall height of the baked mesh in metres. */
  height: number;
  /** Callout detail line [en, ko]. */
  detail: readonly [string, string];
  /** Width of the sun shadow drawn on the static ground layer (metres). */
  shadowWidth: number;
  nightColors?: Readonly<Record<string, string>>;
  /** Glass glows from a lit interior at night (Jewel's dome), instead of going dark. */
  lit?: boolean;
  /** Name of the mapped building this model draws. Its footprint still casts the ground shadow,
   * blocks stands and answers picks; only the extruded block is replaced. */
  replaces?: string;
  /** Height of the glazed cab (m): at night it glows and a red obstruction lamp marks the top. */
  cabZ?: number;
  /** Radius (m) of the warm glow the lit building throws on the ground at night. */
  nightHalo?: number;
  /** Ground radius (m) kept clear of parked aircraft, when the model's base reaches past the shaft
   * (Heathrow's cable anchors, Haneda's podium). Defaults to 0.6 x shadowWidth, at least 9 m. */
  clearance?: number;
  /** Plan semi-axes (m): other labels are moved off the model's screen box. */
  footprint?: readonly [number, number];
  /** Low-detail stand-in while the model loads or without WebGL: [width, depth, z0, z1] boxes. */
  fallback: ReadonlyArray<{ box: readonly [number, number, number, number]; colors: PrismColors }>;
}

/** A further baked tower placed by coordinates (e.g. an apron tower). */
export interface AirportExtraTower extends AirportTowerModel {
  /** Landmark id carrying its label, and the fallback title. */
  id: string;
  title: readonly [string, string];
  lon: number;
  lat: number;
}

/**
 * Airport landmark table: which scenes replace the generic tower with a baked model, and which
 * extra towers they show. Scenes not listed keep the generic shaft, cab and rotating beacon.
 */
export const AIRPORT_TOWERS: Readonly<Record<string, { main: AirportTowerModel; extra?: readonly AirportExtraTower[] }>> = {
  "istanbul-airport": {
    // OSM way 572703385 (height=90) and iGA press release: 90m, 17 floors, Pininfarina + AECOM tulip.
    // Petal count, widths and twist are photo estimates. docs/fidelity/istanbul-airport.md
    main: {
      model: "landmark-ist-tower", height: 90, shadowWidth: 15,
      detail: ["90m · Tulip tower, GFRC petals (Pininfarina + AECOM)", "90m · 튤립 관제탑, GFRC 꽃잎 외장 (피닌파리나 + AECOM)"],
      nightColors: { glass: "#4f86b8" },
      fallback: [
        { box: [6, 6, 0, 30], colors: { top: "#eeede9", sideLit: "#eeede9", sideDark: "#c9c7c2" } },
        { box: [17, 17, 30, 72], colors: { top: "#f7f6f3", sideLit: "#f7f6f3", sideDark: "#cfcdc8" } },
        { box: [13.4, 13.4, 72, 87], colors: { top: "#f4f3f0", sideLit: "#2d4866", sideDark: "#233a52" } },
      ],
    },
  },
  "singapore-changi": {
    main: {
      model: "landmark-changi-tower", height: 78, shadowWidth: 12, cabZ: 74,
      detail: ["~78m AGL (OSM way 173010406) · Official 81m is AMSL", "지상고 약78m(OSM way 173010406) · 공식81m는 해발고도"],
      fallback: [
        { box: [7.6, 7.6, 0, 64], colors: { top: "#d5bda3", sideLit: "#d5bda3", sideDark: "#ac9a88" } },
        { box: [22, 22, 64, 78], colors: { top: "#c7c9be", sideLit: "#334f50", sideDark: "#2a4243" } },
      ],
    },
    extra: [
      {
        // OSM way 744520551 (height=37, roof:shape=dome, roof:height=27, glass) + Wikipedia 200 x 150 m
        // toroidal roof and off-centre oculus over the Rain Vortex (OSM way 720156415). tools/models/changi.py
        id: "sin-jewel",
        title: ["Jewel Changi", "주얼 창이"],
        lon: 103.989747,
        lat: 1.360219,
        model: "landmark-changi-jewel",
        height: 37,
        detail: ["37m (OSM) · Toroidal glass dome 200×150m, Rain Vortex oculus", "37m (OSM) · 200×150m 유리 토러스 돔, 레인 보텍스 오큘러스"],
        shadowWidth: 0,
        lit: true,
        replaces: "Jewel Changi Airport",
        nightHalo: 125,
        footprint: [100, 75],
        fallback: [
          { box: [150, 110, 0, 10], colors: { top: "#8fa3ad", sideLit: "#516272", sideDark: "#3e4c59" } },
          { box: [120, 86, 10, 37], colors: { top: "#9fb2bb", sideLit: "#5b6d7c", sideDark: "#46566a" } },
        ],
      },
    ],
  },
  "sao-paulo-gru": {
    // OSM node 2591652102 / 6x6 m way 777586119 between T2 and T3. No published height:
    // ~48m to the radome top is a photo-scale estimate (43-56m). docs/fidelity/sao-paulo-gru.md
    main: {
      model: "landmark-gru-tower",
      height: 48,
      detail: ["~48m (photo estimate) · Concrete shaft, faceted cab, radome", "약 48m (사진 추정) · 콘크리트 기둥, 다각형 관제실, 레이돔"],
      shadowWidth: 7,
      // Staffed cab glazing 38-42 m: warm glow and the shared red obstruction lamp at night.
      lit: true,
      cabZ: 40,
      fallback: [
        { box: [6, 6, 0, 35], colors: { top: "#d4cec2", sideLit: "#c9c3b7", sideDark: "#a8a296" } },
        { box: [13.5, 12.5, 35, 38], colors: { top: "#cac4b8", sideLit: "#cac4b8", sideDark: "#7a756d" } },
        { box: [12.4, 11.4, 38, 42], colors: { top: "#b5b0a6", sideLit: "#1e2a2e", sideDark: "#161f22" } },
        { box: [13.9, 12.9, 42, 43], colors: { top: "#d2cdc3", sideLit: "#d2cdc3", sideDark: "#a29d93" } },
        { box: [5.4, 5.4, 43.4, 48], colors: { top: "#f1eee6", sideLit: "#f1eee6", sideDark: "#cfc8b6" } },
      ],
    },
  },
  "paris-cdg": {
    // Tour Sud, OSM way 52667314 (10.9 x 10.5 m). 75 m: French Wikipedia ("La tour sud, haute de 75 m");
    // OSM height=80 is unsourced, the photo scale gives ~72 m to the saucer. tools/models/cdg.py,
    // docs/fidelity/paris-cdg.md
    // Staffed cab: warm glass and the shared red obstruction lamp at night (preview review: tower lost at night).
    main: {
      model: "landmark-cdg-tower", height: 75, shadowWidth: 11, lit: true, cabZ: 60,
      detail: ["75m · Glass shaft, tulip cab, 22m saucer (photo-derived)", "75m · 유리 기둥, 튤립형 관제실, 22m 원반 지붕 (사진 기반 근사)"],
      fallback: [
        { box: [10.9, 10.9, 0, 55], colors: { top: "#9fb0aa", sideLit: "#8c9d97", sideDark: "#6f7f7a" } },
        { box: [12, 12, 55, 65.7], colors: { top: "#9daba6", sideLit: "#33504a", sideDark: "#28403b" } },
        { box: [22, 22, 68.8, 71], colors: { top: "#e8e5de", sideLit: "#e8e5de", sideDark: "#bfb9ad" } },
      ],
    },
  },
  "frankfurt-airport": {
    // DFS tower (2009-2011), OSM way 643536706 (height=70) on base building way 129836215. 70 m: German
    // Wikipedia. Raw shaft, blue DFS banner, open stair, "container" technical floor on a V strut, glazed
    // pavilion and round cab. tools/models/fra.py, docs/fidelity/frankfurt-airport.md
    main: {
      model: "landmark-fra-tower", height: 70, shadowWidth: 7, lit: true, cabZ: 65.5,
      detail: ["70m · Concrete shaft, DFS banner, container technical floor", "70m · 콘크리트 기둥, DFS 현수막, 컨테이너형 기계층"],
      fallback: [
        { box: [6, 6, 0, 51.5], colors: { top: "#c9c7c1", sideLit: "#c9c7c1", sideDark: "#a3a19b" } },
        { box: [28.5, 12, 51.5, 57.8], colors: { top: "#e4e7ea", sideLit: "#e4e7ea", sideDark: "#b9bdc1" } },
        { box: [14, 14, 63.5, 70], colors: { top: "#bfc3c6", sideLit: "#30363b", sideDark: "#262b2f" } },
      ],
    },
  },
  "new-york-jfk": {
    // OSM node 5561856349 (operator FAA, height=98.45). 320 ft (98 m): English Wikipedia. Pei Cobb Freed,
    // 1994: square shaft, glazed mid cab and three-tier hull, solid box arm, octagonal cab, radome.
    // tools/models/jfk.py, docs/fidelity/new-york-jfk.md
    main: {
      model: "landmark-jfk-tower", height: 98, shadowWidth: 13, lit: true, cabZ: 92,
      detail: ["98m (320ft) · Pei Cobb Freed, glazed hull and box arm", "98m (320ft) · 페이 코브 프리드 설계, 유리 선체형 층과 상자형 팔"],
      fallback: [
        { box: [13, 13, 0, 89.5], colors: { top: "#d4d2cb", sideLit: "#d4d2cb", sideDark: "#aeaca5" } },
        { box: [34, 22, 73.5, 86], colors: { top: "#e4e4e0", sideLit: "#2a3644", sideDark: "#222c38" } },
        { box: [12, 12, 89.5, 95.1], colors: { top: "#c9c9c5", sideLit: "#2a3644", sideDark: "#222c38" } },
      ],
    },
  },
  "london-heathrow": {
    // OSM node 12886892988, 87 m (285 ft) NATS tower, 2007. Three cable pairs to ground anchors
    // 25-34 m out (satellite). docs/fidelity/airport-towers-dxb-lhr-hnd.md
    main: {
      model: "landmark-lhr-tower",
      height: 87,
      detail: ["87m · Cable-stayed white shaft, red drum, teal cab (photo-derived)", "87m · 케이블로 지지한 흰 기둥, 붉은 드럼, 청록 관제실 (사진 기반 근사)"],
      shadowWidth: 8,
      clearance: 37,
      lit: true,
      cabZ: 79,
      fallback: [
        { box: [38, 36, 0, 15], colors: { top: "#9da3a8", sideLit: "#3e9c8c", sideDark: "#2f776b" } },
        { box: [5, 5, 15, 65.5], colors: { top: "#e8eaec", sideLit: "#e8eaec", sideDark: "#c2c6c9" } },
        { box: [9, 9, 65.5, 70.2], colors: { top: "#e04a2f", sideLit: "#e04a2f", sideDark: "#b03a24" } },
        { box: [15.5, 15.5, 70.2, 73.5], colors: { top: "#7d848b", sideLit: "#7d848b", sideDark: "#62686e" } },
        { box: [15, 15, 73.5, 85], colors: { top: "#9da3a8", sideLit: "#24504e", sideDark: "#1c3e3c" } },
      ],
    },
  },
  "tokyo-haneda": {
    // OSM way 319515856 (13.4 m shaft), 115.7 m per MLIT. Podium 38 x 24 m (satellite).
    // docs/fidelity/airport-towers-dxb-lhr-hnd.md
    main: {
      model: "landmark-hnd-tower",
      height: 115.7,
      detail: ["115.7m (MLIT) · White cylinder, stepped three-ring head, dark cab", "115.7m (국토교통성) · 흰 원통, 3단 계단형 머리, 짙은 관제실"],
      shadowWidth: 16,
      clearance: 27,
      lit: true,
      cabZ: 106,
      fallback: [
        { box: [38, 26, 0, 12], colors: { top: "#d7d8d9", sideLit: "#e4e5e6", sideDark: "#bfc1c3" } },
        { box: [16, 16, 12, 83.5], colors: { top: "#e4e6e8", sideLit: "#e4e6e8", sideDark: "#bec2c6" } },
        { box: [27, 27, 83.5, 99.8], colors: { top: "#eef0f1", sideLit: "#eef0f1", sideDark: "#c9ccce" } },
        { box: [18, 18, 99.8, 108.5], colors: { top: "#eef0f1", sideLit: "#1e282c", sideDark: "#161e21" } },
        { box: [21, 21, 108.5, 111.7], colors: { top: "#eef0f1", sideLit: "#eef0f1", sideDark: "#c9ccce" } },
      ],
    },
  },
  "dubai-airport": {
    // OSM node 4481230343 on the Concourse B-C connector, 87 m (Wikipedia, Bechtel) taken to the
    // mast tip. docs/fidelity/airport-towers-dxb-lhr-hnd.md
    main: {
      model: "landmark-dxb-tower",
      height: 87,
      detail: ["87m · Navy shaft in a cage of four silver ribs, two-level cab (photo-derived)", "87m · 은색 갈비대 4개 속 남색 기둥, 2단 관제실 (사진 기반 근사)"],
      shadowWidth: 20,
      clearance: 16,
      lit: true,
      cabZ: 70.5,
      // Night slots. The tower had `lit: true` but no `nightColors`, so at night the gold lattice and
      // the cab glazing fell back to their day values and the shaft read as an unlit navy column -
      // the gap list's "밤 기둥 조명 없음". The gold wrap is the tower's identifying feature since
      // ~2022, so it keeps a warm luminous value, and the two cab glass slots stay cool and bright
      // like the other airport towers' lit cabs.
      // Night values are BRIGHTER than the day slot, not darker. The first attempt used a dim
      // #8a6f2e and the review measured it worse than production (6 -> 5): "the pr night slots only
      // darken the lattice so it fades into the dark tower core, while prod's lighter lattice stands
      // out better". A lit architectural wrap at night is emissive against a dark shaft, so gold goes
      // up to #d9b964 and the ribs stay silver-grey enough to separate from the shaft.
      nightColors: { gold: "#d9b964", rib: "#8a9099", glass: "#4f86b8", glass2: "#6fb0c0", deck: "#a6abae" },
      fallback: [
        { box: [30, 27, 0, 9.6], colors: { top: "#e2e4e4", sideLit: "#2c6e86", sideDark: "#22566a" } },
        { box: [11.4, 11.4, 9.6, 61], colors: { top: "#24325a", sideLit: "#24325a", sideDark: "#1b2645" } },
        { box: [15, 15, 61, 72.6], colors: { top: "#e6e8e8", sideLit: "#2f4a48", sideDark: "#243a38" } },
        { box: [16.2, 16.2, 72.6, 75.5], colors: { top: "#d0d3d5", sideLit: "#d0d3d5", sideDark: "#a8abad" } },
      ],
    },
  },
  "san-francisco-airport": {
    main: {
      model: "landmark-sfo-tower",
      height: 67.36,
      detail: ["67m · Aluminium shell / blue glass waterfall (photo-derived)", "67m · 알루미늄 외피 / 파란 유리 띠 (사진 기반 근사)"],
      shadowWidth: 16.8,
      nightColors: { waterfall: "#4f9cdc" },
      fallback: [
        { box: [11, 10, 0, 60], colors: { top: "#e1e4e7", sideLit: "#ccd0d6", sideDark: "#b5bbc3" } },
        { box: [14, 12, 60, 65], colors: { top: "#dfe2e5", sideLit: "#2e5753", sideDark: "#254842" } },
      ],
    },
  },
  "incheon-airport": {
    // Main tower: OSM node 3955261484, 100.4 m (Incheon Airport official blog). docs/fidelity/incheon-airport.md
    main: {
      model: "landmark-icn-tower",
      height: 100.4,
      detail: ["100.4m · Pale shaft, glazed cab, radome (photo-derived)", "100.4m · 흰 기둥, 유리 관제실, 레이돔 (사진 기반 근사)"],
      shadowWidth: 11,
      fallback: [
        { box: [9, 9, 0, 66], colors: { top: "#dfe1de", sideLit: "#d6d8d4", sideDark: "#b9bcb8" } },
        { box: [12.4, 12.4, 66, 82.5], colors: { top: "#eef0ee", sideLit: "#3a5559", sideDark: "#2e474c" } },
        { box: [15.4, 15.4, 82.5, 91], colors: { top: "#eef0ee", sideLit: "#3a5559", sideDark: "#2e474c" } },
        { box: [18.6, 18.6, 91, 92], colors: { top: "#eef0ee", sideLit: "#eef0ee", sideDark: "#c9ccca" } },
      ],
    },
    extra: [
      {
        // OSM node 14418350840 ("계류장 관제탑"). Height is a satellite-shadow estimate, not published.
        id: "icn-apron-tower",
        title: ["Concourse Apron Tower", "탑승동 계류장 관제탑"],
        lon: 126.4446284,
        lat: 37.4564881,
        model: "landmark-icn-apron-tower",
        height: 62,
        detail: ["~62m (shadow estimate) · Round glazed cab, radome", "약 62m (그림자 추정) · 원형 유리 관제실, 레이돔"],
        shadowWidth: 6,
        fallback: [
          { box: [5, 5, 0, 44], colors: { top: "#dfe2e2", sideLit: "#d4d8d8", sideDark: "#b7bbbb" } },
          { box: [10.5, 10.5, 44, 50], colors: { top: "#eef0ee", sideLit: "#3a5559", sideDark: "#2e474c" } },
          { box: [14.8, 14.8, 50, 55.8], colors: { top: "#eef0ee", sideLit: "#3a5559", sideDark: "#2e474c" } },
        ],
      },
    ],
  },
};

function segmentsCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const o = (p: Pt, q: Pt, r: Pt) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}

/**
 * Draw depth for a slender tower standing among extruded footprints. Footprints sort by
 * centroid, so a long pier whose centroid lies nearer the viewer than the tower base was
 * painted over the whole tower (GRU: tower beside the T2–T3 connector). A footprint the tower
 * stands in, or one a ray from its base away from the viewer crosses, is behind the tower, so
 * the tower is drawn after it. Footprints in front keep their usual order.
 */
export function slenderDrawDepth(
  x: number,
  y: number,
  rings: ReadonlyArray<{ pts: readonly Pt[]; depth: number }>,
  view: { vx: number; vy: number },
  baseDepth: number,
  reach: number
): number {
  const back: Pt = [x - view.vx * reach, y - view.vy * reach];
  let depth = baseDepth;
  for (const r of rings) {
    if (r.pts.length < 3 || r.depth + 1e-3 <= depth) continue;
    const crosses = r.pts.some((p, i) => segmentsCross([x, y], back, p, r.pts[(i + 1) % r.pts.length]));
    if (crosses || pointInPolygon(x, y, r.pts as Pt[])) depth = r.depth + 1e-3;
  }
  return depth;
}

/** Only control towers are lifted to tower height: hotels and offices named "... Tower" are not. */
export function isControlTowerBuilding(kind: string, name: string): boolean {
  return kind === "tower" || /control tower|\batc\b|관제탑/i.test(name);
}

interface ProjectedRunway {
  pts: Pt[];
  ref: string;
  endLabelA: string;
  endLabelB: string;
  widthM: number;
  start: Pt;
  end: Pt;
  angRad: number;
  lengthM: number;
}

interface ExtrudedAirportBuilding {
  pts: Pt[];
  cx: number;
  cy: number;
  height: number;
  kind: string;
  name: string;
  seed: number;
  isTerminal: boolean;
  isTower: boolean;
  /** Passenger terminal: glazed walls and a detailed roof. */
  glass: boolean;
  /**
   * Named as a cargo building (cargo / cargas / teca). It keeps the airport building style -
   * `glass` stays true so roof cells, wall tones and sub-zoom detail remain - but it takes the plain
   * roof and wall tones instead of the passenger glazing, because a freight shed has truck dock doors
   * and a metal roof. Removing it from `glass` instead was measured worse: #383 took the cargo area
   * 6.5 -> 4.5 ("the sheds lost their roof material, the rooftop units and skylight grids").
   */
  isCargo: boolean;
  roofCells: RoofCell[];
  /** Drawn by a baked landmark model (AirportTowerModel.replaces): no extruded block. */
  replaced?: boolean;
}

interface ParkedGateStand {
  gateRef?: string;
  aircraft?: GateboardAircraft;
  /** Occupied by the decorative plan rather than by a gateboard leg (never drawn in live parking). */
  decorative: boolean;
  x: number;
  y: number;
  headingRad: number;
  livery: AirlineLivery;
  tailColor: string;
  fuselageColor: string;
  heavy: boolean;
  occupied: boolean;
}

interface GseLoop {
  pts: Pt[];
  phase: number;
  speed: number;
  color: string;
}

interface ProjectedLandmark extends LandmarkDef {
  x: number;
  y: number;
}

/** Shortest distance between segments ab and cd (0 when they cross). */
function segmentGap(a: Pt, b: Pt, c: Pt, d: Pt): number {
  const cross = (o: Pt, p: Pt, q: Pt): number => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  const d1 = cross(c, d, a), d2 = cross(c, d, b), d3 = cross(a, b, c), d4 = cross(a, b, d);
  if (((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0))) return 0;
  const toSeg = (p: Pt, u: Pt, v: Pt): number => {
    const dx = v[0] - u[0], dy = v[1] - u[1];
    const t = Math.max(0, Math.min(1, ((p[0] - u[0]) * dx + (p[1] - u[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(p[0] - u[0] - t * dx, p[1] - u[1] - t * dy);
  };
  return Math.min(toSeg(a, c, d), toSeg(b, c, d), toSeg(c, a, b), toSeg(d, a, b));
}

/** Boarding bridge tube: underside and top heights above the apron (meters). */
const BRIDGE_Z0 = 4.2;
const BRIDGE_Z1 = 7.2;

/**
 * High-Craft 2.5D Airfield Diorama Renderer (Incheon, San Francisco & global Aviation scenes).
 * Renders multipolygon terminal halls with roof rib detailing & glass night glow,
 * elevated jet bridges, signature control tower with rotating green/white airport beacon,
 * parallel/crosswind runways with painted runway numbers, piano-key thresholds, PAPI 4-lamp lights,
 * sequenced ALS approach strobes, docked turnaround aircraft, and animated apron GSE vehicles.
 */
export class AirportMapLayer {
  private readonly sceneId: string;
  private readonly liveryProfile: AirportLiveryProfile;
  /** Water areas; `holes` are islands inside a coastline bay (JFK's Jamaica Bay marshes). */
  private readonly water: Array<{ pts: Pt[]; holes: Pt[][] }>;
  private readonly runways: ProjectedRunway[];
  /**
   * Runway refs whose NORTH/START end is departure-only, so no approach-lighting barrette row is drawn
   * there (Frankfurt's 18). Kept as scene data rather than inferred, because nothing in the OSM panel
   * says which end of a runway takes landings.
   */
  private readonly departureOnlyNorthRunways: readonly string[];
  private readonly departureOnlySouthRunways: readonly string[];
  private readonly taxiways: Pt[][];
  private readonly aprons: Pt[][];
  private readonly jetBridges: { pts: Pt[]; closed: boolean }[];
  private readonly roads: Pt[][];
  private readonly parking: Pt[][];
  private readonly parks: Pt[][];
  /** Woodland / scrub canopy (OSM natural=wood|scrub): darker than mown airfield grass. */
  private readonly woods: Pt[][];
  private readonly buildings: ExtrudedAirportBuilding[];
  private readonly gates: GateInput[];
  private readonly remoteStands: Array<{ x: number; y: number; ref: string; headingRad: number; kind: "cargo" | "remote" }>;
  private gateboard: Gateboard | null = null;
  /**
   * Which stands may hold an airframe. "merged" (replay, and the default for a
   * plain map) keeps the decorative plan and lets a board override single gates.
   * "board" is live: only airframes the cached FlightAware board actually lists
   * are parked, and every other stand stays empty, so no invented airframe is
   * ever drawn next to live data.
   */
  private parkingAuthority: "merged" | "board" = "merged";
  gateboardKey = parkingCacheKey("merged", null);
  private parkedStands: ParkedGateStand[];
  private groundOccupied: Pt[][];
  private readonly groundObstacles: Pt[][];
  private readonly groundVisibility = new GroundTrafficVisibilityCache();
  /** Visible live ADS-B ground aircraft footprints from the current frame (take priority over decorative stands). */
  private liveGroundPoints: Array<{ x: number; y: number; r: number }> = [];
  /** Every stand, occupied or not (ground markings are painted for all of them). */
  private readonly stands: ParkedGateStand[] = [];
  // Baked relief overlay (scripts/bake_terrain.py). Airfields had no terrain pass at all before: GRU
  // sat on flat beige to the frame edge where the Cantareira ridge belongs (2026-12-07 review). The
  // overlay was only ever drawn by the maritime MapLayer, so airports never received one.
  private projectionRef: LocalProjection | null = null;
  private terrainImage: HTMLImageElement | null = null;
  /** Scratch canvas carrying the baked overlay's alpha, so transparent pixels do not multiply. */
  private terrainScratch: HTMLCanvasElement | null = null;
  private terrainSettled = true;
  private terrainMarginM = 0;
  /** Boarding bridges to draw as raised tubes: mapped ones plus derived links. */
  private readonly bridgeLines: Pt[][] = [];
  /** Bridge lines whose first span is a fixed link: it enters the wall through a doorway, with no rotunda there. */
  private readonly fixedLinkLines = new Set<readonly Pt[]>();
  /** Per bridge: the building it leaves and the outward direction there (decides what it is painted over). */
  private bridgeAnchors: Array<{ b: number; ox: number; oy: number }> | null = null;
  /** Pure, bounded apron geometry planned once, reused by the static render cache. */
  private standPaint: ApronPaint[];
  /** Concrete actually laid under each stand: extended to the taxilane so lead-in paint stays on pavement. */
  private standSlabs: Pt[][];
  private readonly gseLoops: GseLoop[];
  private readonly towerPos: Pt;
  private readonly towerHeight: number;
  /** Baked model replacing the generic tower (airport landmark table), or null. */
  private readonly towerModel: AirportTowerModel | null;
  private readonly extraTowers: Array<AirportExtraTower & { x: number; y: number }>;
  private readonly landmarks: ProjectedLandmark[];

  constructor(data: AirportMapData, projection: LocalProjection, terrainUrl?: string, terrainMarginM?: number) {
    this.projectionRef = projection;
    this.terrainMarginM = terrainMarginM ?? 0;
    this.sceneId = data.scene;
    this.liveryProfile = SCENE_LIVERY_PROFILES[data.scene] ?? data.liveryProfile ?? "global";
    const toWorld = (pts: [number, number][]): Pt[] =>
      pts.map(([lon, lat]) => {
        const p = projection.lonLatToWorld(lon, lat);
        return [p.x, p.y];
      });

    this.water = (data.layers.water ?? [])
      .filter((w) => w.pts && w.pts.length >= 4)
      .map((w) => ({ pts: toWorld(w.pts), holes: (w.holes ?? []).filter((h) => h.length >= 4).map((h) => toWorld(h)) }));

    this.departureOnlyNorthRunways = (data.departureOnlyNorthRunways ?? []) as readonly string[];
    this.departureOnlySouthRunways = (data.departureOnlySouthRunways ?? []) as readonly string[];
    this.runways = (data.layers.runways ?? [])
      .filter((r) => r.pts && r.pts.length >= 2)
      .map((r) => {
        const pts = toWorld(r.pts);
        const start = pts[0];
        const end = pts[pts.length - 1];
        const dx = end[0] - start[0];
        const dy = end[1] - start[1];
        const ref = r.ref ?? "";
        const [aLbl, bLbl] = this.resolveRunwayEndLabels(ref, dx, dy);
        return {
          pts,
          ref,
          endLabelA: aLbl,
          endLabelB: bLbl,
          widthM: Math.max(48, Math.min(68, r.width ?? 60)),
          start,
          end,
          angRad: Math.atan2(dy, dx),
          lengthM: Math.hypot(dx, dy),
        };
      });

    this.aprons = (data.layers.aprons ?? [])
      .filter((a) => a.pts && a.pts.length >= 4)
      .map((a) => toWorld(a.pts));

    // Istanbul maps 832 apron taxilanes but only 26 apron polygons (3.39 km2 of pavement across a
    // 7.98 x 5.40 km field), so 820 taxiways start on bare ground. Painted at full strength they read
    // as yellow lines and ladder marks running off the field (2026-07 review). A taxiway with no
    // pavement under it and no runway within 260 m is not a route a reader can follow, so it is
    // dropped here rather than drawn as floating linework.
    const runwaySegments = (data.layers.runways ?? []).map((r) => {
      const a = toWorld([r.pts[0]] as [number, number][])[0];
      const b = toWorld([r.pts[r.pts.length - 1]] as [number, number][])[0];
      return [a, b] as const;
    });
    const onApron = (pts: Pt[]): boolean =>
      pts.some((q) => this.aprons.some((a) => pointInPolygon(q[0], q[1], a)));
    const nearRunway = (pts: Pt[]): boolean =>
      runwaySegments.some(([a, b]) =>
        pts.some((q) => {
          const dx = b[0] - a[0];
          const dy = b[1] - a[1];
          const den = dx * dx + dy * dy || 1;
          const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / den));
          return Math.hypot(q[0] - (a[0] + t * dx), q[1] - (a[1] + t * dy)) < 260;
        })
      );
    this.taxiways = (data.layers.taxiways ?? [])
      .filter((t) => t.pts && t.pts.length >= 2)
      .map((t) => toWorld(t.pts))
      .filter((pts) => onApron(pts) || nearRunway(pts));

    this.jetBridges = (data.layers.jetBridges ?? [])
      .filter((j) => j.pts && j.pts.length >= 2)
      .map((j) => ({ pts: toWorld(j.pts), closed: Boolean(j.closed) }));

    // Tunnel roads are dropped: they run under the airfield in reality, and drawing them at ground
    // level put the Tokyo Expressway and two trunk roads straight across Haneda's Runway B and Runway
    // 04/22 (2026-07 review). A buried run has nothing to show at this camera.
    // A surface road must not stop in open water. Seven Haneda roads end their last vertex inside the
    // Tama River or Tokyo Bay, and the render draws the line right up to that vertex: the review saw
    // "a white road line starts at the Haneda shore and runs southwest to a dead end in the middle of
    // the Tama River" (tokyo-haneda review). Trim a run back to the last vertex that is still on land,
    // and drop it when fewer than two vertices survive, so the road ends at the shore instead of in
    // the water.
    const waterRings = this.water.map((w) => ({ ring: w.pts, holes: w.holes }));
    const inWater = (q: Pt): boolean =>
      waterRings.some((w) => {
        if (!pointInPolygon(q[0], q[1], w.ring)) return false;
        return !w.holes.some((h) => pointInPolygon(q[0], q[1], h));
      });
    const trimToLand = (pts: Pt[]): Pt[] => {
      let a = 0;
      let b = pts.length - 1;
      while (a <= b && inWater(pts[a])) a++;
      while (b >= a && inWater(pts[b])) b--;
      return pts.slice(a, b + 1);
    };
    this.roads = (data.layers.roads ?? [])
      .filter((r) => r.pts && r.pts.length >= 2 && !r.tunnel)
      .map((r) => trimToLand(toWorld(r.pts)))
      .filter((pts) => pts.length >= 2);

    this.parking = (data.layers.parking ?? [])
      .filter((p) => p.pts && p.pts.length >= 4)
      .map((p) => toWorld(p.pts));

    // Woodland canopy. `wood` and `scrub` come from natural=, and `forest` from landuse=forest, which the
    // fetch script stores under the same `kind` field. Accepting only the natural= pair left every
    // landuse=forest polygon as bare grass: Frankfurt ships 30 forest polygons and drew none, which the
    // operating review scored as *"No forest. The airport should be surrounded by forest ... the biggest
    // single miss on realism"* (terrain and forest 2/10, 2026-12-10).
    const isWood = (k?: string) => k === "wood" || k === "scrub" || k === "forest";
    this.parks = (data.layers.parks ?? [])
      .filter((p) => p.pts && p.pts.length >= 4 && !isWood(p.kind))
      .map((p) => toWorld(p.pts));
    this.woods = (data.layers.parks ?? [])
      .filter((p) => p.pts && p.pts.length >= 4 && isWood(p.kind))
      .map((p) => toWorld(p.pts));

    this.buildings = (data.layers.buildings ?? [])
      .filter((b) => b.pts && b.pts.length >= 4)
      .map((b) => {
        const ring = openRing(toWorld(b.pts));
        const area = Math.abs(signedArea(ring));
        const [cx, cy] = centroid(ring);
        const kind = (b.kind ?? "yes").toLowerCase();
        const name = b.name ?? "";
        const isTower = isControlTowerBuilding(kind, name);
        // A cargo shed is not a passenger terminal. `Terminal de Cargas` and `TECA III` carry
        // kind=terminal with no height or levels, so the name/kind test gave them the 28 m passenger
        // floor and the review of GRU measured that as "화물터미널이 여객 터미널처럼 보임" (the cargo
        // terminal looks like a passenger terminal). The glass test below already excludes anything
        // named cargo; the height test has to exclude it too, or a low freight shed stands as tall as
        // a check-in hall.
        const lnameLower = name.toLowerCase();
        const isCargo = lnameLower.includes("cargo") || lnameLower.includes("cargas") || lnameLower.includes("teca");
        // A big footprint alone is not a passenger terminal. `area > 18000` swept in every large
        // warehouse and freight hall, and the 28 m floor below then lifted them to check-in-hall height:
        // the 2026-12-11 Dubai review noticed the white-roofed building north of the runways
        // (x 975-1065, y 330-350) losing 2 px of roof when the floor was removed, i.e. it had been
        // standing as a terminal. A terminal is now decided by kind or name, and an unnamed body needs
        // both a large footprint and a mapped `transportation`/`terminal` kind.
        // A name is not enough on its own. "Terminal 3 Parkhaus" (parking), "Premier Inn ... Terminal 5"
        // (hotel), "Millbrae Intermodal Terminal" and "Grand Central Terminal" (train_station) and the
        // cargo halls all contain the word, and each was being lifted to the 28 m passenger floor: the
        // SFO review saw a non-airport building south of the field standing at terminal height. Kinds
        // that describe a different function win over the name.
        const otherFunction = new Set([
          "parking",
          "hotel",
          "train_station",
          "bus_station",
          "warehouse",
          "industrial",
          "roof",
          "carport",
          "hangar",
          "office",
          "commercial",
          "public",
        ]);
        const isTerminal =
          !isCargo &&
          (kind === "terminal" ||
            kind === "transportation" ||
            (!otherFunction.has(kind) &&
              (lnameLower.includes("terminal") || lnameLower.includes("concourse"))));
        const baseH = estimateBuildingHeight(
          { height: b.height, levels: b.levels, kind },
          area,
          cx,
          cy
        );
        const height = isTower
          ? Math.max(baseH, 98)
          : isTerminal
            ? Math.max(baseH, 28)
            : baseH;
        const lname = name.toLowerCase();
        const glass =
          !isTower &&
          !["parking", "hangar", "train_station", "roof", "carport", "warehouse", "industrial"].includes(kind) &&
          (kind === "terminal" ||
            lname.includes("terminal") ||
            lname.includes("concourse") ||
            lname.includes("boarding area")) &&
          !lname.includes("cargo");
        const seed = hash01(cx, cy);
        return {
          pts: ring,
          cx,
          cy,
          height,
          kind,
          name,
          seed,
          isTerminal,
          isTower,
          glass,
          isCargo,
          roofCells: glass && area >= 1500 ? planRoofCells(ring, seed) : [],
        };
      })
      .map((b) => {
        // Piers are two or three storeys: a tall slab would hide the aircraft parked behind it.
        if (b.glass) b.height = Math.min(24, Math.max(13, b.height * 0.62));
        return b;
      });

    // A tagged gate direction (compass degrees) is the direction the gate
    // faces; the planner uses it as is when present and the pier wall normal
    // otherwise. Stored in world radians.
    this.gates = (data.layers.gates ?? []).map((g) => {
      const p = projection.lonLatToWorld(g.pt[0], g.pt[1]);
      const dir = Number(g.direction);
      const world = Number.isFinite(dir) ? compassToWorldRad(dir) : undefined;
      return { pt: [p.x, p.y] as Pt, dir: world, ref: g.ref };
    });

    this.remoteStands = (data.layers.remoteStands ?? []).map((rs) => {
      const p = projection.lonLatToWorld(rs.pt[0], rs.pt[1]);
      return {
        x: p.x,
        y: p.y,
        ref: rs.ref,
        headingRad: compassToWorldRad(rs.headingDeg),
        kind: rs.kind ?? "remote",
      };
    });

    this.landmarks = (data.landmarks ?? []).map((lm) => {
      const p = projection.lonLatToWorld(lm.lon, lm.lat);
      return { ...lm, x: p.x, y: p.y };
    });

    const towers = AIRPORT_TOWERS[data.scene];
    this.towerModel = towers?.main ?? null;
    this.extraTowers = (towers?.extra ?? []).map((t) => {
      const p = projection.lonLatToWorld(t.lon, t.lat);
      return { ...t, x: p.x, y: p.y };
    });
    const replaced = new Set([this.towerModel, ...this.extraTowers].map((t) => t?.replaces).filter(Boolean));
    for (const b of this.buildings) if (replaced.has(b.name)) b.replaced = true;

    // Resolve signature ATC Control Tower coordinates & height from scene data or station landmark
    const towerLm = this.landmarks.find((l) => l.kind === "station");
    if (data.tower) {
      const tw = projection.lonLatToWorld(data.tower.lon, data.tower.lat);
      this.towerPos = [tw.x, tw.y];
      this.towerHeight = data.tower.height ?? 85;
    } else if (towerLm) {
      this.towerPos = [towerLm.x, towerLm.y];
      this.towerHeight = 100;
    } else {
      const tw = projection.lonLatToWorld(126.4482, 37.4525);
      this.towerPos = [tw.x, tw.y];
      this.towerHeight = 100;
    }

    // Build realistic docked turnaround aircraft spaced cleanly across terminal gates
    this.parkedStands = this.buildParkedStands();
    // Only real board-docked airframes occupy ground space against ADS-B; decorative stands yield to live aircraft.
    this.groundOccupied = this.parkedStands.filter((s) => !s.decorative).flatMap((s) => standFootprints(s));
    // Live ground targets are hidden where their airframe would stand on a control tower or its
    // podium/anchors too (Haneda review: an ADS-B target drawn across the tower podium).
    this.groundObstacles = [...this.buildings.map((b) => b.pts), ...this.towerFootprints()];
    this.standSlabs = this.stands.map((st) => planStandSlab(st, this.taxiways));
    this.standPaint = this.stands.map((stand) =>
      planApronPaint(stand, this.taxiways, this.aprons, this.buildings.map((b) => b.pts)));

    // Animated Apron GSE (Ground Support Equipment) loops around terminal aprons
    this.gseLoops = this.buildGseLoops(projection);
  
    // Relief overlay: loaded once, and the static key waits for it so the ground is baked again with
    // the hills in place instead of polling every frame.
    if (terrainUrl && typeof Image !== "undefined") {
      this.terrainSettled = false;
      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        this.terrainImage = img;
        this.terrainScratch = flattenOverlayAlpha(img);
        this.terrainSettled = true;
      };
      img.onerror = () => {
        this.terrainSettled = true;
      };
      img.src = terrainUrl;
    }
}

  private resolveRunwayEndLabels(ref: string, dx: number, dy: number): [string, string] {
    const parts = ref.split("/").map((s) => s.trim()).filter(Boolean);
    if (parts.length !== 2) return ["", ""];
    // Heading from start -> end in compass degrees (0 = North, 90 = East, 180 = South)
    const compassFromStart = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;
    const numA = parseInt(parts[0], 10) * 10;
    const numB = parseInt(parts[1], 10) * 10;
    const diffA = Math.abs((((compassFromStart - numA) + 540) % 360) - 180);
    const diffB = Math.abs((((compassFromStart - numB) + 540) % 360) - 180);
    return diffA <= diffB ? [parts[0], parts[1]] : [parts[1], parts[0]];
  }

  /** The board the layer is currently parked from (null when none is cached). */
  get currentGateboard(): Gateboard | null {
    return this.gateboard;
  }

  /** Live mode parks from the board only; replay keeps the decorative plan. */
  setLiveParking(live: boolean): void {
    this.setGateboard(this.gateboard, { live });
  }

  /**
   * Replan only when what is drawn changes: the board identity, its source, or
   * the parking authority. A missing board in merged mode restores the exact
   * decorative plan; in live mode it leaves the apron empty.
   */
  setGateboard(board: Gateboard | null | undefined, opts: { live?: boolean } = {}): void {
    const next = board && Array.isArray(board.parked) ? board : null;
    const authority = opts.live ? "board" : "merged";
    const key = parkingCacheKey(authority, next);
    if (key === this.gateboardKey) return;
    this.gateboard = next;
    this.parkingAuthority = authority;
    this.gateboardKey = key;
    this.stands.length = 0;
    this.bridgeLines.length = 0;
    this.fixedLinkLines.clear();
    this.bridgeAnchors = null;
    this.parkedStands = this.buildParkedStands();
    // Only real board-docked airframes occupy ground space against ADS-B; decorative stands yield to live aircraft.
    this.groundOccupied = this.parkedStands.filter((s) => !s.decorative).flatMap((s) => standFootprints(s));
    this.standSlabs = this.stands.map((s) => planStandSlab(s, this.taxiways));
    this.standPaint = this.stands.map((s) => planApronPaint(s, this.taxiways, this.aprons, this.buildings.map((b) => b.pts)));
  }

  private buildParkedStands(): ParkedGateStand[] {
    // Closed rings are real boarding bridges too (Frankfurt maps every
    // jet_bridge footprint closed); their long axis gives the centre line.
    // A ring with no usable long axis is dropped rather than guessed at.
    const open = [
      ...this.jetBridges.filter((j) => !j.closed).map((j) => j.pts),
      ...this.jetBridges.filter((j) => j.closed && j.pts.length >= 3)
        .map((j) => bridgeRingCenterline(j.pts))
        .filter((line) => line.length >= 2),
    ];
    const plans = planStands({
      bridges: open,
      gateHeavy: (ref) => {
        const ac = matchGateAircraft(ref, this.gateboard?.parked ?? []);
        return ac?.aircraftType ? isHeavyAircraft(ac.aircraftType) : undefined;
      },
      gates: this.gates,
      terminals: this.buildings.filter((b) => b.glass).map((b) => b.pts),
      obstacles: [
        ...this.buildings.map((b) => b.pts),
        // Control towers are drawn from the scene's tower table or landmark,
        // never from the building footprints, so no footprint clearance covered
        // them. Frankfurt's DFS tower stands 10 m from a flank stand that the
        // gate-evidenced setback search placed: the airframe overlapped the
        // shaft. A tower is as solid as a building for parking purposes.
        ...this.towerFootprints(),
      ],
    }).filter((p) => !this.footprintOnTaxiway(standFootprints(p)));

    const occupied: ParkedGateStand[] = [];
    const claimed = new Set<GateboardAircraft>();
    const live = this.parkingAuthority === "board";
    for (const p of plans) {
      const match = matchGateAircraft(p.gateRef, this.gateboard?.parked ?? []);
      const aircraft = match && !claimed.has(match) ? match : undefined;
      if (aircraft) { claimed.add(aircraft); p.occupied = true; }
      // Live parking never fills an unmatched stand: an empty gate is evidence,
      // an invented airframe beside live data is not.
      const decorative = !aircraft && !live && p.occupied;
      p.occupied = Boolean(aircraft) || decorative;
      for (const bridge of p.bridges) {
        // An empty stand's apron-drive tunnel is parked retracted, not reaching into the air.
        const line = p.occupied ? bridge : retractedBridge(bridge);
        this.bridgeLines.push(line);
        if (p.source === "linked") this.fixedLinkLines.add(line);
      }
      const r = p.seed;
      const actualLivery = aircraft ? getAirlineLivery(aircraft.ident || aircraft.iata || "", aircraft.operator ?? "") : null;
      const livery: AirlineLivery = actualLivery ? { ...actualLivery, pattern: actualLivery.pattern ?? 0 } : standLivery(this.liveryProfile, r);
      const stand: ParkedGateStand = {
        gateRef: p.gateRef,
        aircraft,
        decorative,
        x: p.x,
        y: p.y,
        headingRad: p.headingRad,
        livery,
        fuselageColor: livery.fuselage,
        tailColor: livery.tail,
        heavy: p.heavy,
        occupied: p.occupied,
      };
      this.stands.push(stand);
      if (p.occupied) occupied.push(stand);
    }

    // Real OSM remote & cargo parking_position stands (strictly live board-backed, never decorative, zero jet bridges).
    if (this.remoteStands.length > 0) {
      const obstacles = [...this.buildings.map((b) => b.pts), ...this.towerFootprints()];
      for (const rs of this.remoteStands) {
        const match = matchGateAircraft(rs.ref, this.gateboard?.parked ?? []);
        const aircraft = match && !claimed.has(match) ? match : undefined;
        const heavy = aircraft?.aircraftType ? isHeavyAircraft(aircraft.aircraftType) : rs.kind === "cargo";
        const hull = standFootprints({ x: rs.x, y: rs.y, headingRad: rs.headingRad, heavy });
        // Guarantee every remote stand stays >= 3 m off mapped taxiway centerlines and outside buildings/towers
        if (this.footprintOnTaxiway(hull)) continue;
        const hitsObstacle = obstacles.some((ring) =>
          hull.some((part) => part.some(([px, py]) => pointInPolygon(px, py, ring))));
        if (hitsObstacle) continue;
        let canDock = Boolean(aircraft);
        if (canDock) {
          const hitsOtherStand = occupied.some((o) => {
            const minSep = heavy && o.heavy ? 64 : heavy || o.heavy ? 50 : 34;
            return Math.hypot(o.x - rs.x, o.y - rs.y) < minSep;
          });
          if (hitsOtherStand) canDock = false;
        }
        const dockedAc = canDock ? aircraft : undefined;
        if (dockedAc) claimed.add(dockedAc);
        const seed = hash01(rs.x * 0.013 + rs.y * 0.029);
        const actualLivery = dockedAc
          ? getAirlineLivery(dockedAc.ident || dockedAc.iata || "", dockedAc.operator ?? "")
          : null;
        const livery: AirlineLivery = actualLivery
          ? { ...actualLivery, pattern: actualLivery.pattern ?? 0 }
          : standLivery(this.liveryProfile, seed);
        const stand: ParkedGateStand = {
          gateRef: rs.ref,
          aircraft: dockedAc,
          decorative: false,
          x: rs.x,
          y: rs.y,
          headingRad: rs.headingRad,
          livery,
          fuselageColor: livery.fuselage,
          tailColor: livery.tail,
          heavy,
          occupied: Boolean(dockedAc),
        };
        this.stands.push(stand);
        if (dockedAc) occupied.push(stand);
      }
    }
    return occupied;
  }

  /**
   * A stand whose airframe reaches within TAXI_CLEAR of a mapped taxiway centre line parks on the
   * taxiway (Changi C26 at the T1 north pier end, review (3)). Bounding boxes keep this a cheap
   * one-off pass over the segments near each stand; planStands itself is unchanged.
   */
  private footprintOnTaxiway(hulls: Pt[][]): boolean {
    const TAXI_CLEAR = 3;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const h of hulls) for (const [x, y] of h) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    x0 -= TAXI_CLEAR; y0 -= TAXI_CLEAR; x1 += TAXI_CLEAR; y1 += TAXI_CLEAR;
    for (const tw of this.taxiways) {
      for (let k = 0; k + 1 < tw.length; k++) {
        const a = tw[k], b = tw[k + 1];
        if (Math.max(a[0], b[0]) < x0 || Math.min(a[0], b[0]) > x1 || Math.max(a[1], b[1]) < y0 || Math.min(a[1], b[1]) > y1) continue;
        for (const h of hulls) {
          for (let i = 0; i < h.length; i++) {
            if (segmentGap(a, b, h[i], h[(i + 1) % h.length]) < TAXI_CLEAR) return true;
          }
        }
      }
    }
    return false;
  }

  /**
   * Ground footprint of every control tower this scene draws. The signature
   * tower is a tapered shaft with a 21 m cab ring (see
   * `drawSignatureControlTower`); the baked models are drawn at their own
   * width, so `shadowWidth` is used where the table has it. Used both as the
   * parking obstacle and by tests that check what stands up against a tower.
   */
  towerFootprints(): Pt[][] {
    const out: Pt[][] = [];
    const ring = (x: number, y: number, r: number): Pt[] => {
      const pts: Pt[] = [];
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        pts.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
      }
      return pts;
    };
    const mainR = this.towerModel?.clearance ?? Math.max(9, (this.towerModel?.shadowWidth ?? 21) * 0.6);
    out.push(ring(this.towerPos[0], this.towerPos[1], mainR));
    for (const t of this.extraTowers) out.push(ring(t.x, t.y, Math.max(9, (t.shadowWidth ?? 16) * 0.6)));
    // A scene can name a tower in its landmark table without listing it in
    // AIRPORT_TOWERS: the generic shaft is drawn there at 21 m.
    for (const lm of this.landmarks) {
      if (lm.kind !== "station") continue;
      if (Math.hypot(lm.x - this.towerPos[0], lm.y - this.towerPos[1]) < 1) continue;
      if (this.extraTowers.some((t) => Math.hypot(t.x - lm.x, t.y - lm.y) < 1)) continue;
      out.push(ring(lm.x, lm.y, 12));
    }
    return out;
  }

  /** The telemetry store remains untouched. Only unsafe ground sprites are
   * omitted: reported ADS-B positions are not surveyed gate assignments. */
  safeGroundTraffic(flights: readonly RenderedAircraft[]): RenderedAircraft[] {
    const library = sharedModelSprites().library;
    // Library readiness can change without telemetry moving. Dimensions, not
    // merely the general parked-model-ready flag, key every ground type.
    // A board identity is already drawn at its actual gate, not again at an ADS-B offset.
    const docked = this.parkedStands.flatMap((s) => s.aircraft ? [s.aircraft] : []);
    flights = flights.filter((ac) => !ac.onGround || !docked.some((d) =>
      (d.registration && ac.registration && d.registration.toUpperCase() === ac.registration.toUpperCase()) ||
      d.ident.toUpperCase() === ac.callsign.trim().toUpperCase()));
    const types = new Set(flights.filter((ac) => ac.onGround).map((ac) => ac.aircraftType));
    const models = new Map([...types].map((type) => [type, library.get(aircraftModel(type))]));
    const modelSignature = this.gateboardKey + JSON.stringify([...models].map(([type, model]) => [type, model?.length, model?.width]));
    const visibleFlights = this.groundVisibility.filter(flights, modelSignature, (ground) => {
      const accepted: Pt[][] = [];
      const visible = new Set<string>();
      // Sort and polygon allocation happen only on changed ground geometry.
      for (const ac of [...ground].sort((a, b) => a.id.localeCompare(b.id))) {
        const model = models.get(ac.aircraftType);
        const wide = /^(B7[478]|B76|A3[3458])/.test(ac.aircraftType);
        const length = model?.length ?? (wide ? 80 : 45);
        const width = model?.width ?? (wide ? 80 : 36);
        const hr = ac.heading * Math.PI / 180;
        const ring = boxRing(ac.x, ac.y, Math.sin(hr), -Math.cos(hr), length, width);
        if (!groundFootprintClear(ring, this.groundObstacles, this.bridgeLines, this.groundOccupied) ||
            !groundFootprintClear(ring, [], [], accepted)) continue;
        accepted.push(ring);
        visible.add(ac.id);
      }
      return visible;
    });
    const groundPts: Array<{ x: number; y: number; r: number }> = [];
    for (const ac of visibleFlights) {
      if (!ac.onGround) continue;
      const model = models.get(ac.aircraftType);
      const wide = /^(B7[478]|B76|A3[3458])/.test(ac.aircraftType);
      const span = Math.max(model?.length ?? (wide ? 70 : 42), model?.width ?? (wide ? 65 : 36));
      groundPts.push({ x: ac.x, y: ac.y, r: span * 0.55 });
    }
    this.liveGroundPoints = groundPts;
    return visibleFlights;
  }

  private buildGseLoops(projection: LocalProjection): GseLoop[] {
    const colors = ["#F5C542", "#FFFFFF", "#4ADE9B", "#FF9B54"];
    let worldRoutes: Pt[][] = [];

    if (this.sceneId === "incheon-airport") {
      const toPts = (coords: [number, number][]): Pt[] =>
        coords.map(([lon, lat]) => {
          const p = projection.lonLatToWorld(lon, lat);
          return [p.x, p.y];
        });
      const icnRoutes: [number, number][][] = [
        // T1 North Apron service road
        [
          [126.4472, 37.4508],
          [126.4508, 37.4518],
          [126.4552, 37.4526],
          [126.4545, 37.4502],
          [126.4480, 37.4494],
          [126.4472, 37.4508],
        ],
        // Boarding Concourse perimeter service loop
        [
          [126.4418, 37.4556],
          [126.4455, 37.4576],
          [126.4492, 37.4566],
          [126.4456, 37.4546],
          [126.4418, 37.4556],
        ],
        // T2 South & East Apron service loop
        [
          [126.4310, 37.4666],
          [126.4348, 37.4660],
          [126.4384, 37.4676],
          [126.4352, 37.4694],
          [126.4310, 37.4666],
        ],
        // Cargo apron (OSM "화물계류장1") service loop, 30% in from its edges. The former loop
        // crossed runways 15L/15R between the passenger and cargo areas.
        [
          [126.46486, 37.46420],
          [126.46320, 37.46606],
          [126.47120, 37.47057],
          [126.47286, 37.46872],
          [126.46486, 37.46420],
        ],
      ];
      worldRoutes = icnRoutes.map(toPts);
    }
    if (this.sceneId === "sao-paulo-gru") {
      const toPts = (coords: [number, number][]): Pt[] =>
        coords.map(([lon, lat]) => {
          const p = projection.lonLatToWorld(lon, lat);
          return [p.x, p.y];
        });
      // Guarulhos: service loops on the apron in front of T2 and T3 (the OSM apron polygons run
      // 46.4847-46.4729 E, 23.4296-23.4234 S). These stay on paved apron between the stand lead-in
      // lines, never crossing a runway or taxiway. The review of the terminal close view read the
      // apron as unused: "there are no service roads, buses, catering trucks or belt loaders, and
      // none at the other gates".
      // Loops are fitted inside the mapped apron polygons: each is the centre of an OSM apron
      // polygon, shrunk until every sample of the ring is on apron and clear of buildings, taxiways
      // and runways. Hand-placed loops failed badly (T2 46/84 samples off the apron, cargo 79/84
      // inside the shed). The three below measure 84/84 valid on that test.
      // Rotated -15 deg so the loop runs along the stands and the apron grid instead of the screen
      // axes: an axis-aligned rectangle read as "square to the screen" while the stands tilt about 14
      // deg, and the review called the vehicles' heading wrong twice for that reason. Every sample of
      // these three rings is on apron and clear of buildings, taxiways and runways (144/144).
      // Rotated -22 deg. The screen angle of a ground vector is compressed by the camera pitch, so a
      // loop along the stands needs a steeper world angle than the 16 deg the lead-in lines show on
      // screen: tan(theta) = tan(screen)/pitch, which is 22 deg at the default 45 deg tilt. With -15 deg
      // the vehicles rendered at 6-8 deg against 16 deg lead-ins ("about half the angle it should be").
      // Every sample of these rings is on apron and clear of buildings, taxiways and runways.
      const gruRoutes: [number, number][][] = [
        // T2 apron between the piers.
        [
          [-46.47685, -23.42733],
          [-46.47623, -23.42756],
          [-46.47603, -23.42711],
          [-46.47665, -23.42688],
          [-46.47685, -23.42733],
        ],
        // T1 / west apron.
        [
          [-46.48705, -23.42828],
          [-46.48651, -23.42848],
          [-46.48629, -23.42798],
          [-46.48683, -23.42778],
          [-46.48705, -23.42828],
        ],
        // South-west apron.
        [
          [-46.48871, -23.42919],
          [-46.48817, -23.42939],
          [-46.48799, -23.42899],
          [-46.48853, -23.42879],
          [-46.48871, -23.42919],
        ],
      ];
      worldRoutes = gruRoutes.map(toPts);
    }
    // Other airports: parked ground equipment is drawn per stand; no free-roaming loops across grass.

    const loops: GseLoop[] = [];
    for (let r = 0; r < worldRoutes.length; r++) {
      const pts = worldRoutes[r];
      for (let k = 0; k < 4; k++) {
        loops.push({
          pts,
          phase: (k * 0.25 + r * 0.11) % 1,
          speed: 0.009 + ((r + k) % 3) * 0.0028,
          color: colors[(r + k) % colors.length],
        });
      }
    }
    return loops;
  }

  drawBackdrop(ctx: CanvasRenderingContext2D, camera: DioramaCamera, palette: ResolvedMapPalette): void {
    // Subtle coastal island backdrop: West Sea perimeter gradient around Yeongjongdo airfield
    const grad = ctx.createRadialGradient(
      camera.viewportW * 0.5,
      camera.viewportH * 0.5,
      Math.min(camera.viewportW, camera.viewportH) * 0.28,
      camera.viewportW * 0.5,
      camera.viewportH * 0.5,
      Math.max(camera.viewportW, camera.viewportH) * 0.78
    );
    const land = this.tones(palette).land;
    grad.addColorStop(0, land);
    grad.addColorStop(0.76, land);
    grad.addColorStop(1, palette.seaMid);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, camera.viewportW, camera.viewportH);
  }

  /** Airfield surface and model colors, eased from day to night. */
  private tones(palette: ResolvedMapPalette) {
    const k = Math.max(0, Math.min(1, palette.night + palette.dusk * 0.35));
    const m = (day: string, night: string): string => mixHex(day, night, k);
    return {
      k,
      land: m("#C8C2AE", "#1C2635"),
      // Night grass sat at #182C2B, four levels from the map's own land tone (#1C2635), so the airfield
      // surroundings and the ground read as one dark mass at night (measured on the Istanbul frame:
      // forest and road both (37,45,58)). Lifted so the grass field separates from the land and the
      // woods canopy has something to sit against.
      // Pulled toward blue-grey from #213D35: the green read as faint daytime colour rather than grass
      // under moonlight (review of the previous step), and a blue-grey keeps the field separate from
      // the land without adding hue the rest of the night scene does not have.
      grass: m("#7F9440", "#1F3634"),
      // Real aprons are neutral grey concrete, not warm salmon: Esri World Imagery concrete
      // samples at SFO/ICN/DXB/LHR average #939E90-#A4A799, with R≈G≈B.
      apron: m("#D2D0C8", "#253044"),
      apronEdge: m("#B4B2A9", "#34445C"),
      // Night pavement is the largest surface in the frame: at #1A2433 / #222E40 / #1E2838 it still
      // averaged brighter than the terminal band and drew the eye away from the building
      // (2026-12-07 Dubai review, measured: bottom third mean 53.4 vs terminal 52.3). Dropped a
      // further step so the terminal is the bright thing at night.
      asphalt: m("#66686A", "#141B28"),
      shoulder: m("#7F807E", "#181F2C"),
      parking: m("#8A8B88", "#161D29"),
      // Taxiway paint was the brightest thing in the night frame — brighter than the terminal —
      // so the eye went to the roads instead of the building (2026-12-07 Dubai review).
      taxiLine: m("#F5C518", "#4A4230"),
      paint: m("#FBF7F0", "#3A4454"),
      boxFill: m("#FFEBE0", "#3A3540"),
      boxEdge: m("#F0452E", "#8C3A34"),
      // Terminal roofs are light silver-grey metal in imagery (Esri samples #B0BAB3-#C8CCC5 at
      // SFO, ICN, HND, LHR, DXB, CDG), not cream or peach.
      // Night roofs must sit near the apron, not above it: the flat silver-blue roof measured
      // brighter than the lit facades and the apron in the 2026-12-07 Istanbul night review
      // ("the roof is the brightest, flattest thing ... it looks like dusk at best").
      // Night roofs: the apron's blue-grey hue, a step lighter than the slab but clearly below the
      // lit facades. A flat warm grey here read as daytime concrete inside a navy night scene
      // (2026-12-07 Istanbul review of the first roof fix).
      roof: m("#DCDFDC", "#1B2433"),
      roofBand: m("#C2C6C4", "#18202D"),
      // A plain terminal roof is the largest surface in an airport night frame. #34485F (luminance
      // 71) was brighter than the apron slab and read as daytime concrete, so it takes the apron
      // hue and a lower value here (2026-12-07 Istanbul night review).
      plainRoof: m("#D7D9D5", "#1B2433"),
      // Cargo sheds take a cooler, darker roof. With plainRoof #D7D9D5 a shed's roof was within a few
      // levels of the apron ground beside it, so after #385 removed the passenger glazing the review
      // measured "the tan roof is close to the ground colour ... the buildings stand out again only if
      // the roof is cooler or greyer, or darker than the ground". #AEB6BC is cooler and clearly
      // darker than the apron without becoming a night colour.
      cargoRoof: m("#AEB6BC", "#1A222D"),
      plainWall: m("#D8D2C6", "#2A3B52"),
      glassLit: m("#3E96B8", "#2E435E"),
      glassDark: m("#2C6F8C", "#23344A"),
      fascia: m("#EFE2D3", "#3D5573"),
      base: m("#B9AFA2", "#1E2B3D"),
      // Roof seam panels: a slightly darker metal, not dark solar arrays (every review read them so).
      panel: m("#B7BDC0", "#18212E"),
      // Roof lights over lit terminal halls read warm at night.
      skylight: m("#97AAB5", "#C7A266"),
      unit: m("#C9CCD0", "#4A5C76"),
      ink: m("#24292F", "#0A1019"),
      bridgeTop: m("#DCDDDC", "#5A7396"),
      bridgeSide: m("#949494", "#3A4C66"),
      // Second roof finish for a scene's satellite halls (ICN Concourse), else the main roof.
      concourseRoof: m("#FCECDC", "#3A5270"),
      concourseBand: m("#E3CFBA", "#31465F"),
      ...this.sceneSurface(m),
    };
  }

  /**
   * Terminal roof finishes read off Esri imagery (docs/fidelity/incheon-airport.md). Other
   * airports keep the shared house tones; the apron is the shared neutral concrete (#58).
   */
  private sceneSurface(
    m: (day: string, night: string) => string
  ): Partial<Record<"roof" | "roofBand" | "panel" | "skylight" | "concourseRoof" | "concourseBand", string>> {
    if (this.sceneId === "dubai-airport") {
      // DXB's concourses carry long curved silver roofs. With the default cream concourseRoof
      // (#FCECDC) the review measured them as flat lids that "blend into the ground ... looks generic
      // rather than like DXB ... the curved silver roof is what makes B and C recognisable, and it
      // isn't there", and asked for "a cool silver-grey colour (about #c9ced3 to #e3e6e9) with faint
      // lines across the roof for the ribs". The roof tone is the silver the review named; the band is
      // the darker edge that reads as the roof's curve at this scale.
      return {
        roof: m("#D2D6DA", "#232C38"),
        roofBand: m("#B4BAC1", "#1B232E"),
        concourseRoof: m("#DFE3E6", "#2A3440"),
        concourseBand: m("#C9CED3", "#1E2733"),
      };
    }
    if (this.sceneId === "incheon-airport") {
      return {
        // T1 and T2: blue-grey metal roof (#9ca6b8, panels #7c8698 to #c8d0dc) with a mint glazed
        // rim (#8ccfc0) along the airside arc.
        roof: m("#A7AFBD", "#1B2433"),
        roofBand: m("#8CCFC0", "#18202D"),
        panel: m("#8C96A8", "#2C3A4E"),
        skylight: m("#C8D0DC", "#C7A266"),
        // Concourse: pale mint roof (#c4d6cf, edges #9fbcb0).
        concourseRoof: m("#C4D6CF", "#3A5458"),
        concourseBand: m("#9FBCB0", "#2F4A4E"),
      };
    }
    return {};
  }

  drawStatic(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    cast: ShadowCast,
    /** "ground": surfaces, paint and shadows. "blocks": buildings, bridges and the tower on a transparent layer. */
    part: "all" | "ground" | "blocks" = "all"
  ): void {
    ctx.save();
    const t = this.tones(palette);
    // One screen pixel in world meters: keeps painted lines and outlines crisp at every zoom.
    const px = 1 / Math.max(0.05, camera.zoom);
    if (part !== "blocks") this.drawBackdrop(ctx, camera, palette);

    camera.applyGroundTransform(ctx);

    if (part !== "blocks") {
      // 1. Coastal canals & retention water ponds
      if (this.water.length > 0) {
        ctx.fillStyle = palette.seaMid;
        ctx.strokeStyle = palette.seaShallow;
        ctx.lineWidth = 2.5;
        for (const w of this.water) {
          this.tracePoly(ctx, w.pts, true);
          for (const h of w.holes) {
            ctx.moveTo(h[0][0], h[0][1]);
            for (let k = 1; k < h.length; k++) ctx.lineTo(h[k][0], h[k][1]);
            ctx.closePath();
          }
          ctx.fill(w.holes.length > 0 ? "evenodd" : "nonzero");
          ctx.stroke();
        }
      }

      // 1b. Baked relief, under the grass and the pavement: the airfield clearing stays flat because
      // the grass and apron are drawn over it, while the ridge lines beyond the fence keep their
      // shading. One drawImage of the overlay baked by scripts/bake_terrain.py, never per-frame work.
      if (this.terrainImage) {
        const wb = this.projectionRef!.worldBounds;
        const mx = wb.width * TERRAIN_MARGIN_FRAC + this.terrainMarginM;
        const my = wb.height * TERRAIN_MARGIN_FRAC + this.terrainMarginM;
        ctx.imageSmoothingEnabled = true;
        // The overlay carries the WorldCover land colour as well as the hillshade, so at full strength it
        // painted Guarulhos green and its industrial blocks read as farmland (2026-12-07 GRU review).
        // An airfield keeps its own land use on top: the relief is applied as shading (multiply at day,
        // a little stronger at night) rather than as a new ground colour.
        // The bake tints its cover classes (WorldCover forest/scrub/cropland), and multiplying a green
        // overlay still turns beige ground green: Guarulhos' industrial blocks read as farmland
        // (2026-12-07 GRU review). The relief is used for its shading, so the overlay is desaturated
        // before it lands and only luminance survives.
        // Multiply alone darkened the whole plain and left the flat apron mottling as loud as the ridges
        // (2026-12-07 GRU review). A brightness lift brings the overlay's mid-tone back toward white, so
        // only the darker side of the hillshade lands, and a slight blur calms the flat-ground speckle.
        // The bake writes RGBA and has alpha 0 with black colour where it has no data
        // (scripts/bake_terrain.py: `out = np.zeros((oh, ow, 4))`). `multiply` ignores the alpha
        // channel, so those black pixels multiply into the ground and erase it - measured on GRU
        // (2026-12-10): 12.2 % of the scene area inside terrain.webp is pure rgb(0,0,0), and those
        // holes are what earlier reviews called "flat apron speckle"; an A/B on the brightness filter
        // changed nothing for the same reason (0 x brightness is still 0).
        //
        // So the overlay is composited through a scratch canvas that carries the bake's alpha, and the
        // scratch is multiplied in. Transparent pixels then leave the ground untouched, while the
        // pixels that DO carry relief still multiply.
        ctx.globalCompositeOperation = "source-over";
        // The bake now gates the shading on slope, so the flat apron carries almost nothing and the
        // ridges carry more. The brightness lift keeps the plain's mid-tone near white (its beige stays
        // beige) and the blur only softens the 10 m DEM steps.
        ctx.globalAlpha = palette.night > 0.5 ? 0.85 : 0.7;
        if (typeof ctx.filter === "string") {
          ctx.filter =
            palette.night > 0.5 ? "saturate(0) contrast(1.2) brightness(1.08)" : "saturate(0) contrast(1.3) blur(1px)";
        }
        const dw = wb.width + 2 * mx;
        const dh = wb.height + 2 * my;
        const dx = wb.minX - mx;
        const dy = wb.minY - my;
        // Draw the alpha-flattened copy, built once at the IMAGE's own size when it loaded.
        //
        // The previous version (#523) sized a scratch canvas in WORLD METRES (`round(dw)` x
        // `round(dh)`), which for GRU is about 23,600 x 20,500 - past Chrome's 16,384 px per-side
        // canvas limit, so the scratch was invalid and the overlay stopped drawing altogether. Measured
        // 2026-12-11 on one build with an on/off URL switch: the overlay changed 0.2 % of the frame
        // (median 0), and a solid magenta fill in its place showed 0 px. The "cleaner ground" that
        // review saw after #523 was the overlay being gone, not fixed.
        const src = this.terrainScratch ?? this.terrainImage;
        ctx.save();
        ctx.globalCompositeOperation = "multiply";
        ctx.globalAlpha = palette.night > 0.5 ? 0.85 : 0.7;
        ctx.drawImage(src, dx, dy, dw, dh);
        ctx.restore();
        if (typeof ctx.filter === "string") ctx.filter = "none";
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = 1;
      }

      // 2. Airfield grass
      ctx.fillStyle = t.grass;
      for (const p of this.parks) {
        this.tracePoly(ctx, p, true);
        ctx.fill();
      }
      // Woodland canopy, drawn once into the static ground layer.
      if (this.woods.length > 0) {
        // Crowns sized for an airport overview and a base inside the scene's olive band. Both earlier
        // attempts were measured against production on the Frankfurt frame: base 0.62 at the tropical
        // 1x scale scored 7 -> 6 ("nearly black, darker than buildings and runway asphalt"), base 0.86 at
        // 1x scored 5.5 because the speckle stayed per-pixel while only the mean moved (spread 46.6 ->
        // 69.0). Scale 3 is the review's own prescription: crowns 3-5x larger.
        ctx.fillStyle = canopyPattern(ctx, shade(t.grass, 0.9), 3) || shade(t.grass, 0.78);
        for (const p of this.woods) {
          this.tracePoly(ctx, p, true);
          ctx.fill();
        }
      }

      // 3. Car parks (asphalt)
      if (this.parking.length > 0) {
        ctx.fillStyle = t.parking;
        ctx.strokeStyle = shade(t.parking, 0.86);
        ctx.lineWidth = Math.max(1, px);
        for (const pk of this.parking) {
          this.tracePoly(ctx, pk, true);
          ctx.fill();
          ctx.stroke();
        }
      }

      // 4. Field taxiway asphalt BEFORE concrete aprons: concrete aprons cleanly mask
      // the 27 m dark asphalt shoulder so apron taxilanes stay light concrete with crisp
      // painted centerlines (eliminates the dark asphalt waffle inside remote aprons).
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = t.shoulder;
      ctx.lineWidth = 27;
      for (const tw of this.taxiways) {
        this.tracePoly(ctx, tw, false);
        ctx.stroke();
      }
      ctx.strokeStyle = t.asphalt;
      ctx.lineWidth = 23;
      for (const tw of this.taxiways) {
        this.tracePoly(ctx, tw, false);
        ctx.stroke();
      }

      // 5. Concrete aprons: neutral slab color, edge line, slab joints
      ctx.fillStyle = t.apron;
      ctx.strokeStyle = t.apronEdge;
      ctx.lineWidth = Math.max(1.4, px);
      for (const a of this.aprons) {
        this.tracePoly(ctx, a, true);
        ctx.fill();
        ctx.stroke();
      }
      // Every stand sits on concrete, even where the map has no apron outline. The slab reaches the
      // taxilane behind it, so a lead-in line never runs over grass.
      for (const slab of this.standSlabs) {
        this.tracePoly(ctx, slab, true);
        ctx.fill();
      }
      if (camera.zoom >= 0.3 && this.aprons.length > 0) this.drawApronJoints(ctx, px, t.k);
      if (camera.zoom >= 0.6 && this.parking.length > 0) this.drawParkingBays(ctx, px, t.k);

      // 6. Airport access roads
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      // Night access roads keep the scene palette's warm dusk road, which measured brighter than the
      // terminal itself and made the road loops the brightest thing on an airport night frame
      // (2026-12-07 Dubai review). Darkened toward the airfield asphalt so the building reads first.
      const roadNight = t.k > 0.45;
      // Casing for every road first, then the surface for every road: drawing both per segment left
      // an outline around each overlapping run, so the loops read as bundled tubes rather than one
      // paved surface (2026-12-07 review).
      for (const r of this.roads) {
        this.tracePoly(ctx, r, false);
        ctx.strokeStyle = roadNight ? shade(palette.roadCasing, 0.5) : palette.roadCasing;
        ctx.lineWidth = 18;
        ctx.stroke();
      }
      for (const r of this.roads) {
        this.tracePoly(ctx, r, false);
        // Land just above the surrounding ground: a darker road read as a black groove cut into the
        // ground rather than night pavement (2026-12-07 review of the first darkening pass).
        ctx.strokeStyle = roadNight ? shade(palette.roadMajor, 0.46) : palette.roadMajor;
        ctx.lineWidth = 13.5;
        ctx.stroke();
      }

      // 6a. Taxiway & apron taxilane centerlines: thin dark edge for contrast on light concrete,
      // then ICAO yellow guideline seamlessly linking field taxiways across concrete aprons.
      ctx.strokeStyle = t.k > 0.45 ? "rgba(10, 16, 26, 0.48)" : "rgba(42, 46, 52, 0.28)";
      ctx.lineWidth = Math.max(1.8, 2.7 * px);
      for (const tw of this.taxiways) {
        this.tracePoly(ctx, tw, false);
        ctx.stroke();
      }
      // Faded at wide zoom: an airfield carries every apron taxilane as OSM way, and at overview
      // spacing they merge into one yellow mesh that hides the terminal outline underneath
      // (2026-07 Istanbul review: "every paved edge is drawn as a yellow line at the same weight").
      // Real taxiway centrelines stay full strength; the mask only softens them when the whole field
      // is on screen.
      // Floor 0.45. Measured: 0.3 read as apron texture rather than routes (one review scored it 5),
      // 0.55 was called "essentially the same as before" (5.5), 0.45 is the middle that keeps the
      // lattice from hiding the terminal without making the network untraceable.
      const taxiFade = camera.zoom < 0.5 ? Math.max(0.45, Math.min(1, 0.45 + 0.55 * (camera.zoom / 0.5))) : 1;
      ctx.save();
      ctx.globalAlpha = taxiFade;
      ctx.strokeStyle = t.taxiLine;
      ctx.lineWidth = Math.max(0.85, 1.4 * px) * (0.7 + 0.3 * taxiFade);
      for (const tw of this.taxiways) {
        this.tracePoly(ctx, tw, false);
        ctx.stroke();
      }
      ctx.restore();

      // 6b. Night taxiway lighting: green centre line, blue edge lamps (baked with the static layer)
      if (t.k > 0.45 && camera.zoom >= 0.22) this.drawTaxiwayLights(ctx, px, t.k);

      // 7. Runways
      for (const r of this.runways) {
        this.drawRunway(ctx, r, palette);
      }

      // 8. Stand paint: lead-in line, stop bar, equipment boxes
      if (camera.zoom >= 0.22) this.drawStandMarkings(ctx, px, t);

      // 9. Shadows on the ground
      this.drawGroundShadows(ctx, cast);
      this.drawSignatureControlTower(ctx, camera, palette, cast, "shadow");

      // 10. Flat aircraft while the 3D models load, then parked ground equipment
      this.drawParkedAircraft(ctx, camera, palette, cast);
      if (camera.zoom >= 0.55) this.drawStandEquipment(ctx, camera, cast, t, px);
    }

    if (part !== "ground") {
      this.drawBlocks(ctx, camera, palette, cast, t, px);
    }

    ctx.restore();
  }

  /** Lamp positions along every taxiway, sampled once: [x, y] pairs for centre and edge lamps. */
  private taxiLamps: { centre: Float32Array; edge: Float32Array } | null = null;

  private planTaxiwayLamps(): { centre: Float32Array; edge: Float32Array } {
    const CENTRE_STEP = 30;
    const EDGE_STEP = 60;
    const EDGE_OFFSET = 12.5; // half the 23 m painted asphalt plus a lamp setback
    const centre: number[] = [];
    const edge: number[] = [];
    // Apron taxilanes carry no blue edge lamps: skip edge points that fall on an apron.
    const boxes = this.aprons.map((a) => {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const [x, y] of a) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      return [x0, y0, x1, y1] as const;
    });
    const onApron = (x: number, y: number): boolean =>
      this.aprons.some((a, i) => {
        const b = boxes[i];
        return x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3] && pointInPolygon(x, y, a);
      });
    for (const tw of this.taxiways) {
      let carryC = 0;
      let carryE = EDGE_STEP / 2;
      for (let k = 0; k + 1 < tw.length; k++) {
        const a = tw[k], b = tw[k + 1];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < 0.01) continue;
        const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
        for (let d = carryC; d < len; d += CENTRE_STEP) centre.push(a[0] + ux * d, a[1] + uy * d);
        carryC = (carryC - len) % CENTRE_STEP;
        if (carryC < 0) carryC += CENTRE_STEP;
        for (let d = carryE; d < len; d += EDGE_STEP) {
          const x = a[0] + ux * d, y = a[1] + uy * d;
          for (const side of [-1, 1]) {
            const ex = x - uy * EDGE_OFFSET * side, ey = y + ux * EDGE_OFFSET * side;
            if (!onApron(ex, ey)) edge.push(ex, ey);
          }
        }
        carryE = (carryE - len) % EDGE_STEP;
        if (carryE < 0) carryE += EDGE_STEP;
      }
    }
    return { centre: new Float32Array(centre), edge: new Float32Array(edge) };
  }

  /** ICAO taxiway lighting at night: green centre-line lamps and blue edge lamps, a few px each. */
  private drawTaxiwayLights(ctx: CanvasRenderingContext2D, px: number, k: number): void {
    this.taxiLamps ??= this.planTaxiwayLamps();
    const lamp = (pts: Float32Array, color: string, glow: string, r: number): void => {
      ctx.fillStyle = glow;
      ctx.beginPath();
      const g = r * 2.6;
      for (let i = 0; i < pts.length; i += 2) ctx.rect(pts[i] - g, pts[i + 1] - g, g * 2, g * 2);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.beginPath();
      for (let i = 0; i < pts.length; i += 2) ctx.rect(pts[i] - r, pts[i + 1] - r, r * 2, r * 2);
      ctx.fill();
    };
    // Reviews read the taxiway lamps as taking over the night scene ("like a circuit board"), so the
    // lamps stay readable but quieter: smaller, and no haloes beyond a hint of glow.
    const r = Math.max(0.45, 0.85 * px);
    const a = Math.min(1, (k - 0.45) / 0.35);
    lamp(this.taxiLamps.edge, `rgba(104, 146, 255, ${(0.72 * a).toFixed(2)})`, `rgba(70, 110, 255, ${(0.09 * a).toFixed(2)})`, r);
    lamp(this.taxiLamps.centre, `rgba(104, 226, 146, ${(0.72 * a).toFixed(2)})`, `rgba(70, 220, 120, ${(0.08 * a).toFixed(2)})`, r);
  }

  /** Concrete slab joints across every apron, aligned with the main runway. */
  private drawApronJoints(ctx: CanvasRenderingContext2D, px: number, night: number): void {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    ctx.save();
    ctx.beginPath();
    for (const a of this.aprons) {
      for (let i = 0; i < a.length; i++) {
        const [x, y] = a[i];
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      ctx.closePath();
    }
    ctx.clip();
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const half = Math.hypot(maxX - minX, maxY - minY) / 2;
    const step = px > 2 ? 60 : 30;
    ctx.translate(cx, cy);
    ctx.rotate(this.runways[0]?.angRad ?? 0);
    ctx.lineWidth = Math.max(0.5, px);
    for (const [offset, color] of [
      [0, night > 0.5 ? "rgba(140,170,210,0.07)" : "rgba(255,255,252,0.20)"],
      [Math.max(0.6, px), night > 0.5 ? "rgba(0,0,0,0.12)" : "rgba(92,92,94,0.14)"],
    ] as const) {
      ctx.strokeStyle = color;
      ctx.beginPath();
      for (let v = -half; v <= half; v += step) {
        ctx.moveTo(-half, v + offset);
        ctx.lineTo(half, v + offset);
        ctx.moveTo(v + offset, -half);
        ctx.lineTo(v + offset, half);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Bay rows across the car parks. */
  private drawParkingBays(ctx: CanvasRenderingContext2D, px: number, night: number): void {
    ctx.save();
    ctx.strokeStyle = night > 0.5 ? "rgba(170,190,220,0.10)" : "rgba(255,255,255,0.26)";
    ctx.lineWidth = Math.max(0.25, 0.7 * px);
    for (const pk of this.parking) {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      let ax = 1;
      let ay = 0;
      let longest = 0;
      for (let i = 0; i < pk.length; i++) {
        const a = pk[i];
        const b = pk[(i + 1) % pk.length];
        if (a[0] < minX) minX = a[0];
        if (a[0] > maxX) maxX = a[0];
        if (a[1] < minY) minY = a[1];
        if (a[1] > maxY) maxY = a[1];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len > longest) {
          longest = len;
          ax = (b[0] - a[0]) / len;
          ay = (b[1] - a[1]) / len;
        }
      }
      const half = Math.hypot(maxX - minX, maxY - minY) / 2;
      if (half < 20 || half > 700) continue;
      ctx.save();
      this.tracePoly(ctx, pk, true);
      ctx.clip();
      ctx.translate((minX + maxX) / 2, (minY + maxY) / 2);
      ctx.rotate(Math.atan2(ay, ax));
      ctx.beginPath();
      // Rows 17 m apart: a double line of bays, then the aisle
      for (let v = -half; v <= half; v += 17) {
        ctx.moveTo(-half, v);
        ctx.lineTo(half, v);
        if (px < 1.2) {
          for (let u = -half; u <= half; u += 2.7) {
            ctx.moveTo(u, v - 5);
            ctx.lineTo(u, v + 5);
          }
        }
      }
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  private drawStandMarkings(
    ctx: CanvasRenderingContext2D,
    px: number,
    t: ReturnType<AirportMapLayer["tones"]>
  ): void {
    ctx.save();
    ctx.lineCap = "butt";
    ctx.lineJoin = "miter";
    // FAA-inspired vocabulary only: these are stylised, not surveyed stand markings.
    const stroke = (segments: PaintSegment[], color: string, width: number): void => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      for (const [a, b] of segments) {
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
      }
      ctx.stroke();
    };
    for (const paint of this.standPaint) {
      stroke(paint.leadIn, t.taxiLine, Math.max(0.7, 1.3 * px));
      stroke(paint.stop, t.paint, Math.max(0.8, 1.4 * px));
      ctx.globalAlpha = 0.5;
      stroke(paint.hatch, t.boxEdge, Math.max(0.35, 0.8 * px));
      ctx.globalAlpha = 1;
    }
    // Painted ICAO apron gate numbers (e.g. 251, 112, B14) on the concrete lead-in when zoomed in.
    if (px <= 2.6) {
      ctx.font = '700 5.4px "IBM Plex Mono", monospace';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const boxBg = t.k > 0.45 ? "rgba(14, 22, 34, 0.82)" : "rgba(38, 44, 52, 0.72)";
      const textFg = t.k > 0.45 ? "#E4C567" : "#F8E17A";
      for (const s of this.stands) {
        if (!s.gateRef || s.gateRef.length > 6) continue;
        const f = s.heavy ? AIRFRAME.heavy : AIRFRAME.narrow;
        const fx = Math.cos(s.headingRad);
        const fy = Math.sin(s.headingRad);
        const gx = s.x - fx * (f.halfLen + 5.2);
        const gy = s.y - fy * (f.halfLen + 5.2);
        const w = Math.max(10.5, s.gateRef.length * 4.2 + 4.4);
        const h = 7.4;
        ctx.save();
        ctx.translate(gx, gy);
        let rot = s.headingRad + Math.PI / 2;
        if (Math.cos(rot) < 0) rot += Math.PI;
        ctx.rotate(rot);
        ctx.fillStyle = boxBg;
        ctx.fillRect(-w / 2, -h / 2, w, h);
        ctx.fillStyle = textFg;
        ctx.fillText(s.gateRef, 0, 0.2);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  /** Building, bridge shadows as one swept shape per footprint, so tall blocks leave no gap at the base. */
  private drawGroundShadows(ctx: CanvasRenderingContext2D, cast: ShadowCast): void {
    ctx.save();
    // A low sun would smear shadows across the whole apron: cap them near the object's own height.
    const reach = Math.min(1, 1.1 / Math.max(0.01, Math.hypot(cast.dx, cast.dy)));
    ctx.fillStyle = `rgba(30, 36, 50, ${(0.24 * cast.strength).toFixed(3)})`;
    for (const b of this.buildings) {
      const sx = cast.dx * b.height * reach;
      const sy = cast.dy * b.height * reach;
      if (Math.abs(sx) + Math.abs(sy) < 0.3) continue;
      const pts = b.pts;
      const n = pts.length;
      const ccw = signedArea(pts) > 0;
      ctx.beginPath();
      // Offset roof outline, wound positively
      for (let k = 0; k < n; k++) {
        const p = pts[ccw ? k : n - 1 - k];
        if (k === 0) ctx.moveTo(p[0] + sx, p[1] + sy);
        else ctx.lineTo(p[0] + sx, p[1] + sy);
      }
      ctx.closePath();
      // One quad per wall, each wound positively so the union never cancels out
      for (let i = 0; i < n; i++) {
        const a = pts[i];
        const c = pts[(i + 1) % n];
        const cross = (c[0] - a[0]) * sy - (c[1] - a[1]) * sx;
        if (cross > 0) {
          ctx.moveTo(a[0], a[1]);
          ctx.lineTo(c[0], c[1]);
          ctx.lineTo(c[0] + sx, c[1] + sy);
          ctx.lineTo(a[0] + sx, a[1] + sy);
        } else {
          ctx.moveTo(a[0], a[1]);
          ctx.lineTo(a[0] + sx, a[1] + sy);
          ctx.lineTo(c[0] + sx, c[1] + sy);
          ctx.lineTo(c[0], c[1]);
        }
        ctx.closePath();
      }
      ctx.fill("nonzero");
    }

    // Boarding bridges
    ctx.strokeStyle = `rgba(30, 36, 50, ${(0.22 * cast.strength).toFixed(3)})`;
    ctx.lineWidth = 3.6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const lift = BRIDGE_Z1 * reach;
    ctx.beginPath();
    for (const line of this.bridgeLines) {
      for (let i = 0; i < line.length; i++) {
        const x = line[i][0] + cast.dx * lift;
        const y = line[i][1] + cast.dy * lift;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  /** Tug, baggage carts, belt loader and a service truck parked around each occupied stand. */
  private drawStandEquipment(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    cast: ShadowCast,
    t: ReturnType<AirportMapLayer["tones"]>,
    px: number
  ): void {
    const up = camera.upVector();
    const view = camera.towardViewer();
    const dim = 1 - 0.55 * t.k;
    const ink = t.ink;
    const inkWidth = Math.max(0.12, 0.7 * px);
    const cartColors = ["#3E6FB0", "#C8483A", "#3F8F5A", "#E0A32E"];
    const items: Array<{ ring: Pt[]; h: number; color: string; depth: number }> = [];
    const add = (cx: number, cy: number, dx: number, dy: number, len: number, wid: number, h: number, color: string): void => {
      items.push({ ring: boxRing(cx, cy, dx, dy, len, wid), h, color, depth: camera.depthOf(cx, cy) });
    };
    for (const s of this.parkedStands) {
      const f = s.heavy ? AIRFRAME.heavy : AIRFRAME.narrow;
      const fx = Math.cos(s.headingRad);
      const fy = Math.sin(s.headingRad);
      const lx = fy;
      const ly = -fx;
      const r = hash01(s.x * 0.7, s.y * 0.9);
      // Pushback tug at the nose
      add(s.x + fx * (f.halfLen + 4.2), s.y + fy * (f.halfLen + 4.2), fx, fy, 5.2, 2.6, 1.7, "#E8B93C");
      // Baggage cart train along the right side, aft
      const lateral = f.halfW + 7;
      for (let i = 0; i < (s.heavy ? 5 : 3); i++) {
        add(
          s.x - fx * (5 + i * 4.3) - lx * lateral,
          s.y - fy * (5 + i * 4.3) - ly * lateral,
          fx,
          fy,
          3.5,
          1.8,
          1.5,
          cartColors[Math.floor(r * 40 + i) % cartColors.length]
        );
      }
      add(s.x - fx * 0.4 - lx * lateral, s.y - fy * 0.4 - ly * lateral, fx, fy, 3.2, 1.9, 1.9, "#F2F2EE");
      // Belt loader at the forward hold
      add(s.x + fx * (f.halfLen * 0.42) - lx * (f.halfW + 4.2), s.y + fy * (f.halfLen * 0.42) - ly * (f.halfW + 4.2), lx, ly, 7, 1.9, 1.3, "#EDEDE8");
      // Catering or fuel truck
      if (r > 0.35) {
        add(
          s.x - fx * (f.halfLen * 0.55) - lx * (f.halfW + 5.5),
          s.y - fy * (f.halfLen * 0.55) - ly * (f.halfW + 5.5),
          lx,
          ly,
          8,
          2.7,
          3.4,
          r > 0.7 ? "#F4F4F0" : "#D9DDE2"
        );
      }
    }
    items.sort((a, b) => a.depth - b.depth);
    for (const it of items) {
      const c = shade(it.color, dim);
      drawPrism(ctx, it.ring, 0, it.h, up, view, cast, {
        top: c,
        sideLit: shade(c, 0.86),
        sideDark: shade(c, 0.66),
        ink,
        inkWidth,
      });
    }
  }

  private drawRunway(
    ctx: CanvasRenderingContext2D,
    r: ProjectedRunway,
    palette: ResolvedMapPalette
  ): void {
    const rw = r.widthM;
    // Use butt caps so runways end in crisp rectangular concrete thresholds (never rounded sausages)
    ctx.save();
    ctx.lineCap = "butt";
    ctx.lineJoin = "miter";

    // Paved blast shoulder
    this.tracePoly(ctx, r.pts, false);
    ctx.strokeStyle = palette.night > 0.45 ? "#1F2B3C" : "#7B7C7B";
    ctx.lineWidth = rw + 18;
    ctx.stroke();

    // Main runway asphalt (cleanly masks taxiway centerlines crossing onto runway)
    ctx.strokeStyle = palette.night > 0.45 ? "#131C2A" : "#5E6063";
    ctx.lineWidth = rw;
    ctx.stroke();

    ctx.translate(r.start[0], r.start[1]);
    ctx.rotate(r.angRad);
    const len = r.lengthM;
    const halfW = rw * 0.45;

    // Subtle rubber skid marks in touchdown zones
    ctx.fillStyle = palette.night > 0.45 ? "rgba(8, 12, 18, 0.45)" : "rgba(38, 42, 48, 0.28)";
    ctx.fillRect(240, -rw * 0.2, 260, rw * 0.4);
    ctx.fillRect(len - 500, -rw * 0.2, 260, rw * 0.4);

    // Continuous white edge lines
    ctx.strokeStyle = "rgba(246, 249, 255, 0.80)";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(8, -halfW);
    ctx.lineTo(len - 8, -halfW);
    ctx.moveTo(8, halfW);
    ctx.lineTo(len - 8, halfW);
    ctx.stroke();

    // Dashed centerline (begins cleanly after runway designators)
    ctx.setLineDash([36, 28]);
    ctx.lineWidth = 3.0;
    ctx.beginPath();
    ctx.moveTo(215, 0);
    ctx.lineTo(len - 215, 0);
    ctx.stroke();
    ctx.setLineDash([]);

    // Threshold piano-key stripes at both ends (ICAO standard 8+ bars)
    ctx.fillStyle = "rgba(248, 251, 255, 0.92)";
    for (const endX of [16, len - 64]) {
      for (let k = -4; k <= 4; k++) {
        if (k === 0) continue;
        ctx.fillRect(endX, k * (rw * 0.095) - 1.7, 46, 3.4);
      }
    }

    // Touchdown aiming blocks + crisp TDZ pairs (well clear of centerline)
    for (const tdX of [330, len - 392]) {
      ctx.fillRect(tdX, -rw * 0.30, 58, 9);
      ctx.fillRect(tdX, rw * 0.30 - 9, 58, 9);
    }
    for (const tdzX of [450, 550, len - 490, len - 590]) {
      ctx.fillRect(tdzX, -rw * 0.26, 24, 3.8);
      ctx.fillRect(tdzX, rw * 0.26 - 3.8, 24, 3.8);
    }

    // Painted ICAO stacked runway designations (e.g. "16" above "R") facing approaching pilots
    const drawDesignator = (label: string, xPos: number, rotRad: number): void => {
      if (!label) return;
      const m = label.match(/^(\d+)([LRC]?)$/);
      const num = m ? m[1] : label;
      const side = m ? m[2] : "";
      ctx.save();
      ctx.translate(xPos, 0);
      ctx.rotate(rotRad);
      ctx.fillStyle = "rgba(248, 251, 255, 0.92)";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      if (side) {
        ctx.font = '700 22px "IBM Plex Mono", monospace';
        ctx.fillText(num, 0, -11);
        ctx.font = '700 17px "IBM Plex Mono", monospace';
        ctx.fillText(side, 0, 12);
      } else {
        ctx.font = '700 24px "IBM Plex Mono", monospace';
        ctx.fillText(num, 0, 0);
      }
      ctx.restore();
    };
    drawDesignator(r.endLabelA, 124, Math.PI / 2);
    drawDesignator(r.endLabelB, len - 124, -Math.PI / 2);

    ctx.restore();
  }

  /** One boarding bridge: raised box tube, rotundas at the joints, a wheeled leg under the long span. */
  private drawBridge(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    cast: ShadowCast,
    line: readonly Pt[],
    t: ReturnType<AirportMapLayer["tones"]>,
    px: number
  ): void {
    const up = camera.upVector();
    const view = camera.towardViewer();
    const inkWidth = Math.max(0.14, 0.8 * px);
    const style = {
      top: t.bridgeTop,
      sideLit: shade(t.bridgeSide, 1.12),
      sideDark: t.bridgeSide,
      ink: t.ink,
      inkWidth,
    };
    const segs: Array<{ a: Pt; b: Pt; depth: number; len: number }> = [];
    for (let i = 0; i + 1 < line.length; i++) {
      const a = line[i];
      const b = line[i + 1];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 0.5) continue;
      segs.push({ a, b, len, depth: camera.depthOf((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) });
    }
    if (segs.length === 0) return;

    // Legs first (they stand under the tube)
    const longest = segs.reduce((p, q) => (q.len > p.len ? q : p));
    ctx.strokeStyle = shade(t.bridgeSide, 0.7);
    ctx.lineCap = "butt";
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (const p of [
      [longest.a[0] + (longest.b[0] - longest.a[0]) * 0.72, longest.a[1] + (longest.b[1] - longest.a[1]) * 0.72],
    ]) {
      ctx.moveTo(p[0], p[1]);
      ctx.lineTo(p[0] + up.ux * BRIDGE_Z0, p[1] + up.uy * BRIDGE_Z0);
    }
    ctx.stroke();

    segs.sort((p, q) => p.depth - q.depth);
    for (const s of segs) {
      const dx = (s.b[0] - s.a[0]) / s.len;
      const dy = (s.b[1] - s.a[1]) / s.len;
      const ring = boxRing((s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2, dx, dy, s.len, 3.3);
      drawPrism(ctx, ring, BRIDGE_Z0, BRIDGE_Z1, up, view, cast, style);
    }

    // Rotundas at both ends and at real bends only (a fixed link meets the wall without one)
    for (let i = this.fixedLinkLines.has(line) ? 1 : 0; i < line.length; i++) {
      const p = line[i];
      if (i > 0 && i < line.length - 1) {
        const a = line[i - 1];
        const c = line[i + 1];
        const turn = Math.abs(
          Math.atan2(
            (p[0] - a[0]) * (c[1] - p[1]) - (p[1] - a[1]) * (c[0] - p[0]),
            (p[0] - a[0]) * (c[0] - p[0]) + (p[1] - a[1]) * (c[1] - p[1])
          )
        );
        if (turn < 0.3) continue;
      }
      const bx = p[0] + up.ux * BRIDGE_Z0;
      const by = p[1] + up.uy * BRIDGE_Z0;
      const tx = p[0] + up.ux * (BRIDGE_Z1 + 0.3);
      const ty = p[1] + up.uy * (BRIDGE_Z1 + 0.3);
      ctx.strokeStyle = t.bridgeSide;
      ctx.lineCap = "round";
      ctx.lineWidth = 3.9;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.fillStyle = t.bridgeTop;
      ctx.strokeStyle = t.ink;
      ctx.lineWidth = inkWidth;
      ctx.beginPath();
      ctx.arc(tx, ty, 1.95, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  private drawParkedAircraft(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    cast: ShadowCast
  ): void {
    // Once the 3D aircraft models have arrived, parked aircraft are drawn by drawParkedModels instead.
    if (this.parkedModelsReady) return;
    const up = camera.upVector();
    const liftM = 4.6;
    for (const s of this.parkedStands) {
      const sz = (s.heavy ? AIRFRAME.heavy.halfLen : AIRFRAME.narrow.halfLen) / 0.88;
      // Ground shadow
      ctx.save();
      ctx.translate(s.x + cast.dx * liftM, s.y + cast.dy * liftM);
      ctx.rotate(s.headingRad);
      ctx.fillStyle = `rgba(10, 18, 28, ${(0.28 * cast.strength).toFixed(2)})`;
      this.traceMiniPlane(ctx, sz);
      ctx.fill();
      ctx.restore();

      // Airframe docked at gate
      ctx.save();
      ctx.translate(s.x + up.ux * liftM, s.y + up.uy * liftM);
      ctx.rotate(s.headingRad);

      // Wings
      ctx.fillStyle = palette.night > 0.45 ? "#899BB0" : "#DCE3EB";
      this.traceMiniPlane(ctx, sz);
      ctx.fill();

      // Fuselage
      ctx.fillStyle = palette.night > 0.45 ? shade(s.fuselageColor, 0.78) : s.fuselageColor;
      ctx.beginPath();
      ctx.ellipse(0, 0, sz * 0.85, sz * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();

      // Tail fin livery
      drawTailPattern(ctx, s.livery.pattern, -sz * 0.84, -sz * 0.09, sz * 0.28, sz * 0.18, s.tailColor, s.livery.tailAccent);

      // Night tail logo floodlight + cabin strip
      if (palette.night > 0.35) {
        ctx.fillStyle = `rgba(255, 232, 175, ${(0.55 * palette.night).toFixed(2)})`;
        ctx.fillRect(-sz * 0.45, -sz * 0.04, sz * 0.85, sz * 0.08);
      }
      ctx.restore();
    }
  }

  /** True when the 3D models used for parked aircraft are loaded (part of the static cache key). */
  get parkedModelsReady(): boolean {
    const lib = sharedModelSprites().library;
    return this.parkedStands.every((s) => Boolean(lib.get(s.aircraft?.aircraftType ? aircraftModel(s.aircraft.aircraftType) : s.heavy ? "aircraft-b77w" : "aircraft-a321")));
  }

  /** Part of the static cache key, so the fallback is replaced after async loading. */
  get landmarkModelsReady(): boolean {
    // The relief overlay is part of the same static key: the ground layer is baked once more when it
    // has loaded, so the hills appear without polling every frame.
    if (!this.terrainSettled) return false;
    const lib = sharedModelSprites().library;
    const names = [this.towerModel?.model, ...this.extraTowers.map((t) => t.model)];
    return names.every((name) => !name || Boolean(lib.get(name)));
  }

  /**
   * The planned gate stands, read only. Tests use it to prove that a gateboard
   * docks its real airframe at the mapped gate, and that dropping the board
   * restores the decorative plan exactly.
   */
  standSnapshot(): Array<{ gateRef?: string; aircraft?: GateboardAircraft; decorative: boolean; x: number; y: number; heavy: boolean; occupied: boolean; livery: AirlineLivery }> {
    return this.stands.map(({ gateRef, aircraft, decorative, x, y, heavy, occupied, livery }) =>
      ({ gateRef, aircraft, decorative, x, y, heavy, occupied, livery }));
  }

  /** What is actually parked, for the HUD and tests: board airframes and any decorative ones. */
  parkingSummary(): { authority: "merged" | "board"; docked: GateboardAircraft[]; decorative: number } {
    return {
      authority: this.parkingAuthority,
      docked: this.parkedStands.flatMap((s) => s.aircraft ? [s.aircraft] : []),
      decorative: this.parkedStands.filter((s) => s.decorative).length,
    };
  }

  /** Aircraft actually docked by a gateboard (the decorative occupancy is not included). */
  dockedAircraft(): GateboardAircraft[] {
    return this.parkedStands.flatMap((s) => s.aircraft ? [s.aircraft] : []);
  }

  /** All planned stand world anchors keyed by normalized OSM gateRef (for taxiway routing). */
  standAnchors(): Map<string, { x: number; y: number; headingRad: number }> {
    const out = new Map<string, { x: number; y: number; headingRad: number }>();
    for (const s of this.stands) {
      const key = normalizeGateRef(s.gateRef);
      if (key && !out.has(key)) out.set(key, { x: s.x, y: s.y, headingRad: s.headingRad });
    }
    return out;
  }

  /** Docked gateboard stands with world positions for the collection drawer & focus jump. */
  dockedStands(): Array<{ id: string; gateRef?: string; aircraft: GateboardAircraft; x: number; y: number }> {
    const out: Array<{ id: string; gateRef?: string; aircraft: GateboardAircraft; x: number; y: number }> = [];
    for (const s of this.parkedStands) {
      if (!s.aircraft) continue;
      const gate = s.gateRef ?? s.aircraft.gate;
      out.push({
        id: `docked:${s.aircraft.ident}:${gate}`,
        gateRef: s.gateRef,
        aircraft: s.aircraft,
        x: s.x,
        y: s.y,
      });
    }
    return out;
  }

  /** Aircraft parked at the gates as real 3D models (screen space, call after the static layer). */
  /**
   * Animated apron GSE vehicles. Painted with the parked aircraft, before the baked building layer,
   * so a terminal standing in front covers them: drawn after it they landed on the T1/T2 roofs.
   */
  drawGroundVehicles(ctx: CanvasRenderingContext2D, camera: DioramaCamera, nowSec: number): void {
    if (camera.zoom >= 0.16) {
      ctx.save();
      for (const gse of this.gseLoops) {
        const pt = this.sampleLoop(gse.pts, (nowSec * gse.speed + gse.phase) % 1);
        const p = camera.worldToScreen(pt.x, pt.y, 1.5);
        if (p.sx < -20 || p.sx > camera.viewportW + 20 || p.sy < -20 || p.sy > camera.viewportH + 20) {
          continue;
        }
        ctx.save();
        ctx.translate(p.sx, p.sy);
        // The camera's own ground projection, not `angRad + camera.rotation`: the rotation term alone
        // ignores the pitch, so on the tilted apron the vehicles stayed level with the screen edges
        // while the stands ran at about -15 deg ("the green and yellow look level with the screen edges
        // instead of lined up with the stands... the heading isn't rotated into the scene's frame").
        // Parked aircraft already use this call, which is why their heading looked right.
        // Same conversion the level view uses: the ground vector through the camera, then the pitch
        // applied to its y. World y runs north (up) while screen y runs down, so the screen-space angle
        // is the negation; without both steps the vehicles leaned the opposite way to the stand lines
        // (a 4x crop measured them at 8-10 deg clockwise against lead-ins rising 16-20 deg).
        const gd = camera.toScreenGround(Math.cos(pt.angRad), Math.sin(pt.angRad));
        ctx.rotate(Math.atan2(-(gd.y * camera.pitch), gd.x));
        // A 5 m tug in the terminal close view. The old 9.5 px cap kept it near 7 px even at zoom 11,
        // and the terminal review could not read it as a vehicle at all ("the service loops don't read
        // clearly at this zoom").
        // Readable at the terminal close views. At 13 px per metre a 5 m tug is ~65 px, but the review
        // still could not pick one out ("the vehicles are very small... barely visible, and the amber
        // dot can't be seen"), so the cap is lifted and a thin dark outline holds the shape.
        const len = Math.max(5, Math.min(30, 20 * camera.zoom));
        const wid = Math.max(3, Math.min(14, 9 * camera.zoom));
        // Contact shadow: the vehicle's own rectangle, turned with the body, shifted by one shared
        // screen direction. A fixed screen-aligned box kept the direction right but plainly did not
        // belong to the body ("the orange stands upright yet its shadow is a flat level box"; "a real
        // shadow is the vehicle's own outline shifted"). The offset is rotated back by the vehicle
        // heading so every shadow lands the same way on screen.
        {
          const rot = Math.atan2(-(gd.y * camera.pitch), gd.x);
          const ox = wid * 0.55;
          const oy = wid * 0.9;
          const lx = ox * Math.cos(-rot) - oy * Math.sin(-rot);
          const ly = ox * Math.sin(-rot) + oy * Math.cos(-rot);
          ctx.fillStyle = "rgba(24,30,38,0.20)";
          ctx.beginPath();
          ctx.roundRect(-len / 2 + lx, -wid / 2 + ly, len, wid, 1);
          ctx.fill();
        }
        ctx.fillStyle = gse.color;
        ctx.beginPath();
        ctx.roundRect(-len / 2, -wid / 2, len, wid, 1);
        ctx.fill();
        ctx.strokeStyle = "rgba(18,24,32,0.55)";
        ctx.lineWidth = Math.max(0.8, Math.min(2, 0.14 * wid));
        ctx.stroke();
        // Blinking amber GSE roof beacon
        if (Math.sin(nowSec * 8 + gse.phase * 20) > 0.25) {
          ctx.fillStyle = "#FFC83D";
          ctx.beginPath();
          ctx.arc(0, 0, Math.max(1.2, wid * 0.45), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      ctx.restore();
    }

  }

  drawParkedModels(ctx: CanvasRenderingContext2D, camera: DioramaCamera, palette: ResolvedMapPalette): void {
    if (!this.parkedModelsReady) return;
    const sprites = sharedModelSprites();
    const night = palette.night > 0.35;
    const ppm = quantisePpm(Math.min(8, Math.max(0.6, camera.zoom * 2)));
    const order = [...this.parkedStands].sort((a, b) => camera.depthOf(a.x, a.y) - camera.depthOf(b.x, b.y));
    for (const s of order) {
      // Decorative stands yield to live ADS-B ground aircraft on the same spot.
      if (s.decorative && this.liveGroundPoints.length > 0) {
        const pad = s.heavy ? 36 : 24;
        if (this.liveGroundPoints.some((g) => Math.hypot(g.x - s.x, g.y - s.y) < g.r + pad)) continue;
      }
      const p = camera.worldToScreen(s.x, s.y);
      if (p.sx < -160 || p.sx > camera.viewportW + 160 || p.sy < -160 || p.sy > camera.viewportH + 160) continue;
      const d = camera.toScreenGround(Math.cos(s.headingRad), Math.sin(s.headingRad));
      const baked = sprites.get(s.aircraft?.aircraftType ? aircraftModel(s.aircraft.aircraftType) : s.heavy ? "aircraft-b77w" : "aircraft-a321", {
        angle: Math.atan2(d.y, d.x),
        pitch: camera.pitch,
        lift: camera.lift,
        ppm,
        colors: { fuselage: s.livery.fuselage, belly: s.livery.belly, tail: s.livery.tail, tailAccent: s.livery.tailAccent, wings: s.livery.wings, engine: s.livery.engine },
        tailPattern: s.livery.pattern,
        livery: `${s.fuselageColor}${s.tailColor}${s.livery.pattern}${s.livery.tailAccent}`,
        night,
      });
      if (!baked) continue;
      const sz = baked.radius * 2 * camera.zoom;
      ctx.drawImage(baked.sprite as CanvasImageSource, p.sx - sz / 2, p.sy - sz / 2, sz, sz);
    }
  }

  /**
   * Compact FlightAware live gate callsign pills drawn in the overhead layer (above terminals
   * and boarding bridges so building roofs never clip a gate pill).
   */
  private drawLiveGateBadges(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    avoidLabels: readonly LabelCandidate[]
  ): void {
    if (camera.zoom < 0.42) return;
    const badges: Array<{ sx: number; sy: number; text: string }> = [];
    for (const s of this.parkedStands) {
      if (!s.aircraft) continue;
      const p = camera.worldToScreen(s.x, s.y, 10);
      if (p.sx < -120 || p.sx > camera.viewportW + 120 || p.sy < -60 || p.sy > camera.viewportH + 60) continue;
      const label = s.aircraft.iata || s.aircraft.ident;
      const gateTag = s.gateRef ?? s.aircraft.gate;
      badges.push({
        sx: p.sx,
        sy: p.sy - Math.max(14, Math.min(26, (s.heavy ? 24 : 18) * camera.zoom)),
        text: gateTag ? `${label} · ${gateTag}` : label,
      });
    }
    if (badges.length === 0) return;
    const ov = sceneOverlay(palette.night, palette.dusk);
    ctx.save();
    ctx.font = '600 10px "IBM Plex Mono", monospace';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const placed: Array<[number, number, number, number]> = avoidLabels.map((l) => [
      l.px - l.width / 2 - 3,
      l.py - l.height / 2 - 2,
      l.px + l.width / 2 + 3,
      l.py + l.height / 2 + 2,
    ]);
    for (const b of badges) {
      const tw = ctx.measureText(b.text).width;
      const bw = tw + 14;
      const bh = 16;
      const x0 = b.sx - bw / 2;
      const y0 = b.sy - bh / 2;
      if (placed.some(([ax0, ay0, ax1, ay1]) => x0 < ax1 + 4 && x0 + bw + 4 > ax0 && y0 < ay1 + 3 && y0 + bh + 3 > ay0)) {
        continue;
      }
      placed.push([x0, y0, x0 + bw, y0 + bh]);
      ctx.fillStyle = ov.panel;
      ctx.strokeStyle = ov.accent;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(x0, y0, bw, bh, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = ov.accent;
      ctx.beginPath();
      ctx.arc(x0 + 6, b.sy, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = ov.textPrimary;
      ctx.fillText(b.text, b.sx + 3.5, b.sy + 0.3);
    }
    ctx.restore();
  }

  private traceMiniPlane(ctx: CanvasRenderingContext2D, sz: number): void {
    ctx.beginPath();
    ctx.moveTo(sz * 0.84, 0);
    ctx.lineTo(sz * 0.12, -sz * 0.12);
    ctx.lineTo(-sz * 0.24, -sz * 0.88);
    ctx.lineTo(-sz * 0.38, -sz * 0.84);
    ctx.lineTo(-sz * 0.16, -sz * 0.11);
    ctx.lineTo(-sz * 0.56, -sz * 0.09);
    ctx.lineTo(-sz * 0.84, -sz * 0.33);
    ctx.lineTo(-sz * 0.88, 0);
    ctx.lineTo(-sz * 0.84, sz * 0.33);
    ctx.lineTo(-sz * 0.56, sz * 0.09);
    ctx.lineTo(-sz * 0.16, sz * 0.11);
    ctx.lineTo(-sz * 0.38, sz * 0.84);
    ctx.lineTo(-sz * 0.24, sz * 0.88);
    ctx.lineTo(sz * 0.12, sz * 0.12);
    ctx.closePath();
  }

  private drawSignatureControlTower(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    cast: ShadowCast,
    mode: "shadow" | "body"
  ): void {
    const [tx, ty] = this.towerPos;
    const up = camera.upVector();
    const h = this.towerHeight;
    const rBase = 12;
    const rCab = 21;

    if (mode === "shadow") {
      // Long dramatic sun shadow of every tower (static ground layer)
      this.drawTowerShadow(ctx, cast, tx, ty, h, this.towerModel?.shadowWidth ?? rBase * 1.4);
      // A model replacing a mapped building (shadowWidth 0) keeps that footprint's swept shadow instead.
      for (const t of this.extraTowers) if (t.shadowWidth > 0) this.drawTowerShadow(ctx, cast, t.x, t.y, t.height, t.shadowWidth);
      return;
    }
    if (this.towerModel) {
      this.drawTowerModel(ctx, camera, palette, cast, this.towerModel, tx, ty);
      return;
    }

    ctx.save();
    // Concrete tapered shaft
    ctx.strokeStyle = palette.night > 0.45 ? "#384B66" : "#CFC8BA";
    ctx.lineWidth = rBase * 1.5;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(tx + up.ux * (h * 0.86), ty + up.uy * (h * 0.86));
    ctx.stroke();

    // Elevated glass ATC cab
    const cabX = tx + up.ux * h;
    const cabY = ty + up.uy * h;
    ctx.fillStyle = palette.night > 0.45 ? "#1D384F" : "#779CB5";
    ctx.beginPath();
    ctx.arc(cabX, cabY, rCab, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = palette.night > 0.45 ? "#7CCDE0" : "#F8F6F0";
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Glowing ATC interior at night
    if (palette.night > 0.3) {
      ctx.fillStyle = `rgba(110, 224, 210, ${(0.55 * palette.night).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(cabX, cabY, rCab * 0.62, 0, Math.PI * 2);
      ctx.fill();
    }

    // Tower roof cap
    const capX = tx + up.ux * (h + 8);
    const capY = ty + up.uy * (h + 8);
    ctx.fillStyle = palette.night > 0.45 ? "#49607E" : "#EFECE4";
    ctx.beginPath();
    ctx.arc(capX, capY, rCab * 0.72, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawTowerShadow(ctx: CanvasRenderingContext2D, cast: ShadowCast, x: number, y: number, h: number, width: number): void {
    ctx.save();
    ctx.strokeStyle = `rgba(10, 18, 28, ${(0.36 * cast.strength).toFixed(2)})`;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + cast.dx * h, y + cast.dy * h);
    ctx.stroke();
    ctx.restore();
  }

  /** A baked tower model on the static block layer, or its honest low-detail stand-in. */
  private drawTowerModel(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    cast: ShadowCast,
    tower: AirportTowerModel,
    tx: number,
    ty: number
  ): void {
    ctx.save();
    const night = palette.night > 0.35;
    const d = camera.toScreenGround(1, 0);
    const baked = sharedModelSprites().get(tower.model, {
      angle: Math.atan2(d.y, d.x), pitch: camera.pitch, lift: camera.lift,
      ppm: quantisePpm(Math.min(8, Math.max(0.6, camera.zoom * 2))),
      night, shadow: false, lit: night && tower.lit === true,
      colors: night ? tower.nightColors : undefined,
    });
    if (baked) {
      // Undo only the ground-plane linear transform, preserving the cache's DPR.
      ctx.translate(tx, ty);
      ctx.rotate(-camera.rotation);
      ctx.scale(1, 1 / camera.pitch);
      ctx.drawImage(baked.sprite as CanvasImageSource, -baked.radius, -baked.radius, baked.radius * 2, baked.radius * 2);
      ctx.restore();
      return;
    }
    const up = camera.upVector();
    const view = camera.towardViewer();
    for (const part of tower.fallback) {
      const [w, dpt, z0, z1] = part.box;
      drawPrism(ctx, boxRing(tx, ty, 1, 0, w, dpt), z0, z1, up, view, cast, part.colors);
    }
    ctx.restore();
  }

  /**
   * Animated per-frame lighting & airfield life:
   * - Apron floodlight pools at night
   * - Runway edge lights, threshold red/green bars, 4-lamp PAPI, sequenced ALS rabbit strobes
   * - Rotating green/white ATC tower airport beacon
   * - Animated miniature GSE apron vehicles with amber hazard beacons
   */
  /**
   * Warm apron floodlight pools under the masts, drawn BEFORE the block layer.
   *
   * Pool centres are the parked stands, and no stand is inside a building footprint (51 of 51 checked
   * on Dubai). What the 2026-12-11 night review saw - "the pools sit on or across the long concourse
   * bodies at y 440-465" - is the 45-degree projection: a terminal body rises on screen and covers the
   * apron in front of it. Drawn with `drawProps` (after the blocks) the glow therefore landed on the
   * roofs; drawn first, the body covers the part of the pool that belongs behind it and the pool stays
   * where it belongs, on the stand side.
   */
  drawApronPools(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    nightGlowArg?: number
  ): void {
    const nightGlow = nightGlowArg ?? Math.max(palette.night, palette.dusk * 0.72);
    if (nightGlow < 0.1) return;
    ctx.save();
    for (let i = 0; i < this.parkedStands.length; i++) {
      const s = this.parkedStands[i];
      const p = camera.worldToScreen(s.x, s.y, 0);
      if (p.sx < -80 || p.sx > camera.viewportW + 80 || p.sy < -80 || p.sy > camera.viewportH + 80) continue;
      const rad = Math.max(9, Math.min(72, 105 * camera.zoom));
      const g = ctx.createRadialGradient(p.sx, p.sy, 1, p.sx, p.sy, rad);
      g.addColorStop(0, `rgba(255, 236, 190, ${(0.60 * nightGlow).toFixed(3)})`);
      g.addColorStop(0.45, `rgba(255, 224, 158, ${(0.26 * nightGlow).toFixed(3)})`);
      g.addColorStop(1, "rgba(255, 224, 152, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(p.sx, p.sy, rad, rad * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawProps(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    nowSec: number
  ): void {
    const nightGlow = Math.max(palette.night, palette.dusk * 0.72);

    if (nightGlow < 0.1) return;

    ctx.save();

    // 2. Warm apron floodlight pools are drawn by `drawApronPools`, which the scene calls between the
    // ground pass and the block layer so terminal bodies cover the part of a pool that stands behind
    // them. Calling it here as well double-drew every pool: the first preview measured warm pixels
    // 577 -> 841 in the T3 roof band, brighter at the core and wider at the edge.

    // 3. Runway edge lights, threshold bars, PAPI 4-lamp glide indicators & ALS rabbit strobes
    for (const r of this.runways) {
      const cos = Math.cos(r.angRad);
      const sin = Math.sin(r.angRad);
      const nx = -sin * (r.widthM * 0.54);
      const ny = cos * (r.widthM * 0.54);

      const steps = Math.max(8, Math.floor(r.lengthM / 170));
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const wx = r.start[0] + (r.end[0] - r.start[0]) * t;
        const wy = r.start[1] + (r.end[1] - r.start[1]) * t;
        const isEndZone = i <= 1 || i >= steps - 1;
        const col = isEndZone ? "#F5B94A" : "#F0F6FF";

        for (const side of [-1, 1]) {
          const p = camera.worldToScreen(wx + nx * side, wy + ny * side, 1);
          if (p.sx < -10 || p.sx > camera.viewportW + 10 || p.sy < -10 || p.sy > camera.viewportH + 10) {
            continue;
          }
          // Reviews of the night scenes read the runway lights as oversized and dominant, so the
          // halo and core are smaller and dimmer than the first cut.
          ctx.fillStyle = col;
          ctx.globalAlpha = 0.16 * nightGlow;
          ctx.beginPath();
          ctx.arc(p.sx, p.sy, 2.9, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 0.78 * nightGlow;
          ctx.beginPath();
          ctx.arc(p.sx, p.sy, 1.15, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Threshold green/red bar lights. Green marks the approach threshold and red the departure end,
      // and which of `start`/`end` that is depends on how OSM happened to order the way's nodes - not on
      // the geometry. Paris CDG draws 09L/27R with its start node at the EAST end (bearing 265, the
      // other three at 85), so the hardcoded `start = green` painted its east end green while its
      // neighbours' east ends were red: the 2026-12-11 review measured exactly that. Key the colour to
      // the direction the runway number points instead.
      // Real-airport image can't be fetched here, so the rule used is the runway's own number: a runway
      // named e.g. 09/27 points its 09 end roughly east (90 deg). Whichever END is closer in bearing to
      // the first designator's heading gets the green approach lights; the other gets red. When the ref
      // carries no usable number, fall back to `start` = green as before.
      const firstNum = /^(\d{2})/.exec(r.ref ?? "");
      const headingDeg = firstNum ? Number(firstNum[1]) * 10 : null;
      const bearingOf = (from: [number, number], to: [number, number]): number => {
        const dx = (to[0] - from[0]) * Math.cos((from[1] * Math.PI) / 180);
        const dy = to[1] - from[1];
        return ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
      };
      const angDiff = (a: number, b: number): number => {
        const d = Math.abs(((a - b + 540) % 360) - 180);
        return d;
      };
      const startIsApproach =
        headingDeg === null
          ? true
          : angDiff(bearingOf(r.start, r.end), headingDeg) <= angDiff(bearingOf(r.end, r.start), headingDeg);
      for (const endPt of [r.start, r.end]) {
        for (let k = -2; k <= 2; k++) {
          const p = camera.worldToScreen(
            endPt[0] + (-sin * k * r.widthM) * 0.22,
            endPt[1] + (cos * k * r.widthM) * 0.22,
            1
          );
          const isApproachEnd = startIsApproach ? endPt === r.start : endPt === r.end;
          ctx.fillStyle = isApproachEnd ? "#4ADE9B" : "#FF6B5E";
          ctx.globalAlpha = 0.88 * nightGlow;
          ctx.beginPath();
          ctx.arc(p.sx, p.sy, 1.7, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 4-lamp PAPI (2 white + 2 red on-glidepath) beside touchdown zone
      const papiBaseX = r.start[0] + cos * 360 - sin * (r.widthM * 0.95);
      const papiBaseY = r.start[1] + sin * 360 + cos * (r.widthM * 0.95);
      for (let k = 0; k < 4; k++) {
        const px = papiBaseX - sin * k * 14;
        const py = papiBaseY + cos * k * 14;
        const p = camera.worldToScreen(px, py, 1.5);
        ctx.fillStyle = k < 2 ? "#FFFFFF" : "#FF4D4F";
        ctx.globalAlpha = 0.92 * nightGlow;
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // Approach lighting: steady white barrettes on the extended centre line, with a sequenced
      // flasher running toward the threshold (a lone bright dot in the grass read as a stray light).
      const rabbitIdx = Math.floor(nowSec * 10) % 7;
      // Approach lighting at BOTH ends, because a two-way runway has a landing direction at each end
      // (07C/25C and 07R/25L in Frankfurt are used both ways, so each end carries the lights for
      // landings in that direction). The one exception is a runway that is departure-only at one end:
      // there a barrette row belongs nowhere, and the first attempt at this fix - keeping only the
      // first end - was wrong for exactly that reason ("it cut the west end on 07C but the east end on
      // 07R ... These are regressions because 07C/25C and 07R/25L take landings from both directions").
      // Frankfurt's 18 is departure-only to the north, and its barrette row there ran across the cargo
      // apron, a service road and the tree belt.
      const noRowAtStart = new Set(this.departureOnlyNorthRunways).has(r.ref ?? "");
      const noRowAtEnd = new Set(this.departureOnlySouthRunways).has(r.ref ?? "");
      const dirs: number[] = [];
      if (!noRowAtStart) dirs.push(-1);
      if (!noRowAtEnd) dirs.push(1);
      for (const dir of dirs) {
        const anchor = dir === -1 ? r.start : r.end;
        for (let k = 1; k <= 7; k++) {
          const dist = k * 85;
          const wx = anchor[0] + dir * cos * dist;
          const wy = anchor[1] + dir * sin * dist;
          const p = camera.worldToScreen(wx, wy, 2);
          if (p.sx < -20 || p.sx > camera.viewportW + 20 || p.sy < -20 || p.sy > camera.viewportH + 20) continue;
          ctx.fillStyle = "#F4F7FF";
          ctx.globalAlpha = 0.52 * nightGlow;
          for (const off of [-1, 0, 1]) {
            const q = camera.worldToScreen(wx - sin * off * 5, wy + cos * off * 5, 2);
            ctx.beginPath();
            ctx.arc(q.sx, q.sy, 0.95, 0, Math.PI * 2);
            ctx.fill();
          }
          if (7 - k === rabbitIdx) {
            const g = ctx.createRadialGradient(p.sx, p.sy, 0.5, p.sx, p.sy, 4.6);
            g.addColorStop(0, `rgba(255, 255, 255, ${(0.55 * nightGlow).toFixed(3)})`);
            g.addColorStop(1, "rgba(255, 255, 255, 0)");
            ctx.globalAlpha = 1;
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(p.sx, p.sy, 4.6, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }
    ctx.globalAlpha = 1;

    // Lit landmarks: warm ground glow round a glowing dome, lit tower cab and its red obstruction lamp.
    const models: Array<{ m: AirportTowerModel; x: number; y: number }> = [
      ...(this.towerModel ? [{ m: this.towerModel, x: this.towerPos[0], y: this.towerPos[1] }] : []),
      ...this.extraTowers.map((t) => ({ m: t as AirportTowerModel, x: t.x, y: t.y })),
    ];
    for (const { m, x, y } of models) {
      if (m.nightHalo) {
        const c = camera.worldToScreen(x, y, m.height * 0.4);
        const rad = m.nightHalo * camera.zoom;
        if (c.sx > -rad && c.sx < camera.viewportW + rad && c.sy > -rad && c.sy < camera.viewportH + rad) {
          const g = ctx.createRadialGradient(c.sx, c.sy, rad * 0.2, c.sx, c.sy, rad);
          g.addColorStop(0, `rgba(255, 214, 150, ${(0.22 * nightGlow).toFixed(3)})`);
          g.addColorStop(1, "rgba(255, 214, 150, 0)");
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.ellipse(c.sx, c.sy, rad, rad * camera.pitch + m.height * camera.lift * camera.zoom * 0.5, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (m.cabZ) {
        const cab = camera.worldToScreen(x, y, m.cabZ);
        const rad = Math.max(6, 16 * camera.zoom);
        const g = ctx.createRadialGradient(cab.sx, cab.sy, 1, cab.sx, cab.sy, rad);
        g.addColorStop(0, `rgba(150, 236, 222, ${(0.55 * nightGlow).toFixed(3)})`);
        g.addColorStop(1, "rgba(150, 236, 222, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cab.sx, cab.sy, rad, 0, Math.PI * 2);
        ctx.fill();
        // Steady-burning red obstruction lamp on the roof (slow pulse keeps it readable, not a strobe).
        const top = camera.worldToScreen(x, y, m.height + 0.8);
        const pulse = 0.75 + 0.25 * Math.sin(nowSec * 1.6);
        ctx.globalAlpha = 0.95 * nightGlow * pulse;
        ctx.fillStyle = "#FF4A3D";
        ctx.beginPath();
        ctx.arc(top.sx, top.sy, Math.max(1.4, 2.2 * Math.min(1, camera.zoom)), 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }

    if (!this.towerModel) {
      // 4. Rotating civilian airport beacon on top of Control Tower (alternating green & white flash)
      const beaconPos = camera.worldToScreen(this.towerPos[0], this.towerPos[1], this.towerHeight + 12);
      const spin = nowSec * 2.2;
      const isGreen = Math.sin(spin) >= 0;
      const flash = Math.pow(Math.abs(Math.sin(spin)), 2.2);
      const beaconColor = isGreen ? "#4ADE9B" : "#FFFFFF";
      const glowR = 14 + flash * 16;
      const bg = ctx.createRadialGradient(beaconPos.sx, beaconPos.sy, 1, beaconPos.sx, beaconPos.sy, glowR);
      bg.addColorStop(0, isGreen ? `rgba(74, 222, 155, ${(0.75 * nightGlow * flash).toFixed(3)})` : `rgba(255, 255, 255, ${(0.85 * nightGlow * flash).toFixed(3)})`);
      bg.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(beaconPos.sx, beaconPos.sy, glowR, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.95 * nightGlow;
      ctx.fillStyle = beaconColor;
      ctx.beginPath();
      ctx.arc(beaconPos.sx, beaconPos.sy, 2.4 + flash * 1.4, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private sampleLoop(pts: readonly Pt[], frac: number): { x: number; y: number; angRad: number } {
    const segs = pts.length - 1;
    const scaled = frac * segs;
    const i = Math.min(segs - 1, Math.floor(scaled));
    const f = scaled - i;
    const a = pts[i];
    const b = pts[i + 1];
    return {
      x: a[0] + (b[0] - a[0]) * f,
      y: a[1] + (b[1] - a[1]) * f,
      angRad: Math.atan2(b[1] - a[1], b[0] - a[0]),
    };
  }

  /**
   * Place the runway, terminal and tower names for this frame, kept off the given screen obstacles
   * (HUD panels, in CSS pixels). Planned before the aircraft are drawn so flight tags can keep off
   * these names; `drawOverhead` then paints exactly this placement.
   */
  planOverheadLabels(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    obstacles: readonly { left: number; top: number; right: number; bottom: number }[] = []
  ): LabelCandidate[] {
    const candidates: LabelCandidate[] = [];
    ctx.save();
    ctx.font = '600 12px "IBM Plex Sans", "IBM Plex Sans KR", sans-serif';
    const W = camera.viewportW;
    const H = camera.viewportH;
    const onScreen = (q: { sx: number; sy: number }): boolean => q.sx >= 40 && q.sx <= W - 40 && q.sy >= 40 && q.sy <= H - 40;
    // Screen boxes of large baked landmarks (Jewel's dome): other labels are moved off them.
    const modelBoxes = this.extraTowers.filter((t) => t.footprint).map((t) => {
      const r = Math.max(t.footprint![0], t.footprint![1]) * camera.zoom;
      const base = camera.worldToScreen(t.x, t.y, 0);
      const top = camera.worldToScreen(t.x, t.y, t.height);
      return { id: t.id, x1: base.sx - r, x2: base.sx + r, y1: top.sy - r * camera.pitch, y2: base.sy + r * camera.pitch };
    });
    const hitsModel = (id: string, x: number, y: number, w: number, h: number): boolean =>
      modelBoxes.some((m) => m.id !== id && x - w / 2 < m.x2 && x + w / 2 > m.x1 && y - h / 2 < m.y2 && y + h / 2 > m.y1);
    const centre = camera.screenToWorld(W / 2, H / 2);
    // Fallback spots per label, tried in order when the first spot is taken.
    const alts = new Map<string, Array<{ sx: number; sy: number }>>();
    for (const lm of this.landmarks) {
      const extra = this.extraTowers.find((t) => t.id === lm.id);
      // The row was fixed at 34 m for every terminal and concourse. Dubai's Concourse C is a 10 m
      // low-rise, so a 34 m lift put its name 45 px above its own roof - measured at (627,488) with
      // the concourse at (560-695, 520-535) - and the review kept calling it "on the open taxiway"
      // however the anchor was fixed. The lift now follows the building: its own roof height plus a
      // small clearance, capped so a tall terminal still keeps its name above the roofline.
      const roofH = (() => {
        const box = this.labelOwnFootprint(lm.id);
        const b = this.buildings.find((q) => q.pts.length >= 3 && pointInPolygon(lm.x, lm.y, q.pts));
        void box;
        return b ? (b.height ?? 10) : 10;
      })();
      const z =
        lm.kind === "station"
          ? this.towerHeight + 16
          : extra
            ? extra.height + 14
            : lm.kind === "tower"
              ? 74
              : lm.kind === "terminal" || lm.kind === "concourse"
                ? Math.min(34, roofH + 6)
                : 6;
      let p = camera.worldToScreen(lm.x, lm.y, z);
      if (lm.kind === "runway") {
        // A runway label named exactly after its runway follows the view along the centre line,
        // so a long runway whose midpoint is off screen is still named where it is visible.
        const named = this.runways.find((r) => r.ref && lm.en === `Runway ${r.ref}`);
        // A label placed on a mapped centre line (any name) keeps that runway for its fallback spots.
        const rw = named ?? this.runways.find((r) => segmentDistance(lm.x, lm.y, r.start, r.end) < 60);
        if (rw) {
          const along: Array<{ q: { sx: number; sy: number }; d: number }> = [];
          for (let i = 1; i < 32; i++) {
            const f = i / 32;
            // Fallback spots of a placed label stay off the touchdown-zone bars at both ends.
            if (!named && (f < 0.22 || f > 0.78)) continue;
            const wx = rw.start[0] + (rw.end[0] - rw.start[0]) * f;
            const wy = rw.start[1] + (rw.end[1] - rw.start[1]) * f;
            const q = camera.worldToScreen(wx, wy, z);
            if (!onScreen(q)) continue;
            along.push({ q, d: named ? Math.hypot(wx - centre.wx, wy - centre.wy) : Math.hypot(wx - lm.x, wy - lm.y) });
          }
          along.sort((a, b) => a.d - b.d);
          if (along.length) {
            if (named || !onScreen(p)) {
              p = along[0].q;
              along.shift();
            }
            // Taken spot: slide along the same centre line, never off it.
            alts.set(lm.id, along.map((a) => a.q));
          }
        }
      }
      if (!onScreen(p)) continue;
      const text = pickLocale(lm.en, lm.ko);
      const tw = ctx.measureText(text).width + 14;
      if (hitsModel(lm.id, p.sx, p.sy, tw, 19)) {
        // Over a landmark model standing behind it: name it at its own foot instead.
        const foot = camera.worldToScreen(lm.x, lm.y, 0);
        const alt = { sx: foot.sx, sy: foot.sy + 16 };
        if (onScreen(alt) && !hitsModel(lm.id, alt.sx, alt.sy, tw, 19)) p = alt;
      }
      if (lm.kind !== "runway") {
        // A terminal or tower name crowded by another: try above/below, then sideways, not dropped.
        // Four vertical spots were not enough at SFO's overview, where "Terminal 3 (United Hub)" lost
        // its place to the neighbouring terminal names and vanished entirely - the review read that as
        // "Terminal 3 does not exist" (2026-12-10). Sideways spots sit over the terminal's own apron,
        // which is emptier than the label row.
        const near = [
          { sx: p.sx, sy: p.sy - 22 }, { sx: p.sx, sy: p.sy + 22 },
          { sx: p.sx, sy: p.sy - 40 }, { sx: p.sx, sy: p.sy + 40 },
          { sx: p.sx - 46, sy: p.sy - 22 }, { sx: p.sx + 46, sy: p.sy - 22 },
          { sx: p.sx - 46, sy: p.sy + 22 }, { sx: p.sx + 46, sy: p.sy + 22 },
          { sx: p.sx, sy: p.sy - 58 }, { sx: p.sx, sy: p.sy + 58 },
        ]
          .filter((q) => onScreen(q) && !hitsModel(lm.id, q.sx, q.sy, tw, 19));
        alts.set(lm.id, near);
      }
      candidates.push({
        id: lm.id,
        text,
        px: p.sx,
        py: p.sy,
        // A label has to be able to sit on the building it names. Dubai's Concourse C roof projects to
        // 133 x 10 px at the default view, and Terminal 1's to 109 x 16, while the label row is 19 px
        // tall - so "Concourse C" could never be placed on its own roof and the review kept measuring it
        // "on the open taxiway" (2026-12-11, three fix attempts on the anchor logic all failed, because
        // the anchor was never the problem). Row height and width now follow what the building can hold.
        width: tw,
        height: (() => {
          const box = this.labelOwnFootprint(lm.id);
          if (!box) return 19;
          const h = box[3] - box[1];
          // Only a roof too thin to hold a full row shrinks its label; everything else keeps 19 px so
          // the HUD clearance behaves exactly as before.
          return h >= 15 ? 19 : Math.max(9, h);
        })(),
        // Runway names rank with terminals so a runway does not lose its label to a lower-value POI
        // when space is short. The Istanbul wide view showed only 2 of 3 runways labelled because the
        // third lost its spot (2026-07 review).
        priority:
          lm.kind === "terminal" || lm.kind === "concourse" || lm.kind === "runway"
            ? 550
            : lm.kind === "station"
              ? 480
              : lm.kind === "tower"
                ? 400
                : 320,
        isSelected: false,
        // A runway name is drawn centred on its own pavement, so the white centreline and edge
        // lines cut through the digits unless something solid sits behind the text
        // (2026-07 Heathrow review).
        pill: lm.kind === "runway",
      });
    }

    // Highest priority first; a label whose spot is taken tries its fallback spots before it is dropped.
    const placed: LabelCandidate[] = [];
    // HUD panels count as taken space, so a name is never drawn half under the side panel.
    const boxes: Array<[number, number, number, number]> = obstacles.map((o) => [o.left, o.top, o.right, o.bottom]);
    this.lastLabelCamera = camera;
    const pad = 8;
    // A long name near the screen edge slides inward so it is never cut by the edge.
    const inView = (c: LabelCandidate, q: { sx: number; sy: number }) => ({
      sx: Math.max(c.width / 2 + 4, Math.min(W - c.width / 2 - 4, q.sx)),
      sy: Math.max(c.height / 2 + 4, Math.min(H - c.height / 2 - 4, q.sy)),
    });
    for (const c of [...candidates].sort((a, b) => b.priority - a.priority)) {
      // Stay on the building. A terminal name that is pushed off its own footprint no longer names
      // anything: the 2026-12-11 Dubai review measured "Concourse C ... sits on bare taxiway or apron
      // with no building under it", and measuring the app camera showed the building at (629,532) on
      // screen with its label 88 px above it - pushed there by the above/below/sideways fallbacks, which
      // move a name 22, 40 or 58 px at a time whenever a neighbour is in the way.
      //
      // The fallbacks stay, but a name that names a building may only use a spot that is still over
      // that building's own screen footprint (or within a label height of it). If no such spot is free
      // the name is drawn at its anchor and allowed to overlap a neighbour, which is a far smaller error
      // than naming empty sand.
      const lmKey = this.landmarks.find((l) => l.id === c.id)?.kind;
      const anchored = lmKey === "terminal" || lmKey === "concourse" || lmKey === "tower";
      const footprint = anchored ? this.labelOwnFootprint(c.id) : null;
      const staysOnBuilding = (q: { sx: number; sy: number }): boolean => {
        if (footprint === null) return true;
        const m = 14; // a label row is 19 px tall, so its own height of slack is fair
        return q.sx >= footprint[0] - m && q.sx <= footprint[2] + m && q.sy >= footprint[1] - m && q.sy <= footprint[3] + m;
      };
      // A name that names a building prefers its own anchor over any fallback, even a cramped one: the
      // anchor is ON the building by construction, while a fallback is a guess that can land on empty
      // ground. The 2026-12-11 Dubai review measured that drift ("Concourse C ... about 35 px north of the
      // nearest concourse; there is no building under it") after the anchor lost its spot to a neighbour.
      // Overlap with a neighbour is the smaller error and is accepted here; fallbacks are used only when
      // the anchor itself is off its building.
      const anchorPoint = inView(c, { sx: c.px, sy: c.py });
      const anchorOnBuilding = footprint !== null && staysOnBuilding(anchorPoint);
      const free = (footprint !== null ? [anchorPoint, ...(alts.get(c.id) ?? [])] : [...(alts.get(c.id) ?? [])])
        .map((q) => inView(c, q))
        .filter(staysOnBuilding)
        .filter((q) => {
          const x1 = q.sx - c.width / 2 - pad, x2 = q.sx + c.width / 2 + pad;
          const y1 = q.sy - c.height / 2 - pad, y2 = q.sy + c.height / 2 + pad;
          // The building's OWN anchor is exempt from the LABEL collision test: it is the only spot
          // guaranteed to be over that building, so losing it to a neighbour is what put "Concourse C" on
          // empty ground 40 px north of its concourse. A slightly overlapping label pair is the smaller
          // error. HUD panels stay blocking (`airport-label-clearance` caught the first version of this
          // exemption at Heathrow: "Terminal 5 (BA Hub) under a panel").
          //
          // What "slightly" cost, measured 2026-12-11: Istanbul's "Pier D" drew straight through
          // "Istanbul Airport Terminal" (Pier D x 803-879 y 484-496, Terminal x 722-859 y 499-505, a
          // 3 px gap against an 8 px pad), and GRU's cargo and T2 names ran together at (486-492,
          // 381-388). Two labels both ranked 550 are not "slightly" overlapping - they are unreadable.
          // The exemption now applies only when the anchor leaves the neighbour at least its own pad,
          // so a genuinely crowded pair still resolves through the fallback spots.
          const hudBlocked = obstacles.some((o) => x1 < o.right && x2 > o.left && y1 < o.bottom && y2 > o.top);
          if (hudBlocked) return false;
          const clear = !boxes.some((b) => x1 < b[2] && x2 > b[0] && y1 < b[3] && y2 > b[1]);
          if (anchorOnBuilding && q.sx === anchorPoint.sx && q.sy === anchorPoint.sy) {
            // The anchor may sit tight against a neighbour, but not on top of it.
            const tight = boxes.some((b) => {
              const gap = 2;
              return x1 < b[2] - gap && x2 > b[0] + gap && y1 < b[3] - gap && y2 > b[1] + gap;
            });
            return !tight;
          }
          return clear;
        })
        // Anchor first, then nearest fallback: without this the anchor can still lose to a nearer alt.
        .sort((a, b) => {
          const da = a.sx === anchorPoint.sx && a.sy === anchorPoint.sy ? -1 : Math.hypot(a.sx - c.px, a.sy - c.py);
          const db = b.sx === anchorPoint.sx && b.sy === anchorPoint.sy ? -1 : Math.hypot(b.sx - c.px, b.sy - c.py);
          return da - db;
        });
      // A name that cannot fit only on its own roofline may take a spot anywhere that is NOT over a
      // different named building: better a short hop off the roof than a name on someone else's hall or
      // no name at all. That is what let Concourse C share the frame with "Terminal 1 & Concourse D",
      // whose footprint overlaps it on screen at a 30-degree view.
      const lmHere = this.landmarks.find((l) => l.id === c.id);
      const overOtherBuilding = (q: { sx: number; sy: number }): boolean => {
        if (!lmHere) return false;
        for (const other of this.landmarks) {
          if (other.id === c.id) continue;
          if (other.kind !== "terminal" && other.kind !== "concourse") continue;
          const box = this.labelOwnFootprint(other.id);
          if (box === null) continue;
          if (q.sx >= box[0] && q.sx <= box[2] && q.sy >= box[1] && q.sy <= box[3]) return true;
        }
        return false;
      };
      // Falling back to the anchor is only allowed when the anchor itself is clear: the HUD panels are
      // part of `boxes`, so forcing a crowded anchor would draw a name under the side panel
      // (`airport-label-clearance` exists to prevent exactly that). If the anchor is taken too, the name
      // is dropped, as before.
      const anchorFree =
        free.length === 0 && footprint !== null
          ? !boxes.some((b) => {
              const q = inView(c, { sx: c.px, sy: c.py });
              const x1 = q.sx - c.width / 2 - pad, x2 = q.sx + c.width / 2 + pad;
              const y1 = q.sy - c.height / 2 - pad, y2 = q.sy + c.height / 2 + pad;
              return x1 < b[2] && x2 > b[0] && y1 < b[3] && y2 > b[1];
            })
          : false;
      // Second chance: any free fallback spot that is not sitting over another named building.
      const offOthers = [...(alts.get(c.id) ?? [])]
        .map((q) => inView(c, q))
        .filter((q) => !overOtherBuilding(q))
        .filter((q) => !boxes.some((b) => {
          const x1 = q.sx - c.width / 2 - pad, x2 = q.sx + c.width / 2 + pad;
          const y1 = q.sy - c.height / 2 - pad, y2 = q.sy + c.height / 2 + pad;
          return x1 < b[2] && x2 > b[0] && y1 < b[3] && y2 > b[1];
        }))
        .sort((a, b) => Math.hypot(a.sx - c.px, a.sy - c.py) - Math.hypot(b.sx - c.px, b.sy - c.py));
      const spot = free[0] ?? (anchorFree ? inView(c, { sx: c.px, sy: c.py }) : undefined) ?? offOthers[0];
      if (!spot) continue;
      boxes.push([spot.sx - c.width / 2 - pad, spot.sy - c.height / 2 - pad, spot.sx + c.width / 2 + pad, spot.sy + c.height / 2 + pad]);
      placed.push({ ...c, px: spot.sx, py: spot.sy });
    }
    ctx.restore();
    return placed;
  }

  /** Screen bounding box of the building a landmark label sits in, or null if it sits in none. */
  private labelOwnFootprint(id: string): [number, number, number, number] | null {
    const lm = this.landmarks.find((l) => l.id === id);
    if (!lm) return null;
    let box: [number, number, number, number] | null = null;
    for (const b of this.buildings) {
      if (b.pts.length < 3) continue;
      if (!pointInPolygon(lm.x, lm.y, b.pts)) continue;
      // Roof height included. The label is drawn lifted by the building's roof height, so a
      // ground-only box puts it ABOVE the body at a 45-degree tilt and the "stay on your own building"
      // test then rejects every on-roof spot: the 2026-12-11 production review measured "Concourse C
      // label at (592-662, 488) sits on bare ground between taxiways, about 35 px north of the nearest
      // concourse". Projecting the footprint at the same lift the label uses keeps the two in step.
      const up = this.lastLabelCamera?.upVector() ?? { ux: 0, uy: 0 };
      const lift = (b.height ?? 0) + 6;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const q of b.pts) {
        const s = this.lastLabelCamera?.worldToScreen(q[0] + up.ux * lift, q[1] + up.uy * lift, 0);
        if (!s) continue;
        minX = Math.min(minX, s.sx); maxX = Math.max(maxX, s.sx);
        minY = Math.min(minY, s.sy); maxY = Math.max(maxY, s.sy);
      }
      if (Number.isFinite(minX)) box = [minX, minY, maxX, maxY];
      break;
    }
    return box;
  }

  /** Camera of the label pass in progress, so a helper can project a building footprint. */
  private lastLabelCamera: DioramaCamera | null = null;

  drawOverhead(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    planned?: readonly LabelCandidate[]
  ): void {
    const placed = planned ?? this.planOverheadLabels(ctx, camera);
    this.drawLiveGateBadges(ctx, camera, palette, placed);
    ctx.save();
    ctx.font = '600 12px "IBM Plex Sans", "IBM Plex Sans KR", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    // Plain text with a halo: no box, so labels do not cover the model underneath.
    ctx.lineJoin = "round";
    ctx.lineWidth = 3.6;
    ctx.strokeStyle = palette.labelHalo;
    ctx.fillStyle = palette.labelText;
    for (const lbl of placed) {
      if (lbl.pill) {
        // Solid plate under a runway name. The halo alone left the centreline dashes visible
        // between the glyphs, because the pavement behind the text is the brightest surface here.
        // Tight to the text: a plate with 5 px padding plus an extra two rows was taller than the
        // runway strip, so it spilled onto the grass and hid about 60 % of the pavement width
        // (review of the first plate). The vertical padding is now 1 px and the alpha 0.88.
        // `lbl.width` already carries the label's own padding (the collision box is padded too), so a
        // further 4 px each side left about 10 px of empty plate beside the text (review: "loose
        // horizontally, reads as a sticker"). 1 px keeps the plate as wide as the glyphs.
        // Measured best at padX 1 / padY 1 (7.5 in review). A tighter inset scored 5 because the
        // plate then spilled onto the grass on both sides: the label row itself is taller than the
        // runway band at this zoom, so padding cannot fix it without shrinking the text.
        const padX = 1;
        const padY = 1;
        ctx.save();
        ctx.fillStyle = palette.night > 0.5 ? "rgba(11, 21, 35, 0.9)" : "rgba(246, 248, 250, 0.88)";
        ctx.beginPath();
        ctx.roundRect(
          lbl.px - lbl.width / 2 - padX,
          lbl.py - lbl.height / 2 + padY,
          lbl.width + padX * 2,
          lbl.height - padY * 2,
          3
        );
        ctx.fill();
        ctx.restore();
      }
      // A label that had to shrink to fit its roof shrinks its type with it, or the text overflows the
      // row the placement reserved.
      const size = Math.max(7, Math.round((lbl.height - 2) * 12 / 19));
      ctx.font = `600 ${size}px "IBM Plex Sans", "IBM Plex Sans KR", sans-serif`;
      ctx.strokeText(lbl.text, lbl.px, lbl.py + 0.5);
      ctx.fillText(lbl.text, lbl.px, lbl.py + 0.5);
    }
    ctx.restore();
  }

  /** Buildings, boarding bridges and the tower, painted back to front. */
  private drawBlocks(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    cast: ShadowCast,
    t: ReturnType<AirportMapLayer["tones"]>,
    px: number
  ): void {
    const up = camera.upVector();
    const view = camera.towardViewer();
    const items: Array<{ depth: number; draw: () => void }> = [];
    for (const b of this.buildings) {
      if (b.pts.length < 3 || b.replaced) continue;
      items.push({
        depth: camera.depthOf(b.cx, b.cy),
        draw: () => this.drawBuilding(ctx, camera, palette, cast, b, t, px),
      });
    }
    if (!this.bridgeAnchors) {
      const rings = this.buildings.map((b) => b.pts);
      this.bridgeAnchors = this.bridgeLines.map((line) => {
        const a = line[0];
        const z = line[line.length - 1];
        const ha = nearestOnPolys(a, rings);
        const hz = nearestOnPolys(z, rings);
        if (!ha || !hz) return { b: -1, ox: 0, oy: 0 };
        const nearIsA = ha.d <= hz.d;
        const h = nearIsA ? ha : hz;
        const far = nearIsA ? z : a;
        return { b: h.poly, ox: far[0] - h.x, oy: far[1] - h.y };
      });
    }
    for (let i = 0; i < this.bridgeLines.length; i++) {
      const line = this.bridgeLines[i];
      const anchor = this.bridgeAnchors[i];
      let depth = -Infinity;
      for (const p of line) depth = Math.max(depth, camera.depthOf(p[0], p[1]));
      if (anchor.b >= 0) {
        // In front of its own building when it leaves toward the viewer, behind it otherwise.
        const home = this.buildings[anchor.b];
        const front = anchor.ox * view.vx + anchor.oy * view.vy > 0;
        depth = camera.depthOf(home.cx, home.cy) + (front ? 0.01 : -0.01);
      }
      items.push({ depth, draw: () => this.drawBridge(ctx, camera, cast, line, t, px) });
    }
    for (const jb of this.jetBridges) {
      if (!jb.closed || jb.pts.length < 3) continue;
      const ring = openRing(jb.pts);
      const [cx, cy] = centroid(ring);
      items.push({
        depth: camera.depthOf(cx, cy),
        draw: () =>
          drawPrism(ctx, ring, BRIDGE_Z0, BRIDGE_Z1, up, view, cast, {
            top: t.bridgeTop,
            sideLit: shade(t.bridgeSide, 1.12),
            sideDark: t.bridgeSide,
            ink: t.ink,
            inkWidth: Math.max(0.14, 0.8 * px),
          }),
      });
    }
    const rings = this.buildings.map((b) => ({ pts: b.pts, depth: camera.depthOf(b.cx, b.cy) }));
    // Only footprints the tower can actually overlap on screen (within its projected height) are considered.
    const upLen = Math.hypot(up.ux, up.uy);
    const towerDepth = (x: number, y: number, h: number) =>
      slenderDrawDepth(x, y, rings, view, camera.depthOf(x, y), h * upLen + 20);
    items.push({
      depth: towerDepth(this.towerPos[0], this.towerPos[1], this.towerModel?.height ?? this.towerHeight),
      draw: () => this.drawSignatureControlTower(ctx, camera, palette, cast, "body"),
    });
    for (const tower of this.extraTowers) {
      items.push({
        depth: towerDepth(tower.x, tower.y, tower.height),
        draw: () => this.drawTowerModel(ctx, camera, palette, cast, tower, tower.x, tower.y),
      });
    }
    items.sort((a, b) => a.depth - b.depth);
    for (const it of items) it.draw();
  }

  private drawBuilding(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    cast: ShadowCast,
    b: ExtrudedAirportBuilding,
    t: ReturnType<AirportMapLayer["tones"]>,
    px: number
  ): void {
    const up = camera.upVector();
    const view = camera.towardViewer();
    const night = palette.night;
    const h = b.height;
    const ux = up.ux * h;
    const uy = up.uy * h;
    const pts = b.pts;
    const inkWidth = Math.max(0.3, px);

    // A cargo shed keeps the building style but takes plain wall tones. The review of #384, which
    // suppressed only the glass band, measured the result as "swapping a glazed band for a flat blue
    // slab still reads as a facade band, and a heavier one", because the glass COLOUR reaches the
    // front through these wall tones as well; the same review said "if the front face is drawn in the
    // building's normal wall or concrete colour instead of the glass blue, I'd expect pr to land
    // around 7-7.5".
    const glazedWall = b.glass && !b.isCargo;
    const wallLit = glazedWall ? t.glassLit : b.isTerminal ? t.plainWall : shade(palette.building, 0.96);
    const wallDark = glazedWall ? t.glassDark : b.isTerminal ? shade(t.plainWall, 0.84) : shade(palette.building, 0.74);
    const mullions: number[] = [];
    const detail = b.glass && camera.zoom >= 0.45;

    const ccw = signedArea(pts) > 0;
    ctx.lineJoin = "round";
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const c = pts[(i + 1) % pts.length];
      const ex = c[0] - a[0];
      const ey = c[1] - a[1];
      const nx = ccw ? ey : -ey;
      const ny = ccw ? -ex : ex;
      if (nx * view.vx + ny * view.vy <= 0) continue;

      const len = Math.hypot(ex, ey) || 1;
      const lit = (-nx * cast.dx - ny * cast.dy) / len > 0;
      const band = (k0: number, k1: number, color: string): void => {
        ctx.beginPath();
        ctx.moveTo(a[0] + ux * k0, a[1] + uy * k0);
        ctx.lineTo(c[0] + ux * k0, c[1] + uy * k0);
        ctx.lineTo(c[0] + ux * k1, c[1] + uy * k1);
        ctx.lineTo(a[0] + ux * k1, a[1] + uy * k1);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
      };
      band(0, 1, lit ? wallLit : wallDark);
      // Every terminal (not only the glazed halls) shows lit floors after dark. Pixel checks of the
      // preview showed a 0.42 wash only reaching about (135,116,57) on a dark wall, which still reads
      // as unlit, so the band is stronger and gets window panes like the glazed halls.
      if (!b.glass && b.isTerminal && night > 0.22 && len >= 10) {
        // A faint wash just outside the front wall, so the building spills light onto the apron
        // instead of ending in a hard trim line (2026-12-07 review: "no glow on the facade or the
        // ground around it").
        ctx.save();
        ctx.globalAlpha = 0.5 * night;
        ctx.strokeStyle = "rgba(255, 206, 140, 0.5)";
        ctx.lineWidth = Math.max(4, 14 * camera.zoom);
        ctx.lineJoin = "round";
        ctx.beginPath();
        ctx.moveTo(a[0] + ux * 0.3, a[1] + uy * 0.3);
        ctx.lineTo(c[0] + ux * 0.3, c[1] + uy * 0.3);
        ctx.stroke();
        ctx.restore();
        // 2026-12-07 Dubai night review: "the only windows are a broken strip of pale grey-white
        // cells, cool grey-blue, not amber". The band was too narrow and too cool to read as a lit
        // terminal, so it is wider, warmer, and much stronger on the wall behind it.
        band(0.10, 0.66, `rgba(255, 205, 132, ${(0.52 + 0.42 * night).toFixed(3)})`);
        const panes = Math.min(24, Math.max(3, Math.floor(len / 11)));
        ctx.fillStyle = `rgba(255, 206, 134, ${(0.92 * night).toFixed(2)})`;
        for (let k = 0; k < panes; k++) {
          const f0 = 0.14 + (0.5 * k) / panes;
          const f1 = 0.14 + (0.5 * (k + 1)) / panes - 0.012;
          ctx.beginPath();
          ctx.moveTo(a[0] + ex * f0 + ux * 0.16, a[1] + ey * f0 + uy * 0.16);
          ctx.lineTo(a[0] + ex * f1 + ux * 0.16, a[1] + ey * f1 + uy * 0.16);
          ctx.lineTo(a[0] + ex * f1 + ux * 0.62, a[1] + ey * f1 + uy * 0.62);
          ctx.lineTo(a[0] + ex * f0 + ux * 0.62, a[1] + ey * f0 + uy * 0.62);
          ctx.closePath();
          ctx.fill();
        }
      }
      if (b.isCargo) {
        // A freight shed's front is loading doors, not glazing. #387 neutralised the wall tone and the
        // review measured it worse ("roof and walls read as one grey mass, the stepped south edge
        // loses definition, and nothing replaces the lost warmth", 6.5 -> 6.0), so the warmth stays and
        // the wanted feature is added instead: "make the south wall band plainer (fewer window-like
        // ribs, maybe a few large dock-door blocks)". One low band of door-width panels along the
        // ground floor, spaced by a deterministic 11 m pitch so a shed reads as a shed at diorama
        // scale without turning into a striped office front.
        // Doors read faint at the first size: the review of that build said "the doors are too faint
        // at this zoom ... make the panels about twice as tall, nearly the full height of the strip,
        // so they read as roller doors ... give them a bit more contrast, or a lighter frame". So they
        // run almost the full band height (0.06-0.44 of the wall) with a darker fill and a light frame
        // line, which is what separates a roller door from wall cladding at 1 px/m.
        const storey = b.height <= 0 ? 12 : b.height;
        // At zoom 2.2 the facade is ~1 px/m, so a 9 m door is 9 px and reads as a dot. The reviews kept
        // calling it "a dashed band", so the doors take the full shed height instead of a 9 m slice:
        // a freight dock door on a 12-15 m shed really does run most of the wall.
        const doorTop = Math.min(0.62, 14 / storey);
        // Three review passes on this: faint, then "a bit like a dashed band". The remaining advice was
        // "lighten the fill to a mid slate or blue-grey rather than near-black ... add one or two lighter
        // horizontal lines (a slat hint or a top header strip) inside each door ... group the doors into
        // bays of 3 or 4 with a wider pier between groups". So the fill is lighter, each door gets a
        // header line, and the rhythm is broken every fourth door.
        // "Their uneven widths and solid black fill make them look more like a dashed barcode strip
        // than framed roller doors, so evenly spaced, slightly lighter doors with a thin frame or slat
        // lines would read better" - so the pitch is fixed at 9 m with identical door width, the fill
        // lifts to a mid slate, and the frame plus slat lines carry the definition.
        const doorBand = shade(t.plainWall, 0.70);
        const doorEdge = shade(t.plainWall, 0.98);
        const doorSlat = shade(t.plainWall, 0.58);
        const doors = Math.max(1, Math.round(len / 9));
        for (let k = 0; k < doors; k++) {
          const bay = 9 / len;
          const f0 = (k + 0.22) * bay;
          const f1 = (k + 0.78) * bay;
          ctx.beginPath();
          ctx.moveTo(a[0] + ex * f0 + ux * 0.04, a[1] + ey * f0 + uy * 0.04);
          ctx.lineTo(a[0] + ex * f1 + ux * 0.04, a[1] + ey * f1 + uy * 0.04);
          ctx.lineTo(a[0] + ex * f1 + ux * doorTop, a[1] + ey * f1 + uy * doorTop);
          ctx.lineTo(a[0] + ex * f0 + ux * doorTop, a[1] + ey * f0 + uy * doorTop);
          ctx.closePath();
          ctx.fillStyle = doorBand;
          ctx.fill();
          ctx.strokeStyle = doorEdge;
          ctx.lineWidth = inkWidth * 0.8;
          ctx.stroke();
          // Roller-door header: one darker line across the top eighth of each door.
          ctx.strokeStyle = doorSlat;
          ctx.beginPath();
          ctx.moveTo(a[0] + ex * f0 + ux * (doorTop * 0.86), a[1] + ey * f0 + uy * (doorTop * 0.86));
          ctx.lineTo(a[0] + ex * f1 + ux * (doorTop * 0.86), a[1] + ey * f1 + uy * (doorTop * 0.86));
          ctx.stroke();
        }
      }
      if (b.glass && !b.isCargo) {
        band(0, 0.13, lit ? t.base : shade(t.base, 0.84));
        band(0.62, 1, lit ? t.fascia : shade(t.fascia, 0.86));
        // Lit concourse glazing at night: a warm wash plus windows one by one, so a long hall reads
        // as lit rooms rather than one glowing slab.
        if (night > 0.22 && len >= 14) {
          band(0.14, 0.62, `rgba(255, 206, 140, ${(0.46 * night).toFixed(2)})`);
          const panes = Math.min(30, Math.max(3, Math.floor(len / 10)));
          ctx.fillStyle = `rgba(255, 214, 150, ${(0.85 * night).toFixed(2)})`;
          for (let k = 0; k < panes; k++) {
            const f0 = 0.18 + (0.38 * k) / panes;
            const f1 = 0.18 + (0.38 * (k + 1)) / panes - 0.012;
            ctx.beginPath();
            ctx.moveTo(a[0] + ex * f0 + ux * 0.2, a[1] + ey * f0 + uy * 0.2);
            ctx.lineTo(a[0] + ex * f1 + ux * 0.2, a[1] + ey * f1 + uy * 0.2);
            ctx.lineTo(a[0] + ex * f1 + ux * 0.55, a[1] + ey * f1 + uy * 0.55);
            ctx.lineTo(a[0] + ex * f0 + ux * 0.55, a[1] + ey * f0 + uy * 0.55);
            ctx.closePath();
            ctx.fill();
          }
        }
        if (detail && len >= 9) {
          const count = Math.floor(len / 7.5);
          for (let k = 1; k <= count; k++) {
            const f = k / (count + 1);
            const mx = a[0] + ex * f;
            const my = a[1] + ey * f;
            mullions.push(mx + ux * 0.13, my + uy * 0.13, mx + ux * 0.62, my + uy * 0.62);
          }
          mullions.push(a[0] + ux * 0.37, a[1] + uy * 0.37, c[0] + ux * 0.37, c[1] + uy * 0.37);
          mullions.push(a[0] + ux * 0.62, a[1] + uy * 0.62, c[0] + ux * 0.62, c[1] + uy * 0.62);
        }
      }
      // Wall corner line
      ctx.strokeStyle = t.ink;
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = inkWidth;
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(a[0] + ux, a[1] + uy);
      ctx.moveTo(c[0], c[1]);
      ctx.lineTo(c[0] + ux, c[1] + uy);
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(c[0], c[1]);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if (mullions.length > 0) {
      ctx.strokeStyle = night > 0.45 ? "rgba(10, 22, 36, 0.6)" : "rgba(18, 62, 86, 0.55)";
      ctx.lineWidth = Math.max(0.22, 0.75 * px);
      ctx.beginPath();
      for (let i = 0; i < mullions.length; i += 4) {
        ctx.moveTo(mullions[i], mullions[i + 1]);
        ctx.lineTo(mullions[i + 2], mullions[i + 3]);
      }
      ctx.stroke();
    }

    // Roof
    const roofPath = (): void => {
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        if (i === 0) ctx.moveTo(pts[i][0] + ux, pts[i][1] + uy);
        else ctx.lineTo(pts[i][0] + ux, pts[i][1] + uy);
      }
      ctx.closePath();
    };
    roofPath();
    const concourse = /concourse/i.test(b.name);
    ctx.fillStyle = b.glass && !b.isCargo
      ? concourse
        ? t.concourseRoof
        : t.roof
      : b.isCargo
        ? t.cargoRoof
        : b.isTerminal
          ? t.plainRoof
          : shade(palette.buildingRoof, 0.92 + b.seed * 0.14);
    ctx.fill();

    // Frankfurt T1's sawtooth shell: the hall roof is a run of shallow curved vaults along the long
    // axis, and at the airport overview it is the terminal's most recognisable feature. The operating
    // review measured its absence as "T1 is a flat footprint with no wave roof" (terminals 6/10,
    // 2026-12-10). Drawn as ribs over the roof fill, so it costs no geometry and survives the static bake.
    // SFO's International Terminal is the same idea: a long hall whose roof is a run of shallow vaults,
    // and the SFO review measured "the International Terminal ... has no wave roof" (2026-12-10). Only
    // the hall building carries it, not the boarding areas.
    const waveRoofScene =
      this.sceneId === "frankfurt-airport" ||
      (this.sceneId === "san-francisco-airport" && /international terminal/i.test(b.name ?? ""));
    if (waveRoofScene && b.isTerminal && camera.zoom >= 0.08) {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const [x, y] of pts) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      const alongX = maxX - minX >= maxY - minY;
      const span = alongX ? maxY - minY : maxX - minX;
      const run = alongX ? maxX - minX : maxY - minY;
      // 26 m spacing lands on 2.9 px at the overview and the review measured no visible change. 60 m
      // puts a seam every ~6.8 px, and the tone step doubles so each seam survives the downscale.
      const stepM = 60;
      const ribs = Math.min(24, Math.floor(run / stepM));
      if (ribs >= 2 && span > 8) {
        ctx.save();
        ctx.clip();
        ctx.strokeStyle = shade(t.roofBand, palette.night > 0.35 ? 0.72 : 0.86);
        ctx.lineWidth = Math.max(1.1, Math.min(3, 2.4 * camera.zoom * 6));
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        for (let i = 1; i < ribs; i++) {
          const f = i / ribs;
          const c = alongX ? minX + (maxX - minX) * f : minY + (maxY - minY) * f;
          // A shallow arc, not a straight line: a sawtooth shell reads as a curve from above.
          if (alongX) {
            const cx = c;
            ctx.moveTo(cx, minY);
            ctx.quadraticCurveTo(cx + span * 0.06, (minY + maxY) / 2, cx, maxY);
          } else {
            const cy = c;
            ctx.moveTo(minX, cy);
            ctx.quadraticCurveTo((minX + maxX) / 2, cy + span * 0.06, maxX, cy);
          }
        }
        ctx.stroke();
        ctx.restore();
      }
    }

    if (b.glass || b.isTerminal) {
      // Parapet: a darker band just inside the roof edge
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = b.glass && !b.isCargo ? (concourse ? t.concourseBand : t.roofBand) : shade(t.plainRoof, 0.9);
      ctx.lineWidth = Math.min(7, Math.max(3.2, 2.4 * px));
      roofPath();
      ctx.stroke();
      ctx.restore();
    }

    if (b.roofCells.length > 0 && camera.zoom >= 0.3) {
      const kinds: Array<[0 | 1, string, number, number]> = [
        [0, t.panel, 5.6, 3.6],
        [1, t.skylight, 4.2, 2.4],
      ];
      for (const [kind, color, hl, hw] of kinds) {
        ctx.fillStyle = color;
        ctx.beginPath();
        for (const c of b.roofCells) {
          if (c.kind !== kind) continue;
          const lx = c.ux * hl;
          const ly = c.uy * hl;
          const wx = -c.uy * hw;
          const wy = c.ux * hw;
          const x = c.x + ux;
          const y = c.y + uy;
          ctx.moveTo(x + lx + wx, y + ly + wy);
          ctx.lineTo(x + lx - wx, y + ly - wy);
          ctx.lineTo(x - lx - wx, y - ly - wy);
          ctx.lineTo(x - lx + wx, y - ly + wy);
          ctx.closePath();
        }
        ctx.fill();
      }
      if (camera.zoom >= 1.1) {
        // Panel seams
        ctx.strokeStyle = shade(t.panel, 1.28);
        ctx.lineWidth = Math.max(0.12, 0.6 * px);
        ctx.beginPath();
        for (const c of b.roofCells) {
          if (c.kind !== 0) continue;
          const x = c.x + ux;
          const y = c.y + uy;
          for (const k of [-0.5, 0, 0.5]) {
            ctx.moveTo(x + c.ux * 5.6 * k * 1.3 - c.uy * 3.6, y + c.uy * 5.6 * k * 1.3 + c.ux * 3.6);
            ctx.lineTo(x + c.ux * 5.6 * k * 1.3 + c.uy * 3.6, y + c.uy * 5.6 * k * 1.3 - c.ux * 3.6);
          }
          ctx.moveTo(x - c.ux * 5.6, y - c.uy * 5.6);
          ctx.lineTo(x + c.ux * 5.6, y + c.uy * 5.6);
        }
        ctx.stroke();
      }
      if (camera.zoom >= 0.5) {
        const unitStyle = {
          top: t.unit,
          sideLit: shade(t.unit, 0.86),
          sideDark: shade(t.unit, 0.68),
          ink: t.ink,
          inkWidth: Math.max(0.12, 0.6 * px),
        };
        for (const c of b.roofCells) {
          if (c.kind !== 2) continue;
          drawPrism(ctx, boxRing(c.x, c.y, c.ux, c.uy, 5.5, 3.6), h, h + 2.4, up, view, cast, unitStyle);
        }
      }
    }

    // Terminal roofs read as dead slate at night in the reviews; a warm parapet line and roof
    // floodlight wash make the hall read as a lit building from above.
    if (b.isTerminal && palette.night > 0.3) {
      ctx.save();
      roofPath();
      ctx.strokeStyle = `rgba(255, 214, 152, ${(0.5 * palette.night).toFixed(3)})`;
      ctx.lineWidth = Math.max(0.8, 2.2 * px);
      ctx.stroke();
      ctx.globalAlpha = 0.16 * palette.night;
      ctx.fillStyle = "rgba(255, 226, 176, 1)";
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.restore();
    }

    // Outline
    roofPath();
    ctx.strokeStyle = t.ink;
    ctx.globalAlpha = b.glass || b.isTerminal ? 0.85 : 0.5;
    ctx.lineWidth = inkWidth;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  /** Pick an airfield landmark (Control Tower or extruded terminal/hangar) for callout inspection. */
  pickFeature(camera: DioramaCamera, px: number, py: number): CalloutTarget | null {
    // 1. Signature ATC Control Tower
    const cab = camera.worldToScreen(this.towerPos[0], this.towerPos[1], this.towerHeight);
    if (Math.hypot(px - cab.sx, py - cab.sy) <= 24) {
      const lm = this.landmarks.find((l) => l.kind === "station");
      return {
        title: lm ? [lm.en, lm.ko] : ["ATC Control Tower", "공항 관제탑"],
        detail: [
          this.towerModel ? this.towerModel.detail[0] : `${Math.round(this.towerHeight)}m · Rotating Green/White Beacon`,
          this.towerModel ? this.towerModel.detail[1] : `높이 ${Math.round(this.towerHeight)}m · 회전 항공등대`,
        ],
        x: this.towerPos[0],
        y: this.towerPos[1],
        z: this.towerHeight + 8,
        noExaggeration: true,
      };
    }

    for (const tower of this.extraTowers) {
      const top = camera.worldToScreen(tower.x, tower.y, tower.height - 6);
      if (Math.hypot(px - top.sx, py - top.sy) <= 20) {
        const lm = this.landmarks.find((l) => l.id === tower.id);
        return {
          title: lm ? [lm.en, lm.ko] : [tower.title[0], tower.title[1]],
          detail: [tower.detail[0], tower.detail[1]],
          x: tower.x,
          y: tower.y,
          z: tower.height + 4,
          noExaggeration: true,
        };
      }
    }

    // 2. Live FlightAware-docked gate aircraft (highest priority on aprons)
    let bestLive: { stand: ParkedGateStand; d: number } | null = null;
    for (const s of this.parkedStands) {
      if (!s.aircraft) continue;
      const p = camera.worldToScreen(s.x, s.y, 4);
      const d = Math.hypot(px - p.sx, py - p.sy);
      const hitR = Math.max(16, Math.min(34, (s.heavy ? 36 : 24) * camera.zoom));
      if (d <= hitR && (!bestLive || d < bestLive.d)) bestLive = { stand: s, d };
    }
    const entry = bestLive?.stand.aircraft;
    if (bestLive && entry) {
      const stand = bestLive.stand;
      const flightLabel = entry.iata ? `${entry.iata} (${entry.ident})` : entry.ident;
      const gateText = stand.gateRef ?? entry.gate;
      const partsEn: string[] = [];
      const partsKo: string[] = [];
      if (entry.aircraftType) {
        const reg = entry.registration ? `${entry.aircraftType} · ${entry.registration}` : entry.aircraftType;
        partsEn.push(reg);
        partsKo.push(reg);
      } else if (entry.registration) {
        partsEn.push(entry.registration);
        partsKo.push(entry.registration);
      }
      if (entry.terminal) {
        const termEn = entry.terminal === "Concourse" ? "Concourse" : `T${entry.terminal}`;
        const termKo = entry.terminal === "Concourse" ? "탑승동" : `제${entry.terminal}터미널`;
        partsEn.push(termEn);
        partsKo.push(termKo);
      }
      if (entry.status) {
        partsEn.push(entry.status);
        partsKo.push(entry.status);
      }
      const offKey = String(entry.source || "").replace(/^flightaware\+/, "");
      const isMerged = String(entry.source || "").startsWith("flightaware+");
      const OFFICIAL_CARD = {
        incheon: ["Incheon Airport Official", "인천공항공사 공식 운항"],
        haneda: ["Haneda Airport Official", "하네다공항 공식 운항"],
        heathrow: ["Heathrow Airport Official", "히드로공항 공식 운항"],
        frankfurt: ["Frankfurt Airport Official", "프랑크푸르트공항 공식 운항"],
        dubai: ["Dubai Airports Official", "두바이공항 공식 운항"],
      } as const;
      const offLabel = OFFICIAL_CARD[offKey as keyof typeof OFFICIAL_CARD];
      if (offLabel) {
        partsEn.push(isMerged ? `${offLabel[0]} + FlightAware` : offLabel[0]);
        partsKo.push(isMerged ? `${offLabel[1]} + FlightAware` : offLabel[1]);
      } else {
        partsEn.push("FlightAware Gateboard");
        partsKo.push("FlightAware 실시간 게이트");
      }
      return {
        title: [`${flightLabel} · Gate ${gateText}`, `${flightLabel} · ${gateText}번 게이트`],
        detail: [partsEn.join(" · "), partsKo.join(" · ")],
        x: stand.x,
        y: stand.y,
        z: 10,
        noExaggeration: true,
      };
    }

    // 3. Extruded airport buildings & terminals (nearest to viewer first)
    const up = camera.upVector();
    const world = camera.screenToWorld(px, py);
    const ordered = [...this.buildings].sort(
      (a, b) => camera.depthOf(b.cx, b.cy) - camera.depthOf(a.cx, a.cy)
    );
    for (const b of ordered) {
      const rx = world.wx - up.ux * b.height;
      const ry = world.wy - up.uy * b.height;
      if (pointInPolygon(rx, ry, b.pts) || pointInPolygon(world.wx, world.wy, b.pts)) {
        const label =
          b.name || (b.isTerminal ? "Passenger Terminal" : b.kind === "hangar" ? "Aircraft Hangar" : "Airfield Facility");
        const koType = b.isTerminal ? "여객 터미널" : b.kind === "hangar" ? "항공기 격납고" : "공항 시설";
        return {
          title: [label, b.name || koType],
          detail: [
            `${b.isTerminal ? "Terminal" : "Airfield structure"} · ~${Math.round(b.height)}m`,
            `${koType} · 높이 약 ${Math.round(b.height)}m`,
          ],
          x: b.cx,
          y: b.cy,
          z: b.height,
          ring: b.pts,
          noExaggeration: true,
        };
      }
    }
    return null;
  }

  private tracePoly(ctx: CanvasRenderingContext2D, pts: readonly Pt[], closed: boolean): void {
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      if (i === 0) ctx.moveTo(pts[i][0], pts[i][1]);
      else ctx.lineTo(pts[i][0], pts[i][1]);
    }
    if (closed) ctx.closePath();
  }
}

/** Distance from a point to the segment a-b (world metres). */
function segmentDistance(x: number, y: number, a: readonly number[], b: readonly number[]): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2)) : 0;
  return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t);
}


/**
 * The baked relief overlay is RGBA (scripts/bake_terrain.py), and canvas `multiply` reads colour while
 * ignoring alpha, so a half-transparent dark pixel would darken the ground at full strength. Resolve
 * the alpha into the colour once - the pixel composited over white, `255 - a*(255 - c)` - and keep an
 * opaque copy at the image's own resolution. Zero coverage becomes white (no effect under multiply),
 * half coverage darkens half as much. Returns null outside a browser, where the plain image is used.
 */
function flattenOverlayAlpha(img: HTMLImageElement): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (!w || !h) return null;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true });
  if (g === null) return null;
  g.drawImage(img, 0, 0);
  try {
    const data = g.getImageData(0, 0, w, h);
    const d = data.data;
    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3] / 255;
      d[i] = 255 - a * (255 - d[i]);
      d[i + 1] = 255 - a * (255 - d[i + 1]);
      d[i + 2] = 255 - a * (255 - d[i + 2]);
      d[i + 3] = 255;
    }
    g.putImageData(data, 0, 0);
  } catch {
    return null;
  }
  return c;
}
