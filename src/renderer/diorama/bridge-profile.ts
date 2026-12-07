/**
 * Height profile and supports of the elevated decks of an urban scene (OSM `bridge=yes` ways).
 *
 * A bridge way in OSM covers only the span: where it does not continue into another bridge way,
 * the road carries on at grade (an abutment and its embankment). Drawing the whole way at one
 * deck height left those ends hanging in the air with a round cap, which read as a floating
 * "capsule" (Seoul Express Bus Terminal ramps, Seoul Station footbridges).
 *
 * - Road decks keep their height where they join another bridge and slope down to the ground over
 *   `RAMP_M` at a free end, so every ramp meets the road it belongs to.
 * - Footbridges are reached by stairs and lifts at their ends: a free end gets a stair/lift core
 *   from the ground to the deck. Long spans get piers.
 *
 * Computed once per scene (static geometry); drawing only reads the result.
 */
import type { Pt } from "./geometry";

export interface BridgeLike {
  pts: readonly Pt[];
  /** Footbridge (stairs/lift cores at free ends) rather than a road deck (ramps at free ends). */
  foot: boolean;
  /** Deck height in metres where the deck is fully up. */
  height: number;
  /** Excluded from the profile (drawn elsewhere, e.g. under a station roof). */
  skip?: boolean;
}

export interface BridgeProfile {
  /** Deck height at each vertex of the way. */
  heights: number[];
  /** Ground points of a stair/lift core (footbridge free ends). */
  cores: Pt[];
  /** Ground points of intermediate piers. */
  piers: Pt[];
}

/** Length over which a free road-deck end comes down to the road. */
export const RAMP_M = 45;
/** Pier spacing along long decks. */
export const PIER_SPACING_M = 28;
/** Distance within which two deck ends (or an end and another deck's line) count as joined. */
const JOIN_M = 3.5;

function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dy * t));
}

/** True when the end point `p` of deck `self` touches any other deck. */
function joined(p: Pt, self: number, decks: readonly BridgeLike[]): boolean {
  for (let j = 0; j < decks.length; j++) {
    // Decks drawn elsewhere (the Seoullo main deck, roofed station passages) still count as a
    // join: a branch that leaves the Seoullo deck is held up by it.
    if (j === self) continue;
    const q = decks[j].pts;
    for (let k = 0; k + 1 < q.length; k++) {
      if (distToSegment(p, q[k], q[k + 1]) <= JOIN_M) return true;
    }
  }
  return false;
}

export function planBridgeProfiles(decks: readonly BridgeLike[]): BridgeProfile[] {
  return decks.map((d, i) => {
    const pts = d.pts;
    const n = pts.length;
    if (d.skip || n < 2) return { heights: pts.map(() => d.height), cores: [], piers: [] };
    const cum = [0];
    for (let k = 1; k < n; k++) cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
    const total = cum[n - 1];
    const startFree = !joined(pts[0], i, decks);
    const endFree = !joined(pts[n - 1], i, decks);

    let heights: number[];
    const cores: Pt[] = [];
    if (d.foot) {
      heights = pts.map(() => d.height);
      if (startFree) cores.push(pts[0]);
      if (endFree && total > 1) cores.push(pts[n - 1]);
    } else {
      heights = cum.map((s) => {
        let f = 1;
        if (startFree) f = Math.min(f, s / RAMP_M);
        if (endFree) f = Math.min(f, (total - s) / RAMP_M);
        return d.height * Math.max(0, Math.min(1, f));
      });
    }

    // Piers along the deck wherever it is at least a few metres up.
    const piers: Pt[] = [];
    if (total > PIER_SPACING_M) {
      const count = Math.floor(total / PIER_SPACING_M);
      const step = total / (count + 1);
      let k = 0;
      for (let s = step; s < total - 1; s += step) {
        while (k + 1 < n - 1 && cum[k + 1] < s) k++;
        const seg = cum[k + 1] - cum[k] || 1;
        const t = (s - cum[k]) / seg;
        const h = heights[k] + (heights[k + 1] - heights[k]) * t;
        if (h < 3) continue;
        piers.push([pts[k][0] + (pts[k + 1][0] - pts[k][0]) * t, pts[k][1] + (pts[k + 1][1] - pts[k][1]) * t]);
      }
    }
    return { heights, cores, piers };
  });
}

/** Deck height at a ground point along a profiled way (pier and core drawing). */
export function heightAt(pts: readonly Pt[], heights: readonly number[], p: Pt): number {
  let best = Infinity;
  let h = heights[0] ?? 0;
  for (let k = 0; k + 1 < pts.length; k++) {
    const a = pts[k];
    const b = pts[k + 1];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
    const d = Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dy * t));
    if (d < best) {
      best = d;
      h = heights[k] + (heights[k + 1] - heights[k]) * t;
    }
  }
  return h;
}
