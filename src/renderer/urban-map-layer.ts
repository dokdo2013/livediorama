import { LocalProjection } from "../core/projection";
import type { DioramaCamera } from "../core/camera";
import type { ResolvedMapPalette } from "./palette";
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

export interface UrbanTrackFeature {
  pts: [number, number][];
  kind?: string;
  layer?: number;
  name?: string;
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
    subwayTracks?: UrbanTrackFeature[];
    platforms?: OsmPolygon[];
    parks?: OsmPolygon[];
    roads?: OsmPolygon[];
    serviceRoads?: OsmPolygon[];
    bridges?: OsmPolygon[];
    busAprons?: OsmPolygon[];
    buildings?: OsmPolygon[];
    signals?: UrbanSignalFeature[];
    busStops?: UrbanSignalFeature[];
  };
}

interface ProjectedPoly {
  pts: Pt[];
  closed: boolean;
  kind: string;
  name: string;
}

interface ExtrudedUrbanBuilding {
  pts: Pt[];
  cx: number;
  cy: number;
  height: number;
  kind: string;
  seed: number;
  isLandmark: boolean;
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

const ROAD_WIDTH_M: Record<string, number> = {
  motorway: 24,
  trunk: 20,
  primary: 16,
  secondary: 12,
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
  private readonly parks: ProjectedPoly[];
  private readonly busAprons: ProjectedPoly[];
  private readonly platforms: ProjectedPoly[];
  private readonly roads: ProjectedPoly[];
  private readonly serviceRoads: ProjectedPoly[];
  private readonly bridges: ProjectedPoly[];
  private readonly surfaceTracks: ProjectedPoly[];
  private readonly subwayTracks: ProjectedPoly[];
  private readonly buildings: ExtrudedUrbanBuilding[];
  private readonly signals: ProjectedPoint[];
  private readonly landmarks: ProjectedLandmark[];

  constructor(data: UrbanMapData, projection: LocalProjection) {
    this.domain = data.domain;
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
        }));

    this.parks = projectPolys(data.layers.parks);
    this.busAprons = projectPolys(data.layers.busAprons);
    this.platforms = projectPolys(data.layers.platforms);
    this.roads = projectPolys(data.layers.roads);
    this.serviceRoads = projectPolys(data.layers.serviceRoads);
    this.bridges = projectPolys(data.layers.bridges);
    this.surfaceTracks = projectPolys(data.layers.surfaceTracks);
    this.subwayTracks = projectPolys(data.layers.subwayTracks);

    this.buildings = (data.layers.buildings ?? [])
      .filter((b) => b.pts && b.pts.length >= 4)
      .map((b) => {
        const ring = openRing(toWorld(b.pts));
        const area = Math.abs(signedArea(ring));
        const [cx, cy] = centroid(ring);
        const h = estimateBuildingHeight(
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
          area > 6500;
        return {
          pts: ring,
          cx,
          cy,
          height: h,
          kind,
          seed: hash01(cx, cy),
          isLandmark,
        };
      });

    this.signals = (data.layers.signals ?? []).map((s) => {
      const p = projection.lonLatToWorld(s.pt[0], s.pt[1]);
      return { x: p.x, y: p.y, kind: s.kind ?? "signal", name: s.name ?? "" };
    });

    this.landmarks = (data.landmarks ?? []).map((lm) => {
      const p = projection.lonLatToWorld(lm.lon, lm.lat);
      return { ...lm, x: p.x, y: p.y };
    });
  }

  /** Backdrop fill before the static baked layer. */
  drawBackdrop(ctx: CanvasRenderingContext2D, camera: DioramaCamera, palette: ResolvedMapPalette): void {
    ctx.fillStyle = palette.land;
    ctx.fillRect(0, 0, camera.viewportW, camera.viewportH);
  }

  /** Static baked ground + rail/road network + 2.5D extruded city skyline. */
  drawStatic(ctx: CanvasRenderingContext2D, camera: DioramaCamera, palette: ResolvedMapPalette): void {
    ctx.save();
    ctx.fillStyle = palette.land;
    ctx.fillRect(0, 0, camera.viewportW, camera.viewportH);

    camera.applyGroundTransform(ctx);
    const invZ = 1 / Math.max(0.08, camera.zoom);

    // 1. Subtle architectural city grid on the ground plane
    this.drawCityGrid(ctx, camera, palette);

    // 2. Parks & green spaces
    ctx.fillStyle = palette.park;
    ctx.strokeStyle = shade(palette.park, 0.85);
    ctx.lineWidth = Math.max(1, invZ);
    for (const p of this.parks) {
      this.tracePoly(ctx, p.pts, true);
      ctx.fill();
      ctx.stroke();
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

    // 4. Underground subway X-ray layer (translucent neon-tinted tracks beneath ground)
    if (this.subwayTracks.length > 0) {
      ctx.save();
      ctx.setLineDash([12, 8]);
      ctx.lineCap = "round";
      ctx.lineWidth = 5.5;
      ctx.strokeStyle =
        palette.night > 0.45 ? "rgba(92, 200, 240, 0.34)" : "rgba(11, 110, 135, 0.22)";
      for (const tr of this.subwayTracks) {
        this.tracePoly(ctx, tr.pts, false);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 5. Service roads / bus terminal ramps & arterial roads
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // Service roads (bus bays & terminal loops)
    for (const r of this.serviceRoads) {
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

    // 6. Surface railway ballast + dual steel rails (Seoul Station)
    if (this.surfaceTracks.length > 0) {
      // Ballast bed
      ctx.strokeStyle = palette.night > 0.45 ? "#263142" : "#BFB5A3";
      ctx.lineWidth = 6.2;
      for (const tr of this.surfaceTracks) {
        this.tracePoly(ctx, tr.pts, false);
        ctx.stroke();
      }
      // Ties / sleeper dashed texture
      ctx.save();
      ctx.setLineDash([2.2, 4.2]);
      ctx.strokeStyle = palette.night > 0.45 ? "#39485E" : "#8E8473";
      ctx.lineWidth = 4.4;
      for (const tr of this.surfaceTracks) {
        this.tracePoly(ctx, tr.pts, false);
        ctx.stroke();
      }
      ctx.restore();
      // Steel rail spine
      ctx.strokeStyle = palette.night > 0.45 ? "#7C93B0" : "#5F5E5A";
      ctx.lineWidth = 1.6;
      for (const tr of this.surfaceTracks) {
        this.tracePoly(ctx, tr.pts, false);
        ctx.stroke();
      }
    }

    // 7. Platforms (elevated concrete island with canopy accent)
    for (const pf of this.platforms) {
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
    }

    // 8. 2.5D Extruded Buildings (sorted back-to-front by camera depth)
    this.drawExtrudedBuildings(ctx, camera, palette);

    ctx.restore();
  }

  /** Dynamic signals & animated terminal indicators drawn per frame. */
  drawProps(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    nowSec: number
  ): void {
    // Rail track signals (red / amber / green LEDs)
    if (this.signals.length > 0 && camera.zoom >= 0.25) {
      ctx.save();
      for (let i = 0; i < this.signals.length; i += 2) {
        const s = this.signals[i];
        const p = camera.worldToScreen(s.x, s.y, 4.5);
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

  /** Overhead pedestrian skybridges (Seoullo 7017) & non-overlapping landmark labels. */
  drawOverhead(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette
  ): void {
    // Elevated bridges / skygardens lifted in 2.5D
    if (this.bridges.length > 0) {
      const up = camera.upVector();
      const liftM = 8;
      ctx.save();
      camera.applyGroundTransform(ctx);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      // Bridge shadow on ground
      ctx.strokeStyle = "rgba(10, 18, 28, 0.22)";
      for (const b of this.bridges) {
        const w = b.kind === "pedestrian" || b.kind === "footway" ? 7 : 11;
        this.tracePoly(ctx, b.pts, false);
        ctx.lineWidth = w + 2;
        ctx.stroke();
      }

      // Lifted bridge deck
      ctx.translate(up.ux * liftM, up.uy * liftM);
      for (const b of this.bridges) {
        const isSkygarden = b.kind === "pedestrian" || b.kind === "footway";
        const w = isSkygarden ? 7 : 10;
        this.tracePoly(ctx, b.pts, false);
        ctx.strokeStyle = palette.bridgeDeck;
        ctx.lineWidth = w;
        ctx.stroke();
        if (isSkygarden) {
          ctx.strokeStyle = palette.park;
          ctx.lineWidth = 2.6;
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Landmark labels
    if (camera.zoom < 0.16) return;
    const candidates: LabelCandidate[] = [];
    ctx.save();
    ctx.font = '600 11px "IBM Plex Sans", "IBM Plex Sans KR", sans-serif';
    for (const lm of this.landmarks) {
      const p = camera.worldToScreen(lm.x, lm.y, 18);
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
        priority: lm.kind === "station" || lm.kind === "terminal" ? 500 : 300,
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

  private drawCityGrid(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette
  ): void {
    const b = camera.worldBounds;
    const step = 160;
    ctx.save();
    ctx.strokeStyle =
      palette.night > 0.45 ? "rgba(65, 92, 126, 0.14)" : "rgba(170, 158, 138, 0.22)";
    ctx.lineWidth = 1;
    const x0 = Math.floor(b.minX / step) * step;
    const y0 = Math.floor(b.minY / step) * step;
    ctx.beginPath();
    for (let x = x0; x <= b.maxX; x += step) {
      ctx.moveTo(x, b.minY);
      ctx.lineTo(x, b.maxY);
    }
    for (let y = y0; y <= b.maxY; y += step) {
      ctx.moveTo(b.minX, y);
      ctx.lineTo(b.maxX, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  private drawExtrudedBuildings(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette
  ): void {
    const up = camera.upVector();
    const view = camera.towardViewer();
    const night = palette.night;
    const sunX = 0.65;
    const sunY = 0.45;

    const sorted = [...this.buildings].sort(
      (a, b) => camera.depthOf(a.cx, a.cy) - camera.depthOf(b.cx, b.cy)
    );

    const wallBase = palette.building;
    const roofBase = palette.buildingRoof;
    const wallLight = shade(wallBase, 0.94);
    const wallDark = shade(wallBase, 0.74);

    for (const b of sorted) {
      const h = b.height;
      const ux = up.ux * h;
      const uy = up.uy * h;
      const pts = b.pts;
      if (pts.length < 3) continue;

      // Ground cast shadow
      const shX = sunX * h * 0.45;
      const shY = sunY * h * 0.45;
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const px = pts[i][0] + shX;
        const py = pts[i][1] + shY;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = palette.buildingShadow;
      ctx.globalAlpha = 0.36;
      ctx.fill();
      ctx.globalAlpha = 1;

      // Visible front-facing walls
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
        const sunDot = (nx * sunX + ny * sunY) / len;
        ctx.fillStyle = sunDot > 0 ? wallLight : wallDark;
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(c[0], c[1]);
        ctx.lineTo(c[0] + ux, c[1] + uy);
        ctx.lineTo(a[0] + ux, a[1] + uy);
        ctx.closePath();
        ctx.fill();

        // Subtle lit window bands at dusk & night
        if (night > 0.25 && h >= 10 && len >= 10) {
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

      // Roof cap
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const px = pts[i][0] + ux;
        const py = pts[i][1] + uy;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = b.isLandmark
        ? shade(roofBase, night > 0.45 ? 1.24 : 1.08)
        : shade(roofBase, 0.92 + b.seed * 0.16);
      ctx.fill();
      ctx.strokeStyle = shade(roofBase, 0.78);
      ctx.lineWidth = 0.8;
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
