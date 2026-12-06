import { LocalProjection } from "../core/projection";
import type { DioramaCamera } from "../core/camera";
import type { ResolvedMapPalette } from "./palette";
import type { ShadowCast } from "./diorama/sun";
import { pickLocale } from "../i18n";
import {
  centroid,
  estimateBuildingHeight,
  hash01,
  openRing,
  shade,
  signedArea,
  type Pt,
} from "./diorama/geometry";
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

export interface AirportMapData {
  scene: string;
  domain: "aviation";
  bbox: GeoBBox;
  attribution: string;
  landmarks: LandmarkDef[];
  layers: {
    runways: AirportRunwayFeature[];
    taxiways: AirportTaxiwayFeature[];
    aprons: OsmPolygon[];
    roads: OsmPolygon[];
    parks: OsmPolygon[];
    buildings: OsmPolygon[];
    gates: AirportGateFeature[];
  };
}

interface ProjectedRunway {
  pts: Pt[];
  ref: string;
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
  seed: number;
  isTerminal: boolean;
}

interface ProjectedLandmark extends LandmarkDef {
  x: number;
  y: number;
}

/**
 * 2.5D Airfield Diorama Renderer (Incheon International Airport & future Aviation scenes).
 * Renders concrete aprons, yellow-centerline taxiways, 4 parallel runways with piano-key
 * threshold markings & animated night approach/edge lights, and sun-shadowed extruded terminals.
 */
export class AirportMapLayer {
  private readonly runways: ProjectedRunway[];
  private readonly taxiways: Pt[][];
  private readonly aprons: Pt[][];
  private readonly roads: Pt[][];
  private readonly parks: Pt[][];
  private readonly buildings: ExtrudedAirportBuilding[];
  private readonly gates: Pt[];
  private readonly landmarks: ProjectedLandmark[];

