import type { WorldBounds } from "../types/diorama";

export interface CameraOptions {
  minZoom?: number;
  maxZoom?: number;
  initialX?: number;
  initialY?: number;
  initialZoom?: number;
}

/**
 * Fixed "house camera" of a diorama scene: an orthographic view that is
 * rotated around the vertical axis (heading) and tilted away from straight
 * down (tilt). Every baked layer, prop and sprite assumes this one view, so
 * it is set once per scene and never changes while the scene is open.
 */
export interface DioramaView {
  /** Compass bearing (degrees) that points to the top of the screen. 0 = north-up. */
  headingDeg: number;
  /** Tilt away from straight-down in degrees. 0 = flat top-down, 45 = classic diorama. */
  tiltDeg: number;
}

export const FLAT_VIEW: DioramaView = { headingDeg: 0, tiltDeg: 0 };
/** Engine default when a scene does not declare its own view. */
export const HOUSE_VIEW: DioramaView = { headingDeg: 0, tiltDeg: 45 };
export const MAX_TILT_DEG = 60;

const DEG2RAD = Math.PI / 180;

export class DioramaCamera {
  worldBounds: WorldBounds;
  minZoom: number;
  maxZoom: number;
  x: number;
  y: number;
  zoom: number;
  targetX: number;
  targetY: number;
  targetZoom: number;
  viewportW: number;
  viewportH: number;

  /** Rotation applied to world axes (radians). Derived from the scene heading. */
  rotation = 0;
  /** Screen-y compression of the ground plane, cos(tilt). 1 = flat. */
  pitch = 1;
  /** Screen pixels (at zoom 1) a point rises per meter of height, sin(tilt). */
  lift = 0;
  private cosR = 1;
  private sinR = 0;

  constructor(worldBounds: WorldBounds, options: CameraOptions = {}) {
    this.worldBounds = worldBounds;
    this.minZoom = options.minZoom ?? 0.08;
    this.maxZoom = options.maxZoom ?? 2.6;
    this.x = options.initialX ?? 0;
    this.y = options.initialY ?? 0;
    this.zoom = options.initialZoom ?? 0.22;

    this.targetX = this.x;
    this.targetY = this.y;
    this.targetZoom = this.zoom;

    this.viewportW = 1280;
    this.viewportH = 800;
  }

  setView(view: DioramaView): void {
    const tilt = Math.max(0, Math.min(MAX_TILT_DEG, view.tiltDeg));
    this.rotation = -view.headingDeg * DEG2RAD;
    this.cosR = Math.cos(this.rotation);
    this.sinR = Math.sin(this.rotation);
    this.pitch = Math.cos(tilt * DEG2RAD);
    this.lift = Math.sin(tilt * DEG2RAD);
  }

  setWorldBounds(worldBounds: WorldBounds): void {
    this.worldBounds = worldBounds;
  }

  setViewport(w: number, h: number): void {
    this.viewportW = Math.max(1, w);
    this.viewportH = Math.max(1, h);
  }

  /** A detached copy with the same view, used to bake static layers off-screen. */
  cloneForViewport(w: number, h: number): DioramaCamera {
    const c = new DioramaCamera(this.worldBounds, {
      minZoom: this.minZoom,
      maxZoom: this.maxZoom,
      initialX: this.x,
      initialY: this.y,
      initialZoom: this.zoom,
    });
    c.rotation = this.rotation;
    c.cosR = this.cosR;
    c.sinR = this.sinR;
    c.pitch = this.pitch;
    c.lift = this.lift;
    c.setViewport(w, h);
    return c;
  }

  /** Size of the world bounds as seen on screen at zoom 1 (after rotation and tilt). */
  private projectedBoundsSize(): { width: number; height: number } {
    const b = this.worldBounds;
    const w = Math.abs(b.width * this.cosR) + Math.abs(b.height * this.sinR);
    const h = (Math.abs(b.width * this.sinR) + Math.abs(b.height * this.cosR)) * this.pitch;
    return { width: Math.max(1, w), height: Math.max(1, h) };
  }

  fitDefault(centerX = 0, centerY = 0, marginFactor = 0.88, zoomScale = 1.12): void {
    const size = this.projectedBoundsSize();
    const zx = (this.viewportW * marginFactor) / size.width;
    const zy = (this.viewportH * marginFactor) / size.height;
    const z = Math.max(this.minZoom, Math.min(this.maxZoom, Math.max(zx, zy) * zoomScale));
    this.targetX = centerX;
    this.targetY = centerY;
    this.targetZoom = z;
    this.x = centerX;
    this.y = centerY;
    this.zoom = z;
  }

