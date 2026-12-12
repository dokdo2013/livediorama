import { LocalProjection } from "../core/projection";
import type { DioramaCamera } from "../core/camera";
import type { ResolvedMapPalette } from "./palette";
import { pickLocale } from "../i18n";
import { dodgeLabelFromRects, type LabelObstacle } from "./corridor-sprites";
import {
  centroid,
  pointInScreenPrism,
  estimateBuildingHeight,
  hash01,
  openRing,
  pointInPolygon,
  shade,
  signedArea,
  type Pt,
} from "./diorama/geometry";
import { resolveNonOverlappingLabels, type LabelCandidate } from "./vessel-sprites";
import {
  buildChain,
  drawCrosswalks,
  findCrosswalks,
  stitchPolylines,
  type Chain,
  type Crosswalk,
} from "./diorama/polyline";
import { drawApartmentNumber, drawRoofDetails, regionalRoofColor } from "./diorama/roofs";
import { mixHex } from "./diorama/terrain";
import { generateYardPart, type YardEnv } from "./diorama/yard-gen";
import { MARITIME_YARDS, yardPartMix, yardPartRings } from "../scenes/maritime-yards";
import { SEOUL284 } from "./diorama/seoul284";
import { SEOUL284_MESH, landmarkMeshesFor, type UrbanLandmarkMesh } from "./diorama/urban-landmarks";
import {
  SEOULLO,
  isSeoulloName,
  offsetPolyline,
  planSeoulloPiers,
  planSeoulloPlanters,
  seoulloBranchFlags,
  type SeoulloPlanter,
} from "./diorama/seoullo";
import { quantisePpm, sharedModelSprites } from "./models/sprites";
import type { ShadowCast } from "./diorama/sun";
import { overTrackBuildings } from "./diorama/over-track";
import { heightAt, planBridgeProfiles, type BridgeProfile } from "./diorama/bridge-profile";
import {
  drawBusDeck,
  drawHallRoof,
  drawLiftedTrack,
  drawViaducts,
  ElevationIndex,
  type HallRoofSpec,
} from "./diorama/rail-structures";
import { GENERIC_REGION, type RegionStyle } from "../regions";
import type { InspectTarget } from "./map-layer";
import type { GeoBBox, LandmarkDef, OsmPolygon } from "../types/diorama";

export interface UrbanTrackFeature {
  pts: [number, number][];
  kind?: string;
  layer?: number;
  name?: string;
  /** Viaduct deck height in metres for OSM layer >= 1 tracks (scripts/rail_landmarks_b.py). */
  elev?: number;
}

export interface UrbanSignalFeature {
  pt: [number, number];
  kind?: string;
  name?: string;
}

export interface UrbanMapData {
  scene: string;
  domain: "rail" | "transit";
  bbox: GeoBBox;
  attribution: string;
  landmarks: LandmarkDef[];
  layers: {
    surfaceTracks?: UrbanTrackFeature[];
    /** Land outlines and closed piers, read by the yard generator for clearance. */
    landPolygons?: OsmPolygon[];
    piers?: OsmPolygon[];
    railways?: UrbanTrackFeature[];
    /** Water outlines under the harbour key name. */
    waterPolygons?: OsmPolygon[];
    /** Baked terrain relief overlay (scripts/bake_terrain.py). */
    terrainUrl?: string;
    terrainMarginM?: number;
    subwayTracks?: UrbanTrackFeature[];
    platforms?: OsmPolygon[];
    parks?: OsmPolygon[];
    roads?: OsmPolygon[];
    serviceRoads?: OsmPolygon[];
    bridges?: OsmPolygon[];
    busAprons?: OsmPolygon[];
    buildings?: OsmPolygon[];
    /** Rivers, canals and lakes (`natural=water`, `waterway=riverbank`). */
    water?: OsmPolygon[];
    /** Platforms tagged layer<0 / tunnel=yes: drawn by the levels view, never on the surface. */
    undergroundPlatforms?: OsmPolygon[];
    signals?: UrbanSignalFeature[];
    busStops?: UrbanSignalFeature[];
  };
}

/** Exact convex canopy/chip intersection in screen space (separating axes). */
function chipTouchesPolygon(c: LabelCandidate, poly: Pt[]): boolean {
  const rect: Pt[] = [[c.px-c.width/2,c.py-c.height/2], [c.px+c.width/2,c.py-c.height/2],
    [c.px+c.width/2,c.py+c.height/2], [c.px-c.width/2,c.py+c.height/2]];
  const axes: Pt[] = [[1,0],[0,1]];
  for (let i=0;i<poly.length;i++) {
    const a=poly[i], b=poly[(i+1)%poly.length];
    if (a[0] !== b[0] || a[1] !== b[1]) axes.push([a[1]-b[1],b[0]-a[0]]);
  }
  return axes.every(([x,y]) => {
    const a=poly.map((p)=>p[0]*x+p[1]*y), b=rect.map((p)=>p[0]*x+p[1]*y);
    return Math.max(...a) > Math.min(...b) && Math.max(...b) > Math.min(...a);
  });
}

interface ProjectedPoly {
  pts: Pt[];
  closed: boolean;
  kind: string;
  name: string;
  ref?: string;
  /** OSM `level` on bridges: a floor inside a station complex. */
  level?: string;
  /** OSM `covered=yes` on bridges: a roofed walkway. */
  covered?: boolean;
  /** Deck height override in metres (0 = a road bridge at street level over a rail cutting). */
  lift?: number;
  /** Height of the viaduct deck a track or platform stands on (OSM layer >= 1), metres. */
  elev?: number;
  /** Unnamed footbridge of the Seoullo deck network (stair, lift and building links). */
  seoulloBranch?: boolean;
  /** Inner rings of a multipolygon area (lock islands in a canal), cut out when filled. */
  holes?: Pt[][];
}

/**
 * Track colours, matched on the map's track names.
 *
 * Seoul names come first because the map calls them "Line 1".."Line 9"; the New York entries below use
 * the full OSM line names that this scene actually carries (`IRT Lexington Avenue Line`,
 * `IND Sixth Avenue Line`, `IRT Flushing Line`, `IND Queens Boulevard Line`, `Grand Central Terminal`,
 * `Grand Central Branch`). A bare "line 4" stays Seoul's, so nothing is ambiguous.
 */
/**
 * Layer isolation switches for visual diagnosis: `?off=parts`, `?off=roofcaps`, `?off=meshes`,
 * `?off=details`, `?off=walls` (comma separated).
 *
 * Six attempts at the "Chrysler stripes" failed because every one of them guessed which layer painted
 * the pixel and changed that layer. There was no way to ask the renderer directly. This is that way: turn
 * one layer off, capture, and the pixel either moves or it does not. Delete once the culprit is known.
 */
const OFF_LAYERS = (() => {
  if (typeof window === "undefined") return new Set<string>();
  const raw = new URLSearchParams(window.location.search).get("off");
  return new Set((raw ?? "").split(",").map((v) => v.trim()).filter(Boolean));
})();
const layerOff = (name: string): boolean => OFF_LAYERS.has(name);

const LINE_COLORS: Array<[RegExp, string]> = [
  [/line 1\b/i, "#0052A4"],
  [/line 2\b/i, "#00A84D"],
  [/line 3\b/i, "#EF7C1C"],
  [/line 4\b/i, "#00A5DE"],
  [/line 5\b/i, "#996CAC"],
  [/line 7\b/i, "#747F00"],
  [/line 9\b/i, "#BDB092"],
  [/airport/i, "#0090D2"],
  [/great train|gtx/i, "#9A6292"],
  [/gyeongui/i, "#77C4A3"],
  // New York: Grand Central's lines, matched on their full OSM names. Green is the Lexington Ave trunk
  // (4/5/6), purple the Flushing 7, orange the IND Sixth Ave, blue the Queens Blvd, and the commuter
  // lines share the terminal's blue.
  [/lexington/i, "#00933C"],
  [/flushing/i, "#B933AD"],
  [/sixth avenue/i, "#FF6319"],
  [/queens boulevard/i, "#0039A6"],
  [/63rd street/i, "#FF6319"],
  // The 42nd Street Shuttle (S) is grey in the MTA scheme, not red: red is the 1/2/3, and the review
  // caught the shuttle drawn red.
  [/42nd street/i, "#808183"],
  [/grand central|metro-?north|mnr|lirr/i, "#1B4D8C"],
];

function bboxOf(pts: readonly Pt[]): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of pts) {
    if (q[0] < x0) x0 = q[0];
    if (q[0] > x1) x1 = q[0];
    if (q[1] < y0) y0 = q[1];
    if (q[1] > y1) y1 = q[1];
  }
  return [x0, y0, x1, y1];
}

function lineColor(name: string): string | null {
  for (const [re, color] of LINE_COLORS) if (re.test(name)) return color;
  return null;
}

/** Buildings bucketed by the square box around their centre that a reach test can accept. */
export class BuildingGrid<T = ExtrudedUrbanBuilding> {
  private readonly cells = new Map<number, T[]>();
  /** Items whose box cannot be bucketed (NaN centre or reach): a reach test never rejects them. */
  private readonly always: T[] = [];
  private static readonly EMPTY: readonly never[] = [];

  constructor(private readonly size: number) {}

  private static key(ix: number, iy: number): number {
    return (ix + 0x8000) * 0x10000 + (iy + 0x8000);
  }

  add(item: T, cx: number, cy: number, reach: number): void {
    if (!Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(reach)) {
      this.always.push(item);
      return;
    }
    const x0 = Math.floor((cx - reach) / this.size);
    const x1 = Math.floor((cx + reach) / this.size);
    const y0 = Math.floor((cy - reach) / this.size);
    const y1 = Math.floor((cy + reach) / this.size);
    for (let ix = x0; ix <= x1; ix++) {
      for (let iy = y0; iy <= y1; iy++) {
        const k = BuildingGrid.key(ix, iy);
        const list = this.cells.get(k);
        if (list) list.push(item);
        else this.cells.set(k, [item]);
      }
    }
  }

  /** Every item whose box contains the point (and possibly a few more from the same cell). */
  near(x: number, y: number): readonly T[] {
    const cell = this.cells.get(BuildingGrid.key(Math.floor(x / this.size), Math.floor(y / this.size))) ?? BuildingGrid.EMPTY;
    if (this.always.length === 0) return cell;
    return [...cell, ...this.always];
  }
}

interface ExtrudedUrbanBuilding {
  pts: Pt[];
  cx: number;
  cy: number;
  height: number;
  kind: string;
  seed: number;
  isLandmark: boolean;
  area: number;
  name: string;
  nameKo: string;
  levels?: number;
  surveyed: boolean;
  /** Spans surface tracks/platforms: painted after trains and canopies (see over-track.ts). */
  overTrack?: boolean;
  /** True for an OSM outline that a baked landmark mesh replaces (see diorama/urban-landmarks.ts). */
  replaced: boolean;
  /** The baked landmark drawn instead of this outline. */
  mesh?: UrbanLandmarkMesh;
  /** World position of the mesh origin (outline vertex mean), set with `mesh`. */
  meshAt?: Pt;
  /** Mapped inside a replaced outline (its building:part volumes, shops in a concourse): not drawn once the mesh is. */
  hiddenBy?: UrbanLandmarkMesh;
  /** A `building:part` volume: its own massing, never merged into the parent height. */
  part?: boolean;
  /** `building=roof` (platform canopy, parking deck): drawn as a thin roof, not a block. */
  canopy?: boolean;
  /** Courtyard rings of the multipolygon, kept so the renderer can cut them out. */
  holes?: Pt[][];
  /** `building:part` volumes of this building, drawn right after it so the setback shows. */
  children?: ExtrudedUrbanBuilding[];
  /** Owning shell of a `building:part` volume. */
  parent?: ExtrudedUrbanBuilding;
  /** One per-platform bay of a train shed (Zurich Gleishalle). */
  hallRoof?: HallRoofSpec;
  /** Bus boarding deck drawn with its bays (Busta Shinjuku 4F). */
  busDeck?: boolean;
  /** A low building standing under a rail viaduct: the viaduct hides it, it is not extruded over the deck. */
  underViaduct?: boolean;
  /** Shell kept for identity but not extruded: its parts give the massing (no double walls). */
  shellOfParts?: boolean;
}

interface ProjectedPoint {
  x: number;
  y: number;
  kind: string;
  name: string;
}

interface ProjectedLandmark extends LandmarkDef {
  x: number;
  y: number;
}

/** From this height a building is redrawn over the road pass so a street never cuts its base. */
const TALL_OVER_ROADS_M = 60;

const ROAD_WIDTH_M: Record<string, number> = {
  motorway: 24,
  trunk: 20,
  // 16 m is a real Manhattan carriageway, but at diorama scale it is wider than the gap the scene leaves
  // between neighbouring blocks: 928 low-block vertices sit inside the 8 m keep-out, so the road pass
  // (which now paints over the blocks) eats the ground floor of both blocks it runs between - "a few low
  // blocks still nibble the cross-street edges" (review of #427). 11 m keeps the street continuous
  // without covering both kerbs, and it still clears the 15 m major/minor split only for the widest
  // arterials, so primary keeps the major tone at 15 m instead of here.
  primary: 15,
  // 12 m put a secondary road in roadMinor (the `w >= 15 ? major : minor` split at the paint site), and on
  // a Manhattan grid 12 m scaleds to ~12 px at the default view, which reads as a seam rather than a
  // street: the review counted zero east-west cross streets at zoom 2.0 ("each strip between avenues
  // reads as one long building mass", grid 3/10). Manhattan's cross streets are 18-20 m curb to curb.
  secondary: 18,
  tertiary: 9,
  motorway_link: 11,
  trunk_link: 10,
  primary_link: 9,
  secondary_link: 8,
  service: 6.2,
  unclassified: 7.5,
  residential: 6.5,
  bus_guideway: 7.5,
};

/**
 * Shared 2.5D Urban / Rail / Express-Bus Terminal Map Renderer.
 * Reuses DioramaCamera (applyGroundTransform, upVector, depthOf, worldToScreen)
 * and shared geometry helpers so urban scenes match the exact house-camera craft
 * of Busan harbors without touching HarborMapLayer.
 */
export class UrbanMapLayer {
  private readonly domain: "rail" | "transit";
  private readonly water: ProjectedPoly[];
  /** Land/pier outlines and railways, kept only so the yard generator can clear them. */
  /** Scene id and projection, kept for the yard generator. */
  private readonly sceneId: string = "";
  private projection!: LocalProjection;
  /**
   * Baked terrain relief (`terrain.webp`). This layer never drew it, so every harbour scene carried a
   * 350 KB relief image that was downloaded and never shown - the review kept measuring "a flat
   * single-colour ground" on Busan New Port while the file sat right there in the scene.
   */
  private terrainImage: HTMLImageElement | null = null;
  /** Called once the terrain image decodes, so the caller can drop its static bake. */
  onTerrainReady?: () => void;
  private terrainMarginM = 0;
  /** Land rings used to clip the relief, so it never paints over open water. */
  private landClipRings: Pt[][] = [];
  /** Yard light-mast positions, kept so the night pass can pool light around them. */
  private readonly yardMasts: Pt[] = [];
  private readonly landRings: Pt[][] = [];
  private readonly railLines: { pts: Pt[]; half: number }[] = [];
  private readonly parks: ProjectedPoly[];
  private readonly busAprons: ProjectedPoly[];
  private readonly platforms: ProjectedPoly[];
  private readonly roads: ProjectedPoly[];
  private readonly serviceRoads: ProjectedPoly[];
  private readonly bridges: ProjectedPoly[];
  private readonly surfaceTracks: ProjectedPoly[];
  private readonly subwayTracks: ProjectedPoly[];
  private buildings: ExtrudedUrbanBuilding[];
  private readonly signals: ProjectedPoint[];
  private readonly landmarks: ProjectedLandmark[];
  /**
   * Screen rectangles of the landmark labels drawn by the last `drawOverhead`. Vehicle
   * labels are drawn after the buildings and use these so a train chip never lands on a
   * landmark chip.
   */
  private landmarkLabelRects: { x1: number; y1: number; x2: number; y2: number }[] = [];
  private readonly region: RegionStyle;
  private readonly crosswalks: Crosswalk[];
  private readonly busStops: ProjectedPoint[];
  private overTrackCount = 0;
  /**
   * True when the apartment blocks in this scene carry their own OSM block name (Seoul's
   * "101동" and up). The invented hash numbers are then switched off so a real block name is not
   * covered by a made-up number.
   */
  private readonly buildingsCarryBlockNames: boolean;
  /** Roads and road bridges joined into drivable chains for the ambient traffic layer. */
  readonly roadChains: Chain[];
  /** Street-lamp points along the bigger roads, lit at night (baked into the ground pass). */
  private readonly streetLamps: Pt[] = [];
  /** Placement of the baked old-station landmark, in scene metres. */
  private readonly seoul284: { x: number; y: number };
  /** True when this scene carries the outline the baked old-station mesh replaces. */
  private replacesSeoul284 = false;
  /**
   * Seoullo 7017 deck furniture, planned once here (deterministic, see diorama/seoullo.ts).
   * Pots, deck edges and piers are fixed; only the camera lift changes per frame.
   */
  readonly seoullo: { planters: SeoulloPlanter[]; edges: Pt[][]; piers: Pt[]; branchEdges: Pt[][];
    /** Centre lines of the deck itself, as mapped. `edges` are the two offset outlines. */
    lines: Pt[][] };
  /** Per-deck height profile, stair/lift cores and piers (static, see bridge-profile.ts). */
  private bridgeProfiles: BridgeProfile[] = [];
  /** Seoul Station relation rings by role, read off Esri imagery (see seoulStationRoofRoles). */
  private stationRoofRole = new Map<ExtrudedUrbanBuilding, "concourse" | "parking">();
  private seoulloPaths: SeoulloPaths | null = null;
  private seoul284DeckPointCache: Pt | null | undefined = undefined;

