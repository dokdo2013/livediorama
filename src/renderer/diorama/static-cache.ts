import type { DioramaCamera } from "../../core/camera";
import { isFullQuality } from "../render-quality";

/**
 * Keeps everything that does not move (terrain, roads, buildings, yards) in an
 * off-screen bitmap that is larger than the viewport. A frame then costs one
 * drawImage instead of thousands of path fills; the bitmap is only re-baked
 * when the camera leaves the baked margin, the zoom/angle settles on a new value,
 * the lighting changes visibly, or the canvas is resized.
 */

export interface BakeState {
  x: number;
  y: number;
  zoom: number;
  viewportW: number;
  viewportH: number;
  margin: number;
  headingDeg?: number;
  tiltDeg?: number;
  pitch?: number;
}

export interface StaticLayerDrawOptions {
  /** Off-screen overdraw margin in CSS pixels (smaller saves RAM/bake time on Eco/mobile). */
  marginPx?: number;
  /** Minimum ms between incremental re-bakes while interacting. */
  minRebakeIntervalMs?: number;
  /** True while the user is actively dragging/pinching/rotating so angle re-bakes throttle cleanly. */
  interacting?: boolean;
}

export type CachePlan = "reuse" | "bake";

const MARGIN_PX = 224;
const MIN_REBAKE_INTERVAL_MS = 140;
const MAX_STRETCH = 1.45;
const DEG2RAD = Math.PI / 180;

/** Pure decision used by the cache (exported for unit tests). */
export function planStaticLayer(
  baked: BakeState | null,
  camera: Pick<DioramaCamera, "x" | "y" | "zoom" | "viewportW" | "viewportH" | "worldToScreen"> &
    Partial<Pick<DioramaCamera, "headingDeg" | "tiltDeg">>,
  opts: {
    settled: boolean;
    sinceBakeMs: number;
    keyChanged: boolean;
    minRebakeIntervalMs?: number;
    interacting?: boolean;
    /**
     * The camera changed within the last few frames (wheel, drag, pinch, keys, inertia or the zoom
     * ease). While it moves the bitmap is only ever reprojected: a bake costs 150-450 ms on the
     * harbour scenes (thousands of fills), so baking mid-gesture is exactly the stutter users see.
     * The bake happens once the view has held still (see StaticLayerCache).
     */
    moving?: boolean;
  }
): CachePlan {
  if (!baked) return "bake";
  if (opts.moving) return "reuse";
  if (opts.keyChanged) return "bake";
  if (baked.viewportW !== camera.viewportW || baked.viewportH !== camera.viewportH) return "bake";

  const minInterval = opts.minRebakeIntervalMs ?? MIN_REBAKE_INTERVAL_MS;
  const throttled = opts.sinceBakeMs < minInterval;

  // Check if camera rotation or tilt diverged from the baked bitmap.
  const camHeading = camera.headingDeg ?? baked.headingDeg ?? 0;
  const camTilt = camera.tiltDeg ?? baked.tiltDeg ?? 0;
  const bakedHeading = baked.headingDeg ?? camHeading;
  const bakedTilt = baked.tiltDeg ?? camTilt;
  const angleDiff = Math.abs(camHeading - bakedHeading) + Math.abs(camTilt - bakedTilt);
  const angleDirty = angleDiff > 0.08;

  if (angleDirty) {
    if (opts.settled && !opts.interacting) return "bake";
    // During active twist/tilt, preview smoothly via transform blit and throttle re-bakes.
    if (angleDiff > 16 && !throttled) return "bake";
    return throttled ? "reuse" : "bake";
  }

  const scale = camera.zoom / baked.zoom;
  const exact = Math.abs(scale - 1) < 0.0015;
  const c = camera.worldToScreen(baked.x, baked.y);
  const halfW = (baked.viewportW / 2 + baked.margin) * scale;
  const halfH = (baked.viewportH / 2 + baked.margin) * scale;
  const covers =
    c.sx - halfW <= 0 &&
    c.sy - halfH <= 0 &&
    c.sx + halfW >= camera.viewportW &&
    c.sy + halfH >= camera.viewportH;

  if (!covers) return throttled && !opts.settled ? "reuse" : "bake";
  if (exact) return "reuse";
  if (opts.settled && !opts.interacting) return "bake";
  if ((scale > MAX_STRETCH || scale < 1 / MAX_STRETCH) && !throttled) return "bake";
  return "reuse";
}

/** How long the camera must hold still before a deferred bake runs. */
const STILL_MS = 160;
/** Largest edge, in device pixels, of the whole-scene underlay. */
const OVERVIEW_MAX_PX = 1800;
/** A stale underlay (lighting moved on) is re-baked at most this often. */
const OVERVIEW_REFRESH_MS = 120_000;

/** Frame counter shared by every cache, so at most one deferred bake runs per frame. */
let frameId = 0;
let bakedInFrame = -1;

interface Bitmap {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  ctx: CanvasRenderingContext2D;
  state: BakeState;
  key: string;
  atMs: number;
}

