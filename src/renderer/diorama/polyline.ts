import type { Pt } from "./geometry";

/** Polyline helpers for things that travel along the map (cars, trains) and for raised bridge decks. */

export function cumulativeLengths(pts: readonly Pt[]): number[] {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  return cum;
}

export interface AlongPoint {
  x: number;
  y: number;
  /** Unit direction of travel. */
  dx: number;
  dy: number;
  /** Segment index and position inside it, for interpolating per-vertex values. */
  i: number;
  t: number;
}

export function pointAlong(pts: readonly Pt[], cum: readonly number[], s: number): AlongPoint {
  let lo = 0;
  let hi = cum.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= s) lo = mid;
    else hi = mid;
  }
  const a = pts[lo];
  const b = pts[hi];
  const seg = cum[hi] - cum[lo] || 1;
  const t = Math.max(0, Math.min(1, (s - cum[lo]) / seg));
  return {
    x: a[0] + (b[0] - a[0]) * t,
    y: a[1] + (b[1] - a[1]) * t,
    dx: (b[0] - a[0]) / seg,
    dy: (b[1] - a[1]) / seg,
    i: lo,
    t,
  };
}

export interface StitchInput {
  pts: Pt[];
  kind: string;
  elevated: boolean;
}

export interface StitchedLine {
  pts: Pt[];
  kind: string;
  /** One flag per edge (pts.length - 1): true where the edge is a bridge. */
  edgeElevated: boolean[];
}

/**
 * Join map segments that share an endpoint and continue in roughly the same
 * direction. OSM splits one road into many short ways; joined chains let a
 * vehicle drive the whole road instead of popping in and out at every split.
 */
export function stitchPolylines(
  inputs: readonly StitchInput[],
  tol = 2.5,
  maxTurnDeg = 70
): StitchedLine[] {
  const key = (p: Pt): string => `${Math.round(p[0] / tol)}:${Math.round(p[1] / tol)}`;
  const minDot = Math.cos((maxTurnDeg * Math.PI) / 180);
  const segs = inputs.filter((s) => s.pts.length >= 2);
  const ends = new Map<string, Array<{ i: number; head: boolean }>>();
  segs.forEach((s, i) => {
    for (const head of [true, false]) {
      const k = key(head ? s.pts[0] : s.pts[s.pts.length - 1]);
      const list = ends.get(k);
      if (list) list.push({ i, head });
      else ends.set(k, [{ i, head }]);
    }
  });
  const used = new Array<boolean>(segs.length).fill(false);
  const unit = (a: Pt, b: Pt): Pt => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    return [dx / len, dy / len];
  };

  const extendTail = (line: StitchedLine): void => {
    for (;;) {
      const n = line.pts.length;
      const tail = line.pts[n - 1];
      const dirIn = unit(line.pts[n - 2], tail);
      let best: { i: number; head: boolean } | null = null;
      let bestDot = minDot;
      for (const cand of ends.get(key(tail)) ?? []) {
        if (used[cand.i] || segs[cand.i].kind !== line.kind) continue;
        const p = segs[cand.i].pts;
        const out = cand.head ? unit(p[0], p[1]) : unit(p[p.length - 1], p[p.length - 2]);
        const dot = dirIn[0] * out[0] + dirIn[1] * out[1];
        if (dot > bestDot) {
          bestDot = dot;
          best = cand;
        }
      }
      if (!best) return;
      used[best.i] = true;
      const seg = segs[best.i];
      const pts = best.head ? seg.pts : seg.pts.slice().reverse();
      for (let k = 1; k < pts.length; k++) {
        line.pts.push(pts[k]);
        line.edgeElevated.push(seg.elevated);
      }
    }
  };

  const out: StitchedLine[] = [];
  segs.forEach((seg, i) => {
    if (used[i]) return;
    used[i] = true;
    const line: StitchedLine = {
      pts: seg.pts.slice(),
      kind: seg.kind,
      edgeElevated: new Array<boolean>(seg.pts.length - 1).fill(seg.elevated),
    };
    extendTail(line);
    line.pts.reverse();
    line.edgeElevated.reverse();
    extendTail(line);
    out.push(line);
  });
  return out;
}

export interface Chain {
  pts: Pt[];
  cum: number[];
  length: number;
  kind: string;
  /** Deck height above ground at each vertex (meters); 0 on normal road. */
  z: number[];
  /** One flag per edge: true where the edge is a bridge. */
  edgeBridge: boolean[];
  hasDeck: boolean;
  cx: number;
  cy: number;
  radius: number;
}

const smooth = (t: number): number => {
  const k = Math.max(0, Math.min(1, t));
  return k * k * (3 - 2 * k);
};

/**
 * Turn a stitched line into a drivable chain: bridge edges are subdivided and
 * given a deck height that ramps up from the ground at both ends.
 */
export function buildChain(line: StitchedLine, deckHeight: number, rampM = 90, stepM = 18): Chain {
  const pts: Pt[] = [line.pts[0]];
  const elevated: boolean[] = [];
  for (let i = 0; i < line.pts.length - 1; i++) {
    const a = line.pts[i];
    const b = line.pts[i + 1];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const parts = line.edgeElevated[i] ? Math.max(1, Math.ceil(len / stepM)) : 1;
    for (let k = 1; k <= parts; k++) {
      pts.push([a[0] + ((b[0] - a[0]) * k) / parts, a[1] + ((b[1] - a[1]) * k) / parts]);
      elevated.push(line.edgeElevated[i]);
    }
  }
  const cum = cumulativeLengths(pts);
  const z = new Array<number>(pts.length).fill(0);
  let hasDeck = false;
  let i = 0;
  while (i < elevated.length) {
    if (!elevated[i]) {
      i++;
      continue;
    }
    let j = i;
    while (j < elevated.length && elevated[j]) j++;
    const s0 = cum[i];
    const s1 = cum[j];
    const ramp = Math.min(rampM, (s1 - s0) / 2);
    if (ramp > 4) {
      const peak = deckHeight * Math.min(1, (s1 - s0) / 120);
      for (let v = i; v <= j; v++) {
        z[v] = peak * smooth(Math.min(cum[v] - s0, s1 - cum[v]) / ramp);
      }
      hasDeck = true;
    }
    i = j;
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p[0]);
    maxX = Math.max(maxX, p[0]);
    minY = Math.min(minY, p[1]);
    maxY = Math.max(maxY, p[1]);
  }
  return {
    pts,
    cum,
    length: cum[cum.length - 1],
    kind: line.kind,
    z,
    edgeBridge: elevated,
    hasDeck,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
    radius: Math.hypot(maxX - minX, maxY - minY) / 2,
  };
}

/** Parallel copy of a polyline, d meters to the right of the direction of travel. */
export function offsetPolyline(pts: readonly Pt[], d: number): Pt[] {
  const n = pts.length;
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(n - 1, i + 1)];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    out.push([pts[i][0] - (dy / len) * d, pts[i][1] + (dx / len) * d]);
  }
  return out;
}
