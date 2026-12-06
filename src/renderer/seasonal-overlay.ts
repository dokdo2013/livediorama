import type { DioramaCamera } from "../core/camera";
import type { LocalProjection } from "../core/projection";
import type { SeasonState } from "../core/seasonality";
import type { ResolvedMapPalette } from "./palette";
import type { SeasonalAnchor } from "../types/diorama";

const ORNAMENT_COLORS = ["#F5C542", "#D94A45", "#4ADE9B", "#7CCDE0", "#FFF2B2"] as const;

/**
 * Shared 2.5D Seasonal Overlay Renderer (Christmas / Holiday Decor).
 * Renders tasteful, understated miniature plaza Christmas trees and warm garlands
 * aligned to the scene's 2.5D DioramaCamera. Precipitation (snow/rain) is handled
 * strictly by AtmosphereLayer from live METAR weather — never forced by season.
 */
export class SeasonalOverlayRenderer {
  drawScene(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    projection: LocalProjection,
    anchors: readonly SeasonalAnchor[] | undefined,
    palette: ResolvedMapPalette,
    season: SeasonState,
    nowSec: number
  ): void {
    if (!season.isFestive || !anchors || anchors.length === 0) return;

    const z = camera.zoom;
    const nightBoost = Math.max(palette.night, palette.dusk * 0.72);

    const items = anchors
      .map((a) => {
        const w = projection.lonLatToWorld(a.lon, a.lat);
        return { anchor: a, wx: w.x, wy: w.y, depth: camera.depthOf(w.x, w.y) };
      })
      .sort((a, b) => a.depth - b.depth);

    for (const item of items) {
      if (item.anchor.kind === "garland" && item.anchor.toLon != null && item.anchor.toLat != null) {
        const toW = projection.lonLatToWorld(item.anchor.toLon, item.anchor.toLat);
        this.drawGarland(ctx, camera, item.wx, item.wy, toW.x, toW.y, nightBoost, nowSec);
      } else {
        this.drawChristmasTree(
          ctx,
          camera,
          item.wx,
          item.wy,
          item.anchor.scale ?? 1,
          z,
          nightBoost,
          nowSec
        );
      }
    }
  }

