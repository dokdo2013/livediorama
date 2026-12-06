/**
 * Seoullo 7017 (서울로 7017), the former Seoul Station overpass turned into a planted walkway.
 *
 * Sources and the remaining uncertainty are written down in docs/fidelity/seoul-station.md.
 *
 * - MVRDV project page: 1,024 m long, 645 tree pots, about 228 species, a 16 m elevated steel and
 *   concrete structure.
 * - Seoul Metropolitan Government ("숫자로 보는 서울로 7017", mediahub.seoul.go.kr article 1078264 and
 *   news.seoul.go.kr/citybuild/archives/234594): 1,024 m in total (810 m main viaduct, 214 m at grade
 *   toward Hoehyeon), 10.3 m wide, highest section 17 m above the road; 645 round pots in 66 sizes,
 *   the largest 4.8 m across; 551 of the 645 pots carry a ring light; glass railings 1.4 to 3 m high;
 *   28 piers under the main viaduct, whose steel plate girder section is 686 m long.
 *
 * Planter positions are NOT surveyed. They are laid out deterministically (hash, no Math.random) so
 * that the count per metre, the size range and the clustered look of the photographs match. Nothing
 * here claims any individual pot is where the real one stands.
 */
import { hash01, type Pt } from "./geometry";

export const SEOULLO = {
  /** Representative deck height (MVRDV: 16 m elevated structure). Seoul lists 17 m as the highest point. */
  deckHeightM: 16,
  /** Highest section above the road according to the Seoul Metropolitan Government. Not used for drawing. */
  maxHeightM: 17,
  /** Deck width (Seoul Metropolitan Government). */
  widthM: 10.3,
  /** Total length, viaduct and at-grade parts together (MVRDV and Seoul agree). */
  lengthM: 1024,
  /** Round tree pots on the whole walkway. */
  pots: 645,
  /** Pots with a ring light at the base. */
  litPots: 551,
  /** Smallest pot read from the press photographs against people; the largest is the official 4.8 m. */
  potDiameterMinM: 0.8,
  potDiameterMaxM: 4.8,
  /** Glass railing, lowest official height. */
  railHeightM: 1.4,
  /** Mean span of the main viaduct: 686 m of steel plate girder over 28 piers (29 spans). */
  pierSpacingM: 686 / 29,
} as const;

/** Pots per metre of walkway, from the official totals. */
export const SEOULLO_POTS_PER_M = SEOULLO.pots / SEOULLO.lengthM;

/** Share of pots that carry a ring light. */
export const SEOULLO_LIT_SHARE = SEOULLO.litPots / SEOULLO.pots;

/** Clear distance kept between a pot and the deck edge (railing footing). */
const EDGE_MARGIN_M = 0.35;
/** A walking strip of at least this width is left free beside every cluster. */
const WALK_STRIP_M = 2.4;

export function isSeoulloName(name: string | undefined): boolean {
  return /seoullo|서울로\s*7017/i.test(name ?? "");
}

export interface SeoulloPlanter {
  x: number;
  y: number;
  /** Radius in metres. */
  r: number;
  /** Ring light at the base. */
  lit: boolean;
  /** Large pots hold trees and get a canopy. */
  tree: boolean;
}

interface Sample {
  x: number;
  y: number;
  /** Unit tangent. */
  tx: number;
  ty: number;
}

function polylineLength(pts: readonly Pt[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return len;
}

function sampleAt(pts: readonly Pt[], s: number): Sample {
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const ax = pts[i - 1][0];
    const ay = pts[i - 1][1];
    const dx = pts[i][0] - ax;
    const dy = pts[i][1] - ay;
    const seg = Math.hypot(dx, dy);
    if (seg < 1e-9) continue;
    if (acc + seg >= s || i === pts.length - 1) {
      const t = Math.min(1, Math.max(0, (s - acc) / seg));
      return { x: ax + dx * t, y: ay + dy * t, tx: dx / seg, ty: dy / seg };
    }
    acc += seg;
  }
  const p = pts[0];
  return { x: p[0], y: p[1], tx: 1, ty: 0 };
}

