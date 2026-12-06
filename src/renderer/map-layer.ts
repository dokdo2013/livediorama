import { pickLocale } from "../i18n";
import type { DioramaCamera } from "../core/camera";
import type { LocalProjection, WorldPoint } from "../core/projection";
import type { ResolvedMapPalette } from "./palette";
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
  readonly cranes: WorldPoint[];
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
    this.cranes = [...osmCranes, ...extraCranes];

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
    scene.containerYards.forEach((ys, si) => {
      const origin = projection.lonLatToWorld(ys.lon, ys.lat);
      const cos = Math.cos(ys.ang);
      const sin = Math.sin(ys.ang);
      for (let r = 0; r < ys.rows; r++) {
        for (let c = 0; c < ys.cols; c++) {
          if ((r + c + si) % 5 === 0) continue;
          const lx = (c - ys.cols / 2) * 34;
          const ly = (r - ys.rows / 2) * 18;
          this.containerStacks.push({
            x: origin.x + lx * cos - ly * sin,
            y: origin.y + lx * sin + ly * cos,
            ang: ys.ang,
            color: TEU_COLORS[(r * 7 + c * 3 + si) % TEU_COLORS.length],
          });
        }
      }
    });

    this.channelPts = projPts(scene.channelCoords);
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
    ctx.translate(viewportW / 2, viewportH / 2);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);

    const step = 280;
    const halfW = viewportW / (2 * camera.zoom) + step;
    const halfH = viewportH / (2 * camera.zoom) + step;
    const x0 = Math.floor((camera.x - halfW) / step) * step;
    const y0 = Math.floor((camera.y - halfH) / step) * step;

    ctx.strokeStyle =
      palette.night > 0.5 ? "rgba(130, 185, 235, 0.08)" : "rgba(255, 255, 255, 0.22)";
    ctx.lineWidth = Math.max(1.2 / camera.zoom, 2);
    ctx.lineCap = "round";

    for (let y = y0; y <= camera.y + halfH; y += step) {
      for (let x = x0; x <= camera.x + halfW; x += step) {
        const shift = Math.sin(nowSec * 0.8 + x * 0.004 + y * 0.005) * 18;
        const rx = x + ((y / step) % 2) * (step * 0.5) + shift;
        ctx.beginPath();
        ctx.moveTo(rx - 22, y);
        ctx.quadraticCurveTo(rx, y - 6, rx + 22, y);
        ctx.stroke();
      }
    }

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

  drawBaseTerrain(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    nowSec = 0,
    windKt = 0
  ): void {
    ctx.save();
    ctx.translate(camera.viewportW / 2, camera.viewportH / 2);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);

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

    // 2. Landmass fill with subtle diorama drop shadow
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

    // 3. Landuse (parks, port yards, industrial zones)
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

    // 4. Inland water cutouts (canals, rivers, port basins carved cleanly on top of land)
    for (const wp of this.waterPolygons) {
      this.tracePath(ctx, wp.pts, true);
      ctx.fillStyle = palette.seaMid;
      ctx.fill();
      ctx.strokeStyle = palette.landStroke;
      ctx.lineWidth = Math.max(1.5, 1.0 / camera.zoom);
      ctx.stroke();
    }

    // 5. Breakwaters & piers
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

    // 6. Crisp coastline / quay wall edge (sharp corners preserved!)
    ctx.strokeStyle = palette.landStroke;
    ctx.lineWidth = Math.max(2, 1.4 / camera.zoom);
    for (const c of this.coastlines) {
      this.tracePath(ctx, c.pts, Boolean(c.closed));
      ctx.stroke();
    }

    // 7. Miniature TEU container stacks
    if (camera.zoom > 0.1) {
      for (const st of this.containerStacks) {
        ctx.save();
        ctx.translate(st.x, st.y);
        ctx.rotate(st.ang);
        ctx.fillStyle = "rgba(0,0,0,0.18)";
        ctx.fillRect(-12, -4, 26, 11);
        ctx.fillStyle = palette.night > 0.6 ? "#36465c" : st.color;
        ctx.fillRect(-13, -5.5, 26, 11);
        ctx.fillStyle = "rgba(255,255,255,0.18)";
        ctx.fillRect(-13, -5.5, 26, 3);
        ctx.restore();
      }
    }

    // 8. Railways
    if (camera.zoom > 0.12) {
      ctx.strokeStyle = palette.rail;
      ctx.lineWidth = Math.max(2.2, 1.2 / camera.zoom);
      for (const r of this.railways) {
        this.tracePath(ctx, r.pts, false);
        ctx.stroke();
      }
    }

    // 9. Hierarchical roads (motorway/trunk > primary/secondary > tertiary)
    for (const rd of this.roads) {
      const major = rd.kind === "motorway" || rd.kind === "trunk";
      const tertiary = rd.kind === "tertiary";
      if (tertiary && camera.zoom < 0.2) continue;
      if (!major && !tertiary && camera.zoom < 0.12) continue;
      this.tracePath(ctx, rd.pts, false);
      ctx.strokeStyle = palette.roadCasing;
      ctx.lineWidth = major ? 15 : tertiary ? 6 : 9;
      ctx.stroke();
      ctx.strokeStyle = major ? palette.roadMajor : palette.roadMinor;
      ctx.lineWidth = major ? 10 : tertiary ? 4 : 6;
      ctx.stroke();
    }

    // 10. Port buildings with 2.5D miniature elevation
    if (camera.zoom > 0.11) {
      for (const b of this.buildings) {
        ctx.save();
        ctx.translate(5, 6);
        this.tracePath(ctx, b.pts, true);
        ctx.fillStyle = palette.buildingShadow;
        ctx.fill();
        ctx.restore();

        this.tracePath(ctx, b.pts, true);
        ctx.fillStyle = palette.building;
        ctx.fill();
        ctx.strokeStyle = palette.buildingRoof;
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }
    }

    // 11. STS Quay gantry cranes (gentle work cycle unless high winds >= 30kt)
    const cranesActive = windKt < 30;
    if (camera.zoom > 0.1) {
      this.cranes.forEach((cr, idx) => {
        const trolleyShift = cranesActive ? Math.sin(nowSec * 0.55 + idx * 1.37) * 9 : 0;
        ctx.save();
        ctx.translate(cr.x + trolleyShift, cr.y);
        ctx.fillStyle = "rgba(0,0,0,0.22)";
        ctx.fillRect(-10, -2, 24, 9);
        ctx.fillStyle = palette.crane;
        ctx.fillRect(-12, -4, 24, 7);
        ctx.fillStyle = "#f5efe6";
        ctx.fillRect(-4, -5, 8, 9);
        if (palette.night > 0.35) {
          const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 36);
          glow.addColorStop(0, `rgba(255, 224, 150, ${0.46 * palette.night})`);
          glow.addColorStop(1, "rgba(255, 224, 150, 0)");
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(0, 0, 36, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      });
    }

    ctx.restore();
  }

  drawOverhead(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    nowSec: number
  ): void {
    ctx.save();
    ctx.translate(camera.viewportW / 2, camera.viewportH / 2);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);

    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const br of this.bridges) {
      const major = br.kind === "motorway" || br.kind === "trunk";
      ctx.save();
      ctx.translate(0, 12);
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

    if (this.bridgeSpan) {
      const { p1, p2, approachSW, approachNE } = this.bridgeSpan;
      const drawPylon = (pt: WorldPoint, anchorA: WorldPoint, anchorB: WorldPoint) => {
        const cableColor =
          palette.night > 0.35
            ? `hsla(${(195 + Math.sin(nowSec * 0.35) * 35) % 360}, 90%, 70%, ${0.45 + palette.night * 0.4})`
            : "rgba(255, 255, 255, 0.72)";
        ctx.strokeStyle = cableColor;
        ctx.lineWidth = Math.max(1.5, 1.1 / camera.zoom);
        for (const frac of [0.18, 0.34, 0.5, 0.66, 0.82]) {
          const ax = pt.x + (anchorA.x - pt.x) * frac;
          const ay = pt.y + (anchorA.y - pt.y) * frac;
          ctx.beginPath();
          ctx.moveTo(pt.x, pt.y - 38);
          ctx.lineTo(ax, ay);
          ctx.stroke();

          const bx = pt.x + (anchorB.x - pt.x) * frac;
          const by = pt.y + (anchorB.y - pt.y) * frac;
          ctx.beginPath();
          ctx.moveTo(pt.x, pt.y - 38);
          ctx.lineTo(bx, by);
          ctx.stroke();
        }

        ctx.fillStyle = palette.bridgeTower;
        ctx.strokeStyle = palette.roadCasing;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y - 44);
        ctx.lineTo(pt.x + 11, pt.y - 12);
        ctx.lineTo(pt.x + 7, pt.y + 8);
        ctx.lineTo(pt.x - 7, pt.y + 8);
        ctx.lineTo(pt.x - 11, pt.y - 12);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        if (palette.night > 0.3) {
          const glow = ctx.createRadialGradient(pt.x, pt.y - 26, 4, pt.x, pt.y - 26, 95);
          glow.addColorStop(0, `rgba(110, 215, 255, ${0.55 * palette.night})`);
          glow.addColorStop(0.5, `rgba(130, 165, 255, ${0.22 * palette.night})`);
          glow.addColorStop(1, "rgba(110, 215, 255, 0)");
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y - 26, 95, 0, Math.PI * 2);
          ctx.fill();
        }
      };

      const midBridge = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
      drawPylon(p1, approachSW, midBridge);
      drawPylon(p2, midBridge, approachNE);
    }

    for (const sm of this.seamarks) {
      const blink = Math.sin(nowSec * 2.4 + sm.phase) > 0.25;
      const isRed = /red/i.test(sm.color);
      const isGreen = /green/i.test(sm.color);
      const col = isRed ? "#ff4d4f" : isGreen ? "#32d777" : "#ffe066";
      const r = Math.max(4, 3.2 / camera.zoom);

      ctx.fillStyle = blink ? col : "rgba(180,190,200,0.45)";
      ctx.beginPath();
      ctx.arc(sm.x, sm.y, r, 0, Math.PI * 2);
      ctx.fill();

      if (blink && (palette.night > 0.25 || camera.zoom > 0.22)) {
        const glowR = r * (palette.night > 0.4 ? 6.5 : 3.2);
        const g = ctx.createRadialGradient(sm.x, sm.y, 0, sm.x, sm.y, glowR);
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
        ctx.arc(sm.x, sm.y, glowR, 0, Math.PI * 2);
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
