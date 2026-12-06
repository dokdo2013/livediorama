import { LocalProjection } from "../core/projection";
import type { DioramaCamera } from "../core/camera";
import type { ResolvedMapPalette } from "./palette";
import type { ShadowCast } from "./diorama/sun";
import { pickLocale } from "../i18n";
import { quantisePpm, sharedModelSprites } from "./models/sprites";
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
import type { CalloutTarget } from "./diorama/callout";
import { resolveNonOverlappingLabels, type LabelCandidate } from "./vessel-sprites";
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
}

export type AirportLiveryProfile = "icn" | "sfo" | "eu" | "me" | "global";

export interface AirportMapData {
  scene: string;
  domain: "aviation";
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
    roads: OsmPolygon[];
    parking?: OsmPolygon[];
    parks: OsmPolygon[];
    buildings: OsmPolygon[];
    gates: AirportGateFeature[];
  };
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
}

interface ParkedGateStand {
  x: number;
  y: number;
  headingRad: number;
  tailColor: string;
  fuselageColor: string;
  heavy: boolean;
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

const ICN_LIVERIES: ReadonlyArray<{ fuselage: string; tail: string; heavy: boolean }> = [
  { fuselage: "#5ABCE6", tail: "#0E4DA4", heavy: true },  // Korean Air widebody
  { fuselage: "#5ABCE6", tail: "#0E4DA4", heavy: false }, // Korean Air narrowbody
  { fuselage: "#F4F3EE", tail: "#C93232", heavy: true },  // Asiana widebody
  { fuselage: "#FFFFFF", tail: "#FF5A00", heavy: false }, // Jeju Air
  { fuselage: "#FFFFFF", tail: "#9CC924", heavy: false }, // Jin Air
  { fuselage: "#FFFFFF", tail: "#D9232E", heavy: false }, // T'way Air
  { fuselage: "#FFFFFF", tail: "#C89B3C", heavy: true },  // Emirates / Singapore
  { fuselage: "#F5F8FC", tail: "#0B2D6E", heavy: true },  // Lufthansa / ANA / Delta
  { fuselage: "#ECE7DD", tail: "#4D148C", heavy: true },  // Cargo
];

const SFO_LIVERIES: ReadonlyArray<{ fuselage: string; tail: string; heavy: boolean }> = [
  { fuselage: "#F7F9FC", tail: "#005DAA", heavy: true },  // United Airlines widebody (B77W/B789)
  { fuselage: "#F7F9FC", tail: "#005DAA", heavy: false }, // United Airlines narrowbody (B738/B38M)
  { fuselage: "#FFFFFF", tail: "#01426A", heavy: false }, // Alaska Airlines
  { fuselage: "#F5F8FC", tail: "#003366", heavy: false }, // Delta Air Lines
  { fuselage: "#FFFFFF", tail: "#C8102E", heavy: false }, // American / Air Canada
  { fuselage: "#5ABCE6", tail: "#0E4DA4", heavy: true },  // Korean Air (ICN-SFO)
  { fuselage: "#FFFFFF", tail: "#C89B3C", heavy: true },  // Singapore Airlines (SIN-SFO)
  { fuselage: "#F5F8FC", tail: "#0B2D6E", heavy: true },  // Lufthansa / ANA / British Airways
  { fuselage: "#304CB2", tail: "#E51D23", heavy: false }, // Southwest Airlines
];

const EU_LIVERIES: ReadonlyArray<{ fuselage: string; tail: string; heavy: boolean }> = [
  { fuselage: "#F7F9FC", tail: "#075AAA", heavy: true },  // British Airways widebody
  { fuselage: "#F7F9FC", tail: "#075AAA", heavy: false }, // British Airways A320
  { fuselage: "#FFFFFF", tail: "#C8102E", heavy: true },  // Virgin Atlantic / Swiss / Austrian
  { fuselage: "#F5F8FC", tail: "#0B2D6E", heavy: false }, // Lufthansa / Air France
  { fuselage: "#FFFFFF", tail: "#D71921", heavy: true },  // Emirates / Qantas
  { fuselage: "#5ABCE6", tail: "#0E4DA4", heavy: true },  // Korean Air / KLM
  { fuselage: "#FFFFFF", tail: "#FF6600", heavy: false }, // easyJet / European LCC
];

const ME_LIVERIES: ReadonlyArray<{ fuselage: string; tail: string; heavy: boolean }> = [
  { fuselage: "#FFFFFF", tail: "#D71921", heavy: true },  // Emirates A380 flagship
  { fuselage: "#FFFFFF", tail: "#D71921", heavy: true },  // Emirates B77W
  { fuselage: "#F7F9FC", tail: "#0072CE", heavy: false }, // flydubai B738/B38M
  { fuselage: "#F7F9FC", tail: "#5C0632", heavy: true },  // Qatar / Gulf widebody
  { fuselage: "#F4EFE6", tail: "#B38A3E", heavy: true },  // Etihad / Singapore
  { fuselage: "#F5F8FC", tail: "#075AAA", heavy: true },  // British Airways / Lufthansa
  { fuselage: "#5ABCE6", tail: "#0E4DA4", heavy: true },  // Korean Air
];

const LIVERY_PROFILES: Record<AirportLiveryProfile, ReadonlyArray<{ fuselage: string; tail: string; heavy: boolean }>> = {
  icn: ICN_LIVERIES,
  sfo: SFO_LIVERIES,
  eu: EU_LIVERIES,
  me: ME_LIVERIES,
  global: [...EU_LIVERIES.slice(0, 4), ...SFO_LIVERIES.slice(0, 3), ...ICN_LIVERIES.slice(0, 2)],
};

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
  private readonly water: Pt[][];
  private readonly runways: ProjectedRunway[];
  private readonly taxiways: Pt[][];
  private readonly aprons: Pt[][];
  private readonly jetBridges: { pts: Pt[]; closed: boolean }[];
  private readonly roads: Pt[][];
  private readonly parking: Pt[][];
  private readonly parks: Pt[][];
  private readonly buildings: ExtrudedAirportBuilding[];
  private readonly gates: Pt[];
  private readonly parkedStands: ParkedGateStand[];
  private readonly gseLoops: GseLoop[];
  private readonly towerPos: Pt;
  private readonly towerHeight: number;
  private readonly landmarks: ProjectedLandmark[];