function makeBitmap(pxW: number, pxH: number): { canvas: HTMLCanvasElement | OffscreenCanvas; ctx: CanvasRenderingContext2D } | null {
  const canvas =
    typeof OffscreenCanvas !== "undefined"
      ? new OffscreenCanvas(pxW, pxH)
      : Object.assign(document.createElement("canvas"), { width: pxW, height: pxH });
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D | null;
  return ctx ? { canvas, ctx } : null;
}

export class StaticLayerCache {
  private main: Bitmap | null = null;
  /** The whole scene at low resolution: shown where a reprojected `main` no longer covers the view. */
  private overview: Bitmap | null = null;
  private camSig = "";
  private camChangedMs = -Infinity;
  bakeCount = 0;

  /** Call once at the start of every frame: deferred bakes are spread one per frame across caches. */
  static beginFrame(): void {
    frameId++;
  }

  invalidate(): void {
    this.main = null;
    this.overview = null;
  }

  /**
   * Draw the static layer for the current camera, baking it first if needed.
   * `paint` receives a context whose transform is already set to device pixels
   * and a camera whose viewport is the (larger) baked area.
   *
   * While the camera moves nothing is baked: the last bitmap is reprojected (pan, zoom, rotation,
   * tilt) over a whole-scene underlay. The full bake runs once the view holds still, and only one
   * cache bakes per frame, so a settle never stacks the ground, block and roof bakes into one frame.
   */
  draw(
    target: CanvasRenderingContext2D,
    camera: DioramaCamera,
    dpr: number,
    key: string,
    nowMs: number,
    paint: (ctx: CanvasRenderingContext2D, bakeCamera: DioramaCamera) => void,
    options?: StaticLayerDrawOptions
  ): void {
    const sig = `${camera.x}|${camera.y}|${camera.zoom}|${camera.headingDeg}|${camera.tiltDeg}|${camera.viewportW}|${camera.viewportH}`;
    if (sig !== this.camSig) {
      this.camSig = sig;
      this.camChangedMs = nowMs;
    }
    const still = !options?.interacting && nowMs - this.camChangedMs >= STILL_MS;
    const marginPx = options?.marginPx ?? MARGIN_PX;
    const m = this.main;
    const plan = planStaticLayer(m?.state ?? null, camera, {
      settled: camera.isSettled(),
      sinceBakeMs: nowMs - (m?.atMs ?? -Infinity),
      keyChanged: m != null && (key !== m.key || m.state.margin !== marginPx),
      minRebakeIntervalMs: options?.minRebakeIntervalMs,
      interacting: options?.interacting,
      // High: the pre-2026-12-12 planning - a bitmap that no longer covers the view or is stretched too
      // far is re-baked during the gesture (throttled), never shown as the low-resolution underlay.
      moving: !still && !isFullQuality(),
    });
    if (plan === "bake" && (!m || bakedInFrame !== frameId || isFullQuality())) {
      this.main = this.bakeInto(this.main, camera, dpr, key, nowMs, paint, marginPx);
      bakedInFrame = frameId;
    } else if (!isFullQuality() && still && bakedInFrame !== frameId && this.overviewStale(key, nowMs)) {
      this.overview = this.bakeOverview(camera, dpr, key, nowMs, paint);
      bakedInFrame = frameId;
    }
    if (!this.main) return;
    if (this.overview && !isFullQuality() && !this.covers(this.main.state, camera)) {
      // Underlay only where the detailed bitmap does not reach, so translucent layers are not doubled.
      target.save();
      target.beginPath();
      target.rect(0, 0, camera.viewportW, camera.viewportH);
      this.withTransform(target, this.main.state, camera, () => {
        const b = this.main!.state;
        const w = b.viewportW + b.margin * 2;
        const h = b.viewportH + b.margin * 2;
        target.rect(-w / 2, -h / 2, w, h);
      });
      target.clip("evenodd");
      this.blit(target, camera, this.overview);
      target.restore();
    }
    this.blit(target, camera, this.main);
  }

  private overviewStale(key: string, nowMs: number): boolean {
    const o = this.overview;
    if (!o) return true;
    return o.key !== key && nowMs - o.atMs >= OVERVIEW_REFRESH_MS;
  }

