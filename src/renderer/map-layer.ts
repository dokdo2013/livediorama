import { bnctParking } from "./diorama/bnct-parking";
import { wetLineRuns } from "./diorama/water-line";
import { pickLocale } from "../i18n";
import type { DioramaCamera } from "../core/camera";
import type { LocalProjection, WorldPoint } from "../core/projection";
import type { ResolvedMapPalette } from "./palette";
import {
  centroid,
  estimateBuildingHeight,
  hash01,
  heightScale,
  openRing,
  pointInPolygon,
  shade,
  signedArea,
  type Pt,
} from "./diorama/geometry";
import {
  buildChain,
  drawCrosswalks,
  findCrosswalks,
  offsetPolyline,
  stitchPolylines,
  type Chain,
  type Crosswalk,
} from "./diorama/polyline";
import { drawApartmentNumber, drawRoofDetails, regionalRoofColor } from "./diorama/roofs";
import { yardMachineScale, type YardMachineKind } from "./diorama/yard-machine-scale";
import { getRegionStyle, type RegionStyle } from "../regions";
import { flashOn } from "./diorama/ambient";
import {
  pylonMembers,
  cableStayedPiers,
  layoutCableStayed,
  liftCableStayedDeck,
  pylonModelPart,
  type PylonPart,
  semiFanCables,
  type CableStayedLayout,
  type CableStayedSpec,
  type StayCable,
} from "./diorama/cable-stayed";
import {
  HARBOR_LANDMARKS,
  landmarkModelFiles,
  landmarkPoint,
  landmarkStation,
  placeLandmark,
  type PlacedLandmark,
} from "./diorama/harbor-landmarks";
import { quantisePpm, sharedModelSprites, spriteCastFor } from "./models/sprites";
import { CanalLocks } from "./diorama/canal-locks";
import { TerrainShade, canopyPattern, coverTone, mixHex, type GroundCover } from "./diorama/terrain";
import { cablePolyline, layoutSuspension, suspenders, type SuspensionLayout, type SuspensionSpec } from "./diorama/suspension";
import type { ShadowCast } from "./diorama/sun";
import { obbsOverlap, ShoreIndex, solveShipPoses, type Obb, type ShipInput, type ShipPose } from "./berth-solver";
import {
  CRANE_NIGHT_LIFT,
  CRANE_SPECS,
  HARBOUR_CRANE,
  HERITAGE_SCALE,
  planCranes,
  type CraneInput,
  type CranePlanStats,
  type PlannedCrane,
  type ProjectedTerminal,
} from "./crane-plan";
import { CRANE_SURVEY, type SurveyedCraneCode } from "../scenes/crane-survey";
import { CRANE_POLICIES, DEFAULT_CRANE_POLICY } from "../scenes/crane-terminals";
import { MAP_PALETTE_HEX } from "../design-system/tokens";
import { generateYardPart, type YardEnv } from "./diorama/yard-gen";
import { MARITIME_YARDS, yardPartMix, yardPartRings } from "../scenes/maritime-yards";
import type {
  LandmarkBuildingDef,
  LandmarkDef,
  OsmMapData,
  OsmPolygon,
  OsmSeamark,
  SceneManifest,
} from "../types/diorama";

interface ProjectedPoly {
  pts: [number, number][];
  closed?: boolean;
  kind?: string;
  /** Inner rings (islands inside a water area); painted with the even-odd rule. */
  holes?: [number, number][][];
}

interface ProjectedLandmark extends LandmarkDef {
  x: number;
  y: number;
}

// Surveyed fixed lights at the former beam origins, including breakwater heads.
// OSM nodes 6684711566, 6684759159, 8049264285, 4167256572 and 4167256573.
const BNP_FIXED_LIGHTS = new Set([
  "128.81094,35.02416", "128.80431,35.02242", "128.82514,35.01175",
  "128.78742,35.04797", "128.79386,35.04797",
]);

interface ProjectedSeamark extends OsmSeamark {
  fixedLight: boolean;
  x: number;
  y: number;
  phase: number;
}

interface ContainerStack {
  x: number;
  y: number;
  ang: number;
  color: string;
}

/** A footprint that is drawn as an extruded block (building, container stack). */
interface Prism {
  ring: Pt[];
  /** Height in meters. */
  h: number;
  cx: number;
  cy: number;
  area: number;
  /** Fixed top color (container stacks); buildings use the palette. */
  color?: string;
  /**
   * Container rows on the top face of a generated yard bay: corner `o`, edge `a` along the bay,
   * edge `b` across it (one stripe per colour).
   */
  stripes?: { o: Pt; a: Pt; b: Pt; colors: string[] };
  /** Open canopy: roof and schematic posts, never solid walls. */
  openCanopy?: boolean;
  /** Yard gantry or straddle carrier: drawn as a frame, sorted with the stacks, no block shadow. */
  gantry?: {
    ux: number; uy: number; span: number; base: number; color: string;
    model?: YardMachineKind;
    /** ASC (automated stacking crane) portal: down-drawn gantry with a gap under the girder. */
    asc?: boolean;
  };
  name?: string;
  nameKo?: string;
  kind?: string;
  levels?: number;
  /** True when the height comes from map data rather than an estimate. */
  surveyed?: boolean;
  /** Baked landmark drawn in this prism's sort slot (the extrusion is only the loading fallback). */
  landmark?: { model: string; x: number; y: number; ax: number; ay: number };
  /** Facade and roof colours carried by the map data (day tones); otherwise the palette's. */
  wallColour?: string;
  roofColour?: string;
}

interface Tree {
  cluster?: boolean;
  /** One of the smaller crowns a cluster is split into at close zoom. */
  sub?: boolean;
  x: number;
  y: number;
  h: number;
  r: number;
  tone: number;
}

/** Something on the map the user pointed at. */
export interface InspectTarget {
  id: string;
  title: [string, string];
  detail: [string, string];
  x: number;
  y: number;
  /** Height of the anchor above ground (meters, before exaggeration). */
  z: number;
  ring?: Pt[];
  /** True when z is already in drawn meters (layers that do not exaggerate height). */
  noExaggeration?: boolean;
}

interface ProjectedBridgeSpan {
  approachSW: WorldPoint;
  p1: WorldPoint;
  p2: WorldPoint;
  approachNE: WorldPoint;
}

/** Carriageway width by road class (meters). */
const ROAD_WIDTH_M = (kind: string | undefined): number =>
  kind === "motorway" || kind === "trunk" ? 15 : kind === "primary" ? 11 : kind === "tertiary" ? 6 : 8.5;

const TEU_COLORS = ["#c84b3e", "#2d6a9f", "#d89228", "#357a5c", "#4b5a72", "#b75e3c"];
/** Height of one container tier (9 ft 6 in high-cube box plus a little gap), metres. */
const TIER_M = 2.9;
/** From this zoom the yard is drawn bay by bay with container rows on top; below it as blocks. */
export const YARD_BAY_ZOOM = 0.42;

/**
 * Lowest camera zoom (pixels per metre) at which extruded building and stack prisms are drawn.
 * 0.06 keeps a 5 m shed about 0.3 px tall, so the whole overview still reads as a built-up city
 * rather than empty land; below that the prisms are sub-pixel noise.
 */
export const PRISM_MIN_ZOOM = 0.06;
/** Default machine paint per yard layout (terminals override from imagery). */
// Yard gantry colours, chroma reduced. After the container palette came down (#363) the review of
// Hamburg measured the crane booms as the loudest thing left and, when #365 toned down the dock
// STS liveries, reported that it was in fact the yard gantries that read loudest: "the orange crane
// booms are now the most saturated thing in the left half... knock crane orange back by about 15-25%
// saturation". A pixel sample of the Hamburg frame put the loudest pixels at HSV saturation 0.80,
// which is exactly these values (asc/rtg 0.74-0.79), not the STS liveries. Hue is unchanged; only
// chroma comes down, so a yard still reads as orange or yellow gantries.
const GANTRY_COLORS: Record<string, string> = { rtg: "#dbba65", asc: "#d9925e", straddle: "#d2cec3", stacker: "#dbba65" };
/** From this zoom the container rows are painted on each bay. */
const YARD_STRIPE_ZOOM = 0.5;
/**
 * Vertical exaggeration cap for quay cranes. Buildings get the full `heightScale` (2.2 at a port
 * overview), cranes were held at 1.7, so at Busan New Port's default 0.113 px/m a quay of STS cranes
 * read as "faint grey ticks ... the quay doesn't come across as the dense crane wall that is its
 * signature" (operating review 2026-12-10, cranes 5/10). The crane wall is what identifies a container
 * terminal from above, so cranes now take the same exaggeration as the buildings beside them.
 */
const CRANE_HS_MAX = 2.2;

/** Yard high-mast height (m): 30-35 m masts are usual for container yards. */
const YARD_MAST_M = 32;

/** The baked terrain overlay covers the scene bbox grown by this fraction per side (scripts/bake_terrain.py). */
export const TERRAIN_MARGIN_FRAC = 0.2;

/**
 * Facade tone for a building whose wall has no mapped colour. Deriving it from the roof alone moved
 * nothing on screen: the regional roof tints are two colours and only cover part of the buildings, so
 * most walls stayed the same tan (2026-12-07 Busan review of PR #134, "the buildings look the same").
 * The wall gets its own texture instead: a per-building value shift around the roof tone, so concrete,
 * render, tile and brick read as different materials under one light.
 */
function shadeWallFrom(roof: string, cx: number, cy: number, night: number): string {
  const v = hash01(cx * 2.7, cy * 3.9);
  // 0.66-0.96 of the roof tone by day: enough spread to separate neighbours without going dark.
  // Night walls stay a touch above the ground tone so the block still has a face: removing the casts
  // entirely left buildings blending into the dark ground with only window dots (2026-07 Singapore
  // Strait review of this change).
  const mix = night > 0.5 ? 0.56 + v * 0.3 : 0.6 + v * 0.4;
  const base = shade(roof, mix);
  // A quarter of the walls take a warm or cool cast, which is what actually breaks a tan skyline
  // (Korean port cities are concrete grey, brick, and painted render side by side). The average is
  // kept warm: an even cool shift made the facades fight the cream ground and the light ones lost
  // contrast against it (2026-12-07 Busan review of this change).
  // No cast at night. The warm and cream casts exist to break a daytime skyline of tan boxes, but
  // applied to a dark night roof tone they lifted a few walls to a flat pale grey that read as daytime
  // brightness on a night map (2026-07 Singapore Strait review: 'building blocks still have
  // light-grey, almost white, daytime-brightness walls'). Below 0.35 night the casts stay off; dusk
  // keeps a hint.
  const cast = hash01(cx * 0.4, cy * 5.1);
  const k = night > 0.5 ? 0 : night > 0.35 ? 0.4 : 1;
  if (k > 0) {
    if (cast < 0.2) return tintTowards(base, "#d3b389", 0.3 * k);
    if (cast < 0.3) return tintTowards(base, "#8fa2b6", 0.16 * k);
    if (cast < 0.36) return tintTowards(base, "#efe6d6", 0.24 * k);
  }
  return base;
}

function tintTowards(hex: string, toward: string, k: number): string {
  const a = rgbOf(hex);
  const b = rgbOf(toward);
  const r = Math.round(a[0] + (b[0] - a[0]) * k);
  const g = Math.round(a[1] + (b[1] - a[1]) * k);
  const bl = Math.round(a[2] + (b[2] - a[2]) * k);
  return `rgb(${r}, ${g}, ${bl})`;
}

function rgbOf(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
}



export class HarborMapLayer {
  readonly projection: LocalProjection;
  readonly landmarks: ProjectedLandmark[];
  private readonly sceneLandmarkBuildings: readonly LandmarkBuildingDef[];
  readonly landPolygons: ProjectedPoly[];
  readonly waterPolygons: ProjectedPoly[];
  readonly coastlines: ProjectedPoly[];
  readonly landuse: ProjectedPoly[];
  /**
   * The same polygons painted in land-use order: ground cover, then grass and parks, then built land.
   * OSM returns ways in file order, and an opaque bright grass polygon landing on the darker canopy
   * left a pale sliver that read as a pane on the terrain (2026-12-07 Panama review).
   */
  readonly landuseSorted: ProjectedPoly[];
  readonly piers: ProjectedPoly[];
  readonly breakwaters: ProjectedPoly[];
  readonly roads: ProjectedPoly[];
  /** Minor streets (residential, service): ground layer only, not traffic, lamps or yard layout. */
  minorRoads: ProjectedPoly[];
  readonly bridges: ProjectedPoly[];
  readonly railways: ProjectedPoly[];
  readonly buildings: ProjectedPoly[];
  readonly cranes: PlannedCrane[];
  /** What the crane planner kept, merged and dropped (tests and docs). */
  craneStats: CranePlanStats = { input: 0, dropped: {}, kinds: { sts: 0, harbour: 0, heritage: 0 } };
  readonly buildingPrisms: Prism[];
  readonly stackPrisms: Prism[];
  /** Generated container yard bays (close zoom) and whole blocks (far zoom). */
  readonly yardBayPrisms: Prism[] = [];
  readonly yardBlockPrisms: Prism[] = [];
  /** RTG / ASC gantries and straddle carriers over the generated blocks (close zoom only). */
  readonly yardGantryPrisms: Prism[] = [];
  /** High-mast yard lights of the generated yards. */
  readonly yardMasts: Pt[] = [];
  /** Per part: bays and blocks kept, time spent (tests and docs). */
  readonly yardStats: Array<{ key: string; bays: number; blocks: number; masts: number; ms: number }> = [];
  readonly yardLights: Array<{ x: number; y: number; r: number }>;
  /** Roads and bridges joined into long drivable chains (bridge parts carry a deck height). */
  readonly roadChains: Chain[];
  readonly railChains: Chain[];
  readonly trees: Tree[];
  readonly streetLamps: Pt[];
  /** Deck lights of the elevated roads and bridges (x, y on the ground, z deck height in metres). */
  readonly deckLamps: Array<{ x: number; y: number; z: number }>;
  readonly tunnels: ProjectedPoly[];
  readonly tallBeacons: Array<{ x: number; y: number; h: number; phase: number }>;
  readonly beamLights: Array<{ x: number; y: number; color: string; phase: number }>;
  readonly seamarks: ProjectedSeamark[];
  readonly bridgeSpan: ProjectedBridgeSpan | null;
  /** Real cable-stayed geometry (spans, stays, pylon model) when the scene records it. */
  readonly cableStayed: {
    spec: CableStayedSpec;
    layout: CableStayedLayout;
    /** Stay cables of the south-west and the north-east pylon. */
    cables: [StayCable[], StayCable[]];
    piers: WorldPoint[];
    model: string | null;
  } | null;
  /** Baked landmarks of this scene (src/renderer/diorama/harbor-landmarks.ts), placed on their sites. */
  readonly harborLandmarks: PlacedLandmark[];
  /** Canal lock flights (walls, gates, towing locomotives) when the scene records them. */
  readonly canalLocks: CanalLocks | null;
  /** Measured suspension bridge (towers, main cables) when the scene records one. */
  readonly suspension: { spec: SuspensionSpec; layout: SuspensionLayout; model: string | null } | null;
  private readonly terrain: TerrainShade | null;
  /** Rail segments over mapped water, drawn on a concrete deck with piers. */
  private railDecks: Pt[][] = [];
  private readonly groundCover: GroundCover | null;
  readonly containerStacks: ContainerStack[];
  readonly channelPts: [number, number][];
  /** Wet-only fairway runs computed once from the drawn land/water geometry. */
  readonly channelRuns: Pt[][];

  private readonly region: RegionStyle;
  private readonly useLocalYardPools: boolean;
  private readonly mutedDaySea: boolean;
  private readonly gadeokCanal: ProjectedPoly | undefined;
  readonly bnctGateApron: Pt[];
  private readonly landsideParking: ReturnType<typeof bnctParking> | null;
  private crosswalks: Crosswalk[] = [];
  /** Land rings wound the same way, so one nonzero clip path is their union. */
  private readonly landClip: [number, number][][];
  /** How far past the 20 % bbox margin the baked relief reaches, in metres (both axes). */
  private readonly terrainMarginM: number;
  /** Baked hill tint, hillshade and contours (Copernicus GLO-30), drawn once into the static layer. */
  private terrainImage: HTMLImageElement | null = null;
  private terrainSettled = true;

  constructor(mapData: OsmMapData, projection: LocalProjection, scene: SceneManifest) {
    this.projection = projection;
    this.terrainMarginM = scene.terrainMarginM ?? 0;
    this.region = getRegionStyle(scene.region);
    this.useLocalYardPools = scene.id === "busan-new-port";
    this.mutedDaySea = scene.id === "busan-new-port";
    this.landsideParking = scene.id === "busan-new-port" ? bnctParking(projection) : null;
    this.harborLandmarks = (HARBOR_LANDMARKS[scene.id] ?? []).map((d) => placeLandmark(d, projection));
    this.landmarks = (mapData.landmarks ?? []).map((lm) => ({
      ...lm,
      ...projection.lonLatToWorld(lm.lon, lm.lat),
    }));

    const projPts = (pts: readonly [number, number][]): [number, number][] =>
      pts.map(([lon, lat]) => {
        const p = projection.lonLatToWorld(lon, lat);
        return [p.x, p.y];
      });

    // Approximate connected pavement from the georeferenced BNCT aerial, not
    // a surveyed plaza boundary. Extend the northern join into the same-tone
    // yard fill to avoid exposing a sliver from the differing source edges.
    this.bnctGateApron = scene.id === "busan-new-port" ? projPts([
      [128.8158125, 35.06404375], [128.816675, 35.06431], [128.8182125, 35.06457],
      [128.8182125, 35.06370625], [128.81765, 35.06363125], [128.81699375, 35.06351125],
      [128.816675, 35.06345125], [128.8160375, 35.063485], [128.81579375, 35.06365375],
    ]) : [];

    const mapLayer = (arr: readonly OsmPolygon[] | undefined): ProjectedPoly[] =>
      (arr ?? []).map((g) => ({
        closed: g.closed,
        kind: g.kind,
        pts: projPts(g.pts),
        ...(g.holes?.length ? { holes: g.holes.map(projPts) } : {}),
      }));

    const L = mapData.layers;
    this.landPolygons = mapLayer(reachLandEdges(L.landPolygons, scene.landReachM ?? {}, projection));
    this.landClip = this.landPolygons.map((p) => {
      const ring = openRing(p.pts);
      return signedArea(ring) < 0 ? [...ring].reverse() : ring;
    });
    this.waterPolygons = mapLayer(L.waterPolygons);
    // OSM 574811534 borders Gadeokhaean-ro rather than crossing it.
    const canalIndex = scene.id === "busan-new-port" ? L.waterPolygons?.findIndex((w) =>
      w.kind === "canal" && w.pts.some(([lon, lat]) => lon === 128.81397 && lat === 35.0602)) ?? -1 : -1;
    this.gadeokCanal = this.waterPolygons[canalIndex];
    this.coastlines = mapLayer(L.coastlines);
    this.landuse = mapLayer(L.landuse);
    const luRankOf = (kind: string | undefined): number =>
      kind === "park" || kind === "grass" || kind === "recreation_ground"
        ? 0
        : kind === "forest" || kind === "scrub" || kind === "wetland" || kind === "wood"
          ? 2
          : 1;
    this.landuseSorted = [...this.landuse].sort((a, b) => luRankOf(a.kind) - luRankOf(b.kind));
    this.piers = mapLayer(L.piers);
    this.breakwaters = mapLayer(L.breakwaters);
    this.roads = mapLayer(L.roads);
    this.minorRoads = mapLayer(L.minorRoads);
    this.bridges = mapLayer(L.bridges);
    this.railways = this.dropRailUnderDecks(mapLayer(L.railways));
    this.buildings = mapLayer(L.buildings);
    this.tunnels = mapLayer(L.tunnels);

    this.buildingPrisms = [];
    const replaced = new Set(this.harborLandmarks.flatMap((p) => p.def.replaces ?? []));
    (L.buildings ?? []).forEach((b, i) => {
      if (b.name && replaced.has(b.name)) return;
      const ring = openRing(this.buildings[i].pts);
      if (ring.length < 3) return;
      const area = signedArea(ring);
      if (Math.abs(area) < 12) return;
      if (area < 0) ring.reverse();
      const [cx, cy] = centroid(ring);
      this.buildingPrisms.push({
        ring,
        cx,
        cy,
        area: Math.abs(area),
        name: b.name,
        nameKo: b.nameKo,
        kind: b.kind,
        levels: b.levels,
        ...(b.wallColour ? { wallColour: b.wallColour } : {}),
        ...(b.roofColour ? { roofColour: b.roofColour } : {}),
        surveyed: Boolean((b.height && b.height > 1) || (b.levels && b.levels > 0)),
        h: estimateBuildingHeight(
          { height: b.height, levels: b.levels, kind: b.kind },
          Math.abs(area),
          cx,
          cy
        ),
      });
    });

    if (scene.id === "busan-new-port") {
      // OSM way 415787392 (building=roof), matched to the aerial roof. Retain
      // the mapped position: a small photo offset does not establish a ground offset.
      const ring = projPts([[128.8165714, 35.0639415], [128.8166963, 35.0634814],
        [128.816964, 35.0635301], [128.8168391, 35.0639902]]);
      if (signedArea(ring) < 0) ring.reverse();
      const [cx, cy] = centroid(ring);
      this.buildingPrisms.push({ ring, cx, cy, area: signedArea(ring), h: 6, openCanopy: true });
    }

    this.sceneLandmarkBuildings = scene.landmarkBuildings ?? [];
    // Baked landmarks replace the mapped buildings inside their footprint (one prism keeps the
    // back-to-front slot and the sun shadow).
    for (const def of scene.landmarkBuildings ?? []) {
      const ring = openRing(projPts(def.footprint));
      if (signedArea(ring) < 0) ring.reverse();
      for (let i = this.buildingPrisms.length - 1; i >= 0; i--) {
        const b = this.buildingPrisms[i];
        if (pointInPolygon(b.cx, b.cy, ring)) this.buildingPrisms.splice(i, 1);
      }
      const [cx, cy] = centroid(ring);
      const o = projection.lonLatToWorld(def.anchor[0], def.anchor[1]);
      this.buildingPrisms.push({
        ring,
        cx,
        cy,
        area: Math.abs(signedArea(ring)),
        h: def.height,
        surveyed: true,
        kind: "landmark",
        landmark: { model: def.model, x: o.x, y: o.y, ax: def.axis.east, ay: def.axis.south },
      });
    }

    this.cranes = this.planSceneCranes(mapData, scene);

    if (scene.terrainUrl && typeof Image !== "undefined") {
      // Until the overlay has loaded (or failed) the static key says "not ready", so the layer
      // is baked once more when it arrives instead of polling.
      this.terrainSettled = false;
      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        this.terrainImage = img;
        this.terrainSettled = true;
      };
      img.onerror = () => {
        this.terrainSettled = true;
      };
      img.src = scene.terrainUrl;
    }

    this.seamarks = (L.seamarks ?? []).map((s, i) => {
      const p = projection.lonLatToWorld(s.pt[0], s.pt[1]);
      return { ...s, x: p.x, y: p.y, phase: (i * 0.73) % 3.2,
        fixedLight: scene.id === "busan-new-port" && /^light_(major|minor)$/.test(s.kind) && BNP_FIXED_LIGHTS.has(s.pt.join(",")) };
    });

    this.bridgeSpan = scene.bridgeSpan
      ? {
          approachSW: projection.lonLatToWorld(...scene.bridgeSpan.approachSW),
          p1: projection.lonLatToWorld(...scene.bridgeSpan.p1),
          p2: projection.lonLatToWorld(...scene.bridgeSpan.p2),
          approachNE: projection.lonLatToWorld(...scene.bridgeSpan.approachNE),
        }
      : null;

    const span = scene.bridgeSpan;
    if (this.bridgeSpan && span?.cableStayed) {
      const spec = span.cableStayed;
      const layout = layoutCableStayed(this.bridgeSpan.approachSW, this.bridgeSpan.approachNE, spec);
      // The recorded pylon centres win over the fitted ones (they are checked against each other in tests).
      layout.pylons = [this.bridgeSpan.p1, this.bridgeSpan.p2];
      this.cableStayed = {
        spec,
        layout,
        cables: [semiFanCables(layout, 0, spec), semiFanCables(layout, 1, spec)],
        piers: cableStayedPiers(layout, spec),
        model: span.pylonModel ?? null,
      };
    } else {
      this.cableStayed = null;
    }

    this.canalLocks = scene.canalLocks ? new CanalLocks(scene.canalLocks, projection) : null;
    this.terrain = scene.terrainShade ? new TerrainShade(scene.terrainShade, projection) : null;
    this.groundCover = scene.groundCover ?? null;
    const sus = scene.suspensionBridge;
    if (sus) {
      const t0 = projection.lonLatToWorld(...sus.towers[0]);
      const t1 = projection.lonLatToWorld(...sus.towers[1]);
      this.suspension = { spec: sus.spec, layout: layoutSuspension(t0, t1, sus.spec), model: sus.towerModel ?? null };
    } else {
      this.suspension = null;
    }

    this.containerStacks = [];
    this.stackPrisms = [];
    // One floodlight pool per yard area: seeds that sit inside an existing pool add none, so a
    // terminal mapped as many small block seeds is not lit many times over.
    this.yardLights = [];
    for (const ys of scene.containerYards) {
      const o = projection.lonLatToWorld(ys.lon, ys.lat);
      const [px, py] = ys.pitch ?? [34, 18];
      const r = Math.max(ys.cols * px, ys.rows * py) * 0.75 + 60;
      if (this.yardLights.some((l) => Math.hypot(l.x - o.x, l.y - o.y) < Math.min(l.r, r) * 0.6)) continue;
      this.yardLights.push({ x: o.x, y: o.y, r });
    }
    scene.containerYards.forEach((ys, si) => {
      const origin = projection.lonLatToWorld(ys.lon, ys.lat);
      const cos = Math.cos(ys.ang);
      const sin = Math.sin(ys.ang);
      const [px, py] = ys.pitch ?? [34, 18];
      const [hl, hw] = (ys.stack ?? [26, 11]).map((v) => v / 2);
      for (let r = 0; r < ys.rows; r++) {
        for (let c = 0; c < ys.cols; c++) {
          if ((r + c + si) % 5 === 0) continue;
          const lx = (c - ys.cols / 2) * px;
          const ly = (r - ys.rows / 2) * py;
          const sx = origin.x + lx * cos - ly * sin;
          const sy = origin.y + lx * sin + ly * cos;
          const color = TEU_COLORS[(r * 7 + c * 3 + si) % TEU_COLORS.length];
          this.containerStacks.push({ x: sx, y: sy, ang: ys.ang, color });
          const corner = (ux: number, uy: number): Pt => [
            sx + ux * cos - uy * sin,
            sy + ux * sin + uy * cos,
          ];
          const ring: Pt[] = [corner(-hl, -hw), corner(hl, -hw), corner(hl, hw), corner(-hl, hw)];
          if (signedArea(ring) < 0) ring.reverse();
          const tiers = 1 + Math.floor(hash01(sx, sy) * 4);
          this.stackPrisms.push({ ring, cx: sx, cy: sy, area: 4 * hl * hw, h: tiers * 4.6, color });
        }
      }
    });

