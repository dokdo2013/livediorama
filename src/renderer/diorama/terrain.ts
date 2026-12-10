/**
 * Ground cover and relief for scenes that are mostly green hills rather than a built-up port
 * (Panama Canal): a tropical ground tone, a canopy texture for mapped forest, and a baked hill
 * shade image laid over the land.
 *
 * All of it is painted into the static ground layer, so nothing here runs per frame. The hill
 * shade is a grey PNG made offline from the AWS Terrain Tiles (SRTM-derived) by
 * scripts/build_panama_canal.py: 128 is flat ground, darker and lighter is relief lit from the
 * north-west.
 */
import type { LocalProjection } from "../../core/projection";
import { hash01 } from "./geometry";

export interface TerrainShadeConfig {
  url: string;
  bbox: { minLat: number; minLon: number; maxLat: number; maxLon: number };
  /** Elevation range inside the bbox (m), for the record. */
  elevationM: [number, number];
}

export type GroundCover = "tropical";

/** Day and night tones of the open ground and of the forest canopy in the tropics. */
// Night tones were within a few levels of the map's own `land` (#1C2635) and `roadMajor` (#465061),
// so a tropical scene at night was one flat dark mass with the airfield only visible through its
// runway lights (2026-07 Istanbul review: measured forest (37,45,58) and road (37,45,58), identical).
// The cover tones are pushed apart at night: forest the darkest, scrub and ground clearly lighter,
// so land cover reads as shapes instead of one wash.
const TROPICAL = {
  ground: { day: "#86a262", night: "#1E3226" },
  forest: { day: "#4f7a3e", night: "#0A1710" },
  scrub: { day: "#7b9656", night: "#1B2E24" },
  wetland: { day: "#7f9a6a", night: "#142C28" },
};

