import type { DioramaCamera } from "../core/camera";
import type { ResolvedMapPalette } from "./palette";
import type { HarborWeather } from "../types/diorama";

interface CloudSeed {
  x: number;
  y: number;
  rx: number;
  ry: number;
  speed: number;
}

export class AtmosphereLayer {
  private readonly clouds: CloudSeed[];

  constructor() {
    this.clouds = Array.from({ length: 6 }, (_, i) => ({
      x: (i * 0.19) % 1,
      y: 0.12 + ((i * 0.27) % 0.76),
      rx: 140 + (i % 3) * 70,
      ry: 55 + (i % 2) * 32,
      speed: 0.003 + (i % 3) * 0.0014,
    }));
  }

  draw(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    weather: HarborWeather | null,
    nowSec: number
  ): void {
    const w = camera.viewportW;
    const h = camera.viewportH;
    const wx = (weather?.wx ?? "").toUpperCase();
    const isFoggy = wx.includes("BR") || wx.includes("FG") || wx.includes("HZ");
    const isRainy = wx.includes("RA") || wx.includes("DZ");

    ctx.save();
    const cloudAlpha = isFoggy ? 0.2 : palette.night > 0.5 ? 0.05 : 0.11;
    for (const c of this.clouds) {
      const cx = (((c.x + nowSec * c.speed) % 1.3) - 0.15) * w;
      const cy = c.y * h;
      const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, c.rx);
      const col = palette.night > 0.5 ? "160, 195, 230" : "255, 252, 245";
      g.addColorStop(0, `rgba(${col}, ${cloudAlpha})`);
      g.addColorStop(1, `rgba(${col}, 0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(cx, cy, c.rx, c.ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    if (isRainy) {
      ctx.save();
      ctx.strokeStyle =
        palette.night > 0.5 ? "rgba(180, 215, 255, 0.22)" : "rgba(255, 255, 255, 0.32)";
      ctx.lineWidth = 1;
      for (let i = 0; i < 65; i++) {
        const rx = ((i * 97 + nowSec * 120) % (w + 120)) - 60;
        const ry = ((i * 173 + nowSec * 480) % (h + 120)) - 60;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - 5, ry + 16);
        ctx.stroke();
      }
      ctx.restore();
    }

    if (palette.dusk > 0.05) {
      ctx.save();
      const dg = ctx.createLinearGradient(0, 0, w, h);
      dg.addColorStop(0, `rgba(255, 165, 95, ${0.14 * palette.dusk})`);
      dg.addColorStop(1, `rgba(90, 55, 110, ${0.12 * palette.dusk})`);
      ctx.fillStyle = dg;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    ctx.save();
    const vg = ctx.createRadialGradient(
      w / 2,
      h / 2,
      Math.min(w, h) * 0.36,
      w / 2,
      h / 2,
      Math.hypot(w, h) * 0.62
    );
    vg.addColorStop(0, "rgba(0,0,0,0)");
    vg.addColorStop(1, palette.night > 0.5 ? "rgba(4,10,18,0.42)" : "rgba(25,45,60,0.14)");
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
}
