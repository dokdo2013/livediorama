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

export interface DirectTransformOptions {
  /** Previous anchor point in CSS pixels relative to canvas. */
  prevX: number;
  prevY: number;
  /** New anchor point in CSS pixels relative to canvas. */
  nextX: number;
  nextY: number;
  /** Multiplicative zoom factor (1 = unchanged). */
  scaleFactor?: number;
  /** Heading delta in degrees (negative = clockwise on screen, positive = counter-clockwise). */
  deltaHeadingDeg?: number;
  /** Tilt delta in degrees (positive = more oblique 3D, negative = flatter top-down). */
  deltaTiltDeg?: number;
}

export const FLAT_VIEW: DioramaView = { headingDeg: 0, tiltDeg: 0 };
/** Engine default when a scene does not declare its own view. */
export const HOUSE_VIEW: DioramaView = { headingDeg: 0, tiltDeg: 45 };
export const MAX_TILT_DEG = 60;
/** Lowest tilt the user can reach by interaction (scenes may still declare a flat view). */
export const MIN_USER_TILT_DEG = 20;

const DEG2RAD = Math.PI / 180;
const MAX_INERTIA_SPEED_PX = 2400;
const INERTIA_STOP_SPEED_PX = 14;
const INERTIA_DECAY_RATE = 6.8;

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
  /** Current and target view angles; the target is what user rotation/tilt eases toward. */
  headingDeg = 0;
  tiltDeg = 0;
  targetHeadingDeg = 0;
  targetTiltDeg = 0;
  private homeView: DioramaView = { headingDeg: 0, tiltDeg: 0 };

  /** Kinetic pan velocity in CSS pixels per second (decays after drag release). */
  private velX = 0;
  private velY = 0;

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
    this.homeView = { headingDeg: view.headingDeg, tiltDeg: tilt };
    this.headingDeg = this.targetHeadingDeg = view.headingDeg;
    this.tiltDeg = this.targetTiltDeg = tilt;
    this.applyAngles();
  }

  private applyAngles(): void {
    this.rotation = -this.headingDeg * DEG2RAD;
    this.cosR = Math.cos(this.rotation);
    this.sinR = Math.sin(this.rotation);
    this.pitch = Math.cos(this.tiltDeg * DEG2RAD);
    this.lift = Math.sin(this.tiltDeg * DEG2RAD);
  }

  /** Turn the model around its vertical axis (user interaction). */
  rotateBy(deltaDeg: number): void {
    this.targetHeadingDeg += deltaDeg;
  }

  /** Change the viewing tilt (user interaction), kept within a range that still reads as a diorama. */
  tiltBy(deltaDeg: number): void {
    this.targetTiltDeg = Math.max(MIN_USER_TILT_DEG, Math.min(MAX_TILT_DEG, this.targetTiltDeg + deltaDeg));
  }

  /** Direct (zero-lag) rotation and tilt for drag gestures. */
  rotateAndTiltDirect(deltaHeadingDeg: number, deltaTiltDeg: number): void {
    this.stopInertia();
    if (deltaHeadingDeg !== 0) {
      this.headingDeg += deltaHeadingDeg;
      this.targetHeadingDeg = this.headingDeg;
    }
    if (deltaTiltDeg !== 0) {
      this.tiltDeg = Math.max(MIN_USER_TILT_DEG, Math.min(MAX_TILT_DEG, this.tiltDeg + deltaTiltDeg));
      this.targetTiltDeg = this.tiltDeg;
    }
    this.applyAngles();
  }

  /** Ease back to the scene's house view. */
  resetView(): void {
    this.stopInertia();
    const diff = ((this.homeView.headingDeg - this.targetHeadingDeg) % 360 + 540) % 360 - 180;
    this.targetHeadingDeg += diff;
    this.targetTiltDeg = this.homeView.tiltDeg;
  }

  /** True when the user has turned or tilted away from the house view. */
  isViewModified(): boolean {
    const diff = ((this.homeView.headingDeg - this.targetHeadingDeg) % 360 + 540) % 360 - 180;
    return Math.abs(diff) > 0.5 || Math.abs(this.homeView.tiltDeg - this.targetTiltDeg) > 0.5;
  }

  /** Rotate a world ground vector into screen-aligned ground axes (x right, y toward viewer). */
  toScreenGround(dx: number, dy: number): { x: number; y: number } {
    return { x: dx * this.cosR - dy * this.sinR, y: dx * this.sinR + dy * this.cosR };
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
    c.setView({ headingDeg: this.headingDeg, tiltDeg: this.tiltDeg });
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
    this.stopInertia();
    const size = this.projectedBoundsSize();
    const zx = (this.viewportW * marginFactor) / size.width;
    const zy = (this.viewportH * marginFactor) / size.height;
    // On tall portrait viewports (phones), pure max(zx, zy) over-zooms horizontally and crops the hub.
    const baseFit =
      this.viewportH > this.viewportW * 1.15
        ? Math.min(Math.max(zx, zy), Math.sqrt(zx * zy) * 1.18)
        : Math.max(zx, zy);
    const z = Math.max(this.minZoom, Math.min(this.maxZoom, baseFit * zoomScale));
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

  private screenDeltaToWorldFor(
    dsx: number,
    dsy: number,
    zoom: number,
    cosR: number,
    sinR: number,
    pitch: number
  ): { dx: number; dy: number } {
    const rx = dsx / zoom;
    const ry = dsy / (zoom * pitch);
    return {
      dx: rx * cosR + ry * sinR,
      dy: -rx * sinR + ry * cosR,
    };
  }

  private screenDeltaToWorld(dsx: number, dsy: number, zoom: number): { dx: number; dy: number } {
    return this.screenDeltaToWorldFor(dsx, dsy, zoom, this.cosR, this.sinR, this.pitch);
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
    this.stopInertia();
    this.applyPanDelta(dx, dy);
  }

  private applyPanDelta(dx: number, dy: number): void {
    const d = this.screenDeltaToWorld(dx, dy, this.zoom);
    this.targetX -= d.dx;
    this.targetY -= d.dy;
    this.clampTargets();
    this.x = this.targetX;
    this.y = this.targetY;
  }

  /**
   * Apply simultaneous direct 2-finger pan + pinch-zoom + twist-rotate + tilt
   * while keeping the exact ground point under (prevX, prevY) locked to (nextX, nextY).
   */
  transformAtScreen(opts: DirectTransformOptions): void {
    this.stopInertia();
    const anchor = this.screenToWorld(opts.prevX, opts.prevY);
    const scale = opts.scaleFactor ?? 1;
    const nextZoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.zoom * scale));
    this.zoom = nextZoom;
    this.targetZoom = nextZoom;

    if (opts.deltaHeadingDeg) {
      this.headingDeg += opts.deltaHeadingDeg;
      this.targetHeadingDeg = this.headingDeg;
    }
    if (opts.deltaTiltDeg) {
      this.tiltDeg = Math.max(
        MIN_USER_TILT_DEG,
        Math.min(MAX_TILT_DEG, this.tiltDeg + opts.deltaTiltDeg)
      );
      this.targetTiltDeg = this.tiltDeg;
    }
    if (opts.deltaHeadingDeg || opts.deltaTiltDeg) {
      this.applyAngles();
    }

    const d = this.screenDeltaToWorld(
      opts.nextX - this.viewportW / 2,
      opts.nextY - this.viewportH / 2,
      nextZoom
    );
    this.targetX = anchor.wx - d.dx;
    this.targetY = anchor.wy - d.dy;
    this.clampTargets();
    this.x = this.targetX;
    this.y = this.targetY;
  }

  setPanVelocity(vxPxPerSec: number, vyPxPerSec: number): void {
    const speed = Math.hypot(vxPxPerSec, vyPxPerSec);
    if (!Number.isFinite(speed) || speed < INERTIA_STOP_SPEED_PX) {
      this.velX = 0;
      this.velY = 0;
      return;
    }
    const scale = speed > MAX_INERTIA_SPEED_PX ? MAX_INERTIA_SPEED_PX / speed : 1;
    this.velX = vxPxPerSec * scale;
    this.velY = vyPxPerSec * scale;
  }

  stopInertia(): void {
    this.velX = 0;
    this.velY = 0;
  }

  zoomAtScreen(factor: number, sx: number, sy: number): void {
    this.stopInertia();
    // Anchor using the target state so consecutive wheel/trackpad ticks never drift off the cursor.
    const targetRot = -this.targetHeadingDeg * DEG2RAD;
    const tCosR = Math.cos(targetRot);
    const tSinR = Math.sin(targetRot);
    const tPitch = Math.cos(this.targetTiltDeg * DEG2RAD);
    const beforeD = this.screenDeltaToWorldFor(
      sx - this.viewportW / 2,
      sy - this.viewportH / 2,
      this.targetZoom,
      tCosR,
      tSinR,
      tPitch
    );
    const beforeWx = beforeD.dx + this.targetX;
    const beforeWy = beforeD.dy + this.targetY;

    const nextZoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.targetZoom * factor));
    this.targetZoom = nextZoom;
    const afterD = this.screenDeltaToWorldFor(
      sx - this.viewportW / 2,
      sy - this.viewportH / 2,
      nextZoom,
      tCosR,
      tSinR,
      tPitch
    );
    this.targetX = beforeWx - afterD.dx;
    this.targetY = beforeWy - afterD.dy;
    this.clampTargets();
  }

  focusOn(wx: number, wy: number, desiredZoom: number | null = null): void {
    this.stopInertia();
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
      Math.hypot(this.velX, this.velY) < INERTIA_STOP_SPEED_PX &&
      Math.abs(this.targetHeadingDeg - this.headingDeg) < 0.05 &&
      Math.abs(this.targetTiltDeg - this.tiltDeg) < 0.05 &&
      Math.abs(this.targetZoom - this.zoom) <= this.zoom * 0.002 &&
      Math.abs(this.targetX - this.x) * this.zoom < 0.5 &&
      Math.abs(this.targetY - this.y) * this.zoom < 0.5
    );
  }

  update(dtSec: number, instant = false): void {
    if (instant) {
      this.stopInertia();
      this.x = this.targetX;
      this.y = this.targetY;
      this.zoom = this.targetZoom;
      if (this.headingDeg !== this.targetHeadingDeg || this.tiltDeg !== this.targetTiltDeg) {
        this.headingDeg = this.targetHeadingDeg;
        this.tiltDeg = this.targetTiltDeg;
        this.applyAngles();
      }
      return;
    }

    const step = Math.min(dtSec, 0.1);
    if (Math.hypot(this.velX, this.velY) >= INERTIA_STOP_SPEED_PX) {
      this.applyPanDelta(this.velX * step, this.velY * step);
      const decay = Math.exp(-step * INERTIA_DECAY_RATE);
      this.velX *= decay;
      this.velY *= decay;
      if (Math.hypot(this.velX, this.velY) < INERTIA_STOP_SPEED_PX) {
        this.velX = 0;
        this.velY = 0;
      }
    }

    const ease = 1 - Math.exp(-step * 10.5);
    if (this.headingDeg !== this.targetHeadingDeg || this.tiltDeg !== this.targetTiltDeg) {
      const dh = this.targetHeadingDeg - this.headingDeg;
      const dt = this.targetTiltDeg - this.tiltDeg;
      this.headingDeg = Math.abs(dh) < 0.02 ? this.targetHeadingDeg : this.headingDeg + dh * ease;
      this.tiltDeg = Math.abs(dt) < 0.02 ? this.targetTiltDeg : this.tiltDeg + dt * ease;
      this.applyAngles();
    }
    this.x += (this.targetX - this.x) * ease;
    this.y += (this.targetY - this.y) * ease;
    this.zoom += (this.targetZoom - this.zoom) * ease;
  }
}