    this.buildYards(scene, projection);
    // A terminal's internal service ways do not follow the generated stack layout, so drawn under the
    // yard they surfaced on both sides of a container block as if the road ran through it (whole-scene
    // review after #848, BNCT reefer block). A minor street that touches any generated block or bay
    // is left out; the main roads keep their own yard clearance.
    if (this.minorRoads.length > 0 && (this.yardBlockPrisms.length > 0 || this.stackPrisms.length > 0)) {
      const yardRings = [...this.yardBlockPrisms, ...this.yardBayPrisms, ...this.stackPrisms].map((p) => ({
        ring: p.ring,
        minX: Math.min(...p.ring.map((v) => v[0])) - 4, maxX: Math.max(...p.ring.map((v) => v[0])) + 4,
        minY: Math.min(...p.ring.map((v) => v[1])) - 4, maxY: Math.max(...p.ring.map((v) => v[1])) + 4,
      }));
      const onYard = (x: number, y: number): boolean => yardRings.some((r) =>
        x >= r.minX && x <= r.maxX && y >= r.minY && y <= r.maxY && pointInPolygon(x, y, r.ring));
      this.minorRoads = this.minorRoads.filter((rd) => {
        for (let i = 0; i < rd.pts.length; i++) {
          const a = rd.pts[i];
          const b = rd.pts[Math.min(i + 1, rd.pts.length - 1)];
          const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 8));
          for (let k = 0; k < n; k++) {
            if (onYard(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n)) return false;
          }
        }
        return true;
      });
    }

    this.channelPts = projPts(scene.channelCoords);
    this.channelRuns = wetLineRuns(this.channelPts, (x, y) => this.isWater(x, y));

    const driveKinds = new Set(["motorway", "trunk", "primary", "secondary"]);
    const deckHeight = (kind: string): number =>
      kind === "motorway" || kind === "trunk" ? 20 : kind === "primary" ? 12 : 8;
    if (this.region.road.crosswalks) {
      this.crosswalks = findCrosswalks(
        this.roads
          .map((r) => ({ pts: r.pts, width: ROAD_WIDTH_M(r.kind) }))
      );
    }
    this.roadChains = stitchPolylines([
      ...this.roads
        .filter((r) => driveKinds.has(r.kind ?? ""))
        .map((r) => ({ pts: r.pts, kind: r.kind ?? "primary", elevated: false })),
      ...this.bridges.map((b) => ({
        pts: b.pts,
        kind: driveKinds.has(b.kind ?? "") ? (b.kind as string) : "secondary",
        elevated: true,
      })),
    ]).map((line) => buildChain(line, deckHeight(line.kind)));
    if (this.cableStayed) {
      liftCableStayedDeck(this.roadChains, this.cableStayed.layout, this.cableStayed.spec.deckHeightM);
    }
    // Decks carried by a baked landmark (arch bridge, stayed span) are raised to the model's deck.
    for (const p of this.harborLandmarks) {
      const { deck, deckM } = p.def;
      if (!deck || deckM === undefined) continue;
      const start = landmarkPoint(p, [deck.from, 0, 0]);
      const end = landmarkPoint(p, [deck.to, 0, 0]);
      liftCableStayedDeck(
        this.roadChains,
        { start, end, axis: p.axis, across: p.across, length: deck.to - deck.from, pylons: [start, end] },
        deckM,
        deck.corridorM
      );
    }
    if (this.suspension) {
      // Suspended spans at the real deck height; the approach viaducts climb to it.
      liftCableStayedDeck(this.roadChains, this.suspension.layout.section, this.suspension.spec.deckHeightM, 30);
    }
    // Canal scenes: the towing-locomotive tracks on the lock walls carry mules, not trains.
    const locks = this.canalLocks;
    const trainRails = locks
      ? this.railways.filter((r) => !r.pts.every(([x, y]) => locks.onMuleTrack(x, y, 6)))
      : this.railways;
    // Rail lines over mapped water (movable and fixed rail bridges): drawn on a deck, not as a
    // line painted on the water. Found once here.
    this.railDecks = [];
    for (const r of this.railways) {
      for (let i = 0; i + 1 < r.pts.length; i++) {
        const [x0, y0] = r.pts[i];
        const [x1, y1] = r.pts[i + 1];
        if (Math.hypot(x1 - x0, y1 - y0) < 4) continue;
        if (this.isWater((x0 + x1) / 2, (y0 + y1) / 2)) this.railDecks.push([[x0, y0], [x1, y1]]);
      }
    }
    this.railChains = stitchPolylines(
      trainRails.map((r) => ({ pts: r.pts, kind: "rail", elevated: false })),
      2.5,
      35
    ).map((line) => buildChain(line, 0));

    // Trees: a jittered grid inside parks, stable across reloads.
    this.trees = [];
    for (const lu of this.landuse) {
      if (lu.kind !== "park" && lu.kind !== "recreation_ground") continue;
      if (this.trees.length > 2600) break;
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const p of lu.pts) {
        minX = Math.min(minX, p[0]);
        maxX = Math.max(maxX, p[0]);
        minY = Math.min(minY, p[1]);
        maxY = Math.max(maxY, p[1]);
      }
      const step = Math.max(15, Math.sqrt(((maxX - minX) * (maxY - minY)) / 260));
      for (let y = minY; y <= maxY; y += step) {
        for (let x = minX; x <= maxX; x += step) {
          const r1 = hash01(x, y);
          const r2 = hash01(y + 3, x - 7);
          if (r1 < 0.22) continue;
          const tx = x + (r1 - 0.5) * step * 0.9;
          const ty = y + (r2 - 0.5) * step * 0.9;
          if (!pointInPolygon(tx, ty, lu.pts)) continue;
          this.trees.push({ x: tx, y: ty, h: 6 + r2 * 7, r: 3.4 + r1 * 2.8, tone: 0.9 + r2 * 0.22 });
        }
      }
    }

    // WorldCover canopy clusters arrive with the map, before the first static bake. No image-load
    // race and no north-first budget starvation. Existing park trees stay unchanged.
    const forestObstacles = [...this.roads, ...this.minorRoads, ...this.bridges, ...this.buildings].map((p) => ({
      pts: p.pts,
      minX: Math.min(...p.pts.map((v) => v[0])), maxX: Math.max(...p.pts.map((v) => v[0])),
      minY: Math.min(...p.pts.map((v) => v[1])), maxY: Math.max(...p.pts.map((v) => v[1])),
    }));
    const nearForestObstacle = (x: number, y: number, radius: number): boolean => forestObstacles.some((o) => {
      if (x < o.minX - radius || x > o.maxX + radius || y < o.minY - radius || y > o.maxY + radius) return false;
      if (o.pts.length > 2 && pointInPolygon(x, y, o.pts)) return true;
      for (let i = 1; i < o.pts.length; i++) {
        const a = o.pts[i - 1], b = o.pts[i];
        const dx = b[0] - a[0], dy = b[1] - a[1];
        const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
        if (Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t) < radius) return true;
      }
      return false;
    });
    // 4,200 centres inside the bbox plus up to 2,000 in the drawn terrain margin north and west of it
    // (scripts/bake_busan_forest.py), where the default view shows the forested hills as bare hillshade.
    const fields = this.landuse.filter((l) => l.kind === "farmland").map((l) => l.pts);
    for (const [lon, lat] of (L.forestClusters ?? []).slice(0, 6200)) {
      const p = projection.lonLatToWorld(lon, lat);
      const seed = hash01(p.x, p.y);
      const radius = 12 + seed * 6;
      if (!this.isLand(p.x, p.y) || nearForestObstacle(p.x, p.y, radius + 12)) continue;
      // Not on cultivated fields: once farmland reads as fields, a crown in the middle of one reads
      // as a stray tree (#848 review). Orchards keep theirs.
      if (fields.some((f) => pointInPolygon(p.x, p.y, f))) continue;
      // Keep the whole crown inland, not just its centre; class boundaries are only 10 m accurate.
      let inland = true;
      for (let k = 0; k < 8; k++) {
        const angle = (k * Math.PI) / 4;
        if (!this.isLand(p.x + Math.cos(angle) * (radius + 18), p.y + Math.sin(angle) * (radius + 18))) inland = false;
      }
      if (!inland) continue;
      this.trees.push({ ...p, h: 10 + seed * 7, r: radius, tone: 0.82 + seed * 0.25, cluster: true });
    }

    // Street lamps along the bigger roads, alternating sides.
    // Drivable roads are graded trunk/primary/secondary by the compiler, and everything else falls back
    // to "secondary" (see the driveKinds fallback), so gating on the kind alone gave Busan North Port
    // zero street lamps: every one of its 260 secondary chains was skipped and the terminal's roads
    // stayed unlit after dark, which the night review reads as "no street lamps that light the ground".
    // The gate is now the road's own length and the scene's lamp budget, not its class: a tertiary port
    // road carries lamps in the imagery exactly like a secondary one. Lamps are spaced 55 m, so this
    // adds points only along roads long enough to matter, and the 1800 cap still bounds the work.
    // Lamps are placed by walking each chain's length, not at its vertices. A surface road edge is not
    // subdivided (only raised edges are), and OSM ways are node-sparse, so a lamp per vertex left Busan
    // New Port with 256 lamps over 104 km of road and 83 km of it in edges longer than 110 m with no
    // lamp at all (measured 2026-12-13; night review: "roads have no lights"). The spacing grows with
    // the scene's road length so the budget is shared by every road instead of being spent on the
    // first chains, and a lamp never stands on drawn water.
    this.streetLamps = [];
    const lampChains = this.roadChains.filter((c) => c.cum[c.cum.length - 1] >= 180);
    const lampRoadM = lampChains.reduce((s, c) => s + c.cum[c.cum.length - 1], 0);
    const lampStep = Math.max(55, lampRoadM / 2400);
    for (const chain of lampChains) {
      const half = chain.kind === "primary" ? 7 : 9.5;
      let flip = false;
      let i = 0;
      for (let d = 20; d < chain.cum[chain.cum.length - 1]; d += lampStep) {
        while (i < chain.pts.length - 2 && chain.cum[i + 1] < d) i++;
        const seg = chain.cum[i + 1] - chain.cum[i] || 1;
        const t = Math.min(1, Math.max(0, (d - chain.cum[i]) / seg));
        if (chain.z[i] + (chain.z[i + 1] - chain.z[i]) * t > 0.5) continue;
        const a = chain.pts[i];
        const b = chain.pts[i + 1];
        const ux = (b[0] - a[0]) / seg;
        const uy = (b[1] - a[1]) / seg;
        const o = flip ? half : -half;
        const x = a[0] + (b[0] - a[0]) * t - uy * o;
        const y = a[1] + (b[1] - a[1]) * t + ux * o;
        flip = !flip;
        if (this.isWater(x, y)) continue;
        this.streetLamps.push([x, y]);
      }
    }
    // Minor streets get their own, sparser lamps. The town grids and the terminal back areas were the
    // darkest part of the night frame after the main roads were lit (#858, #862 reviews: "most roads are
    // dark", "the Ungdong grid is unlit"). A town lane carries one lamp every ~110 m, so the grid reads
    // as lit streets without competing with the arterial rows, and the added count stays bounded.
    if (this.minorRoads.length > 1 && this.streetLamps.length < 2400) {
      const budget = Math.min(900, 3000 - this.streetLamps.length);
      const laneStep = Math.max(70, lampStep * 2);
      let added = 0;
      for (const rd of this.minorRoads) {
        if (added >= budget) break;
        const pts = rd.pts;
        const cum = [0];
        for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
        const total = cum[cum.length - 1];
        const half = rd.kind === "service" ? 5 : 7;
        let flip = false;
        let i = 0;
        for (let d = laneStep * 0.5; d < total && added < budget; d += laneStep) {
          while (i < pts.length - 2 && cum[i + 1] < d) i++;
          const segA = pts[i];
          const segB = pts[i + 1];
          const seg = cum[i + 1] - cum[i] || 1;
          const t = Math.min(1, Math.max(0, (d - cum[i]) / seg));
          const ux = (segB[0] - segA[0]) / seg;
          const uy = (segB[1] - segA[1]) / seg;
          const o = flip ? half : -half;
          const x = segA[0] + (segB[0] - segA[0]) * t - uy * o;
          const y = segA[1] + (segB[1] - segA[1]) * t + ux * o;
          flip = !flip;
          if (this.isWater(x, y)) continue;
          this.streetLamps.push([x, y]);
          added++;
        }
      }
    }

    // Deck lights on the raised parts of the road chains, every 60 m, alternating sides.
    this.deckLamps = [];
    for (const chain of this.roadChains) {
      if (this.deckLamps.length > 900) break;
      const half = ROAD_WIDTH_M(chain.kind) / 2;
      const left = offsetPolyline(chain.pts, half);
      const right = offsetPolyline(chain.pts, -half);
      let next = 0;
      let flip = false;
      for (let v = 0; v < chain.pts.length; v++) {
        if (chain.z[v] < 4 || chain.cum[v] < next) continue;
        next = chain.cum[v] + 60;
        const p = flip ? left[v] : right[v];
        this.deckLamps.push({ x: p[0], y: p[1], z: chain.z[v] });
        flip = !flip;
      }
    }

    // Only surveyed towers get an obstruction beacon. The 60 m floor alone was not enough: a body whose
    // height is only the estimator's guess also clears it (Singapore Strait has 24 guessed bodies between
    // 60 and 76 m), and the 2026-12-11 review measured "new red aviation lights appear on mid-rises whose
    // height didn't change ... they suggest tall towers that aren't there". A real obstruction light is a
    // regulatory marking on an actual tall structure, so it follows `surveyed` data.
    this.tallBeacons = this.buildingPrisms
      .filter((p) => p.h >= 60 && p.surveyed)
      .sort((a, b) => b.h - a.h)
      .slice(0, 40)
      .map((p) => ({ x: p.cx, y: p.cy, h: p.h, phase: hash01(p.cx, p.cy) }));

    // The Busan New Port extract has light classes and colours, not surveyed beam
    // sectors. Its breakwater lights are mapped as flashing lights, not rotating
    // searchlights. Keep the navaid markers, but do not invent sweeping wedges.
    this.beamLights = scene.id === "busan-new-port" ? [] : this.seamarks
      .filter((sm) => /light_(major|minor)|lighthouse/.test(sm.kind ?? ""))
      .slice(0, 5)
      .map((sm) => ({ x: sm.x, y: sm.y, color: sm.color ?? "", phase: sm.phase }));
  }

  /**
   * Classify, merge and align the scene's cranes once (see crane-plan.ts). Map points are matched
   * to the OSM tag survey by position, so the map files never need a crane-type field.
   */
  /**
   * True when a mapped area carries a quay crane. A container terminal is usually tagged
   * `landuse=industrial` rather than `port`, so this is what tells terminal paving apart from the
   * backland behind it.
   */
  /**
   * True when the polygon's own edge sits on mapped water.
   *
   * A port yard is grey paving and an inland factory's yard is not, but `areaHasCrane` cannot separate
   * them: Hamburg maps 44 industrial polygons and 78 cranes, and only **3** of those polygons contain a
   * crane - the big yards (1,494 x 1,033 m, 1,318 x 1,156 m) lie outside the crane rows, so they stayed
   * cream and the review measured "지면 재질(야드 바닥이 크림색, 회색 아스팔트 아님)" (2026-12-10).
   *
   * This checks the **water polygons only**, not `isWater`: that helper falls back to "not land is
   * water", and a scene whose land ring does not cover the bbox then reports its whole margin as sea -
   * with the fallback every one of Hamburg's 44 industrial polygons matched, with this test 8 do.
   */
  private areaIsQuayside(ring: readonly Pt[]): boolean {
    if (this.waterPolygons.length === 0) return false;
    const stepOut = 8; // metres past the edge: a yard's own paving is not water, the basin beside it is
    const n = ring.length;
    for (let i = 0; i < n; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % n];
      const mx = (a[0] + b[0]) / 2;
      const my = (a[1] + b[1]) / 2;
      const ex = b[0] - a[0];
      const ey = b[1] - a[1];
      const len = Math.hypot(ex, ey) || 1;
      for (const sgn of [1, -1]) {
        const x = mx + (-ey / len) * stepOut * sgn;
        const y = my + (ex / len) * stepOut * sgn;
        for (const w of this.waterPolygons) {
          if (pointInPolygon(x, y, w.pts)) return true;
        }
      }
    }
    return false;
  }

  private areaHasCrane(ring: readonly Pt[]): boolean {
    const xs = ring.map((p) => p[0]);
    const ys = ring.map((p) => p[1]);
    const x0 = Math.min(...xs);
    const x1 = Math.max(...xs);
    const y0 = Math.min(...ys);
    const y1 = Math.max(...ys);
    for (const c of this.cranes) {
      if (c.x < x0 || c.x > x1 || c.y < y0 || c.y > y1) continue;
      if (pointInPolygon(c.x, c.y, ring)) return true;
    }
    return false;
  }

  private planSceneCranes(mapData: OsmMapData, scene: SceneManifest): PlannedCrane[] {
    const projection = this.projection;
    // Each importer reduces a crane way to a different point (centroid, middle node), so a map
    // point matches a surveyed way anywhere on or inside its outline. Nodes win ties.
    const survey = (CRANE_SURVEY[scene.id] ?? []).map((row) => {
      const p = projection.lonLatToWorld(row[0], row[1]);
      const flat: readonly number[] = row.length === 5 ? row[4] : [];
      const outline: Pt[] = [];
      for (let i = 0; i + 1 < flat.length; i += 2) {
        const q = projection.lonLatToWorld(flat[i], flat[i + 1]);
        outline.push([q.x, q.y]);
      }
      // Oriented box of the outline: the longest side and the width across it.
      let long = 0;
      let rowAxis: Pt | undefined;
      for (let i = 0; i < outline.length; i++) {
        for (let j = i + 1; j < outline.length; j++) {
          const dx = outline[j][0] - outline[i][0];
          const dy = outline[j][1] - outline[i][1];
          const d = Math.hypot(dx, dy);
          if (d > long) {
            long = d;
            rowAxis = [dx / d, dy / d];
          }
        }
      }
      let wide = 0;
      if (rowAxis) {
        const nx = -rowAxis[1];
        const ny = rowAxis[0];
        let lo = Infinity;
        let hi = -Infinity;
        for (const o of outline) {
          const t = o[0] * nx + o[1] * ny;
          lo = Math.min(lo, t);
          hi = Math.max(hi, t);
        }
        wide = hi - lo;
      }
      return { x: p.x, y: p.y, code: row[2], outline, wide, long, rowAxis };
    });
    const MATCH_M = 12;
    const distTo = (s: (typeof survey)[number], x: number, y: number): number => {
      const o = s.outline;
      if (o.length < 2) return Math.hypot(s.x - x, s.y - y);
      const closed = o.length > 3 && o[0][0] === o[o.length - 1][0] && o[0][1] === o[o.length - 1][1];
      if (closed && pointInPolygon(x, y, o)) return 1;
      let best = Infinity;
      for (let i = 0; i + 1 < o.length; i++) {
        const [ax, ay] = o[i];
        const ex = o[i + 1][0] - ax;
        const ey = o[i + 1][1] - ay;
        const len2 = ex * ex + ey * ey;
        const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / len2)) : 0;
        best = Math.min(best, Math.hypot(x - ax - ex * t, y - ay - ey * t));
      }
      return best + 1;
    };
    const matchAt = (
      x: number,
      y: number
    ): { code: SurveyedCraneCode | undefined; wide: number; long: number; rowAxis?: Pt } => {
      let best = MATCH_M;
      let hit: { code: SurveyedCraneCode | undefined; wide: number; long: number; rowAxis?: Pt } = {
        code: undefined,
        wide: 0,
        long: 0,
      };
      for (const s of survey) {
        const d = distTo(s, x, y);
        if (d <= best) {
          best = d;
          hit = { code: s.code, wide: s.wide, long: s.long, rowAxis: s.rowAxis };
        }
      }
      return hit;
    };
    const inputs: CraneInput[] = [];
    const retired = (CRANE_POLICIES[scene.id]?.retiredQuays ?? []).map((q) =>
      q.ring.map(([lon, lat]): Pt => {
        const p = projection.lonLatToWorld(lon, lat);
        return [p.x, p.y];
      })
    );
    let retiredCount = 0;
    for (const c of mapData.layers.cranes ?? []) {
      const p = projection.lonLatToWorld(c.pt[0], c.pt[1]);
      if (retired.some((ring) => pointInPolygon(p.x, p.y, ring))) {
        retiredCount++;
        continue;
      }
      inputs.push({ x: p.x, y: p.y, ...matchAt(p.x, p.y) });
    }
    // Registry extras come from the operators' berth lists: container quay cranes.
    for (const [lon, lat] of scene.extraCranes ?? []) {
      const p = projection.lonLatToWorld(lon, lat);
      inputs.push({ x: p.x, y: p.y, code: "c" });
    }
    const policy = CRANE_POLICIES[scene.id] ?? DEFAULT_CRANE_POLICY;
    const terminals: ProjectedTerminal[] = policy.terminals.map((t) => ({
      key: t.key,
      size: t.size,
      livery: t.livery,
      ring: t.ring.map(([lon, lat]): Pt => {
        const p = projection.lonLatToWorld(lon, lat);
        return [p.x, p.y];
      }),
    }));
    const stats: CranePlanStats = { input: 0, dropped: {}, kinds: { sts: 0, harbour: 0, heritage: 0 } };
    const planned = planCranes(inputs, policy, terminals, {
      waterDir: (x, y) => this.waterDirectionAt(x, y),
      isWater: (x, y) => this.isWater(x, y),
      inBuilding: (x, y) => this.buildingPrisms.some((b) => pointInPolygon(x, y, b.ring)),
      quayEdge: (x, y) => this.quayEdgeAt(x, y),
    }, stats);
    if (retiredCount > 0) stats.dropped["retired-quay"] = retiredCount;
    this.craneStats = stats;
    return planned;
  }

  /**
   * Container yards from src/scenes/maritime-yards.ts, generated once here: bays become stack
   * prisms of the static block layer, merged blocks stand in when zoomed out.
   */
  private buildYards(scene: SceneManifest, projection: LocalProjection): void {
    const def = MARITIME_YARDS[scene.id];
    if (!def) return;
    const env: YardEnv = {
      water: this.waterPolygons.map((w) => ({ ring: w.pts, holes: w.holes })),
      land: [
        ...this.landPolygons.map((l) => l.pts),
        ...this.piers.filter((p) => p.closed).map((p) => p.pts),
      ],
      buildings: [
        ...this.buildings.filter((b) => b.pts.length >= 3).map((b) => b.pts),
        // Quay cranes: legs (30.5 m gauge), backreach and the lane behind stay clear of stacks.
        ...this.cranes
          .filter((c) => c.kind !== "heritage")
          .map((c): Pt[] => {
            const ix = -c.dx;
            const iy = -c.dy;
            const ax = -iy;
            const ay = ix;
            const at = (along: number, side: number): Pt => [c.x + ix * along + ax * side, c.y + iy * along + ay * side];
            return [at(-8, -18), at(70, -18), at(70, 18), at(-8, 18)];
          }),
      ],
      lines: [
        // Clearance: the carriageway plus a 6 m verge, the track plus 6 m.
        ...this.roads.map((r) => ({ pts: r.pts, half: ROAD_WIDTH_M(r.kind) / 2 + 6 })),
        ...this.bridges.map((r) => ({ pts: r.pts, half: ROAD_WIDTH_M(r.kind) / 2 + 6 })),
        ...this.railways.map((r) => ({ pts: r.pts, half: 6 })),
      ],
    };
    const now = (): number => (typeof performance !== "undefined" ? performance.now() : Date.now());
    for (const part of def.parts) {
      const rings = yardPartRings(part).map((ring) =>
        ring.map(([lon, lat]) => {
          const p = projection.lonLatToWorld(lon, lat);
          return [p.x, p.y] as Pt;
        })
      );
      const res = generateYardPart(
        {
          key: `${scene.id}/${part.key}`,
          rings,
          layout: part.layout,
          bearingDeg: part.bearing === "quay" ? null : part.bearing,
          fallbackDeg: part.fallbackDeg,
          snapDeg: part.snapDeg,
          spec: part.spec,
          mix: yardPartMix(def, part),
        },
        env,
        now
      );
      const firstBlock = this.yardBlockPrisms.length;
      for (const b of res.blocks) {
        const ring = signedArea(b.ring) < 0 ? [...b.ring].reverse() : b.ring;
        this.yardBlockPrisms.push({ ring, cx: b.cx, cy: b.cy, area: b.area, h: b.tiers * TIER_M, color: b.color });
      }
      for (const bay of res.bays) {
        const hl = bay.len / 2;
        const hw = bay.wid / 2;
        const vx = -bay.uy;
        const vy = bay.ux;
        const corner = (u: number, w: number): Pt => [bay.cx + bay.ux * u + vx * w, bay.cy + bay.uy * u + vy * w];
        const o = corner(-hl, -hw);
        const ring: Pt[] = [o, corner(hl, -hw), corner(hl, hw), corner(-hl, hw)];
        if (signedArea(ring) < 0) ring.reverse();
        this.yardBayPrisms.push({
          ring,
          cx: bay.cx,
          cy: bay.cy,
          area: bay.len * bay.wid,
          h: bay.tiers * TIER_M,
          color: bay.rowColors[Math.floor(bay.rowColors.length / 2)],
          stripes: { o, a: [bay.ux * bay.len, bay.uy * bay.len], b: [vx * bay.wid, vy * bay.wid], colors: bay.rowColors },
        });
      }
      const gantryColor = part.gantryColor ?? GANTRY_COLORS[part.layout];
      const bnctArmg = scene.id === "busan-new-port" && part.key === "south-asc";
      // BCT runs the same orange rail-mounted stacking cranes as DGT (imagery 2026-12-13).
      const dgtArmg = scene.id === "busan-new-port" && ["dgt", "dgt-north", "dgt-south", "bct"].includes(part.key);
      const placedArmg: Obb[] = [];
      for (let g of res.gantries) {
        if (bnctArmg || dgtArmg) {
          // Neighbouring blocks can put sampled poses abreast on nearly coincident rails.
          // These poses are illustrative, so a conflicting machine travels along its own rails
          // (within the stacked part of its block) to the nearest clear spot. It is omitted only
          // when no clear spot exists, never moved off its rails or drawn through another frame.
          const hl = 6.1 * g.base / 10;
          const envelope: Obb = { cx: g.x, cy: g.y, ux: g.ux, uy: g.uy,
            hl, hb: (bnctArmg ? 16.1 / 30 : 17.95 / 34) * g.span };
          const [back, ahead] = g.travel ?? [0, 0];
          const step = 2 * hl + 0.5;
          let shift: number | null = null;
          for (let k = 0; shift === null && k <= 12; k++) {
            for (const d of k === 0 ? [0] : [k * step, -k * step]) {
              if (d < back || d > ahead) continue;
              const box = { ...envelope, cx: g.x + g.ux * d, cy: g.y + g.uy * d };
              if (!placedArmg.some((o) => obbsOverlap(o, box, 0.2))) { shift = d; break; }
            }
          }
          if (shift === null) continue;
          envelope.cx = g.x + g.ux * shift;
          envelope.cy = g.y + g.uy * shift;
          placedArmg.push(envelope);
          g = { ...g, x: envelope.cx, y: envelope.cy };
        }
        const vx = -g.uy;
        const vy = g.ux;
        const at = (u: number, w: number): Pt => [g.x + g.ux * u + vx * w, g.y + g.uy * u + vy * w];
        const ring: Pt[] = [at(-g.base / 2, -g.span / 2), at(g.base / 2, -g.span / 2), at(g.base / 2, g.span / 2), at(-g.base / 2, g.span / 2)];
        if (signedArea(ring) < 0) ring.reverse();
        this.yardGantryPrisms.push({
          ring,
          cx: g.x,
          cy: g.y,
          area: g.span * g.base,
          h: g.h,
          gantry: { ux: g.ux, uy: g.uy, span: g.span, base: g.base, color: gantryColor,
            model: bnctArmg ? "yard-bnct-armg" : dgtArmg ? "yard-dgt-armg"
              : part.layout === "rtg" ? "yard-rtg" : undefined,
            asc: part.layout === "asc" },
        });
      }
      this.yardMasts.push(...res.masts);
      this.yardStats.push({
        key: part.key,
        bays: res.bays.length,
        blocks: this.yardBlockPrisms.length - firstBlock,
        masts: res.masts.length,
        ms: res.stats.ms,
      });
    }
  }

  /** A yard gantry (two leg frames, sill beams, top girders, machinery house) in the static layer. */
  private drawYardGantry(
    ctx: CanvasRenderingContext2D,
    p: Prism,
    up: { ux: number; uy: number },
    hs: number,
    night: number,
    camera: DioramaCamera
  ): void {
    const g = p.gantry!;
    if (g.model) {
      const sprites = sharedModelSprites();
      const model = sprites.library.get(g.model);
      if (model) {
        // Yard models use +X across the block, +Y along its travel direction.
        const direction = camera.toScreenGround(-g.uy, g.ux);
        const sprite = sprites.get(g.model, {
          angle: Math.atan2(direction.y, direction.x), pitch: camera.pitch, lift: camera.lift,
          buckets: g.model === "yard-bnct-armg" || g.model === "yard-dgt-armg" ? 720 : undefined,
          ppm: quantisePpm(Math.min(4, Math.max(0.5, camera.zoom * 2))),
          // Scale rail-centre span/wheelbase and nominal girder height, never outer bounds.
          scale: yardMachineScale({
            kind: g.model, spanM: g.span, wheelbaseM: g.base,
            nominalHeightM: p.h, fromModel: model, heightExaggeration: hs,
          }),
          colors: { frame: g.model === "yard-bnct-armg" ? "#af3337" : g.color,
            boom: g.model === "yard-bnct-armg" ? "#8d282e" : shade(g.color, 0.82) }, livery: g.color,
          night: night > 0.5, nightLift: night > 0.5 ? 0.6 : 0, shadow: false,
        });
        if (sprite) {
          ctx.save();
          ctx.translate(p.cx, p.cy);
          ctx.rotate(-camera.rotation);
          ctx.scale(1, 1 / Math.max(0.08, camera.pitch));
          ctx.drawImage(sprite.sprite as CanvasImageSource, -sprite.radius, -sprite.radius,
            sprite.radius * 2, sprite.radius * 2);
          ctx.restore();
          return;
        }
      }
    }
    if (g.asc) {
      // An automated stacking crane is a portal: two rail-side leg frames, a girder at deck height
      // and a clear opening between the legs. The shared generic fallback draws the sill and girder
      // without the near legs visible at port zooms, which read as a flat bar with a white trolley
      // (production BNCT review 2026-12-13). Draw legs down to the rails and a girder band, leaving the
      // stack visible through the portal; no model asset exists for ASC, so this is strokes.
      const vx = -g.uy;
      const vy = g.ux;
      const hh = p.h * hs;
      const at = (u: number, w: number, z = 0): Pt => [
        p.cx + g.ux * u + vx * w + up.ux * z,
        p.cy + g.uy * u + vy * w + up.uy * z,
      ];
      const hb = g.base / 2;
      const hw = g.span / 2;
      const colour = night > 0.5 ? "#c7ccd4" : g.color;
      ctx.save();
      ctx.lineCap = "butt";
      ctx.strokeStyle = night > 0.5 ? shade(colour, 0.8) : shade(colour, 0.72);
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (const w of [-hw, hw]) {
        for (const u of [-hb, hb]) {
          const a = at(u, w, 0);
          const b = at(u, w, hh);
          ctx.moveTo(a[0], a[1]);
          ctx.lineTo(b[0], b[1]);
        }
        const s0 = at(-hb, w, hh * 0.06);
        const s1 = at(hb, w, hh * 0.06);
        ctx.moveTo(s0[0], s0[1]);
        ctx.lineTo(s1[0], s1[1]);
      }
      ctx.stroke();
      // Ground-level bogie blocks anchor the four legs. Dimensions are small within the existing
      // base/span footprint; no rail alignment or underground structure is invented.
      ctx.fillStyle = night > 0.5 ? "#202832" : "#45494c";
      ctx.beginPath();
      for (const w of [-hw, hw]) {
        for (const u of [-hb, hb]) {
          const ring = [at(u - 1.4, w - 0.7), at(u + 1.4, w - 0.7),
            at(u + 1.4, w + 0.7), at(u - 1.4, w + 0.7)];
          ctx.moveTo(ring[0][0], ring[0][1]);
          for (let k = 1; k < ring.length; k++) ctx.lineTo(ring[k][0], ring[k][1]);
          ctx.closePath();
        }
      }
      ctx.fill();
      // Girder band at the top, offset up from the stack so the portal opening stays clear.
      const g0 = at(-hb, -hw - 0.8, hh);
      const g1 = at(-hb, hw + 0.8, hh);
      const g2 = at(hb, hw + 0.8, hh);
      const g3 = at(hb, -hw - 0.8, hh);
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.moveTo(g0[0], g0[1]);
      ctx.lineTo(g1[0], g1[1]);
      ctx.lineTo(g2[0], g2[1]);
      ctx.lineTo(g3[0], g3[1]);
      ctx.closePath();
      ctx.fill();
      // Trolley over the middle of the span.
      const t = at(0, 0, hh);
      ctx.fillStyle = night > 0.5 ? "#3a3f46" : "#f2f0ea";
      ctx.beginPath();
      ctx.arc(t[0], t[1], Math.max(1.4, 2.2 * Math.max(0.12, camera.zoom)), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }
    const vx = -g.uy;
    const vy = g.ux;
    const h = p.h * hs;
    const ox = up.ux * h;
    const oy = up.uy * h;
    const at = (u: number, w: number, z = 0): Pt => [
      p.cx + g.ux * u + vx * w + up.ux * z,
      p.cy + g.uy * u + vy * w + up.uy * z,
    ];
    const hb = g.base / 2;
    const hw = g.span / 2;
    // Night: a gantry keeps a neutral steel body. Darkening the terminal's own orange (`shade(colour,
    // 0.45)`) left an amber frame on an amber-lit yard, so at Busan New Port the review measured "the yard
    // cranes only show up as slightly brighter orange bars ... you can't tell them apart from the lighting
    // itself", with the yard face at rgb(144,96,60) and the crane at rgb(238,192,94) - the same hue. A
    // neutral body under the same floodlight reads as a silhouette whatever colour the terminal paints it.
    // 0.42 was measured as worse than the original: "too faint ... the gantries mostly fade away", 5 -> 4.
    // 0.55 measured 4 -> 6.5 ("a clear chain of pale steel bars ... you can see where each RTG sits"), so
    // that stays. The remaining complaint at 0.55 was that they read as light streaks rather than solid
    // frames, which is a fill/opacity question in the gantry pass, not a colour value.
    const color = night > 0.5 ? shade("#8f949a", 0.55) : g.color;
    ctx.save();
    ctx.lineCap = "butt";
    ctx.strokeStyle = shade(color, 0.78);
    // 0.9 world units is under a pixel at the yard zooms (0.45 px at 0.5 px/m), so at night the legs and
    // beams came out as half-covered strokes that read see-through: "you can't make out legs or a top
    // beam, so they read as faint light bands ... they need to be fully opaque". Night draws the frame a
    // little heavier so it covers its own pixels; the day yard is unchanged.
    ctx.lineWidth = night > 0.5 ? 1.8 : 0.9;
    ctx.beginPath();
    for (const w of [-hw, hw]) {
      for (const u of [-hb, hb]) {
        const a = at(u, w);
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(a[0] + ox, a[1] + oy);
      }
      // Sill beam along the travel direction.
      const s0 = at(-hb, w, 1.2 * hs);
      const s1 = at(hb, w, 1.2 * hs);
      ctx.moveTo(s0[0], s0[1]);
      ctx.lineTo(s1[0], s1[1]);
    }
    ctx.stroke();
    // Top girders across the block.
    ctx.fillStyle = color;
    ctx.beginPath();
    const g0 = at(-hb, -hw - 0.6);
    const g1 = at(-hb, hw + 0.6);
    const g2 = at(hb, hw + 0.6);
    const g3 = at(hb, -hw - 0.6);
    ctx.moveTo(g0[0] + ox, g0[1] + oy);
    ctx.lineTo(g1[0] + ox, g1[1] + oy);
    ctx.lineTo(g2[0] + ox, g2[1] + oy);
    ctx.lineTo(g3[0] + ox, g3[1] + oy);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = shade(color, 0.6);
    ctx.lineWidth = 0.4;
    ctx.stroke();
    // Machinery house and trolley over the middle.
    if (g.span > 8) {
      const hx = Math.min(3, hb);
      const k = [at(-hx, -2.5), at(-hx, 2.5), at(hx, 2.5), at(hx, -2.5)];
      ctx.fillStyle = night > 0.5 ? "#3a3f46" : "#f2f0ea";
      ctx.beginPath();
      k.forEach((q, i) => (i ? ctx.lineTo(q[0] + ox * 1.06, q[1] + oy * 1.06) : ctx.moveTo(q[0] + ox * 1.06, q[1] + oy * 1.06)));
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  /** Container rows on the top face of a yard bay, with the 40 ft box joint across each row. */
  private fillYardStripes(
    ctx: CanvasRenderingContext2D,
    st: NonNullable<Prism["stripes"]>,
    ox: number,
    oy: number,
    night: boolean
  ): void {
    const { o, a, b, colors } = st;
    const n = colors.length;
    const x0 = o[0] + ox;
    const y0 = o[1] + oy;
    for (let k = 0; k < n; k++) {
      const t0 = (k + 0.1) / n;
      const t1 = (k + 0.9) / n;
      for (const [s0, s1] of [[0.01, 0.49], [0.51, 0.99]] as const) {
        ctx.beginPath();
        ctx.moveTo(x0 + a[0] * s0 + b[0] * t0, y0 + a[1] * s0 + b[1] * t0);
        ctx.lineTo(x0 + a[0] * s1 + b[0] * t0, y0 + a[1] * s1 + b[1] * t0);
        ctx.lineTo(x0 + a[0] * s1 + b[0] * t1, y0 + a[1] * s1 + b[1] * t1);
        ctx.lineTo(x0 + a[0] * s0 + b[0] * t1, y0 + a[1] * s0 + b[1] * t1);
        ctx.closePath();
        ctx.fillStyle = night ? shade(colors[k], 0.55) : colors[k];
        ctx.fill();
      }
    }
  }

  /** Yard high masts: thin poles by day (close zoom), lamp heads at night. Static layer only. */
  private drawYardMastHeads(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    hs: number
  ): void {
    const up = camera.upVector();
    const h = YARD_MAST_M * hs;
    const seen: Pt[] = [];
    for (const m of this.yardMasts) {
      const c = camera.worldToScreen(m[0], m[1]);
      if (c.sx < -30 || c.sx > camera.viewportW + 30 || c.sy < -60 || c.sy > camera.viewportH + 60) continue;
      seen.push(m);
    }
    if (seen.length === 0) return;
    if (camera.zoom >= 0.45) {
      ctx.strokeStyle = palette.night > 0.5 ? "rgba(120, 128, 140, 0.55)" : "rgba(92, 98, 106, 0.85)";
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      for (const m of seen) {
        ctx.moveTo(m[0], m[1]);
        ctx.lineTo(m[0] + up.ux * h, m[1] + up.uy * h);
      }
      ctx.stroke();
    }
    // Apron and yard-surface wash, drawn under the lamp heads. A terminal at night is lit across its
    // whole paved area by the high-mast rows: measured on the operating frame the yard surfaces sat
    // flat grey with "almost no apron or crane lighting", so the lamp dots read as isolated points
    // rather than a lit terminal. This is a broad warm band over the block footprints, at low alpha
    // so the stack colours underneath stay readable.
    if (palette.night > 0.3) {
      // A uniform band is not what a floodlit yard looks like: "the wash needs to be warmer and brighter
      // near the lamp/crane lines and to fade toward the back of each block". So each block gets a
      // gradient from its lamp-facing edge inward - bright at the mast row, gone by the far side.
      // 0.10 measured as no change at all (2,478 -> 2,492 warm-grey pixels), so the near end is 0.34.
      for (const b of this.useLocalYardPools ? [] : this.yardBlockPrisms) {
        let nx = 0, ny = 0;
        for (const [x, y] of b.ring) { nx += x; ny += y; }
        nx /= b.ring.length; ny /= b.ring.length;
        // Nearest mast decides which way the light falls for this block.
        let best = Infinity; let lx = 0; let ly = 0;
        for (const m of this.yardMasts) {
          const d = (m[0] - nx) ** 2 + (m[1] - ny) ** 2;
          if (d < best) { best = d; lx = m[0]; ly = m[1]; }
        }
        const gx = lx - nx, gy = ly - ny;
        const gl = Math.hypot(gx, gy) || 1;
        const span = Math.sqrt(b.area) / 2 || 1;
        const grad = ctx.createLinearGradient(nx - (gx / gl) * span, ny - (gy / gl) * span, nx + (gx / gl) * span, ny + (gy / gl) * span);
        // The review put the target at "roughly 15-25 % brightness at the mast row fading to 0 at the
        // back edge", and measured the previous gradient as no change at all. The stops are set so the
        // blend actually reaches that band over the dark stack colours rather than sitting inside them.
        // With additive blending the stops are light ADDED, not a mix target, so they sit far lower and
        // warmer than a painted fill: 0.62 of a near-white added to the pale stack stripes blew them out
        // ("the DGT block stripes ... read as a bright white grille", review of the additive cut). A
        // sodium tone (strong red, less green, little blue) lifts the pavement without saturating it.
        // Bracketed on the operating view: 0.62 near-white blew the stripes out, 0.34 of this tone
        // measured as no visible change (5 -> 5). The sodium tone carries little blue, so it can go
        // higher than the near-white without clipping the pale stripes.
        grad.addColorStop(0, `rgba(235, 140, 56, ${0.58 * palette.night})`);
        grad.addColorStop(0.5, `rgba(210, 122, 48, ${0.30 * palette.night})`);
        grad.addColorStop(1, "rgba(180, 100, 36, 0)");
        ctx.fillStyle = grad;
        // Additive, not painted on. A normal fill at 0.62 still measured as "the same flat dark grey"
        // because it mixes toward the warm colour instead of adding light to it; a floodlit yard adds
        // light to what is already there. `lighter` sums the channels, which is what makes the pool
        // register over the dark stack colours.
        const prevOp = ctx.globalCompositeOperation;
        ctx.globalCompositeOperation = "lighter";
        ctx.beginPath();
        b.ring.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
        ctx.closePath();
        ctx.fill();
        ctx.globalCompositeOperation = prevOp;
      }
      const halo = Math.min(10, 5 / camera.zoom);
      const bulb = Math.min(2.6, 1.5 / camera.zoom);
      ctx.fillStyle = `rgba(255, 210, 140, ${0.32 * palette.night})`;
      ctx.beginPath();
      for (const m of seen) {
        const x = m[0] + up.ux * h;
        const y = m[1] + up.uy * h;
        ctx.moveTo(x + halo, y);
        ctx.arc(x, y, halo, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.fillStyle = `rgba(255, 240, 205, ${0.95 * palette.night})`;
      ctx.beginPath();
      for (const m of seen) {
        const x = m[0] + up.ux * h;
        const y = m[1] + up.uy * h;
        ctx.moveTo(x + bulb, y);
        ctx.arc(x, y, bulb, 0, Math.PI * 2);
      }
      ctx.fill();
    }
  }

  /** Inside mapped water. Scenes without land polygons only know their water polygons. */
  /** Water test in world metres, shared with the vessel pass so an inland AIS fix is not drawn. */
  isWater(x: number, y: number): boolean {
    for (const wp of this.waterPolygons) {
      if (pointInPolygon(x, y, wp.pts) && !wp.holes?.some((hole) => pointInPolygon(x, y, hole))) return true;
    }
    return this.landPolygons.length > 0 && !this.isLand(x, y);
  }

  private isLand(x: number, y: number): boolean {
    for (const wp of this.waterPolygons) {
      if (pointInPolygon(x, y, wp.pts) && !wp.holes?.some((h) => pointInPolygon(x, y, h))) return false;
    }
    for (const lp of this.landPolygons) {
      if (pointInPolygon(x, y, lp.pts)) return true;
    }
    for (const pier of this.piers) {
      if (pier.closed && pointInPolygon(x, y, pier.pts)) return true;
    }
    // Coastline rings, including the open ones. The most detailed shore in Singapore Strait (241
    // vertices, signed area 2.85e-03) is an OPEN ring, so consulting only `closed` skipped exactly the
    // outline the review asked for: "a few vessels still sit on coastlines and islands, so the land
    // check looks coarse (possibly a low-resolution coastline polygon)". OSM often traces an island as
    // a way whose ends meet, so an open ring that winds back within 30 m counts as an outline.
    for (const c of this.coastlines) {
      const closes = c.closed || this.ringCloses(c.pts, 30);
      if (closes && this.coastlineWrapsLand(c) && pointInPolygon(x, y, c.pts)) return true;
    }
    return false;
  }

  /** True when the first and last vertex of an open ring lie within `tolM` metres. */
  private ringCloses(pts: Pt[], tolM: number): boolean {
    if (pts.length < 4) return false;
    const a = pts[0];
    const b = pts[pts.length - 1];
    return Math.hypot(a[0] - b[0], a[1] - b[1]) <= tolM;
  }

  /**
   * Whether a coastline ring encloses land. OSM winds coastlines with land on the left of travel, so
   * a positive signed area in the local y-down frame encloses land; an inland-edge ring does not.
   */
  private coastlineWrapsLand(c: ProjectedPoly): boolean {
    let area = 0;
    const pts = c.pts;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      area += a[0] * b[1] - b[0] * a[1];
    }
    return area > 0;
  }

  /**
   * Nearest point on the quay edge around a point, with the normal pointing toward the water.
   * The quay edge is the water boundary: mapped coastlines, land polygon outlines and pier
   * outlines. Used to pull a crane whose OSM point stands inland onto the quay it works.
   */
  private quayEdgeAt(x: number, y: number): { x: number; y: number; nx: number; ny: number; d: number } | null {
    let best = Infinity;
    let px = 0;
    let py = 0;
    let nx = 0;
    let ny = 1;
    let found = false;
    const scan = (pts: [number, number][], closed: boolean): void => {
      const n = pts.length;
      const last = closed ? n : n - 1;
      for (let i = 0; i < last; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % n];
        const ex = b[0] - a[0];
        const ey = b[1] - a[1];
        const len2 = ex * ex + ey * ey;
        if (len2 < 1) continue;
        const t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (y - a[1]) * ey) / len2));
        const qx = a[0] + ex * t;
        const qy = a[1] + ey * t;
        const d2 = (x - qx) * (x - qx) + (y - qy) * (y - qy);
        if (d2 < best) {
          best = d2;
          px = qx;
          py = qy;
          const len = Math.sqrt(len2);
          nx = ey / len;
          ny = -ex / len;
          found = true;
        }
      }
    };
    for (const c of this.coastlines) scan(c.pts, Boolean(c.closed));
    for (const lp of this.landPolygons) scan(lp.pts, true);
    for (const pier of this.piers) scan(pier.pts, Boolean(pier.closed));
    for (const wp of this.waterPolygons) scan(wp.pts, Boolean(wp.closed));
    if (!found) return null;
    // Point the normal at the water side.
    if (this.isLand(px + nx * 25, py + ny * 25) && !this.isLand(px - nx * 25, py - ny * 25)) {
      nx = -nx;
      ny = -ny;
    }
    return { x: px, y: py, nx, ny, d: Math.sqrt(best) };
  }

  /** Unit vector from a quay-side point toward open water (perpendicular to the nearest quay edge). */
  private waterDirectionAt(x: number, y: number): Pt {
    let best = Infinity;
    let nx = 0;
    let ny = 1;
    const scan = (pts: [number, number][], closed: boolean): void => {
      const n = pts.length;
      const last = closed ? n : n - 1;
      for (let i = 0; i < last; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % n];
        const ex = b[0] - a[0];
        const ey = b[1] - a[1];
        const len2 = ex * ex + ey * ey;
        if (len2 < 1) continue;
        const t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (y - a[1]) * ey) / len2));
        const px = a[0] + ex * t;
        const py = a[1] + ey * t;
        const d2 = (x - px) * (x - px) + (y - py) * (y - py);
        if (d2 < best) {
          best = d2;
          const len = Math.sqrt(len2);
          nx = ey / len;
          ny = -ex / len;
        }
      }
    };
    for (const c of this.coastlines) scan(c.pts, Boolean(c.closed));
    for (const lp of this.landPolygons) scan(lp.pts, true);
    for (const pier of this.piers) scan(pier.pts, Boolean(pier.closed));

    for (const reach of [45, 80, 130]) {
      const a = this.isLand(x + nx * reach, y + ny * reach);
      const b = this.isLand(x - nx * reach, y - ny * reach);
      if (a !== b) return a ? [-nx, -ny] : [nx, ny];
    }
    return [nx, ny];
  }

  /**
   * Furrow rows on a cultivated field: thin, world-anchored lines along the field's longest edge,
   * every 8 m (orchard: tree rows every 6 m as short dashes). Nothing below a zoom where the rows
   * would be under 3 px apart, so the overview only shows the field tone.
   */
  private drawFieldRows(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    lu: ProjectedPoly,
    palette: ResolvedMapPalette
  ): void {
    const orchard = lu.kind === "orchard";
    const gap = orchard ? 6 : 8;
    if (gap * camera.zoom < 3) return;
    const pts = lu.pts;
    let best = 0, ux = 1, uy = 0;
    for (let i = 1; i < pts.length; i++) {
      const dx = pts[i][0] - pts[i - 1][0], dy = pts[i][1] - pts[i - 1][1];
      const len = Math.hypot(dx, dy);
      if (len > best) { best = len; ux = dx / len; uy = dy / len; }
    }
    const vx = -uy, vy = ux;
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (const [x, y] of pts) {
      const u = x * ux + y * uy, v = x * vx + y * vy;
      minU = Math.min(minU, u); maxU = Math.max(maxU, u); minV = Math.min(minV, v); maxV = Math.max(maxV, v);
    }
    if ((maxV - minV) / gap > 1500) return;
    ctx.save();
    this.tracePath(ctx, pts, true);
    ctx.clip();
    const tone = orchard ? "#5E7444" : "#8F8A5C";
    ctx.strokeStyle = mixHex(tone, "#22262A", palette.night);
    ctx.globalAlpha = orchard ? 0.55 : 0.32;
    ctx.lineWidth = orchard ? 2.2 : 1.1;
    if (orchard) ctx.setLineDash([2.2, 3.8]);
    ctx.beginPath();
    for (let v = Math.ceil(minV / gap) * gap; v <= maxV; v += gap) {
      ctx.moveTo(minU * ux + v * vx, minU * uy + v * vy);
      ctx.lineTo(maxU * ux + v * vx, maxU * uy + v * vy);
    }
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Dikes and drain grid of a reclaimed fill plot (`landuse=construction`). The plot is split into
   * 110 m cells by dikes drawn a touch darker than the sand, and each cell carries a 11 m drain grid
   * in a lighter tone. Sizes are read from Busan New Port's imagery: the plots there are 60-140 m
   * across with a fine rectangular drainage pattern, and the dikes between them show as 3-5 m lines.
   * Nothing is drawn below a zoom where the cells would be under 6 px, so the wide overview stays clean.
   */
  private drawFillPlots(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    lu: ProjectedPoly,
    palette: ResolvedMapPalette
  ): void {
    // A fill site is not graph paper. The first version laid one even 110 m grid plus an 11 m drain grid
    // over the whole polygon, and the review read exactly that: "one perfectly even grid of equal
    // squares ... looks like graph paper on top of the ground instead of drains dug into it" (2026-12-12).
    // The imagery of Busan New Port's reclamation (z16, 128.7490-128.7705 x 35.0800-35.0945) shows
    // instead: irregular plots of 60-200 m split by dikes that do not line up across the site, some plots
    // subdivided by a few haul tracks, and large parts with nothing drawn on them at all. So this draws
    // plot boundaries from a jittered, offset grid (each boundary wobbles and each row of plots is
    // shifted), subdivides only a third of the plots, and leaves the rest blank.
    // Plots are big: the imagery's reclamation blocks are 200-400 m across, and only some are
    // subdivided. A 130 m cell still read as "nearly identical small cells ... jittered paving tiles"
    // (review of the first jittered cut), so the cell is 300 m and most boundaries are left out.
    const cell = 300;
    if (cell * camera.zoom < 9) return;
    const pts = lu.pts;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of pts) {
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] < minY) minY = p[1];
      if (p[1] > maxY) maxY = p[1];
    }
    const cols = Math.floor((maxX - minX) / cell) + 1;
    const rows = Math.floor((maxY - minY) / cell) + 1;
    if (cols * rows > 900) return;
    this.tracePath(ctx, pts, true);
    ctx.save();
    ctx.clip();
    const hash = (a: number, b: number): number => {
      const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
      return v - Math.floor(v);
    };
    // Dike lines: one per plot boundary, wobbled along their length and offset per row/column so they
    // never form a continuous straight line across the site.
    ctx.globalAlpha = palette.night > 0.5 ? 0.42 : 0.26;
    ctx.strokeStyle = shade(mixHex(palette.land, "#8A7A5E", 0.7), palette.night > 0.5 ? 0.6 : 0.9);
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const wobble = 6;
    const line = (ax: number, ay: number, bx: number, by: number, seed: number): void => {
      const steps = Math.max(2, Math.round(Math.hypot(bx - ax, by - ay) / 40));
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const n = i === steps ? 0 : (hash(seed, i) - 0.5) * 2 * wobble;
        // offset perpendicular to the segment
        const dx = bx - ax;
        const dy = by - ay;
        const len = Math.hypot(dx, dy) || 1;
        ctx.lineTo(ax + dx * t - (dy / len) * n, ay + dy * t + (dx / len) * n);
      }
      ctx.stroke();
    };
    for (let c = 1; c < cols; c++) {
      for (let rr = 0; rr < rows; rr++) {
        if (hash(c * 3.1, rr * 7.7) < 0.45) continue; // most boundaries are missing entirely
        const y0 = minY + rr * cell + (hash(c, rr) - 0.5) * 45;
        const y1 = minY + (rr + 1) * cell + (hash(c, rr + 1) - 0.5) * 45;
        const x = minX + c * cell + (hash(c * 5.3, rr) - 0.5) * 40;
        line(x, y0, x, y1, c * 31 + rr);
      }
    }
    for (let rr = 1; rr < rows; rr++) {
      for (let c = 0; c < cols; c++) {
        if (hash(c * 11.3, rr * 2.9) < 0.45) continue;
        const x0 = minX + c * cell + (hash(c, rr) - 0.5) * 45;
        const x1 = minX + (c + 1) * cell + (hash(c + 1, rr) - 0.5) * 45;
        const y = minY + rr * cell + (hash(c * 7.1, rr) - 0.5) * 40;
        line(x0, y, x1, y, rr * 17 + c);
      }
    }
    // A few haul tracks inside a third of the plots only.
    ctx.globalAlpha = palette.night > 0.5 ? 0.2 : 0.14;
    ctx.strokeStyle = shade(mixHex(palette.land, "#EFE6D2", 0.6), palette.night > 0.5 ? 0.55 : 0.95);
    ctx.lineWidth = 1.4;
    for (let c = 0; c < cols; c++) {
      for (let rr = 0; rr < rows; rr++) {
        if (hash(c * 2.3, rr * 9.1) > 0.22) continue;
        const x = minX + (c + 0.15 + hash(c, rr) * 0.3) * cell;
        const y = minY + (rr + 0.15 + hash(rr, c) * 0.3) * cell;
        line(x, y, x + cell * 0.45, y + cell * (hash(c * 13, rr) > 0.5 ? 0.35 : -0.3), c * 53 + rr);
      }
    }
    ctx.restore();
  }

  /** Adds a closed ring to the current path without starting a new one. */
  private traceSubpath(ctx: CanvasRenderingContext2D, pts: [number, number][]): void {
    if (!pts || pts.length < 3) return;
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
  }

  private tracePath(ctx: CanvasRenderingContext2D, pts: [number, number][], close = false): void {
    if (!pts || pts.length < 2) return;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i][0], pts[i][1]);
    }
    if (close) ctx.closePath();
  }

  /** Animated water. Cheap enough to repaint every frame under the cached land layer. */
  drawSea(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    nowSec: number
  ): void {
    const { viewportW, viewportH } = camera;
    // Esri imagery shows muted blue-green water, not uniformly visible shallows.
    // Retain the original palette at dusk/night and keep tint independent of depth.
    const dayTint = this.mutedDaySea ? (1 - palette.night) * (1 - palette.dusk) : 0;
    if (dayTint === 1) {
      ctx.fillStyle = "#7da9ac";
    } else {
      const grad = ctx.createLinearGradient(0, 0, viewportW * 0.4, viewportH);
      const mid = dayTint ? mixHex(palette.seaMid, "#7da9ac", dayTint) : palette.seaMid;
      const deep = dayTint ? mixHex(palette.seaDeep, "#7da9ac", dayTint) : palette.seaDeep;
      grad.addColorStop(0, mid);
      grad.addColorStop(0.55, deep);
      grad.addColorStop(1, deep);
      ctx.fillStyle = grad;
    }
    ctx.fillRect(0, 0, viewportW, viewportH);

    ctx.save();
    camera.applyGroundTransform(ctx);

    // Wave ticks on a world-anchored grid covering the (rotated) viewport.
    const step = camera.zoom < 0.16 ? 420 : 280;
    const reach = Math.hypot(viewportW, viewportH / camera.pitch) / (2 * camera.zoom) + step;
    const x0 = Math.floor((camera.x - reach) / step) * step;
    const y0 = Math.floor((camera.y - reach) / step) * step;
    const right = camera.screenRight();

    ctx.strokeStyle =
      palette.night > 0.5 ? "rgba(130, 185, 235, 0.08)" : `rgba(255, 255, 255, ${0.22 - 0.10 * dayTint})`;
    ctx.lineWidth = Math.max(1.2 / camera.zoom, 2);
    ctx.lineCap = "round";
    ctx.beginPath();
    for (let y = y0; y <= camera.y + reach; y += step) {
      for (let x = x0; x <= camera.x + reach; x += step) {
        const shift = Math.sin(nowSec * 0.8 + x * 0.004 + y * 0.005) * 18;
        const jx = (hash01(x, y) - 0.5) * step * 0.7;
        const jy = (hash01(y, x) - 0.5) * step * 0.7;
        const cx = x + jx + right.vx * shift;
        const cy = y + jy + right.vy * shift;
        ctx.moveTo(cx - right.vx * 22, cy - right.vy * 22);
        ctx.lineTo(cx + right.vx * 22, cy + right.vy * 22);
      }
    }
    ctx.stroke();

    if (this.channelPts.length >= 2) {
      ctx.strokeStyle =
        palette.night > 0.5 ? "rgba(105, 195, 255, 0.16)" : "rgba(255, 255, 255, 0.28)";
      ctx.lineWidth = Math.max(2 / camera.zoom, 6);
      ctx.setLineDash([28 / Math.max(camera.zoom, 0.15), 24 / Math.max(camera.zoom, 0.15)]);
      ctx.beginPath();
      for (const run of this.channelRuns) {
        ctx.moveTo(run[0][0], run[0][1]);
        for (let i = 1; i < run.length; i++) ctx.lineTo(run[i][0], run[i][1]);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore();
  }

  /**
   * Everything that never moves: terrain, yards, roads, shadows, extruded
   * buildings and container stacks. Painted into the static cache, not per frame.
   */
  private craneWaterLampsCache?: Array<{ x: number; y: number; ux: number; uy: number; fwd: number; back: number }>;
  /**
   * Where each quay crane's floodlight falls on water: the point where the water starts under the boom,
   * plus how far the water runs in each direction along the boom axis (computed once; static layer only).
   *
   * The reviews drove three revisions. A round pool past the boom tip read as "no reflection". A
   * hand-built streak polygon read as "hard-edged floating shapes, one drawn on land". Probing the water
   * run fixed both, but drawing it away from the camera made it read as a vertical pillar in the close
   * quay view (#864). A reflection lies between the light and the viewer, so the draw step picks the
   * run direction that heads toward the camera on screen.
   */
  craneWaterLamps(): Array<{ x: number; y: number; ux: number; uy: number; fwd: number; back: number }> {
    if (!this.craneWaterLampsCache) {
      const out: Array<{ x: number; y: number; ux: number; uy: number; fwd: number; back: number }> = [];
      for (const cr of this.cranes) {
        if (cr.kind !== "sts") continue;
        const spec = CRANE_SPECS[cr.size];
        const reach = spec.gauge / 2 + spec.outreach;
        const wet = (t: number, sgn: number): boolean => this.isWater(cr.x + cr.dx * sgn * t, cr.y + cr.dy * sgn * t);
        let fwd = 0, back = 0;
        for (let t = reach * 0.45; t <= reach + 220; t += 8) {
          if (wet(t, 1)) fwd = t;
          if (wet(t, -1)) back = t;
        }
        if (fwd < reach * 0.45 && back < reach * 0.45) continue;
        const useFwd = fwd >= back;
        const ux = useFwd ? cr.dx : -cr.dx;
        const uy = useFwd ? cr.dy : -cr.dy;
        const run = useFwd ? fwd : back;
        // Start just inside the water so the first pixels are not on the quay or the hull.
        const start = Math.min(run, reach * 0.45 + 12);
        const x = cr.x + ux * start;
        const y = cr.y + uy * start;
        if (!this.isWater(x, y)) continue;
        out.push({ x, y, ux, uy, fwd: Math.max(0, fwd - start), back: Math.max(0, back - start) });
      }
      this.craneWaterLampsCache = out;
    }
    return this.craneWaterLampsCache;
  }

  /**
   * The reflection runs as they are drawn for this camera: each start point plus the end that heads
   * toward the viewer, clipped to water and capped at 130 m (a berthed hull is 30-50 m wide, so a longer
   * run crossed it and read as a pillar at close zoom).
   */
  craneReflectionRuns(camera: DioramaCamera): Array<{ x0: number; y0: number; x1: number; y1: number; halfW: number }> {
    const out: Array<{ x0: number; y0: number; x1: number; y1: number; halfW: number }> = [];
    for (const w of this.craneWaterLamps()) {
      // Pick the longer wet run, then shorten it until it reads on screen as a patch of light on the
      // water rather than a column: from the land-side camera a 130 m run on the basin is a tall
      // vertical streak (#864 review), while the same run alongside DGT lies flat. The cap is in screen
      // pixels, so it behaves the same at any zoom or camera angle.
      const useFwd = w.fwd >= w.back;
      const ux = useFwd ? w.ux : -w.ux;
      const uy = useFwd ? w.uy : -w.uy;
      const avail = Math.min(useFwd ? w.fwd : w.back, 130);
      if (avail < 20) continue;
      const from = camera.worldToScreen(w.x, w.y);
      let lo = 0, hi = avail;
      for (let it = 0; it < 12; it++) {
        const mid = (lo + hi) / 2;
        const to = camera.worldToScreen(w.x + ux * mid, w.y + uy * mid);
        if (Math.hypot(to.sx - from.sx, to.sy - from.sy) <= 46) lo = mid; else hi = mid;
      }
      if (lo < 20) continue;
      const x1 = w.x + ux * lo;
      const y1 = w.y + uy * lo;
      if (!this.isWater(x1, y1)) continue;
      out.push({ x0: w.x, y0: w.y, x1, y1, halfW: Math.min(26, 10 + lo * 0.13) });
    }
    return out;
  }

  drawStatic(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    cast: ShadowCast,
    /** "ground": everything flat plus shadows. "blocks": only the extruded buildings and stacks, on a
     *  transparent layer drawn over ground vehicles so they pass behind buildings. */
    part: "all" | "ground" | "blocks" = "all"
  ): void {
    const up = camera.upVector();
    const hs = heightScale(camera.zoom);
    const tilted = camera.lift > 0.01;

    ctx.save();
    camera.applyGroundTransform(ctx);
    if (part !== "blocks") {

    // 1. Shallow coastal water halo around land polygons. Its width is held near 6 px on screen:
    // a fixed 42 m band read as coastal shading from the wide view but as a pale beach along every
    // quay wall close up (Busan North Port review), where harbour basins drop straight to depth.
    ctx.lineJoin = "miter";
    ctx.miterLimit = 3;
    ctx.lineCap = "round";
    // Depth: one wide, very faint shelf. Five stepped rings (2026-12-12) made the basin read as
    // "jagged, staircase-like depth bands ... a rendering artifact rather than sea" (default-view review
    // that same day), because each ring is a stroke of the land polygon and its edges follow the
    // coast's straight segments. A single wide band at a low alpha has no visible edge pair.
    const dayTint = this.mutedDaySea ? (1 - palette.night) * (1 - palette.dusk) : 0;
    const haloM = coastHaloWidthM(camera.zoom);
    if (palette.night < 0.5 && dayTint < 1) {
      ctx.strokeStyle = palette.seaShallow;
      ctx.globalAlpha = 0.14 * (1 - dayTint);
      ctx.lineWidth = haloM * 9;
      for (const poly of this.landPolygons) {
        this.tracePath(ctx, poly.pts, true);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    ctx.globalAlpha = 1 - 0.72 * dayTint;
    for (const poly of this.landPolygons) {
      this.tracePath(ctx, poly.pts, true);
      ctx.strokeStyle = palette.seaShallow;
      ctx.lineWidth = haloM * (1 - 0.65 * dayTint);
      ctx.stroke();
    }

    ctx.globalAlpha = 1;

    // 2. Quay wall: the land slab seen from the side, so land sits above the water
    if (tilted) {
      const drop = 4.5 * hs;
      ctx.save();
      ctx.translate(-up.ux * drop, -up.uy * drop);
      ctx.fillStyle = shade(palette.landStroke, 0.78);
      for (const poly of this.landPolygons) {
        this.tracePath(ctx, poly.pts, true);
        ctx.fill();
      }
      for (const pier of this.piers) {
        if (!pier.closed) continue;
        this.tracePath(ctx, pier.pts, true);
        ctx.fill();
      }
      ctx.restore();
    }

    // 3. Landmass
    ctx.save();
    ctx.shadowColor = palette.night > 0.5 ? "rgba(0,0,0,0.55)" : "rgba(28,55,70,0.22)";
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 5;
    ctx.fillStyle = this.groundCover === "tropical" ? canopyPattern(ctx, coverTone("ground", palette.night)) : palette.land;
    // The drop shadow is cast once by all land together: each shadowed fill is its own blur pass (see
    // the land-use feather below). The polygons are filled unshadowed into a scratch layer, in order,
    // and the layer is drawn with the shadow.
    const landLayer = this.landPolygons.length > 1 ? scratchLayer(ctx) : null;
    if (landLayer) {
      landLayer.setTransform(1, 0, 0, 1, 0, 0);
      landLayer.clearRect(0, 0, landLayer.canvas.width, landLayer.canvas.height);
      landLayer.setTransform(ctx.getTransform());
      landLayer.fillStyle = ctx.fillStyle;
      for (const poly of this.landPolygons) {
        this.tracePath(landLayer, poly.pts, true);
        landLayer.fill();
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(landLayer.canvas as CanvasImageSource, 0, 0);
    } else {
      for (const poly of this.landPolygons) {
        this.tracePath(ctx, poly.pts, true);
        ctx.fill();
      }
    }
    ctx.restore();

    // 4. Landuse (parks, port yards, industrial zones), clipped to the land: OSM
    //    areas such as a port's industrial zone often span the harbour water too.
    ctx.save();
    if (this.landClip.length) {
      ctx.beginPath();
      for (const ring of this.landClip) this.traceSubpath(ctx, ring);
      ctx.clip();
    }
    // A container terminal is mapped as `industrial` far more often than as `port` (Hamburg's
    // Burchardkai and Tollerort are all industrial), so an industrial area carrying quay cranes takes
    // the yard slab tone too: otherwise its paving stayed the cream land colour and the terminal had
    // no paved yard at all (2026-12-07 Hamburg review).
    // Paint in land-use order, not in file order. OSM ways come back in an arbitrary order, so an
    // opaque bright `grass` polygon could land on top of the darker forest canopy and its sliver of
    // uncovered edge read as a pale strip lying on the terrain (2026-12-07 Panama review). Ground
    // cover goes first, then parks and grass, then built land, so the darker vegetation keeps its shape.
    // A hair of blur on the land-use fills. OSM land-use outlines are coarse and straight, so a calm
    // shaded terrain left them reading as flat cutouts pasted on the ground: 'no shading, same flat
    // colour throughout, straight edges cutting sharply against the shaded ground' (2026-07 Panama
    // review after the relief was calmed). Feathered edges sit the patch into the terrain without
    // turning the class colour itself into a wash.
    const softened = typeof ctx.filter === "string";
    // 1.4 px was under 1 % of a 150-200 px patch, so the seam was still a hard line (review of the first
    // attempt: 'every patch looks the same'). A patch only reads as embedded if its edge fades over
    // 6-12 px, which is what this feather does.
    // 7 px blurred the fills into fog: transitions read 40-80 px wide, the bank bands were lost and a
    // new straight seam appeared where the blurred area met unblurred grass (second review of this
    // change). 2.5 px softens the outline itself without smearing the class into haze.
    // The feather is applied ONCE to all land-use fills together, not per fill. A canvas filter set
    // while filling runs a separate blur pass for every polygon, and Busan North Port has hundreds of
    // them: one static bake took 300-450 ms on the GPU (5.6 s on a software canvas), which is the
    // hitch after every zoom, pan or rotation (interaction benchmark, 2026-12-12). The fills are
    // painted unblurred into a scratch layer and the layer is blurred onto the bake in one pass;
    // a 2.5 px feather of the union looks the same as feathering each patch.
    const outer = ctx;
    const layer = softened ? scratchLayer(outer) : null;
    const deferredPlots: (typeof this.landuseSorted)[number][] = [];
    const deferredFields: (typeof this.landuseSorted)[number][] = [];
    if (layer) {
      layer.setTransform(1, 0, 0, 1, 0, 0);
      layer.clearRect(0, 0, layer.canvas.width, layer.canvas.height);
      layer.setTransform(outer.getTransform());
    }
    {
    const ctx = layer ?? outer;
    for (const lu of this.landuseSorted) {
      this.tracePath(ctx, lu.pts, true);
      if (lu.kind === "park" || lu.kind === "grass" || lu.kind === "recreation_ground") {
        ctx.fillStyle = palette.park;
      } else if (
        lu.kind === "port" ||
        lu.kind === "harbour" ||
        (lu.kind === "industrial" && (this.areaHasCrane(lu.pts) || this.areaIsQuayside(lu.pts)))
      ) {
        ctx.fillStyle = palette.portYard;
      } else if (lu.kind === "bare_rock") {
        ctx.fillStyle = shade(palette.land, 0.86);
      } else if (this.groundCover === "tropical" && (lu.kind === "forest" || lu.kind === "scrub" || lu.kind === "wetland")) {
        // Mapped jungle: a canopy texture in world metres; scrub and wetland as flat tones.
        ctx.fillStyle = lu.kind === "forest" ? canopyPattern(ctx, coverTone("forest", palette.night)) : coverTone(lu.kind, palette.night);
      } else if (lu.kind === "scrub" || lu.kind === "wood" || lu.kind === "forest") {
        // `forest` is landuse=forest, which the fetch scripts store without reaching the tropical branch
        // above; without it a temperate port or airport forest polygon fell through to bare land.
        // A light tint over the ground: OSM scrub outlines are coarse and straight-edged, so at 0.4 a
        // single coarse polygon read as a translucent green rectangle lying on the terrain (2026-12-07
        // Panama review, next to the top-right buildings). A quarter of that still tints without
        // showing the polygon's edges as a plane.
        ctx.fillStyle = shade(palette.park, 0.9);
        ctx.globalAlpha = 0.16;
        ctx.fill();
        ctx.globalAlpha = 1;
        continue;
      } else if (lu.kind === "farmland" || lu.kind === "orchard") {
        // Cultivated land (OSM landuse=farmland/orchard). Without it, Gadeokdo's flat lowland was bare
        // land tone between the hills; with the minor street grid (#847) it read as "a ghost street
        // plan". A dry-field tone that follows the night level (the construction fill's lesson: a fixed
        // daylight tan stays lit after dark), and furrow rows drawn after the feathered composite.
        const field = lu.kind === "orchard" ? "#9DAA6E" : "#C4BB82";
        ctx.fillStyle = mixHex(palette.park, mixHex(field, "#2C3238", palette.night), 0.6);
        deferredFields.push(lu);
      } else if (lu.kind === "construction") {
        // Reclaimed land under construction is sand and fill, not a finished yard. Falling through to
        // `industrial` painted a 1,239 x 1,131 m and a 1,282 x 1,781 m polygon in the yard grey at
        // Busan New Port, which the review measured as "large reclaimed areas are untextured flat fills
        // ... grey slab" (2026-12-10). A warm fill sits just below the land tone instead, so a site
        // reads as bare ground being built on.
        // Sand, not land darkened. `shade` only scales toward black, so it produced taupe and the review
        // measured it as "taupe rather than sand ... to get sand, tint toward something like
        // (232,214,178)". Mixing land toward a warm tan keeps the site in the scene's palette while
        // shifting it off the neutral axis the land and the yard grey both sit on.
        // The tan is a daylight colour. Mixed in at a fixed 85 % it stayed day-bright after dark, and the
        // review of the night frame measured it as "the beige polygon west of DGT stays fully lit at
        // day brightness ... the brightest thing in the night frame" (2026-12-11). The sand now follows
        // the night level toward a dark warm earth, so the site darkens with the land around it.
        // The dark warm earth (#3B352A) kept the site warm-brown when every other night ground goes navy:
        // production samples after #840 put the fill at (56,52,44) next to land at (43,50,61), and three
        // whole-scene reviews in a row still called it "the tan area stays orange-brown at night". The
        // night end is now a neutral grey a step lighter than the ground, so the site still reads as open
        // fill but shares the night grade.
        ctx.fillStyle = mixHex(palette.land, mixHex("#DCD0A8", "#3A3D42", palette.night), 0.85);
        ctx.fill();
        // The land-use pass runs under a 2.5 px blur so a polygon's own edge fades into the ground
        // (see `softened` below). A blurred 1-3 px line disappears, so the plots are drawn with the
        // filter off and restored afterwards.
        // With the scratch layer the land-use fills are not filtered at all (the layer is blurred once
        // below), so the plots are drawn after that composite, unblurred. Setting `blur` back on here put
        // the per-polygon blur back on every later fill: 36 s of software raster to open Hamburg, against
        // 2.3 s with the filter off (workbench profile, 2026-12-12).
        if (layer) {
          deferredPlots.push(lu);
          continue;
        }
        const softNow = softened;
        if (softNow) ctx.filter = "none";
        // A fill site is not a blank slab: the imagery of Busan New Port's reclamation (z16,
        // 128.7490-128.7705 x 35.0800-35.0945, read 2026-12-12) shows preloaded plots divided by dikes
        // with a rectangular drain grid inside each plot, which is what makes the area read as a site
        // under construction rather than as an empty grey rectangle at the default view. Both are drawn
        // on a world-anchored grid so they survive zooming and never crawl between frames.
        this.drawFillPlots(ctx, camera, lu, palette);
        if (softNow) ctx.filter = "blur(2.5px)";
        continue;
      } else {
        ctx.fillStyle = palette.industrial;
      }
      ctx.fill();
    }
    }
    if (layer) {
      outer.save();
      outer.setTransform(1, 0, 0, 1, 0, 0);
      outer.filter = "blur(2.5px)";
      outer.drawImage(layer.canvas as CanvasImageSource, 0, 0);
      outer.restore();
      for (const lu of deferredPlots) this.drawFillPlots(outer, camera, lu, palette);
    }
    for (const lu of deferredFields) this.drawFieldRows(outer, camera, lu, palette);
    // 4b. Terrain relief: one drawImage of the baked overlay, still clipped to the land. A scene that
    // bakes the overlay wider (`terrainMarginM`, made with scripts/bake_terrain.py --margin-m) draws
    // it that much further, so land pushed off-screen by `landReachM` keeps its relief instead of
    // ending on a straight diagonal. The overlay is never stretched: that moved Hong Kong's hills off
    // their ridges (2026-12-07).
    if (this.terrainImage) {
      ctx.save();
      // Clip the baked overlay to the land, like the two paths below it already do.
      //
      // This path was the only one of the three without a clip, so the relief image painted over open
      // water as well as land. Measured on Busan New Port (2026-12-10): terrain.webp at the DGT
      // terminal's own coordinates is rgb(0,1,0) and at open sea rgb(0,0,0), i.e. the picture carries
      // its own dark cover for the water and puts it over the sea gradient - that is why the harbour's
      // shoreline read as dark patches instead of water. `this.terrain` (the PNG shade, 1550) and the
      // paved-yard repaint (1566) both wrap their draw in `landClip`; only this one did not.
      if (this.landClip.length) {
        ctx.save();
        ctx.beginPath();
        for (const ring of this.landClip) this.traceSubpath(ctx, ring);
        ctx.clip();
      }
      const wb = this.projection.worldBounds;
      const mx = wb.width * TERRAIN_MARGIN_FRAC + this.terrainMarginM;
      const my = wb.height * TERRAIN_MARGIN_FRAC + this.terrainMarginM;
      ctx.imageSmoothingEnabled = true;
      // By day the cover and hillshade sit over the land colour; at night they only darken it
      // (multiply), so sunlit slopes never glow brighter than the lit city.
      if (palette.night > 0.5) {
        if (this.mutedDaySea && typeof ctx.filter === "string") {
          // Multiplying the already dim land drives both shaded and midtone slopes toward
          // black. Keep luminance differences in the baked image but cap its brightest
          // channel at 56/255 before blending. No new asset or animated draw pass.
          ctx.filter = "saturate(0.65) brightness(0.22)";
          ctx.globalAlpha = 0.78;
        } else {
          ctx.globalCompositeOperation = "multiply";
          ctx.globalAlpha = 0.85;
        }
      }
      ctx.drawImage(this.terrainImage, wb.minX - mx, wb.minY - my, wb.width + 2 * mx, wb.height + 2 * my);
      if (this.landClip.length) ctx.restore();
      ctx.restore();
    }
    ctx.restore();

    // 4b. Hill shade over the land (baked relief image).
    if (this.terrain && this.landClip.length) {
      ctx.save();
      ctx.beginPath();
      for (const ring of this.landClip) this.traceSubpath(ctx, ring);
      ctx.clip();
      this.terrain.draw(ctx, palette.night);
      ctx.restore();
    }

    // 4d. Paved port yards again, over the baked relief overlay.
    // A terminal apron is flat concrete, so the hillshade in `terrain.webp` has nothing to say about it -
    // but it is drawn after the land-use fills, so the Sinseondae slope's shading lands on the yard
    // paving: "the hill's dark shading spills onto the yard paving and the stacks run straight into the
    // slope" (operating review 2026-12-10). The previous attempt gated on `this.terrain` (the PNG-shade
    // path, which only Panama uses) and changed nothing here; this scene bakes `terrain.webp` instead, so
    // the repaint has to follow `terrainImage`.
    if (this.terrainImage && this.landClip.length) {
      ctx.save();
      ctx.beginPath();
      for (const ring of this.landClip) this.traceSubpath(ctx, ring);
      ctx.clip();
      ctx.fillStyle = palette.portYard;
      for (const lu of this.landuseSorted) {
        if (
          !(
            lu.kind === "port" ||
            lu.kind === "harbour" ||
            (lu.kind === "industrial" && (this.areaHasCrane(lu.pts) || this.areaIsQuayside(lu.pts)))
          )
        )
          continue;
        this.tracePath(ctx, lu.pts, true);
        ctx.fill();
      }
      ctx.restore();
    }

    // Paint the continuous apron before roads/rail, using the same material
    // as the adjoining yard. This has no effect on routes or yard placement.
    if (this.bnctGateApron.length > 0) {
      this.tracePath(ctx, this.bnctGateApron, true);
      ctx.fillStyle = palette.portYard;
      ctx.fill();
    }

    // Only the surveyed footprint, at scales where the pavement is distinguishable.
    if (this.landsideParking && camera.zoom >= 0.3) {
      const { ring, cars } = this.landsideParking;
      const [x, y] = ring[0];
      const { sx, sy } = camera.worldToScreen(x, y);
      const margin = camera.zoom * 200;
      if (sx >= -margin && sx <= camera.viewportW + margin && sy >= -margin && sy <= camera.viewportH + margin) {
        this.tracePath(ctx, ring, true);
        ctx.fillStyle = mixHex(palette.portYard, "#777d7e", 0.48 * (1 - palette.night));
        ctx.fill();
        if (camera.zoom >= 0.75) for (const car of cars) {
          this.tracePath(ctx, car.ring, true);
          ctx.fillStyle = shade(car.paint, 1 - 0.67 * palette.night);
          ctx.fill();
        }
      }
    }

    // 5. Inland water cutouts (islands inside a water multipolygon stay land)
    for (const wp of this.waterPolygons) {
      this.tracePath(ctx, wp.pts, true);
      for (const hole of wp.holes ?? []) this.traceSubpath(ctx, hole);
      ctx.fillStyle = palette.seaMid;
      ctx.fill("evenodd");
      ctx.strokeStyle = palette.landStroke;
      ctx.lineWidth = Math.max(1.5, 1.0 / camera.zoom);
      ctx.stroke();
    }

    // 6. Breakwaters & piers
    for (const bw of this.breakwaters) {
      this.tracePath(ctx, bw.pts, Boolean(bw.closed));
      if (bw.closed) {
        ctx.fillStyle = palette.breakwater;
        ctx.fill();
      } else {
        ctx.strokeStyle = palette.breakwater;
        ctx.lineWidth = 18;
        ctx.stroke();
      }
    }

    for (const pier of this.piers) {
      this.tracePath(ctx, pier.pts, Boolean(pier.closed));
      if (pier.closed) {
        ctx.fillStyle = palette.pier;
        ctx.fill();
        ctx.strokeStyle = palette.landStroke;
        ctx.lineWidth = 3;
        ctx.stroke();
      } else {
        ctx.strokeStyle = palette.pier;
        ctx.lineWidth = 10;
        ctx.stroke();
      }
    }

    // 7. Crisp coastline / quay edge
    ctx.strokeStyle = palette.landStroke;
    ctx.lineWidth = Math.max(2, 1.4 / camera.zoom);
    for (const c of this.coastlines) {
      this.tracePath(ctx, c.pts, Boolean(c.closed));
      ctx.stroke();
    }

    // 7b. Rail bridges: deck slab and shadow under the rails that cross water.
    if (this.railDecks.length > 0 && camera.zoom > 0.12) {
      ctx.lineCap = "butt";
      ctx.strokeStyle = `rgba(8, 18, 28, ${(0.22 * cast.strength).toFixed(3)})`;
      ctx.lineWidth = 9;
      ctx.beginPath();
      for (const [a, b] of this.railDecks) {
        ctx.moveTo(a[0] + cast.dx * 6, a[1] + cast.dy * 6);
        ctx.lineTo(b[0] + cast.dx * 6, b[1] + cast.dy * 6);
      }
      ctx.stroke();
      ctx.strokeStyle = shade(palette.bridgeDeck, 0.72);
      ctx.lineWidth = 8;
      ctx.beginPath();
      for (const [a, b] of this.railDecks) {
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
      }
      ctx.stroke();
      ctx.strokeStyle = palette.bridgeDeck;
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.lineCap = "round";
    }

    // 8. Railways: ballast bed, then rail line with sleeper ticks when close
    if (camera.zoom > 0.12) {
      ctx.lineCap = "butt";
      if (camera.zoom > 0.45) {
        ctx.strokeStyle = shade(palette.land, 0.9);
        ctx.lineWidth = 6.5;
        for (const r of this.railways) {
          this.tracePath(ctx, r.pts, false);
          ctx.stroke();
        }
        ctx.strokeStyle = palette.rail;
        ctx.lineWidth = 4.2;
        ctx.setLineDash([0.9, 2.1]);
        for (const r of this.railways) {
          this.tracePath(ctx, r.pts, false);
          ctx.stroke();
        }
        ctx.setLineDash([]);
      }
      ctx.strokeStyle = palette.rail;
      ctx.lineWidth = camera.zoom > 0.45 ? 1.6 : Math.max(2.2, 1.2 / camera.zoom);
      for (const r of this.railways) {
        this.tracePath(ctx, r.pts, false);
        ctx.stroke();
      }
      ctx.lineCap = "round";
    }

    // 9. Roads: all casings first, then surfaces (so junctions merge), then lane marks
    //
    // A road that crosses open water without being tagged `bridge` is a mapping gap, and drawing it
    // lays a grey ribbon across the basin: the 2026-12-12 Busan New Port review measured "a dark road
    // polyline draped flat on water with no bridge deck, next to the actual bridge" at
    // (1260-1295, 384-445) and (1225-1240, 450-460). Those stretches are cut here; the bridge itself
    // still draws, because it lives in the bridges layer.
    // Water rings in this scene are drawn a few metres inside the quay edge, so a ribbon can sit on the
    // visible water while every probe lands just outside the polygon. A small outward margin closes that
    // gap; the second Busan pass still measured "dark road lines lying on the water next to the HPNT
    // bridges, (1262,430) to (1286,385)" with the exact-polygon test.
    // A water ring is a polygon with many vertices, and this runs once per road probe: the first
    // version of the margin cost enough to fail the block-bake time cap ("yard bake cost ... under the
    // call and time cap"). Each polygon therefore gets a precomputed box grown by the margin, and the
    // polygon test only runs for probes inside that box.
    const waterMarginM = 12;
    // `waterPolygons` is incomplete for a port scene: Busan New Port maps only 10 water rings, the
    // largest about 270 m across, so the channel between DGT and PNIT has no polygon at all and the cut
    // could not fire there ("dark road segment over open water east of HPNT, (1265,433)->(1292,385)",
    // 2026-12-12). The land rings are complete, so for a road the complement of land is water: a probe
    // that is inside no land polygon is on water by definition. Both tests run; either one cuts.
    const landRings = this.landPolygons.map((g) => {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const q of g.pts) {
        if (q[0] < minX) minX = q[0];
        if (q[0] > maxX) maxX = q[0];
        if (q[1] < minY) minY = q[1];
        if (q[1] > maxY) maxY = q[1];
      }
      return { pts: g.pts, minX, minY, maxX, maxY, area: Math.abs((maxX - minX) * (maxY - minY)) };
    });
    // The largest land mass is the mainland; a probe outside every land ring AND inside the mainland's
    // bounding box is in a basin, not in open sea beyond the map edge.
    const mainland = landRings.reduce((a, b) => (b.area > a.area ? b : a), landRings[0] ?? { pts: [], minX: 0, minY: 0, maxX: 0, maxY: 0, area: 0 });
    const inAnyLand = (p: Pt): boolean => {
      for (const r of landRings) {
        if (p[0] < r.minX || p[0] > r.maxX || p[1] < r.minY || p[1] > r.maxY) continue;
        if (pointInPolygon(p[0], p[1], r.pts)) return true;
      }
      return false;
    };
    const inBasin = (p: Pt): boolean =>
      landRings.length > 0 &&
      p[0] >= mainland.minX && p[0] <= mainland.maxX && p[1] >= mainland.minY && p[1] <= mainland.maxY &&
      !inAnyLand(p);
    const waterBoxes = this.waterPolygons.map((w) => {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const q of w.pts) {
        if (q[0] < minX) minX = q[0];
        if (q[0] > maxX) maxX = q[0];
        if (q[1] < minY) minY = q[1];
        if (q[1] > maxY) maxY = q[1];
      }
      return { pts: w.pts, gadeokCanal: w === this.gadeokCanal, minX: minX - waterMarginM, minY: minY - waterMarginM, maxX: maxX + waterMarginM, maxY: maxY + waterMarginM };
    });
    const bankWest = this.projection.lonLatToWorld(128.81125, 35.06031);
    const bankEast = this.projection.lonLatToWorld(128.81836, 35.06015);
    const overWater = (p: Pt, bankSegment: boolean): boolean => {
      if (inBasin(p)) return true;
      for (const b of waterBoxes) {
        if (p[0] < b.minX || p[0] > b.maxX || p[1] < b.minY || p[1] > b.maxY) continue;
        if (pointInPolygon(p[0], p[1], b.pts)) return true;
        // On the photo-confirmed bank segment, clip only where the drawn road
        // casing reaches this canal, not within the open-basin safety halo.
        const pad = b.gadeokCanal && bankSegment ? (ROAD_WIDTH_M("tertiary") + 3) / 2 : waterMarginM;
        for (const [dx, dy] of [[pad, 0], [-pad, 0], [0, pad], [0, -pad]]) {
          if (pointInPolygon(p[0] + dx, p[1] + dy, b.pts)) return true;
        }
      }
      return false;
    };
    const roadRuns = (pts: readonly Pt[], kind?: string): Pt[][] => {
      if (this.waterPolygons.length === 0 && landRings.length === 0) return [pts as Pt[]];
      // Sample along every edge, not only at its vertices: an OSM way is node-sparse, so a single
      // 300 m edge can span a whole basin with both ends on land - and that is exactly the case the
      // 2026-12-12 Busan review still measured after the vertex-only version ("dark road polyline still
      // over open water beside the light bridge, (1286,384) to (1262,430)").
      const probes: Pt[] = [];
      for (let i = 0; i < pts.length; i++) {
        probes.push(pts[i]);
        if (i + 1 < pts.length) {
          const a = pts[i];
          const b = pts[i + 1];
          const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 10));
          for (let k = 1; k < n; k++) {
            probes.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
          }
        }
      }
      const out: Pt[][] = [];
      let run: Pt[] = [];
      for (const p of probes) {
        const t = (p[0] - bankWest.x) / (bankEast.x - bankWest.x);
        const bankSegment = this.gadeokCanal !== undefined && kind === "tertiary" && t >= 0 && t <= 1 &&
          Math.abs(p[1] - (bankWest.y + t * (bankEast.y - bankWest.y))) < 0.05;
        if (overWater(p, bankSegment)) {
          if (run.length >= 2) out.push(run);
          run = [];
        } else {
          run.push(p);
        }
      }
      if (run.length >= 2) out.push(run);
      return out;
    };
    const visibleRoads = this.roads
      .filter((rd) => {
        const major = rd.kind === "motorway" || rd.kind === "trunk";
        const tertiary = rd.kind === "tertiary";
        if (tertiary && camera.zoom < 0.2) return false;
        if (!major && !tertiary && camera.zoom < 0.12) return false;
        return true;
      })
      .flatMap((rd) => roadRuns(rd.pts, rd.kind).map((pts) => ({ ...rd, pts })));
    const roadWidth = ROAD_WIDTH_M;
    ctx.lineJoin = "round";
    // Minor streets under the main roads: the towns and back areas had no street grid at all, because
    // the scene map kept only tertiary and above (whole-scene reviews: apartment blocks "on bare
    // ground", "no street grid"). Thin, casing a shade lighter than the main roads' so the grid
    // reads as secondary, and clipped off the water like every other road.
    if (this.minorRoads.length > 0 && camera.zoom >= 0.12) {
      const minor = this.minorRoads.flatMap((rd) => roadRuns(rd.pts, rd.kind).map((pts) => ({ ...rd, pts })));
      const minorWidth = (kind?: string): number => (kind === "service" ? 3.6 : 5);
      ctx.strokeStyle = palette.roadCasing;
      ctx.globalAlpha = 0.75;
      for (const rd of minor) {
        this.tracePath(ctx, rd.pts, false);
        ctx.lineWidth = minorWidth(rd.kind) + 2;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = palette.roadMinor;
      for (const rd of minor) {
        this.tracePath(ctx, rd.pts, false);
        ctx.lineWidth = minorWidth(rd.kind);
        ctx.stroke();
      }
    }
    ctx.strokeStyle = palette.roadCasing;
    for (const rd of visibleRoads) {
      this.tracePath(ctx, rd.pts, false);
      ctx.lineWidth = roadWidth(rd.kind) + 3;
      ctx.stroke();
    }
    for (const rd of visibleRoads) {
      const major = rd.kind === "motorway" || rd.kind === "trunk";
      this.tracePath(ctx, rd.pts, false);
      ctx.strokeStyle = major ? palette.roadMajor : palette.roadMinor;
      ctx.lineWidth = roadWidth(rd.kind);
      ctx.stroke();
    }
    // Lane paint: yellow center line, dashed white dividers on multi-lane roads
    if (camera.zoom > 0.55) {
      const paintAlpha = palette.night > 0.5 ? 0.45 : 0.85;
      ctx.lineCap = "butt";
      ctx.lineWidth = 0.45;
      const busLane = this.region.road.busLane;
      if (busLane) {
        for (const rd of visibleRoads) {
          if (!busLane.classes.includes(rd.kind ?? "")) continue;
          this.tracePath(ctx, rd.pts, false);
          ctx.strokeStyle = palette.night > 0.5 ? shade(busLane.paving, 0.5) : busLane.paving;
          ctx.globalAlpha = 0.7;
          ctx.lineWidth = 5.6;
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        ctx.lineWidth = 0.45;
      }
      ctx.globalAlpha = paintAlpha;
      ctx.strokeStyle = this.region.road.centerLine;
      for (const rd of visibleRoads) {
        if (rd.kind === "tertiary") continue;
        this.tracePath(ctx, rd.pts, false);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      if (this.crosswalks.length > 0) {
        drawCrosswalks(ctx, this.crosswalks, paintAlpha, (x, y) => {
          const c = camera.worldToScreen(x, y);
          return c.sx > -30 && c.sx < camera.viewportW + 30 && c.sy > -30 && c.sy < camera.viewportH + 30;
        });
        ctx.lineCap = "butt";
      }
      ctx.strokeStyle = `rgba(255, 255, 255, ${paintAlpha})`;
      ctx.lineWidth = 0.35;
      ctx.setLineDash([3, 5]);
      for (const rd of visibleRoads) {
        if (rd.kind !== "motorway" && rd.kind !== "trunk") continue;
        for (const d of [3.3, -3.3]) {
          this.tracePath(ctx, offsetPolyline(rd.pts, d), false);
          ctx.stroke();
        }
      }
      ctx.setLineDash([]);
      ctx.lineWidth = 0.3;
      for (const rd of visibleRoads) {
        if (rd.kind === "tertiary") continue;
        const half = roadWidth(rd.kind) / 2 - 0.5;
        for (const d of [half, -half]) {
          this.tracePath(ctx, offsetPolyline(rd.pts, d), false);
          ctx.stroke();
        }
      }
      ctx.lineCap = "round";
    }

    // 9a. Road tunnels: the covered alignment between the portals, with dark portal mouths, so a
    //     road that dives under a hill reads as one road and not as two loose ends.
    if (this.tunnels.length > 0) {
      ctx.save();
      ctx.lineCap = "butt";
      ctx.setLineDash([9, 7]);
      // Review of the Gadeok bores (#839): light-grey dashes on the dark night ground outshone the lit
      // road, and at close zooms the full-alpha dashes read like rail sleepers. The covered alignment
      // is a hint, so at night it stays a shade darker than the ground. The day tone is unchanged:
      // at 0.24 the dashes vanished over the Gadeokdo canopy (#840 preview review).
      ctx.strokeStyle = palette.night > 0.5 ? "rgba(96, 108, 124, 0.2)" : "rgba(70, 78, 88, 0.34)";
      for (const t of this.tunnels) {
        this.tracePath(ctx, t.pts, false);
        ctx.lineWidth = ROAD_WIDTH_M(t.kind) * 0.55;
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.fillStyle = palette.night > 0.5 ? "rgba(2, 6, 12, 0.85)" : "rgba(28, 32, 38, 0.8)";
      for (const t of this.tunnels) {
        const w = ROAD_WIDTH_M(t.kind) / 2 + 1;
        for (const [a, b] of [
          [t.pts[0], t.pts[1]],
          [t.pts[t.pts.length - 1], t.pts[t.pts.length - 2]],
        ] as const) {
          const dx = b[0] - a[0];
          const dy = b[1] - a[1];
          const len = Math.hypot(dx, dy) || 1;
          const ux = dx / len;
          const uy = dy / len;
          ctx.beginPath();
          ctx.moveTo(a[0] - uy * w, a[1] + ux * w);
          ctx.lineTo(a[0] + uy * w, a[1] - ux * w);
          ctx.lineTo(a[0] + uy * w + ux * 7, a[1] - ux * w + uy * 7);
          ctx.lineTo(a[0] - uy * w + ux * 7, a[1] + ux * w + uy * 7);
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // 9b. Night: warm floodlight pools over the container yards
    if (palette.night > 0.3) {
      for (const yard of this.yardLights) {
        const g = ctx.createRadialGradient(yard.x, yard.y, yard.r * 0.1, yard.x, yard.y, yard.r);
        g.addColorStop(0, `rgba(255, 206, 128, ${0.3 * palette.night})`);
        g.addColorStop(1, "rgba(255, 206, 128, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(yard.x, yard.y, yard.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 9b0. Night: the quay cranes' boom floodlights on the water outboard of the quay. Three whole-scene
    //      reviews of Busan New Port read the night basin as one flat teal with "no light reflected
    //      under the crane glows". The light falls on the water off the boom, so a soft warm pool is laid
    //      on the sea there in this static layer, under the ships (a berthed hull covers it) and under
    //      the per-frame crane glow. Only cranes whose pool centre is on water get one.
    if (palette.night > 0.35 && this.cranes.length > 0) {
      for (const w of this.craneReflectionRuns(camera)) {
        const len = Math.hypot(w.x1 - w.x0, w.y1 - w.y0) || 1;
        ctx.save();
        ctx.translate((w.x0 + w.x1) / 2, (w.y0 + w.y1) / 2);
        ctx.rotate(Math.atan2(w.y1 - w.y0, w.x1 - w.x0));
        ctx.scale(len / 2, w.halfW);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        g.addColorStop(0, `rgba(255, 212, 138, ${(0.28 * palette.night).toFixed(3)})`);
        g.addColorStop(0.45, `rgba(255, 206, 132, ${(0.12 * palette.night).toFixed(3)})`);
        g.addColorStop(1, "rgba(255, 200, 128, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, 1, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 9b'. Night: pools under the yard high masts of the generated yards. The mast is 32 m tall and
    // its floodlight washes about 80 m of ground, so the pool keeps r = 82 m. A flat, wide falloff
    // turned the yard into an even beige carpet in review; a bright core and a quick falloff leave
    // dark gaps between lamps so each mast reads as its own pool (Busan North Port night review).
    if (palette.night > 0.3 && this.yardMasts.length > 0) {
      // One pool per mast, but at 82 m radius and 0.32 core alpha a row of masts still merged into a
      // continuous glowing band along the quay, which read as fog rather than lamplight (2026-12-07
      // Singapore Strait review, after the lamp sprite was already tightened). The wash is cut so each
      // mast keeps a lit centre and the gaps between masts stay dark, the way a real terminal looks.
      // 68 px measured 5.8 in review, but 48 px gave the same scene 5.5 with the bands still joined at
      // Keppel: past this point shrinking the reach costs brightness without separating the masts
      // (they sit closer on screen than twice the reach at overview zoom). Kept at 68 and left the
      // remaining merge as a recorded gap rather than traded for a dimmer apron.
      // Busan New Port: light the pavement at each mast, not the full container-block footprint.
      // A tighter shoulder keeps the pools local and leaves the stack pass to occlude the pavement.
      const r = this.useLocalYardPools ? 54 : 68;
      const core = this.useLocalYardPools
        ? `rgba(255, 228, 180, ${0.40 * palette.night})`
        : `rgba(255, 214, 150, ${0.2 * palette.night})`;
      const shoulder = this.useLocalYardPools
        ? `rgba(255, 228, 180, ${0.14 * palette.night})`
        : `rgba(255, 214, 150, ${0.07 * palette.night})`;
      for (const m of this.yardMasts) {
        const c = camera.worldToScreen(m[0], m[1]);
        const reach = r * camera.zoom + 20;
        if (c.sx < -reach || c.sx > camera.viewportW + reach || c.sy < -reach || c.sy > camera.viewportH + reach) continue;
        const g = ctx.createRadialGradient(m[0], m[1], 4, m[0], m[1], r);
        g.addColorStop(0, core);
        g.addColorStop(0.35, shoulder);
        g.addColorStop(1, this.useLocalYardPools ? "rgba(255, 228, 180, 0)" : "rgba(255, 214, 150, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(m[0], m[1], r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 9c. Night: street lamp pools along the bigger roads
    if (palette.night > 0.3 && camera.zoom > 0.25) {
      // The pool is a fixed size ON SCREEN. It was 17 world metres, which at a port overview zoom of
      // 0.35 px/m is 6 px across: measured on the operating night frame, the lamp pass ran (711 lamps,
      // all on land, zoom over its gate) and left no visible pool anywhere, so "no street lamps along
      // the roads" survived the fix that gave the scene lamps at all. Radius in world metres = 11 px /
      // zoom, and the pool alpha is raised off the old 0.34 because a 6 px disc at 0.34 over a dark road
      // is under one grey step.
      const lampR = 11 / Math.max(0.12, camera.zoom);
      const lampUp = 8 * hs;
      const bulbs: Pt[] = [];
      for (const lamp of this.streetLamps) {
        const c = camera.worldToScreen(lamp[0], lamp[1]);
        if (c.sx < -40 || c.sx > camera.viewportW + 40 || c.sy < -40 || c.sy > camera.viewportH + 40) continue;
        const g = ctx.createRadialGradient(lamp[0], lamp[1], lampR * 0.15, lamp[0], lamp[1], lampR);
        g.addColorStop(0, `rgba(255, 216, 152, ${0.62 * palette.night})`);
        g.addColorStop(0.55, `rgba(255, 208, 140, ${0.3 * palette.night})`);
        g.addColorStop(1, "rgba(255, 200, 130, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(lamp[0], lamp[1], lampR, 0, Math.PI * 2);
        ctx.fill();
        bulbs.push([lamp[0] + up.ux * lampUp, lamp[1] + up.uy * lampUp]);
      }
      ctx.fillStyle = `rgba(255, 236, 190, ${0.9 * palette.night})`;
      ctx.beginPath();
      for (const b of bulbs) {
        ctx.moveTo(b[0] + 1.1, b[1]);
        ctx.arc(b[0], b[1], 1.1, 0, Math.PI * 2);
      }
      ctx.fill();
    }

    // 9d. Park trees (canopies are round on screen, so they are drawn as counter-squashed ellipses)
    if (this.trees.length > 0 && (camera.zoom > 0.28 || (camera.zoom > 0.09 && this.trees.some((t) => t.cluster)))) {
      const squash = 1 / camera.pitch;
      const seen: Tree[] = [];
      for (const t of this.trees) {
        if (camera.zoom <= 0.28 && !t.cluster) continue;
        const c = camera.worldToScreen(t.x, t.y);
        if (c.sx < -40 || c.sx > camera.viewportW + 40 || c.sy < -40 || c.sy > camera.viewportH + 60) continue;
        seen.push(t);
      }
      // A canopy-cluster centre stands for a patch of forest 24-36 m across. Drawn as one dome it read
      // at close zooms as "trees 2-3x too large and all the same shape" (Busan New Port whole-scene
      // reviews 2026-12-13, 35-45 px crowns at zoom 1.5). From zoom 0.5 each cluster is drawn as three
      // smaller crowns of varied size, tone and height around its centre, covering the same patch;
      // below that the single dome stays, because the split crowns would fall under a pixel.
      if (camera.zoom >= 0.5) {
        const split: Tree[] = [];
        for (const t of seen) {
          if (!t.cluster) {
            split.push(t);
            continue;
          }
          // Two to four crowns with an uneven spread, so neighbouring clusters do not repeat one
          // three-lobed shape (#859 review: "a repeated clover pattern"); sized so the crowns cover
          // about the old dome's ground rather than thinning the stand.
          const a0 = hash01(t.x * 0.37, t.y * 0.53) * Math.PI * 2;
          const pick = hash01(t.y * 0.41, t.x * 0.29);
          const n = pick < 0.25 ? 2 : pick < 0.75 ? 3 : 4;
          const spread = 0.28 + 0.26 * hash01(t.x * 1.7, t.y * 0.9);
          for (let k = 0; k < n; k++) {
            const j = hash01(t.x + k * 17.1, t.y - k * 9.3);
            const a = a0 + (k * Math.PI * 2) / n + (j - 0.5) * 1.1;
            const d = t.r * spread * (0.7 + 0.6 * j);
            const r = t.r * (n === 2 ? 0.66 : n === 3 ? 0.56 : 0.5) * (0.85 + 0.3 * j);
            split.push({ cluster: true, x: t.x + Math.cos(a) * d, y: t.y + Math.sin(a) * d,
              h: t.h * (0.78 + 0.34 * j), r, tone: t.tone * (0.9 + 0.2 * j), sub: true });
          }
        }
        seen.length = 0;
        seen.push(...split);
      }
      // Match the crane sprite's sun gate. A forced day palette can still be backed by
      // a below-horizon sun, and disabling shadows must not leave displaced tree discs.
      if (cast.strength > 0 && seen.length > 0) {
        ctx.fillStyle = `rgba(32, 44, 60, ${0.16 * cast.strength})`;
        ctx.beginPath();
        for (const t of seen) {
          const ox = t.x + cast.dx * t.h * 0.7;
          const oy = t.y + cast.dy * t.h * 0.7;
          ctx.moveTo(ox + t.r, oy);
          ctx.arc(ox, oy, t.r, 0, Math.PI * 2);
        }
        ctx.fill();
      }
      seen.sort((a, b) => camera.depthOf(a.x, a.y) - camera.depthOf(b.x, b.y));
      for (const t of seen) {
        const h = t.h * hs;
        // Keep the existing dome and dark underside; a restrained crown highlight
        // separates woodland from the hillshade in night close-ups only.
        // Split crowns take a third of the night highlight: at full strength each one lit separately and
        // the hill read as scattered bright dots (#859 review).
        const nightCrown = t.cluster && camera.zoom >= 0.45
          ? Math.max(0, Math.min(1, (palette.night - 0.65) / 0.27)) * (t.sub ? 0.35 : 1) : 0;
        ctx.fillStyle = shade(palette.park, 0.58 * t.tone);
        ctx.beginPath();
        ctx.ellipse(t.x + up.ux * h * 0.5, t.y + up.uy * h * 0.5, t.r, t.r * squash, -camera.rotation, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = shade(palette.park, (0.78 + 0.37 * nightCrown) * t.tone);
        ctx.beginPath();
        ctx.ellipse(t.x + up.ux * h, t.y + up.uy * h, t.r * 0.72, t.r * 0.72 * squash, -camera.rotation, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Canal locks: concrete walls and wall-top tracks, then the gates and mules (cached sprites).
    if (this.canalLocks) {
      this.canalLocks.drawWalls(ctx, camera, palette, hs);
      this.canalLocks.drawModels(ctx, camera, palette, hs, true);
    }

    // Cast shadow of the inverted-Y pylons on the water (the deck casts its own, per frame).
    if (this.cableStayed && tilted) this.fillPylonShadows(ctx, hs, cast);
    if (this.harborLandmarks.length > 0 && tilted) this.fillLandmarkShadows(ctx, hs, cast);

    }

    // 10. Extruded blocks: buildings and container stacks, shadows first.
    // A building prism is worth drawing from the widest default view: the old 0.11 threshold was
    // above some scenes' own overview zoom (Busan New Port opens at 0.107 on a 1600x1000 window and
    // 0.080 on a phone), so their overview showed bare land with no building at all.
    const prisms: Prism[] = [];
    if (camera.zoom > PRISM_MIN_ZOOM) prisms.push(...this.buildingPrisms);
    if (camera.zoom > PRISM_MIN_ZOOM) prisms.push(...this.stackPrisms);
    if (camera.zoom > PRISM_MIN_ZOOM && this.yardBayPrisms.length > 0) {
      // Generated yards: only what falls inside the baked area joins the sort and the shadows.
      const yard =
        camera.zoom >= YARD_BAY_ZOOM ? [...this.yardBayPrisms, ...this.yardGantryPrisms] : this.yardBlockPrisms;
      const slackW = camera.viewportW * 0.1 + 60;
      const slackH = camera.viewportH * 0.1 + 80;
      for (const p of yard) {
        const c = camera.worldToScreen(p.cx, p.cy);
        if (c.sx < -slackW || c.sx > camera.viewportW + slackW || c.sy < -slackH || c.sy > camera.viewportH + slackH) continue;
        prisms.push(p);
      }
    }

    if (prisms.length > 0) {
      if (tilted) {
        if (part !== "blocks") this.fillPrismShadows(ctx, camera, prisms.filter((p) => !p.gantry && !p.openCanopy), hs, palette, cast);
        prisms.sort((a, b) => camera.depthOf(a.cx, a.cy) - camera.depthOf(b.cx, b.cy));
      }
      const viewer = camera.towardViewer();
      const right = camera.screenRight();
      const night = palette.night > 0.6;
      const litAlpha = Math.min(0.9, palette.night * 0.95);
      // Lit windows from the wide default view onward: below zoom 0.3 a real window is under a
      // pixel, so `nightWindowGrid` merges windows into cells about 2 px across (the wide night
      // view used to show a dark city with no lit window at all).
      const showWindows = tilted && palette.night > 0.3 && camera.zoom > 0.06;
      const grid = nightWindowGrid(camera.zoom);
      for (const p of part === "ground" ? [] : prisms) {
        const isStack = p.color !== undefined;
        // Skip blocks outside the baked area.
        const c = camera.worldToScreen(p.cx, p.cy);
        const slack = (Math.sqrt(p.area) * 1.5 + p.h * hs) * camera.zoom + 40;
        if (
          c.sx < -slack ||
          c.sx > camera.viewportW + slack ||
          c.sy < -slack ||
          c.sy > camera.viewportH + slack
        ) {
          continue;
        }
        if (p.gantry) {
          if (part !== "ground") this.drawYardGantry(ctx, p, up, hs, palette.night, camera);
          continue;
        }
        if (p.openCanopy) {
          // The long edge spans the gate lanes. The photo supports a shallow
          // vault and a row of slender supports; heights and spacing are illustrative.
          const ring = p.ring;
          const length = (i: number) => Math.hypot(ring[i][0] - ring[i + 1][0], ring[i][1] - ring[i + 1][1]);
          const k = length(0) > length(1) ? 0 : 1;
          const [a, b, c, d] = [0, 1, 2, 3].map((i) => ring[(k + i) % 4]);
          const at = (along: number, across: number, h: number): Pt => [
            (a[0] + (b[0] - a[0]) * along) * (1 - across) + (d[0] + (c[0] - d[0]) * along) * across + up.ux * h,
            (a[1] + (b[1] - a[1]) * along) * (1 - across) + (d[1] + (c[1] - d[1]) * along) * across + up.uy * h,
          ];
          const lift = tilted ? p.h * hs : 0;
          const roofHeight = (across: number) => lift + (tilted ? hs * 0.85 * 4 * across * (1 - across) : 0);
          if (tilted && camera.zoom >= 0.65) {
            // One fixed row on the western side; footings are schematic.
            const row = a[0] + b[0] < c[0] + d[0] ? 0.10 : 0.90;
            const posts = Array.from({ length: 7 }, (_, i) => 0.08 + i * 0.14);
            if (camera.zoom >= 1.2) {
              ctx.fillStyle = mappedTone("#666862", palette.night);
              ctx.beginPath();
              for (const along of posts) {
                const [x, y] = at(along, row, 0);
                ctx.moveTo(x + 0.78, y);
                ctx.arc(x, y, 0.78, 0, Math.PI * 2);
              }
              ctx.fill();
            }
            ctx.strokeStyle = mappedTone("#c5c9c8", palette.night);
            ctx.lineWidth = 0.85;
            ctx.beginPath();
            for (const along of posts) {
              ctx.moveTo(...at(along, row, 0));
              ctx.lineTo(...at(along, row, roofHeight(row)));
            }
            ctx.stroke();
          }
          const tones = ["#bac2c3", "#c6cece", "#c4cccc", "#afb8ba"];
          for (let i = 0; i < tones.length; i++) {
            const u = i / tones.length, v = (i + 1) / tones.length;
            this.tracePath(ctx, [at(0, u, roofHeight(u)), at(1, u, roofHeight(u)),
              at(1, v, roofHeight(v)), at(0, v, roofHeight(v))], true);
            ctx.fillStyle = mappedTone(tones[i], palette.night);
            ctx.fill();
          }
          if (camera.zoom >= 0.65) {
            ctx.fillStyle = mappedTone("#709589", palette.night);
            for (let i = 0; i < 6; i++) {
              const t = 0.15 + i * 0.14;
              this.tracePath(ctx, [at(t - 0.038, 0.5, roofHeight(0.5)), at(t, 0.36, roofHeight(0.36)),
                at(t + 0.038, 0.5, roofHeight(0.5)), at(t, 0.64, roofHeight(0.64))], true);
              ctx.fill();
            }
          }
          continue;
        }
        if (p.landmark && tilted && this.drawLandmarkBuilding(ctx, camera, p.landmark, hs, palette.night)) continue;
        // Night stacks were shaded to 0.42 of their day colour, and the two whole-scene reviews after #853
        // and #857 both measured them at (37-53, 37-46, 35-47) against a (43,50,61) ground: the yards
        // read as "near-black" and the container colours vanished. 0.55 keeps the colours readable under
        // the lamp pools while staying well below the day range.
        // A block without bay stripes used to take one fixed night tone, so every PNIT/PNC/HJNC stack
        // read as the same blue (#862 review: "the PNIT stacks turn uniformly blue"). Any stack that
        // carries a colour keeps it at the same night shade; the fixed tone is the last resort.
        const top = isStack
          ? night
            ? p.stripes || p.color
              ? shade(p.color as string, 0.55)
              : "#41526A"
            : (p.color as string)
          : p.roofColour
            ? mappedRoofTone(p.roofColour, palette.building, palette.night)
            : regionalRoofColor(this.region, p, palette.building, palette.night);
        // Every wall used to be the single `palette.buildingShadow` tone unless OSM carried a facade
        // colour (35 of 562 Busan buildings do), so the whole skyline read as identical tan boxes
        // (2026-12-07 Busan North Port review). A wall is derived from its own roof tone instead, so
        // buildings differ as their roofs do, and mapped facades still win.
        const wall = isStack
          ? shade(top, 0.72)
          : p.wallColour
            ? mappedTone(shade(p.wallColour, 0.86), palette.night)
            : shadeWallFrom(top, p.cx, p.cy, palette.night);
        const h = p.h * hs;
        const ox = up.ux * h;
        const oy = up.uy * h;
        const ring = p.ring;
        const n = ring.length;

        if (tilted) {
          for (let i = 0; i < n; i++) {
            const a = ring[i];
            const b = ring[(i + 1) % n];
            const ex = b[0] - a[0];
            const ey = b[1] - a[1];
            // Outward normal of a positively wound ring is (ey, -ex).
            if (ey * viewer.vx - ex * viewer.vy <= 0) continue;
            const len = Math.hypot(ex, ey) || 1;
            const side = (ey * right.vx - ex * right.vy) / len;
            ctx.beginPath();
            ctx.moveTo(a[0], a[1]);
            ctx.lineTo(b[0], b[1]);
            ctx.lineTo(b[0] + ox, b[1] + oy);
            ctx.lineTo(a[0] + ox, a[1] + oy);
            ctx.closePath();
            ctx.fillStyle = shade(wall, 0.92 + side * 0.16);
            ctx.fill();

            // Container tiers read as horizontal seams on the stack wall
            if (isStack && camera.zoom > 0.55) {
              const tiers = Math.round(p.h / (p.stripes ? TIER_M : 4.6));
              ctx.strokeStyle = shade(top, 0.5);
              ctx.lineWidth = 0.3;
              ctx.beginPath();
              for (let tier = 1; tier < tiers; tier++) {
                const k = (h * tier) / tiers;
                ctx.moveTo(a[0] + up.ux * k, a[1] + up.uy * k);
                ctx.lineTo(b[0] + up.ux * k, b[1] + up.uy * k);
              }
              ctx.stroke();
            }

            // Daytime facade: a faint grid of window openings, so a sunlit wall is not one flat panel.
            // Only the night pass had window cells until now (they are lit fills keyed to `showWindows`),
            // which is why every daytime review calls the buildings "plain grey or beige boxes with no
            // windows, materials or rooftop detail" (Dubai 2026-12-11, Frankfurt, Istanbul, GRU). Drawn
            // as a single path with one fill and skipped where a cell would be under a pixel.
            if (!isStack && len > 9 && p.h > 7 && palette.night <= 0.25) {
              const cols = Math.min(40, Math.max(1, Math.floor(len / grid.cellM)));
              const rows = Math.min(30, Math.max(1, Math.floor(p.h / grid.rowM)));
              const cellPx = (len / cols) * camera.zoom;
              if (cols > 0 && rows > 0 && cellPx >= 1.2) {
                const dz = (p.h * hs) / rows;
                ctx.beginPath();
                for (let r = 0; r < rows; r++) {
                  for (let col = 0; col < cols; col++) {
                    // A little row/column structure: real facades light a share of bays, not all.
                    if (hash01(a[0] + col * 5.1, a[1] + r * 2.3) > 0.72) continue;
                    const t0 = (col + 0.28) / cols;
                    const t1 = (col + 0.72) / cols;
                    const z0 = (r + 0.34) * dz;
                    const z1 = (r + 0.72) * dz;
                    const x0 = a[0] + ex * t0;
                    const y0 = a[1] + ey * t0;
                    const x1 = a[0] + ex * t1;
                    const y1 = a[1] + ey * t1;
                    ctx.moveTo(x0 + up.ux * z0, y0 + up.uy * z0);
                    ctx.lineTo(x1 + up.ux * z0, y1 + up.uy * z0);
                    ctx.lineTo(x1 + up.ux * z1, y1 + up.uy * z1);
                    ctx.lineTo(x0 + up.ux * z1, y0 + up.uy * z1);
                    ctx.closePath();
                  }
                }
                // A cool, slightly darker opening reads as glass without competing with the wall tone.
                ctx.fillStyle = shade(wall, 0.74);
                ctx.globalAlpha = 0.7;
                ctx.fill();
                ctx.globalAlpha = 1;
              }
            }

            // Lit windows at night: a stable random subset per wall, one fill per wall.
            if (showWindows && !isStack && len > 9 && p.h > 7) {
              const cols = Math.min(40, Math.max(1, Math.floor(len / grid.cellM)));
              const rows = Math.min(30, Math.max(1, Math.floor(p.h / grid.rowM)));
              if (cols > 0 && rows > 0) {
                const dz = (p.h * hs) / rows;
                ctx.beginPath();
                for (let r = 0; r < rows; r++) {
                  for (let col = 0; col < cols; col++) {
                    if (hash01(a[0] + col * 7.3, a[1] + r * 3.1) > grid.share) continue;
                    const t0 = (col + 0.22) / cols;
                    const t1 = (col + 0.78) / cols;
                    const z0 = (r + 0.3) * dz;
                    const z1 = (r + 0.78) * dz;
                    const x0 = a[0] + ex * t0;
                    const y0 = a[1] + ey * t0;
                    const x1 = a[0] + ex * t1;
                    const y1 = a[1] + ey * t1;
                    ctx.moveTo(x0 + up.ux * z0, y0 + up.uy * z0);
                    ctx.lineTo(x1 + up.ux * z0, y1 + up.uy * z0);
                    ctx.lineTo(x1 + up.ux * z1, y1 + up.uy * z1);
                    ctx.lineTo(x0 + up.ux * z1, y0 + up.uy * z1);
                    ctx.closePath();
                  }
                }
                ctx.fillStyle = `rgba(255, 214, 140, ${litAlpha * grid.alpha})`;
                ctx.fill();
              }
            }
          }
        } else {
          ctx.save();
          ctx.translate(5, 6);
          this.tracePath(ctx, ring, true);
          ctx.fillStyle = palette.buildingShadow;
          ctx.fill();
          ctx.restore();
        }

        ctx.beginPath();
        ctx.moveTo(ring[0][0] + ox, ring[0][1] + oy);
        for (let i = 1; i < n; i++) ctx.lineTo(ring[i][0] + ox, ring[i][1] + oy);
        ctx.closePath();
        if (p.stripes && camera.zoom >= YARD_STRIPE_ZOOM) {
          // Container rows: a dark base shows as the gaps between the rows and boxes.
          ctx.fillStyle = night ? "#11161d" : "#3b3f44";
          ctx.fill();
          this.fillYardStripes(ctx, p.stripes, ox, oy, night);
        } else {
          // A container block seen from a 45 degree camera has two faces: the roof plate and the side
          // of the stack. Filling the whole footprint with one tone makes each block "the same striped
          // pattern in one brightness ... no lighter top face set against a darker side face" (close
          // review of this quay, 2026-12-12). The side band is the strip of the footprint furthest
          // along the camera's up vector, so the roof keeps the bright tone and the near wall gets the
          // 0.72 shade the wall pass already uses.
          if (isStack && tilted && camera.zoom > 0.1) {
            ctx.fillStyle = shade(top, 0.72);
            ctx.beginPath();
            ctx.moveTo(ring[0][0] + ox, ring[0][1] + oy);
            for (let i = 1; i < n; i++) ctx.lineTo(ring[i][0] + ox, ring[i][1] + oy);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = top;
            ctx.beginPath();
            ctx.moveTo(ring[0][0], ring[0][1]);
            for (let i = 1; i < n; i++) ctx.lineTo(ring[i][0], ring[i][1]);
            ctx.closePath();
            ctx.fill();
            // The visible near wall: the footprint edge shifted by the block height along `up`.
            ctx.beginPath();
            for (let i = 0; i < n; i++) {
              const a = ring[i];
              const b = ring[(i + 1) % n];
              const ex = b[0] - a[0];
              const ey = b[1] - a[1];
              if (ey * -up.ux - ex * -up.uy <= 0) continue;
              ctx.moveTo(a[0], a[1]);
              ctx.lineTo(b[0], b[1]);
              ctx.lineTo(b[0] + ox, b[1] + oy);
              ctx.lineTo(a[0] + ox, a[1] + oy);
              ctx.closePath();
            }
            ctx.fillStyle = shade(top, 0.78);
            ctx.fill();
          } else {
            ctx.fillStyle = top;
            ctx.fill();
          }
          ctx.strokeStyle = isStack ? shade(top, 1.18) : palette.buildingRoof;
          ctx.lineWidth = isStack ? 0.9 : 1.8;
          ctx.stroke();
        }

        // Parapet inset on large flat roofs (terminals, warehouses)
        if (!isStack && p.area > 2400 && camera.zoom > 0.3) {
          ctx.beginPath();
          for (let i = 0; i < n; i++) {
            const x = ring[i][0] + (p.cx - ring[i][0]) * 0.1 + ox;
            const y = ring[i][1] + (p.cy - ring[i][1]) * 0.1 + oy;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.closePath();
          ctx.strokeStyle = shade(palette.buildingRoof, 0.92);
          ctx.lineWidth = 1;
          ctx.stroke();
        }
        if (!isStack && tilted) drawRoofDetails(ctx, camera, this.region, p, h, palette.night);
      }
    }

    if (part !== "ground" && this.yardMasts.length > 0 && camera.zoom > 0.1) this.drawYardMastHeads(ctx, camera, palette, hs);

    ctx.restore();

    if (part !== "ground" && tilted && camera.zoom >= 0.85) {
      for (const p of this.buildingPrisms) {
        drawApartmentNumber(ctx, camera, this.region, p, p.h * hs, palette.night);
      }
    }
  }

  private shore: ShoreIndex | null = null;
  /** Screen rectangles of the place-name labels drawn this frame; ship labels keep clear of them. */
  landmarkLabelRects: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  /** Names lifted above a baked landmark, painted by drawLiftedLandmarkLabels after it. */
  private liftedLabels: Array<{ text: string; sx: number; sy: number; fontSize: number; pill?: boolean }> = [];
  /** Screen boxes of the quay-crane girders and booms drawn this frame (ship labels keep off them). */
  craneLabelRects: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];

  /** The drawn shoreline as a spatial index (built on first use, then reused). */
  get shoreIndex(): ShoreIndex {
    if (!this.shore) {
      const closed = (p: ProjectedPoly): boolean => Boolean(p.closed) && p.pts.length >= 3;
      this.shore = new ShoreIndex({
        land: this.landPolygons.map((p) => p.pts),
        water: this.waterPolygons.map((p) => ({ pts: p.pts, holes: p.holes })),
        // Closed piers and breakwaters, plus everything standing on the ground: container
        // stacks and buildings (a yard block or shed drawn over mapped water is still solid).
        solid: [
          ...[...this.piers, ...this.breakwaters].filter(closed).map((p) => p.pts),
          // Canal lock walls and their approach walls are solid for the hull solver too.
          ...(this.canalLocks?.wallRings ?? []),
          ...(this.canalLocks?.approachWalls ?? []),
          ...this.stackPrisms.map((p) => p.ring),
          ...this.buildingPrisms.map((p) => p.ring),
        ],
        // Open piers and breakwaters are stroked 10 m and 18 m wide in drawStatic.
        lines: [
          ...this.piers.filter((p) => !closed(p)).map((p) => ({ pts: p.pts, halfWidth: 5 })),
          ...this.breakwaters.filter((p) => !closed(p)).map((p) => ({ pts: p.pts, halfWidth: 9 })),
        ],
      });
    }
    return this.shore;
  }

  /**
   * Where each ship sits: stopped ships alongside their quay (hull clear of land and of each
   * other), moving ships at their AIS position unless the hull would cross land.
   */
  solveVesselPoses(ships: readonly ShipInput[]): Map<string, ShipPose> {
    const cranes = this.cranes.filter((c) => c.kind === "sts").map((c): [number, number] => [c.x, c.y]);
    return solveShipPoses(this.shoreIndex, ships, { cranes });
  }

  /** All block shadows as one path and one fill, so overlapping shadows do not double-darken. */
  private fillPrismShadows(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    prisms: readonly Prism[],
    hs: number,
    palette: ResolvedMapPalette,
    cast: ShadowCast
  ): void {
    void camera;
    const fillStyle =
      palette.night > 0.5
        ? `rgba(2, 8, 16, ${0.42 * cast.strength})`
        : `rgba(32, 44, 60, ${0.24 * cast.strength})`;
    // The shadow outline is in world metres and depends only on the prisms, the height scale and the sun,
    // not on pan or the bake's camera. Building it took 0.6-0.9 s per static bake at Los Angeles (tens of
    // thousands of path segments, profiled on the workbench 2026-12-12), and every pan past the bake margin
    // or ground/overview bake repeated it. It is kept as a Path2D and refilled.
    const key = `${prisms.length}|${hs}|${cast.dx}|${cast.dy}`;
    const usePath = typeof Path2D !== "undefined";
    let cached = usePath ? this.shadowPaths.find((e) => e.key === key && e.first === prisms[0] && e.last === prisms[prisms.length - 1]) : undefined;
    if (usePath && !cached) {
      const path = new Path2D();
      this.traceShadows(path, prisms, hs, cast);
      cached = { key, first: prisms[0], last: prisms[prisms.length - 1], path };
      this.shadowPaths.unshift(cached);
      this.shadowPaths.length = Math.min(this.shadowPaths.length, 4);
    }
    ctx.fillStyle = fillStyle;
    if (cached) {
      ctx.fill(cached.path, "nonzero");
      return;
    }
    ctx.beginPath();
    this.traceShadows(ctx, prisms, hs, cast);
    ctx.fill("nonzero");
  }

  private readonly shadowPaths: Array<{ key: string; first: Prism | undefined; last: Prism | undefined; path: Path2D }> = [];

  private traceShadows(
    ctx: Pick<CanvasRenderingContext2D, "moveTo" | "lineTo" | "closePath">,
    prisms: readonly Prism[],
    hs: number,
    cast: ShadowCast
  ): void {
    const castLen = Math.hypot(cast.dx, cast.dy) || 1;
    for (const p of prisms) {
      const reach = Math.min(p.h * hs * castLen, 150) / castLen;
      const ox = cast.dx * reach;
      const oy = cast.dy * reach;
      const ring = p.ring;
      const n = ring.length;
      ctx.moveTo(ring[0][0] + ox, ring[0][1] + oy);
      for (let i = 1; i < n; i++) ctx.lineTo(ring[i][0] + ox, ring[i][1] + oy);
      ctx.closePath();
      for (let i = 0; i < n; i++) {
        const a = ring[i];
        const b = ring[(i + 1) % n];
        // Keep every quad positively wound so the non-zero fill is a union.
        const cross = (b[0] - a[0]) * oy - (b[1] - a[1]) * ox;
        if (cross >= 0) {
          ctx.moveTo(a[0], a[1]);
          ctx.lineTo(b[0], b[1]);
          ctx.lineTo(b[0] + ox, b[1] + oy);
          ctx.lineTo(a[0] + ox, a[1] + oy);
        } else {
          ctx.moveTo(a[0], a[1]);
          ctx.lineTo(a[0] + ox, a[1] + oy);
          ctx.lineTo(b[0] + ox, b[1] + oy);
          ctx.lineTo(b[0], b[1]);
        }
        ctx.closePath();
      }
    }
  }

  /** Animated standing props (quay cranes), drawn every frame above vessels. */
  drawProps(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    nowSec = 0,
    windKt = 0,
    cast?: ShadowCast
  ): void {
    this.craneLabelRects = [];
    if (camera.zoom <= 0.1 || this.cranes.length === 0) return;
    const hs = Math.round(Math.min(CRANE_HS_MAX, heightScale(camera.zoom)) * 10) / 10;
    const cranesActive = windKt < 30;
    const margin = 220 * camera.zoom + 60;
    const night = palette.night > 0.35;
    const ppm = quantisePpm(Math.min(4, Math.max(0.35, camera.zoom * 2)));
    // The sprite's own cast shadow follows the scene sun. Rotate the world-space shadow offset into
    // screen-ground axes once, the same way the model's heading is rotated for the bake.
    const sunCast = spriteCastFor(cast, (dx, dy) => camera.toScreenGround(dx, dy));

    const order = this.cranes
      .map((cr, idx) => ({ cr, idx, depth: camera.depthOf(cr.x, cr.y) }))
      .sort((a, b) => a.depth - b.depth);

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const { cr, idx } of order) {
      const base = camera.worldToScreen(cr.x, cr.y);
      if (
        base.sx < -margin ||
        base.sx > camera.viewportW + margin ||
        base.sy < -margin ||
        base.sy > camera.viewportH + margin * 2
      ) {
        continue;
      }
      if (cr.kind === "sts") this.drawStsCrane(ctx, camera, palette, cr, idx, base, hs, ppm, night, nowSec, cranesActive, sunCast);
      else this.drawSmallCrane(ctx, camera, palette, cr, base, hs, ppm, night, sunCast);
    }
    ctx.restore();
  }

  private craneColors(cr: PlannedCrane): { key: string; colors: Record<string, string> } {
    const lv = cr.livery;
    if (lv) {
      return {
        key: lv.key,
        colors: { legs: lv.legs, boom: lv.boom, frame: lv.frame, stripe: lv.stripe, house: lv.house },
      };
    }
    // Fixed hex (not the theme-interpolated rgb) so baked sprites are shared across the day.
    const c = MAP_PALETTE_HEX.day.crane;
    return { key: "default", colors: { legs: c, boom: c, frame: c, stripe: "#f2f0ea", house: "#f2f0ea" } };
  }

  /** Ship-to-shore crane: baked model sprite plus a live trolley, hoist and lights. */
  private drawStsCrane(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    cr: PlannedCrane,
    idx: number,
    base: { sx: number; sy: number },
    hs: number,
    ppm: number,
    night: boolean,
    nowSec: number,
    cranesActive: boolean,
    cast?: { dx: number; dy: number; strength?: number }
  ): void {
    const spec = CRANE_SPECS[cr.size];
    const G = spec.gauge / 2;
    const H = spec.girderZ;
    const TIP = G + spec.outreach;
    const BACK = -G - spec.backreach;
    const APEX_X = G - 5;
    // Local frame: a = toward water, b = along the quay, z = up (meters).
    const tx = -cr.dy;
    const ty = cr.dx;
    const P = (a: number, b: number, z: number): { sx: number; sy: number } =>
      camera.worldToScreen(cr.x + cr.dx * a + tx * b, cr.y + cr.dy * a + ty * b, z * hs);
    const line = (p: { sx: number; sy: number }, q: { sx: number; sy: number }): void => {
      ctx.moveTo(p.sx, p.sy);
      ctx.lineTo(q.sx, q.sy);
    };
    // The girder and boom band, where a ship name would be read against steel.
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (const a of [BACK, TIP]) {
      for (const b of [-8, 8]) {
        for (const z of [H - 4, H + 6]) {
          const q = P(a, b, z);
          x1 = Math.min(x1, q.sx); y1 = Math.min(y1, q.sy); x2 = Math.max(x2, q.sx); y2 = Math.max(y2, q.sy);
        }
      }
    }
    this.craneLabelRects.push({ x1, y1, x2, y2 });
    const { key, colors } = this.craneColors(cr);
    const d = camera.toScreenGround(cr.dx, cr.dy);
    const baked = sharedModelSprites().get(spec.model, {
      angle: Math.atan2(d.y, d.x),
      pitch: camera.pitch,
      lift: camera.lift,
      ppm,
      scale: [1, 1, hs],
      colors,
      livery: key,
      night,
      nightLift: CRANE_NIGHT_LIFT,
      shadow: cast !== undefined,
      cast,
    });
    const legW = Math.max(1.1, 2.4 * camera.zoom);
    if (baked) {
      const r = baked.radius * camera.zoom;
      ctx.drawImage(baked.sprite as CanvasImageSource, base.sx - r, base.sy - r, r * 2, r * 2);
    } else {
      // Loading or no WebGL: the same crane in strokes.
      const dim = (c: string): string => (night ? shade(c, 0.82) : c);
      ctx.strokeStyle = night ? "rgba(2,8,16,0.35)" : "rgba(32,44,60,0.18)";
      ctx.lineWidth = Math.max(1.6, 4.4 * camera.zoom) * 1.4;
      ctx.beginPath();
      line(P(BACK + 16, 14, 0), P(TIP + 16, 14, 0));
      ctx.stroke();
      ctx.strokeStyle = dim(colors.legs);
      ctx.lineWidth = legW;
      ctx.beginPath();
      for (const a of [-G, G]) {
        for (const b of [-spec.halfW, spec.halfW]) line(P(a, b, 0), P(a, b, H));
        line(P(a, -spec.halfW, H * 0.3), P(a, spec.halfW, H * 0.3));
      }
      for (const b of [-spec.halfW, spec.halfW]) line(P(-G, b, H), P(G, b, H));
      ctx.stroke();
      ctx.strokeStyle = dim(colors.boom);
      ctx.lineWidth = Math.max(1.6, 4 * camera.zoom);
      ctx.beginPath();
      line(P(BACK, 0, H + 1.6), P(TIP, 0, H + 1.6));
      ctx.stroke();
      ctx.strokeStyle = dim(colors.frame);
      ctx.lineWidth = Math.max(0.9, legW * 0.6);
      ctx.beginPath();
      const apex = P(APEX_X, 0, spec.apexZ);
      line(P(G, 0, H + 3), apex);
      line(P(-G, 0, H + 3), apex);
      line(apex, P(G + spec.outreach * 0.92, 0, H + 3));
      line(apex, P(G + spec.outreach * 0.42, 0, H + 3));
      line(apex, P(BACK + 6, 0, H + 9));
      ctx.stroke();
    }

    // Obstruction light on the apex and the boom tip.
    if (palette.night > 0.25 && flashOn(nowSec, 1.4, 0.45, (idx * 0.37) % 1)) {
      // At the port overview (0.113 px/m) the old 2 px lamp with a 6.4 px halo, two per crane and
      // cranes about 4.5 px apart, stacked into red clumps along the quay ("the red warning lights
      // ... stack into red clumps", Busan New Port review 2026-12-10). The floors are now sized
      // under the crane spacing. From zoom 1 up, both sizes are unchanged.
      const br = Math.max(1.3, 4 * camera.zoom);
      const halo = Math.max(br * 2, 12.8 * camera.zoom);
      for (const p of [P(APEX_X, 0, spec.apexZ + 1), P(TIP - 1, 0, H + 3.4)]) {
        ctx.fillStyle = "rgba(255, 60, 50, 0.95)";
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, br, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(255, 60, 50, 0.25)";
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, halo, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Trolley runs from over the landside lanes to the boom tip; the spreader hangs below it.
    const cycle = cranesActive ? (Math.sin(nowSec * 0.32 + idx * 1.37) + 1) / 2 : 0.15;
    const ta = -G + 2 + cycle * (TIP - 6 + G - 2);
    const hoist = cranesActive ? (Math.sin(nowSec * 0.64 + idx * 2.1) + 1) / 2 : 0;
    const spreaderZ = H - 6 - hoist * (H - 20);
    const trolley = P(ta, 0, H);
    const spreader = P(ta, 0, spreaderZ);
    if (camera.zoom > 0.2) {
      ctx.strokeStyle = night ? "rgba(30,34,40,0.9)" : "rgba(40,44,50,0.85)";
      ctx.lineWidth = Math.max(0.7, legW * 0.35);
      ctx.beginPath();
      line(trolley, spreader);
      ctx.stroke();
      const sw = Math.max(3, 12 * camera.zoom);
      ctx.fillStyle = "#e9b23b";
      ctx.fillRect(spreader.sx - sw / 2, spreader.sy - sw * 0.16, sw, sw * 0.32);
    }
    const tw = Math.max(2.5, 7 * camera.zoom);
    ctx.fillStyle = night ? "#8a8a84" : "#f5efe6";
    ctx.fillRect(trolley.sx - tw / 2, trolley.sy - tw * 0.7, tw, tw * 0.7);

    if (palette.night > 0.35) {
      // Boom floodlights over the ship's bays.
      const lamp = P(G + spec.outreach * 0.3, 0, H);
      // The pool is about 90 m across the ship's bays. A 22 px floor made it 2x that at the port
      // overview (0.113 px/m gives 10 px), and with cranes about 4.5 px apart the pools merged into
      // one orange band over the quay: "the crane light halos merge into continuous orange blobs ...
      // the cranes themselves disappear into the glow" (Busan New Port operating review 2026-12-10).
      // An 8 px floor keeps a visible pool per crane without burying the crane under it.
      const r = Math.max(8, 90 * camera.zoom);
      const glow = ctx.createRadialGradient(lamp.sx, lamp.sy, 1, lamp.sx, lamp.sy, r);
      glow.addColorStop(0, `rgba(255, 224, 150, ${0.46 * palette.night})`);
      glow.addColorStop(1, "rgba(255, 224, 150, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(lamp.sx, lamp.sy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** Harbour portal crane or a preserved historic crane: small level-luffing jib crane. */
  private drawSmallCrane(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    cr: PlannedCrane,
    base: { sx: number; sy: number },
    hs: number,
    ppm: number,
    night: boolean,
    cast?: { dx: number; dy: number; strength?: number }
  ): void {
    const k = cr.kind === "heritage" ? HERITAGE_SCALE : 1;
    const { key, colors } = this.craneColors(cr);
    const d = camera.toScreenGround(cr.dx, cr.dy);
    const baked = sharedModelSprites().get(HARBOUR_CRANE.model, {
      angle: Math.atan2(d.y, d.x),
      pitch: camera.pitch,
      lift: camera.lift,
      ppm,
      scale: [k, k, k * hs],
      colors: { legs: colors.legs, boom: colors.boom, house: colors.house },
      livery: key,
      night,
      nightLift: CRANE_NIGHT_LIFT,
      shadow: cast !== undefined,
      cast,
    });
    if (baked) {
      const r = baked.radius * camera.zoom;
      ctx.drawImage(baked.sprite as CanvasImageSource, base.sx - r, base.sy - r, r * 2, r * 2);
      return;
    }
    const tx = -cr.dy;
    const ty = cr.dx;
    const P = (a: number, b: number, z: number): { sx: number; sy: number } =>
      camera.worldToScreen(cr.x + (cr.dx * a + tx * b) * k, cr.y + (cr.dy * a + ty * b) * k, z * k * hs);
    const w = Math.max(0.8, 1.4 * camera.zoom);
    ctx.strokeStyle = palette.night > 0.35 ? shade(colors.legs, 0.82) : colors.legs;
    ctx.lineWidth = w;
    ctx.beginPath();
    for (const [a, b] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) {
      const p = P(a, b, 0);
      const q = P(a * 0.55, b * 0.55, HARBOUR_CRANE.portalZ);
      ctx.moveTo(p.sx, p.sy);
      ctx.lineTo(q.sx, q.sy);
    }
    const j0 = P(1.6, 0, HARBOUR_CRANE.portalZ + 2);
    const j1 = P(HARBOUR_CRANE.reach, 0, HARBOUR_CRANE.jibZ);
    ctx.moveTo(j0.sx, j0.sy);
    ctx.lineTo(j1.sx, j1.sy);
    ctx.stroke();
  }


  drawOverhead(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    nowSec: number,
    cast: ShadowCast,
    afterDecks?: () => void,
    /**
     * HUD rectangles to keep clear (left panel, bottom bar). Sea place names used to be drawn as if
     * the panel were not there and were simply cut off at its edge: the Los Angeles frame read
     * "t Thomas Bridge" and "Channel" (2026-07 review). A label whose box lands under a HUD panel is
     * skipped for that frame instead of being half-drawn.
     */
    hudRects?: ReadonlyArray<{ left: number; top: number; right: number; bottom: number }>
  ): void {
    ctx.save();
    camera.applyGroundTransform(ctx);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    // Bridges and viaducts as raised decks on piers
    const up = camera.upVector();
    const hsDeck = heightScale(camera.zoom);
    // With a stayed bridge, every deck shadow goes down first, then the pylons' under-deck part,
    // then the decks: shadows fall on the legs' water, not across the legs, and the deck still
    // covers the legs below it. Other scenes keep the per-run order.
    const shadowsFirst = this.cableStayed !== null || this.suspension !== null || this.hasSplitLandmarks;
    if (shadowsFirst) {
      ctx.lineCap = "butt";
      ctx.strokeStyle = `rgba(8, 18, 28, ${0.24 * cast.strength})`;
      for (const chain of this.roadChains) {
        const c = camera.worldToScreen(chain.cx, chain.cy);
        const slack = (chain.radius + 80) * camera.zoom;
        if (c.sx < -slack || c.sx > camera.viewportW + slack || c.sy < -slack || c.sy > camera.viewportH + slack) continue;
        let v = 0;
        while (v < chain.edgeBridge.length) {
          if (!chain.edgeBridge[v]) {
            v++;
            continue;
          }
          let e = v;
          while (e < chain.edgeBridge.length && chain.edgeBridge[e]) e++;
          ctx.beginPath();
          for (let q = v; q <= e; q++) {
            const z = chain.z[q] * hsDeck;
            const x = chain.pts[q][0] + cast.dx * z;
            const y = chain.pts[q][1] + cast.dy * z;
            if (q === v) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.lineWidth = ROAD_WIDTH_M(chain.kind) + 2;
          ctx.stroke();
          v = e;
        }
      }
      ctx.restore();
      // Cached sprite blits (two pylons); no geometry is built here.
      this.drawCableStayedStatic(ctx, camera, palette, "lower");
      this.drawHarborLandmarksStatic(ctx, camera, palette, "lower");
      ctx.save();
      camera.applyGroundTransform(ctx);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
    }
    for (const chain of this.roadChains) {
      const c = camera.worldToScreen(chain.cx, chain.cy);
      const slack = (chain.radius + 80) * camera.zoom;
      if (c.sx < -slack || c.sx > camera.viewportW + slack || c.sy < -slack || c.sy > camera.viewportH + slack) continue;
      const w = ROAD_WIDTH_M(chain.kind) + 2;
      let v = 0;
      while (v < chain.edgeBridge.length) {
        if (!chain.edgeBridge[v]) {
          v++;
          continue;
        }
        let e = v;
        while (e < chain.edgeBridge.length && chain.edgeBridge[e]) e++;
        const trace = (ox: number, oy: number, k: number): void => {
          ctx.beginPath();
          for (let q = v; q <= e; q++) {
            const z = chain.z[q] * hsDeck * k;
            const x = chain.pts[q][0] + ox * z;
            const y = chain.pts[q][1] + oy * z;
            if (q === v) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
        };
        // Shadow on the water / ground below
        ctx.lineCap = "butt";
        if (!shadowsFirst) {
          trace(cast.dx, cast.dy, 1);
          ctx.strokeStyle = `rgba(8, 18, 28, ${0.24 * cast.strength})`;
          ctx.lineWidth = w;
          ctx.stroke();
        }
        // Piers
        ctx.strokeStyle = shade(palette.bridgeDeck, 0.66);
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        for (let q = v + 2; q < e - 1; q += 3) {
          const z = chain.z[q] * hsDeck;
          if (z < 5 || chain.freeSpan?.[q]) continue;
          ctx.moveTo(chain.pts[q][0], chain.pts[q][1]);
          ctx.lineTo(chain.pts[q][0] + up.ux * z, chain.pts[q][1] + up.uy * z);
        }
        ctx.stroke();
        // Girder (deck side), deck surface, center line
        ctx.lineCap = "round";
        trace(up.ux, up.uy, 0.9);
        ctx.strokeStyle = shade(palette.roadCasing, 0.82);
        ctx.lineWidth = w;
        ctx.stroke();
        trace(up.ux, up.uy, 1);
        ctx.strokeStyle = palette.roadCasing;
        ctx.lineWidth = w;
        ctx.stroke();
        ctx.strokeStyle = palette.bridgeDeck;
        ctx.lineWidth = w - 3;
        ctx.stroke();
        if (camera.zoom > 0.55) {
          ctx.strokeStyle = "rgba(232, 196, 84, 0.8)";
          ctx.lineWidth = 0.45;
          ctx.stroke();
        }
        v = e;
      }
    }
    if (this.cableStayed) {
      // Real piers of the stayed section: both ends and the two auxiliary piers.
      const deckZ = this.cableStayed.spec.deckHeightM * hsDeck;
      ctx.lineCap = "butt";
      ctx.strokeStyle = shade(palette.bridgeDeck, 0.62);
      ctx.lineWidth = 6;
      ctx.beginPath();
      for (const p of this.cableStayed.piers) {
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + up.ux * deckZ, p.y + up.uy * deckZ);
      }
      ctx.stroke();
    }
    // Night: deck lights of the raised roads (positions are precomputed, nothing is rebuilt here).
    if (palette.night > 0.3 && this.deckLamps.length > 0 && camera.zoom > 0.12) {
      // Sizes in screen pixels (6 px halo, 1.6 px bulb), capped in metres when zoomed in.
      const halo = Math.min(14, 6 / camera.zoom);
      const bulb = Math.min(3, 1.6 / camera.zoom);
      const lift = 2.5 * hsDeck;
      const seen: Pt[] = [];
      for (const l of this.deckLamps) {
        const z = l.z * hsDeck + lift;
        const x = l.x + up.ux * z;
        const y = l.y + up.uy * z;
        const c = camera.worldToScreen(x, y);
        if (c.sx < -20 || c.sx > camera.viewportW + 20 || c.sy < -20 || c.sy > camera.viewportH + 20) continue;
        seen.push([x, y]);
      }
      ctx.fillStyle = `rgba(255, 196, 120, ${0.3 * palette.night})`;
      ctx.beginPath();
      for (const [x, y] of seen) {
        ctx.moveTo(x + halo, y);
        ctx.arc(x, y, halo, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.fillStyle = `rgba(255, 232, 186, ${0.92 * palette.night})`;
      ctx.beginPath();
      for (const [x, y] of seen) {
        ctx.moveTo(x + bulb, y);
        ctx.arc(x, y, bulb, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    ctx.restore();
    afterDecks?.();

    // Generic cable-stayed pylons stand upright in screen space
    if (this.bridgeSpan && !this.cableStayed) {
      const { p1, p2, approachSW, approachNE } = this.bridgeSpan;
      const hs = Math.min(1.5, heightScale(camera.zoom));
      const towerH = (camera.lift > 0.01 ? 150 : 44) * hs;
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      const drawPylon = (pt: WorldPoint, anchorA: WorldPoint, anchorB: WorldPoint): void => {
        const foot = camera.worldToScreen(pt.x, pt.y);
        const top = camera.worldToScreen(pt.x, pt.y, towerH);
        if (camera.lift <= 0.01) top.sy = foot.sy - towerH * camera.zoom;
        const cableColor =
          palette.night > 0.35
            ? `hsla(${(195 + Math.sin(nowSec * 0.35) * 35) % 360}, 90%, 70%, ${0.45 + palette.night * 0.4})`
            : "rgba(255, 255, 255, 0.78)";
        ctx.strokeStyle = cableColor;
        ctx.lineWidth = Math.max(0.8, 1.6 * camera.zoom);
        ctx.beginPath();
        for (const anchor of [anchorA, anchorB]) {
          for (const frac of [0.14, 0.28, 0.42, 0.56, 0.7, 0.84]) {
            const a = camera.worldToScreen(
              pt.x + (anchor.x - pt.x) * frac,
              pt.y + (anchor.y - pt.y) * frac
            );
            ctx.moveTo(top.sx, top.sy + (foot.sy - top.sy) * 0.08 * (1 - frac));
            ctx.lineTo(a.sx, a.sy);
          }
        }
        ctx.stroke();

        const wFoot = Math.max(5, 30 * camera.zoom);
        const wTop = wFoot * 0.38;
        ctx.fillStyle = palette.bridgeTower;
        ctx.strokeStyle = palette.roadCasing;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(top.sx - wTop / 2, top.sy);
        ctx.lineTo(top.sx + wTop / 2, top.sy);
        ctx.lineTo(foot.sx + wFoot / 2, foot.sy);
        ctx.lineTo(foot.sx - wFoot / 2, foot.sy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = shade(palette.bridgeTower, 0.82);
        ctx.fillRect(top.sx, top.sy, wTop / 2, (foot.sy - top.sy) * 0.98);

        if (palette.night > 0.25 && flashOn(nowSec, 1.4, 0.45, (pt.x * 0.013) % 1)) {
          ctx.fillStyle = "rgba(255, 60, 50, 0.95)";
          ctx.beginPath();
          ctx.arc(top.sx, top.sy - 2, Math.max(2, 5 * camera.zoom), 0, Math.PI * 2);
          ctx.fill();
        }

        if (palette.night > 0.3) {
          const gy = (top.sy + foot.sy) / 2;
          const r = Math.max(60, towerH * camera.zoom * 0.9);
          const glow = ctx.createRadialGradient(top.sx, gy, 4, top.sx, gy, r);
          glow.addColorStop(0, `rgba(110, 215, 255, ${0.55 * palette.night})`);
          glow.addColorStop(0.5, `rgba(130, 165, 255, ${0.22 * palette.night})`);
          glow.addColorStop(1, "rgba(110, 215, 255, 0)");
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(top.sx, gy, r, 0, Math.PI * 2);
          ctx.fill();
        }
      };

      const midBridge = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
      const pylons: Array<[WorldPoint, WorldPoint, WorldPoint]> = [
        [p1, approachSW, midBridge],
        [p2, midBridge, approachNE],
      ];
      pylons.sort((a, b) => camera.depthOf(a[0].x, a[0].y) - camera.depthOf(b[0].x, b[0].y));
      for (const [pt, a, b] of pylons) drawPylon(pt, a, b);
      ctx.restore();
    }

    // Buoys and lights as upright markers (only lighted navaids cast night halos;
    // unlit mooring/anchorage buoys stay subtle so dense harbors like Sydney stay crisp)
    ctx.save();
    for (const sm of this.seamarks) {
      const { sx, sy } = camera.worldToScreen(sm.x, sm.y);
      if (sx < -80 || sx > camera.viewportW + 80 || sy < -80 || sy > camera.viewportH + 80) continue;
      // A navaid stands in navigable water. Some OSM rows carry a coarse position that lands on the
      // bank: Panama ships 78 seamarks and 27 of them fall outside every water polygon, which the
      // operating review saw as "a green buoy pin sits on the road and rail corridor ... away from any
      // water" (2026-12-10). A buoy drawn on land is worse than a missing buoy, so the marker is
      // skipped where there is no water under it.
      if (!sm.fixedLight && !this.isWater(sm.x, sm.y)) continue;
      const isLighted =
        Boolean(sm.color) ||
        /light|beacon|buoy_lateral|buoy_cardinal|buoy_safe_water|buoy_isolated/i.test(sm.kind);
      if (!isLighted) {
        if (camera.zoom < 0.34) continue;
        ctx.fillStyle = palette.night > 0.45 ? "rgba(148, 174, 200, 0.36)" : "rgba(75, 95, 115, 0.36)";
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(1.2, Math.min(2.2, 3.2 * camera.zoom)), 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      const blink = Math.sin(nowSec * 2.4 + sm.phase) > 0.25;
      const isRed = /red/i.test(sm.color);
      const isGreen = /green/i.test(sm.color);
      const col = isRed ? "#ff4d4f" : isGreen ? "#32d777" : sm.fixedLight && !/yellow/i.test(sm.color) ? "#f4f3e7" : "#ffe066";
      const r = Math.max(2.0, Math.min(4.2, 7.5 * camera.zoom));
      const lampY = sy - r * 2.2 * (camera.lift > 0.01 ? 1 : 0);

      if (camera.lift > 0.01) {
        ctx.fillStyle = "rgba(8, 22, 34, 0.3)";
        ctx.beginPath();
        ctx.ellipse(sx, sy, r * 1.1, r * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = shade(col, 0.6);
        ctx.lineWidth = Math.max(1, r * 0.45);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx, lampY);
        ctx.stroke();
      }

      ctx.fillStyle = blink ? col : "rgba(180,190,200,0.55)";
      ctx.beginPath();
      ctx.arc(sx, lampY, r, 0, Math.PI * 2);
      ctx.fill();

      if (blink && (palette.night > 0.25 || camera.zoom > 0.22)) {
        const glowR = r * (palette.night > 0.4 ? 4.4 : 2.5);
        const g = ctx.createRadialGradient(sx, lampY, 0, sx, lampY, glowR);
        g.addColorStop(
          0,
          isRed
            ? "rgba(255,77,79,0.68)"
            : isGreen
              ? "rgba(50,215,119,0.68)"
              : "rgba(255,224,102,0.58)"
        );
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(sx, lampY, glowR, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // Screen-space bilingual landmark labels with simple collision prevention
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const placedBoxes: Array<[number, number, number, number]> = [];
    this.landmarkLabelRects = [];
    this.liftedLabels = [];
    // A baked landmark covers its own place name; lift that name above the model so it reads.
    const liftM = new Map<string, number>();
    for (const p of this.harborLandmarks) for (const id of p.def.labelOver?.ids ?? []) liftM.set(id, p.def.labelOver!.topM);
    const extraLift: Array<{ ids: readonly string[]; topM: number } | undefined> = [this.cableStayed?.spec.labelOver];
    for (const b of this.sceneLandmarkBuildings) extraLift.push(b.labelOver);
    for (const o of extraLift) for (const id of o?.ids ?? []) liftM.set(id, o!.topM);
    const hsLabel = heightScale(camera.zoom);
    // A named tower's label belongs on the tower, not at its foot: the Hong Kong review found the
    // ICC / Bank of China / Central Plaza names sitting on the ground while the 300-480 m towers
    // rose well above them. The height comes from the building prism that holds the point, so it
    // follows surveyed OSM heights.
    const towerTopM = (lm: { id: string; x: number; y: number; kind?: string }): number => {
      // A bridge label drawn at ground level is painted under its own deck and cables: the Long Beach
      // Gateway label read "Long Beac  n International Gateway" with a cable through the missing letter
      // (2026-07 Los Angeles review). Lift bridge names above the raised deck they name. The value is
      // bracketed by the deck clearance these harbour bridges use; it only has to clear the cables.
      if (lm.kind === "bridge") return 34;
      if (lm.kind !== "tower") return 0;
      // A tower landmark can stand inside more than one footprint (the ICC point also falls in the
      // Elements podium), so take the tallest prism that holds it, not the first one found.
      let best = 0;
      for (const b of this.buildingPrisms) {
        if (b.h > best && pointInPolygon(lm.x, lm.y, b.ring)) best = b.h;
      }
      return best > 40 ? best : 0;
    };
    for (const lm of this.landmarks) {
      const minor = lm.kind === "park" || lm.kind === "station" || lm.kind === "channel";
      if (minor && camera.zoom < 0.14) continue;
      const own = towerTopM(lm);
      const lift = Math.max((liftM.get(lm.id) ?? 0), own) * hsLabel;
      const { sx, sy } = camera.worldToScreen(lm.x, lm.y, lift);
      if (sx < -140 || sx > camera.viewportW + 140 || sy < -40 || sy > camera.viewportH + 40) {
        continue;
      }

      const label = pickLocale(lm.en, lm.ko);
      // Natural places (islands, channels, parks) stay as plain halo text: a pill would make a
      // headland look as important as a terminal (Busan New Port overview review).
      const pill = camera.zoom < 0.2 && lm.kind !== "island" && lm.kind !== "channel" && lm.kind !== "park";
      const fontSize = lm.kind === "bridge" || lm.kind === "island" ? 12 : 11;
      ctx.font = `600 ${fontSize}px "IBM Plex Sans", "IBM Plex Sans KR", sans-serif`;
      const tw = ctx.measureText(label).width;
      // The collision box stays the plain-text size: an inflated box made BNCT drop out entirely
      // between BCT and HPNT on the south row (Busan New Port overview review).
      const box: [number, number, number, number] = [sx - tw / 2 - 4, sy - 8, sx + tw / 2 + 4, sy + 8];
      // Keep labels anchored to their landmarks; omit partial names at viewport edges.
      const verticalPad = pill ? 9 : 8;
      if (box[0] < 0 || box[2] > camera.viewportW || sy - verticalPad < 0 || sy + verticalPad > camera.viewportH) continue;
      const overlaps = placedBoxes.some(
        (b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]
      );
      if (overlaps) continue;
      // Under a HUD panel the label would be cut in half, not merely crowded: skip it.
      const underHud = hudRects?.some(
        (b) => box[0] < b.right && box[2] > b.left && box[1] < b.bottom && box[3] > b.top
      );
      if (underHud) continue;
      placedBoxes.push(box);
      this.landmarkLabelRects.push({ x1: box[0], y1: box[1], x2: box[2], y2: box[3] });
      if (lift > 0) {
        // Painted after the baked landmark, or the model would cover its own name.
        this.liftedLabels.push({ text: label, sx, sy, fontSize, pill });
        continue;
      }

      // At the wide overview the container stacks and sheds now draw under these names, and a halo
      // alone does not separate a terminal name from rows of coloured containers (Busan New Port
      // overview review). A soft pill behind the text keeps it legible there; close up the map is
      // calm enough to leave the plain halo.
      if (pill) {
        const pad = 4;
        ctx.save();
        ctx.globalAlpha = 0.82;
        ctx.fillStyle = palette.labelHalo;
        ctx.beginPath();
        ctx.roundRect(sx - tw / 2 - pad, sy - 9, tw + pad * 2, 18, 4);
        ctx.fill();
        ctx.restore();
      }
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = palette.labelHalo;
      ctx.strokeText(label, sx, sy);
      ctx.fillStyle = palette.labelText;
      ctx.fillText(label, sx, sy);
    }
    ctx.restore();
  }

  /** Place names that sit above a baked landmark; drawn after the landmark's own overhead blit. */
  drawLiftedLandmarkLabels(ctx: CanvasRenderingContext2D, palette: ResolvedMapPalette): void {
    if (this.liftedLabels.length === 0) return;
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = palette.labelHalo;
    ctx.fillStyle = palette.labelText;
    for (const l of this.liftedLabels) {
      ctx.font = `600 ${l.fontSize}px "IBM Plex Sans", "IBM Plex Sans KR", sans-serif`;
      // A themed pill behind lifted names. They sit over baked landmarks, and over a white pylon or a
      // light cable fan an outline alone reads weaker than it did on the ground (2026-07 Los Angeles
      // review of the bridge-label lift).
      if (l.pill) {
        const tw = ctx.measureText(l.text).width;
        const pad = 4;
        ctx.save();
        ctx.globalAlpha = 0.82;
        ctx.fillStyle = palette.labelHalo;
        ctx.beginPath();
        ctx.roundRect(l.sx - tw / 2 - pad, l.sy - 9, tw + pad * 2, 18, 4);
        ctx.fill();
        ctx.restore();
      }
      ctx.strokeText(l.text, l.sx, l.sy);
      ctx.fillText(l.text, l.sx, l.sy);
    }
    ctx.restore();
  }

  /**
   * Part of the static cache key: the flat pylon fallback (and no terrain relief) is baked until the
   * pylon mesh and the terrain overlay have loaded, then the static layers are rebuilt once.
   */
  get landmarkModelsReady(): boolean {
    // The baked terrain overlay is part of the same key: one more bake when it has loaded.
    if (!this.terrainSettled) return false;
    const lib = sharedModelSprites().library;
    // Every lookup runs so every file starts loading on the first call.
    let ready = true;
    for (const p of this.harborLandmarks) {
      for (const f of landmarkModelFiles(p.def)) if (!lib.get(f)) ready = false;
    }
    for (const p of this.buildingPrisms) {
      if (p.landmark && !lib.get(p.landmark.model)) ready = false;
    }
    const names: string[] = [...new Set(this.yardGantryPrisms.flatMap((p) => p.gantry?.model ? [p.gantry.model] : []))];
    for (const model of [this.cableStayed?.model, this.suspension?.model]) {
      if (model) names.push(pylonModelPart(model, "lower"), pylonModelPart(model, "upper"));
    }
    if (this.canalLocks) names.push(...this.canalLocks.models);
    for (const name of names) if (!lib.get(name)) ready = false;
    if (this.terrain && !this.terrain.settled) ready = false;
    return ready;
  }

  /** True when the scene has baked landmarks drawn on the static overhead layer. */
  get hasHarborLandmarks(): boolean {
    return this.harborLandmarks.length > 0;
  }

  private get hasSplitLandmarks(): boolean {
    return this.harborLandmarks.some((p) => p.def.pieces.some((pc) => pc.split));
  }

  /** Rail lines on the water under a landmark's deck: the baked bridge carries its own tracks. */
  private dropRailUnderDecks(polys: ProjectedPoly[]): ProjectedPoly[] {
    const cuts = this.harborLandmarks.filter((p) => p.def.railUnderDeck);
    if (cuts.length === 0) return polys;
    const under = (x: number, y: number): boolean =>
      cuts.some((p) => {
        const r = p.def.railUnderDeck!;
        const { s, t } = landmarkStation(p, x, y);
        return s >= r.from && s <= r.to && Math.abs(t) <= r.corridorM;
      });
    const out: ProjectedPoly[] = [];
    for (const poly of polys) {
      let run: [number, number][] = [];
      const flush = (): void => {
        if (run.length >= 2) out.push({ ...poly, pts: run, closed: false });
        run = [];
      };
      for (let i = 0; i + 1 < poly.pts.length; i++) {
        const a = poly.pts[i];
        const b = poly.pts[i + 1];
        if (under((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) {
          flush();
          continue;
        }
        if (run.length === 0) run.push(a);
        run.push(b);
      }
      flush();
    }
    return out;
  }

  /** Sun shadows of the baked landmarks, in world coordinates under the ground transform. */
  private fillLandmarkShadows(ctx: CanvasRenderingContext2D, hs: number, cast: ShadowCast): void {
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = `rgba(8, 18, 28, ${(0.2 * cast.strength).toFixed(3)})`;
    for (const p of this.harborLandmarks) {
      for (const sh of p.def.shadows ?? []) {
        ctx.lineWidth = sh.w;
        ctx.beginPath();
        sh.pts.forEach((m, i) => {
          const g = landmarkPoint(p, m);
          const x = g.x + cast.dx * g.z * hs;
          const y = g.y + cast.dy * g.z * hs;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /**
   * Baked landmark pieces (cached sprite blits, no geometry) and their stay cables. "lower" (below the
   * deck) is blitted per frame between the deck shadows and the decks; "upper" goes into the static
   * overhead layer after the decks and their traffic. Far pieces first; for a stayed span the cable
   * plane behind the pylon goes first and the plane in front last.
   */
  drawHarborLandmarksStatic(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    part: PylonPart
  ): void {
    if (this.harborLandmarks.length === 0 || !this.landmarkModelsReady) return;
    const hs = heightScale(camera.zoom);
    const night = palette.night > 0.35;
    const sprites = sharedModelSprites();
    const ppm = quantisePpm(Math.min(6, Math.max(0.6, camera.zoom * 2)));
    const placed = [...this.harborLandmarks].sort(
      (a, b) => camera.depthOf(a.origin.x, a.origin.y) - camera.depthOf(b.origin.x, b.origin.y)
    );
    for (const p of placed) {
      const pieces = p.def.pieces.filter((pc) => pc.split || part === "upper");
      if (pieces.length === 0) continue;
      const axis = camera.toScreenGround(p.axis.x, p.axis.y);
      const farPlane =
        camera.depthOf(p.origin.x + p.across.x, p.origin.y + p.across.y) <
        camera.depthOf(p.origin.x - p.across.x, p.origin.y - p.across.y)
          ? 1
          : -1;
      const stays = (plane: number): void => {
        if (part !== "upper" || !p.def.stays) return;
        ctx.save();
        ctx.lineCap = "round";
        ctx.strokeStyle = night ? "rgba(236, 242, 255, 0.7)" : "rgba(246, 248, 250, 0.78)";
        ctx.lineWidth = Math.max(0.6, 0.5 * camera.zoom);
        ctx.beginPath();
        for (const c of p.def.stays) {
          if (c.plane !== plane) continue;
          const t = landmarkPoint(p, c.top);
          const d = landmarkPoint(p, c.deck);
          const a = camera.worldToScreen(t.x, t.y, t.z * hs);
          const b = camera.worldToScreen(d.x, d.y, d.z * hs);
          ctx.moveTo(a.sx, a.sy);
          ctx.lineTo(b.sx, b.sy);
        }
        ctx.stroke();
        ctx.restore();
      };
      stays(farPlane);
      const order = pieces
        .map((pc) => ({ pc, g: landmarkPoint(p, [pc.u, 0, 0]) }))
        .sort((a, b) => camera.depthOf(a.g.x, a.g.y) - camera.depthOf(b.g.x, b.g.y));
      for (const { pc, g } of order) {
        const c = camera.worldToScreen(g.x, g.y);
        const reach = 420 * hs * camera.zoom;
        if (c.sx < -reach || c.sx > camera.viewportW + reach || c.sy < -reach || c.sy > camera.viewportH + reach) continue;
        const baked = sprites.get(pc.split ? `${pc.model}-${part}` : pc.model, {
          angle: Math.atan2(axis.y, axis.x),
          pitch: camera.pitch,
          lift: camera.lift,
          ppm,
          scale: [1, 1, hs],
          night,
          shadow: false,
          nightLift: night ? (p.def.nightLift ?? 0.8) : 0,
          colors: night ? p.def.nightColors : undefined,
          livery: night ? "floodlit" : "",
          lit: night && p.def.lit === true,
          maxPx: p.def.maxPx,
        });
        if (!baked) continue;
        ctx.save();
        camera.applyGroundTransform(ctx);
        ctx.translate(g.x, g.y);
        ctx.rotate(-camera.rotation);
        ctx.scale(1, 1 / Math.max(0.08, camera.pitch));
        ctx.drawImage(baked.sprite as CanvasImageSource, -baked.radius, -baked.radius, baked.radius * 2, baked.radius * 2);
        ctx.restore();
      }
      stays(-farPlane);
    }
  }

  /** Per-frame night lights of the baked landmarks: floodlight pools and blinking obstruction lamps. */
  drawHarborLandmarkLights(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    nowSec: number
  ): void {
    if (this.harborLandmarks.length === 0 || palette.night <= 0.3) return;
    const hs = heightScale(camera.zoom);
    ctx.save();
    for (const p of this.harborLandmarks) {
      for (const gl of p.def.glows ?? []) {
        const g = landmarkPoint(p, gl.at);
        const c = camera.worldToScreen(g.x, g.y, g.z * hs);
        const r = Math.max(18, gl.r * hs * camera.zoom);
        if (c.sx < -r || c.sx > camera.viewportW + r || c.sy < -r || c.sy > camera.viewportH + r) continue;
        const grad = ctx.createRadialGradient(c.sx, c.sy, 2, c.sx, c.sy, r);
        grad.addColorStop(0, `rgba(${gl.rgb}, ${(gl.alpha * palette.night).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${gl.rgb}, 0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(c.sx, c.sy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      for (const b of p.def.beacons ?? []) {
        const g = landmarkPoint(p, b);
        if (!flashOn(nowSec, 1.4, 0.45, (g.x * 0.013) % 1)) continue;
        const c = camera.worldToScreen(g.x, g.y, g.z * hs);
        ctx.fillStyle = "rgba(255, 60, 50, 0.95)";
        ctx.beginPath();
        ctx.arc(c.sx, c.sy - 1, Math.max(1.2, 1.6 * camera.zoom), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /**
   * Blits a baked landmark building (static layer only, cached sprite). Runs under the ground
   * transform; returns false until the model has loaded so the extrusion stands in.
   */
  private drawLandmarkBuilding(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    lm: NonNullable<Prism["landmark"]>,
    hs: number,
    night: number
  ): boolean {
    const axis = camera.toScreenGround(lm.ax, lm.ay);
    const baked = sharedModelSprites().get(lm.model, {
      angle: Math.atan2(axis.y, axis.x),
      pitch: camera.pitch,
      lift: camera.lift,
      ppm: quantisePpm(Math.min(6, Math.max(0.8, camera.zoom * 2))),
      scale: [1, 1, hs],
      night: night > 0.35,
      // Lit concert hall: the glass glows at night.
      lit: night > 0.35,
      shadow: false,
    });
    if (!baked) return false;
    ctx.save();
    ctx.translate(lm.x, lm.y);
    ctx.rotate(-camera.rotation);
    ctx.scale(1, 1 / Math.max(0.08, camera.pitch));
    ctx.drawImage(baked.sprite as CanvasImageSource, -baked.radius, -baked.radius, baked.radius * 2, baked.radius * 2);
    ctx.restore();
    return true;
  }

  /** True when the scene has a measured cable-stayed bridge on its own baked overhead layer. */
  get hasCableStayedBridge(): boolean {
    return this.cableStayed !== null || this.suspension !== null;
  }

  /** Sun shadow of the pylons on the water, in world coordinates under the ground transform. */
  private fillPylonShadows(ctx: CanvasRenderingContext2D, hs: number, cast: ShadowCast): void {
    const cs = this.cableStayed;
    if (!cs) return;
    const { across } = cs.layout;
    const at = (p: WorldPoint, y: number, z: number): [number, number] => [
      p.x + across.x * y + cast.dx * z * hs,
      p.y + across.y * y + cast.dy * z * hs,
    ];
    ctx.save();
    ctx.lineCap = "butt";
    ctx.lineJoin = "round";
    ctx.strokeStyle = `rgba(8, 18, 28, ${(0.26 * cast.strength).toFixed(3)})`;
    for (const [y0, z0, y1, z1, w] of pylonMembers(cs.spec)) {
      ctx.lineWidth = Math.max(3, w * 0.9);
      ctx.beginPath();
      for (const p of cs.layout.pylons) {
        ctx.moveTo(...at(p, y0, z0));
        ctx.lineTo(...at(p, y1, z1));
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * Pylons and the two planes of semi-fan stays, painted once per bake into a static cache layer.
   * "lower" (sea to deck) is blitted per frame between the deck shadows and the decks (sprite
   * cache hit, no geometry); "upper" (deck to top) and the stays are baked into the overhead
   * layer, over the deck and its traffic. Far pylon first; for each pylon
   * the cable plane behind the shaft, then the mesh, then the plane in front.
   */
  drawCableStayedStatic(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    part: PylonPart = "upper"
  ): void {
    if (this.suspension) this.drawSuspensionStatic(ctx, camera, palette, part);
    const cs = this.cableStayed;
    if (!cs) return;
    const hs = heightScale(camera.zoom);
    const night = palette.night > 0.35;
    const { across } = cs.layout;
    const sprites = sharedModelSprites();
    const ready = Boolean(cs.model) && this.landmarkModelsReady;
    const axis = camera.toScreenGround(cs.layout.axis.x, cs.layout.axis.y);
    const order: Array<0 | 1> = [0, 1];
    order.sort(
      (a, b) =>
        camera.depthOf(cs.layout.pylons[a].x, cs.layout.pylons[a].y) -
        camera.depthOf(cs.layout.pylons[b].x, cs.layout.pylons[b].y)
    );
    ctx.save();
    ctx.lineCap = "round";
    for (const i of order) {
      const p = cs.layout.pylons[i];
      const farPlane =
        camera.depthOf(p.x + across.x, p.y + across.y) < camera.depthOf(p.x - across.x, p.y - across.y) ? 1 : -1;
      const cables = (plane: number): void => {
        if (part !== "upper") return;
        // Translucent so the dense overlap seen along the bridge axis stays a soft haze, not moire.
        const style = cs.spec.stayStyle;
        ctx.strokeStyle = night ? style?.night ?? "rgba(214, 230, 255, 0.55)" : style?.day ?? "rgba(248, 247, 242, 0.68)";
        ctx.lineWidth = Math.max(style?.minPx ?? 0.6, (style?.widthM ?? 0.55) * camera.zoom);
        ctx.beginPath();
        for (const c of cs.cables[i]) {
          if (c.plane !== plane) continue;
          const a = camera.worldToScreen(c.top.x, c.top.y, c.top.z * hs);
          const b = camera.worldToScreen(c.deck.x, c.deck.y, c.deck.z * hs);
          ctx.moveTo(a.sx, a.sy);
          ctx.lineTo(b.sx, b.sy);
        }
        ctx.stroke();
      };
      cables(farPlane);
      const baked =
        ready && cs.model
          ? sprites.get(pylonModelPart(cs.model, part), {
              angle: Math.atan2(axis.y, axis.x),
              pitch: camera.pitch,
              lift: camera.lift,
              ppm: quantisePpm(Math.min(6, Math.max(0.6, camera.zoom * 2))),
              scale: [1, 1, hs],
              night,
              shadow: false,
              // Floodlit at night: the light slots are boosted by the baker, so start lower.
              // Same tone above and below the deck so the cut does not show; the footing is a solid
              // slot (night-tinted by the baker), so it starts lighter to stay above the water tone.
              colors: night ? cs.spec.nightColors ?? { concrete: "#62666f", seam: "#5a5e67", footing: "#aab0b9" } : undefined,
              livery: night ? "floodlit" : "",
            })
          : null;
      if (baked) {
        ctx.save();
        camera.applyGroundTransform(ctx);
        ctx.translate(p.x, p.y);
        ctx.rotate(-camera.rotation);
        ctx.scale(1, 1 / Math.max(0.08, camera.pitch));
        ctx.drawImage(baked.sprite as CanvasImageSource, -baked.radius, -baked.radius, baked.radius * 2, baked.radius * 2);
        ctx.restore();
      } else {
        this.drawFlatPylon(ctx, camera, p, hs, night, part);
      }
      cables(-farPlane);
    }
    ctx.restore();
  }

  /**
   * Suspension towers and the two main cables with their suspenders: the cable plane behind the
   * towers, the towers far to near, then the plane in front. "lower" is the towers below the deck
   * (blitted before the decks), "upper" the rest; both are cached sprite blits and fixed lines.
   */
  private drawSuspensionStatic(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    part: PylonPart
  ): void {
    const su = this.suspension;
    if (!su) return;
    const hs = heightScale(camera.zoom);
    const night = palette.night > 0.35;
    const { axis, across } = su.layout;
    const sprites = sharedModelSprites();
    const ready = Boolean(su.model) && this.landmarkModelsReady;
    const a = camera.toScreenGround(axis.x, axis.y);
    const towers = [...su.layout.towers].sort((p, q) => camera.depthOf(p.x, p.y) - camera.depthOf(q.x, q.y));
    const t0 = su.layout.towers[0];
    const farPlane: 1 | -1 =
      camera.depthOf(t0.x + across.x, t0.y + across.y) < camera.depthOf(t0.x - across.x, t0.y - across.y) ? 1 : -1;
    const cables = (plane: 1 | -1): void => {
      if (part !== "upper") return;
      const line = cablePolyline(su.layout, su.spec, plane);
      ctx.strokeStyle = night ? "rgba(120, 170, 225, 0.75)" : "rgba(40, 128, 98, 0.95)";
      ctx.lineWidth = Math.max(1, 1.2 * camera.zoom);
      ctx.beginPath();
      line.forEach((p, i) => {
        const s = camera.worldToScreen(p.x, p.y, p.z * hs);
        if (i === 0) ctx.moveTo(s.sx, s.sy);
        else ctx.lineTo(s.sx, s.sy);
      });
      ctx.stroke();
      if (camera.zoom > 0.35) {
        ctx.strokeStyle = night ? "rgba(150, 180, 210, 0.35)" : "rgba(52, 120, 96, 0.55)";
        ctx.lineWidth = Math.max(0.5, 0.35 * camera.zoom);
        ctx.beginPath();
        for (const [top, deck] of suspenders(su.layout, su.spec, plane)) {
          const p = camera.worldToScreen(top.x, top.y, top.z * hs);
          const q = camera.worldToScreen(deck.x, deck.y, deck.z * hs);
          ctx.moveTo(p.sx, p.sy);
          ctx.lineTo(q.sx, q.sy);
        }
        ctx.stroke();
      }
      if (night) {
        // The blue LED necklace on the main cables (160 lamps since 2005).
        ctx.fillStyle = `rgba(110, 170, 255, ${(0.95 * palette.night).toFixed(3)})`;
        ctx.beginPath();
        const r = Math.max(1, 1.4 * camera.zoom);
        for (let i = 0; i < line.length; i++) {
          const s = camera.worldToScreen(line[i].x, line[i].y, line[i].z * hs);
          ctx.moveTo(s.sx + r, s.sy);
          ctx.arc(s.sx, s.sy, r, 0, Math.PI * 2);
        }
        ctx.fill();
      }
    };
    ctx.save();
    ctx.lineCap = "round";
    cables(farPlane);
    if (part === "upper") {
      // Stiffening truss of the suspended spans (green Warren truss under the deck), the side
      // that faces the viewer; baked with the rest of the overhead layer.
      const s0 = su.layout.section.start;
      const s1 = su.layout.section.end;
      const near = camera.depthOf(t0.x + across.x, t0.y + across.y) > camera.depthOf(t0.x - across.x, t0.y - across.y) ? 1 : -1;
      const off = su.spec.cableHalfSpreadM * near;
      const deck = su.spec.deckHeightM;
      const zTop = (deck - 0.6) * hs;
      const zBot = (deck - 7) * hs;
      const at = (f: number, z: number) =>
        camera.worldToScreen(s0.x + (s1.x - s0.x) * f + across.x * off, s0.y + (s1.y - s0.y) * f + across.y * off, z);
      const a0 = at(0, zTop);
      const a1 = at(1, zTop);
      const b1 = at(1, zBot);
      const b0 = at(0, zBot);
      ctx.fillStyle = night ? "rgba(34, 70, 62, 0.92)" : "rgba(50, 138, 106, 0.95)";
      ctx.beginPath();
      ctx.moveTo(a0.sx, a0.sy);
      ctx.lineTo(a1.sx, a1.sy);
      ctx.lineTo(b1.sx, b1.sy);
      ctx.lineTo(b0.sx, b0.sy);
      ctx.closePath();
      ctx.fill();
      if (camera.zoom > 0.3) {
        const len = su.layout.section.length;
        const n = Math.max(2, Math.round(len / 8));
        ctx.strokeStyle = night ? "rgba(18, 40, 36, 0.9)" : "rgba(28, 92, 70, 0.95)";
        ctx.lineWidth = Math.max(0.5, 0.5 * camera.zoom);
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
          const p = at(i / n, i % 2 ? zTop : zBot);
          const q = at((i + 1) / n, i % 2 ? zBot : zTop);
          ctx.moveTo(p.sx, p.sy);
          ctx.lineTo(q.sx, q.sy);
        }
        ctx.moveTo(a0.sx, a0.sy);
        ctx.lineTo(a1.sx, a1.sy);
        ctx.moveTo(b0.sx, b0.sy);
        ctx.lineTo(b1.sx, b1.sy);
        ctx.stroke();
      }
    }
    for (const t of towers) {
      const baked =
        ready && su.model
          ? sprites.get(pylonModelPart(su.model, part), {
              angle: Math.atan2(a.y, a.x),
              pitch: camera.pitch,
              lift: camera.lift,
              ppm: quantisePpm(Math.min(6, Math.max(0.6, camera.zoom * 2))),
              scale: [1, 1, hs],
              night,
              shadow: false,
              nightLift: night ? 0.7 : 0,
              livery: night ? "floodlit" : "",
            })
          : null;
      if (baked) {
        ctx.save();
        camera.applyGroundTransform(ctx);
        ctx.translate(t.x, t.y);
        ctx.rotate(-camera.rotation);
        ctx.scale(1, 1 / Math.max(0.08, camera.pitch));
        ctx.drawImage(baked.sprite as CanvasImageSource, -baked.radius, -baked.radius, baked.radius * 2, baked.radius * 2);
        ctx.restore();
      } else {
        // Loading / no-WebGL fallback: the two legs as strokes.
        const [z0, z1] = part === "lower" ? [0, su.spec.deckHeightM] : [su.spec.deckHeightM, su.spec.towerHeightM];
        ctx.strokeStyle = night ? "#3e6a5c" : "#3f9a7a";
        ctx.lineWidth = Math.max(1.5, 4 * camera.zoom);
        ctx.beginPath();
        for (const side of [1, -1]) {
          const ox = across.x * su.spec.cableHalfSpreadM * side;
          const oy = across.y * su.spec.cableHalfSpreadM * side;
          const p = camera.worldToScreen(t.x + ox, t.y + oy, z0 * hs);
          const q = camera.worldToScreen(t.x + ox, t.y + oy, z1 * hs);
          ctx.moveTo(p.sx, p.sy);
          ctx.lineTo(q.sx, q.sy);
        }
        ctx.stroke();
      }
    }
    cables((-farPlane) as 1 | -1);
    ctx.restore();
  }

  /** Loading / no-WebGL fallback: the same inverted-Y outline as the mesh, as flat strokes. */
  private drawFlatPylon(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    p: WorldPoint,
    hs: number,
    night: boolean,
    part: PylonPart
  ): void {
    const cs = this.cableStayed;
    if (!cs) return;
    const deck = cs.spec.deckHeightM;
    const { across } = cs.layout;
    const at = (y: number, z: number) => camera.worldToScreen(p.x + across.x * y, p.y + across.y * y, z * hs);
    const [lo, hi] = part === "lower" ? [-Infinity, deck] : [deck, Infinity];
    const [day, dark] = cs.spec.fallbackColors ?? ["#d9d3c5", "#a9a496"];
    ctx.save();
    ctx.lineCap = "butt";
    ctx.strokeStyle = night ? dark : day;
    for (const [y0, z0, y1, z1, w] of pylonMembers(cs.spec)) {
      // Clip the member to this piece's height range.
      const za = Math.max(lo, Math.min(z0, z1));
      const zb = Math.min(hi, Math.max(z0, z1));
      if (z0 !== z1 && za >= zb) continue;
      if (z0 === z1 && (z0 < lo || z0 > hi)) continue;
      const yAt = (z: number): number => (z1 === z0 ? y0 : y0 + ((y1 - y0) * (z - z0)) / (z1 - z0));
      const a = z0 === z1 ? at(y0, z0) : at(yAt(za), za);
      const c = z0 === z1 ? at(y1, z1) : at(yAt(zb), zb);
      ctx.lineWidth = Math.max(1.5, w * camera.zoom);
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(c.sx, c.sy);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Per-frame lights of the stayed bridge (night glow and obstruction beacons), over the baked layer. */
  drawCableStayedLights(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    nowSec: number
  ): void {
    const cs = this.cableStayed;
    if (!cs || palette.night <= 0.25) return;
    const glow = cs.spec.nightGlow !== false;
    const hs = heightScale(camera.zoom);
    const h = cs.spec.pylonHeightM * hs;
    ctx.save();
    for (const p of cs.layout.pylons) {
      const top = camera.worldToScreen(p.x, p.y, h);
      if (top.sx < -200 || top.sx > camera.viewportW + 200) continue;
      if (glow && palette.night > 0.3) {
        const mid = camera.worldToScreen(p.x, p.y, h * 0.7);
        const r = Math.max(24, h * camera.zoom * camera.lift * 0.32);
        const hue = (205 + Math.sin(nowSec * 0.35) * 30) % 360;
        const glow = ctx.createRadialGradient(mid.sx, mid.sy, 3, mid.sx, mid.sy, r);
        glow.addColorStop(0, `hsla(${hue}, 85%, 72%, ${(0.24 * palette.night).toFixed(3)})`);
        glow.addColorStop(0.55, `hsla(${hue + 20}, 80%, 70%, ${(0.08 * palette.night).toFixed(3)})`);
        glow.addColorStop(1, `hsla(${hue}, 85%, 72%, 0)`);
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(mid.sx, mid.sy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      if (flashOn(nowSec, 1.4, 0.45, (p.x * 0.013) % 1)) {
        ctx.fillStyle = "rgba(255, 60, 50, 0.95)";
        ctx.beginPath();
        ctx.arc(top.sx, top.sy - 1, Math.max(1.2, 1.6 * camera.zoom), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /** Red obstruction lights blinking on the tallest buildings at night. */
  drawBeacons(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    nowSec: number
  ): void {
    if (palette.night < 0.25 || camera.zoom < 0.11) return;
    const hs = heightScale(camera.zoom);
    const r = Math.max(1.6, 4 * camera.zoom);
    ctx.save();
    for (const b of this.tallBeacons) {
      if (!flashOn(nowSec, 1.6, 0.5, b.phase)) continue;
      const p = camera.worldToScreen(b.x, b.y, b.h * hs);
      if (p.sx < -20 || p.sx > camera.viewportW + 20 || p.sy < -20 || p.sy > camera.viewportH + 20) continue;
      ctx.fillStyle = "rgba(255, 60, 50, 0.95)";
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255, 60, 50, 0.22)";
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, r * 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /** What map feature (crane, buoy, building) is under a screen point, nearest to the viewer first. */
  pickFeature(camera: DioramaCamera, sx: number, sy: number, windKt = 0): InspectTarget | null {
    const hs = heightScale(camera.zoom);
    if (camera.zoom > 0.1) {
      const craneHs = Math.min(CRANE_HS_MAX, hs);
      for (let i = 0; i < this.cranes.length; i++) {
        const cr = this.cranes[i];
        const a = camera.worldToScreen(cr.x, cr.y);
        const sts = cr.kind === "sts";
        const top = sts
          ? CRANE_SPECS[cr.size].apexZ
          : HARBOUR_CRANE.jibZ * (cr.kind === "heritage" ? HERITAGE_SCALE : 1);
        const b = camera.worldToScreen(cr.x, cr.y, top * craneHs);
        const halfPx = (sts ? 16 : 8) * camera.zoom;
        if (Math.abs(sx - a.sx) < Math.max(sts ? 10 : 6, halfPx) && sy <= a.sy + 6 && sy >= b.sy - 6) {
          const stowed = windKt >= 30;
          const title: [string, string] = sts
            ? ["Ship-to-shore gantry crane", "안벽 컨테이너 크레인"]
            : cr.kind === "heritage"
              ? ["Historic harbour crane", "보존된 옛 항만 크레인"]
              : ["Harbour portal crane", "항만 포털 크레인"];
          return {
            id: `crane-${i}`,
            title,
            detail: !sts
              ? ["Mapped in OpenStreetMap", "OpenStreetMap에 등록된 크레인"]
              : stowed
                ? ["Stowed: wind 30 kt or more", "강풍(30kt 이상)으로 작업 중지"]
                : ["Work cycle is simulated", "작업 동작은 시뮬레이션"],
            x: cr.x,
            y: cr.y,
            z: (top * craneHs) / hs,
          };
        }
      }
    }
    for (let i = 0; i < this.seamarks.length; i++) {
      const sm = this.seamarks[i];
      const p = camera.worldToScreen(sm.x, sm.y);
      if (Math.hypot(sx - p.sx, sy - p.sy - 4) < 11) {
        const kind = (sm.kind ?? "seamark").replace(/_/g, " ");
        return {
          id: `seamark-${i}`,
          title: [sm.name || "Navigation mark", sm.name || "항로표지"],
          detail: [`${kind}${sm.color ? ` · ${sm.color}` : ""}`, `${kind}${sm.color ? ` · ${sm.color}` : ""}`],
          x: sm.x,
          y: sm.y,
          z: 6,
        };
      }
    }
    if (camera.zoom <= 0.11) return null;
    const g = camera.screenToWorld(sx, sy);
    const up = camera.upVector();
    let best: Prism | null = null;
    let bestDepth = -Infinity;
    for (const p of this.buildingPrisms) {
      const h = p.h * hs;
      const reach = Math.sqrt(p.area) * 1.6 + h * Math.hypot(up.ux, up.uy) + 10;
      if (Math.abs(g.wx - p.cx) > reach || Math.abs(g.wy - p.cy) > reach) continue;
      let hit = false;
      for (const k of [1, 0.75, 0.5, 0.25, 0]) {
        if (pointInPolygon(g.wx - up.ux * h * k, g.wy - up.uy * h * k, p.ring)) {
          hit = true;
          break;
        }
      }
      if (!hit) continue;
      const depth = camera.depthOf(p.cx, p.cy);
      if (depth > bestDepth) {
        bestDepth = depth;
        best = p;
      }
    }
    if (!best) return null;
    const kind = !best.kind || best.kind === "yes" ? "building" : best.kind.replace(/_/g, " ");
    const meters = Math.round(best.h);
    const floors = best.levels ? ` · ${Math.round(best.levels)}F` : "";
    return {
      id: `building-${Math.round(best.cx)}-${Math.round(best.cy)}`,
      title: [best.name || `Building (${kind})`, best.nameKo || best.name || `건물 (${kind})`],
      detail: best.surveyed
        ? [`${meters} m${floors} · OpenStreetMap`, `${meters} m${floors} · OpenStreetMap`]
        : [`about ${meters} m · estimated height`, `약 ${meters} m · 추정 높이`],
      x: best.cx,
      y: best.cy,
      z: best.h,
      ring: best.ring,
    };
  }
}

/**
 * Pushes land vertices that sit on the outer edge of the fetched box (the extreme lon/lat of all land
 * rings) outward by `reachM`, so the box edge is not drawn as a straight shore inside the view. Only
 * vertices exactly on that edge move; every mapped coastline vertex stays where OSM has it.
 */
export function reachLandEdges(
  polys: readonly OsmPolygon[] | undefined,
  reachM: Partial<Record<"n" | "s" | "e" | "w", number>>,
  projection: Pick<LocalProjection, "metersPerDegLat" | "metersPerDegLon">
): OsmPolygon[] {
  const list = polys ?? [];
  const { n = 0, s = 0, e = 0, w = 0 } = reachM;
  if (list.length === 0 || !(n > 0 || s > 0 || e > 0 || w > 0)) return [...list];
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const g of list) {
    for (const [lon, lat] of g.pts) {
      minLon = Math.min(minLon, lon);
      maxLon = Math.max(maxLon, lon);
      minLat = Math.min(minLat, lat);
      maxLat = Math.max(maxLat, lat);
    }
  }
  const eps = 1e-6;
  const perLon = 1 / projection.metersPerDegLon;
  const perLat = 1 / projection.metersPerDegLat;
  const push = ([lon, lat]: [number, number]): [number, number] => [
    Math.abs(lon - minLon) < eps ? lon - w * perLon : Math.abs(lon - maxLon) < eps ? lon + e * perLon : lon,
    Math.abs(lat - minLat) < eps ? lat - s * perLat : Math.abs(lat - maxLat) < eps ? lat + n * perLat : lat,
  ];
  return list.map((g) => ({ ...g, pts: g.pts.map(push) }));
}


/**
 * Window grid for lit night walls at a camera zoom (pixels per metre). Close up a cell is one
 * window (6 m bay, 3.3 m storey, 36 % lit). Further out a cell grows to stay about 2.2 px wide and
 * 2 px tall, so each lit cell stands for several windows: a slightly higher share and a softer
 * alpha keep the city reading as many small lights rather than solid bright walls.
 */
export function nightWindowGrid(zoom: number): { cellM: number; rowM: number; share: number; alpha: number } {
  const z = Math.max(0.01, zoom);
  if (z > 0.3) return { cellM: 6, rowM: 3.3, share: 0.36, alpha: 1 };
  return {
    cellM: Math.max(6, 2.2 / z),
    rowM: Math.max(3.3, 2.0 / z),
    share: 0.42,
    alpha: 0.8,
  };
}

/** Stroke width in metres of the shallow-water halo (centred on the coast, so half shows). */
export function coastHaloWidthM(zoom: number): number {
  return Math.max(8, Math.min(42, 6 / Math.max(0.01, zoom)));
}

/** A colour read from the map data, dimmed for dusk and night like the regional roof tints. */
/**
 * A mapped or imagery-sampled roof after dark. Darkening the day colour alone kept warm roofs warm
 * (olive and maroon in a navy scene) and pushed dark solar roofs below the ground, so they read as
 * holes (#855 review). The roof is pulled toward the night building tone instead, keeping a trace of
 * its own colour so neighbouring roofs still differ.
 */
export function mappedRoofTone(color: string, nightRoof: string, night: number): string {
  if (night > 0.5) return mixHex(shade(color, 0.62), nightRoof, 0.62);
  if (night > 0.2) return mixHex(shade(color, 0.82), nightRoof, 0.3);
  return color;
}

export function mappedTone(color: string, night: number): string {
  return night > 0.5 ? shade(color, 0.42) : night > 0.2 ? shade(color, 0.7) : color;
}

/** One reusable scratch canvas per bake size, for effects applied to a whole group of fills at once. */
let scratch: { canvas: HTMLCanvasElement | OffscreenCanvas; ctx: CanvasRenderingContext2D } | null = null;
function scratchLayer(like: CanvasRenderingContext2D): CanvasRenderingContext2D | null {
  const w = like.canvas?.width ?? 0;
  const h = like.canvas?.height ?? 0;
  if (!(w > 0 && h > 0)) return null;
  if (!scratch) {
    const canvas =
      typeof OffscreenCanvas !== "undefined"
        ? new OffscreenCanvas(w, h)
        : typeof document !== "undefined"
          ? Object.assign(document.createElement("canvas"), { width: w, height: h })
          : null;
    const ctx = canvas?.getContext("2d") as CanvasRenderingContext2D | null | undefined;
    if (!canvas || !ctx) return null;
    scratch = { canvas, ctx };
  }
  if (scratch.canvas.width !== w || scratch.canvas.height !== h) {
    scratch.canvas.width = w;
    scratch.canvas.height = h;
  }
  return scratch.ctx;
}
