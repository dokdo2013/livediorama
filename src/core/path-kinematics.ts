/**
 * Shared C1-smooth path-following & kinematics engine for all four LiveDiorama domains
 * (aviation taxiways/approaches, rail tracks, express bus corridors, and maritime channels).
 *
 * Eliminates piecewise-linear vertex heading snaps and velocity discontinuities by:
 * 1. Rounding polyline corners with quadratic Bezier fillets (clamped so short segments never fold).
 * 2. Computing C1-smooth tangent headings from symmetric arc-length chords.
 * 3. Providing true C1-continuous trapezoidal acceleration/braking profiles (zero speed jump).
 * 4. Providing bounded turn-rate steering for live ADS-B aircraft and AIS vessels.
 */

export type WorldPt = readonly [number, number];

export interface SmoothPath {
  pts: [number, number][];
  cumDist: number[];
  totalLenM: number;
}

export interface SmoothSample {
  x: number;
  y: number;
  headingDeg: number;
}

/** Shortest signed angle difference (target - current) in degrees, within (-180, 180]. */
export function shortestAngleDeltaDeg(currentDeg: number, targetDeg: number): number {
  return (((targetDeg - currentDeg + 540) % 360) - 180);
}

/** Moves currentDeg toward targetDeg by at most maxDeltaDeg (bounded turn rate). */
export function stepHeadingTowards(currentDeg: number, targetDeg: number, maxDeltaDeg: number): number {
  const diff = shortestAngleDeltaDeg(currentDeg, targetDeg);
  const step = Math.max(-maxDeltaDeg, Math.min(maxDeltaDeg, diff));
  return (((currentDeg + step) % 360) + 360) % 360;
}

/** Compass heading in degrees (0 = north / -y, 90 = east / +x) from world delta (dx, dy). */
export function worldHeadingDeg(dx: number, dy: number): number {
  return (((Math.atan2(dx, -dy) * 180) / Math.PI) + 360) % 360;
}

/**
 * Compiles a world-space polyline into a corner-filleted, arc-length-indexed SmoothPath.
 * Interior corners sharper than 4 degrees are replaced by a quadratic Bezier arc so vehicles
 * glide smoothly around bends without snapping their heading at vertices.
 */
export function compileSmoothPath(
  rawPts: readonly WorldPt[],
  cornerRadiusM = 28,
  arcSteps = 6
): SmoothPath {
  const clean: [number, number][] = [];
  for (const p of rawPts) {
    const last = clean[clean.length - 1];
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) >= 0.4) {
      clean.push([p[0], p[1]]);
    }
  }
  if (clean.length < 2) {
    const pt: [number, number] = clean[0] ?? [0, 0];
    return { pts: [pt, [pt[0], pt[1]]], cumDist: [0, 0], totalLenM: 0 };
  }

  const out: [number, number][] = [clean[0]];
  const steps = Math.max(2, arcSteps);

  for (let i = 1; i < clean.length - 1; i++) {
    const a = clean[i - 1];
    const b = clean[i];
    const c = clean[i + 1];
    const dx1 = b[0] - a[0];
    const dy1 = b[1] - a[1];
    const dx2 = c[0] - b[0];
    const dy2 = c[1] - b[1];
    const len1 = Math.hypot(dx1, dy1);
    const len2 = Math.hypot(dx2, dy2);
    if (len1 < 0.5 || len2 < 0.5) {
      out.push(b);
      continue;
    }
    const dot = Math.max(-1, Math.min(1, (dx1 * dx2 + dy1 * dy2) / (len1 * len2)));
    // Almost collinear (< ~4.5 deg) or near-180 reversal (> 172 deg): keep vertex cleanly
    if (cornerRadiusM <= 0 || dot > 0.997 || dot < -0.99) {
      out.push(b);
      continue;
    }

    const trim = Math.min(cornerRadiusM, len1 * 0.42, len2 * 0.42);
    if (trim < 0.8) {
      out.push(b);
      continue;
    }
    const p0x = b[0] - (dx1 / len1) * trim;
    const p0y = b[1] - (dy1 / len1) * trim;
    const p2x = b[0] + (dx2 / len2) * trim;
    const p2y = b[1] + (dy2 / len2) * trim;

    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const mt = 1 - t;
      const x = mt * mt * p0x + 2 * mt * t * b[0] + t * t * p2x;
      const y = mt * mt * p0y + 2 * mt * t * b[1] + t * t * p2y;
      const prev = out[out.length - 1];
      if (!prev || Math.hypot(x - prev[0], y - prev[1]) >= 0.25) {
        out.push([x, y]);
      }
    }
  }
  const end = clean[clean.length - 1];
  const last = out[out.length - 1];
  if (!last || Math.hypot(end[0] - last[0], end[1] - last[1]) >= 0.25) {
    out.push(end);
  }
  if (out.length < 2) out.push([end[0], end[1]]);

  const cumDist: number[] = [0];
  let total = 0;
  for (let i = 1; i < out.length; i++) {
    total += Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]);
    cumDist.push(total);
  }
  return { pts: out, cumDist, totalLenM: total };
}

