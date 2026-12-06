import type { DioramaCamera } from "../../core/camera";
import type { ResolvedMapPalette } from "../palette";
import { hash01, heightScale, type Pt } from "./geometry";

/**
 * Small moving details that make the model feel alive: drifting cloud
 * shadows, gulls with ground shadows, funnel smoke, sweeping harbour lights.
 * All of it is a function of the clock; none of it is data.
 */

export interface SmokeSource {
  x: number;
  y: number;
  heading: number;
  sog: number;
  length: number;
}

interface Gull {
  cx: number;
  cy: number;
  radius: number;
  alt: number;
  speed: number;
  phase: number;
}

/** Whether a repeating flash is lit at time t (period and on-time in seconds, per-object offset 0..1). */
export function flashOn(t: number, period: number, onTime: number, offset = 0): boolean {
  const k = (((t + offset * period) % period) + period) % period;
  return k < onTime;
}

export class AmbientLife {
  private readonly gulls: Gull[] = [];
  private readonly span: number;

  constructor(anchors: readonly Pt[], private readonly center: Pt, span: number) {
    this.span = Math.max(2000, span);
    const pool = anchors.length > 0 ? anchors : [center];
    const flocks = Math.min(7, pool.length);
    for (let f = 0; f < flocks; f++) {
      const a = pool[Math.floor((f * pool.length) / flocks)];
      for (let k = 0; k < 4; k++) {
        const r = hash01(a[0] + k * 3.7, a[1] + f);
        this.gulls.push({
          cx: a[0] + (r - 0.5) * 120,
          cy: a[1] + (hash01(a[1] + k, a[0]) - 0.5) * 120,
          radius: 45 + r * 90,
          alt: 22 + hash01(k * 9.1, f * 2.3) * 40,
          speed: (0.22 + r * 0.2) * (k % 2 === 0 ? 1 : -1),
          phase: r * Math.PI * 2,
        });
      }
    }
  }