  private drawChristmasTree(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    wx: number,
    wy: number,
    scale: number,
    zoom: number,
    nightBoost: number,
    nowSec: number
  ): void {
    const base = camera.worldToScreen(wx, wy, 0);
    if (
      base.sx < -80 ||
      base.sx > camera.viewportW + 80 ||
      base.sy < -80 ||
      base.sy > camera.viewportH + 120
    ) {
      return;
    }

    const heightM = 24 * scale;
    const top = camera.worldToScreen(wx, wy, heightM);
    const pxHeight = Math.max(13, Math.min(46, base.sy - top.sy));
    const pxWidth = pxHeight * 0.6;

    ctx.save();

    // Subtle warm plaza glow at dusk & night
    if (nightBoost > 0.08) {
      const glowR = pxWidth * 1.35;
      const g = ctx.createRadialGradient(base.sx, base.sy, 1, base.sx, base.sy, glowR);
      g.addColorStop(0, `rgba(255, 214, 122, ${(0.34 * nightBoost).toFixed(3)})`);
      g.addColorStop(0.55, `rgba(245, 175, 76, ${(0.12 * nightBoost).toFixed(3)})`);
      g.addColorStop(1, "rgba(245, 175, 76, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(base.sx, base.sy, glowR, glowR * 0.6, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ground cast shadow
    ctx.fillStyle = `rgba(12, 20, 30, ${(0.22 + nightBoost * 0.12).toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(
      base.sx + pxWidth * 0.18,
      base.sy + pxWidth * 0.08,
      pxWidth * 0.52,
      pxWidth * 0.25,
      0.15,
      0,
      Math.PI * 2
    );
    ctx.fill();

    // Trunk
    const trunkW = Math.max(2, pxWidth * 0.16);
    const trunkH = Math.max(2.5, pxHeight * 0.14);
    ctx.fillStyle = "#5C3D28";
    ctx.fillRect(base.sx - trunkW / 2, base.sy - trunkH, trunkW, trunkH);

    // 3 tiered pine cones (clean evergreen, understated)
    const tiers = [
      { y0: 0.12, y1: 0.54, w: 1.0, fill: nightBoost > 0.5 ? "#174E3B" : "#1E6649" },
      { y0: 0.36, y1: 0.78, w: 0.78, fill: nightBoost > 0.5 ? "#1D5E46" : "#247A57" },
      { y0: 0.62, y1: 1.0, w: 0.52, fill: nightBoost > 0.5 ? "#247054" : "#2D8E66" },
    ];

    for (const tier of tiers) {
      const tyBase = base.sy - pxHeight * tier.y0;
      const tyTip = base.sy - pxHeight * tier.y1;
      const halfW = (pxWidth * tier.w) / 2;

      ctx.beginPath();
      ctx.moveTo(base.sx, tyTip);
      ctx.lineTo(base.sx + halfW, tyBase);
      ctx.quadraticCurveTo(base.sx, tyBase + 2.2, base.sx - halfW, tyBase);
      ctx.closePath();
      ctx.fillStyle = tier.fill;
      ctx.fill();

      ctx.strokeStyle =
        nightBoost > 0.5 ? "rgba(18, 46, 36, 0.5)" : "rgba(255, 252, 240, 0.24)";
      ctx.lineWidth = Math.max(0.7, Math.min(1.2, zoom * 3));
      ctx.stroke();
    }

    // Subtle ornaments
    const ornamentPositions: ReadonlyArray<[number, number]> = [
      [-0.26, 0.25],
      [0.23, 0.29],
      [-0.03, 0.36],
      [-0.20, 0.50],
      [0.18, 0.54],
      [0.01, 0.65],
      [-0.10, 0.77],
    ];
    const bulbR = Math.max(1.0, Math.min(2.0, pxHeight * 0.05));
    for (let i = 0; i < ornamentPositions.length; i++) {
      const [ox, oy] = ornamentPositions[i];
      const twinkle = 0.72 + 0.28 * Math.sin(nowSec * 2.6 + i * 1.7 + wx * 0.01);
      ctx.globalAlpha = nightBoost > 0.3 ? 0.92 * twinkle : 0.78 * twinkle;
      ctx.fillStyle = ORNAMENT_COLORS[i % ORNAMENT_COLORS.length];
      ctx.beginPath();
      ctx.arc(base.sx + ox * pxWidth, base.sy - oy * pxHeight, bulbR, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Top star
    const starY = base.sy - pxHeight - 1.5;
    const starPulse = 0.88 + 0.12 * Math.sin(nowSec * 3.2 + wy * 0.02);
    const starR = Math.max(2.0, Math.min(4.2, pxHeight * 0.105)) * starPulse;
    if (nightBoost > 0.15) {
      ctx.fillStyle = `rgba(255, 224, 118, ${(0.44 * nightBoost).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(base.sx, starY, starR * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#FFE066";
    ctx.beginPath();
    for (let p = 0; p < 10; p++) {
      const ang = (p * Math.PI) / 5 - Math.PI / 2;
      const rad = p % 2 === 0 ? starR : starR * 0.45;
      const sx = base.sx + Math.cos(ang) * rad;
      const sy = starY + Math.sin(ang) * rad;
      if (p === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  private drawGarland(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    nightBoost: number,
    nowSec: number
  ): void {
    const p1 = camera.worldToScreen(x1, y1, 10);
    const p2 = camera.worldToScreen(x2, y2, 10);
    const spanPx = Math.hypot(p2.sx - p1.sx, p2.sy - p1.sy);
    if (spanPx < 16) return;

    const bulbs = Math.max(5, Math.min(18, Math.floor(spanPx / 13)));
    const sag = Math.min(12, spanPx * 0.075);

    ctx.save();
    ctx.strokeStyle =
      nightBoost > 0.4 ? "rgba(255, 225, 165, 0.30)" : "rgba(44, 62, 74, 0.28)";
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(p1.sx, p1.sy);
    ctx.quadraticCurveTo((p1.sx + p2.sx) / 2, (p1.sy + p2.sy) / 2 + sag, p2.sx, p2.sy);
    ctx.stroke();

    for (let i = 1; i < bulbs; i++) {
      const t = i / bulbs;
      const mt = 1 - t;
      const cx = (p1.sx + p2.sx) / 2;
      const cy = (p1.sy + p2.sy) / 2 + sag;
      const bx = mt * mt * p1.sx + 2 * mt * t * cx + t * t * p2.sx;
      const by = mt * mt * p1.sy + 2 * mt * t * cy + t * t * p2.sy;

      const twinkle = 0.68 + 0.32 * Math.sin(nowSec * 2.6 + i * 1.15);
      const color = i % 2 === 0 ? "#FFD76A" : "#FFF3CC";
      if (nightBoost > 0.25) {
        ctx.fillStyle = `rgba(255, 218, 128, ${(0.24 * nightBoost * twinkle).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(bx, by, 3.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = (0.58 + 0.42 * nightBoost) * twinkle;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(bx, by, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