  private bakeInto(
    prev: Bitmap | null,
    camera: DioramaCamera,
    dpr: number,
    key: string,
    nowMs: number,
    paint: (ctx: CanvasRenderingContext2D, bakeCamera: DioramaCamera) => void,
    marginPx: number
  ): Bitmap | null {
    const cssW = camera.viewportW + marginPx * 2;
    const cssH = camera.viewportH + marginPx * 2;
    const pxW = Math.max(1, Math.round(cssW * dpr));
    const pxH = Math.max(1, Math.round(cssH * dpr));
    let surface: { canvas: HTMLCanvasElement | OffscreenCanvas; ctx: CanvasRenderingContext2D } | null = prev;
    if (!surface) surface = makeBitmap(pxW, pxH);
    if (!surface) return null;
    if (surface.canvas.width !== pxW || surface.canvas.height !== pxH) {
      surface.canvas.width = pxW;
      surface.canvas.height = pxH;
    }
    const ctx = surface.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, pxW, pxH);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    paint(ctx, camera.cloneForViewport(cssW, cssH));
    this.bakeCount++;
    return {
      canvas: surface.canvas,
      ctx,
      key,
      atMs: nowMs,
      state: {
        x: camera.x,
        y: camera.y,
        zoom: camera.zoom,
        viewportW: camera.viewportW,
        viewportH: camera.viewportH,
        margin: marginPx,
        headingDeg: camera.headingDeg,
        tiltDeg: camera.tiltDeg,
        pitch: camera.pitch,
      },
    };
  }

  /**
   * Bake the whole scene once at low resolution. Sized so that, reprojected to any later heading, it
   * still covers every point of the scene: the ground disc of the bounds' diagonal.
   */
  private bakeOverview(
    camera: DioramaCamera,
    dpr: number,
    key: string,
    nowMs: number,
    paint: (ctx: CanvasRenderingContext2D, bakeCamera: DioramaCamera) => void
  ): Bitmap | null {
    const wb = camera.worldBounds;
    const diag = Math.hypot(wb.width, wb.height);
    if (!(diag > 0)) return this.overview;
    const zoom = Math.min(camera.zoom, OVERVIEW_MAX_PX / (diag * dpr));
    const cssW = Math.max(1, Math.ceil(diag * zoom));
    const cssH = Math.max(1, Math.ceil(diag * zoom * Math.max(camera.pitch, 0.05)));
    const cam = camera.cloneForViewport(cssW, cssH);
    cam.x = (wb.minX + wb.maxX) / 2;
    cam.y = (wb.minY + wb.maxY) / 2;
    cam.zoom = zoom;
    const pxW = Math.max(1, Math.round(cssW * dpr));
    const pxH = Math.max(1, Math.round(cssH * dpr));
    const surface = this.overview ?? makeBitmap(pxW, pxH);
    if (!surface) return null;
    if (surface.canvas.width !== pxW || surface.canvas.height !== pxH) {
      surface.canvas.width = pxW;
      surface.canvas.height = pxH;
    }
    const ctx = surface.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, pxW, pxH);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    paint(ctx, cam);
    this.bakeCount++;
    return {
      canvas: surface.canvas,
      ctx,
      key,
      atMs: nowMs,
      state: {
        x: cam.x,
        y: cam.y,
        zoom,
        viewportW: cssW,
        viewportH: cssH,
        margin: 0,
        headingDeg: camera.headingDeg,
        tiltDeg: camera.tiltDeg,
        pitch: camera.pitch,
      },
    };
  }

  /** True when the reprojected bitmap still covers the whole viewport (the cheap axis-aligned case). */
  private covers(b: BakeState, camera: DioramaCamera): boolean {
    const dHeading = Math.abs((camera.headingDeg ?? 0) - (b.headingDeg ?? camera.headingDeg ?? 0));
    if (dHeading > 0.02 || Math.abs(camera.pitch - (b.pitch ?? camera.pitch)) > 0.001) return false;
    const scale = camera.zoom / b.zoom;
    const c = camera.worldToScreen(b.x, b.y);
    const halfW = (b.viewportW / 2 + b.margin) * scale;
    const halfH = (b.viewportH / 2 + b.margin) * scale;
    return c.sx - halfW <= 0 && c.sy - halfH <= 0 && c.sx + halfW >= camera.viewportW && c.sy + halfH >= camera.viewportH;
  }

  /** Run `fn` with the transform that maps a bitmap's centred CSS box onto the screen. */
  private withTransform(target: CanvasRenderingContext2D, b: BakeState, camera: DioramaCamera, fn: () => void): void {
    const c = camera.worldToScreen(b.x, b.y);
    const dHeading = (camera.headingDeg ?? 0) - (b.headingDeg ?? camera.headingDeg ?? 0);
    const bakedPitch = b.pitch ?? camera.pitch;
    const pitchChanged = Math.abs(camera.pitch - bakedPitch) > 0.001;
    target.save();
    target.translate(c.sx, c.sy);
    if (Math.abs(dHeading) > 0.02 || pitchChanged) {
      // Exact orthographic ground-plane reprojection for 60 FPS preview while rotating/tilting.
      target.scale(camera.zoom, camera.zoom * camera.pitch);
      target.rotate(-dHeading * DEG2RAD);
      target.scale(1 / b.zoom, 1 / (b.zoom * bakedPitch));
    } else {
      const scale = camera.zoom / b.zoom;
      target.scale(scale, scale);
    }
    fn();
    target.restore();
  }

  private blit(target: CanvasRenderingContext2D, camera: DioramaCamera, bmp: Bitmap): void {
    const b = bmp.state;
    const cssW = b.viewportW + b.margin * 2;
    const cssH = b.viewportH + b.margin * 2;
    this.withTransform(target, b, camera, () => {
      target.drawImage(bmp.canvas as CanvasImageSource, -cssW / 2, -cssH / 2, cssW, cssH);
    });
  }
}