  /** World (meters, optional height wz in meters) to CSS-pixel screen position. */
  worldToScreen(wx: number, wy: number, wz = 0): { sx: number; sy: number } {
    const dx = wx - this.x;
    const dy = wy - this.y;
    const rx = dx * this.cosR - dy * this.sinR;
    const ry = dx * this.sinR + dy * this.cosR;
    return {
      sx: rx * this.zoom + this.viewportW / 2,
      sy: (ry * this.pitch - wz * this.lift) * this.zoom + this.viewportH / 2,
    };
  }

  /** Screen position to the ground-plane (height 0) world point under it. */
  screenToWorld(sx: number, sy: number): { wx: number; wy: number } {
    const d = this.screenDeltaToWorld(sx - this.viewportW / 2, sy - this.viewportH / 2, this.zoom);
    return { wx: d.dx + this.x, wy: d.dy + this.y };
  }

  private screenDeltaToWorld(dsx: number, dsy: number, zoom: number): { dx: number; dy: number } {
    const rx = dsx / zoom;
    const ry = dsy / (zoom * this.pitch);
    return {
      dx: rx * this.cosR + ry * this.sinR,
      dy: -rx * this.sinR + ry * this.cosR,
    };
  }

  /**
   * Depth key of a ground point: larger = closer to the viewer (lower on screen).
   * Used to paint tall things back-to-front.
   */
  depthOf(wx: number, wy: number): number {
    return wx * this.sinR + wy * this.cosR;
  }

  /**
   * World-space vector that, under the ground transform, moves a point straight
   * up the screen by one meter of height. Lets extruded geometry be drawn in
   * world coordinates: roof = footprint + h * up.
   */
  upVector(): { ux: number; uy: number } {
    const k = this.lift / this.pitch;
    return { ux: -this.sinR * k, uy: -this.cosR * k };
  }

  /** Unit ground vector pointing from the scene toward the viewer. */
  towardViewer(): { vx: number; vy: number } {
    return { vx: this.sinR, vy: this.cosR };
  }

  /** Unit ground vector pointing to screen-right. */
  screenRight(): { vx: number; vy: number } {
    return { vx: this.cosR, vy: -this.sinR };
  }

  /** Apply the world-ground to screen transform on top of the current (DPR) transform. */
  applyGroundTransform(ctx: CanvasRenderingContext2D): void {
    ctx.translate(this.viewportW / 2, this.viewportH / 2);
    ctx.scale(this.zoom, this.zoom * this.pitch);
    ctx.rotate(this.rotation);
    ctx.translate(-this.x, -this.y);
  }

  panByScreen(dx: number, dy: number): void {
    const d = this.screenDeltaToWorld(dx, dy, this.zoom);
    this.targetX -= d.dx;
    this.targetY -= d.dy;
    this.clampTargets();
    this.x = this.targetX;
    this.y = this.targetY;
  }

  zoomAtScreen(factor: number, sx: number, sy: number): void {
    const before = this.screenToWorld(sx, sy);
    const nextZoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.targetZoom * factor));
    this.targetZoom = nextZoom;
    const d = this.screenDeltaToWorld(sx - this.viewportW / 2, sy - this.viewportH / 2, nextZoom);
    this.targetX = before.wx - d.dx;
    this.targetY = before.wy - d.dy;
    this.clampTargets();
  }

  focusOn(wx: number, wy: number, desiredZoom: number | null = null): void {
    this.targetX = wx;
    this.targetY = wy;
    if (desiredZoom !== null) {
      this.targetZoom = Math.max(this.minZoom, Math.min(this.maxZoom, desiredZoom));
    }
    this.clampTargets();
  }

  clampTargets(): void {
    const padX = this.worldBounds.width * 0.25;
    const padY = this.worldBounds.height * 0.25;
    this.targetX = Math.max(
      this.worldBounds.minX - padX,
      Math.min(this.worldBounds.maxX + padX, this.targetX)
    );
    this.targetY = Math.max(
      this.worldBounds.minY - padY,
      Math.min(this.worldBounds.maxY + padY, this.targetY)
    );
  }

  /** True while position or zoom is still easing toward its target. */
  isSettled(): boolean {
    return (
      Math.abs(this.targetZoom - this.zoom) <= this.zoom * 0.002 &&
      Math.abs(this.targetX - this.x) * this.zoom < 0.5 &&
      Math.abs(this.targetY - this.y) * this.zoom < 0.5
    );
  }

  update(dtSec: number, instant = false): void {
    if (instant) {
      this.x = this.targetX;
      this.y = this.targetY;
      this.zoom = this.targetZoom;
      return;
    }
    const ease = 1 - Math.exp(-Math.min(dtSec, 0.1) * 7.5);
    this.x += (this.targetX - this.x) * ease;
    this.y += (this.targetY - this.y) * ease;
    this.zoom += (this.targetZoom - this.zoom) * ease;
  }
}
