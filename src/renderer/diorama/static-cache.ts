import type { DioramaCamera } from "../../core/camera";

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
  }
): CachePlan {
  if (!baked || opts.keyChanged) return "bake";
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

export class StaticLayerCache {
  private canvas: HTMLCanvasElement | OffscreenCanvas | null = null;
  private ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null = null;
  private baked: BakeState | null = null;
  private bakedKey = "";
  private bakedAtMs = -Infinity;
  bakeCount = 0;

  invalidate(): void {
    this.baked = null;
  }

  /**
   * Draw the static layer for the current camera, baking it first if needed.
   * `paint` receives a context whose transform is already set to device pixels
   * and a camera whose viewport is the (larger) baked area.
   *
   * Note: `key` should encode scene, lighting, sun cast, and model readiness — NOT
   * headingDeg/tiltDeg — so StaticLayerCache can preview rotation/tilt smoothly at 60 FPS
   * and re-bake cleanly when settled or past the throttle interval.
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
    const marginPx = options?.marginPx ?? MARGIN_PX;
    const marginChanged = this.baked != null && this.baked.margin !== marginPx;
    const plan = planStaticLayer(this.baked, camera, {
      settled: camera.isSettled(),
      sinceBakeMs: nowMs - this.bakedAtMs,
      keyChanged: key !== this.bakedKey || marginChanged,
      minRebakeIntervalMs: options?.minRebakeIntervalMs,
      interacting: options?.interacting,
    });
    if (plan === "bake") this.bake(camera, dpr, key, nowMs, paint, marginPx);
    this.blit(target, camera);
  }

  private bake(
    camera: DioramaCamera,
    dpr: number,
    key: string,
    nowMs: number,
    paint: (ctx: CanvasRenderingContext2D, bakeCamera: DioramaCamera) => void,
    marginPx: number
  ): void {
    const cssW = camera.viewportW + marginPx * 2;
    const cssH = camera.viewportH + marginPx * 2;
    const pxW = Math.max(1, Math.round(cssW * dpr));
    const pxH = Math.max(1, Math.round(cssH * dpr));

    if (!this.canvas || !this.ctx) {
      this.canvas =
        typeof OffscreenCanvas !== "undefined"
          ? new OffscreenCanvas(pxW, pxH)
          : Object.assign(document.createElement("canvas"), { width: pxW, height: pxH });
      this.ctx = this.canvas.getContext("2d") as
        | CanvasRenderingContext2D
        | OffscreenCanvasRenderingContext2D
        | null;
    }
    if (!this.canvas || !this.ctx) return;
    if (this.canvas.width !== pxW || this.canvas.height !== pxH) {
      this.canvas.width = pxW;
      this.canvas.height = pxH;
    }

    const ctx = this.ctx as CanvasRenderingContext2D;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, pxW, pxH);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    paint(ctx, camera.cloneForViewport(cssW, cssH));

    this.baked = {
      x: camera.x,
      y: camera.y,
      zoom: camera.zoom,
      viewportW: camera.viewportW,
      viewportH: camera.viewportH,
      margin: marginPx,
      headingDeg: camera.headingDeg,
      tiltDeg: camera.tiltDeg,
      pitch: camera.pitch,
    };
    this.bakedKey = key;
    this.bakedAtMs = nowMs;
    this.bakeCount++;
  }

  private blit(target: CanvasRenderingContext2D, camera: DioramaCamera): void {
    if (!this.canvas || !this.baked) return;
    const b = this.baked;
    const c = camera.worldToScreen(b.x, b.y);
    const cssW = b.viewportW + b.margin * 2;
    const cssH = b.viewportH + b.margin * 2;
    const dHeading = (camera.headingDeg ?? 0) - (b.headingDeg ?? camera.headingDeg ?? 0);
    const bakedPitch = b.pitch ?? camera.pitch;
    const pitchChanged = Math.abs(camera.pitch - bakedPitch) > 0.001;

    if (Math.abs(dHeading) > 0.02 || pitchChanged) {
      // Exact orthographic ground-plane reprojection for 60 FPS preview while rotating/tilting.
      target.save();
      target.translate(c.sx, c.sy);
      target.scale(camera.zoom, camera.zoom * camera.pitch);
      target.rotate(-dHeading * DEG2RAD);
      target.scale(1 / b.zoom, 1 / (b.zoom * bakedPitch));
      target.drawImage(this.canvas as CanvasImageSource, -cssW / 2, -cssH / 2, cssW, cssH);
      target.restore();
      return;
    }

    const scale = camera.zoom / b.zoom;
    const w = cssW * scale;
    const h = cssH * scale;
    // TEMP DIAGNOSTIC
    if (typeof document !== "undefined") {
      let el = document.getElementById("blit-diag");
      if (!el) {
        el = document.createElement("div");
        el.id = "blit-diag";
        el.setAttribute("style", "position:fixed;left:8px;bottom:8px;z-index:99999;background:#000;color:#ff0;font:11px monospace;padding:4px;white-space:pre");
        document.body.appendChild(el);
      }
      el.textContent =
        `BLIT cx=${c.sx.toFixed(0)} cy=${c.sy.toFixed(0)} scale=${scale.toFixed(3)} w=${w.toFixed(0)} h=${h.toFixed(0)}\n` +
        `cam z=${camera.zoom.toFixed(3)} hd=${(camera.headingDeg ?? 0).toFixed(2)} pitch=${camera.pitch.toFixed(3)}\n` +
        `baked z=${b.zoom.toFixed(3)} hd=${(b.headingDeg ?? 0).toFixed(2)} vp=${b.viewportW}x${b.viewportH} m=${b.margin}`;
    }
    target.drawImage(this.canvas as CanvasImageSource, c.sx - w / 2, c.sy - h / 2, w, h);
  }
}