  /** Soft shadows of passing clouds sliding over land and water (daytime only). */
  drawCloudShadows(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    nowSec: number,
    windDirDeg: number | null,
    windKt: number | null
  ): void {
    const day = 1 - Math.min(1, palette.night * 1.6);
    if (day <= 0.05) return;
    // METAR wind direction is where the wind comes from; clouds drift the other way.
    const to = (((windDirDeg ?? 300) + 180) * Math.PI) / 180;
    const speed = 9 + Math.min(30, windKt ?? 8) * 0.9;
    const vx = Math.sin(to) * speed;
    const vy = -Math.cos(to) * speed;
    const wrap = this.span * 1.4;
    ctx.save();
    camera.applyGroundTransform(ctx);
    for (let i = 0; i < 6; i++) {
      const r = 380 + hash01(i * 7.1, 2) * 520;
      const bx = (hash01(i * 3.3, 9) - 0.5) * wrap + vx * nowSec;
      const by = (hash01(i * 5.9, 4) - 0.5) * wrap + vy * nowSec;
      const x = this.center[0] + ((((bx + wrap / 2) % wrap) + wrap) % wrap) - wrap / 2;
      const y = this.center[1] + ((((by + wrap / 2) % wrap) + wrap) % wrap) - wrap / 2;
      const g = ctx.createRadialGradient(x, y, r * 0.15, x, y, r);
      g.addColorStop(0, `rgba(22, 34, 52, ${0.13 * day})`);
      g.addColorStop(1, "rgba(22, 34, 52, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(x, y, r * 1.35, r * 0.8, to, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /** Gulls circling over the quays; the shadow on the ground is what sells the height. */
  drawGulls(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    nowSec: number
  ): void {
    if (camera.zoom < 0.32 || palette.night > 0.55) return;
    const hs = heightScale(camera.zoom);
    const wing = Math.max(2.2, 5.5 * camera.zoom);
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const g of this.gulls) {
      const a = g.phase + nowSec * g.speed;
      const x = g.cx + Math.cos(a) * g.radius;
      const y = g.cy + Math.sin(a) * g.radius * 0.8;
      const alt = (g.alt + Math.sin(nowSec * 0.4 + g.phase) * 6) * hs;
      const ground = camera.worldToScreen(x, y);
      if (ground.sx < -60 || ground.sx > camera.viewportW + 60 || ground.sy < -60 || ground.sy > camera.viewportH + 160) continue;
      const bird = camera.worldToScreen(x, y, alt);
      ctx.fillStyle = "rgba(10, 20, 32, 0.22)";
      ctx.beginPath();
      ctx.ellipse(ground.sx + alt * 0.12 * camera.zoom, ground.sy, wing * 0.9, wing * 0.35, 0, 0, Math.PI * 2);
      ctx.fill();
      const flap = Math.sin(nowSec * 7 + g.phase * 5) * wing * 0.45;
      ctx.strokeStyle = palette.night > 0.3 ? "rgba(220, 228, 236, 0.7)" : "rgba(250, 250, 248, 0.95)";
      ctx.lineWidth = Math.max(1, wing * 0.28);
      ctx.beginPath();
      ctx.moveTo(bird.sx - wing, bird.sy - flap);
      ctx.lineTo(bird.sx, bird.sy);
      ctx.lineTo(bird.sx + wing, bird.sy - flap);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Funnel exhaust of ships under way, bent by the wind. */
  drawSmoke(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    nowSec: number,
    ships: readonly SmokeSource[],
    windDirDeg: number | null,
    windKt: number | null
  ): void {
    if (camera.zoom < 0.2) return;
    const hs = heightScale(camera.zoom);
    const to = (((windDirDeg ?? 300) + 180) * Math.PI) / 180;
    const wind = 4 + Math.min(25, windKt ?? 6) * 0.5;
    const rgb = palette.night > 0.5 ? "150, 165, 185" : "245, 245, 242";
    ctx.save();
    for (const s of ships) {
      if (s.sog < 1.2 || s.length < 55) continue;
      const h = (s.heading * Math.PI) / 180;
      // Funnel sits toward the stern.
      const fx = s.x - Math.sin(h) * s.length * 0.3;
      const fy = s.y + Math.cos(h) * s.length * 0.3;
      const base = camera.worldToScreen(fx, fy);
      if (base.sx < -120 || base.sx > camera.viewportW + 120 || base.sy < -120 || base.sy > camera.viewportH + 200) continue;
      const stack = Math.min(34, 10 + s.length * 0.08);
      for (let k = 0; k < 6; k++) {
        const age = (((nowSec * 0.22 + k / 6 + (s.length % 7) * 0.13) % 1) + 1) % 1;
        const drift = age * (26 + wind * 3.2);
        const p = camera.worldToScreen(
          fx + Math.sin(to) * drift,
          fy - Math.cos(to) * drift,
          (stack + age * 26) * hs
        );
        const r = Math.max(1.5, (3 + age * 13) * camera.zoom * hs);
        ctx.fillStyle = `rgba(${rgb}, ${0.34 * (1 - age) * Math.min(1, age * 8)})`;
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /** Rotating beams of harbour lights at night. */
  drawBeams(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    nowSec: number,
    lights: ReadonlyArray<{ x: number; y: number; color: string; phase: number }>
  ): void {
    if (palette.night < 0.4 || lights.length === 0) return;
    ctx.save();
    camera.applyGroundTransform(ctx);
    for (const l of lights) {
      const a = nowSec * 0.9 + l.phase * 2;
      const reach = 420;
      const g = ctx.createRadialGradient(l.x, l.y, 4, l.x, l.y, reach);
      const rgb = /red/i.test(l.color) ? "255, 110, 100" : /green/i.test(l.color) ? "110, 240, 160" : "255, 240, 190";
      g.addColorStop(0, `rgba(${rgb}, ${0.34 * palette.night})`);
      g.addColorStop(1, `rgba(${rgb}, 0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(l.x, l.y);
      ctx.arc(l.x, l.y, reach, a - 0.11, a + 0.11);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}