function pointAtDist(path: SmoothPath, distM: number): [number, number] {
  const { pts, cumDist, totalLenM } = path;
  if (totalLenM <= 0 || pts.length < 2) return pts[0] ?? [0, 0];
  const clamped = Math.max(0, Math.min(totalLenM, distM));

  // Binary search for segment containing clamped distance
  let lo = 0;
  let hi = cumDist.length - 2;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cumDist[mid + 1] < clamped) lo = mid + 1;
    else hi = mid;
  }
  const d0 = cumDist[lo];
  const d1 = cumDist[lo + 1];
  const f = d1 > d0 ? (clamped - d0) / (d1 - d0) : 0;
  const a = pts[lo];
  const b = pts[lo + 1];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}

/**
 * Samples world position and C1-smooth tangent heading along a compiled SmoothPath.
 * Uses a symmetric arc-length chord (`tangentSpanM`) so heading transitions smoothly
 * around curves rather than jumping at discrete polyline vertices.
 */
export function sampleSmoothPath(
  path: SmoothPath,
  distM: number,
  tangentSpanM = 12
): SmoothSample {
  const { totalLenM } = path;
  if (totalLenM <= 0.01) {
    const p = path.pts[0] ?? [0, 0];
    return { x: p[0], y: p[1], headingDeg: 0 };
  }
  const clamped = Math.max(0, Math.min(totalLenM, distM));
  const [x, y] = pointAtDist(path, clamped);
  const half = Math.min(tangentSpanM * 0.5, totalLenM * 0.25);
  const dA = Math.max(0, clamped - half);
  const dB = Math.min(totalLenM, clamped + half);
  const pA = pointAtDist(path, dA);
  const pB = pointAtDist(path, dB);
  let dx = pB[0] - pA[0];
  let dy = pB[1] - pA[1];
  if (Math.hypot(dx, dy) < 1e-4) {
    const p0 = path.pts[0];
    const p1 = path.pts[path.pts.length - 1];
    dx = p1[0] - p0[0];
    dy = p1[1] - p0[1];
  }
  return { x, y, headingDeg: worldHeadingDeg(dx, dy) };
}

/**
 * C1-continuous braking profile over u in [0, 1]:
 * Constant cruise speed on [0, 1 - brakeFrac], then linear deceleration to 0 at u = 1.
 * Position is strictly monotonic [0 -> 1] with NO speed jump at the braking onset.
 */
export function trapezoidalApproachProfile(
  uRaw: number,
  brakeFrac = 0.28
): { pos: number; speedFactor: number } {
  const u = Math.max(0, Math.min(1, uRaw));
  const b = Math.max(0.05, Math.min(0.6, brakeFrac));
  const cruiseEnd = 1 - b;
  // Area under normalized velocity curve = cruiseEnd * 1 + 0.5 * b * 1 = 1 - b / 2
  const vCruise = 1 / (1 - b * 0.5);
  if (u <= cruiseEnd) {
    return { pos: u * vCruise, speedFactor: 1 };
  }
  const w = (u - cruiseEnd) / b; // 0 -> 1 during braking
  const pos = cruiseEnd * vCruise + vCruise * b * (w - 0.5 * w * w);
  return { pos: Math.min(1, pos), speedFactor: Math.max(0, 1 - w) };
}

/**
 * C1-continuous acceleration profile over u in [0, 1]:
 * Linear acceleration from 0 at u = 0 to cruise speed at u = accelFrac, then constant cruise.
 * Position is strictly monotonic [0 -> 1] with NO speed jump at the end of acceleration.
 */
export function trapezoidalDepartProfile(
  uRaw: number,
  accelFrac = 0.28
): { pos: number; speedFactor: number } {
  const u = Math.max(0, Math.min(1, uRaw));
  const a = Math.max(0.05, Math.min(0.6, accelFrac));
  const vCruise = 1 / (1 - a * 0.5);
  if (u < a) {
    const w = u / a; // 0 -> 1 during acceleration
    const pos = vCruise * a * 0.5 * w * w;
    return { pos, speedFactor: w };
  }
  const pos = vCruise * a * 0.5 + (u - a) * vCruise;
  return { pos: Math.min(1, pos), speedFactor: 1 };
}

/**
 * Full C1-continuous stop-to-stop profile over u in [0, 1] (used for gate-to-runway taxiing):
 * Accelerates smoothly on [0, rampFrac], cruises on [rampFrac, 1 - rampFrac], brakes smoothly to 0.
 */
export function trapezoidalStopToStopProfile(
  uRaw: number,
  rampFrac = 0.14
): { pos: number; speedFactor: number } {
  const u = Math.max(0, Math.min(1, uRaw));
  const r = Math.max(0.04, Math.min(0.45, rampFrac));
  const vCruise = 1 / (1 - r);
  if (u < r) {
    const w = u / r;
    return { pos: 0.5 * vCruise * r * w * w, speedFactor: w };
  }
  if (u <= 1 - r) {
    return { pos: 0.5 * vCruise * r + vCruise * (u - r), speedFactor: 1 };
  }
  const w = (u - (1 - r)) / r;
  return { pos: Math.min(1, 1 - 0.5 * vCruise * r * (1 - w) * (1 - w)), speedFactor: Math.max(0, 1 - w) };
}
