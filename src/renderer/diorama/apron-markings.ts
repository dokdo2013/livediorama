import { AIRFRAME, boxRing } from "./airfield";
import { pointInPolygon, type Pt } from "./geometry";

export type PaintSegment = [Pt, Pt];
export interface ApronPaint {
  leadIn: PaintSegment[];
  stop: PaintSegment[];
  service: PaintSegment[];
  hatch: PaintSegment[];
}

/** Exact straight-segment clipping against an apron union minus building footprints.
 * Splitting at every boundary also handles narrow obstacles and concave aprons.
 */
export function clipApronSegment(
  a: Pt, b: Pt, aprons: readonly (readonly Pt[])[], obstacles: readonly (readonly Pt[])[],
): PaintSegment[] {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  if (Math.hypot(dx, dy) < 1e-8) return [];
  const cuts = [0, 1];
  for (const ring of [...aprons, ...obstacles]) {
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i], q = ring[(i + 1) % ring.length];
      const ex = q[0] - p[0], ey = q[1] - p[1];
      const den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-9) continue;
      const rx = p[0] - a[0], ry = p[1] - a[1];
      const t = (rx * ey - ry * ex) / den;
      const u = (rx * dy - ry * dx) / den;
      if (t > 0 && t < 1 && u >= 0 && u <= 1) cuts.push(t);
    }
  }
  cuts.sort((x, y) => x - y);
  const at = (t: number): Pt => [a[0] + dx * t, a[1] + dy * t];
  const result: PaintSegment[] = [];
  for (let i = 1; i < cuts.length; i++) {
    if (cuts[i] - cuts[i - 1] < 1e-9) continue;
    const m = at((cuts[i] + cuts[i - 1]) / 2);
    if (aprons.some((r) => pointInPolygon(m[0], m[1], r)) &&
        !obstacles.some((r) => pointInPolygon(m[0], m[1], r))) {
      result.push([at(cuts[i - 1]), at(cuts[i])]);
    }
  }
  return result;
}

/** Taxiway asphalt width drawn by the renderer (m), shared by pavement and marking planning. */
export const TAXIWAY_ASPHALT_WIDTH = 23;

interface TaxiwayHit { p: Pt; tangent: Pt; distance: number }

/** Nearest taxilane point behind the airframe, ignoring distant lines and anything ahead of the wing. */
function findTaxiwayHit(
  stand: { x: number; y: number; headingRad: number; heavy: boolean },
  taxiways: readonly (readonly Pt[])[],
): TaxiwayHit | undefined {
  const f = stand.heavy ? AIRFRAME.heavy : AIRFRAME.narrow;
  const fx = Math.cos(stand.headingRad), fy = Math.sin(stand.headingRad);
  const nose: Pt = [stand.x + fx * (f.halfLen - 5), stand.y + fy * (f.halfLen - 5)];
  const tail: Pt = [stand.x - fx * (f.halfLen + 6), stand.y - fy * (f.halfLen + 6)];
  const reach = f.halfLen + 30;
  let hit: TaxiwayHit | undefined;
  for (const line of taxiways) {
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i];
      const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
      if (len < 1e-6) continue;
      const t = Math.max(0, Math.min(1, ((tail[0] - a[0]) * dx + (tail[1] - a[1]) * dy) / (len * len)));
      const p: Pt = [a[0] + dx * t, a[1] + dy * t];
      const forward = (p[0] - stand.x) * fx + (p[1] - stand.y) * fy;
      const distance = Math.hypot(p[0] - stand.x, p[1] - stand.y);
      if (forward > -f.halfLen || distance > reach || (hit && distance >= hit.distance)) continue;
      const sign = (nose[0] - p[0]) * dx + (nose[1] - p[1]) * dy >= 0 ? 1 : -1;
      hit = { p, tangent: [(dx / len) * sign, (dy / len) * sign], distance };
    }
  }
  return hit;
}

/** Concrete a stand actually stands on. The renderer paints exactly this polygon, so markings never
 * sit on grass. Where a taxilane is directly behind, the slab extends to it and the lead-in is continuous.
 */
export function planStandSlab(
  stand: { x: number; y: number; headingRad: number; heavy: boolean },
  taxiways: readonly (readonly Pt[])[],
): Pt[] {
  const f = stand.heavy ? AIRFRAME.heavy : AIRFRAME.narrow;
  const fx = Math.cos(stand.headingRad), fy = Math.sin(stand.headingRad);
  const hit = findTaxiwayHit(stand, taxiways);
  const front = f.halfLen + 5;
  const baseBack = -f.halfLen - 9;
  const back = hit ? Math.min(baseBack, -(hit.distance + TAXIWAY_ASPHALT_WIDTH / 2)) : baseBack;
  const widen = hit && back < baseBack ? 3 : 0;
  const len = front - back;
  return boxRing(stand.x + fx * ((front + back) / 2), stand.y + fy * ((front + back) / 2), fx, fy, len, f.span + 8 + widen * 2);
}

