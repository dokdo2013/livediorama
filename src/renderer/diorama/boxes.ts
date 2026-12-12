import { shade } from "./geometry";
import { isFullQuality } from "../render-quality";

/**
 * Tiny box-model painter: vehicles and rail cars are a handful of boxes drawn
 * through the diorama camera (orthographic, tilted). They are painted once per
 * heading into a sprite and then blitted, never re-modelled per frame.
 */

export interface ModelBox {
  /** Center offset along the vehicle: forward and to the right (meters). */
  f: number;
  r: number;
  /** Half length and half width (meters). */
  hl: number;
  hw: number;
  z0: number;
  z1: number;
  top: string;
  side: string;
}

export interface SpriteView {
  /** Forward direction in screen-aligned ground axes (radians, 0 = screen right, clockwise). */
  angle: number;
  pitch: number;
  lift: number;
  /** Sprite pixels per meter and sprite center. */
  ppm: number;
  center: number;
}

export function paintBoxes(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  boxes: readonly ModelBox[],
  view: SpriteView
): void {
  const fx = Math.cos(view.angle);
  const fy = Math.sin(view.angle);
  const rx = -fy;
  const ry = fx;
  const project = (f: number, r: number, z: number): [number, number] => [
    view.center + (fx * f + rx * r) * view.ppm,
    view.center + ((fy * f + ry * r) * view.pitch - z * view.lift) * view.ppm,
  ];

  const order = boxes
    .map((b) => ({ b, depth: fy * b.f + ry * b.r }))
    .sort((p, q) => p.depth - q.depth || p.b.z0 - q.b.z0);

  // Contact shadow under the whole model
  ctx.fillStyle = "rgba(10, 18, 28, 0.3)";
  for (const { b } of order) {
    if (b.z0 > 1.2) continue;
    const pad = 0.35;
    const c = [
      project(b.f + b.hl + pad, b.r - b.hw - pad, 0),
      project(b.f + b.hl + pad, b.r + b.hw + pad, 0),
      project(b.f - b.hl - pad, b.r + b.hw + pad, 0),
      project(b.f - b.hl - pad, b.r - b.hw - pad, 0),
    ];
    ctx.beginPath();
    ctx.moveTo(c[0][0] + 1, c[0][1] + 1);
    for (let i = 1; i < 4; i++) ctx.lineTo(c[i][0] + 1, c[i][1] + 1);
    ctx.closePath();
    ctx.fill();
  }

  for (const { b } of order) {
    const corners: Array<[number, number]> = [
      [b.f + b.hl, b.r - b.hw],
      [b.f + b.hl, b.r + b.hw],
      [b.f - b.hl, b.r + b.hw],
      [b.f - b.hl, b.r - b.hw],
    ];
    // Outward normals of the four side faces, in screen-ground axes.
    const normals: Array<[number, number]> = [
      [fx, fy],
      [rx, ry],
      [-fx, -fy],
      [-rx, -ry],
    ];
    if (view.lift > 0.01) {
      for (let i = 0; i < 4; i++) {
        if (normals[i][1] <= 0.02) continue;
        const a = corners[i];
        const c = corners[(i + 1) % 4];
        const p0 = project(a[0], a[1], b.z0);
        const p1 = project(c[0], c[1], b.z0);
        const p2 = project(c[0], c[1], b.z1);
        const p3 = project(a[0], a[1], b.z1);
        ctx.beginPath();
        ctx.moveTo(p0[0], p0[1]);
        ctx.lineTo(p1[0], p1[1]);
        ctx.lineTo(p2[0], p2[1]);
        ctx.lineTo(p3[0], p3[1]);
        ctx.closePath();
        ctx.fillStyle = shade(b.side, 0.9 + normals[i][0] * 0.14);
        ctx.fill();
      }
    }
    ctx.beginPath();
    corners.forEach((c, i) => {
      const p = project(c[0], c[1], b.z1);
      if (i === 0) ctx.moveTo(p[0], p[1]);
      else ctx.lineTo(p[0], p[1]);
    });
    ctx.closePath();
    ctx.fillStyle = b.top;
    ctx.fill();
  }
}

/** Canvases a SpriteCache may create per animation frame, across all caches (see `get`). */
const NEW_PER_FRAME = 8;
let frameStamp = -1;
let createdThisFrame = 0;

/** Sprites keyed by model, color, heading bucket and view; oldest entries are dropped first. */
export class SpriteCache {
  private readonly cache = new Map<string, HTMLCanvasElement | OffscreenCanvas>();

  constructor(private readonly maxEntries = 480) {}

  get size(): number {
    return this.cache.size;
  }

  get(
    key: string,
    radiusM: number,
    ppm: number,
    paint: (ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, center: number) => void
  ): HTMLCanvasElement | OffscreenCanvas | null {
    const hit = this.cache.get(key);
    if (hit) return hit;
    // The key carries the heading bucket and the camera pitch, so a rotation or tilt asks for a new canvas
    // for every vehicle at once. Creating them all in one frame stalled it (a GPU-backed canvas each);
    // past the per-frame cap the caller skips drawing that vehicle for a frame and it fills in next frame.
    const stamp = typeof performance !== "undefined" ? Math.floor(performance.now() / 16) : 0;
    if (stamp !== frameStamp) {
      frameStamp = stamp;
      createdThisFrame = 0;
    }
    // High never skips a vehicle for a frame (it would flicker).
    if (createdThisFrame >= NEW_PER_FRAME && !isFullQuality()) return null;
    createdThisFrame++;
    const size = Math.ceil(radiusM * 2 * ppm);
    let canvas: HTMLCanvasElement | OffscreenCanvas;
    if (typeof OffscreenCanvas !== "undefined") canvas = new OffscreenCanvas(size, size);
    else if (typeof document !== "undefined") {
      canvas = Object.assign(document.createElement("canvas"), { width: size, height: size });
    } else return null;
    const ctx = canvas.getContext("2d") as
      | CanvasRenderingContext2D
      | OffscreenCanvasRenderingContext2D
      | null;
    if (!ctx) return null;
    paint(ctx, size / 2);
    if (this.cache.size >= this.maxEntries) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) this.cache.delete(oldest);
    }
    this.cache.set(key, canvas);
    return canvas;
  }
}
