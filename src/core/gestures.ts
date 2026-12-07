/**
 * Unified, framework-agnostic gesture math for LiveDiorama (PC mouse/trackpad,
 * tablet, and mobile touch). Kept pure so every direction, deadzone, and intent
 * lock is covered by unit tests.
 */

export interface WheelInput {
  deltaX: number;
  deltaY: number;
  deltaMode: number;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

export type WheelAction =
  | { kind: "noop" }
  | { kind: "zoom"; factor: number }
  | { kind: "rotate"; deltaHeadingDeg: number }
  | { kind: "tilt"; deltaTiltDeg: number };

export interface OrbitDragDelta {
  deltaHeadingDeg: number;
  deltaTiltDeg: number;
}

export interface Point2D {
  x: number;
  y: number;
}

export type TwoFingerMode = "undecided" | "transform" | "tilt";

export type TwoFingerStep =
  | {
      kind: "transform";
      prevX: number;
      prevY: number;
      nextX: number;
      nextY: number;
      scaleFactor: number;
      deltaHeadingDeg: number;
      rotationActive: boolean;
    }
  | {
      kind: "tilt";
      deltaTiltDeg: number;
    };

const RAD2DEG = 180 / Math.PI;
const ROTATE_DEADZONE_DEG = 7;
const TILT_LOCK_PX = 14;
const PINCH_LOCK_RATIO = 0.12;
const HORIZ_PAN_LOCK_PX = 18;
const TWO_FINGER_TAP_MAX_MS = 280;
const TWO_FINGER_TAP_MAX_MOVE_PX = 16;

function normalizeWheelDelta(delta: number, deltaMode: number): number {
  if (!Number.isFinite(delta) || delta === 0) return 0;
  if (deltaMode === 1) return delta * 16; // DOM_DELTA_LINE
  if (deltaMode === 2) return delta * 400; // DOM_DELTA_PAGE
  return delta;
}

/**
 * Normalizes shortest signed angular difference in degrees to (-180, 180].
 */
export function shortestAngleDeltaDeg(prevRad: number, nextRad: number): number {
  let diff = (nextRad - prevRad) * RAD2DEG;
  while (diff > 180) diff -= 360;
  while (diff <= -180) diff += 360;
  return diff;
}

/**
 * Interprets a mouse wheel or trackpad pinch/scroll event into a smooth proportional camera action.
 * - Scroll UP (deltaY < 0) zooms IN; scroll DOWN (deltaY > 0) zooms OUT.
 * - Trackpad pinch (ctrlKey) uses higher sensitivity for crisp 1:1 continuous zoom.
 * - Pure horizontal swipes (deltaY === 0) are ignored rather than accidentally zooming out.
 */
export function interpretWheelGesture(input: WheelInput, allow3d: boolean): WheelAction {
  const dx = normalizeWheelDelta(input.deltaX, input.deltaMode);
  const dy = normalizeWheelDelta(input.deltaY, input.deltaMode);

  if (input.ctrlKey) {
    if (Math.abs(dy) < 0.01) return { kind: "noop" };
    const clamped = Math.max(-60, Math.min(60, dy));
    return { kind: "zoom", factor: Math.exp(-clamped * 0.011) };
  }

  if (allow3d && input.shiftKey) {
    const primary = Math.abs(dx) > Math.abs(dy) ? dx : dy;
    if (Math.abs(primary) < 0.01) return { kind: "noop" };
    const clamped = Math.max(-120, Math.min(120, primary));
    return { kind: "rotate", deltaHeadingDeg: -clamped * 0.14 };
  }

  if (allow3d && input.altKey) {
    if (Math.abs(dy) < 0.01) return { kind: "noop" };
    const clamped = Math.max(-120, Math.min(120, dy));
    return { kind: "tilt", deltaTiltDeg: -clamped * 0.08 };
  }

  // Ignore horizontal-only trackpad scroll so sideways swipes never trigger accidental zoom.
  if (Math.abs(dy) < 0.01 || (Math.abs(dx) > Math.abs(dy) * 2.2 && Math.abs(dy) < 4)) {
    return { kind: "noop" };
  }

  const clamped = Math.max(-120, Math.min(120, dy));
  return { kind: "zoom", factor: Math.exp(-clamped * 0.0018) };
}

/**
 * Right-button, middle-button, or Shift+Left drag on desktop:
 * - Drag RIGHT (dx > 0): rotates diorama clockwise on screen (headingDeg decreases).
 * - Drag UP (dy < 0): increases 3D oblique tilt toward horizon (tiltDeg increases).
 * - Drag DOWN (dy > 0): flattens view toward top-down (tiltDeg decreases).
 */
export function interpretOrbitDrag(dx: number, dy: number): OrbitDragDelta {
  return {
    deltaHeadingDeg: -dx * 0.35,
    deltaTiltDeg: -dy * 0.22,
  };
}

/** Tap movement tolerance in CSS pixels (touch fingers jitter more than mouse cursors). */
export function tapTolerancePx(pointerType: string): number {
  return pointerType === "touch" ? 12 : 5;
}

/**
 * Tracks a two-finger touch gesture with clear intent separation between
 * parallel vertical 2-finger tilt (Apple/Google Maps style) and simultaneous
 * pinch-zoom + pan + twist-rotate (with twist deadzone and 1:1 direction).
 */
export class TwoFingerGestureTracker {
  private readonly allow3d: boolean;
  private readonly startTimeMs: number;
  private readonly startDist: number;
  private readonly startMidX: number;
  private readonly startMidY: number;