  constructor(
    data: UrbanMapData,
    projection: LocalProjection,
    region: RegionStyle = GENERIC_REGION,
    /** Scene terrain overlay; the flat layer reads it from the manifest, this one did not. */
    terrain?: { url?: string; marginM?: number }
  ) {
    this.domain = data.domain;
    this.sceneId = (data as { scene?: string }).scene ?? "";
    this.projection = projection;
    this.region = region;
    const anchor = projection.lonLatToWorld(SEOUL284.anchor.lon, SEOUL284.anchor.lat);
    this.seoul284 = { x: anchor.x, y: anchor.y };
    const toWorld = (pts: [number, number][]): Pt[] =>
      pts.map(([lon, lat]) => {
        const p = projection.lonLatToWorld(lon, lat);
        return [p.x, p.y];
      });

    const projectPolys = (list: readonly (OsmPolygon | UrbanTrackFeature)[] | undefined): ProjectedPoly[] =>
      (list ?? [])
        .filter((item) => item.pts && item.pts.length >= 2)
        .map((item) => ({
          pts: toWorld(item.pts),
          closed: "closed" in item ? Boolean(item.closed) : false,
          kind: item.kind ?? "",
          name: item.name ?? "",
          ref: "ref" in item ? String((item as { ref?: string }).ref ?? "") : "",
          level: "level" in item && typeof item.level === "string" ? item.level : undefined,
          covered: "covered" in item ? Boolean(item.covered) : undefined,
          holes: "holes" in item && item.holes ? item.holes.map((ring) => toWorld(ring)) : undefined,
          lift: "lift" in item && typeof item.lift === "number" ? item.lift : undefined,
          elev: "elev" in item && typeof item.elev === "number" ? item.elev : undefined,
        }));

    this.water = projectPolys(data.layers.water ?? data.layers.waterPolygons ?? []);
    this.parks = projectPolys(data.layers.parks);
    this.landRings = [
      ...projectPolys(data.layers.landPolygons ?? []).map((p) => p.pts),
      ...projectPolys(data.layers.piers ?? []).filter((p) => p.pts.length >= 3).map((p) => p.pts),
    ];
    this.railLines = projectPolys(data.layers.railways ?? []).map((r) => ({ pts: r.pts, half: 6 }));
    this.landClipRings = this.landRings.filter((r) => r.length >= 3);
    this.terrainMarginM = terrain?.marginM ?? 0;
    if (terrain?.url && typeof Image !== "undefined") {
      const img = new Image();
      // No `decoding = "async"`: it lets the browser hand the element back before it has pixels, and
      // `drawImage` on such an element is a no-op. The relief then never appears while every static
      // check passes - that is exactly what happened on the first attempt (image 200, 350 KB, code
      // reached drawImage in a mock, production frame unchanged).
      const markReady = (): void => {
        if (this.terrainImage === img) return;
        this.terrainImage = img;
        this.onTerrainReady?.();
      };
      img.onload = markReady;
      img.onerror = () => {
        // Nothing to draw, but the caller should stop waiting and re-bake once.
        this.onTerrainReady?.();
      };
      img.src = terrain.url;
      // A cached image can finish before the handlers are attached.
      if (img.complete && img.naturalWidth > 0) markReady();
    }
    this.busAprons = projectPolys(data.layers.busAprons);
    this.platforms = projectPolys(data.layers.platforms);
    this.roads = projectPolys(data.layers.roads);
    this.serviceRoads = projectPolys(data.layers.serviceRoads);
    this.bridges = projectPolys(data.layers.bridges);
    const seoulloLines = this.bridges.filter((b) => isSeoulloName(b.name)).map((b) => b.pts);
    seoulloBranchFlags(this.bridges).forEach((flag, i) => {
      if (flag) this.bridges[i].seoulloBranch = true;
    });
    const branchLines = this.bridges.filter((b) => b.seoulloBranch).map((b) => b.pts);
    this.seoullo = {
      planters: planSeoulloPlanters(seoulloLines),
      edges: seoulloLines.flatMap((pts) => [
        offsetPolyline(pts, SEOULLO.widthM / 2),
        offsetPolyline(pts, -SEOULLO.widthM / 2),
      ]),
      piers: planSeoulloPiers(seoulloLines),
      lines: seoulloLines,
      branchEdges: branchLines.flatMap((pts) => [
        offsetPolyline(pts, FOOTBRIDGE_WIDTH_M / 2),
        offsetPolyline(pts, -FOOTBRIDGE_WIDTH_M / 2),
      ]),
    };
    this.surfaceTracks = projectPolys(data.layers.surfaceTracks);
    this.subwayTracks = projectPolys(data.layers.subwayTracks);
    // An underground line runs beneath a street, not down the middle of a block. The mapped ways are
    // survey geometry and cut corners across building footprints, which every review read as "the lines
    // sit on the roof tops, there is no road under them". Each vertex is pulled onto the nearest road
    // segment within 40 m of ground, so the drawn line follows the street it actually runs under.
    // Vertices farther than that keep their position, which preserves the station approach.
    {
      const roadPt = projectPolys(data.layers.roads ?? []);
      const SNAP_M = 40;
      const snapOne = (q: Pt): Pt => {
        let bx = q[0];
        let by = q[1];
        let bd = SNAP_M;
        for (const r of roadPt) {
          for (let i = 1; i < r.pts.length; i++) {
            const a = r.pts[i - 1];
            const b = r.pts[i];
            const dx = b[0] - a[0];
            const dy = b[1] - a[1];
            const den = dx * dx + dy * dy || 1;
            const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / den));
            const cx = a[0] + t * dx;
            const cy = a[1] + t * dy;
            const d = Math.hypot(q[0] - cx, q[1] - cy);
            if (d < bd) {
              bd = d;
              bx = cx;
              by = cy;
            }
          }
        }
        return [bx, by];
      };
      const wb = projection.worldBounds;
      const isInside = (q: Pt): boolean =>
        q[0] >= wb.minX && q[0] <= wb.maxX && q[1] >= wb.minY && q[1] <= wb.maxY;
      // Snap, then tidy: drop vertices outside the scene (166 of 1229 sat outside the bbox and drew the
      // orange line out past the last block into empty ground), and drop a vertex that does not move the
      // line more than 1.5 m sideways. On a 40 m snap grid the survey geometry produced a point every few
      // metres, and the alternating offsets made neighbouring runs cross each other -- the "two strands
      // snake and cross each other several times inside the Park Ave street gap" reading.
      for (const tr of this.subwayTracks) {
        const snapped = tr.pts.map(snapOne).filter(isInside);
        const tidy: Pt[] = [];
        for (const q of snapped) {
          const prev = tidy[tidy.length - 1];
          const before = tidy[tidy.length - 2];
          if (!prev) {
            tidy.push(q);
            continue;
          }
          if (before) {
            const ax = prev[0] - before[0];
            const ay = prev[1] - before[1];
            const bx = q[0] - prev[0];
            const by = q[1] - prev[1];
            const cross = Math.abs(ax * by - ay * bx);
            const len = Math.hypot(ax, ay) || 1;
            if (cross / len < 1.5 && ax * bx + ay * by > 0) continue;
          }
          tidy.push(q);
        }
        (tr as { pts: Pt[] }).pts = tidy;
      }
      // A way reduced to fewer than two points draws nothing.
      const drawable = this.subwayTracks.filter((t) => t.pts.length >= 2);
      this.subwayTracks.length = 0;
      this.subwayTracks.push(...drawable);
      // A station approach is mapped as one OSM way per platform track: Grand Central Terminal alone is
      // 213 two- and three-point stubs, and after snapping they still fan into a crisscross lattice
      // ("the blue tangle north of the terminal looks like a rendering bug"). Merge only the largest
      // groups (the station halls, which are the tangle) and cap how many tracks one corridor may take,
      // so the layer keeps its per-line detail everywhere else.
      const groups = new Map<string, ProjectedPoly[]>();
      for (const tr of this.subwayTracks) {
        if (!tr.name || tr.pts.length < 2) continue;
        const list = groups.get(tr.name);
        if (list) list.push(tr);
        else groups.set(tr.name, [tr]);
      }
      const drop = new Set<ProjectedPoly>();
      for (const [, list] of groups) {
        if (list.length <= 8) continue;
        // Keep the longest as the corridor, chain in neighbours up to 24 points, drop the rest.
        const sorted = [...list].sort((a, b) => b.pts.length - a.pts.length);
        const keep = sorted[0];
        const path = [...keep.pts];
        for (const extra of sorted.slice(1)) {
          if (path.length + extra.pts.length > 24) break;
          path.push(...extra.pts);
          drop.add(extra);
        }
        (keep as { pts: Pt[] }).pts = path;
      }
      if (drop.size > 0) {
        const survivors = this.subwayTracks.filter((t) => !drop.has(t));
        this.subwayTracks.length = 0;
        this.subwayTracks.push(...survivors);
      }
      // An underground line never runs over open water. Zurich's S-Bahn is drawn from its mapped ways,
      // and the survey geometry crosses the Limmat and the Sihl on the surface: "a vertical spur cuts
      // straight across the Sihl", and a bundle of lines leaves the station and fans out over the open
      // Limmat instead of using the bridges.
      //
      // Trimming vertices is not enough here: most of this layer is 2- and 3-point OSM stubs (Zurich has
      // 33 ways touching water, 26 of them 2-4 points), so dropping one vertex deletes the way and its
      // neighbours still join across the gap. Instead each way is clipped at the bank: a run of points
      // over water with no bridge under it is removed, and the land-side end is pulled back to the
      // shoreline so the line stops at the bank. A bridge keeps its crossing.
      if (this.water.length > 0) {
        const bridged = projectPolys(data.layers.bridges ?? []).filter((b) =>
          b.pts.some((q) => this.water.some((w) => pointInPolygon(q[0], q[1], w.pts)))
        );
        // 55 m: a bridge way often stops at the bank instead of spanning the channel.
        const onBridge = (q: Pt): boolean =>
          bridged.some((b) => b.pts.some((r) => Math.hypot(r[0] - q[0], r[1] - q[1]) < 55));
        const wet = (q: Pt): boolean =>
          this.water.some((w) => pointInPolygon(q[0], q[1], w.pts));
        const bad = (q: Pt): boolean => wet(q) && !onBridge(q);
        // Walk from an over-water point back to the last land point, then take one more step toward
        // the water for a clean bank contact.
        const toBank = (a: Pt, b: Pt): Pt => {
          for (let t = 0.9; t > 0; t -= 0.1) {
            const q: Pt = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
            if (!bad(q)) return q;
          }
          return a;
        };
        const kept: ProjectedPoly[] = [];
        for (const tr of this.subwayTracks) {
          let run: Pt[] = [];
          let lastLand: Pt | null = null;
          for (const q of tr.pts) {
            if (bad(q)) {
              if (run.length >= 2) {
                if (lastLand) run[run.length - 1] = toBank(run[run.length - 2] ?? lastLand, q);
                kept.push({ ...tr, pts: run });
              }
              run = [];
              continue;
            }
            run.push(q);
            lastLand = q;
          }
          if (run.length >= 2) kept.push({ ...tr, pts: run });
        }
        this.subwayTracks.length = 0;
        this.subwayTracks.push(...kept);
      }
    }

    const meshes = landmarkMeshesFor(data.scene);
    const toPt = (ll: { lon: number; lat: number }): Pt => {
      const p = projection.lonLatToWorld(ll.lon, ll.lat);
      return [p.x, p.y];
    };
    this.buildings = (data.layers.buildings ?? [])
      .filter((b) => b.pts && b.pts.length >= 4)
      .map((b) => {
        const ring = openRing(toWorld(b.pts));
        if (signedArea(ring) < 0) ring.reverse();
        const area = Math.abs(signedArea(ring));
        const [cx, cy] = centroid(ring);
        const mesh = meshes.find((m) => m.matches(b));
        const replaced = Boolean(mesh);
        const h = mesh
          ? mesh.height
          : estimateBuildingHeight(
              { height: b.height, levels: b.levels, kind: b.kind },
              area,
              cx,
              cy
            );
        const kind = (b.kind ?? "yes").toLowerCase();
        const isLandmark =
          kind === "train_station" ||
          kind === "transportation" ||
          kind === "terminal" ||
          area > 6500 ||
          Boolean(mesh);
        return {
          pts: ring,
          cx,
          cy,
          height: h,
          kind,
          seed: hash01(cx, cy),
          isLandmark,
          area,
          name: b.name ?? "",
          nameKo: b.nameKo ?? "",
          levels: b.levels,
          surveyed: Boolean((b.height && b.height > 1) || (b.levels && b.levels > 0)),
          replaced,
          mesh,
          meshAt: mesh ? toPt(mesh.anchor) : undefined,
          part: Boolean(b.part),
          canopy: Boolean(b.canopy),
          shellOfParts: Boolean(b.shellOfParts),
          holes: b.holes ? b.holes.map((ring) => openRing(toWorld(ring))) : undefined,
          hallRoof: b.hallRoof
            ? { ridge: [toWorld([b.hallRoof.ridge[0]])[0], toWorld([b.hallRoof.ridge[1]])[0]], width: b.hallRoof.width }
            : undefined,
          busDeck: Boolean(b.busDeck),
        };
      });
    // Container yards. The generator and every drawing routine lived only in `map-layer.ts`, so a
    // harbour scene rendered its terminal as bare concrete and the review kept reporting "uniform
    // striped bars with no gaps between stacks, no straddle carriers and no yard cranes". The blocks
    // are added to `buildings` so they ride the existing block pass: no new draw path, no per-frame
    // cost, and the static-layer cache is untouched.

    this.replacesSeoul284 = this.buildings.some((b) => b.mesh === SEOUL284_MESH);
    this.hideInsideReplaced();
    // A block number painted by hand on a slab whose real OSM name is already "101동" is noise.
    // When the scene carries several named apartment blocks, the invented numbers stay off.
    this.buildingsCarryBlockNames =
      this.buildings.filter((b) => /^\d+동$/.test((b.name ?? "").trim())).length >= 3;
    // `building:part` volumes draw with their parent building, not as free-standing blocks:
    // a part caps its shell so a setback or crown is not covered by a neighbouring wall.
    // Parts keep their own height; nothing is added to the parent height.
    this.dropInteriorSlivers();
    this.attachBuildingParts();

    if (this.domain === "rail") {
      const flags = overTrackBuildings(
        this.buildings.map((b) => b.pts),
        [...this.surfaceTracks, ...this.platforms].map((t) => t.pts)
      );
      // A baked landmark is a solid building: it covers what stands inside it in the block pass.
      this.buildings.forEach((b, i) => (b.overTrack = flags[i] && !b.mesh && !b.hiddenBy));
      this.overTrackCount = flags.filter(Boolean).length;
    }

    this.stationRoofRole = seoulStationRoofRoles(this.buildings);

    this.bridgeProfiles = planBridgeProfiles(
      this.bridges.map((b) => ({
        pts: b.pts,
        foot: b.kind === "pedestrian" || b.kind === "footway",
        height: bridgeDeckHeight(b),
        // The Seoullo main deck has its own surveyed piers; station passages sit under the roof.
        skip: isSeoulloName(b.name) || this.isStationPassage(b),
      }))
    );

    this.signals = (data.layers.signals ?? []).map((s) => {
      const p = projection.lonLatToWorld(s.pt[0], s.pt[1]);
      return { x: p.x, y: p.y, kind: s.kind ?? "signal", name: s.name ?? "" };
    });

    this.busStops = (data.layers.busStops ?? []).map((s) => {
      const p = projection.lonLatToWorld(s.pt[0], s.pt[1]);
      return { x: p.x, y: p.y, kind: "bus_stop", name: s.name ?? "" };
    });

    const driveKinds = new Set(["motorway", "trunk", "primary", "secondary"]);
    this.roadChains = stitchPolylines([
      ...this.roads
        .filter((r) => driveKinds.has(r.kind))
        .map((r) => ({ pts: r.pts, kind: r.kind, elevated: false })),
      ...this.bridges
        .filter((b) => driveKinds.has(b.kind))
        .map((b) => ({
          pts: b.pts,
          kind: b.kind,
          // Same `undefined` trap as the ground pass: `b.lift !== 0` is true for a bridge with no
          // deck height, so every vehicle on it was drawn in the raised "deck" pass, after the
          // blocks. The Park Avenue viaduct has no lift, so its bus was drawn on top of the MetLife
          // tower (GCT review). A bridge without a lift is at grade.
          elevated: (b.lift ?? 0) > 0,
        })),
    ]).map((line) => buildChain(line, line.kind === "primary" ? 10 : 8));
    this.appendYards();

    // Night streets. The review measured "no streetlights or car headlights" and the whole night frame
    // at 0.13 % lit pixels; harbour scenes render through this layer and it had no lamps at all.
    for (const chain of this.roadChains) {
      if (chain.kind === "secondary") continue;
      // Walk by DISTANCE and interpolate, not vertex by vertex: a stitched chain has vertices 8-10 m
      // apart with long straight runs, so stepping vertices gave 123 lamps where the 55 m spacing asks
      // for roughly 1,900 - and 123 dots on a 103 km road network changed nothing at night.
      const total = chain.cum[chain.cum.length - 1] ?? 0;
      let flip = false;
      for (let d = 30; d < total; d += 55) {
        let v = 1;
        while (v < chain.cum.length && chain.cum[v] < d) v += 1;
        if (v >= chain.pts.length) break;
        const a = chain.pts[v - 1];
        const b = chain.pts[v];
        const segLen = (chain.cum[v] ?? 0) - (chain.cum[v - 1] ?? 0);
        const t = segLen > 0 ? (d - chain.cum[v - 1]) / segLen : 0;
        const x = a[0] + (b[0] - a[0]) * t;
        const y = a[1] + (b[1] - a[1]) * t;
        this.streetLamps.push([x + (flip ? 7 : -7), y + (flip ? 7 : -7)]);
        flip = !flip;
      }
    }
    this.crosswalks = region.road.crosswalks
      ? findCrosswalks(this.roads.map((r) => ({ pts: r.pts, width: ROAD_WIDTH_M[r.kind] ?? 12 })))
      : [];

    this.landmarks = (data.landmarks ?? []).map((lm) => {
      const p = projection.lonLatToWorld(lm.lon, lm.lat);
      return { ...lm, x: p.x, y: p.y };
    });

    // Decks vehicles stand on: viaduct tracks (OSM layer >= 1, `elev`) and bus decks.
    const segs: { a: Pt; b: Pt; z: number }[] = [];
    for (const t of this.surfaceTracks) {
      if (!t.elev) continue;
      for (let i = 0; i + 1 < t.pts.length; i++) segs.push({ a: t.pts[i], b: t.pts[i + 1], z: t.elev });
    }
    // Bridges carry their own deck height. Without this every bridge in a scene whose tracks have no
    // `elev` left the index empty, so a train under a viaduct was drawn at grade and its sprite stayed
    // visible on top of the deck: the 2026-12-11 Seoul Station review measured exactly that at
    // (827-845, 308-322) while `elevation.empty` was true and all 34 bridges had lift=None.
    for (const b of this.bridges) {
      const z = b.lift ?? 0;
      if (z <= 0) continue;
      for (let i = 0; i + 1 < b.pts.length; i++) segs.push({ a: b.pts[i], b: b.pts[i + 1], z });
    }
    // The Seoullo deck is a walkway 16 m over the tracks, and a train passing under it must be lifted
    // onto nothing - it has to stay at grade and be covered by the deck. Without a segment here
    // `vehicleLift` returned 0 under the whole deck and the surface pass then painted the train again
    // AFTER `drawOverhead`, so it rode over the walkway: the 2026-12-12 re-review measured "a train
    // drawn over the Seoullo elevated walkway deck where it should pass underneath (835-878, 283-318)".
    // The deck's own name is the marker, so no new data is needed.

    const decks: { pts: Pt[]; z: number; minX: number; maxX: number; minY: number; maxY: number }[] = this.buildings
      .filter((b) => b.busDeck)
      .map((b) => {
        const xs = b.pts.map((p) => p[0]);
        const ys = b.pts.map((p) => p[1]);
        return { pts: b.pts, z: b.height, minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
      });
    // The Seoullo deck is a walkway 16 m over the tracks. Without it in the index `vehicleLift`
    // returned 0 under the whole deck, and because the surface pass paints trains AFTER
    // `drawOverhead` the train rode over the walkway: the 2026-12-12 re-review measured "a train drawn
    // over the Seoullo elevated walkway deck where it should pass underneath (835-878, 283-318)".
    // `this.seoullo.edges` is the pair of offset deck edges, so the deck body between them is the
    // polygon a train is either under or beside - exact, no radius guesswork.
    // `this.seoullo.edges` holds one PAIR of offset edges per deck line (three lines here, so six
    // edges). Taking only the first pair covered the westernmost link, and the flagged train runs
    // under the main deck - the fourth pair, screen x 649..1143.
    // Lift from the deck CENTRE lines. The first attempt used the two offset `edges` and covered only
    // part of the walkway: a train under the middle of the deck (screen 855,300) still reported
    // lift 0 while a point on one side (900,340) reported 16, so the offset chain and the centre line
    // do not line up. The mapper's own line is what a train passes under, and the index's 7 m reach
    // then covers the deck width around it.
    // Deck body first: a polygon hit is exact. `at()` checks decks before segments, so a point on the
    // walkway returns 16 even where a 6 m platform track passes closer to it.
    for (let pair = 0; pair + 1 < this.seoullo.edges.length; pair += 2) {
      const e0 = this.seoullo.edges[pair];
      const e1 = this.seoullo.edges[pair + 1];
      const n = Math.min(e0.length, e1.length);
      for (let i = 0; i + 1 < n; i++) {
        // Grow each quad 8 m outward from its own centroid: the mapper's offset edges are the
        // walkway outline, and a train on the outer lanes sits just outside them (2026-12-12
        // re-review, screen 855,300 still read lift 0 with the bare quads).
        const raw: Pt[] = [e0[i], e0[i + 1], e1[i + 1], e1[i]];
        const cx = raw.reduce((a, p) => a + p[0], 0) / 4;
        const cy = raw.reduce((a, p) => a + p[1], 0) / 4;
        const quad: Pt[] = raw.map(([px, py]) => {
          const dx = px - cx, dy = py - cy, d = Math.hypot(dx, dy) || 1;
          return [px + (dx / d) * 8, py + (dy / d) * 8] as Pt;
        });
        const xs = quad.map((p) => p[0]);
        const ys = quad.map((p) => p[1]);
        decks.push({
          pts: quad,
          z: SEOULLO.deckHeightM,
          minX: Math.min(...xs), maxX: Math.max(...xs),
          minY: Math.min(...ys), maxY: Math.max(...ys),
        });
      }
    }
    // Then the centre lines again as segments. A segment also marks the 7 m band beside it, which is
    // what catches a train whose cars sit just off the mapped outline.
    for (const line of this.seoullo.lines) {
      for (let i = 0; i + 1 < line.length; i++) {
        segs.push({ a: line[i], b: line[i + 1], z: SEOULLO.deckHeightM });
      }
    }
    // The screen still showed a train over the walkway at (855,300) after the quads and segments
    // above: the west branch runs up-screen of its own offset outline, so no point there was inside a
    // quad or within reach of a segment (lift grid at y=301 read all zero, y=317 only its first cell).
    // Cover the deck band by walking each centre line and dropping a quad of half-width
    // deckHalfWidthM either side, which follows the same path the walkway is drawn along.
    for (const line of this.seoullo.lines) {
      for (let i = 0; i + 1 < line.length; i++) {
        const [ax, ay] = line[i];
        const [bx, by] = line[i + 1];
        const dx = bx - ax, dy = by - ay;
        const len = Math.hypot(dx, dy) || 1;
        const nx = (-dy / len) * SEOULLO.widthM / 2;
        const ny = (dx / len) * SEOULLO.widthM / 2;
        const quad: Pt[] = [[ax + nx, ay + ny], [bx + nx, by + ny], [bx - nx, by - ny], [ax - nx, ay - ny]];
        const xs = quad.map((p) => p[0]);
        const ys = quad.map((p) => p[1]);
        decks.push({
          pts: quad,
          z: SEOULLO.deckHeightM,
          minX: Math.min(...xs), maxX: Math.max(...xs),
          minY: Math.min(...ys), maxY: Math.max(...ys),
        });
      }
    }
    this.elevation = new ElevationIndex(segs, decks);
    // Low buildings under a viaduct (Tokyo's First Avenue arcade under the Shinkansen) would be
    // painted over the lifted deck by the block pass: mark them so they are not extruded.
    if (segs.length > 0) {
      for (const b of this.buildings) {
        if (b.height >= 12 || b.part || b.mesh || b.hiddenBy) continue;
        let under = 0;
        for (const sg of segs) {
          const mx = (sg.a[0] + sg.b[0]) / 2;
          const my = (sg.a[1] + sg.b[1]) / 2;
          if (Math.abs(mx - b.cx) > Math.sqrt(b.area) + 20 || Math.abs(my - b.cy) > Math.sqrt(b.area) + 20) continue;
          if (pointInPolygon(mx, my, b.pts) && ++under >= 3) break;
        }
        if (under >= 3) b.underViaduct = true;
      }
    }
  }

  private readonly elevation: ElevationIndex;

  /**
   * Height in metres of the deck a vehicle at this ground point stands on: a viaduct track or a bus
   * deck. 0 at street level. Static grid lookup, cheap enough per car segment per frame.
   */
  /**
   * Container yards from `MARITIME_YARDS` (src/scenes/maritime-yards.ts). Generated once at load and
   * appended to `buildings` so they ride the existing block pass: the generator (`generateYardPart`)
   * already carries surveyed crop coordinates, bearings, block lengths and fill ratios for this port.
   */
  private appendYards(): void {
    const def = (MARITIME_YARDS as Record<string, (typeof MARITIME_YARDS)[keyof typeof MARITIME_YARDS]>)[this.sceneId];
    if (!def) return;
    const env: YardEnv = {
      water: this.water.map((w) => ({ ring: w.pts, holes: w.holes })),
      land: this.landRings,
      buildings: this.buildings.filter((b) => b.pts.length >= 3).map((b) => b.pts),
      lines: [
        ...this.roadChains.map((c) => ({ pts: c.pts, half: 12 })),
        ...this.railLines,
      ],
    };
    const now = (): number => (typeof performance !== "undefined" ? performance.now() : Date.now());
    for (const part of def.parts) {
      const rings = yardPartRings(part).map((ring) =>
        ring.map(([lon, lat]) => {
          const w = this.projection.lonLatToWorld(lon, lat);
          return [w.x, w.y] as Pt;
        }),
      );
      let res;
      try {
        res = generateYardPart(
          {
            key: `${this.sceneId}/${part.key}`,
            rings,
            layout: part.layout,
            bearingDeg: part.bearing === "quay" ? null : part.bearing,
            fallbackDeg: part.fallbackDeg,
            snapDeg: part.snapDeg,
            spec: part.spec,
            mix: yardPartMix(def, part),
          },
          env,
          now,
        );
      } catch {
        continue;
      }
      // Yard gantries (RTG/ASC frames) as thin leg pairs rather than boxes: the generator returns them
      // with a span, wheelbase and height, and without them the yard is bare stacks - the review
      // measured "no straddle carriers and no yard cranes" when only `res.blocks` was ported.
      for (const g of res.gantries) {
        const vx = -g.uy;
        const vy = g.ux;
        const at = (u: number, w: number): Pt => [g.x + g.ux * u + vx * w, g.y + g.uy * u + vy * w];
        // A gantry's `base` is the wheelbase ALONG the block (about 6 m), so a footprint of base x span
        // comes out 1.8 px wide at the fit zoom (0.139) and 460 of them were invisible: measured on the
        // layer, the first gantry's screen footprint was 1.8 px. A machine reads because of its span
        // (23.5 m for an RTG), so the footprint is a span-wide, span-deep square with a leg-width notch
        // - wide enough to be seen, still an open frame rather than a solid block.
        // At the fit zoom (0.139 px/m) a real 23.5 m span is only 3.3 px, so even a span-sized footprint
        // reads as a smudge. Yard machines are the subject of these blocks, so the footprint is grown to
        // a 9 px floor - the same reasoning that keeps a train body at least 7 px tall.
        const halfSpan = Math.max(g.span / 2, 62);
        const legW = Math.max(1.6, g.span * 0.16);
        const ring: Pt[] = [
          at(-halfSpan, -halfSpan),
          at(halfSpan, -halfSpan),
          at(halfSpan, -halfSpan + legW),
          at(-halfSpan + legW, -halfSpan + legW),
          at(-halfSpan + legW, halfSpan - legW),
          at(halfSpan, halfSpan - legW),
          at(halfSpan, halfSpan),
          at(-halfSpan, halfSpan),
        ];
        if (signedArea(ring) < 0) ring.reverse();
        this.buildings.push({
          pts: ring,
          cx: g.x,
          cy: g.y,
          height: g.h,
          kind: "yardGantry",
          seed: hash01(g.x, g.y),
          isLandmark: false,
          area: g.base * g.span,
          name: "",
          nameKo: "",
          surveyed: true,
          replaced: false,
        });
      }
      for (const m of res.masts) {
        this.yardMasts.push([m[0], m[1]]);
        const r = 2.2;
        const ring: Pt[] = [
          [m[0] - r, m[1] - r],
          [m[0] + r, m[1] - r],
          [m[0] + r, m[1] + r],
          [m[0] - r, m[1] + r],
        ];
        this.buildings.push({
          pts: ring,
          cx: m[0],
          cy: m[1],
          height: 28,
          kind: "yardMast",
          seed: hash01(m[0], m[1]),
          isLandmark: false,
          area: 4 * r * r,
          name: "",
          nameKo: "",
          surveyed: true,
          replaced: false,
        });
      }

      for (const b of res.blocks) {
        const pts = signedArea(b.ring) < 0 ? [...b.ring].reverse() : b.ring;
        this.buildings.push({
          pts,
          cx: b.cx,
          cy: b.cy,
          height: b.tiers * 2.9,
          kind: "yard",
          seed: hash01(b.cx, b.cy),
          isLandmark: false,
          area: b.area,
          name: "",
          nameKo: "",
          surveyed: true,
          replaced: false,
        });
      }
    }
  }

  /** True when a footprint covers mapped bus apron - a terminal shed, not a rail platform canopy. */
  private overBusApron(b: { pts: Pt[] }): boolean {
    if (this.busAprons.length === 0) return false;
    const [x0, y0, x1, y1] = bboxOf(b.pts);
    return this.busAprons.some((a) => {
      const [ax0, ay0, ax1, ay1] = bboxOf(a.pts);
      return ax0 < x1 && ax1 > x0 && ay0 < y1 && ay1 > y0;
    });
  }

  vehicleLift(wx: number, wy: number): number {
    return this.elevation.empty ? 0 : this.elevation.at(wx, wy);
  }

  /** True when this scene has raised decks, so surface vehicles need a per-point lift. */
  get hasRaisedDecks(): boolean {
    return !this.elevation.empty;
  }

  /**
   * A baked landmark already carries the setbacks, crowns and halls that OSM maps as separate
   * `building:part` volumes or shops inside the outline. Those volumes are hidden while the mesh is
   * drawn, so they do not poke through it. Decided once from geometry (centre inside the outline).
   */
  private hideInsideReplaced(): void {
    const replaced = this.buildings.filter((b) => b.mesh);
    if (replaced.length === 0) return;
    for (const b of this.buildings) {
      if (b.mesh) continue;
      for (const r of replaced) {
        const reach = Math.sqrt(r.area) * 1.5 + 10;
        if (Math.abs(b.cx - r.cx) > reach || Math.abs(b.cy - r.cy) > reach) continue;
        if (pointInPolygon(b.cx, b.cy, r.pts)) {
          b.hiddenBy = r.mesh;
          break;
        }
      }
    }
  }

  /** True once this landmark's mesh has arrived, so it is drawn instead of the flat extrusion. */
  private meshReady(mesh: UrbanLandmarkMesh | undefined): boolean {
    return Boolean(mesh && sharedModelSprites().library.get(mesh.model));
  }

  /**
   * Attach every `building:part` volume to the smallest shell that contains its centre.
   * A part outside any shell (an OSM error, or a shell dropped because its parts cover it)
   * stays a free-standing building: nothing is dropped for being unparented.
   */
  private attachBuildingParts(): void {
    const parts = this.buildings.filter((b) => b.part);
    if (parts.length === 0) return;
    // A `shellOfParts` outline is not extruded (its parts give the walls, setback and crown), but it is
    // still the parent of those parts. Excluding it here left every part of such a building unowned, so
    // they were drawn as free-standing volumes in depth order and stacked into stripes - the Chrysler
    // Building's 35 parts showing as a black-and-white striped block under the tower (review). The shell
    // keeps no body of its own either way; it only needs to own the parts so they are drawn in one place.
    const shells = this.buildings.filter((b) => !b.part && !b.holes);
    for (const part of parts) {
      let best: ExtrudedUrbanBuilding | null = null;
      for (const shell of shells) {
        if (shell === part) continue;
        if (!pointInPolygon(part.cx, part.cy, shell.pts)) continue;
        // A part cannot be larger than the building it belongs to. Two 300 m Shinjuku platform roofs
        // (`building=roof`, building:part) had their centroid fall inside the 4F bus deck and were
        // attached to it, so they were painted straight after the deck as its "setbacks" - a long
        // translucent box crossing the deck and the rail throat (Shinjuku review). Centroid alone is
        // not ownership; a part bigger than the shell is a neighbour.
        if (part.area > shell.area * 1.05) continue;
        if (!best || shell.area < best.area) best = shell;
      }
      if (best) {
        part.parent = best;
        (best.children ??= []).push(part);
      }
    }
    // A parent shell that owns parts should not paint its own wall where a part stands: the part's
    // volume already covers that ground, and drawing both leaves a ghosted double outline over the
    // block. The block pass fills the parent's footprint with its holes cut out, and `fillPoly` already
    // supports holes, so each owned part's ring becomes a hole in its parent.
    //
    // Only parts whose ring lies wholly inside the parent are cut: a part that sticks out past the
    // shell must keep the shell there, or the building would lose a wall.
    for (const part of parts) {
      const parent = part.parent;
      if (!parent) continue;
      const inside = part.pts.every((q) => pointInPolygon(q[0], q[1], parent.pts));
      if (!inside) continue;
      (parent.holes ??= []).push(part.pts);
    }
  }

  /**
   * Drop plain buildings that are only an interior sliver of a larger one. OSM often maps a block as
   * one outline plus several outlines for its wings and courtyards; they are not `building:part`, so
   * nothing attached them, and each one extrudes on its own. Zurich's main station had a red-roofed
   * box poking through the east end of the station glass block for exactly this reason ("a building
   * overlaps the north glass block", Zurich review), and the same pattern made 34 footprints in that
   * scene stick out of a neighbour. A building whose centre lies inside a bigger one and whose area is
   * under 40 % of it is a sliver of that block, not a separate address.
   */
  private dropInteriorSlivers(): void {
    const solid = this.buildings.filter((b) => !b.part && !b.canopy && b.pts.length >= 4);
    if (solid.length < 2) return;
    const order = [...solid].sort((a, b) => b.area - a.area);
    const drop = new Set<ExtrudedUrbanBuilding>();
    for (let i = 0; i < order.length; i++) {
      const b = order[i];
      if (b.area > 40000) continue;
      for (let j = 0; j < i; j++) {
        const big = order[j];
        if (big.area <= b.area * 2.5) continue;
        if (drop.has(big)) continue;
        if (!pointInPolygon(b.cx, b.cy, big.pts)) continue;
        drop.add(b);
        break;
      }
    }
    if (drop.size === 0) return;
    this.buildings = this.buildings.filter((b) => !drop.has(b));
  }

  /** True when some building spans the tracks and needs the separate roof pass. */
  get hasOverTrackRoofs(): boolean {
    return this.overTrackCount > 0;
  }

  /**
   * True when a glazed shed covers the platforms, whether that shed is a mapped over-track roof or a
   * baked landmark hall (`hallRoof`). `hasOverTrackRoofs` must stay tied to `overTrackCount` because
   * it also gates whether the roof layer is painted at all - widening it made Zurich draw a large flat
   * grey roof over the station ("the shed is now a large, flat grey surface that takes up the middle of
   * the frame and hides all the platform detail"). This is only for deciding whether the trains need a
   * second pass on top of that roof.
   */
  get sheltersPlatforms(): boolean {
    // Only a GLAZED shed justifies drawing a train again over its roof. Every `overTrack` building
    // also flipped this on, so Seoul Station - whose main hall is an opaque 21.8 m block with the
    // tracks running into it - re-painted every surface train on top of that block. The 2026-12-12
    // re-review measured exactly that: "red train overlapping the grey station roof edge
    // (807-830, 503-553)". `hallRoof` is the glazed-hall marker, so it decides on its own.
    return this.buildings.some((b) => b.hallRoof);
  }

  /** Backdrop fill before the static baked layer. */
  drawBackdrop(ctx: CanvasRenderingContext2D, camera: DioramaCamera, palette: ResolvedMapPalette): void {
    ctx.fillStyle = palette.land;
    ctx.fillRect(0, 0, camera.viewportW, camera.viewportH);
  }

  /** Static baked ground + rail/road network + 2.5D extruded city skyline. */
  drawStatic(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    cast?: ShadowCast,
    /** "ground": flat map plus shadows. "blocks": buildings beside the tracks, drawn over ground vehicles.
     * "roofs": over-track concourses only, drawn after trains, canopies and signals. */
    part: "all" | "ground" | "blocks" | "roofs" = "all"
  ): void {
    ctx.save();
    if (part !== "blocks" && part !== "roofs") {
      ctx.fillStyle = palette.land;
      ctx.fillRect(0, 0, camera.viewportW, camera.viewportH);
    }

    camera.applyGroundTransform(ctx);
    const invZ = 1 / Math.max(0.08, camera.zoom);
    // The ground belongs to the "all" and "ground" passes only. The "roofs" layer is composited over
    // the surface trains, so repainting tracks and roads there would hide every train under it.
    if (part === "all" || part === "ground") {

    // 1. Rivers, canals and lakes, under every other ground feature. Without this the Limmat
    // and the Han read as land and their bridges float on dry ground.
    if (this.water.length > 0) {
      ctx.fillStyle = palette.seaShallow;
      ctx.strokeStyle = shade(palette.seaShallow, 0.82);
      ctx.lineWidth = Math.max(1, invZ);
      for (const w of this.water) {
        if (w.pts.length < 3) continue;
        // Canal areas come from multipolygon relations: their islands are cut out.
        this.fillPoly(ctx, w.pts, w.holes);
        ctx.stroke();
      }
    }

    // 1b. Baked terrain relief, clipped to the land. The flat layer has always drawn this; this layer
    // never did, so a harbour scene downloaded its `terrain.webp` (350 KB for Busan New Port) and threw
    // it away - which is why every review measured "a flat single-colour ground" while the relief file
    // was sitting in the scene folder. The overlay is never stretched, and at night it only darkens.
    if (this.terrainImage) {
      if (this.landClipRings.length > 0) {
        ctx.save();
        ctx.beginPath();
        for (const ring of this.landClipRings) this.tracePoly(ctx, ring, true);
        ctx.clip();
      }
      const wb = this.projection.worldBounds;
      const mx = wb.width * 0.06 + this.terrainMarginM;
      const my = wb.height * 0.06 + this.terrainMarginM;
      ctx.imageSmoothingEnabled = true;
      if (palette.night > 0.5) {
        ctx.globalCompositeOperation = "multiply";
        ctx.globalAlpha = 0.85;
      }
      ctx.drawImage(this.terrainImage, wb.minX - mx, wb.minY - my, wb.width + 2 * mx, wb.height + 2 * my);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      if (this.landClipRings.length > 0) ctx.restore();
    }

    // 1c. Yard floodlight pools at night. The masts were stood up but never lit, so a night frame
    // measured only 0.19 % lit pixels: the blocks were there and dark. A terminal at night is lit
    // across its apron, so each mast gets a wide, soft pool rather than a point.
    if (palette.night > 0.3 && this.yardMasts.length > 0 && camera.zoom >= 0.05) {
      const r = Math.max(40, 26 / Math.max(0.02, camera.zoom));
      for (const m of this.yardMasts) {
        const g = ctx.createRadialGradient(m[0], m[1], 2, m[0], m[1], r);
        g.addColorStop(0, `rgba(255, 232, 175, ${0.62 * palette.night})`);
        g.addColorStop(0.35, `rgba(255, 222, 150, ${0.34 * palette.night})`);
        g.addColorStop(0.7, `rgba(255, 216, 140, ${0.14 * palette.night})`);
        g.addColorStop(1, "rgba(255, 214, 150, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(m[0], m[1], r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 2. Parks & green spaces
    ctx.fillStyle = palette.park;
    ctx.strokeStyle = shade(palette.park, 0.85);
    ctx.lineWidth = Math.max(1, invZ);
    for (const p of this.parks) {
      this.tracePoly(ctx, p.pts, true);
      ctx.fill();
      ctx.stroke();
    }

    // 2b. Street lamps, night only: a warm pool plus a bright bulb, the same treatment `map-layer.ts`
    // gives a flat scene. Harbour scenes render through THIS layer, which had no lamps, so the night
    // frame measured 0.13 % lit pixels. The flat layer also gates on `camera.zoom > 0.25`; a wide
    // harbour fits near 0.11, so that gate is lowered here or the lamps never draw.
    if (palette.night > 0.3 && camera.zoom > 0.05 && this.streetLamps.length > 0) {
      const hs = Math.max(1.6, 3.9 * camera.lift * camera.zoom);
      const lampUp = 8 * hs;
      const up = camera.upVector();
      const bulbs: Pt[] = [];
      for (const lamp of this.streetLamps) {
        const c = camera.worldToScreen(lamp[0], lamp[1]);
        if (c.sx < -40 || c.sx > camera.viewportW + 40 || c.sy < -40 || c.sy > camera.viewportH + 40) continue;
        const g = ctx.createRadialGradient(lamp[0], lamp[1], 1, lamp[0], lamp[1], 17);
        g.addColorStop(0, `rgba(255, 214, 150, ${0.34 * palette.night})`);
        g.addColorStop(1, "rgba(255, 214, 150, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(lamp[0], lamp[1], 17, 0, Math.PI * 2);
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

    // 3. Bus terminal aprons / staging yards (concrete deck with lane guidelines)
    for (const a of this.busAprons) {
      this.tracePoly(ctx, a.pts, true);
      ctx.fillStyle = palette.portYard;
      ctx.fill();
      ctx.strokeStyle = palette.landStroke;
      ctx.lineWidth = Math.max(1.2, invZ * 1.1);
      ctx.stroke();
    }

    // 4. Underground subway x-ray layer: drawn by `drawSubwayGhost` immediately before the block pass,
    // so blocks and baked landmarks cover the spans under them while the open spans read at a weight
    // that shows the network. It used to be painted here in the ground bake as well, which produced a
    // duplicate copy that showed on the towers (#209).

    // 5. Service roads / bus terminal ramps & arterial roads
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // Service roads (bus bays & terminal loops)
    for (const r of layerOff("s5") ? [] : this.serviceRoads) {
      const w = ROAD_WIDTH_M[r.kind] ?? 6.2;
      this.tracePoly(ctx, r.pts, false);
      ctx.strokeStyle = palette.roadCasing;
      ctx.lineWidth = w + 1.8;
      ctx.stroke();
      ctx.strokeStyle =
        this.domain === "transit"
          ? shade(palette.roadMinor, palette.night > 0.45 ? 1.18 : 0.96)
          : palette.roadMinor;
      ctx.lineWidth = w;
      ctx.stroke();
    }

    // Major roads (casing -> asphalt -> subtle center stripe)
    for (const r of this.roads) {
      const w = ROAD_WIDTH_M[r.kind] ?? 12;
      this.tracePoly(ctx, r.pts, false);
      ctx.strokeStyle = palette.roadCasing;
      ctx.lineWidth = w + 2.4;
      ctx.stroke();
      ctx.strokeStyle = w >= 15 ? palette.roadMajor : palette.roadMinor;
      ctx.lineWidth = w;
      ctx.stroke();

      if (w >= 14) {
        ctx.save();
        ctx.setLineDash([10, 10]);
        ctx.strokeStyle =
          palette.night > 0.45 ? "rgba(255, 224, 150, 0.25)" : "rgba(186, 156, 98, 0.45)";
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();
      }
    }

    // Street-level bridges (roads over a rail cutting or a river at grade): road surface, in the
    // ground pass so decks and buildings drawn later cover them.
    ctx.lineCap = "butt";
    for (const b of layerOff("bridges") ? [] : this.bridges) {
      // `lift` is undefined for a bridge that carries no deck height (every bridge in the GCT scene
      // is like this). `b.lift !== 0` is true for undefined, so those bridges were skipped here AND
      // drawn by the raised-deck pass below, which paints them after the blocks: the Park Avenue
      // viaduct's ramp end showed on top of the MetLife tower's face (GCT review, day x1195-1225
      // y535-570). Only a real deck height (lift > 0) belongs to the raised pass.
      if ((b.lift ?? 0) > 0) continue;
      const foot = b.kind === "footway" || b.kind === "pedestrian" || b.kind === "steps";
      const rw = foot ? FOOTBRIDGE_WIDTH_M : ROAD_WIDTH_M[b.kind] ?? 12;
      this.tracePoly(ctx, b.pts, false);
      ctx.strokeStyle = palette.roadCasing;
      ctx.lineWidth = rw + 1.6;
      ctx.stroke();
      ctx.strokeStyle = foot ? shade(palette.pier, 0.97) : rw >= 15 ? palette.roadMajor : palette.roadMinor;
      ctx.lineWidth = rw;
      ctx.stroke();
    }
    ctx.lineCap = "round";

    // Regional road paint: median bus lanes and zebra crossings
    const busLane = this.region.road.busLane;
    if (busLane && camera.zoom > 0.3) {
      ctx.lineCap = "butt";
      for (const r of layerOff("s5") ? [] : this.roads) {
        if (!busLane.classes.includes(r.kind)) continue;
        this.tracePoly(ctx, r.pts, false);
        ctx.strokeStyle = palette.night > 0.45 ? shade(busLane.paving, 0.5) : busLane.paving;
        ctx.globalAlpha = 0.72;
        ctx.lineWidth = 5.6;
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = busLane.line;
        ctx.lineWidth = 0.45;
        ctx.stroke();
      }
      ctx.lineCap = "round";
    }
    if (this.crosswalks.length > 0 && camera.zoom > 0.5) {
      drawCrosswalks(ctx, this.crosswalks, palette.night > 0.45 ? 0.5 : 0.9, (x, y) => {
        const p = camera.worldToScreen(x, y);
        return p.sx > -30 && p.sx < camera.viewportW + 30 && p.sy > -30 && p.sy < camera.viewportH + 30;
      });
    }

    // 6. Surface railway ballast + dual steel rails (Seoul Station). Viaduct tracks (Tokyo) are
    // drawn after the ground tracks, lifted onto their brick viaduct.
    const groundTracks = layerOff("s6") ? [] : this.surfaceTracks.filter((t) => !t.elev);
    const raisedTracks = layerOff("s6") ? [] : this.surfaceTracks.filter((t) => t.elev);
    if (groundTracks.length > 0) {
      // Ballast bed
      ctx.strokeStyle = palette.night > 0.45 ? "#263142" : "#BFB5A3";
      ctx.lineWidth = 6.2;
      for (const tr of groundTracks) {
        this.tracePoly(ctx, tr.pts, false);
        ctx.stroke();
      }
      // Ties / sleeper dashed texture
      ctx.save();
      ctx.setLineDash([2.2, 4.2]);
      ctx.strokeStyle = palette.night > 0.45 ? "#39485E" : "#8E8473";
      ctx.lineWidth = 4.4;
      for (const tr of groundTracks) {
        this.tracePoly(ctx, tr.pts, false);
        ctx.stroke();
      }
      ctx.restore();
      // Steel rail spine
      ctx.strokeStyle = palette.night > 0.45 ? "#7C93B0" : "#5F5E5A";
      ctx.lineWidth = 1.6;
      for (const tr of groundTracks) {
        this.tracePoly(ctx, tr.pts, false);
        ctx.stroke();
      }
    }

    if (raisedTracks.length > 0) {
      const up = camera.upVector();
      drawViaducts(ctx, raisedTracks.map((t) => ({ pts: t.pts, elev: t.elev ?? 0 })), up, palette.night);
      for (const tr of raisedTracks) drawLiftedTrack(ctx, tr.pts, up, tr.elev ?? 0, palette.night);
    }

    // 7. Platforms (elevated concrete island with canopy accent)
    const pfUp = camera.upVector();
    for (const pf of layerOff("platforms") ? [] : this.platforms) {
      ctx.save();
      if (pf.elev) ctx.translate(pfUp.ux * pf.elev, pfUp.uy * pf.elev);
      if (pf.closed && pf.pts.length >= 3) {
        this.tracePoly(ctx, pf.pts, true);
        ctx.fillStyle = palette.pier;
        ctx.fill();
        ctx.strokeStyle = palette.night > 0.45 ? "#4C6280" : "#9E9484";
        ctx.lineWidth = 1.4;
        ctx.stroke();
      } else {
        this.tracePoly(ctx, pf.pts, false);
        ctx.strokeStyle = palette.pier;
        ctx.lineWidth = 7;
        ctx.stroke();
      }
      ctx.restore();
    }

    // The Seoullo deck columns stand on the ground, so they are painted here, before the building
    // bodies. They used to be drawn inside `drawOverhead`, which runs after the roof pass: a column
    // then landed on top of any building between it and the camera, and the Seoul Station review read
    // that as "pillars stand on building rooftops / pass through buildings" (x 997-1124). The geometry
    // was never wrong - all 46 pier feet and 340 deck samples are on open ground - only the order.
    if ((part === "all" || part === "ground") && this.seoullo.piers.length > 0) {
      const pierUp = camera.upVector();
      ctx.strokeStyle = shade(palette.bridgeDeck, 0.62);
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (const p of this.seoullo.piers) {
        ctx.moveTo(p[0], p[1]);
        ctx.lineTo(p[0] + pierUp.ux * SEOULLO.deckHeightM, p[1] + pierUp.uy * SEOULLO.deckHeightM);
      }
      ctx.stroke();
    }

    // 8. 2.5D Extruded Buildings (sorted back-to-front by camera depth)
    }
    // Station-floor passages run under the over-track concourse roof (OSM layer 1, level 2, against
    // the concourse's layer 5), so they are baked into the roof layer just before the roofs.
    if (part === "roofs" && !layerOff("passages")) this.drawStationPassages(ctx, camera, palette);
    this.drawExtrudedBuildings(
      ctx,
      camera,
      palette,
      cast,
      part === "ground" ? "shadows" : part === "all" ? "all" : "bodies",
      part === "blocks"
        ? (b) => !b.overTrack && !(layerOff("parts") && b.part)
        : part === "roofs"
          ? (b) => Boolean(b.overTrack)
          : undefined
    );
    if (part === "roofs") this.repaintLandmarksOverRoofs(ctx, camera, palette);
    // Roads again, on top of the blocks. This scene's buildings sit shoulder to shoulder along every
    // avenue (35 % of sampled road vertices were inside a walking-width of a building wall, and pushing
    // them out changed nothing), so the carriageway drawn in the ground pass is covered by the bodies
    // painted after it. Repainting the surface roads here is the only ordering that can show a cross
    // street over those blocks. Ground-only layers (water, parks, shadows) stay in the ground pass.
    // Tall buildings go back on top of the repainted roads. The review of the repaint measured the grid
    // 3 -> 8 ("the grid now reads like Manhattan") but also "painting roads after buildings also covers
    // tall structures: the y 120 street cuts through the Chrysler tower and the MetLife building's base,
    // the Park Ave viaduct loop is drawn over Grand Central". A street only has to lie over the low
    // blocks that border it; anything tall enough to be a skyline landmark must stay visible, so those
    // are redrawn after the road pass.
    if (part === "blocks" && !layerOff("roads")) {
      this.paintSurfaceRoads(ctx, palette);
      // The surface rail comes back with the roads. Before the repaint it sat in the ground pass, so
      // moving the asphalt over the blocks buried it: "the green and blue rail track lines ... are
      // mostly hidden under the roads now, so the rail layer probably needs to be drawn above the
      // roads" (review of #429). Rails are the sharper mark, so they go over the carriageway.
      if (!layerOff("s6")) this.paintGroundTracks(ctx, palette);
      // A landmark is repainted over the road pass whatever its height.
      //
      // Grand Central Terminal is 45.8 m, under TALL_OVER_ROADS_M, so it was left out here and the
      // 42nd Street / Park Avenue pavement was painted over its front. Measured on production
      // (zoom 4.0): the pixel at (900,540) inside the flat tan mass to the right of the arched facade
      // resolves to Grand Central Terminal itself (depth 250, height 45.8) - its own roof drawn over
      // its own front - and the same mass covers ground-level roads, which a roof never could. Two
      // data moves (#507 Graybar, #508 Hyatt) changed that area by 0 and 143 samples, which is what a
      // draw-order fault looks like when you try to fix it by moving footprints.
      this.drawExtrudedBuildings(
        ctx, camera, palette, cast, "bodies",
        (b) => !b.overTrack && (b.height >= TALL_OVER_ROADS_M || b.isLandmark)
      );
    }

    ctx.restore();

    // Apartment block numbers stay upright, so they are drawn in screen space. A scene whose
    // buildings carry real names must not also get invented numbers: Seoul's apartment blocks are
    // named "101동" and up, so a hash number on every slab would collide with the real ones and
    // flood the frame (the pill labels below already carry the block name).
    if (part !== "ground" && camera.zoom >= 0.85 && !this.buildingsCarryBlockNames) {
      for (const b of this.buildings) {
        if (b.canopy || b.name) continue;
        if (part === "blocks" && b.overTrack) continue;
        if (part === "roofs" && !b.overTrack) continue;
        drawApartmentNumber(ctx, camera, this.region, { ring: b.pts, cx: b.cx, cy: b.cy, area: b.area, h: b.height, kind: b.kind }, b.height, palette.night);
      }
    }
  }

  /** Dynamic signals & animated terminal indicators drawn per frame. */
  drawProps(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    nowSec: number
  ): void {
    if (layerOff("props")) return;
    // Platform canopies float above the trains (translucent so stopped trains stay visible).
    // Only numbered surface platforms get one; underground platforms live in the levels view.
    const numbered = (pf: ProjectedPoly): boolean => /^\d/.test(pf.ref ?? "") || /^\d/.test(pf.name ?? "");
    if (this.domain === "rail" && camera.zoom >= 0.3) {
      const up = camera.upVector();
      const canopyH = 6;
      ctx.save();
      camera.applyGroundTransform(ctx);
      const shed = this.buildings.some((b) => b.hallRoof);
      for (const pf of layerOff("platforms") ? [] : this.platforms) {
        if (!pf.closed || pf.pts.length < 4 || !numbered(pf)) continue;
        // A platform under a train shed (Zurich Gleishalle) has the shed roof, not a canopy of its own.
        if (shed) continue;
        // Under a glazed baked roof the glass is the canopy: a second one would cover the trains.
        if (this.underGlazedMesh(pf)) continue;
        const [cx, cy] = centroid(pf.pts);
        const c = camera.worldToScreen(cx, cy);
        if (c.sx < -300 || c.sx > camera.viewportW + 300 || c.sy < -300 || c.sy > camera.viewportH + 300) continue;
        ctx.beginPath();
        pf.pts.forEach((p, i) => {
          const x = p[0] + (cx - p[0]) * 0.06 + up.ux * (canopyH + (pf.elev ?? 0));
          const y = p[1] + (cy - p[1]) * 0.06 + up.uy * (canopyH + (pf.elev ?? 0));
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.closePath();
        ctx.fillStyle = palette.night > 0.45 ? "rgba(70, 92, 122, 0.5)" : "rgba(236, 240, 244, 0.5)";
        ctx.fill();
        ctx.strokeStyle = palette.night > 0.45 ? "rgba(150, 180, 215, 0.6)" : "rgba(120, 130, 142, 0.7)";
        ctx.lineWidth = 0.6;
        ctx.stroke();
      }
      ctx.restore();
    }

    // Rail track signals (red / amber / green LEDs)
    if (this.signals.length > 0 && camera.zoom >= 0.25) {
      ctx.save();
      for (let i = 0; i < this.signals.length; i += 2) {
        const s = this.signals[i];
        const p = camera.worldToScreen(s.x, s.y, 4.5 + this.vehicleLift(s.x, s.y));
        if (p.sx < -12 || p.sx > camera.viewportW + 12 || p.sy < -12 || p.sy > camera.viewportH + 12) {
          continue;
        }
        const phase = Math.floor(nowSec * 0.35 + i * 0.7) % 3;
        const col = phase === 0 ? "#4ADE9B" : phase === 1 ? "#F5B94A" : "#FF6B5E";
        if (palette.night > 0.35) {
          ctx.fillStyle = col;
          ctx.globalAlpha = 0.28 * palette.night;
          ctx.beginPath();
          ctx.arc(p.sx, p.sy, 5.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 0.92;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // Placement is static for a camera/HUD bake. Dynamic train chips already avoid the
  // published landmark rectangles; publishing badges there gives both layers one owner.
  private labelBakeKey = "";
  private badgeLabels: LabelCandidate[] = [];
  private stationLabels: LabelCandidate[] = [];
  private labelBakeCount = 0;
  private badgeRoofIntersections = 0;
  private badgeAttempts = { candidates: 0, roofRejected: 0, collisionRejected: 0, unsafeRejected: 0 };

  get labelPlacementStats() {
    return { bakes: this.labelBakeCount, badges: this.badgeLabels.length, roofIntersections: this.badgeRoofIntersections, ...this.badgeAttempts };
  }

  private placePlatformBadges(
    ctx: CanvasRenderingContext2D, camera: DioramaCamera,
    obstacles: readonly LabelObstacle[], occupied: readonly LabelCandidate[]
  ): LabelCandidate[] {
    if (this.domain !== "rail" || camera.zoom < 0.55) return [];
    this.badgeAttempts = { candidates: 0, roofRejected: 0, collisionRejected: 0, unsafeRejected: 0 };
    const platforms = this.platforms.filter((pf) => pf.closed && /^\d/.test(pf.ref || pf.name));
    // Main island platforms first, ties by number. Keep every mapped platform eligible.
    platforms.sort((a, b) => Math.abs(signedArea(b.pts)) - Math.abs(signedArea(a.pts)) ||
      (a.ref || a.name).localeCompare(b.ref || b.name, undefined, { numeric: true }));
    const result: LabelCandidate[] = [];
    ctx.font = '700 10px "IBM Plex Sans", sans-serif';
    const shed = this.buildings.some((b) => b.hallRoof);
    const roofs = shed ? [] : platforms.map((pf) => {
      const [cx, cy] = centroid(pf.pts);
      return pf.pts.map(([x, y]) => {
        const p = camera.worldToScreen(x + (cx - x) * 0.06, y + (cy - y) * 0.06, 6 + (pf.elev ?? 0));
        return [p.sx, p.sy] as Pt;
      });
    });
    for (const [i, pf] of platforms.entries()) {
      const [cx, cy] = centroid(pf.pts);
      // Longest polygon edge defines the platform axis, not a screen-space nudge
      // which could move a number onto the neighbouring track or a glazed roof.
      let ux = 0, uy = 1, longest = 0;
      for (let j = 0; j < pf.pts.length; j++) {
        const a = pf.pts[j], b = pf.pts[(j + 1) % pf.pts.length];
        const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (d > longest) { longest = d; ux = (b[0] - a[0]) / d; uy = (b[1] - a[1]) / d; }
      }
      const ts = pf.pts.map(([x, y]) => (x - cx) * ux + (y - cy) * uy);
      const ends = [Math.min(...ts) + 4, Math.max(...ts) - 4];
      ends.sort((a, b) => camera.worldToScreen(cx + b * ux, cy + b * uy).sy -
        camera.worldToScreen(cx + a * ux, cy + a * uy).sy);
      const text = (pf.ref || pf.name).split(";").map(Number).sort((a, b) => a - b).join("·");
      const width = ctx.measureText(text).width + 10;
      let placed = false;
      // Pass one scans the whole centreline from both ends. Only then try
      // the adjacent platform-end floor apron, never the canopy top.
      const slots: Array<{ t: number; side: number; apron?: boolean }> = [];
      for (let step = 0; step <= Math.max(...ts) - Math.min(...ts); step += 12) {
        for (const end of ends) {
          const t = end - Math.sign(end) * step;
          if (Math.sign(t) === Math.sign(end)) slots.push({ t, side: 0 });
        }
      }
      for (const distance of [4, 8, 12]) for (const end of ends) {
        slots.push({ t: end + Math.sign(end) * distance, side: 0, apron: true });
        for (const side of [-4, 4, -8, 8])
          slots.push({ t: end + Math.sign(end) * distance, side });
      }
      for (const distance of [4, 8, 12, 16, 20, 24]) for (const end of ends)
        for (const side of [-1, 1]) slots.push({ t: end, side: side * distance, apron: true });
      for (const slot of slots) {
        if (placed) break;
        {
          const { t, side } = slot;
          const x = cx + t * ux - side * uy, y = cy + t * uy + side * ux;
          if (!side && !slot.apron && !pointInPolygon(x, y, pf.pts)) continue;
          this.badgeAttempts.candidates++;
          const p = camera.worldToScreen(x, y, pf.elev ?? 0);
          if (shed && this.buildings.some((b) => b.hallRoof && pointInPolygon(x, y, b.pts))) continue;
          const chip: LabelCandidate = { id: `platform-${i}`, text, px: p.sx, py: p.sy,
            width, height: 16, priority: 600, isSelected: false };
          const safe = dodgeLabelFromRects(chip, obstacles, camera.viewportW, camera.viewportH);
          // A floor sign cannot be shifted off its platform to clear the HUD.
          if (!safe || safe.px !== chip.px || safe.py !== chip.py) { this.badgeAttempts.unsafeRejected++; continue; }
          if (roofs.some((roof) => chipTouchesPolygon(chip, roof))) { this.badgeAttempts.roofRejected++; continue; }
          const all = [...occupied, ...result, chip];
          if (resolveNonOverlappingLabels(all, 3).length !== all.length) { this.badgeAttempts.collisionRejected++; continue; }
          result.push(chip); placed = true; break;
        }
      }
    }
    this.badgeRoofIntersections = result.filter((c) => roofs.some((roof) => chipTouchesPolygon(c, roof))).length;
    return result;
  }

  private drawBadgeLabels(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.font = '700 10px "IBM Plex Sans", sans-serif';
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    for (const chip of this.badgeLabels) {
      ctx.fillStyle = "#0E4DA4"; ctx.beginPath();
      ctx.roundRect(chip.px - chip.width / 2, chip.py - 8, chip.width, 16, 4); ctx.fill();
      ctx.fillStyle = "#ffffff"; ctx.fillText(chip.text, chip.px, chip.py + 0.5);
    }
    ctx.restore();
  }

  /** Overhead pedestrian skybridges (Seoullo 7017) & non-overlapping landmark labels. */
  drawOverhead(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    obstacles: readonly LabelObstacle[] = [],
    staticKey = ""
  ): void {
    // Elevated bridges / skygardens lifted in 2.5D
    if (this.bridges.length > 0) {
      const up = camera.upVector();
      ctx.save();
      camera.applyGroundTransform(ctx);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      // Seoullo 7017 is a former road viaduct, 16 m up (MVRDV; Seoul lists 17 m at its highest).
      // Its branches leave the deck at deck level toward stairs, lifts and buildings.
      const deckWidth = (b: ProjectedPoly): number =>
        isSeoulloName(b.name) ? SEOULLO.widthM : b.kind === "pedestrian" || b.kind === "footway" ? FOOTBRIDGE_WIDTH_M : 10;
      const underRoof = (b: ProjectedPoly): boolean => this.isStationPassage(b);
      const hasSeoullo = this.seoullo.edges.length > 0;

      // Bridge shadow on ground
      ctx.strokeStyle = "rgba(10, 18, 28, 0.22)";
      for (const b of this.bridges) {
        if (underRoof(b) || (b.lift ?? 0) <= 0) continue;
        const w = isSeoulloName(b.name) ? SEOULLO.widthM : b.kind === "pedestrian" || b.kind === "footway" ? 7 : 11;
        this.tracePoly(ctx, b.pts, false);
        ctx.lineWidth = w + 2;
        ctx.stroke();
      }

      // Piers under the Seoullo deck. These belong to the ground pass, not here: `drawOverhead` runs
      // after the roof pass, so a column drawn in this function lands on top of any building between
      // it and the camera. The Seoul Station review saw exactly that - "pillars stand on building
      // rooftops / pass through buildings" at x 997-1124 - even though nothing is wrong with the
      // geometry: the deck line and every pier foot are on open ground (340 deck samples inside a
      // footprint: 0; 46 piers, none inside a block). Only the draw order was wrong. The deck, its
      // edges and the labels stay overhead where they belong.
      // Supports: stair/lift cores at the free ends of footbridges and piers under long decks,
      // so no deck end hangs in the air (bridge-profile.ts).
      ctx.lineCap = "butt";
      for (let i = 0; i < this.bridges.length; i++) {
        const b = this.bridges[i];
        const prof = this.bridgeProfiles[i];
        if (!prof || underRoof(b) || (b.lift ?? 0) <= 0) continue;
        ctx.strokeStyle = shade(palette.bridgeDeck, 0.62);
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        for (const p of prof.piers) {
          const h = heightAt(b.pts, prof.heights, p);
          ctx.moveTo(p[0], p[1]);
          ctx.lineTo(p[0] + up.ux * h, p[1] + up.uy * h);
        }
        ctx.stroke();
        if (prof.cores.length > 0) {
          const h = prof.heights[0];
          ctx.lineWidth = 3.4;
          for (const p of prof.cores) {
            // Lit side and shaded side of a 3.4 m stair/lift core.
            ctx.strokeStyle = shade(palette.bridgeDeck, 0.78);
            ctx.beginPath();
            ctx.moveTo(p[0], p[1]);
            ctx.lineTo(p[0] + up.ux * (h + 1.2), p[1] + up.uy * (h + 1.2));
            ctx.stroke();
          }
        }
      }
      ctx.lineCap = "round";

      // Lifted bridge deck
      for (let bi = 0; bi < this.bridges.length; bi++) {
        const b = this.bridges[bi];
        if (underRoof(b) || (b.lift ?? 0) <= 0) continue;
        const isSkygarden = b.kind === "pedestrian" || b.kind === "footway";
        const isSeoulloDeck = isSeoulloName(b.name) || Boolean(b.seoulloBranch);
        const w = deckWidth(b);
        const heights = this.bridgeProfiles[bi]?.heights;
        const hgt = bridgeDeckHeight(b);
        // A road deck coming down to grade ends square on the road, not in a round cap.
        ctx.lineCap = isSkygarden || isSeoulloDeck ? "round" : "butt";
        ctx.beginPath();
        b.pts.forEach((p, i) => {
          const h = heights?.[i] ?? hgt;
          if (i === 0) ctx.moveTo(p[0] + up.ux * h, p[1] + up.uy * h);
          else ctx.lineTo(p[0] + up.ux * h, p[1] + up.uy * h);
        });
        // The Seoullo deck darkens at night so the pot rings read one by one on it. It used to stop at
        // 0.7 of `bridgeDeck`, which at night is #33445A: the deck measured (87,96,108) against
        // surrounding buildings at (52,59,68), so the focal object of the scene was the brightest
        // surface in the frame and read as an untextured placeholder (2026-07 Seoul review).
        ctx.strokeStyle = isSeoulloDeck ? shade(palette.bridgeDeck, 1 - 0.55 * palette.night) : palette.bridgeDeck;
        ctx.lineWidth = w;
        ctx.stroke();
        // The planted strip is a generic stand-in. In a scene that carries Seoullo every footbridge
        // is a grey deck: the main deck gets its real round pots below, the branches are plain
        // concrete stair and lift links, and no other mapped footbridge here is planted.
        if (isSkygarden && !hasSeoullo) {
          ctx.strokeStyle = palette.park;
          ctx.lineWidth = 2.6;
          ctx.stroke();
        }
      }
      ctx.lineCap = "round";
      if (this.seoullo.planters.length > 0) this.drawSeoulloFurniture(ctx, up, palette);
      // The old station's north wing stands 3 m from the deck edge and rises above the deck. When it
      // is nearer the viewer than the deck, paint the cached mesh sprite again so it hides the deck
      // behind it instead of the deck appearing to rest on its roof.
      if (hasSeoullo && this.seoul284InFrontOfDeck(camera) && this.meshReady(SEOUL284_MESH)) {
        this.drawLandmarkMesh(ctx, camera, palette, SEOUL284_MESH, [this.seoul284.x, this.seoul284.y]);
      }
      ctx.restore();
    }

    // Landmark labels. The 0.16 floor hid every label on a wide harbour scene (Busan New Port fits at
    // 0.139), so the ports rendered their landmark names nowhere while the city scenes showed them.
    if (camera.zoom < 0.075) {
      this.labelBakeKey = "";
      this.landmarkLabelRects = [];
      return;
    }
    const bakeKey = JSON.stringify([staticKey, camera.x, camera.y, camera.zoom, camera.headingDeg,
      camera.tiltDeg, camera.viewportW, camera.viewportH, obstacles, pickLocale("en", "ko")]);
    ctx.save();
    if (bakeKey !== this.labelBakeKey) {
      const candidates: LabelCandidate[] = [];
      ctx.font = '600 11px "IBM Plex Sans", "IBM Plex Sans KR", sans-serif';
      for (const lm of this.landmarks) {
        // The baked old-station mesh is much taller than the 18 m label lift used elsewhere.
        // Lift the label clear of the dome and lantern so it does not hide them.
        const deck = this.buildings.find((b) => b.busDeck && pointInPolygon(lm.x, lm.y, b.pts));
        const lift =
          lm.id === "culture-station-284"
            ? SEOUL284.height + 14
            : deck
              ? deck.height + 12
              : Math.max(this.labelLiftAt(lm.x, lm.y), this.vehicleLift(lm.x, lm.y) + 12);
        const p = camera.worldToScreen(lm.x, lm.y, lift);
        // Minimum clearance in SCREEN PIXELS, not metres. Three metre-based offsets in a row each
        // measured 0-5 px on a 484 m crown under the tilted camera, because the projection shrinks a
        // metre gap and the chip is centred on its anchor. The review asked for exactly this: "a
        // pixel-based minimum (at least 10 px above the projected crown) would hold up better across
        // zoom levels than a fixed number of metres". The chip is drawn with textBaseline "middle",
        // so its bottom edge is py + height/2; raise py until bottom <= crownTop - MIN_GAP_PX.
        const MIN_GAP_PX = 12;
        const chipH = 19;
        // The crown's actual screen position, projected from the BUILDING's height - not from `p.sy`,
        // which is the chip's own anchor (already lifted). Comparing the chip against itself measured
        // 2-4 px however large the requested gap was ("the gap is measured from the label's anchor or
        // box rather than from the projected top of the crown" - ICC review).
        const crownTop = camera.worldToScreen(lm.x, lm.y, this.crownHeightAt(lm.x, lm.y)).sy;
        const maxPy = crownTop - MIN_GAP_PX - chipH / 2;
        const py = Math.min(p.sy, maxPy);
        if (p.sx < 40 || p.sx > camera.viewportW - 40 || py < 40 || py > camera.viewportH - 40) {
          continue;
        }
        // A below-ground station (its name carries the floor, "(B2)") is marked as such, so its chip
        // over the street does not read as a building on the surface.
        const below = /\(B\d\)/.test(lm.en);
        const text = (below ? "▼ " : "") + pickLocale(lm.en, lm.ko);
        const tw = ctx.measureText(text).width + 14;
        candidates.push({
          id: lm.id,
          text,
          px: p.sx,
          py,
          width: tw,
          height: 19,
          priority: lm.kind === "station" || lm.kind === "terminal" ? 500 : 300,
          isSelected: false,
        });
      }

      const safe = candidates.map((c) => dodgeLabelFromRects(c, obstacles, camera.viewportW, camera.viewportH))
        .filter((c): c is LabelCandidate => c !== null);
      this.stationLabels = resolveNonOverlappingLabels(safe, 8);
      this.badgeLabels = this.placePlatformBadges(ctx, camera, obstacles, this.stationLabels);
      this.landmarkLabelRects = [...this.stationLabels, ...this.badgeLabels].map((l) => ({
        x1: l.px - l.width / 2 - 3, y1: l.py - l.height / 2 - 3,
        x2: l.px + l.width / 2 + 3, y2: l.py + l.height / 2 + 3,
      }));
      this.labelBakeKey = bakeKey;
      this.labelBakeCount++;
    }
    this.drawBadgeLabels(ctx);
    ctx.font = '600 11px "IBM Plex Sans", "IBM Plex Sans KR", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const lbl of this.stationLabels) {
      ctx.fillStyle =
        palette.night > 0.45 ? "rgba(14, 24, 38, 0.84)" : "rgba(251, 248, 241, 0.88)";
      ctx.beginPath();
      ctx.roundRect(lbl.px - lbl.width / 2, lbl.py - lbl.height / 2, lbl.width, lbl.height, 4);
      ctx.fill();
      ctx.strokeStyle =
        palette.night > 0.45 ? "rgba(72, 102, 140, 0.7)" : "rgba(185, 174, 153, 0.8)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = palette.labelText;
      ctx.fillText(lbl.text, lbl.px, lbl.py + 0.5);
    }
    ctx.restore();
  }

  /**
   * Height to pin a landmark label at: above a baked landmark whose outline holds the label point, so
   * the chip does not cover the facade, clock or crown; 18 m elsewhere.
   */
  /** Height of the crown a label must clear: the landmark mesh height, else the building height. */
  private crownHeightAt(wx: number, wy: number): number {
    // The TALLEST ring containing the point, not the first.
    //
    // A tower and its own `building:part` volumes overlap: the Chrysler landmark sits inside three
    // rings (228 m part, 282 m shell, 199 m part). Returning the first gave a crown of 228 m while the
    // spire reaches 319 m, so the chip's 12 px clearance was measured from a surface 91 m below the
    // tip and the label touched the spire with 0-1 px of margin (GCT review 2026-12-10: "with no gap
    // at the tip, a small change in camera tilt or zoom could put the label back over the spire").
    // `labelLiftAt` had the same early-return and was fixed the same way.
    let best = 0;
    for (const b of this.buildings) {
      if (!pointInPolygon(wx, wy, b.pts)) continue;
      const h = b.mesh?.height ?? b.height ?? 0;
      if (h > best) best = h;
    }
    return best;
  }

  private labelLiftAt(wx: number, wy: number): number {
    let best = 0;
    for (const b of this.buildings) {
      // A tall building's chip clears its crown whether or not its baked model has loaded: the lift
      // is a property of the building, not of the asset. Requiring `meshReady` meant the first frames
      // fell through to the 18 m default and that value was cached, so a 484 m tower kept a chip on
      // its roof no matter how long the model had been available.
      if (!b.mesh && !(b.height && b.height > 90)) continue;
      // A skyscraper's chip sits just above its crown. The cap used to be 90 m, which put a 484 m
      // tower's label a fifth of the way up its own shaft - on ICC the chip landed on the roof and hid
      // the crown ("the label sits right on top of the roof, so the crown itself isn't visible").
      // The cap now scales with the building: low landmarks keep the old 90 m, tall ones get their
      // real crown height so the chip clears the silhouette.
      if (pointInPolygon(wx, wy, b.pts)) {
        const h = b.mesh?.height ?? b.height ?? 0;
        // Several rings can contain one point: a tower and its own building:part volumes overlap, and
        // the first one met is not the tallest. The Chrysler landmark sits inside three of them - its
        // 228 m part, the 282 m shell and a 199 m part - and returning on the first put the chip at
        // 242 m instead of 296 m, on the crown (GCT review 2026-12-10: adding the 282 m height "had
        // no effect on where the label sits"). Take the tallest instead.
        const crown = h + (h < 80 ? 40 : 14);
        const lift = h < 90 ? Math.min(crown, 90) : crown;
        if (lift > best) best = lift;
      }
    }
    return best > 0 ? best : 18;
  }

  /**
   * Underground tracks painted over the blocks as a thin ghost, for a station whose every track is
   * underground (Grand Central): the plain x-ray lines are hidden by the buildings above them.
   */
  drawSubwayGhost(ctx: CanvasRenderingContext2D, camera: DioramaCamera, palette: ResolvedMapPalette): void {
    if (this.subwayTracks.length === 0) return;
    ctx.save();
    camera.applyGroundTransform(ctx);
    const invZ = 1 / Math.max(0.08, camera.zoom);
    ctx.lineCap = "butt";
    // Longer dashes with a wider gap than a lane marking, so a rail line is not read as road paint
    // (review: "the dashed teal is close in look to the road's lane dashes"). A solid core under the
    // dashes gives the eye a continuous path without the weight of a road.
    // Thicker with a dark casing, because the review's remaining complaint was legibility: "the lines
    // are thin, low-contrast dashes on a busy beige city, so the eye loses them quickly".
    ctx.lineWidth = 3.4 * invZ;
    // Solid, not dashed: at this scale a dashed stroke reads as "planned" or "under construction"
    // rather than a running line (review of the dashed version). The casing still separates it from
    // road paint.
    // A tunnel is not a running line, and drawing it solid made it read as rail on the surface:
    // "the rail overlay crosses open water and runs over buildings as solid lines, which is
    // geographically misleading... These look like tunnel or underground segments drawn as solid
    // surface track" (Zurich review). This layer IS the underground network, so every stroke here is
    // dashed and dimmer; a solid stroke is reserved for surface track, which is drawn elsewhere.
    ctx.setLineDash([7 * invZ, 5 * invZ]);
    ctx.globalAlpha = palette.night > 0.45 ? 0.72 : 0.62;
    // Same rule as the x-ray pass: a span under a building is not drawn across its roof.
    for (const tr of this.subwayTracks) {
      const runs = this.ghostRunsFor(tr.pts, camera);
      // Dark casing first: a coloured line on beige ground needs an edge to hold it.
      ctx.strokeStyle = palette.night > 0.45 ? "rgba(6,16,24,0.55)" : "rgba(24,32,40,0.4)";
      ctx.lineWidth = 4.6 * invZ;
      for (const run of runs) {
        this.tracePoly(ctx, run, false);
        ctx.stroke();
      }
      ctx.strokeStyle = lineColor(tr.name) ?? (palette.night > 0.45 ? "#5cc8f0" : "#0b6e87");
      ctx.lineWidth = 2.6 * invZ;
      for (const run of runs) {
        this.tracePoly(ctx, run, false);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /**
   * The spans of an underground track that are not covered by a building, ready to stroke.
   *
   * An underground track is drawn as an x-ray line on the ground layer. Where the line passes under
   * a building with height, the building's own block is painted over it later, so the line is
   * invisible and harmless. The problem is the overhead pass and the see-through/ghost passes, which
   * paint after the blocks: there the line landed on top of the roof (Grand Central review: ghost
   * tracks over the MetLife block and the Park Avenue strip). Splitting the polyline here lets every
   * caller draw only what stands in the open.
   */

  /**
   * `trackRunsShownAtGround` for the ghost pass, cached per track.
   *
   * The split depends only on the buildings and on the camera's rotation and tilt: `worldToScreen` is
   * a rotation, a tilt and then a pan and a uniform zoom, and a point-in-polygon answer does not change
   * under a pan or a uniform scale. Re-running it every frame cost 90 % of the frame on Grand Central,
   * Tokyo Station and Zurich (2.7 / 4.6 / 46 fps measured on production 2026-12-12), for a result that
   * only changes while the view is being rotated or tilted.
   */
  private ghostRunsFor(pts: readonly Pt[], camera: DioramaCamera): Pt[][] {
    const v = camera.towardViewer();
    const key = `${v.vx}|${v.vy}|${camera.pitch}|${camera.lift}|${this.buildingIndexVersion()}`;
    const hit = this.ghostRunCache.get(pts);
    if (hit && hit.key === key) return hit.runs;
    const runs = this.trackRunsShownAtGround(pts, camera);
    this.ghostRunCache.set(pts, { key, runs });
    return runs;
  }

  private readonly ghostRunCache = new WeakMap<readonly Pt[], { key: string; runs: Pt[][] }>();
  private bIndex: {
    src: ExtrudedUrbanBuilding[];
    n: number;
    version: number;
    under: BuildingGrid;
    occ: BuildingGrid;
  } | null = null;
  private bIndexVersion = 0;

  /**
   * Uniform grids over the buildings, one per reach rule of `underBuilding` and `occludedByBuilding`.
   *
   * Both tests already skip a building whose reach box does not contain the point, but they walked
   * every building to find that out: a few thousand buildings times every probe of every track and
   * every vehicle, each frame. A grid cell lists the buildings whose reach box overlaps it, so the
   * lookup returns a superset of the buildings that pass the reach test, and the reach test itself is
   * still applied unchanged - the answers are the same, only the buildings that could never match are
   * no longer visited. Rebuilt when the building array is replaced or grows (yards are appended).
   */
  private buildingIndex(): NonNullable<UrbanMapLayer["bIndex"]> {
    const src = this.buildings;
    if (this.bIndex && this.bIndex.src === src && this.bIndex.n === src.length) return this.bIndex;
    const under = new BuildingGrid(64);
    const occ = new BuildingGrid(64);
    for (const b of src) {
      under.add(b, b.cx, b.cy, Math.sqrt(b.area) * 0.75 + 4);
      // The widest reach `occludedByBuilding` can use, mesh growth included whether or not the mesh
      // is attached yet, so the grid never drops a building the exact test would keep.
      const meshGrow = Math.max(12, Math.sqrt(b.area) * 0.35);
      occ.add(b, b.cx, b.cy, b.height * 1.2 + Math.sqrt(b.area) * 0.8 + 6 + meshGrow * 2);
    }
    this.bIndex = { src, n: src.length, version: ++this.bIndexVersion, under, occ };
    return this.bIndex;
  }

  private buildingIndexVersion(): number {
    return this.buildingIndex().version;
  }

  private trackRunsShownAtGround(pts: readonly Pt[], camera?: DioramaCamera): Pt[][] {
    const runs: Pt[][] = [];
    let run: Pt[] = [];
    // Inside a footprint AND hidden behind a nearer wall's silhouette. The footprint test alone
    // cannot cut the line the operating review saw: "the blue dashed tracks are painted over the
    // MetLife tower roof and facade" - a line that passes in FRONT of a wall is never inside it, so
    // widening the margin (6 -> 10 m, #434) measured 4 -> 4 with no change. occludedByBuilding is the
    // test that matches the complaint, and it is the one already used to stop a bus behind the
    // terminal from appearing on its roof.
    //
    // The test height is not zero. `occludedByBuilding` asks whether the target's SCREEN point falls
    // inside a nearer building's screen prism, and a ground point sits at the FOOT of that prism, not
    // behind it - with `wz = 0` the test can only be true where the point is literally inside a
    // footprint. That is why the Seoul Express Bus Terminal routes still crossed their buildings: of
    // 315 nodes, 13 were inside a footprint (4 %) and every node in front of a wall returned false.
    // Testing at a third of the wall height puts the point where the wall actually screens it.
    // Test at the height the line is drawn at: zero. `occludedByBuilding` asks whether the point's
    // SCREEN position falls inside a nearer building's silhouette, lifting the point by its third
    // argument. Passing a lifted height tested a point that is not the one being painted - a line on the
    // ground at z=0 was judged as if it sat 30 m up, which is above the wall that should hide it, so
    // the cut never fired for the towers the reviews keep reporting: the 2026-12-11 Seoul Station review
    // measured a dashed rail line at (1100,244) on the 89 m 와이즈빌딩 facade, and the two buildings in
    // that box project exactly over the flagged area.
    const covered = (p: Pt): boolean =>
      this.underBuilding(p[0], p[1], 6) || (camera !== undefined && this.occludedByBuilding(camera, p[0], p[1], 0));
    // Walk the line at a fixed world step. An OSM way is node-sparse (this scene: 14 tracks, 315 nodes,
    // tens of metres apart), so a 40 m building can sit entirely between two nodes and the cut never
    // fires even with the height fixed. Sampling every `sampleStep` metres is what puts a test point
    // inside every wall the line crosses.
    const sampleStep = 10;
    const probes: Pt[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = Math.max(1, Math.ceil(len / sampleStep));
      for (let k = 0; k < n; k++) {
        const t = k / n;
        probes.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
    if (pts.length > 0) probes.push(pts[pts.length - 1]);
    for (let i = 0; i < probes.length; i++) {
      const p = probes[i];
      if (covered(p)) {
        if (run.length >= 2) runs.push(run);
        run = [];
        continue;
      }
      // Keep the last point of a covered span out, and do not start a run with a lone vertex.
      run.push(p);
    }
    if (run.length >= 2) runs.push(run);
    return runs;
  }

  /** True when the platform lies under a baked landmark whose roof is glazed (see-through). */
  private underGlazedMesh(pf: ProjectedPoly): boolean {
    const [cx, cy] = centroid(pf.pts);
    const ends: Pt[] = [[cx, cy], pf.pts[0], pf.pts[Math.floor(pf.pts.length / 2)]];
    for (const b of this.buildings) {
      if (!b.mesh?.seeThrough || !this.meshReady(b.mesh)) continue;
      if (ends.some((e) => pointInPolygon(e[0], e[1], b.pts))) return true;
    }
    return false;
  }

  /** Rectangles of the landmark labels drawn by the most recent `drawOverhead`. */
  get lastLandmarkLabelRects(): readonly { x1: number; y1: number; x2: number; y2: number }[] {
    return this.landmarkLabelRects;
  }

  /** Underground and surface tracks with their names, for the station levels view. */
  get levelTracks(): Array<{ pts: Pt[]; name: string }> {
    return this.subwayTracks.map((t) => ({ pts: t.pts, name: t.name }));
  }

  /**
   * True when a ground point lies inside a building tall enough to hide a vehicle standing there.
   *
   * Surface vehicles are painted after the baked building layer, so a bus in the bays under a
   * terminal, or a train inside a shed, was drawn on top of that building's roof. The caller draws
   * these vehicles in the pass *before* the buildings instead, so the building covers them.
   * Over-track concourses are excluded: they are painted after the trains on purpose.
   */
  underBuilding(wx: number, wy: number, minHeightM = 6, skipSeeThrough = false, slackM = 0): boolean {
    for (const b of this.buildingIndex().under.near(wx, wy)) {
      if (b.overTrack || b.canopy || b.busDeck) continue;
      if (skipSeeThrough && this.seeThrough(b)) continue;
      if (b.height < minHeightM) continue;
      const reach = Math.sqrt(b.area) * 0.75 + 4;
      if (Math.abs(wx - b.cx) > reach || Math.abs(wy - b.cy) > reach) continue;
      if (pointInPolygon(wx, wy, b.pts)) return true;
      // A vehicle sprite is wider than the point that represents it. The 2026-12-11 Seoul Station
      // review measured a train nose clipping a building corner while every car CENTRE tested
      // `under=false` (car 0 at (712,580), car 1 at (717,568), both outside the footprint) - the body
      // overhangs. `slackM` lets a caller ask "is there a building within one vehicle half-width",
      // which is what a sprite's footprint actually covers.
      if (slackM > 0) {
        for (const [dx, dy] of [[slackM, 0], [-slackM, 0], [0, slackM], [0, -slackM],
          [slackM * 0.707, slackM * 0.707], [-slackM * 0.707, slackM * 0.707],
          [slackM * 0.707, -slackM * 0.707], [-slackM * 0.707, -slackM * 0.707]] as const) {
          if (pointInPolygon(wx + dx, wy + dy, b.pts)) return true;
        }
      }
    }
    return false;
  }

  /**
   * True when a nearer building's silhouette covers this ground point on screen.
   *
   * A bus standing in a bay behind the terminal is not inside the footprint, but the terminal's
   * walls stand between it and the camera, so painted afterwards the bus appears on the roof.
   * The silhouette is the union of the footprint and its roof, tested as a convex hull in screen
   * space; a building is only considered when it is nearer to the viewer than the point and tall
   * enough to reach its screen line.
   */
  occludedByBuilding(
    camera: DioramaCamera,
    wx: number,
    wy: number,
    wz = 2,
    includeRoofed = false,
    skipSeeThrough = false
  ): boolean {
    const target = camera.worldToScreen(wx, wy, wz);
    const up = camera.upVector();
    for (const b of this.buildingIndex().occ.near(wx, wy)) {
      // Over-track halls are painted after the trains on purpose, so they never hide a body. They
      // do hide it for labelling purposes: a chip over a hall roof would point at nothing.
      // An open platform canopy is a thin translucent slab, so it lets the track under it show through -
      // that is why it was excluded here. But a canopy still stands between the viewer and the ground
      // BEHIND it: the 2026-12-11 Seoul Express Bus review measured "the green dotted rail overlay drawn
      // over the terminal bus-bay roof and the low building roof at (985-1010, 440-500)", and those
      // roofs are `canopy=true` (occludedByBuilding returned false at (995,470) and (1000,490) while a
      // 51 m terminal and a canopy building both sit in that box). A canopy hides what is behind it,
      // just not what is under it, so it takes part in the prism test with its real height.
      if (b.canopy && b.height < 4) continue;
      if (b.overTrack && !includeRoofed) continue;
      if (skipSeeThrough && this.seeThrough(b)) continue;
      if (b.busDeck && wz > b.height) continue;
      if (b.height < 6) continue;
      // A landmark mesh is drawn from a baked sprite whose radius is larger than its OSM footprint, so
      // a mesh tower covers ground its footprint never reaches. The 2026-12-11 review measured rail
      // dots on the MetLife sides (x 660-690, x 795-810) while `occludedByBuilding` returned false at
      // (670,250), (800,300) and (750,60): the footprint prism is simply smaller than the sprite.
      // Meshes therefore get their reach widened in proportion to what they actually cover on screen.
      // The footprint prism is what decides. `camera.depthOf(b.cx, b.cy) <= depth` used to gate it, but
      // a tower's CENTRE can sit farther than the point while its silhouette still stands in front of
      // it: at a 45-degree view a 246 m slab reaches well past its own centre. The prism test below is
      // the one that matches what the eye sees, and it already accounts for the projected wall height.
      const meshGrow = b.mesh ? Math.max(12, Math.sqrt(b.area) * 0.35) : 0;
      const reach = b.height * 1.2 + Math.sqrt(b.area) * 0.8 + 6 + meshGrow * 2;
      if (Math.abs(wx - b.cx) > reach || Math.abs(wy - b.cy) > reach) continue;
      const ux = up.ux * b.height;
      const uy = up.uy * b.height;
      // A landmark mesh is drawn from a baked sprite whose ground radius exceeds the OSM footprint:
      // MetLife, One Vanderbilt and Chrysler are all `mesh=true`, and the baked sprite reaches past the
      // mapped outline. Testing the footprint ring therefore reports "not covered" on screen pixels the
      // sprite clearly paints - the 2026-12-11 review measured rail dots on the MetLife sides at
      // (670,250) and (800,300) while this test returned false at both. For a mesh the ring is grown
      // outward by a fixed margin so the prism matches what the sprite covers.
      const ring = b.mesh ? expandRing(b.pts, meshGrow) : b.pts;
      if (pointInScreenPrism(camera, target, ring, ux, uy)) return true;
    }
    return false;
  }

  /**
   * True when a vehicle at this point must be painted before the building layer: it stands inside
   * a building, or a nearer building's silhouette covers it.
   */
  hiddenByBuildings(camera: DioramaCamera, wx: number, wy: number): boolean {
    const z = this.vehicleLift(wx, wy);
    return this.underBuilding(wx, wy) || this.occludedByBuilding(camera, wx, wy, z + 2);
  }

  /**
   * True when the vehicle's chip would point at a wall or a roof instead of a visible vehicle.
   *
   * A vehicle hidden behind a building is still drawn in the early pass, so its body is covered;
   * its chip, however, is painted last and would float over the roof that hides it. Over-track
   * halls count here as well: they are painted after the trains, so a train under a shed roof is
   * not visible either.
   */
  labelHiddenByBuildings(camera: DioramaCamera, wx: number, wy: number): boolean {
    const z = this.vehicleLift(wx, wy);
    return this.underBuilding(wx, wy, 6, true) || this.occludedByBuilding(camera, wx, wy, z + 2, true, true);
  }

  /** A glazed landmark roof (or a volume hidden inside one): what stands under it stays visible. */
  private seeThrough(b: ExtrudedUrbanBuilding): boolean {
    const mesh = b.mesh ?? b.hiddenBy;
    return Boolean(mesh?.seeThrough && this.meshReady(mesh));
  }

  /** What map feature (platform, bus stop, building) is under a screen point. */
  pickFeature(camera: DioramaCamera, sx: number, sy: number): InspectTarget | null {
    const g = camera.screenToWorld(sx, sy);
    const up = camera.upVector();
    let best: ExtrudedUrbanBuilding | null = null;
    let bestDepth = -Infinity;
    for (const b of this.buildings) {
      const reach = Math.sqrt(b.area) * 1.6 + b.height * Math.hypot(up.ux, up.uy) + 10;
      if (Math.abs(g.wx - b.cx) > reach || Math.abs(g.wy - b.cy) > reach) continue;
      let hit = false;
      for (const k of [1, 0.75, 0.5, 0.25, 0]) {
        if (pointInPolygon(g.wx - up.ux * b.height * k, g.wy - up.uy * b.height * k, b.pts)) {
          hit = true;
          break;
        }
      }
      if (!hit) continue;
      const depth = camera.depthOf(b.cx, b.cy);
      if (depth > bestDepth) {
        bestDepth = depth;
        best = b;
      }
    }
    if (best) {
      const kind = !best.kind || best.kind === "yes" ? "building" : best.kind.replace(/_/g, " ");
      const meters = Math.round(best.height);
      const floors = best.levels ? ` · ${Math.round(best.levels)}F` : "";
      return {
        id: `building-${Math.round(best.cx)}-${Math.round(best.cy)}`,
        title: [best.name || `Building (${kind})`, best.nameKo || best.name || `건물 (${kind})`],
        detail: best.mesh
          ? [`${meters} m · ${best.mesh.detail[0]}`, `${meters} m · ${best.mesh.detail[1]}`]
          : best.surveyed
            ? [`${meters} m${floors} · OpenStreetMap`, `${meters} m${floors} · OpenStreetMap`]
            : [`about ${meters} m · estimated height`, `약 ${meters} m · 추정 높이`],
        x: best.cx,
        y: best.cy,
        z: best.height,
        ring: best.pts,
        noExaggeration: true,
      };
    }
    for (const pf of layerOff("platforms") ? [] : this.platforms) {
      if (!pf.closed || !pointInPolygon(g.wx, g.wy, pf.pts)) continue;
      const [cx, cy] = centroid(pf.pts);
      const nums = (pf.ref ?? "").split(";").filter(Boolean).join(" · ");
      return {
        id: `platform-${Math.round(cx)}-${Math.round(cy)}`,
        title: nums ? [`Platform ${nums}`, `승강장 ${nums}번`] : [pf.name || "Platform", pf.name || "승강장"],
        detail: ["Surface level (1F)", "지상 1층"],
        x: cx,
        y: cy,
        z: 6,
        ring: pf.pts,
        noExaggeration: true,
      };
    }
    for (const st of this.busStops) {
      const p = camera.worldToScreen(st.x, st.y);
      if (Math.hypot(sx - p.sx, sy - p.sy) < 9) {
        return {
          id: `stop-${Math.round(st.x)}-${Math.round(st.y)}`,
          title: [st.name || "Bus stop", st.name || "버스 정류장"],
          detail: ["Bus stop", "버스 정류장"],
          x: st.x,
          y: st.y,
          z: 3,
          noExaggeration: true,
        };
      }
    }
    return null;
  }

  private drawExtrudedBuildings(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    cast?: ShadowCast,
    mode: "all" | "shadows" | "bodies" = "all",
    include?: (b: ExtrudedUrbanBuilding) => boolean
  ): void {
    const up = camera.upVector();
    const view = camera.towardViewer();
    const night = palette.night;
    // Shadows follow the real sun when a cast is given.
    const castLen = cast ? Math.hypot(cast.dx, cast.dy) || 1 : 1;
    const sunX = cast ? cast.dx / castLen : 0.65;
    const sunY = cast ? cast.dy / castLen : 0.45;
    const shadowK = cast ? Math.min(castLen, 1.6) : 0.45;
    const shadowAlpha = cast ? 0.36 * cast.strength : 0.36;

    const sorted = [...this.buildings].sort(
      (a, b) => camera.depthOf(a.cx, a.cy) - camera.depthOf(b.cx, b.cy)
    );
    // A bus deck stands over the platform roofs beneath it (Busta Shinjuku is built over the JR tracks),
    // but a long canopy's centroid can lie nearer the camera than the deck's, so depth order painted the
    // canopy on top of the deck. Any lower canopy that overlaps a deck is moved ahead of it.
    for (const deck of this.buildings.filter((b) => b.busDeck)) {
      const di = sorted.indexOf(deck);
      if (di < 0) continue;
      const [dx0, dy0, dx1, dy1] = bboxOf(deck.pts);
      const under = sorted.slice(di + 1).filter((c) => {
        if (!c.canopy || c.height >= deck.height) return false;
        const [cx0, cy0, cx1, cy1] = bboxOf(c.pts);
        return cx0 < dx1 && cx1 > dx0 && cy0 < dy1 && cy1 > dy0;
      });
      if (under.length === 0) continue;
      for (const c of under) sorted.splice(sorted.indexOf(c), 1);
      sorted.splice(sorted.indexOf(deck), 0, ...under);
    }

    const wallBase = palette.building;
    const roofBase = palette.buildingRoof;
    const wallLight = shade(wallBase, 0.94);
    // Daytime window pane. Derived from the wall so it tracks each building's own tone instead of
    // stamping one grey over every facade; 0.86 is enough to read as a pane without turning a cream
    // wall into a dark grid (a first pass at 0.78 read as a chequerboard on the pale towers).
    const paneDark = shade(wallBase, 0.86);
    const wallDark = shade(wallBase, 0.74);
    // Per-building wall tone. One global `palette.building` made a whole district read as identical
    // cream boxes, and the Shinjuku review measured exactly that: "buildings are all the same cream box
    // (Shinjuku's landmarks can't be picked out)" (2026-12-10). This scene carries 1,337 footprints with
    // 488 names and heights to 223 m, so the shapes are there; only the colour was flat. A small
    // deterministic spread from the building's own seed keeps the palette while letting one tower stand
    // apart from its neighbour, and it is stable frame to frame and across the static bake.
    // Over-track concourse curtain wall: teal glass seen in Korail's official station photo.
    const hallLight = night > 0.45 ? "#2F4F5A" : "#6E9EA3";
    const hallDark = night > 0.45 ? "#22394A" : "#4E7C84";

    // One building body: shadow, visible walls with night window bands, then the roof cap.
    const drawBody = (b: ExtrudedUrbanBuilding): void => {
      const h = b.height;
      const ux = up.ux * h;
      const uy = up.uy * h;
      const pts = b.pts;
      if (pts.length < 3) return;
      if (b.underViaduct) return;
      if (b.hallRoof) {
        if (mode !== "shadows") drawHallRoof(ctx, pts, b.hallRoof, h, up, night);
        return;
      }

      // Ground cast shadow
      if (mode !== "bodies") {
        const reach = Math.min(h * shadowK, 140);
        const shX = sunX * reach;
        const shY = sunY * reach;
        ctx.beginPath();
        for (let i = 0; i < pts.length; i++) {
          const px = pts[i][0] + shX;
          const py = pts[i][1] + shY;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fillStyle = palette.buildingShadow;
        ctx.globalAlpha = shadowAlpha;
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      if (mode === "shadows") return;

      if (b.mesh && b.meshAt && this.meshReady(b.mesh)) {
        // The baked landmark keeps this back-to-front slot, so blocks in front still cover it.
        this.drawLandmarkMesh(ctx, camera, palette, b.mesh, b.meshAt);
        return;
      }
      if (b.busDeck) {
        drawBusDeck(ctx, pts, h, up, view, night);
        return;
      }

      // This building's own wall tones, spread from its seed (see the note on `wallLight` above).
      // `b.seed` is already a uniform 0..1 (`hash01(cx, cy)`). Passing it through the textbook
      // `(seed * 9301 + 49297) % 233280` LCG first collapsed the range: seeds 0.03..0.60 all came out at
      // 0.21..0.24, i.e. every building got the same 4 % darkening instead of a spread - "every sunlit
      // face I sampled went from about 204 to 196 ... none got lighter, so the area still reads as one
      // cream mass" (review of the first attempt).
      // +-7 % measured as a real but under-powered effect: stdev 13.5 -> 15.5, only 9 % of the scene
      // moved 8+ levels, "at normal zoom the cream mass still reads as one tone" (review 7 -> 7.5). The
      // spread goes to +-12 %, and the upper half of the seed range also warms its wall slightly, so a
      // tower separates from its neighbour by value *and* by temperature rather than by value alone.
      // Second review: the value spread works (144-209 -> 136-214) but "the warm shift is very small
      // (red-minus-blue +2..+5) ... most of the separation comes from value, not hue", and the lightest
      // faces at 214 were close enough to the cream ground to lose their edge. So the temperature split
      // is doubled and the light end is capped below the land tone.
      const spread = b.seed ?? 0.5;
      const tint = 1 + (spread - 0.5) * 0.24;
      const warmShade = (col: string): string =>
        spread > 0.5 ? mixHex(col, "#e2cba6", 0.5) : mixHex(col, "#cfd6e0", 0.5);
      // 0.96 of the light wall keeps the brightest face under the ground tone so a pale tower still
      // has an edge against the plaza.
      const bLight = warmShade(shade(wallLight, tint * 0.96));
      // The cool half needs a wider face step. Its wall (#cfd6e0 blend) sits close to neutral, so lit and
      // shaded faces came out at 200 vs 193 and "the corner edge almost disappears, so those towers look
      // like flat cutouts" (review of the warm/cool split). Dropping the cool shaded face a further 8 %
      // restores the corner without touching the warm towers, which kept a clear step already.
      const cool = spread <= 0.5;
      const bDark = warmShade(shade(wallDark, tint * (cool ? 0.865 : 1)));

      // Visible front-facing walls. An open platform canopy is a thin translucent slab: its
      // edge is drawn as a glass skirt so the platforms and trains underneath stay readable.
      const ccw = signedArea(pts) > 0;
      // A canopy at 0.55 alpha let everything under it show through, and a station with 28 of them
      // scattered a set of pale 55 % slabs over the tracks that read as translucent volumes crossing the
      // rails (Shinjuku review: "a translucent volume crossing the rail corridor", isolated by turning
      // off stage after stage until only the canopy fills were left). 0.82 keeps the glass-shed look -
      // the platform edge and the train roof under the slab still hint through - without painting the
      // tracks as if they were behind frosted glass.
      // A bus terminal roof is not a platform canopy. The 0.82 alpha exists so a train under a
      // Shinkansen platform shed still hints through; over a bus apron it does the opposite and lets
      // the ground buses painted before the block layer show as whole vehicles lying ON the roof. The
      // 2026-12-12 re-review read exactly that: "buses drawn on top of the brown roof of the terminal
      // (844,455), (853,464), (873,485), (889,502)". A roof with a bus apron under it is opaque.
      ctx.globalAlpha = !b.canopy ? 1 : this.overBusApron(b) ? 1 : 0.82;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const c = pts[(i + 1) % pts.length];
        const ex = c[0] - a[0];
        const ey = c[1] - a[1];
        const nx = ccw ? ey : -ey;
        const ny = ccw ? -ex : ex;
        if (nx * view.vx + ny * view.vy <= 0) continue;

        const len = Math.hypot(ex, ey) || 1;
        // A wall is lit when it faces away from where its shadow falls.
        const sunDot = -(nx * sunX + ny * sunY) / len;
        ctx.fillStyle = b.overTrack
          ? sunDot > 0 ? hallLight : hallDark
          : sunDot > 0 ? bLight : bDark;
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(c[0], c[1]);
        ctx.lineTo(c[0] + ux, c[1] + uy);
        ctx.lineTo(a[0] + ux, a[1] + uy);
        ctx.closePath();
        ctx.fill();

        // Tall towers carry vertical piers, not a smooth curtain wall. MetLife is a 1963 slab whose
        // facade is a run of vertical aluminium fins, and the review read a flat extruded face as
        // "MetLife is a generic cylinder" - the outline was right (9 points, an octagon) but the wall
        // had no vertical articulation at all. Every wall of a tower over 60 m now gets pier lines
        // at roughly the real 1.5 m module, capped so a long facade cannot turn into a hatch.
        if (h >= 60 && len >= 12 && !b.canopy) {
          const ribs = Math.min(48, Math.max(3, Math.floor(len / 1.5)));
          ctx.strokeStyle = shade(sunDot > 0 ? bLight : bDark, night > 0.45 ? 1.22 : 0.72);
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          for (let rb = 1; rb < ribs; rb++) {
            const u = rb / ribs;
            ctx.moveTo(a[0] + ex * u, a[1] + ey * u);
            ctx.lineTo(a[0] + ex * u + ux, a[1] + ey * u + uy);
          }
          ctx.stroke();
        }

        // The over-track concourse is a glass curtain wall: mullions every 4.5 m and a floor line,
        // so it reads as glazing rather than a painted box.
        if (b.overTrack && len >= 9 && h >= 8) {
          const cols = Math.min(40, Math.floor(len / 4.5));
          ctx.strokeStyle = night > 0.45 ? "rgba(120, 170, 190, 0.35)" : "rgba(226, 236, 236, 0.55)";
          ctx.lineWidth = 0.35;
          ctx.beginPath();
          for (let col = 1; col < cols; col++) {
            const u = col / cols;
            ctx.moveTo(a[0] + ex * u, a[1] + ey * u);
            ctx.lineTo(a[0] + ex * u + ux, a[1] + ey * u + uy);
          }
          for (const v of [0.48, 0.97]) {
            ctx.moveTo(a[0] + ux * v, a[1] + uy * v);
            ctx.lineTo(c[0] + ux * v, c[1] + uy * v);
          }
          ctx.stroke();
        }

        // Window grid. This used to be drawn only at dusk and night (`night > 0.25`), which is why
        // every daytime review of the city scenes came back with the same sentence: "plain shaded
        // boxes", "flat extruded boxes in beige and grey, with no roof detail", "no scale cues". The
        // daytime wall had no mark on it at all. The same grid now runs by day too, as a darker
        // pane against the wall it sits on, so a 40 m slab reads as floors rather than a cutout.
        // Night keeps the lit version above; the two are mutually exclusive so nothing double-books.
        // `len >= 10` left the short faces of a building blank while its long faces carried a grid, so
        // the same block read as glazed on one side and solid on the other (review of the daytime grid:
        // "some facades get no window grid while the same building's other faces do"). A 6 m face still
        // takes two columns, so the floor is 6.
        if (night <= 0.25 && h >= 10 && len >= 6 && !b.canopy) {
          const floors = Math.min(12, Math.max(2, Math.floor(h / 4.5)));
          const cols = Math.min(8, Math.max(2, Math.floor(len / 5.5)));
          ctx.fillStyle = paneDark;
          for (let fl = 0; fl < floors; fl++) {
            const vf0 = (fl + 0.3) / (floors + 0.5);
            const vf1 = (fl + 0.65) / (floors + 0.5);
            for (let col = 0; col < cols; col++) {
              // Fewer panes than at night: a lit window is a highlight, a dark one is a hole, and the
              // same density read as a chequerboard. 0.3 keeps the wall dominant.
              if (hash01(b.cx + fl * 17, b.cy + col * 29) < 0.3) continue;
              const uf0 = (col + 0.22) / cols;
              const uf1 = (col + 0.72) / cols;
              const p0x = a[0] + ex * uf0 + ux * vf0;
              const p0y = a[1] + ey * uf0 + uy * vf0;
              const p1x = a[0] + ex * uf1 + ux * vf0;
              const p1y = a[1] + ey * uf1 + uy * vf0;
              const p2x = a[0] + ex * uf1 + ux * vf1;
              const p2y = a[1] + ey * uf1 + uy * vf1;
              const p3x = a[0] + ex * uf0 + ux * vf1;
              const p3y = a[1] + ey * uf0 + uy * vf1;
              ctx.beginPath();
              ctx.moveTo(p0x, p0y);
              ctx.lineTo(p1x, p1y);
              ctx.lineTo(p2x, p2y);
              ctx.lineTo(p3x, p3y);
              ctx.closePath();
              ctx.fill();
            }
          }
        }

        // Subtle lit window bands at dusk & night. Open platform canopies have no windows.
        if (night > 0.25 && h >= 10 && len >= 10 && !b.canopy) {
          const floors = Math.min(12, Math.max(2, Math.floor(h / 4.5)));
          const cols = Math.min(8, Math.max(2, Math.floor(len / 5.5)));
          ctx.fillStyle =
            b.seed > 0.55
              ? `rgba(255, 224, 152, ${(0.55 * night).toFixed(2)})`
              : `rgba(180, 225, 255, ${(0.42 * night).toFixed(2)})`;
          for (let fl = 0; fl < floors; fl++) {
            const vf0 = (fl + 0.3) / (floors + 0.5);
            const vf1 = (fl + 0.65) / (floors + 0.5);
            for (let col = 0; col < cols; col++) {
              if (hash01(b.cx + fl * 17, b.cy + col * 29) < 0.42) continue;
              const uf0 = (col + 0.22) / cols;
              const uf1 = (col + 0.72) / cols;
              const p0x = a[0] + ex * uf0 + ux * vf0;
              const p0y = a[1] + ey * uf0 + uy * vf0;
              const p1x = a[0] + ex * uf1 + ux * vf0;
              const p1y = a[1] + ey * uf1 + uy * vf0;
              const p2x = a[0] + ex * uf1 + ux * vf1;
              const p2y = a[1] + ey * uf1 + uy * vf1;
              const p3x = a[0] + ex * uf0 + ux * vf1;
              const p3y = a[1] + ey * uf0 + uy * vf1;
              ctx.beginPath();
              ctx.moveTo(p0x, p0y);
              ctx.lineTo(p1x, p1y);
              ctx.lineTo(p2x, p2y);
              ctx.lineTo(p3x, p3y);
              ctx.closePath();
              ctx.fill();
            }
          }
        }
      }

      // Roof cap (courtyards cut out). A `building=roof` canopy is a thin slab: its walls are
      // drawn translucent so the platforms and trains underneath stay readable.
      ctx.globalAlpha = 1;
      const capHoles = b.holes?.map((hole) => hole.map((q) => [q[0] + ux, q[1] + uy] as Pt));
      const subject = { ring: pts, cx: b.cx, cy: b.cy, area: b.area, h, kind: b.kind };
      const baseRoof = b.overTrack
        ? shade(roofBase, night > 0.45 ? 0.96 : 1.02)
        : b.isLandmark
        ? shade(roofBase, night > 0.45 ? 1.24 : 1.08)
        : shade(roofBase, 0.92 + b.seed * 0.16);
      const capPts = pts.map((q) => [q[0] + ux, q[1] + uy] as Pt);
      const stationRole = this.stationRoofRole.get(b);
      ctx.fillStyle = stationRole
        ? stationRoofColor(stationRole, night)
        : b.isLandmark
          ? baseRoof
          : regionalRoofColor(this.region, subject, baseRoof, night);
      if (b.canopy) {
        // Drawn BEFORE the cap: the translucent cap then tints the posts, so they read as standing
        // under the roof rather than floating on it (review: "fully opaque, so they seem to sit on top
        // of the roof or poke through it").
        // Posts, in a tone that contrasts with the cap rather than a darkened copy of it (#490's lesson),
        // drawn here on purpose. `ctx.save()/restore()` restores the drawing state but NOT the current
        // path, so a `beginPath()` in a save/restore block leaves the caller's path pointing at the
        // posts - and the cap outline below is a bare `ctx.stroke()` on whatever path is current. That
        // is why two earlier attempts (colour, width) lost the cap's long edges instead of gaining posts.
        ctx.save();
        ctx.strokeStyle = night > 0.45 ? "#0f151c" : "#5b6068";
        ctx.lineWidth = Math.max(1.2, Math.min(3, 2.2 * camera.zoom * 8));
        // Posts INSIDE the footprint, not on its perimeter. The wall loop above already runs for a
        // canopy (`globalAlpha = b.canopy ? 0.82 : 1`) and draws a glass skirt on every edge, so posts at
        // the corners land exactly on that skirt and change nothing - measured over five attempts
        // (2-7 px per corner, never a visible post). A real platform canopy is carried by a row of
        // columns set back from the edge, which is what the review asked for.
        const [ccx, ccy] = centroid(pts);
        const inset = 0.62; // fraction of the way from the centroid to the edge
        ctx.beginPath();
        for (const q of pts) {
          const gx = ccx + (q[0] - ccx) * inset;
          const gy = ccy + (q[1] - ccy) * inset;
          ctx.moveTo(gx, gy);
          ctx.lineTo(gx + ux, gy + uy);
        }
        ctx.stroke();
        ctx.restore();
      }
      if (b.canopy) {
        ctx.globalAlpha = 0.78;
        this.fillPoly(ctx, capPts, capHoles);
        ctx.globalAlpha = 1;
      } else {
        this.fillPoly(ctx, capPts, capHoles);
      }
      // A bus deck's stand markings are painted straight onto its roof cap, here rather than in the
      // "roofs" pass: that pass is over-track concourses only ("roofs": over-track concourses only,
      // drawStatic's own comment), and the deck draws in "blocks". Three earlier attempts failed -
      // platforms at deck height, platforms 45 cm above it, and lanes hooked into the roofs-only path
      // (measured 0 of 17,600 px in the deck area, proving the code never ran).
      if (b.busDeck) this.drawBusDeckLanes(ctx, capPts, night);
      if (!layerOff("roofcaps")) {
        ctx.strokeStyle = shade(roofBase, 0.78);
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }
      // A yard gantry is a frame, not a block: four legs carrying a top girder. Drawn as a filled
      // footprint it read as just another container stack, which is why the review kept answering
      // "no yard cranes" even after 460 of them were in the model (measured: 20.8 x 14.7 px each).
      if (b.kind === "yardGantry" || b.kind === "yardMast") {
        const up2 = camera.upVector();
        const hh = b.height * camera.lift * camera.zoom;
        const ox = up2.ux * hh;
        const oy = up2.uy * hh;
        if (b.kind === "yardMast") {
          // A mast is a single post with a lamp head.
          const base = camera.worldToScreen(b.cx, b.cy, 0);
          ctx.strokeStyle = night > 0.5 ? "rgba(150,160,170,0.85)" : "#8a8f96";
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(base.sx, base.sy);
          ctx.lineTo(base.sx + ox, base.sy + oy);
          ctx.stroke();
        } else {
          const half = Math.max(3.5, (b.area > 0 ? Math.sqrt(b.area) / 2 : 6) * camera.zoom);
          const corners: [number, number][] = [
            [-half, -half], [half, -half], [half, half], [-half, half],
          ];
          const scr = corners.map(([dx, dy]) => {
            const p = camera.worldToScreen(b.cx + dx, b.cy + dy, 0);
            return { x: p.sx, y: p.sy, x2: p.sx + ox, y2: p.sy + oy };
          });
          ctx.strokeStyle = night > 0.5 ? "rgba(170,180,190,0.9)" : "#9aa0a6";
          ctx.lineWidth = Math.max(1, 0.55 * camera.zoom * 30);
          ctx.beginPath();
          for (const c of scr) {
            ctx.moveTo(c.x, c.y);
            ctx.lineTo(c.x2, c.y2);
          }
          for (let i = 0; i < scr.length; i += 1) {
            const a = scr[i];
            const nb = scr[(i + 1) % scr.length];
            ctx.moveTo(a.x2, a.y2);
            ctx.lineTo(nb.x2, nb.y2);
          }
          ctx.stroke();
        }
        return;
      }
      if (!b.isLandmark && !b.canopy && !layerOff("details")) drawRoofDetails(ctx, camera, this.region, subject, h, night);
      if (stationRole) this.drawStationRoof(ctx, b, capPts, stationRole, night);
    };

    for (const b of sorted) {
      if (include && !include(b)) continue;
      // Parts are drawn with their parent building (see attachBuildingParts).
      if (b.parent) continue;
      // Volumes mapped inside a baked landmark's outline: the mesh already shows them.
      if (b.hiddenBy && this.meshReady(b.hiddenBy)) continue;
      if (b.mesh && this.meshReady(b.mesh)) {
        if (!layerOff("meshes")) drawBody(b);
        continue;
      }
      // A shell fully covered by its own building:part volumes keeps its identity but is not
      // extruded again: the parts already give the walls, setback and crown.
      if (!b.shellOfParts) drawBody(b);
      // Setback and crown volumes of the same building (OSM building:part) cap the shell.
      if (b.children) {
        for (const child of b.children) drawBody(child);
      }
    }
  }

  /**
   * Seoul Station roof finish read off Esri imagery: the concourse is a pale grey metal roof with a
   * lighter rim, the north block a rooftop car park (asphalt, white bay lines along its long axis).
   */
  /** Bay markings on a bus deck's roof: four stand stalls so the surface reads as a terminal. */
  private drawBusDeckLanes(ctx: CanvasRenderingContext2D, capPts: Pt[], night: number): void {
    if (capPts.length < 4) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const q of capPts) {
      if (q[0] < x0) x0 = q[0];
      if (q[1] < y0) y0 = q[1];
      if (q[0] > x1) x1 = q[0];
      if (q[1] > y1) y1 = q[1];
    }
    const w = x1 - x0;
    const hgt = y1 - y0;
    if (w <= 0 || hgt <= 0) return;
    const bays = 4;
    ctx.save();
    ctx.beginPath();
    this.tracePoly(ctx, capPts, true);
    ctx.clip();
    // The whole roof first, as a deck apron. Painted area is the only lever that has moved the number:
    // across six attempts the deck box measured 0 px when the code path was wrong, 278 with faint
    // stalls, 4,696 with opaque stalls, and 665 when the stall count was halved - so reducing the count
    // cut the painted area by 7x. A full-roof apron maximises it, and the stalls then sit on top.
    ctx.fillStyle = night > 0.45 ? "rgba(150,146,128,0.35)" : "rgba(232,230,220,0.55)";
    ctx.beginPath();
    ctx.rect(x0, y0, w, hgt);
    ctx.fill();
    // Stall fills next, then dividers, so the lines sit on top of the paint. The first version measured
    // only 278 px changed in the deck box at the default view and both reviews said they could not see
    // it, so the paint is now opaque enough to read at 1 px/m: a near-white stall on the grey roof and
    // a dark apron stripe under each stall edge to give the strip an outline the roof tone cannot hide.
    ctx.fillStyle = night > 0.45 ? "rgba(216,196,136,0.72)" : "rgba(255,252,244,0.94)";
    for (let i = 0; i < bays; i++) {
      const bx0 = x0 + (w * (i + 0.06)) / bays;
      const bx1 = x0 + (w * (i + 0.94)) / bays;
      ctx.beginPath();
      ctx.moveTo(bx0, y0 + hgt * 0.16);
      ctx.lineTo(bx1, y0 + hgt * 0.16);
      ctx.lineTo(bx1, y1 - hgt * 0.16);
      ctx.lineTo(bx0, y1 - hgt * 0.16);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = night > 0.45 ? "rgba(90,84,60,0.85)" : "rgba(96,90,72,0.80)";
    ctx.lineWidth = Math.max(1.6, hgt / 16);
    for (let i = 1; i < bays; i++) {
      const x = x0 + (w * i) / bays;
      ctx.beginPath();
      ctx.moveTo(x, y0 + hgt * 0.10);
      ctx.lineTo(x, y1 - hgt * 0.10);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** The surface roads alone: casing, asphalt and centre stripe, in the same order as the ground pass. */
  /** Surface ballast bed, sleeper texture and steel spine, for the ground and the repaint pass alike. */
  private paintGroundTracks(ctx: CanvasRenderingContext2D, palette: ResolvedMapPalette): void {
    const groundTracks = this.surfaceTracks.filter((t) => !t.elev);
    if (groundTracks.length === 0) return;
    ctx.strokeStyle = palette.night > 0.45 ? "#263142" : "#BFB5A3";
    ctx.lineWidth = 6.2;
    for (const tr of groundTracks) {
      this.tracePoly(ctx, tr.pts, false);
      ctx.stroke();
    }
    ctx.save();
    ctx.setLineDash([2.2, 4.2]);
    ctx.strokeStyle = palette.night > 0.45 ? "#39485E" : "#8E8473";
    ctx.lineWidth = 4.4;
    for (const tr of groundTracks) {
      this.tracePoly(ctx, tr.pts, false);
      ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = palette.night > 0.45 ? "#7C93B0" : "#5F5E5A";
    ctx.lineWidth = 1.6;
    for (const tr of groundTracks) {
      this.tracePoly(ctx, tr.pts, false);
      ctx.stroke();
    }
  }

  private paintSurfaceRoads(ctx: CanvasRenderingContext2D, palette: ResolvedMapPalette): void {
    for (const r of this.roads) {
      const w = ROAD_WIDTH_M[r.kind] ?? 12;
      this.tracePoly(ctx, r.pts, false);
      ctx.strokeStyle = palette.roadCasing;
      ctx.lineWidth = w + 2.4;
      ctx.stroke();
      ctx.strokeStyle = w >= 15 ? palette.roadMajor : palette.roadMinor;
      ctx.lineWidth = w;
      ctx.stroke();

      // The centre stripe comes with the asphalt. In the ground pass it was drawn here, so repainting the
      // road after the blocks left the stripe behind those bodies and the review of #428 measured it:
      // "the lane dashes and crosswalk ticks on the avenues are gone too". Same width gate as the ground
      // pass so a repaint and a first paint look identical.
      if (w >= 14) {
        ctx.save();
        ctx.setLineDash([10, 10]);
        ctx.strokeStyle =
          palette.night > 0.45 ? "rgba(255, 224, 150, 0.25)" : "rgba(186, 156, 98, 0.45)";
        // 1.2 px is the ground-pass stroke and reads fine where nothing covers it, but over the repainted
        // asphalt the review of #429 could not make the dashes out at zoom 2.0 ("the avenues now look
        // like blank asphalt ribbons with no lane markings"). The repaint gets a stroke the screen
        // actually shows.
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  private drawStationRoof(
    ctx: CanvasRenderingContext2D,
    b: ExtrudedUrbanBuilding,
    cap: Pt[],
    role: "concourse" | "parking",
    night: number
  ): void {
    ctx.save();
    this.tracePoly(ctx, cap, true);
    ctx.clip();
    if (role === "concourse") {
      ctx.strokeStyle = night > 0.45 ? "rgba(150, 165, 180, 0.6)" : "rgba(214, 214, 210, 0.9)";
      ctx.lineWidth = 2.4;
      this.tracePoly(ctx, cap, true);
      ctx.stroke();
    } else {
      // Bay lines 5 m apart across the long axis of the deck.
      let ax = 1;
      let ay = 0;
      let best = 0;
      for (let i = 0; i < b.pts.length; i++) {
        const p = b.pts[i];
        const q = b.pts[(i + 1) % b.pts.length];
        const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (l > best) {
          best = l;
          ax = (q[0] - p[0]) / l;
          ay = (q[1] - p[1]) / l;
        }
      }
      const [cx, cy] = centroid(cap);
      const r = Math.sqrt(b.area) * 1.2 + 20;
      ctx.strokeStyle = night > 0.45 ? "rgba(170, 180, 190, 0.25)" : "rgba(236, 236, 232, 0.7)";
      ctx.lineWidth = 0.3;
      ctx.beginPath();
      for (let s = -r; s <= r; s += 5) {
        ctx.moveTo(cx + ax * s - ay * r, cy + ay * s + ax * r);
        ctx.lineTo(cx + ax * s + ay * r, cy + ay * s - ax * r);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * Part of the static cache key: the flat extrusion is baked until this mesh arrives, then the
   * baked layer is rebuilt once with the real landmark.
   */
  get landmarkModelsReady(): boolean {
    const library = sharedModelSprites().library;
    for (const b of this.buildings) {
      if (!b.mesh) continue;
      // Start the download, then wait until every replacing mesh has arrived or failed for good.
      library.get(b.mesh.model);
      if (!library.settled(b.mesh.model)) return false;
    }
    return true;
  }

  /**
   * The roofs layer is painted after the blocks, so an over-track hall painted there would cover a
   * nearer landmark that stands in front of it (St Pancras: the Midland Grand Hotel stands in front
   * of the Barlow shed). Baked landmarks nearer the viewer than a hall they adjoin are painted again
   * on top. Decided per bake from depth and distance only; the sprites are already cached.
   */
  private repaintLandmarksOverRoofs(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette
  ): void {
    const halls = this.buildings.filter((b) => b.overTrack && !b.canopy);
    if (halls.length === 0) return;
    const front = this.buildings
      .filter((b) => !b.overTrack && b.mesh && b.meshAt && this.meshReady(b.mesh))
      .filter((b) =>
        halls.some((h) => {
          if (camera.depthOf(h.cx, h.cy) >= camera.depthOf(b.cx, b.cy)) return false;
          const near = Math.sqrt(h.area) + Math.sqrt(b.area) + b.height;
          return Math.hypot(h.cx - b.cx, h.cy - b.cy) < near;
        })
      )
      .sort((a, b) => camera.depthOf(a.cx, a.cy) - camera.depthOf(b.cx, b.cy));
    for (const b of front) this.drawLandmarkMesh(ctx, camera, palette, b.mesh!, b.meshAt!);
  }

  /**
   * Blits a baked landmark mesh under the world-ground transform. The sprite is a screen-space
   * rendering, so only the ground rotation and tilt are cancelled here; its radius is in metres,
   * the unit the ground transform already draws in (same path as the SFO tower).
   */
  private drawLandmarkMesh(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    mesh: UrbanLandmarkMesh,
    at: Pt
  ): void {
    // A mesh whose baked ground plan is smaller than its outline is stretched in plan only: the bake
    // maps metres to pixels, so scaling the draw keeps the height and the materials.
    const plan = mesh.planScale ?? [1, 1];
    const axis = camera.toScreenGround(mesh.axis.east * plan[0], mesh.axis.south * plan[1]);
    const baked = sharedModelSprites().get(mesh.model, {
      angle: Math.atan2(axis.y, axis.x),
      pitch: camera.pitch,
      lift: camera.lift,
      ppm: quantisePpm(Math.min(6, Math.max(0.8, camera.zoom * 2))),
      night: palette.night > 0.35,
      // Floodlit heritage landmark: windows glow at night like other lit models.
      lit: palette.night > 0.35 && mesh.lit !== false,
      // `lit` alone only brightens the glass slot; the stone body still took the plain night dimming
      // (`c *= vec3(0.40, 0.45, 0.58)`), which is why Grand Central read as one of the darkest
      // buildings in its own night view while the Chrysler crown next to it glowed (review: "no
      // facade wash, no glow from its big windows"). `nightLift` is the floodlight the quay cranes
      // use, so a heritage landmark gets the same wash on its stone.
      // 0.3, not 0.55: `nightLift` mixes toward `base * (0.58 + 0.30 * diff)`, which uses the raw
      // material colour. One Vanderbilt's terracotta spandrels are #e2ddd3, so a high lift read as
      // daylight beige against a dark city (review: "the most obvious out-of-place element"). 0.3
      // lifts stone out of the flat night dimming without turning pale materials into daylight.
      nightLift: palette.night > 0.35 && mesh.lit !== false ? 0.3 : 0,
      // A mesh that lists night colours uses them for its pale materials, so stone and terracotta do
      // not stay dawn-bright (One Vanderbilt review).
      colors: palette.night > 0.35 ? mesh.nightColors : undefined,
      shadow: false,
      maxPx: 2048,
    });
    if (!baked) return;
    ctx.save();
    ctx.translate(at[0], at[1]);
    ctx.rotate(-camera.rotation);
    // Stretch the baked sprite across its real outline. The sprite is square and axis-aligned to the
    // camera's ground, so the plan factors scale it before the pitch squash.
    ctx.scale(plan[0], plan[1]);
    ctx.scale(1, 1 / Math.max(0.08, camera.pitch));
    ctx.drawImage(
      baked.sprite as CanvasImageSource,
      -baked.radius,
      -baked.radius,
      baked.radius * 2,
      baked.radius * 2
    );
    ctx.restore();
  }

  /**
   * Round pots, glass railings and the night LEDs on the Seoullo deck. The paths are built once and
   * only shifted by the camera's up vector, so a frame costs a handful of fills.
   * Must run inside the ground transform.
   */
  private drawSeoulloFurniture(
    ctx: CanvasRenderingContext2D,
    up: { ux: number; uy: number },
    palette: ResolvedMapPalette
  ): void {
    if (typeof Path2D === "undefined") return;
    const paths = (this.seoulloPaths ??= buildSeoulloPaths(
      this.seoullo.planters,
      this.seoullo.edges,
      this.seoullo.branchEdges
    ));
    const h = SEOULLO.deckHeightM;
    const night = palette.night;
    const at = (z: number, draw: () => void): void => {
      ctx.save();
      ctx.translate(up.ux * z, up.uy * z);
      draw();
      ctx.restore();
    };
    // Pot walls: the base disc in shade, then the pale concrete rim on top (about 0.9 m tall).
    at(h + 0.02, () => {
      ctx.fillStyle = shade(SEOULLO_POT_RIM, 0.62 * (1 - night * 0.55));
      ctx.fill(paths.pots);
    });
    at(h + POT_HEIGHT_M, () => {
      ctx.fillStyle = shade(SEOULLO_POT_RIM, 1 - night * 0.6);
      ctx.fill(paths.pots);
      ctx.fillStyle = shade(SEOULLO_PLANTING, 1 - night * 0.55);
      ctx.fill(paths.soil);
    });
    // Tree canopies over the large pots.
    at(h + POT_HEIGHT_M + 2.4, () => {
      ctx.fillStyle = shade(SEOULLO_CANOPY, 1 - night * 0.55);
      ctx.fill(paths.canopies);
    });
    // Glass railing: a thin pale top rail along both deck edges.
    at(h + SEOULLO.railHeightM, () => {
      ctx.strokeStyle = night > 0.45 ? "rgba(150, 175, 205, 0.45)" : "rgba(232, 238, 240, 0.8)";
      ctx.lineWidth = 0.3;
      ctx.stroke(paths.edges);
      ctx.stroke(paths.branchEdges);
    });
    // Night: a thin blue LED ring at the base of each lit pot (551 of the 645 pots per the city).
    // The MVRDV dusk photograph shows separate rings on a dark deck, so the halo stays tight around
    // each ring (narrower than the gap between pots) and the deck edge only carries a faint line.
    if (night > 0.2) {
      const k = Math.min(1, (night - 0.2) / 0.5);
      at(h + 0.05, () => {
        ctx.strokeStyle = `rgba(${SEOULLO_LED_RGB}, ${SEOULLO_LED.haloAlpha * k})`;
        ctx.lineWidth = SEOULLO_LED.haloWidthM;
        ctx.stroke(paths.litRings);
        ctx.strokeStyle = `rgba(${SEOULLO_LED_RGB}, ${SEOULLO_LED.ringAlpha * k})`;
        ctx.lineWidth = SEOULLO_LED.ringWidthM;
        ctx.stroke(paths.litRings);
        ctx.strokeStyle = `rgba(${SEOULLO_LED_RGB}, ${SEOULLO_LED.edgeAlpha * k})`;
        ctx.lineWidth = SEOULLO_LED.edgeWidthM;
        ctx.stroke(paths.edges);
      });
    }
  }

  /** Station-floor footbridge (OSM `level`) in a scene whose concourse roof gets its own late pass. */
  private isStationPassage(b: ProjectedPoly): boolean {
    return (
      Boolean(b.level) && this.overTrackCount > 0 && (b.kind === "footway" || b.kind === "pedestrian")
    );
  }

  /**
   * Station-floor passages: grey walkway at footbridge height, with a roof box on the segments OSM
   * marks `covered=yes`. Baked into the static roof layer before the concourse roofs, so the taller
   * concourse hides them where it stands in front, as it does in reality.
   */
  private drawStationPassages(ctx: CanvasRenderingContext2D, camera: DioramaCamera, palette: ResolvedMapPalette): void {
    const passages = this.bridges.filter((b) => this.isStationPassage(b));
    if (passages.length === 0) return;
    const up = camera.upVector();
    const lift = (b: ProjectedPoly, z: number): void => {
      ctx.beginPath();
      b.pts.forEach((p, i) =>
        i === 0 ? ctx.moveTo(p[0] + up.ux * z, p[1] + up.uy * z) : ctx.lineTo(p[0] + up.ux * z, p[1] + up.uy * z)
      );
    };
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(10, 18, 28, 0.22)";
    ctx.lineWidth = FOOTBRIDGE_WIDTH_M + 3;
    for (const b of passages) {
      lift(b, 0);
      ctx.stroke();
    }
    for (const b of passages) {
      lift(b, FOOTBRIDGE_HEIGHT_M);
      ctx.strokeStyle = palette.bridgeDeck;
      ctx.lineWidth = FOOTBRIDGE_WIDTH_M;
      ctx.stroke();
      if (!b.covered) continue;
      // Walls, then the roof slab of the enclosed corridor.
      ctx.strokeStyle = shade(palette.bridgeDeck, 0.72);
      for (let z = FOOTBRIDGE_HEIGHT_M + 0.6; z < FOOTBRIDGE_HEIGHT_M + COVERED_PASSAGE_HEIGHT_M; z += 0.6) {
        lift(b, z);
        ctx.stroke();
      }
      lift(b, FOOTBRIDGE_HEIGHT_M + COVERED_PASSAGE_HEIGHT_M);
      ctx.strokeStyle = shade(palette.bridgeDeck, 0.9);
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * True when the old station stands between the viewer and the nearest point of the Seoullo deck
   * (ground direction toward the viewer from the camera). Cheap: one point and one dot product.
   */
  private seoul284InFrontOfDeck(camera: DioramaCamera): boolean {
    if (!this.replacesSeoul284) return false;
    const near = this.seoul284DeckPoint;
    if (!near) return false;
    const t = camera.towardViewer();
    return (near[0] - this.seoul284.x) * t.vx + (near[1] - this.seoul284.y) * t.vy < 0;
  }

  /** Point of the Seoullo centre line nearest the old station, decided once. */
  private get seoul284DeckPoint(): Pt | null {
    if (this.seoul284DeckPointCache !== undefined) return this.seoul284DeckPointCache;
    let best: Pt | null = null;
    let bestD = Infinity;
    for (const b of this.bridges) {
      if (!isSeoulloName(b.name)) continue;
      for (let i = 1; i < b.pts.length; i++) {
        const [ax, ay] = b.pts[i - 1];
        const dx = b.pts[i][0] - ax;
        const dy = b.pts[i][1] - ay;
        const l2 = dx * dx + dy * dy;
        const t = l2 > 0 ? Math.min(1, Math.max(0, ((this.seoul284.x - ax) * dx + (this.seoul284.y - ay) * dy) / l2)) : 0;
        const p: Pt = [ax + dx * t, ay + dy * t];
        const d = Math.hypot(p[0] - this.seoul284.x, p[1] - this.seoul284.y);
        if (d < bestD) {
          bestD = d;
          best = p;
        }
      }
    }
    // Only a deck that actually passes the building matters (the mesh is about 140 m long).
    this.seoul284DeckPointCache = bestD < 120 ? best : null;
    return this.seoul284DeckPointCache;
  }

  /**
   * Fill a footprint with its courtyard rings cut out (OSM multipolygon inner rings), even
   * under the default nonzero fill rule: the inner rings are traced the other way round.
   */
  private fillPoly(ctx: CanvasRenderingContext2D, pts: readonly Pt[], holes?: readonly Pt[][]): void {
    this.tracePoly(ctx, pts, true);
    if (holes && holes.length > 0) {
      for (const hole of holes) {
        if (hole.length < 3) continue;
        const forward = signedArea(hole) * signedArea(pts) > 0;
        const ring = forward ? [...hole].reverse() : hole;
        ctx.moveTo(ring[0][0], ring[0][1]);
        for (let i = 1; i < ring.length; i++) ctx.lineTo(ring[i][0], ring[i][1]);
        ctx.closePath();
      }
    }
    ctx.fill();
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

/** Pale concrete pot rims and deck tone of the press photographs (impression, not a measured colour). */
const SEOULLO_POT_RIM = "#dcdad3";
const SEOULLO_PLANTING = "#6e9850";
const SEOULLO_CANOPY = "#4f8a46";
/**
 * Saturated LED blue of the night photograph (impression, not a measured colour). Kept a deep
 * ultramarine so it does not merge with the pale blue-white of the lit tracks.
 */
export const SEOULLO_LED_RGB = "52, 86, 255";
/**
 * Night LED strokes, in metres. The ring hugs the pot base (SEOULLO_LED.ringOffsetM out from the
 * wall) and the halo reaches only a quarter metre past it, so rings of pots more than about half a
 * metre apart stay separate. Pots packed at the 0.3 m minimum gap touch, as the tight clusters do in
 * the photograph. PR15 used a 2.2 m glow on every ring and both deck edges, which fused the deck
 * into one neon band.
 */
export const SEOULLO_LED = {
  ringOffsetM: 0.08,
  ringWidthM: 0.2,
  ringAlpha: 0.85,
  haloWidthM: 0.5,
  haloAlpha: 0.12,
  edgeWidthM: 0.15,
  edgeAlpha: 0.3,
} as const;
/** Generic footbridge deck: no per-bridge width or height in the map data. */
/** Outer rings of the Seoul Station relation (OSM relation 7307085, see osm_station_buildings.py). */
const SEOUL_STATION_RELATION = /relation 7307085/;

/**
 * Roof role of each Seoul Station ring. Esri imagery shows the northernmost ring as a rooftop car
 * park and the concourse over the tracks as a pale grey roof; the relation carries no roof tags.
 */
function seoulStationRoofRoles<T extends { name: string; cy: number }>(
  buildings: readonly T[]
): Map<T, "concourse" | "parking"> {
  const rings = buildings.filter((b) => SEOUL_STATION_RELATION.test(b.name));
  const roles = new Map<T, "concourse" | "parking">();
  if (rings.length === 0) return roles;
  // World y grows southward: the smallest centroid y is the north block.
  const north = rings.reduce((a, b) => (b.cy < a.cy ? b : a));
  for (const r of rings) roles.set(r, r === north && rings.length > 1 ? "parking" : "concourse");
  return roles;
}

function stationRoofColor(role: "concourse" | "parking", night: number): string {
  // Esri imagery: concourse roof about #ADADAB, rooftop car park about #8A8A88.
  if (role === "parking") return night > 0.45 ? "#3a4048" : "#8a8a88";
  return night > 0.45 ? "#56606c" : "#adadab";
}

/** Deck height of an elevated way: Seoullo 16 m, footbridges 7 m, road decks 9 m. */
function bridgeDeckHeight(b: { name: string; kind: string; seoulloBranch?: boolean }): number {
  // Seoullo 7017 is a former road viaduct, 16 m up (MVRDV; Seoul lists 17 m at its highest).
  // Its branches leave the deck at deck level toward stairs, lifts and buildings.
  if (isSeoulloName(b.name) || b.seoulloBranch) return SEOULLO.deckHeightM;
  return b.kind === "pedestrian" || b.kind === "footway" ? FOOTBRIDGE_HEIGHT_M : 9;
}

/**
 * Grow a polygon outward from its centroid by `metres`. Used for a baked landmark mesh, whose sprite
 * is drawn wider than its OSM footprint, so the occlusion prism matches what is actually painted.
 */
function expandRing(ring: readonly Pt[], metres: number): Pt[] {
  let cx = 0;
  let cy = 0;
  for (const p of ring) {
    cx += p[0];
    cy += p[1];
  }
  cx /= Math.max(1, ring.length);
  cy /= Math.max(1, ring.length);
  return ring.map(([x, y]) => {
    const dx = x - cx;
    const dy = y - cy;
    const len = Math.hypot(dx, dy) || 1;
    return [x + (dx / len) * metres, y + (dy / len) * metres] as Pt;
  });
}

const FOOTBRIDGE_WIDTH_M = 6;
const FOOTBRIDGE_HEIGHT_M = 7;
/** Wall height of a roofed station passage (impression; OSM gives no height). */
const COVERED_PASSAGE_HEIGHT_M = 3;
/** Pot wall height: photographs show knee-to-waist pots; no official figure was found. */
const POT_HEIGHT_M = 0.9;

interface SeoulloPaths {
  pots: Path2D;
  soil: Path2D;
  canopies: Path2D;
  litRings: Path2D;
  edges: Path2D;
  branchEdges: Path2D;
}

function buildSeoulloPaths(
  planters: readonly SeoulloPlanter[],
  edges: readonly Pt[][],
  branchEdges: readonly Pt[][]
): SeoulloPaths {
  const circle = (path: Path2D, x: number, y: number, r: number): void => {
    path.moveTo(x + r, y);
    path.arc(x, y, r, 0, Math.PI * 2);
  };
  const pots = new Path2D();
  const soil = new Path2D();
  const canopies = new Path2D();
  const litRings = new Path2D();
  for (const p of planters) {
    circle(pots, p.x, p.y, p.r);
    circle(soil, p.x, p.y, Math.max(0.2, p.r - 0.18));
    if (p.tree) circle(canopies, p.x, p.y, p.r * 0.95);
    if (p.lit) circle(litRings, p.x, p.y, p.r + SEOULLO_LED.ringOffsetM);
  }
  const linePath = (lines: readonly Pt[][]): Path2D => {
    const path = new Path2D();
    for (const line of lines) {
      line.forEach((p, i) => (i === 0 ? path.moveTo(p[0], p[1]) : path.lineTo(p[0], p[1])));
    }
    return path;
  };
  return { pots, soil, canopies, litRings, edges: linePath(edges), branchEdges: linePath(branchEdges) };
}