/** Shortest distance from a point to a polyline. */
export function distanceToPolyline(x: number, y: number, pts: readonly Pt[]): number {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const ax = pts[i - 1][0];
    const ay = pts[i - 1][1];
    const dx = pts[i][0] - ax;
    const dy = pts[i][1] - ay;
    const l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
    best = Math.min(best, Math.hypot(x - (ax + dx * t), y - (ay + dy * t)));
  }
  return best;
}

/** Pot diameter: many small and mid pots, a few large tree pots (photo reading, official maximum). */
function potDiameter(u: number, v: number): number {
  if (u < 0.42) return 0.8 + v * 0.4; // 0.8 to 1.2 m
  if (u < 0.88) return 1.5 + v * 1.0; // 1.5 to 2.5 m
  return 3.0 + v * (SEOULLO.potDiameterMaxM - 3.0); // 3.0 to 4.8 m
}

/**
 * Deterministic pot layout on the given deck centre lines (world metres).
 * The count follows the official 645 pots per 1,024 m, pots come in clusters of 3 to 6, stay
 * inside the 10.3 m deck with a free walking strip beside each cluster, and never overlap.
 */
export function planSeoulloPlanters(lines: readonly (readonly Pt[])[]): SeoulloPlanter[] {
  const half = SEOULLO.widthM / 2;
  const out: SeoulloPlanter[] = [];
  const fits = (x: number, y: number, r: number): boolean => {
    for (const lineOk of lines) {
      // Every pot must sit on the deck it belongs to, so it is enough that one line holds it.
      if (distanceToPolyline(x, y, lineOk) <= half - EDGE_MARGIN_M - r) {
        for (const o of out) {
          if (Math.hypot(o.x - x, o.y - y) < o.r + r + 0.3) return false;
        }
        return true;
      }
    }
    return false;
  };

  lines.forEach((line, li) => {
    const len = polylineLength(line);
    if (len < 4) return;
    const target = Math.round(len * SEOULLO_POTS_PER_M);
    // Split the target into clusters of 3 to 6 pots.
    const sizes: number[] = [];
    let left = target;
    let k = 0;
    while (left > 0) {
      const size = Math.min(left, 3 + Math.floor(hash01(li * 7919 + k, 11) * 4));
      sizes.push(size);
      left -= size;
      k++;
    }
    const step = len / Math.max(1, sizes.length);
    sizes.forEach((size, ci) => {
      const seed = li * 100003 + ci * 131;
      const s0 = (ci + 0.5 + (hash01(seed, 3) - 0.5) * 0.4) * step;
      const span = Math.min(step * 0.95, 12);
      // The walking strip runs along one side or the middle of the deck. It holds for runs of three
      // clusters so the path winds rather than jumping sides at every cluster.
      const stripPos = Math.floor(hash01(li * 7919 + Math.floor(ci / 3), 5) * 3); // 0 left, 1 centre, 2 right
      for (let j = 0; j < size; j++) {
        let placed = false;
        // The size is drawn once per pot so that crowded spots do not bias the mix toward small pots;
        // only after ten failed positions does the pot shrink, step by step, to the smallest size.
        const d0 = potDiameter(hash01(seed * 31 + j * 7, 19), hash01(seed * 31 + j * 7, 23));
        for (let attempt = 0; attempt < 18 && !placed; attempt++) {
          const h = seed * 31 + j * 7 + attempt * 977;
          const d = Math.max(SEOULLO.potDiameterMinM, attempt < 10 ? d0 : d0 * Math.pow(0.8, attempt - 9));
          const r = d / 2;
          const s = Math.min(len - 0.5, Math.max(0.5, s0 + (hash01(h, 29) - 0.5) * span));
          const p = sampleAt(line, s);
          // Lateral room on the deck once the walking strip is taken out.
          let lo = -half + EDGE_MARGIN_M + r;
          let hi = half - EDGE_MARGIN_M - r;
          if (stripPos === 0) lo = -half + WALK_STRIP_M + r;
          else if (stripPos === 2) hi = half - WALK_STRIP_M - r;
          else {
            // Centre strip: pots go to whichever side the hash picks.
            if (hash01(h, 31) < 0.5) hi = -WALK_STRIP_M / 2 - r;
            else lo = WALK_STRIP_M / 2 + r;
          }
          if (hi < lo) continue;
          const off = lo + hash01(h, 37) * (hi - lo);
          // Left normal of the tangent (x east, y south world axes; the sign only has to be consistent).
          const x = p.x - p.ty * off;
          const y = p.y + p.tx * off;
          if (!fits(x, y, r)) continue;
          out.push({ x, y, r, lit: hash01(h, 41) < SEOULLO_LIT_SHARE, tree: d >= 2.6 });
          placed = true;
        }
      }
    });
  });
  return out;
}