  constructor(data: AirportMapData, projection: LocalProjection) {
    this.sceneId = data.scene;
    this.liveryProfile =
      data.liveryProfile ??
      (data.scene === "incheon-airport"
        ? "icn"
        : data.scene === "san-francisco-airport"
          ? "sfo"
          : "global");
    const toWorld = (pts: [number, number][]): Pt[] =>
      pts.map(([lon, lat]) => {
        const p = projection.lonLatToWorld(lon, lat);
        return [p.x, p.y];
      });

    this.water = (data.layers.water ?? [])
      .filter((w) => w.pts && w.pts.length >= 4)
      .map((w) => toWorld(w.pts));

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

    this.taxiways = (data.layers.taxiways ?? [])
      .filter((t) => t.pts && t.pts.length >= 2)
      .map((t) => toWorld(t.pts));

    this.aprons = (data.layers.aprons ?? [])
      .filter((a) => a.pts && a.pts.length >= 4)
      .map((a) => toWorld(a.pts));

    this.jetBridges = (data.layers.jetBridges ?? [])
      .filter((j) => j.pts && j.pts.length >= 2)
      .map((j) => ({ pts: toWorld(j.pts), closed: Boolean(j.closed) }));

    this.roads = (data.layers.roads ?? [])
      .filter((r) => r.pts && r.pts.length >= 2)
      .map((r) => toWorld(r.pts));

    this.parking = (data.layers.parking ?? [])
      .filter((p) => p.pts && p.pts.length >= 4)
      .map((p) => toWorld(p.pts));

    this.parks = (data.layers.parks ?? [])
      .filter((p) => p.pts && p.pts.length >= 4)
      .map((p) => toWorld(p.pts));

    this.buildings = (data.layers.buildings ?? [])
      .filter((b) => b.pts && b.pts.length >= 4)
      .map((b) => {
        const ring = openRing(toWorld(b.pts));
        const area = Math.abs(signedArea(ring));
        const [cx, cy] = centroid(ring);
        const kind = (b.kind ?? "yes").toLowerCase();
        const name = b.name ?? "";
        const isTower = kind === "tower" || name.toLowerCase().includes("tower");
        const isTerminal =
          kind === "terminal" ||
          kind === "transportation" ||
          name.toLowerCase().includes("terminal") ||
          name.toLowerCase().includes("concourse") ||
          area > 18000;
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
        return {
          pts: ring,
          cx,
          cy,
          height,
          kind,
          name,
          seed: hash01(cx, cy),
          isTerminal,
          isTower,
        };
      });

    this.gates = (data.layers.gates ?? []).map((g) => {
      const p = projection.lonLatToWorld(g.pt[0], g.pt[1]);
      return [p.x, p.y];
    });

    this.landmarks = (data.landmarks ?? []).map((lm) => {
      const p = projection.lonLatToWorld(lm.lon, lm.lat);
      return { ...lm, x: p.x, y: p.y };
    });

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

    // Animated Apron GSE (Ground Support Equipment) loops around terminal aprons
    this.gseLoops = this.buildGseLoops(projection);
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

  private buildParkedStands(): ParkedGateStand[] {
    const stands: ParkedGateStand[] = [];
    const terminalCenters = this.buildings
      .filter((b) => b.isTerminal)
      .map((b) => [b.cx, b.cy] as Pt);

    const isIcn = this.liveryProfile === "icn";
    const isSfo = this.liveryProfile === "sfo";
    const paletteSet = LIVERY_PROFILES[this.liveryProfile] ?? LIVERY_PROFILES.global;

    // T2 is north of the concourse (smaller y in local meters) at ICN; T3/Intl G is north at SFO
    const t2ThresholdY =
      this.landmarks.find((l) => l.id === "icn-concourse")?.y ?? -200;
    const sfoCenterY = this.towerPos[1];

    for (let i = 0; i < this.gates.length; i++) {
      const [gx, gy] = this.gates[i];
      // Enforce >= 72m separation so parked aircraft fill terminal gates cleanly without overlap
      if (stands.some((s) => Math.hypot(s.x - gx, s.y - gy) < 72)) continue;
      if (hash01(gx * 0.13, gy * 0.17) < 0.18) continue;

      let nearCx = gx;
      let nearCy = gy - 40;
      let bestD = Infinity;
      for (const [tx, ty] of terminalCenters) {
        const d = Math.hypot(tx - gx, ty - gy);
        if (d < bestD) {
          bestD = d;
          nearCx = tx;
          nearCy = ty;
        }
      }
      const ang = Math.atan2(nearCy - gy, nearCx - gx);
      const r = hash01(gx * 0.31, gy * 0.23);
      let livery = paletteSet[Math.floor(r * paletteSet.length)];
      if (isIcn && gy < t2ThresholdY - 250) {
        // ICN Terminal 2 (north): predominantly Korean Air SkyTeam blue widebodies + Delta/AF/KLM
        livery = r < 0.68 ? ICN_LIVERIES[r < 0.45 ? 0 : 1] : ICN_LIVERIES[7];
      } else if (isSfo && gy < sfoCenterY) {
        // SFO Terminal 3 & International G (north): United Airlines flagship hub + Star Alliance widebodies
        livery = r < 0.64 ? SFO_LIVERIES[r < 0.42 ? 0 : 1] : SFO_LIVERIES[r < 0.82 ? 7 : 6];
      }

      stands.push({
        x: gx - Math.cos(ang) * 26,
        y: gy - Math.sin(ang) * 26,
        headingRad: ang,
        fuselageColor: livery.fuselage,
        tailColor: livery.tail,
        heavy: livery.heavy,
      });
      if (stands.length >= 48) break;
    }
    return stands;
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
        // Cargo Terminal Ramp service corridor
        [
          [126.4478, 37.4658],
          [126.4518, 37.4674],
          [126.4535, 37.4702],
          [126.4492, 37.4692],
          [126.4478, 37.4658],
        ],
      ];
      worldRoutes = icnRoutes.map(toPts);
    } else {
      // Data-driven apron GSE loops derived from largest terminal building perimeters
      const terminals = this.buildings
        .filter((b) => b.isTerminal)
        .sort((a, b) => Math.abs(signedArea(b.pts)) - Math.abs(signedArea(a.pts)))
        .slice(-4);
      for (const b of terminals) {
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (const [x, y] of b.pts) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
        const pad = 28;
        worldRoutes.push([
          [minX - pad, minY - pad],
          [maxX + pad, minY - pad],
          [maxX + pad, maxY + pad],
          [minX - pad, maxY + pad],
          [minX - pad, minY - pad],
        ]);
      }
    }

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
    grad.addColorStop(0, palette.land);
    grad.addColorStop(0.76, palette.land);
    grad.addColorStop(1, palette.seaMid);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, camera.viewportW, camera.viewportH);
  }

  drawStatic(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    cast: ShadowCast
  ): void {
    ctx.save();
    this.drawBackdrop(ctx, camera, palette);

    camera.applyGroundTransform(ctx);

    // 1. Coastal canals & retention water ponds
    if (this.water.length > 0) {
      ctx.fillStyle = palette.seaMid;
      ctx.strokeStyle = palette.seaShallow;
      ctx.lineWidth = 2.5;
      for (const w of this.water) {
        this.tracePoly(ctx, w, true);
        ctx.fill();
        ctx.stroke();
      }
    }

    // 2. Airfield grass shoulders & green medians
    ctx.fillStyle = palette.park;
    for (const p of this.parks) {
      this.tracePoly(ctx, p, true);
      ctx.fill();
    }

    // 3. Airport parking decks & lots (with subtle bay striping)
    if (this.parking.length > 0) {
      ctx.fillStyle = shade(palette.portYard, palette.night > 0.45 ? 0.92 : 0.96);
      ctx.strokeStyle = palette.landStroke;
      ctx.lineWidth = 1.4;
      for (const pk of this.parking) {
        this.tracePoly(ctx, pk, true);
        ctx.fill();
        ctx.stroke();
      }
    }

    // 4. Concrete terminal aprons with crisp slab borders
    ctx.fillStyle = palette.portYard;
    ctx.strokeStyle = palette.landStroke;
    ctx.lineWidth = 2.2;
    for (const a of this.aprons) {
      this.tracePoly(ctx, a, true);
      ctx.fill();
      ctx.stroke();
    }

    // 5. Airport access expressways (Yeongjong / Incheon Bridge approaches)
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const r of this.roads) {
      this.tracePoly(ctx, r, false);
      ctx.strokeStyle = palette.roadCasing;
      ctx.lineWidth = 18;
      ctx.stroke();
      ctx.strokeStyle = palette.roadMajor;
      ctx.lineWidth = 13.5;
      ctx.stroke();
    }

    // 6. Taxiway network (asphalt shoulders + paved surface + ICAO yellow centerlines)
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = palette.night > 0.45 ? "#263345" : "#A6A197";
    ctx.lineWidth = 24;
    for (const t of this.taxiways) {
      this.tracePoly(ctx, t, false);
      ctx.stroke();
    }
    ctx.strokeStyle =
      palette.night > 0.45 ? "rgba(245, 198, 72, 0.58)" : "rgba(218, 168, 38, 0.85)";
    ctx.lineWidth = 2.4;
    for (const t of this.taxiways) {
      this.tracePoly(ctx, t, false);
      ctx.stroke();
    }

    // 7. 4 Parallel Runways with painted runway numbers, piano-key thresholds & hold-short bars
    for (const r of this.runways) {
      this.drawRunway(ctx, r, palette);
    }

    // 8. Gate nose-in T-bar lead-in markings
    if (this.gates.length > 0) {
      ctx.fillStyle =
        palette.night > 0.45 ? "rgba(255, 214, 118, 0.58)" : "rgba(218, 168, 38, 0.78)";
      for (const [gx, gy] of this.gates) {
        ctx.beginPath();
        ctx.arc(gx, gy, 3.0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 9. Elevated Jet Bridges (85 real OSM passenger boarding bridges)
    this.drawJetBridges(ctx, camera, palette, cast);

    // 10. Docked turnaround aircraft parked nose-in at T1 / Concourse / T2 gates
    this.drawParkedAircraft(ctx, camera, palette, cast);

    // 11. Sun-shadowed 2.5D extruded T1, Concourse, T2, hangars & Control Tower
    this.drawExtrudedBuildings(ctx, camera, palette, cast);
    this.drawSignatureControlTower(ctx, camera, palette, cast);

    ctx.restore();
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
    ctx.strokeStyle = palette.night > 0.45 ? "#1F2B3C" : "#898882";
    ctx.lineWidth = rw + 18;
    ctx.stroke();

    // Main runway asphalt (cleanly masks taxiway centerlines crossing onto runway)
    ctx.strokeStyle = palette.night > 0.45 ? "#131C2A" : "#495059";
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

  private drawJetBridges(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    cast: ShadowCast
  ): void {
    if (this.jetBridges.length === 0) return;
    const up = camera.upVector();
    const liftM = 6;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // Shadow on apron
    ctx.strokeStyle = "rgba(10, 18, 28, 0.26)";
    ctx.lineWidth = 6.2;
    ctx.beginPath();
    for (const jb of this.jetBridges) {
      for (let i = 0; i < jb.pts.length; i++) {
        const px = jb.pts[i][0] + cast.dx * liftM;
        const py = jb.pts[i][1] + cast.dy * liftM;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
    }
    ctx.stroke();

    // Elevated white/silver boarding corridor
    ctx.translate(up.ux * liftM, up.uy * liftM);
    ctx.strokeStyle = palette.night > 0.45 ? "#4C6280" : "#DCD7CD";
    ctx.lineWidth = 5.4;
    ctx.stroke();
    ctx.strokeStyle = palette.night > 0.45 ? "#89A9CC" : "#F8F6F0";
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    for (const jb of this.jetBridges) {
      for (let i = 0; i < jb.pts.length; i++) {
        if (i === 0) ctx.moveTo(jb.pts[i][0], jb.pts[i][1]);
        else ctx.lineTo(jb.pts[i][0], jb.pts[i][1]);
      }
    }
    ctx.stroke();
    ctx.restore();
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
      const sz = s.heavy ? 40 : 30;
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
      ctx.fillStyle = s.tailColor;
      ctx.fillRect(-sz * 0.84, -sz * 0.09, sz * 0.28, sz * 0.18);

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
    const wide = lib.get("aircraft-b77w");
    const narrow = lib.get("aircraft-a321");
    return Boolean(wide && narrow);
  }

  /** Aircraft parked at the gates as real 3D models (screen space, call after the static layer). */
  drawParkedModels(ctx: CanvasRenderingContext2D, camera: DioramaCamera, palette: ResolvedMapPalette): void {
    if (!this.parkedModelsReady) return;
    const sprites = sharedModelSprites();
    const night = palette.night > 0.35;
    const ppm = quantisePpm(Math.min(8, Math.max(0.6, camera.zoom * 2)));
    const order = [...this.parkedStands].sort((a, b) => camera.depthOf(a.x, a.y) - camera.depthOf(b.x, b.y));
    for (const s of order) {
      const p = camera.worldToScreen(s.x, s.y);
      if (p.sx < -160 || p.sx > camera.viewportW + 160 || p.sy < -160 || p.sy > camera.viewportH + 160) continue;
      const d = camera.toScreenGround(Math.cos(s.headingRad), Math.sin(s.headingRad));
      const baked = sprites.get(s.heavy ? "aircraft-b77w" : "aircraft-a321", {
        angle: Math.atan2(d.y, d.x),
        pitch: camera.pitch,
        lift: camera.lift,
        ppm,
        colors: { fuselage: s.fuselageColor, tail: s.tailColor, tailAccent: s.tailColor },
        livery: `${s.fuselageColor}${s.tailColor}`,
        night,
      });
      if (!baked) continue;
      const sz = baked.radius * 2 * camera.zoom;
      ctx.drawImage(baked.sprite as CanvasImageSource, p.sx - sz / 2, p.sy - sz / 2, sz, sz);
    }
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
    cast: ShadowCast
  ): void {
    const [tx, ty] = this.towerPos;
    const up = camera.upVector();
    const h = this.towerHeight;
    const rBase = 12;
    const rCab = 21;

    ctx.save();
    // Long dramatic sun shadow of the 100m tower
    ctx.strokeStyle = `rgba(10, 18, 28, ${(0.36 * cast.strength).toFixed(2)})`;
    ctx.lineWidth = rBase * 1.4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(tx + cast.dx * h, ty + cast.dy * h);
    ctx.stroke();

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

  /**
   * Animated per-frame lighting & airfield life:
   * - Apron floodlight pools at night
   * - Runway edge lights, threshold red/green bars, 4-lamp PAPI, sequenced ALS rabbit strobes
   * - Rotating green/white ATC tower airport beacon
   * - Animated miniature GSE apron vehicles with amber hazard beacons
   */
  drawProps(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    nowSec: number
  ): void {
    const nightGlow = Math.max(palette.night, palette.dusk * 0.72);

    // 1. Animated Apron GSE vehicles (day & night)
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
        ctx.rotate(pt.angRad + camera.rotation);
        const len = Math.max(4.5, Math.min(9.5, 11 * camera.zoom));
        const wid = Math.max(2.4, Math.min(4.6, 5 * camera.zoom));
        ctx.fillStyle = gse.color;
        ctx.beginPath();
        ctx.roundRect(-len / 2, -wid / 2, len, wid, 1);
        ctx.fill();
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

    if (nightGlow < 0.1) return;

    ctx.save();

    // 2. Warm apron floodlight pools along terminal stands
    for (let i = 0; i < this.parkedStands.length; i += 2) {
      const s = this.parkedStands[i];
      const p = camera.worldToScreen(s.x, s.y, 0);
      if (p.sx < -80 || p.sx > camera.viewportW + 80 || p.sy < -80 || p.sy > camera.viewportH + 80) {
        continue;
      }
      const rad = Math.max(20, Math.min(55, 85 * camera.zoom));
      const g = ctx.createRadialGradient(p.sx, p.sy, 2, p.sx, p.sy, rad);
      g.addColorStop(0, `rgba(255, 224, 152, ${(0.20 * nightGlow).toFixed(3)})`);
      g.addColorStop(1, "rgba(255, 224, 152, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(p.sx, p.sy, rad, rad * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
    }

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
          ctx.fillStyle = col;
          ctx.globalAlpha = 0.24 * nightGlow;
          ctx.beginPath();
          ctx.arc(p.sx, p.sy, 4.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 0.92 * nightGlow;
          ctx.beginPath();
          ctx.arc(p.sx, p.sy, 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Threshold green/red bar lights
      for (const endPt of [r.start, r.end]) {
        for (let k = -2; k <= 2; k++) {
          const p = camera.worldToScreen(
            endPt[0] + (-sin * k * r.widthM) * 0.22,
            endPt[1] + (cos * k * r.widthM) * 0.22,
            1
          );
          ctx.fillStyle = endPt === r.start ? "#4ADE9B" : "#FF6B5E";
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

      // Sequenced ALS rabbit approach strobes at both approach corridors
      const rabbitIdx = Math.floor(nowSec * 10) % 7;
      for (const dir of [-1, 1]) {
        const anchor = dir === -1 ? r.start : r.end;
        for (let k = 1; k <= 7; k++) {
          const dist = k * 85;
          const wx = anchor[0] + dir * cos * dist;
          const wy = anchor[1] + dir * sin * dist;
          const p = camera.worldToScreen(wx, wy, 2);
          const isFlash = 7 - k === rabbitIdx;
          ctx.fillStyle = isFlash ? "#FFFFFF" : "#7CCDE0";
          ctx.globalAlpha = (isFlash ? 0.98 : 0.34) * nightGlow;
          ctx.beginPath();
          ctx.arc(p.sx, p.sy, isFlash ? 3.4 : 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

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

  drawOverhead(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette
  ): void {
    const candidates: LabelCandidate[] = [];
    ctx.save();
    ctx.font = '600 11px "IBM Plex Sans", "IBM Plex Sans KR", sans-serif';
    for (const lm of this.landmarks) {
      const z =
        lm.kind === "station"
          ? this.towerHeight + 16
          : lm.kind === "terminal" || lm.kind === "concourse"
            ? 34
            : 6;
      const p = camera.worldToScreen(lm.x, lm.y, z);
      if (p.sx < 40 || p.sx > camera.viewportW - 40 || p.sy < 40 || p.sy > camera.viewportH - 40) {
        continue;
      }
      const text = pickLocale(lm.en, lm.ko);
      const tw = ctx.measureText(text).width + 14;
      candidates.push({
        id: lm.id,
        text,
        px: p.sx,
        py: p.sy,
        width: tw,
        height: 19,
        priority: lm.kind === "terminal" || lm.kind === "concourse" ? 550 : lm.kind === "station" ? 480 : 320,
        isSelected: false,
      });
    }

    const placed = resolveNonOverlappingLabels(candidates, 8);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const lbl of placed) {
      ctx.fillStyle =
        palette.night > 0.45 ? "rgba(14, 24, 38, 0.86)" : "rgba(251, 248, 241, 0.90)";
      ctx.beginPath();
      ctx.roundRect(lbl.px - lbl.width / 2, lbl.py - lbl.height / 2, lbl.width, lbl.height, 4);
      ctx.fill();
      ctx.strokeStyle =
        palette.night > 0.45 ? "rgba(72, 102, 140, 0.72)" : "rgba(185, 174, 153, 0.82)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = palette.labelText;
      ctx.fillText(lbl.text, lbl.px, lbl.py + 0.5);
    }
    ctx.restore();
  }

  private drawExtrudedBuildings(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    cast: ShadowCast
  ): void {
    const up = camera.upVector();
    const view = camera.towardViewer();
    const night = palette.night;

    const sorted = [...this.buildings].sort(
      (a, b) => camera.depthOf(a.cx, a.cy) - camera.depthOf(b.cx, b.cy)
    );

    const wallBase = palette.building;
    const roofBase = palette.buildingRoof;
    const wallLight = shade(wallBase, 0.96);
    const wallDark = shade(wallBase, 0.74);

    for (const b of sorted) {
      const h = b.height;
      const ux = up.ux * h;
      const uy = up.uy * h;
      const pts = b.pts;
      if (pts.length < 3) continue;

      // Ground cast shadow following sun.ts
      const shX = cast.dx * h;
      const shY = cast.dy * h;
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const px = pts[i][0] + shX;
        const py = pts[i][1] + shY;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = palette.buildingShadow;
      ctx.globalAlpha = 0.34 * cast.strength;
      ctx.fill();
      ctx.globalAlpha = 1;

      const ccw = signedArea(pts) > 0;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const c = pts[(i + 1) % pts.length];
        const ex = c[0] - a[0];
        const ey = c[1] - a[1];
        const nx = ccw ? ey : -ey;
        const ny = ccw ? -ex : ex;
        if (nx * view.vx + ny * view.vy <= 0) continue;

        const len = Math.hypot(ex, ey) || 1;
        const sunDot = (-nx * cast.dx - ny * cast.dy) / len;
        ctx.fillStyle = b.isTerminal
          ? night > 0.45
            ? sunDot > 0
              ? "#2E435E"
              : "#23344A"
            : sunDot > 0
              ? "#DDD7CC"
              : "#C3BCB0"
          : sunDot > 0
            ? wallLight
            : wallDark;
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(c[0], c[1]);
        ctx.lineTo(c[0] + ux, c[1] + uy);
        ctx.lineTo(a[0] + ux, a[1] + uy);
        ctx.closePath();
        ctx.fill();

        // Warm-cyan architectural glass concourse bands on T1 / T2 / Concourse at night
        if (night > 0.22 && b.isTerminal && len >= 14) {
          ctx.fillStyle = `rgba(195, 232, 255, ${(0.56 * night).toFixed(2)})`;
          ctx.beginPath();
          ctx.moveTo(a[0] + ux * 0.22, a[1] + uy * 0.22);
          ctx.lineTo(c[0] + ux * 0.22, c[1] + uy * 0.22);
          ctx.lineTo(c[0] + ux * 0.74, c[1] + uy * 0.74);
          ctx.lineTo(a[0] + ux * 0.74, a[1] + uy * 0.74);
          ctx.closePath();
          ctx.fill();
        }
      }

      // Roof cap with architectural skylight glow for T1/T2/Concourse
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const px = pts[i][0] + ux;
        const py = pts[i][1] + uy;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = b.isTerminal
        ? night > 0.45
          ? "#3A5270"
          : "#ECE9E2"
        : shade(roofBase, 0.92 + b.seed * 0.14);
      ctx.fill();
      ctx.strokeStyle = b.isTerminal
        ? night > 0.45
          ? "#6F94BD"
          : "#B9B1A2"
        : shade(roofBase, 0.78);
      ctx.lineWidth = b.isTerminal ? 1.6 : 0.9;
      ctx.stroke();

      // Subtle terminal roof skylight spine along the building centroid
      if (b.isTerminal) {
        ctx.save();
        ctx.clip();
        ctx.strokeStyle =
          night > 0.45 ? "rgba(145, 205, 255, 0.28)" : "rgba(255, 255, 255, 0.55)";
        ctx.lineWidth = 4;
        for (let k = -4; k <= 4; k++) {
          ctx.beginPath();
          ctx.moveTo(b.cx + ux - 500, b.cy + uy + k * 42);
          ctx.lineTo(b.cx + ux + 500, b.cy + uy + k * 42);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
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
          `${Math.round(this.towerHeight)}m · Rotating Green/White Beacon`,
          `높이 ${Math.round(this.towerHeight)}m · 회전 항공등대`,
        ],
        x: this.towerPos[0],
        y: this.towerPos[1],
        z: this.towerHeight + 8,
        noExaggeration: true,
      };
    }

    // 2. Extruded airport buildings & terminals (nearest to viewer first)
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