const rgb = (color: string): [number, number, number] => {
  // `#rrggbb` and `rgb(r,g,b)` both reach here. Accepting only the hex form made `parseInt` return NaN
  // for every rgb() input, which painted the whole canopy black: the airport passes `shade(...)`, and
  // `shade` always returns rgb() (Frankfurt review: "the forest fill is exactly rgb(0,0,0)").
  if (color.startsWith("#")) {
    const v = parseInt(color.slice(1), 16);
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  }
  const m = color.match(/(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [128, 128, 128];
};

/** Linear blend of two '#rrggbb' colours (t = 0 gives a, 1 gives b). */
export function mixHex(a: string, b: string, t: number): string {
  const k = Math.max(0, Math.min(1, t));
  const ca = rgb(a);
  const cb = rgb(b);
  const c = ca.map((v, i) => Math.round(v + (cb[i] - v) * k));
  return `#${((1 << 24) | (c[0] << 16) | (c[1] << 8) | c[2]).toString(16).slice(1)}`;
}

/** Tone of a ground cover class at the current night level. */
export function coverTone(kind: keyof typeof TROPICAL, night: number): string {
  const t = TROPICAL[kind];
  return mixHex(t.day, t.night, night);
}

type PatternCanvas = HTMLCanvasElement | OffscreenCanvas;
const patterns = new Map<string, CanvasPattern | null>();

function makeCanvas(size: number): PatternCanvas | null {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(size, size);
  if (typeof document !== "undefined") return Object.assign(document.createElement("canvas"), { width: size, height: size });
  return null;
}

/**
 * Canopy texture: one 160 m tile of overlapping crowns (6-13 m radius) in three tones of the
 * forest colour, used as a repeating fill under the ground transform (1 pattern pixel = 1 m).
 * Cached per colour; returns null where no canvas exists (tests).
 */
export function canopyPattern(ctx: CanvasRenderingContext2D, base: string, scale = 1): CanvasPattern | string {
  // `scale` multiplies the tile and the crowns together, so one pattern serves two viewing distances.
  // The default 160 m tile with 6-13 m crowns is for the tropical ground cover, where the canopy fills
  // the frame at a close zoom. An airport is read from far out (Frankfurt opens at 0.113 px/m): there
  // the 160 m tile is 18 px, a 12-26 m crown lands on 1.4-3 px, and the fill reads as per-pixel noise -
  // "very fine, high-contrast noise ... turns harsh at this zoom" (Frankfurt review 2026-12-10). At
  // scale 3 the crowns come out 4-9 px, which reads as crowns.
  const key = `${base}|${scale}`;
  let p = patterns.get(key);
  if (p === undefined) {
    p = null;
    const size = Math.round(160 * scale);
    const canvas = makeCanvas(size);
    const c = canvas?.getContext("2d") as CanvasRenderingContext2D | null | undefined;
    if (canvas && c) {
      // The gaps between crowns are the canopy in shadow, not a void. At the default scale the 18 %
      // darkening was hidden by how densely the crowns packed; at scale 3 the tint showed between larger
      // crowns and the review measured the fill as rgb(0,0,0) - "holes in the map". Keep the base itself
      // and let the crown tones carry the texture. The crown count also stays at the default density per
      // tile unit: dividing it by scale^2 spread the crowns thin, "more like a night sky than a forest".
      c.fillStyle = mixHex(base, "#000000", 0.08);
      c.fillRect(0, 0, size, size);
      const tones = [mixHex(base, "#000000", 0.1), base, mixHex(base, "#ffffff", 0.1)];
      const count = Math.round(230 * scale * scale);
      for (let i = 0; i < count; i++) {
        const x = hash01(i, 1.7) * size;
        const y = hash01(i, 5.3) * size;
        const r = (6 + hash01(i, 9.1) * 7) * scale;
        c.fillStyle = tones[i % 3];
        // Wrap crowns across the tile edges so the repeat has no seams.
        for (const dx of [-size, 0, size]) {
          for (const dy of [-size, 0, size]) {
            if (x + dx + r < 0 || x + dx - r > size || y + dy + r < 0 || y + dy - r > size) continue;
            c.beginPath();
            c.arc(x + dx, y + dy, r, 0, Math.PI * 2);
            c.fill();
          }
        }
      }
      p = ctx.createPattern(canvas as CanvasImageSource, "repeat");
    }
    patterns.set(key, p);
  }
  return p ?? base;
}

/** The baked hill shade over the scene bbox, in world metres. */
export class TerrainShade {
  private img: HTMLImageElement | null = null;
  private loaded = false;
  private failed = false;
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;

  constructor(cfg: TerrainShadeConfig, projection: LocalProjection) {
    const nw = projection.lonLatToWorld(cfg.bbox.minLon, cfg.bbox.maxLat);
    const se = projection.lonLatToWorld(cfg.bbox.maxLon, cfg.bbox.minLat);
    this.x0 = nw.x;
    this.y0 = nw.y;
    this.x1 = se.x;
    this.y1 = se.y;
    if (typeof Image === "undefined") {
      this.failed = true;
      return;
    }
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      this.loaded = true;
    };
    img.onerror = () => {
      this.failed = true;
    };
    img.src = cfg.url;
    this.img = img;
  }

  /** Loaded or given up: part of the static cache key, so the layer is re-baked once. */
  get settled(): boolean {
    return this.loaded || this.failed;
  }

  /** Paint the relief over whatever is already on the (land-clipped) ground. */
  draw(ctx: CanvasRenderingContext2D, night: number): void {
    if (!this.loaded || !this.img) return;
    ctx.save();
    ctx.globalCompositeOperation = "soft-light";
    ctx.globalAlpha = 1 - 0.5 * night;
    // Twice: one soft-light pass alone is too faint for 0-200 m hills at diorama scale.
    ctx.drawImage(this.img, this.x0, this.y0, this.x1 - this.x0, this.y1 - this.y0);
    ctx.globalAlpha = 0.55 - 0.3 * night;
    ctx.drawImage(this.img, this.x0, this.y0, this.x1 - this.x0, this.y1 - this.y0);
    ctx.restore();
  }
}