/** Offset copy of a polyline (miter joins, clamped at sharp bends). Positive = left of travel. */
export function offsetPolyline(pts: readonly Pt[], d: number): Pt[] {
  const n = pts.length;
  const out: Pt[] = [];
  const normal = (i: number): [number, number] => {
    const dx = pts[i + 1][0] - pts[i][0];
    const dy = pts[i + 1][1] - pts[i][1];
    const l = Math.hypot(dx, dy) || 1;
    return [-dy / l, dx / l];
  };
  for (let i = 0; i < n; i++) {
    const a = i > 0 ? normal(i - 1) : normal(0);
    const b = i < n - 1 ? normal(i) : normal(n - 2);
    let mx = a[0] + b[0];
    let my = a[1] + b[1];
    const ml = Math.hypot(mx, my);
    if (ml < 1e-6) {
      mx = b[0];
      my = b[1];
    } else {
      mx /= ml;
      my /= ml;
    }
    const cos = mx * b[0] + my * b[1];
    const k = d / Math.max(0.5, cos);
    out.push([pts[i][0] + mx * k, pts[i][1] + my * k]);
  }
  return out;
}

/** Pier positions under the elevated deck at the official mean span. */
export function planSeoulloPiers(lines: readonly (readonly Pt[])[]): Pt[] {
  const out: Pt[] = [];
  for (const line of lines) {
    const len = polylineLength(line);
    const count = Math.floor(len / SEOULLO.pierSpacingM);
    for (let i = 0; i <= count; i++) {
      const p = sampleAt(line, Math.min(len, i * SEOULLO.pierSpacingM + (len - count * SEOULLO.pierSpacingM) / 2));
      out.push([p.x, p.y]);
    }
  }
  return out;
}

export interface FootbridgeLike {
  pts: readonly Pt[];
  kind: string;
  name: string;
  /** OSM `level`: a floor inside a station complex, not a Seoullo access. */
  level?: string;
}

/** Endpoint snap for a branch that meets the Seoullo deck or another branch (mapping slack). */
const BRANCH_SNAP_M = 1.5;

/**
 * Unnamed footbridges that are part of the Seoullo deck network: they start on the Seoullo deck
 * (an endpoint within the 10.3 m deck plus mapping slack) or on another such branch. In OSM these
 * are the short `bridge=yes, layer=1` pedestrian and footway stubs that lead from the deck to the
 * stairs, lifts and neighbouring buildings. Station-floor passages (`level=*`) are excluded: they
 * belong to the station building, not to the walkway. Decided once, from geometry.
 */
export function seoulloBranchFlags(bridges: readonly FootbridgeLike[]): boolean[] {
  const isFoot = (b: FootbridgeLike): boolean => b.kind === "pedestrian" || b.kind === "footway";
  const main = bridges.filter((b) => isSeoulloName(b.name)).map((b) => b.pts);
  const flags = bridges.map(() => false);
  if (main.length === 0) return flags;
  const ends = (b: FootbridgeLike): Pt[] => [b.pts[0], b.pts[b.pts.length - 1]];
  const touchesMain = (p: Pt): boolean =>
    main.some((line) => distanceToPolyline(p[0], p[1], line) <= SEOULLO.widthM / 2 + BRANCH_SNAP_M);
  let changed = true;
  while (changed) {
    changed = false;
    bridges.forEach((b, i) => {
      if (flags[i] || !isFoot(b) || isSeoulloName(b.name) || b.level) return;
      const hit = ends(b).some(
        (p) =>
          touchesMain(p) ||
          bridges.some(
            (o, j) => flags[j] && ends(o).some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) <= BRANCH_SNAP_M)
          )
      );
      if (hit) {
        flags[i] = true;
        changed = true;
      }
    });
  }
  return flags;
}
