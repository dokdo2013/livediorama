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

interface SnowSeed {
  rx: number;
  ry: number;
  r: number;
  speed: number;
  phase: number;
  alpha: number;
}

export interface WeatherPhenomena {
  snow: "none" | "light" | "moderate" | "heavy";
  rain: "none" | "light" | "moderate" | "heavy";
  fog: boolean;
  /** Short badge code when precipitation or fog is active, else null */
  tag: "snow" | "sleet" | "rain" | "fog" | null;
}

/**
 * Parses standard ICAO METAR weather codes (wxString or rawOb) into live precipitation/fog states.
 * Supports optional ?wx=SN|RA|FG URL override for previewing real weather rendering on clear days.
 */
export function parseWeatherPhenomena(
  weather: HarborWeather | null,
  overrideWx?: string | null
): WeatherPhenomena {
  // A clear-sky override (?wx=CLR) replaces the live report instead of being added to it.
  const clear = /^(CLR|SKC|NSC|NSW|CAVOK)$/i.test((overrideWx ?? "").trim());
  const combined = (clear ? "" : `${overrideWx ?? ""} ${weather?.wx ?? ""}`).toUpperCase().trim();
  const tokens = combined.split(/\s+/).filter(Boolean);

  let snow: WeatherPhenomena["snow"] = "none";
  let rain: WeatherPhenomena["rain"] = "none";
  let fog = false;

  for (const tok of tokens) {
    const intensity: "light" | "moderate" | "heavy" = tok.startsWith("+")
      ? "heavy"
      : tok.startsWith("-")
        ? "light"
        : "moderate";
    const body = tok.replace(/^[+-]/, "");

    if (
      body.includes("SN") ||
      body.includes("SG") ||
      body.includes("PL") ||
      body.includes("GS")
    ) {
      snow = intensity;
    }
    if (body.includes("RA") || body.includes("DZ")) {
      rain = intensity;
    }
    if (body.includes("FG") || body.includes("BR") || body.includes("HZ")) {
      fog = true;
    }
  }

  let tag: WeatherPhenomena["tag"] = null;
  if (snow !== "none" && rain !== "none") tag = "sleet";
  else if (snow !== "none") tag = "snow";
  else if (rain !== "none") tag = "rain";
  else if (fog) tag = "fog";

  return { snow, rain, fog, tag };
}

export class AtmosphereLayer {
  private readonly clouds: CloudSeed[];
  private readonly flakes: SnowSeed[];