  private prevA: Point2D;
  private prevB: Point2D;
  private prevDist: number;
  private prevAngle: number;
  private prevMidX: number;
  private prevMidY: number;

  private cumTwistDeg = 0;
  private rotationUnlocked = false;
  private maxMovePx = 0;
  private maxPinchRatioDiff = 0;
  mode: TwoFingerMode = "undecided";

  constructor(a: Point2D, b: Point2D, nowMs: number, allow3d: boolean) {
    this.allow3d = allow3d;
    this.startTimeMs = nowMs;
    this.prevA = { x: a.x, y: a.y };
    this.prevB = { x: b.x, y: b.y };
    this.startDist = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
    this.prevDist = this.startDist;
    this.prevAngle = Math.atan2(b.y - a.y, b.x - a.x);
    this.startMidX = (a.x + b.x) / 2;
    this.startMidY = (a.y + b.y) / 2;
    this.prevMidX = this.startMidX;
    this.prevMidY = this.startMidY;
    if (!allow3d) {
      this.mode = "transform";
    }
  }

  get midpoint(): Point2D {
    return { x: this.prevMidX, y: this.prevMidY };
  }

  update(a: Point2D, b: Point2D): TwoFingerStep {
    const dist = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    const midX = (a.x + b.x) / 2;
    const midY = (a.y + b.y) / 2;

    const dAngleDeg = shortestAngleDeltaDeg(this.prevAngle, angle);
    this.cumTwistDeg += dAngleDeg;

    const dyA = a.y - this.prevA.y;
    const dyB = b.y - this.prevB.y;
    const cumDx = midX - this.startMidX;
    const cumDy = midY - this.startMidY;
    const pinchRatioDiff = Math.abs(dist / this.startDist - 1);

    this.maxMovePx = Math.max(this.maxMovePx, Math.hypot(cumDx, cumDy));
    this.maxPinchRatioDiff = Math.max(this.maxPinchRatioDiff, pinchRatioDiff);

    if (this.mode === "undecided" && this.allow3d) {
      const sameVerticalDir = dyA * dyB >= 0 && Math.abs(dyA + dyB) > 1;
      const tiltIntent =
        sameVerticalDir &&
        Math.abs(cumDy) >= TILT_LOCK_PX &&
        Math.abs(cumDy) > Math.abs(cumDx) * 1.35 &&
        pinchRatioDiff < 0.15 &&
        Math.abs(this.cumTwistDeg) < 10;

      const transformIntent =
        pinchRatioDiff >= PINCH_LOCK_RATIO ||
        Math.abs(this.cumTwistDeg) >= ROTATE_DEADZONE_DEG + 1 ||
        Math.abs(cumDx) >= HORIZ_PAN_LOCK_PX;

      if (tiltIntent) {
        this.mode = "tilt";
      } else if (transformIntent) {
        this.mode = "transform";
      }
    }

    const prevMidX = this.prevMidX;
    const prevMidY = this.prevMidY;
    const scaleFactor = dist / this.prevDist;

    this.prevA = { x: a.x, y: a.y };
    this.prevB = { x: b.x, y: b.y };
    this.prevDist = dist;
    this.prevAngle = angle;
    this.prevMidX = midX;
    this.prevMidY = midY;

    if (this.mode === "tilt") {
      // Sliding two fingers UP (midY decreases) tilts more oblique (tiltDeg increases).
      // Sliding two fingers DOWN (midY increases) flattens toward top-down (tiltDeg decreases).
      return {
        kind: "tilt",
        deltaTiltDeg: -(midY - prevMidY) * 0.28,
      };
    }

    let deltaHeadingDeg = 0;
    if (this.allow3d) {
      if (!this.rotationUnlocked && Math.abs(this.cumTwistDeg) >= ROTATE_DEADZONE_DEG) {
        this.rotationUnlocked = true;
      }
      if (this.rotationUnlocked) {
        // Screen coords have Y down, so clockwise finger twist gives positive dAngleDeg.
        // DioramaCamera applies ctx.rotate(-headingDeg), so decreasing headingDeg rotates
        // clockwise 1:1 with the user's fingers.
        deltaHeadingDeg = -dAngleDeg;
      }
    }

    return {
      kind: "transform",
      prevX: prevMidX,
      prevY: prevMidY,
      nextX: midX,
      nextY: midY,
      scaleFactor,
      deltaHeadingDeg,
      rotationActive: this.rotationUnlocked && Math.abs(deltaHeadingDeg) > 0.01,
    };
  }