  constructor(data: AirportMapData, projection: LocalProjection) {
    const toWorld = (pts: [number, number][]): Pt[] =>
      pts.map(([lon, lat]) => {
        const p = projection.lonLatToWorld(lon, lat);
        return [p.x, p.y];
      });

    this.runways = (data.layers.runways ?? [])
      .filter((r) => r.pts && r.pts.length >= 2)
      .map((r) => {
        const pts = toWorld(r.pts);
        const start = pts[0];
        const end = pts[pts.length - 1];
        const dx = end[0] - start[0];
        const dy = end[1] - start[1];
        return {
          pts,
          ref: r.ref ?? "",
          widthM: Math.max(45, Math.min(70, r.width ?? 60)),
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

    this.roads = (data.layers.roads ?? [])
      .filter((r) => r.pts && r.pts.length >= 2)
      .map((r) => toWorld(r.pts));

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
        const isTerminal = kind === "terminal" || area > 12000;
        const baseH = estimateBuildingHeight(
          { height: b.height, levels: b.levels, kind },
          area,
          cx,
          cy
        );
        const height =
          kind === "tower"
            ? Math.max(baseH, 92)
            : isTerminal
              ? Math.max(baseH, 26)
              : baseH;
        return {
          pts: ring,
          cx,
          cy,
          height,
          kind,
          seed: hash01(cx, cy),
          isTerminal,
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
  }

  drawBackdrop(ctx: CanvasRenderingContext2D, camera: DioramaCamera, palette: ResolvedMapPalette): void {
    ctx.fillStyle = palette.land;
    ctx.fillRect(0, 0, camera.viewportW, camera.viewportH);
  }

  drawStatic(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    cast: ShadowCast
  ): void {
    ctx.save();
    ctx.fillStyle = palette.land;
    ctx.fillRect(0, 0, camera.viewportW, camera.viewportH);

    camera.applyGroundTransform(ctx);

    // 1. Airfield grass shoulders / parks
    ctx.fillStyle = palette.park;
    for (const p of this.parks) {
      this.tracePoly(ctx, p, true);
      ctx.fill();
    }

    // 2. Concrete terminal aprons
    ctx.fillStyle = palette.portYard;
    ctx.strokeStyle = palette.landStroke;
    ctx.lineWidth = 2;
    for (const a of this.aprons) {
      this.tracePoly(ctx, a, true);
      ctx.fill();
      ctx.stroke();
    }

    // 3. Airport access highways
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const r of this.roads) {
      this.tracePoly(ctx, r, false);
      ctx.strokeStyle = palette.roadCasing;
      ctx.lineWidth = 18;
      ctx.stroke();
      ctx.strokeStyle = palette.roadMajor;
      ctx.lineWidth = 14;
      ctx.stroke();
    }

    // 4. Taxiway network (asphalt + yellow ICAO center guidelines)
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = palette.night > 0.45 ? "#263345" : "#ACA79D";
    ctx.lineWidth = 24;
    for (const t of this.taxiways) {
      this.tracePoly(ctx, t, false);
      ctx.stroke();
    }
    ctx.strokeStyle = palette.night > 0.45 ? "rgba(245, 198, 72, 0.52)" : "rgba(218, 168, 38, 0.78)";
    ctx.lineWidth = 2.2;
    for (const t of this.taxiways) {
      this.tracePoly(ctx, t, false);
      ctx.stroke();
    }

    // 5. Parallel runways (dark asphalt + shoulders + white centerline + threshold piano keys)
    for (const r of this.runways) {
      const rw = r.widthM;
      // Blast shoulder
      this.tracePoly(ctx, r.pts, false);
      ctx.strokeStyle = palette.night > 0.45 ? "#1D2838" : "#8E8D88";
      ctx.lineWidth = rw + 16;
      ctx.stroke();

      // Main runway asphalt
      ctx.strokeStyle = palette.night > 0.45 ? "#141D2B" : "#4E555E";
      ctx.lineWidth = rw;
      ctx.stroke();

      // Runway edge stripes
      ctx.save();
      ctx.translate(r.start[0], r.start[1]);
      ctx.rotate(r.angRad);
      const len = r.lengthM;
      const halfW = rw * 0.46;

      ctx.strokeStyle = "rgba(245, 248, 252, 0.72)";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(18, -halfW);
      ctx.lineTo(len - 18, -halfW);
      ctx.moveTo(18, halfW);
      ctx.lineTo(len - 18, halfW);
      ctx.stroke();

      // Dashed centerline
      ctx.setLineDash([36, 26]);
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(120, 0);
      ctx.lineTo(len - 120, 0);
      ctx.stroke();
      ctx.setLineDash([]);

      // Threshold piano-key bars at both ends
      ctx.fillStyle = "rgba(248, 250, 255, 0.85)";
      for (const endX of [36, len - 82]) {
        for (let k = -3; k <= 3; k++) {
          if (k === 0) continue;
          ctx.fillRect(endX, k * (rw * 0.115) - 2.2, 46, 4.4);
        }
      }
      // Touchdown aiming blocks
      for (const tdX of [320, len - 380]) {
        ctx.fillRect(tdX, -rw * 0.24, 58, 9);
        ctx.fillRect(tdX, rw * 0.24 - 9, 58, 9);
      }
      ctx.restore();
    }

    // 6. Gate lead-in dots along terminals
    if (this.gates.length > 0) {
      ctx.fillStyle = palette.night > 0.45 ? "rgba(255, 214, 118, 0.5)" : "rgba(218, 168, 38, 0.65)";
      for (const [gx, gy] of this.gates) {
        ctx.beginPath();
        ctx.arc(gx, gy, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 7. Sun-shadowed 2.5D extruded terminals, concourse, control tower & hangars
    this.drawExtrudedBuildings(ctx, camera, palette, cast);

    ctx.restore();
  }

  /** Animated night runway edge lights, approach strobes (ALS), and taxiway blue/green glow. */
  drawProps(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    nowSec: number
  ): void {
    const nightGlow = Math.max(palette.night, palette.dusk * 0.7);
    if (nightGlow < 0.12) return;

    ctx.save();
    for (const r of this.runways) {
      const cos = Math.cos(r.angRad);
      const sin = Math.sin(r.angRad);
      const nx = -sin * (r.widthM * 0.52);
      const ny = cos * (r.widthM * 0.52);

      // Runway edge lights spaced every ~180m
      const steps = Math.max(6, Math.floor(r.lengthM / 180));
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
          ctx.globalAlpha = 0.25 * nightGlow;
          ctx.beginPath();
          ctx.arc(p.sx, p.sy, 4.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 0.9 * nightGlow;
          ctx.beginPath();
          ctx.arc(p.sx, p.sy, 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Sequenced rabbit approach lights (flashing toward threshold)
      const rabbitIdx = Math.floor(nowSec * 9) % 6;
      for (let k = 1; k <= 6; k++) {
        const distBack = k * 90;
        const wx = r.end[0] + cos * distBack;
        const wy = r.end[1] + sin * distBack;
        const p = camera.worldToScreen(wx, wy, 2);
        const isFlash = 6 - k === rabbitIdx;
        ctx.fillStyle = isFlash ? "#FFFFFF" : "#7CCDE0";
        ctx.globalAlpha = (isFlash ? 0.95 : 0.35) * nightGlow;
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, isFlash ? 3.2 : 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /** Non-overlapping terminal and runway chart labels. */
  drawOverhead(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette
  ): void {
    const candidates: LabelCandidate[] = [];
    ctx.save();
    ctx.font = '600 11px "IBM Plex Sans", "IBM Plex Sans KR", sans-serif';
    for (const lm of this.landmarks) {
      const p = camera.worldToScreen(lm.x, lm.y, lm.kind === "terminal" ? 28 : 4);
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
        priority: lm.kind === "terminal" || lm.kind === "concourse" ? 500 : 340,
        isSelected: false,
      });
    }

    const placed = resolveNonOverlappingLabels(candidates, 8);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const lbl of placed) {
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

      // Real sun-cast ground shadow (matching Fable's sun.ts)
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
        ctx.fillStyle = sunDot > 0 ? wallLight : wallDark;
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(c[0], c[1]);
        ctx.lineTo(c[0] + ux, c[1] + uy);
        ctx.lineTo(a[0] + ux, a[1] + uy);
        ctx.closePath();
        ctx.fill();

        // Terminal glass concourse glow at night
        if (night > 0.25 && b.isTerminal && len >= 20) {
          ctx.fillStyle = `rgba(185, 228, 255, ${(0.45 * night).toFixed(2)})`;
          ctx.beginPath();
          ctx.moveTo(a[0] + ux * 0.25, a[1] + uy * 0.25);
          ctx.lineTo(c[0] + ux * 0.25, c[1] + uy * 0.25);
          ctx.lineTo(c[0] + ux * 0.72, c[1] + uy * 0.72);
          ctx.lineTo(a[0] + ux * 0.72, a[1] + uy * 0.72);
          ctx.closePath();
          ctx.fill();
        }
      }

      // Roof cap (bright architectural silver-ivory for terminals)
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
          ? "#344862"
          : "#E2DED5"
        : shade(roofBase, 0.92 + b.seed * 0.14);
      ctx.fill();
      ctx.strokeStyle = shade(roofBase, 0.78);
      ctx.lineWidth = 0.9;
      ctx.stroke();
    }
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
