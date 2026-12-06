import { pickLocale } from "../i18n";
import type { DioramaCamera } from "../core/camera";
import type { LocalProjection, WorldPoint } from "../core/projection";
import type { ResolvedMapPalette } from "./palette";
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
import type {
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
}

interface ProjectedLandmark extends LandmarkDef {
  x: number;
  y: number;
}

interface ProjectedSeamark extends OsmSeamark {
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
}

interface QuayCrane {
  x: number;
  y: number;
  /** Unit vector pointing from the quay toward the water. */
  dx: number;
  dy: number;
}

interface ProjectedBridgeSpan {
  approachSW: WorldPoint;
  p1: WorldPoint;
  p2: WorldPoint;
  approachNE: WorldPoint;
}

const TEU_COLORS = ["#c84b3e", "#2d6a9f", "#d89228", "#357a5c", "#4b5a72", "#b75e3c"];

export class HarborMapLayer {
  readonly projection: LocalProjection;
  readonly landmarks: ProjectedLandmark[];
  readonly landPolygons: ProjectedPoly[];
  readonly waterPolygons: ProjectedPoly[];
  readonly coastlines: ProjectedPoly[];
  readonly landuse: ProjectedPoly[];
  readonly piers: ProjectedPoly[];
  readonly breakwaters: ProjectedPoly[];
  readonly roads: ProjectedPoly[];
  readonly bridges: ProjectedPoly[];
  readonly railways: ProjectedPoly[];
  readonly buildings: ProjectedPoly[];
  readonly cranes: QuayCrane[];
  readonly buildingPrisms: Prism[];
  readonly stackPrisms: Prism[];
  readonly seamarks: ProjectedSeamark[];
  readonly bridgeSpan: ProjectedBridgeSpan | null;
  readonly containerStacks: ContainerStack[];
  readonly channelPts: [number, number][];

