import type { DioramaCamera } from "../core/camera";
import type { LocalProjection } from "../core/projection";
import type { SeasonState } from "../core/seasonality";
import type { ResolvedMapPalette } from "./palette";
import type { SeasonalAnchor } from "../types/diorama";

interface SnowFlake {
  rx: number;
  ry: number;
  r: number;
  speed: number;
  driftPhase: number;
  alpha: number;
}

const ORNAMENT_COLORS = ["#F5C542", "#E64A45", "#4ADE9B", "#7CCDE0", "#FFF2B2"] as const;

/**
 * Shared 2.5D Seasonal Overlay Renderer (Christmas / Winter Holiday).
 * Renders camera-aligned miniature Christmas trees, warm fairy-light garlands,
 * and gentle snow particles without touching Fable's core terrain/atmosphere files.
 */
export class SeasonalOverlayRenderer {
  private flakes: SnowFlake[] = [];

  constructor(count = 72) {
    // Deterministic seeded flakes so visual snapshots stay clean and stable
    let seed = 12252026;
    const rand = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
      return (seed >>> 0) / 4294967295;
    };
    for (let i = 0; i < count; i++) {
      this.flakes.push({
        rx: rand(),
        ry: rand(),
        r: 1.0 + rand() * 1.9,
        speed: 18 + rand() * 26,
        driftPhase: rand() * Math.PI * 2,
        alpha: 0.28 + rand() * 0.45,
      });
    }
  }

  /**
   * Draws 2.5D seasonal props (trees + garlands) and optional snow in a diorama scene.
   */
  drawScene(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    projection: LocalProjection,
    anchors: readonly SeasonalAnchor[] | undefined,
    palette: ResolvedMapPalette,
    season: SeasonState,
    nowSec: number,
    windKt: number,
    reducedMotion: boolean
  ): void {
    if (!season.isFestive) return;

    const z = camera.zoom;
    const nightBoost = Math.max(palette.night, palette.dusk * 0.72);

    // 1. Sort anchors back-to-front by camera depth so foreground trees occlude rear ones
    if (anchors && anchors.length > 0) {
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

    // 2. Subtle atmospheric winter snowfall (screen-space, unobtrusive)
    if (!reducedMotion && season.snowDensity > 0) {
      this.drawSnowParticles(
        ctx,
        camera.viewportW,
        camera.viewportH,
        nowSec,
        palette.night,
        windKt,
        0.75
      );
    }
  }

  /**
   * Draws a very subtle winter snowfall shimmer over the World Atlas during Christmas season.
   */
  drawWorldAtlasSnow(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    season: SeasonState,
    nowSec: number,
    nightFactor: number,
    reducedMotion: boolean
  ): void {
    if (!season.isFestive || reducedMotion) return;
    this.drawSnowParticles(ctx, w, h, nowSec, nightFactor, 4, 0.42);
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

    // Miniature diorama tree: tall enough to read clearly as a plaza landmark
    const heightM = 28 * scale;
    const top = camera.worldToScreen(wx, wy, heightM);
    const pxHeight = Math.max(14, Math.min(54, base.sy - top.sy));
    const pxWidth = pxHeight * 0.62;

    ctx.save();

    // Warm golden glow pool at dusk & night
    if (nightBoost > 0.08) {
      const glowR = pxWidth * 1.45;
      const g = ctx.createRadialGradient(base.sx, base.sy, 1, base.sx, base.sy, glowR);
      g.addColorStop(0, `rgba(255, 214, 122, ${(0.38 * nightBoost).toFixed(3)})`);
      g.addColorStop(0.55, `rgba(245, 175, 76, ${(0.14 * nightBoost).toFixed(3)})`);
      g.addColorStop(1, "rgba(245, 175, 76, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(base.sx, base.sy, glowR, glowR * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ground cast shadow
    ctx.fillStyle = `rgba(12, 20, 30, ${(0.22 + nightBoost * 0.14).toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(
      base.sx + pxWidth * 0.18,
      base.sy + pxWidth * 0.08,
      pxWidth * 0.56,
      pxWidth * 0.28,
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

    // 3 tiered pine cones (bottom -> middle -> top)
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
      ctx.quadraticCurveTo(base.sx, tyBase + 2.4, base.sx - halfW, tyBase);
      ctx.closePath();
      ctx.fillStyle = tier.fill;
      ctx.fill();

      // Subtle snow frost rim along upper edges
      ctx.strokeStyle =
        nightBoost > 0.5 ? "rgba(210, 232, 248, 0.36)" : "rgba(255, 255, 255, 0.55)";
      ctx.lineWidth = Math.max(0.8, Math.min(1.4, zoom * 3.5));
      ctx.beginPath();
      ctx.moveTo(base.sx - halfW * 0.84, tyBase - 0.8);
      ctx.quadraticCurveTo(base.sx, tyBase + 1.6, base.sx + halfW * 0.84, tyBase - 0.8);
      ctx.stroke();
    }

    // Twinkling ornaments across the foliage
    const ornamentPositions: ReadonlyArray<[number, number]> = [
      [-0.28, 0.24],
      [0.24, 0.28],
      [-0.04, 0.34],
      [-0.22, 0.48],
      [0.19, 0.52],
      [0.02, 0.62],
      [-0.12, 0.74],
      [0.11, 0.78],
    ];
    const bulbR = Math.max(1.1, Math.min(2.3, pxHeight * 0.055));
    for (let i = 0; i < ornamentPositions.length; i++) {
      const [ox, oy] = ornamentPositions[i];
      const twinkle = 0.65 + 0.35 * Math.sin(nowSec * 3.4 + i * 1.7 + wx * 0.01);
      ctx.globalAlpha = nightBoost > 0.3 ? 0.95 * twinkle : 0.82 * twinkle;
      ctx.fillStyle = ORNAMENT_COLORS[i % ORNAMENT_COLORS.length];
      ctx.beginPath();
      ctx.arc(base.sx + ox * pxWidth, base.sy - oy * pxHeight, bulbR, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Top star
    const starY = base.sy - pxHeight - 1.5;
    const starPulse = 0.85 + 0.15 * Math.sin(nowSec * 4.2 + wy * 0.02);
    const starR = Math.max(2.2, Math.min(4.6, pxHeight * 0.11)) * starPulse;
    if (nightBoost > 0.15) {
      ctx.fillStyle = `rgba(255, 224, 118, ${(0.5 * nightBoost).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(base.sx, starY, starR * 2.4, 0, Math.PI * 2);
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

    const bulbs = Math.max(5, Math.min(20, Math.floor(spanPx / 12)));
    const sag = Math.min(14, spanPx * 0.08);

    ctx.save();
    ctx.strokeStyle =
      nightBoost > 0.4 ? "rgba(255, 225, 165, 0.35)" : "rgba(44, 62, 74, 0.35)";
    ctx.lineWidth = 1;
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

      const twinkle = 0.62 + 0.38 * Math.sin(nowSec * 3.1 + i * 1.15);
      const color = i % 2 === 0 ? "#FFD76A" : "#FF7A6B";
      if (nightBoost > 0.25) {
        ctx.fillStyle = `rgba(255, 218, 128, ${(0.28 * nightBoost * twinkle).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(bx, by, 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = (0.65 + 0.35 * nightBoost) * twinkle;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(bx, by, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawSnowParticles(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    nowSec: number,
    nightFactor: number,
    windKt: number,
    opacityScale: number
  ): void {
    const windDriftX = Math.max(-24, Math.min(24, (windKt || 6) * 1.4));
    ctx.save();
    ctx.fillStyle = nightFactor > 0.45 ? "#EBF5FF" : "#FFFFFF";
    for (const f of this.flakes) {
      const y = ((f.ry * h + nowSec * f.speed) % (h + 24)) - 12;
      const sway = Math.sin(nowSec * 1.2 + f.driftPhase) * 14;
      const x = (((f.rx * w + nowSec * windDriftX + sway) % (w + 24)) + (w + 24)) % (w + 24) - 12;
      ctx.globalAlpha = f.alpha * opacityScale * (nightFactor > 0.45 ? 0.9 : 0.72);
      ctx.beginPath();
      ctx.arc(x, y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
