import type { DioramaCamera } from "../../core/camera";

/**
 * Keeps everything that does not move (terrain, roads, buildings, yards) in an
 * off-screen bitmap that is larger than the viewport. A frame then costs one
 * drawImage instead of thousands of path fills; the bitmap is only re-baked
 * when the camera leaves the baked margin, the zoom settles on a new value,
 * the lighting changes visibly, or the canvas is resized.
 */

export interface BakeState {
  x: number;
  y: number;
  zoom: number;
  viewportW: number;
  viewportH: number;
  margin: number;
}

export type CachePlan = "reuse" | "bake";

const MARGIN_PX = 224;
const MIN_REBAKE_INTERVAL_MS = 140;
const MAX_STRETCH = 1.45;

/** Pure decision used by the cache (exported for unit tests). */
export function planStaticLayer(
  baked: BakeState | null,
  camera: Pick<DioramaCamera, "x" | "y" | "zoom" | "viewportW" | "viewportH" | "worldToScreen">,
  opts: { settled: boolean; sinceBakeMs: number; keyChanged: boolean }
): CachePlan {
  if (!baked || opts.keyChanged) return "bake";
  if (baked.viewportW !== camera.viewportW || baked.viewportH !== camera.viewportH) return "bake";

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

  const throttled = opts.sinceBakeMs < MIN_REBAKE_INTERVAL_MS;
  if (!covers) return throttled && !opts.settled ? "reuse" : "bake";
  if (exact) return "reuse";
  if (opts.settled) return "bake";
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
   */
  draw(
    target: CanvasRenderingContext2D,
    camera: DioramaCamera,
    dpr: number,
    key: string,
    nowMs: number,
    paint: (ctx: CanvasRenderingContext2D, bakeCamera: DioramaCamera) => void
  ): void {
    const plan = planStaticLayer(this.baked, camera, {
      settled: camera.isSettled(),
      sinceBakeMs: nowMs - this.bakedAtMs,
      keyChanged: key !== this.bakedKey,
    });
    if (plan === "bake") this.bake(camera, dpr, key, nowMs, paint);
    this.blit(target, camera);
  }

  private bake(
    camera: DioramaCamera,
    dpr: number,
    key: string,
    nowMs: number,
    paint: (ctx: CanvasRenderingContext2D, bakeCamera: DioramaCamera) => void
  ): void {
    const cssW = camera.viewportW + MARGIN_PX * 2;
    const cssH = camera.viewportH + MARGIN_PX * 2;
    const pxW = Math.round(cssW * dpr);
    const pxH = Math.round(cssH * dpr);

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
      margin: MARGIN_PX,
    };
    this.bakedKey = key;
    this.bakedAtMs = nowMs;
    this.bakeCount++;
  }

  private blit(target: CanvasRenderingContext2D, camera: DioramaCamera): void {
    if (!this.canvas || !this.baked) return;
    const b = this.baked;
    const scale = camera.zoom / b.zoom;
    const c = camera.worldToScreen(b.x, b.y);
    const w = (b.viewportW + b.margin * 2) * scale;
    const h = (b.viewportH + b.margin * 2) * scale;
    target.drawImage(this.canvas as CanvasImageSource, c.sx - w / 2, c.sy - h / 2, w, h);
  }
}