/** Stylised marking vocabulary, NOT surveyed stand locations or regulatory compliance.
 * References: FAA AC 150/5340-1M (airport markings), https://www.flysfo.com/maps.
 * All planning is constructor-time work; curve tessellation and hatch count are bounded.
 */
export function planApronPaint(
  stand: { x: number; y: number; headingRad: number; heavy: boolean },
  taxiways: readonly (readonly Pt[])[],
  aprons: readonly (readonly Pt[])[],
  buildings: readonly (readonly Pt[])[],
): ApronPaint {
  const f = stand.heavy ? AIRFRAME.heavy : AIRFRAME.narrow;
  const fx = Math.cos(stand.headingRad), fy = Math.sin(stand.headingRad);
  const local = (forward: number, side: number): Pt =>
    [stand.x + fx * forward + fy * side, stand.y + fy * forward - fx * side];
  const reach = f.halfLen + 30;
  // Pavement the renderer actually paints: mapped aprons, the per-stand concrete slab it always lays
  // down (same box), and the 23 m taxiway asphalt on either side of a centerline. Markings may only
  // sit on those surfaces, so a lead-in is never drawn over grass while still reaching the taxilane.
  const pave = [...aprons, planStandSlab(stand, taxiways)];
  for (const line of taxiways) {
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i];
      const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
      if (len < 1e-6) continue;
      pave.push(boxRing((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, dx / len, dy / len, len, TAXIWAY_ASPHALT_WIDTH));
    }
  }
  const surfaces = pave;
  const near = (r: readonly Pt[]): boolean => {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of r) { minX = Math.min(minX, p[0]); minY = Math.min(minY, p[1]); maxX = Math.max(maxX, p[0]); maxY = Math.max(maxY, p[1]); }
    return maxX >= stand.x - reach && minX <= stand.x + reach && maxY >= stand.y - reach && minY <= stand.y + reach;
  };
  const ground = surfaces.filter(near), obstacles = buildings.filter(near);
  const clip = (a: Pt, b: Pt) => clipApronSegment(a, b, ground, obstacles);
  const result: ApronPaint = { leadIn: [], stop: [], service: [], hatch: [] };
  const nose = local(f.halfLen - 5, 0);
  const hit = findTaxiwayHit(stand, taxiways);
  if (hit) {
    const bend = Math.min(20, hit.distance * 0.28);
    const c1: Pt = [hit.p[0] + hit.tangent[0] * bend, hit.p[1] + hit.tangent[1] * bend];
    const c2 = local(-f.halfLen * 0.4, 0);
    let previous = hit.p;
    const curve: PaintSegment[] = [];
    let valid = true;
    for (let i = 1; i <= 24; i++) {
      const t = i / 24, u = 1 - t;
      const p: Pt = [0, 1].map((axis) => u ** 3 * hit!.p[axis] + 3 * u * u * t * c1[axis] + 3 * u * t * t * c2[axis] + t ** 3 * nose[axis]) as Pt;
      const parts = clip(previous, p);
      const covered = parts.reduce((sum, [a, b]) => sum + Math.hypot(b[0] - a[0], b[1] - a[1]), 0);
      if (covered < Math.hypot(p[0] - previous[0], p[1] - previous[1]) - 1e-6) valid = false;
      curve.push([previous, p]);
      previous = p;
    }
    // Do not paint disconnected curve fragments across grass or buildings.
    if (valid) result.leadIn = curve;
  }
  if (!result.leadIn.length) {
    // No credible connection: paint only the short nose alignment, not a long isolated tail.
    result.leadIn = clip(local(-f.halfLen * 0.25, 0), nose);
  }
  result.stop = clip(local(f.halfLen - 5, -2.6), local(f.halfLen - 5, 2.6));
  // No invented cross-stand service roads. A small hatch patch replaces debug-like boxes.
  for (const side of [1]) {
    const front = f.halfLen - 3, center = side * 10.5;
    const corners = [local(front - 2.6, center - 2.6), local(front + 2.6, center - 2.6), local(front + 2.6, center + 2.6), local(front - 2.6, center + 2.6)];
    // Omit an incomplete patch rather than leaving isolated clipped hatch fragments.
    if (corners.some((a, i) => {
      const b = corners[(i + 1) % 4];
      return clip(a, b).reduce((sum, [p, q]) => sum + Math.hypot(q[0] - p[0], q[1] - p[1]), 0) < 5.2 - 1e-6;
    })) continue;
    for (let offset = -4; offset <= 4; offset += 2) {
      const lo = Math.max(-2.6, -2.6 - offset), hi = Math.min(2.6, 2.6 - offset);
      result.hatch.push(...clip(local(front + lo, center + lo + offset), local(front + hi, center + hi + offset)));
    }
  }
  return result;
}