  /** True if two fingers tapped quickly without pinching, panning, or tilting (triggers zoom-out). */
  isQuickTap(nowMs: number): boolean {
    return (
      nowMs - this.startTimeMs <= TWO_FINGER_TAP_MAX_MS &&
      this.mode === "undecided" &&
      this.maxMovePx <= TWO_FINGER_TAP_MAX_MOVE_PX &&
      this.maxPinchRatioDiff < 0.12 &&
      Math.abs(this.cumTwistDeg) < ROTATE_DEADZONE_DEG
    );
  }
}

interface VelocitySample {
  dx: number;
  dy: number;
  t: number;
}

/**
 * Estimates release flick velocity (CSS px/sec) over a short sliding window.
 * Returns zero if the user paused briefly before releasing.
 */
export class PanVelocityTracker {
  private samples: VelocitySample[] = [];
  private readonly windowMs = 90;

  reset(): void {
    this.samples = [];
  }

  push(dx: number, dy: number, nowMs: number): void {
    this.samples.push({ dx, dy, t: nowMs });
    const cutoff = nowMs - this.windowMs;
    while (this.samples.length > 0 && this.samples[0].t < cutoff) {
      this.samples.shift();
    }
  }

  computeVelocity(nowMs: number): { vx: number; vy: number } {
    const cutoff = nowMs - this.windowMs;
    while (this.samples.length > 0 && this.samples[0].t < cutoff) {
      this.samples.shift();
    }
    if (this.samples.length === 0) return { vx: 0, vy: 0 };
    const latest = this.samples[this.samples.length - 1];
    // If finger paused > 55ms before lifting, treat as deliberate stop (no fling).
    if (nowMs - latest.t > 55) return { vx: 0, vy: 0 };

    let sumDx = 0;
    let sumDy = 0;
    for (const s of this.samples) {
      sumDx += s.dx;
      sumDy += s.dy;
    }
    const spanMs = Math.max(16, nowMs - this.samples[0].t);
    return {
      vx: (sumDx / spanMs) * 1000,
      vy: (sumDy / spanMs) * 1000,
    };
  }
}

/** Detects double-taps on touch devices where `dblclick` may be suppressed by touch-action: none. */
export class DoubleTapDetector {
  private lastTap: { x: number; y: number; t: number } | null = null;
  private readonly maxDelayMs = 300;
  private readonly maxDistPx = 36;

  reset(): void {
    this.lastTap = null;
  }

  recordTap(x: number, y: number, nowMs: number): boolean {
    if (
      this.lastTap &&
      nowMs - this.lastTap.t <= this.maxDelayMs &&
      Math.hypot(x - this.lastTap.x, y - this.lastTap.y) <= this.maxDistPx
    ) {
      this.lastTap = null;
      return true;
    }
    this.lastTap = { x, y, t: nowMs };
    return false;
  }
}