  constructor(mapData: OsmMapData, projection: LocalProjection, scene: SceneManifest) {
    this.projection = projection;
    this.landmarks = (mapData.landmarks ?? []).map((lm) => ({
      ...lm,
      ...projection.lonLatToWorld(lm.lon, lm.lat),
    }));

    const projPts = (pts: readonly [number, number][]): [number, number][] =>
      pts.map(([lon, lat]) => {
        const p = projection.lonLatToWorld(lon, lat);
        return [p.x, p.y];
      });

    const mapLayer = (arr: readonly OsmPolygon[] | undefined): ProjectedPoly[] =>
      (arr ?? []).map((g) => ({
        closed: g.closed,
        kind: g.kind,
        pts: projPts(g.pts),
      }));

    const L = mapData.layers;
    this.landPolygons = mapLayer(L.landPolygons);
    this.waterPolygons = mapLayer(L.waterPolygons);
    this.coastlines = mapLayer(L.coastlines);
    this.landuse = mapLayer(L.landuse);
    this.piers = mapLayer(L.piers);
    this.breakwaters = mapLayer(L.breakwaters);
    this.roads = mapLayer(L.roads);
    this.bridges = mapLayer(L.bridges);
    this.railways = mapLayer(L.railways);
    this.buildings = mapLayer(L.buildings);

    const osmCranes = (L.cranes ?? []).map((c) => projection.lonLatToWorld(c.pt[0], c.pt[1]));
    const extraCranes = (scene.extraCranes ?? []).map(([lon, lat]) =>
      projection.lonLatToWorld(lon, lat)
    );
    this.cranes = [...osmCranes, ...extraCranes].map((c) => {
      const dir = this.waterDirectionAt(c.x, c.y);
      return { x: c.x, y: c.y, dx: dir[0], dy: dir[1] };
    });

    this.buildingPrisms = [];
    (L.buildings ?? []).forEach((b, i) => {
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
        h: estimateBuildingHeight(
          { height: b.height, levels: b.levels, kind: b.kind },
          Math.abs(area),
          cx,
          cy
        ),
      });
    });

    this.seamarks = (L.seamarks ?? []).map((s, i) => {
      const p = projection.lonLatToWorld(s.pt[0], s.pt[1]);
      return { ...s, x: p.x, y: p.y, phase: (i * 0.73) % 3.2 };
    });

    this.bridgeSpan = scene.bridgeSpan
      ? {
          approachSW: projection.lonLatToWorld(...scene.bridgeSpan.approachSW),
          p1: projection.lonLatToWorld(...scene.bridgeSpan.p1),
          p2: projection.lonLatToWorld(...scene.bridgeSpan.p2),
          approachNE: projection.lonLatToWorld(...scene.bridgeSpan.approachNE),
        }
      : null;

    this.containerStacks = [];
    this.stackPrisms = [];
    scene.containerYards.forEach((ys, si) => {
      const origin = projection.lonLatToWorld(ys.lon, ys.lat);
      const cos = Math.cos(ys.ang);
      const sin = Math.sin(ys.ang);
      for (let r = 0; r < ys.rows; r++) {
        for (let c = 0; c < ys.cols; c++) {
          if ((r + c + si) % 5 === 0) continue;
          const lx = (c - ys.cols / 2) * 34;
          const ly = (r - ys.rows / 2) * 18;
          const sx = origin.x + lx * cos - ly * sin;
          const sy = origin.y + lx * sin + ly * cos;
          const color = TEU_COLORS[(r * 7 + c * 3 + si) % TEU_COLORS.length];
          this.containerStacks.push({ x: sx, y: sy, ang: ys.ang, color });
          const corner = (ux: number, uy: number): Pt => [
            sx + ux * cos - uy * sin,
            sy + ux * sin + uy * cos,
          ];
          const ring: Pt[] = [corner(-13, -5.5), corner(13, -5.5), corner(13, 5.5), corner(-13, 5.5)];
          if (signedArea(ring) < 0) ring.reverse();
          const tiers = 1 + Math.floor(hash01(sx, sy) * 4);
          this.stackPrisms.push({ ring, cx: sx, cy: sy, area: 286, h: tiers * 4.6, color });
        }
      }
    });

    this.channelPts = projPts(scene.channelCoords);
  }

  /** Height exaggeration: miniature models read better slightly taller when zoomed out. */
  private heightScale(zoom: number): number {
    return 1 + 1.2 * Math.max(0, Math.min(1, 1.2 - zoom));
  }

  private isLand(x: number, y: number): boolean {
    for (const wp of this.waterPolygons) {
      if (pointInPolygon(x, y, wp.pts)) return false;
    }
    for (const lp of this.landPolygons) {
      if (pointInPolygon(x, y, lp.pts)) return true;
    }
    for (const pier of this.piers) {
      if (pier.closed && pointInPolygon(x, y, pier.pts)) return true;
    }
    return false;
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
    const grad = ctx.createLinearGradient(0, 0, viewportW * 0.4, viewportH);
    grad.addColorStop(0, palette.seaMid);
    grad.addColorStop(0.55, palette.seaDeep);
    grad.addColorStop(1, palette.seaDeep);
    ctx.fillStyle = grad;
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
      palette.night > 0.5 ? "rgba(130, 185, 235, 0.08)" : "rgba(255, 255, 255, 0.22)";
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
      this.tracePath(ctx, this.channelPts, false);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore();
  }

  /**
   * Everything that never moves: terrain, yards, roads, shadows, extruded
   * buildings and container stacks. Painted into the static cache, not per frame.
   */
  drawStatic(ctx: CanvasRenderingContext2D, camera: DioramaCamera, palette: ResolvedMapPalette): void {
    const up = camera.upVector();
    const hs = this.heightScale(camera.zoom);
    const tilted = camera.lift > 0.01;

    ctx.save();
    camera.applyGroundTransform(ctx);

    // 1. Shallow coastal water halo around land polygons
    ctx.lineJoin = "miter";
    ctx.miterLimit = 3;
    ctx.lineCap = "round";
    for (const poly of this.landPolygons) {
      this.tracePath(ctx, poly.pts, true);
      ctx.strokeStyle = palette.seaShallow;
      ctx.lineWidth = 42;
      ctx.stroke();
    }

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
    ctx.fillStyle = palette.land;
    for (const poly of this.landPolygons) {
      this.tracePath(ctx, poly.pts, true);
      ctx.fill();
    }
    ctx.restore();

    // 4. Landuse (parks, port yards, industrial zones)
    for (const lu of this.landuse) {
      this.tracePath(ctx, lu.pts, true);
      if (lu.kind === "park" || lu.kind === "grass" || lu.kind === "recreation_ground") {
        ctx.fillStyle = palette.park;
      } else if (lu.kind === "port" || lu.kind === "harbour") {
        ctx.fillStyle = palette.portYard;
      } else {
        ctx.fillStyle = palette.industrial;
      }
      ctx.fill();
    }

    // 5. Inland water cutouts
    for (const wp of this.waterPolygons) {
      this.tracePath(ctx, wp.pts, true);
      ctx.fillStyle = palette.seaMid;
      ctx.fill();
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
    const visibleRoads = this.roads.filter((rd) => {
      const major = rd.kind === "motorway" || rd.kind === "trunk";
      const tertiary = rd.kind === "tertiary";
      if (tertiary && camera.zoom < 0.2) return false;
      if (!major && !tertiary && camera.zoom < 0.12) return false;
      return true;
    });
    const roadWidth = (kind: string | undefined): number =>
      kind === "motorway" || kind === "trunk" ? 10 : kind === "tertiary" ? 4 : 6;
    ctx.lineJoin = "round";
    ctx.strokeStyle = palette.roadCasing;
    for (const rd of visibleRoads) {
      this.tracePath(ctx, rd.pts, false);
      ctx.lineWidth = roadWidth(rd.kind) * 1.5;
      ctx.stroke();
    }
    for (const rd of visibleRoads) {
      const major = rd.kind === "motorway" || rd.kind === "trunk";
      this.tracePath(ctx, rd.pts, false);
      ctx.strokeStyle = major ? palette.roadMajor : palette.roadMinor;
      ctx.lineWidth = roadWidth(rd.kind);
      ctx.stroke();
    }
    if (camera.zoom > 0.8) {
      ctx.lineCap = "butt";
      ctx.strokeStyle = palette.roadCasing;
      ctx.lineWidth = 0.7;
      ctx.setLineDash([4, 5]);
      for (const rd of visibleRoads) {
        if (rd.kind === "tertiary") continue;
        this.tracePath(ctx, rd.pts, false);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.lineCap = "round";
    }

    // 10. Extruded blocks: buildings and container stacks, shadows first
    const prisms: Prism[] = [];
    if (camera.zoom > 0.11) prisms.push(...this.buildingPrisms);
    if (camera.zoom > 0.1) prisms.push(...this.stackPrisms);

    if (prisms.length > 0) {
      if (tilted) {
        this.fillPrismShadows(ctx, camera, prisms, hs, palette);
        prisms.sort((a, b) => camera.depthOf(a.cx, a.cy) - camera.depthOf(b.cx, b.cy));
      }
      const viewer = camera.towardViewer();
      const right = camera.screenRight();
      const night = palette.night > 0.6;
      for (const p of prisms) {
        const isStack = p.color !== undefined;
        const top = isStack ? (night ? "#36465c" : (p.color as string)) : palette.building;
        const wall = isStack ? shade(top, 0.72) : palette.buildingShadow;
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
        ctx.fillStyle = top;
        ctx.fill();
        ctx.strokeStyle = isStack ? shade(top, 1.18) : palette.buildingRoof;
        ctx.lineWidth = isStack ? 0.9 : 1.8;
        ctx.stroke();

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
      }
    }

    ctx.restore();
  }

  /** All block shadows as one path and one fill, so overlapping shadows do not double-darken. */
  private fillPrismShadows(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    prisms: readonly Prism[],
    hs: number,
    palette: ResolvedMapPalette
  ): void {
    const right = camera.screenRight();
    const viewer = camera.towardViewer();
    // Sun from the upper-left of the screen: shadows fall to the lower-right.
    const sx = right.vx * 0.62 + viewer.vx * 0.5;
    const sy = right.vy * 0.62 + viewer.vy * 0.5;

    ctx.beginPath();
    for (const p of prisms) {
      const reach = Math.min(p.h * hs * 0.75, 90);
      const ox = sx * reach;
      const oy = sy * reach;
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
    ctx.fillStyle = palette.night > 0.5 ? "rgba(2, 8, 16, 0.42)" : "rgba(32, 44, 60, 0.2)";
    ctx.fill("nonzero");
  }

  /** Animated standing props (ship-to-shore gantry cranes), drawn every frame above vessels. */
  drawProps(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    nowSec = 0,
    windKt = 0
  ): void {
    if (camera.zoom <= 0.1 || this.cranes.length === 0) return;
    const hs = Math.min(1.7, this.heightScale(camera.zoom));
    const cranesActive = windKt < 30;
    const detailed = camera.zoom > 0.2;
    const margin = 160 * camera.zoom + 60;

    const order = this.cranes
      .map((cr, idx) => ({ cr, idx, depth: camera.depthOf(cr.x, cr.y) }))
      .sort((a, b) => a.depth - b.depth);

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const legW = Math.max(1.1, 2.6 * camera.zoom);
    const boomW = Math.max(1.6, 4.4 * camera.zoom);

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
      // Local frame: a = toward water, b = along the quay, z = up (meters).
      const tx = -cr.dy;
      const ty = cr.dx;
      const P = (a: number, b: number, z: number): { sx: number; sy: number } =>
        camera.worldToScreen(cr.x + cr.dx * a + tx * b, cr.y + cr.dy * a + ty * b, z * hs);
      const line = (p: { sx: number; sy: number }, q: { sx: number; sy: number }): void => {
        ctx.moveTo(p.sx, p.sy);
        ctx.lineTo(q.sx, q.sy);
      };

      const GAUGE = 15;
      const HALF_W = 12;
      const H = 44;
      const APEX = 68;
      const REACH = 66;
      const BACK = -34;

      // Ground shadow of the boom
      ctx.strokeStyle = palette.night > 0.5 ? "rgba(2,8,16,0.35)" : "rgba(32,44,60,0.18)";
      ctx.lineWidth = boomW * 1.4;
      ctx.beginPath();
      line(P(BACK + 16, 14, 0), P(REACH + 16, 14, 0));
      ctx.stroke();

      // Legs and portal beams
      ctx.strokeStyle = shade(palette.crane, 0.82);
      ctx.lineWidth = legW;
      ctx.beginPath();
      for (const a of [-GAUGE, GAUGE]) {
        for (const b of [-HALF_W, HALF_W]) line(P(a, b, 0), P(a, b, H));
      }
      if (detailed) {
        for (const a of [-GAUGE, GAUGE]) line(P(a, -HALF_W, H * 0.45), P(a, HALF_W, H * 0.45));
        for (const b of [-HALF_W, HALF_W]) {
          line(P(-GAUGE, b, H * 0.45), P(GAUGE, b, H * 0.45));
          line(P(-GAUGE, b, H), P(GAUGE, b, H));
        }
      }
      ctx.stroke();

      // Boom
      ctx.strokeStyle = palette.crane;
      ctx.lineWidth = boomW;
      ctx.beginPath();
      line(P(BACK, 0, H), P(REACH, 0, H));
      ctx.stroke();

      // A-frame and stays
      ctx.strokeStyle = shade(palette.crane, 0.9);
      ctx.lineWidth = Math.max(0.9, legW * 0.6);
      ctx.beginPath();
      const apex = P(GAUGE * 0.4, 0, APEX);
      line(P(GAUGE, 0, H), apex);
      line(P(-GAUGE * 0.4, 0, H), apex);
      line(apex, P(REACH * 0.92, 0, H));
      line(apex, P(REACH * 0.5, 0, H));
      line(apex, P(BACK, 0, H));
      ctx.stroke();

      // Trolley, hoist rope and spreader
      const cycle = cranesActive ? (Math.sin(nowSec * 0.32 + idx * 1.37) + 1) / 2 : 0.15;
      const ta = -GAUGE * 0.5 + cycle * (REACH * 0.85 + GAUGE * 0.5);
      const hoist = cranesActive ? (Math.sin(nowSec * 0.64 + idx * 2.1) + 1) / 2 : 0;
      const spreaderZ = H - 6 - hoist * (H - 20);
      const trolley = P(ta, 0, H);
      const spreader = P(ta, 0, spreaderZ);
      if (detailed) {
        ctx.strokeStyle = shade(palette.crane, 0.6);
        ctx.lineWidth = Math.max(0.7, legW * 0.35);
        ctx.beginPath();
        line(trolley, spreader);
        ctx.stroke();
        const sw = Math.max(3, 13 * camera.zoom);
        ctx.fillStyle = "#f5efe6";
        ctx.fillRect(spreader.sx - sw / 2, spreader.sy - sw * 0.16, sw, sw * 0.32);
      }
      const tw = Math.max(2.5, 7 * camera.zoom);
      ctx.fillStyle = "#f5efe6";
      ctx.fillRect(trolley.sx - tw / 2, trolley.sy - tw * 0.7, tw, tw * 0.7);

      if (palette.night > 0.35) {
        const lamp = P(REACH * 0.45, 0, H);
        const r = Math.max(22, 90 * camera.zoom);
        const glow = ctx.createRadialGradient(lamp.sx, lamp.sy, 1, lamp.sx, lamp.sy, r);
        glow.addColorStop(0, `rgba(255, 224, 150, ${0.46 * palette.night})`);
        glow.addColorStop(1, "rgba(255, 224, 150, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(lamp.sx, lamp.sy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  drawOverhead(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    nowSec: number
  ): void {
    const viewer = camera.towardViewer();
    const right = camera.screenRight();

    ctx.save();
    camera.applyGroundTransform(ctx);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const br of this.bridges) {
      const major = br.kind === "motorway" || br.kind === "trunk";
      ctx.save();
      ctx.translate(viewer.vx * 14 + right.vx * 8, viewer.vy * 14 + right.vy * 8);
      this.tracePath(ctx, br.pts, false);
      ctx.strokeStyle = "rgba(8, 18, 28, 0.25)";
      ctx.lineWidth = major ? 20 : 12;
      ctx.stroke();
      ctx.restore();

      this.tracePath(ctx, br.pts, false);
      ctx.strokeStyle = palette.roadCasing;
      ctx.lineWidth = major ? 20 : 12;
      ctx.stroke();
      ctx.strokeStyle = palette.bridgeDeck;
      ctx.lineWidth = major ? 14 : 8;
      ctx.stroke();
    }
    ctx.restore();

    // Cable-stayed pylons stand upright in screen space
    if (this.bridgeSpan) {
      const { p1, p2, approachSW, approachNE } = this.bridgeSpan;
      const hs = Math.min(1.5, this.heightScale(camera.zoom));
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

    // Buoys and lights as upright markers
    ctx.save();
    for (const sm of this.seamarks) {
      const { sx, sy } = camera.worldToScreen(sm.x, sm.y);
      if (sx < -80 || sx > camera.viewportW + 80 || sy < -80 || sy > camera.viewportH + 80) continue;
      const blink = Math.sin(nowSec * 2.4 + sm.phase) > 0.25;
      const isRed = /red/i.test(sm.color);
      const isGreen = /green/i.test(sm.color);
      const col = isRed ? "#ff4d4f" : isGreen ? "#32d777" : "#ffe066";
      const r = Math.max(2.4, Math.min(5, 9 * camera.zoom));
      const lampY = sy - r * 2.2 * (camera.lift > 0.01 ? 1 : 0);

      if (camera.lift > 0.01) {
        ctx.fillStyle = "rgba(8, 22, 34, 0.3)";
        ctx.beginPath();
        ctx.ellipse(sx, sy, r * 1.2, r * 0.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = shade(col, 0.6);
        ctx.lineWidth = Math.max(1, r * 0.5);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx, lampY);
        ctx.stroke();
      }

      ctx.fillStyle = blink ? col : "rgba(180,190,200,0.6)";
      ctx.beginPath();
      ctx.arc(sx, lampY, r, 0, Math.PI * 2);
      ctx.fill();

      if (blink && (palette.night > 0.25 || camera.zoom > 0.22)) {
        const glowR = r * (palette.night > 0.4 ? 6.5 : 3.2);
        const g = ctx.createRadialGradient(sx, lampY, 0, sx, lampY, glowR);
        g.addColorStop(
          0,
          isRed
            ? "rgba(255,77,79,0.75)"
            : isGreen
              ? "rgba(50,215,119,0.75)"
              : "rgba(255,224,102,0.75)"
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
    for (const lm of this.landmarks) {
      const minor = lm.kind === "park" || lm.kind === "station" || lm.kind === "channel";
      if (minor && camera.zoom < 0.14) continue;
      const { sx, sy } = camera.worldToScreen(lm.x, lm.y);
      if (sx < -140 || sx > camera.viewportW + 140 || sy < -40 || sy > camera.viewportH + 40) {
        continue;
      }

      const label = pickLocale(lm.en, lm.ko);
      const fontSize = lm.kind === "bridge" || lm.kind === "island" ? 12 : 11;
      ctx.font = `600 ${fontSize}px "IBM Plex Sans", "IBM Plex Sans KR", sans-serif`;
      const tw = ctx.measureText(label).width;
      const box: [number, number, number, number] = [sx - tw / 2 - 4, sy - 8, sx + tw / 2 + 4, sy + 8];
      const overlaps = placedBoxes.some(
        (b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]
      );
      if (overlaps) continue;
      placedBoxes.push(box);

      ctx.lineWidth = 3.5;
      ctx.strokeStyle = palette.labelHalo;
      ctx.strokeText(label, sx, sy);
      ctx.fillStyle = palette.labelText;
      ctx.fillText(label, sx, sy);
    }
    ctx.restore();
  }
}