  constructor() {
    this.clouds = Array.from({ length: 6 }, (_, i) => ({
      x: (i * 0.19) % 1,
      y: 0.12 + ((i * 0.27) % 0.76),
      rx: 140 + (i % 3) * 70,
      ry: 55 + (i % 2) * 32,
      speed: 0.003 + (i % 3) * 0.0014,
    }));

    // Deterministic flake pool for live METAR snow rendering
    let seed = 20261207;
    const rand = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
      return (seed >>> 0) / 4294967295;
    };
    this.flakes = Array.from({ length: 110 }, () => ({
      rx: rand(),
      ry: rand(),
      r: 1.0 + rand() * 2.0,
      speed: 22 + rand() * 30,
      phase: rand() * Math.PI * 2,
      alpha: 0.35 + rand() * 0.5,
    }));
  }

  draw(
    ctx: CanvasRenderingContext2D,
    camera: DioramaCamera,
    palette: ResolvedMapPalette,
    weather: HarborWeather | null,
    nowSec: number,
    opts?: { reducedMotion?: boolean; wxOverride?: string | null; particleScale?: number }
  ): void {
    const w = camera.viewportW;
    const h = camera.viewportH;
    const phen = parseWeatherPhenomena(weather, opts?.wxOverride);
    const reduced = Boolean(opts?.reducedMotion);
    const pScale = opts?.particleScale ?? 1;
    const windKt = weather?.windKt ?? 6;

    // 1. Soft rain/snow clouds. Not in clear air or mist: there the screen-fixed ellipses read as
    //    pale stains on open water; mist is the veil and the soft bands below.
    ctx.save();
    const cloudAlpha = phen.snow !== "none" || phen.rain !== "none" ? 0.15 : 0;
    for (const c of cloudAlpha > 0 ? this.clouds : []) {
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

    // Fog and mist: slow bands that hug the lower part of the model and thin out upward.
    const fogDensity = phen.fog ? 0.3 : 0;
    if (fogDensity > 0) {
      ctx.save();
      const col = palette.night > 0.5 ? "120, 140, 165" : "236, 240, 244";
      const veil = ctx.createLinearGradient(0, 0, 0, h);
      veil.addColorStop(0, `rgba(${col}, ${fogDensity * 0.35})`);
      veil.addColorStop(1, `rgba(${col}, ${fogDensity * 0.75})`);
      ctx.fillStyle = veil;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 7; i++) {
        const bandY = h * (0.22 + i * 0.12) + Math.sin(nowSec * 0.05 + i * 1.7) * 14;
        const bandX = ((((i * 0.37 + nowSec * (0.004 + (i % 3) * 0.002)) % 1.6) + 1.6) % 1.6 - 0.3) * w;
        const rx = w * (0.34 + (i % 3) * 0.1);
        const ry = 34 + (i % 4) * 16;
        ctx.save();
        ctx.translate(bandX, bandY);
        ctx.scale(1, ry / rx);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
        g.addColorStop(0, `rgba(${col}, ${fogDensity * 0.6})`);
        g.addColorStop(1, `rgba(${col}, 0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    // 2. Live METAR Rain (RA / DZ / SHRA / TSRA)
    if (phen.rain !== "none" && !reduced && pScale > 0) {
      const baseDropCount = phen.rain === "heavy" ? 110 : phen.rain === "light" ? 42 : 70;
      const dropCount = Math.max(12, Math.round(baseDropCount * pScale));
      const slant = Math.max(-14, Math.min(14, windKt * 0.65));
      ctx.save();
      ctx.strokeStyle =
        palette.night > 0.5 ? "rgba(180, 215, 255, 0.24)" : "rgba(255, 255, 255, 0.34)";
      ctx.lineWidth = 1;
      for (let i = 0; i < dropCount; i++) {
        const rx = ((i * 97 + nowSec * (110 + windKt * 6)) % (w + 120)) - 60;
        const ry = ((i * 173 + nowSec * 500) % (h + 120)) - 60;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - slant * 0.6, ry + 16);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3. Live METAR Snow (SN / SG / PL / SHSN / BLSN / RASN)
    if (phen.snow !== "none" && !reduced && pScale > 0) {
      const baseCount = phen.snow === "heavy" ? 110 : phen.snow === "light" ? 45 : 75;
      const count = Math.max(12, Math.round(baseCount * pScale));
      const driftX = Math.max(-28, Math.min(28, windKt * 1.5));
      ctx.save();
      ctx.fillStyle = palette.night > 0.45 ? "#ECF6FF" : "#FFFFFF";
      for (let i = 0; i < count; i++) {
        const f = this.flakes[i];
        const y = ((f.ry * h + nowSec * f.speed) % (h + 24)) - 12;
        const sway = Math.sin(nowSec * 1.25 + f.phase) * 15;
        const x =
          ((((f.rx * w + nowSec * driftX + sway) % (w + 24)) + (w + 24)) % (w + 24)) - 12;
        ctx.globalAlpha = f.alpha * (palette.night > 0.45 ? 0.92 : 0.78);
        ctx.beginPath();
        ctx.arc(x, y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 4. Dusk warm/violet wash
    if (palette.dusk > 0.05) {
      ctx.save();
      const dg = ctx.createLinearGradient(0, 0, w, h);
      dg.addColorStop(0, `rgba(255, 165, 95, ${0.14 * palette.dusk})`);
      dg.addColorStop(1, `rgba(90, 55, 110, ${0.12 * palette.dusk})`);
      ctx.fillStyle = dg;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    // 5. Subtle cartographic vignette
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
