import type { DioramaCamera } from "../../core/camera";
import { SCENE_LIGHTS, SCENE_LIGHT_RULES, hexToRgba } from "../../design-system/scene-tokens";

/**
 * One lighting model for every moving thing. A lamp is a soft additive glow
 * placed at its real position on the model (front corners, wingtips, mast);
 * a beam is a cone lying on the ground plane ahead of the vehicle, squashed
 * by the camera tilt like everything else on the ground. Both are pre-rendered
 * sprites, so a frame only blits.
 */

type Sprite = HTMLCanvasElement | OffscreenCanvas;

function makeCanvas(w: number, h: number): Sprite | null {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
  if (typeof document !== "undefined") return Object.assign(document.createElement("canvas"), { width: w, height: h });
  return null;
}

const glows = new Map<string, Sprite | null>();
const beams = new Map<string, Sprite | null>();

function glowSprite(hex: string, wide = false): Sprite | null {
  const key = wide ? "w:" + hex : hex;
  let s = glows.get(key);
  if (s !== undefined) return s;
  s = makeCanvas(64, 64);
  const ctx = s?.getContext("2d") as CanvasRenderingContext2D | null;
  if (s && ctx) {
    // Stops pulled in: the old profile still carried 0.3 alpha out to 42% of the sprite radius, so
    // under `lighter` a row of neighbouring lamps accumulated into one glowing patch rather than a
    // row of points. The core stays hot and the tail is shorter and weaker (2026-12-07 Singapore
    // Strait review, third pass: 'a small bright core with a faint warm fringe').
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255, 255, 255, 1)");
    if (wide) {
      // A lone light over water keeps the original profile: the tightened one exists so rows of quay
      // lamps stop merging, and applied to a single ship lamp it just made the hull dark
      // (2026-12-07 Rotterdam review of that change).
      g.addColorStop(0.16, hexToRgba(hex, 0.95));
      g.addColorStop(0.42, hexToRgba(hex, 0.3));
    } else {
      g.addColorStop(0.1, hexToRgba(hex, 0.9));
      g.addColorStop(0.24, hexToRgba(hex, 0.22));
      g.addColorStop(0.5, hexToRgba(hex, 0.05));
    }
    g.addColorStop(1, hexToRgba(hex, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  glows.set(key, s);
  return s;
}

function beamSprite(hex: string): Sprite | null {
  let s = beams.get(hex);
  if (s !== undefined) return s;
  s = makeCanvas(128, 64);
  const ctx = s?.getContext("2d") as CanvasRenderingContext2D | null;
  if (s && ctx) {
    // Layered cones of decreasing width give a soft-edged beam that is brightest on its axis.
    for (let i = 0; i < 6; i++) {
      const half = 30 - i * 4.4;
      const g = ctx.createLinearGradient(0, 0, 128, 0);
      g.addColorStop(0, hexToRgba(hex, 0.2));
      g.addColorStop(0.5, hexToRgba(hex, 0.07));
      g.addColorStop(1, hexToRgba(hex, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, 32 - half * 0.16);
      ctx.lineTo(128, 32 - half);
      ctx.lineTo(128, 32 + half);
      ctx.lineTo(0, 32 + half * 0.16);
      ctx.closePath();
      ctx.fill();
    }
  }
  beams.set(hex, s);
  return s;
}

/** 0..1: how far lamps are switched on for a darkness level (palette.night). */
export function lampLevel(night: number): number {
  const { lampsOnFrom, lampsFullAt } = SCENE_LIGHT_RULES;
  const t = Math.max(0, Math.min(1, (night - lampsOnFrom) / (lampsFullAt - lampsOnFrom)));
  return t * t * (3 - 2 * t);
}

/** Additive glow at a screen point. */
export function drawGlow(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  radiusPx: number,
  hex: string,
  alpha = 1,
  wide = false
): void {
  const s = glowSprite(hex, wide);
  if (!s || alpha <= 0.01) return;
  // The sprite's bright core is ~40% of its radius, so 2.6 drew a halo 6.5x the requested radius.
  // Overlapping quay lamps then compounded under `lighter` into the soft yellow blobs that read as fog
  // or fire across a terminal at night (2026-12-07 Singapore Strait review). 1.9 keeps the same core
  // and shortens the halo, so lamps stay separate points instead of merging into a carpet.
  const r = radiusPx * (wide ? 2.6 : 1.9);
  const prevOp = ctx.globalCompositeOperation;
  const prevA = ctx.globalAlpha;
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = prevA * Math.min(1, alpha);
  ctx.drawImage(s as CanvasImageSource, sx - r, sy - r, r * 2, r * 2);
  ctx.globalAlpha = prevA;
  ctx.globalCompositeOperation = prevOp;
}

/** Additive light cone on the ground plane, starting at a screen point and pointing along a ground angle. */
export function drawBeam(
  ctx: CanvasRenderingContext2D,
  camera: DioramaCamera,
  sx: number,
  sy: number,
  groundAngle: number,
  lengthPx: number,
  widthPx: number,
  hex: string,
  alpha = 1
): void {
  const s = beamSprite(hex);
  if (!s || alpha <= 0.01) return;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha *= Math.min(1, alpha);
  ctx.translate(sx, sy);
  ctx.scale(1, camera.pitch);
  ctx.rotate(groundAngle);
  ctx.drawImage(s as CanvasImageSource, 0, -widthPx / 2, lengthPx, widthPx);
  ctx.restore();
}

export interface VehicleLightSpec {
  /** Vehicle centre on the ground (world meters) and its height above ground. */
  x: number;
  y: number;
  z?: number;
  /** Unit direction of travel in world axes. */
  fx: number;
  fy: number;
  /** Real size in meters and the on-screen enlargement applied to the sprite. */
  length: number;
  width: number;
  scale?: number;
  /** Which ends carry lamps. */
  head?: boolean;
  tail?: boolean;
  /** Beam reach in meters (0 = no beam). */
  beamM?: number;
  beamWidthM?: number;
  /** Lamp height above the vehicle's base, meters. */
  lampZ?: number;
  alpha?: number;
  /** Extra screen offset (e.g. a train riding a pulled-out station level). */
  dx?: number;
  dy?: number;
}

function frontPoint(camera: DioramaCamera, s: VehicleLightSpec, along: number, side: number, up: number): { sx: number; sy: number } {
  const k = s.scale ?? 1;
  // Right of travel is (-fy, fx) in world axes (y points south).
  const p = camera.worldToScreen(
    s.x + (s.fx * along - s.fy * side) * k,
    s.y + (s.fy * along + s.fx * side) * k,
    (s.z ?? 0) + up * k
  );
  return { sx: p.sx + (s.dx ?? 0), sy: p.sy + (s.dy ?? 0) };
}

/** Headlight cone on the road. Draw before the vehicle sprite so the vehicle sits on top of its own light. */
export function drawVehicleBeam(ctx: CanvasRenderingContext2D, camera: DioramaCamera, s: VehicleLightSpec, level: number): void {
  if (!s.head || !s.beamM || level <= 0.02 || camera.zoom < SCENE_LIGHT_RULES.beamMinZoom) return;
  const k = s.scale ?? 1;
  const p = frontPoint(camera, s, s.length / 2, 0, 0);
  const d = camera.toScreenGround(s.fx, s.fy);
  drawBeam(
    ctx,
    camera,
    p.sx,
    p.sy,
    Math.atan2(d.y, d.x),
    s.beamM * k * camera.zoom,
    (s.beamWidthM ?? SCENE_LIGHT_RULES.roadBeamWidthM) * k * camera.zoom,
    SCENE_LIGHTS.headlight,
    level * (s.alpha ?? 1)
  );
}

/** Head and tail lamps at the real corners of the vehicle. Draw after the vehicle sprite. */
export function drawVehicleLamps(ctx: CanvasRenderingContext2D, camera: DioramaCamera, s: VehicleLightSpec, level: number): void {
  if (level <= 0.02) return;
  const k = (s.scale ?? 1) * camera.zoom;
  const a = level * (s.alpha ?? 1);
  const lampZ = s.lampZ ?? 0.7;
  const side = s.width * 0.34;
  // When the two lamps of an axle would land within about two pixels, draw one.
  const sides = side * 2 * k < 2.2 ? [0] : [-side, side];
  if (s.head) {
    const r = Math.max(0.9, SCENE_LIGHT_RULES.headlampRadiusM * k);
    for (const y of sides) {
      const p = frontPoint(camera, s, s.length / 2, y, lampZ);
      drawGlow(ctx, p.sx, p.sy, r, SCENE_LIGHTS.headlight, a);
    }
  }
  if (s.tail) {
    const r = Math.max(0.8, SCENE_LIGHT_RULES.taillampRadiusM * k);
    for (const y of sides) {
      const p = frontPoint(camera, s, -s.length / 2, y, lampZ + 0.15);
      drawGlow(ctx, p.sx, p.sy, r, SCENE_LIGHTS.taillight, a * 0.9);
    }
  }
}

/** A lamp at a point given in the vehicle's own frame (meters forward, right, up). */
export function drawLampAt(
  ctx: CanvasRenderingContext2D,
  camera: DioramaCamera,
  s: VehicleLightSpec,
  forward: number,
  right: number,
  up: number,
  radiusM: number,
  hex: string,
  alpha = 1
): void {
  const p = frontPoint(camera, s, forward, right, up);
  drawGlow(ctx, p.sx, p.sy, Math.max(1, radiusM * (s.scale ?? 1) * camera.zoom), hex, alpha);
}

/**
 * A lone light over open water, kept at the original halo size. The tightened falloff in `drawGlow`
 * exists so a row of quay lamps stops merging into one band, but it also dimmed single ship
 * navigation and berth lights until hulls read as dark shapes (2026-12-07 Rotterdam review of that
 * change). These sit alone, so they never had the merging problem and keep their old reach.
 */
export function drawLampAtFar(
  ctx: CanvasRenderingContext2D,
  camera: DioramaCamera,
  s: VehicleLightSpec,
  forward: number,
  right: number,
  up: number,
  radiusM: number,
  hex: string,
  alpha = 1
): void {
  const p = frontPoint(camera, s, forward, right, up);
  drawGlow(ctx, p.sx, p.sy, Math.max(1, radiusM * (s.scale ?? 1) * camera.zoom), hex, alpha, true);
}
