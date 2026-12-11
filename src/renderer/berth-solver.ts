/**
 * Where a ship sits on the map: hull rectangles (OBBs) against the drawn shoreline.
 *
 * The surface model follows HarborMapLayer.drawStatic's paint order: land polygons, then water
 * polygons cut back to water (their holes stay land), then closed piers and breakwaters on top.
 * Open piers and breakwaters are strokes (10 m and 18 m wide) and block hulls as thick lines.
 *
 * - A stopped ship near a quay lies parallel to it, half its beam plus fenders off the wall,
 *   slid along the quay or pushed off it until the hull is clear of land and of other ships.
 * - In a narrow basin (lock chamber, slip) it is centred on the chamber axis.
 * - A moving ship keeps its AIS position and heading unless its hull crosses land, and then
 *   moves only to the nearest clear water.
 *
 * Everything here is pure and deterministic; callers cache the result per AIS update.
 */

export type Pt = [number, number];

export interface ShoreSource {
  land: readonly (readonly Pt[])[];
  water: readonly { pts: readonly Pt[]; holes?: readonly (readonly Pt[])[] }[];
  /** Closed piers and breakwaters: solid, drawn above the water. */
  solid: readonly (readonly Pt[])[];
  /** Open piers and breakwaters: thick strokes. */
  lines: readonly { pts: readonly Pt[]; halfWidth: number }[];
}

export interface Obb {
  cx: number;
  cy: number;
  /** Unit vector toward the bow. */
  ux: number;
  uy: number;
  /** Half length and half beam (m). */
  hl: number;
  hb: number;
}

export interface ShipInput {
  id: string;
  x: number;
  y: number;
  /** Degrees, 0 = north (−y), clockwise. */
  heading: number;
  length: number;
  beam: number;
  sog: number;
  navStatus?: number | null;
}

export interface ShipPose {
  x: number;
  y: number;
  heading: number;
  /** berthed: laid along a quay; moved: shifted off land; kept: unchanged. */
  how: "berthed" | "moved" | "kept";
  /** Drawn beam when the hull is squeezed into a mapped lock chamber narrower than the ship. */
  beam?: number;
}

/** Fender gap between hull and quay wall (m). */
export const FENDER_M = 3;
/** Ships at or below this speed are treated as stopped (knots). */
export const STOPPED_KT = 1.5;

/**
 * Stopped: (almost) no speed over ground, or AIS navigational status 5 "moored" while creeping
 * (position jitter and warping along the quay read as a knot or two).
 */
export function isStopped(s: { sog: number; navStatus?: number | null }): boolean {
  return s.sog <= STOPPED_KT || (s.navStatus === 5 && s.sog < 3);
}

const BAND = 24;
const CELL = 64;
const RING_CELL = 256;

class Ring {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
  private readonly xs: Float64Array;
  private readonly ys: Float64Array;
  private readonly bands = new Map<number, number[]>();

  constructor(pts: readonly Pt[]) {
    const n = pts.length;
    this.xs = new Float64Array(n);
    this.ys = new Float64Array(n);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < n; i++) {
      const [x, y] = pts[i];
      this.xs[i] = x;
      this.ys[i] = y;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
    this.minX = minX;
    this.minY = minY;
    this.maxX = maxX;
    this.maxY = maxY;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const y0 = Math.min(this.ys[i], this.ys[j]);
      const y1 = Math.max(this.ys[i], this.ys[j]);
      if (y1 === y0) continue;
      for (let b = Math.floor(y0 / BAND); b <= Math.floor(y1 / BAND); b++) {
        let list = this.bands.get(b);
        if (!list) this.bands.set(b, (list = []));
        list.push(i);
      }
    }
  }

  contains(x: number, y: number): boolean {
    if (x < this.minX || x > this.maxX || y < this.minY || y > this.maxY) return false;
    const list = this.bands.get(Math.floor(y / BAND));
    if (!list) return false;
    const { xs, ys } = this;
    const n = xs.length;
    let inside = false;
    for (const i of list) {
      const j = (i + 1) % n;
      const yi = ys[i];
      const yj = ys[j];
      if (yi > y !== yj > y && x < ((xs[j] - xs[i]) * (y - yi)) / (yj - yi) + xs[i]) inside = !inside;
    }
    return inside;
  }
}

interface WaterArea {
  outer: Ring;
  holes: Ring[];
}

interface Seg {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  len: number;
  /** Unit direction a→b. */
  dx: number;
  dy: number;
  /** Unit normal toward the water, or 0,0 for a two-sided line (pier, breakwater). */
  nx: number;
  ny: number;
  /** Blocks hulls: a quay edge (land on one side) or a stroked line. */
  quay: boolean;
  /** Half the stroke width for lines; 0 for polygon edges. */
  half: number;
}

const key = (cx: number, cy: number): number => cx * 100003 + cy;

/** Spatial index of the drawn shoreline. Build once per scene. */
export class ShoreIndex {
  private readonly land: Ring[] = [];
  private readonly water: WaterArea[] = [];
  private readonly solid: Ring[] = [];
  private readonly segs: Seg[] = [];
  private readonly segGrid = new Map<number, number[]>();
  private readonly landGrid = new Map<number, number[]>();
  private readonly waterGrid = new Map<number, number[]>();
  private readonly solidGrid = new Map<number, number[]>();
  private stamp = 0;
  private readonly seen: Uint32Array;

  constructor(src: ShoreSource) {
    const ring = (pts: readonly Pt[]): Ring | null => (pts.length >= 3 ? new Ring(pts) : null);
    for (const p of src.land) {
      const r = ring(p);
      if (r) this.land.push(r);
    }
    for (const w of src.water) {
      const r = ring(w.pts);
      if (!r) continue;
      this.water.push({ outer: r, holes: (w.holes ?? []).map(ring).filter((h): h is Ring => h !== null) });
    }
    for (const p of src.solid) {
      const r = ring(p);
      if (r) this.solid.push(r);
    }
    this.indexRings(this.land, this.landGrid);
    this.indexRings(
      this.water.map((w) => w.outer),
      this.waterGrid
    );
    this.indexRings(this.solid, this.solidGrid);

    const addEdges = (pts: readonly Pt[], closed: boolean): void => {
      const n = pts.length;
      const last = closed ? n : n - 1;
      for (let i = 0; i < last; i++) this.addPolygonEdge(pts[i], pts[(i + 1) % n]);
    };
    for (const p of src.land) addEdges(p, true);
    for (const w of src.water) {
      addEdges(w.pts, true);
      for (const h of w.holes ?? []) addEdges(h, true);
    }
    for (const p of src.solid) addEdges(p, true);
    for (const l of src.lines) {
      for (let i = 0; i + 1 < l.pts.length; i++) this.addLine(l.pts[i], l.pts[i + 1], l.halfWidth);
    }
    this.seen = new Uint32Array(this.segs.length);
  }

  private indexRings(rings: readonly Ring[], grid: Map<number, number[]>): void {
    rings.forEach((r, idx) => {
      const x0 = Math.floor(r.minX / RING_CELL);
      const x1 = Math.floor(r.maxX / RING_CELL);
      const y0 = Math.floor(r.minY / RING_CELL);
      const y1 = Math.floor(r.maxY / RING_CELL);
      for (let cx = x0; cx <= x1; cx++) {
        for (let cy = y0; cy <= y1; cy++) {
          const k = key(cx, cy);
          let list = grid.get(k);
          if (!list) grid.set(k, (list = []));
          list.push(idx);
        }
      }
    });
  }

  /** Solid ground as drawn: closed piers and breakwaters, or land not cut back to water. */
  isLand(x: number, y: number): boolean {
    const k = key(Math.floor(x / RING_CELL), Math.floor(y / RING_CELL));
    for (const i of this.solidGrid.get(k) ?? []) if (this.solid[i].contains(x, y)) return true;
    for (const i of this.waterGrid.get(k) ?? []) {
      const w = this.water[i];
      if (w.outer.contains(x, y) && !w.holes.some((h) => h.contains(x, y))) return false;
    }
    for (const i of this.landGrid.get(k) ?? []) if (this.land[i].contains(x, y)) return true;
    return false;
  }

  private addPolygonEdge(a: Pt, b: Pt): void {
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const len = Math.hypot(ex, ey);
    if (len < 0.5) return;
    const dx = ex / len;
    const dy = ey / len;
    // Which side is water? Probe close in (thin piers) and further out.
    const mx = (a[0] + b[0]) / 2;
    const my = (a[1] + b[1]) / 2;
    const px = dy;
    const py = -dx;
    let nx = 0;
    let ny = 0;
    for (const d of [0.4, 1.2, 3, 8]) {
      const l1 = this.isLand(mx + px * d, my + py * d);
      const l2 = this.isLand(mx - px * d, my - py * d);
      if (l1 !== l2) {
        nx = l1 ? -px : px;
        ny = l1 ? -py : py;
        break;
      }
    }
    if (nx === 0 && ny === 0) return; // seam inside water or inside land: not a wall
    this.pushSeg({ ax: a[0], ay: a[1], bx: b[0], by: b[1], len, dx, dy, nx, ny, quay: true, half: 0 });
  }

  private addLine(a: Pt, b: Pt, half: number): void {
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const len = Math.hypot(ex, ey);
    if (len < 0.5) return;
    this.pushSeg({ ax: a[0], ay: a[1], bx: b[0], by: b[1], len, dx: ex / len, dy: ey / len, nx: 0, ny: 0, quay: true, half });
  }

  private pushSeg(s: Seg): void {
    const idx = this.segs.length;
    this.segs.push(s);
    const cells = new Set<number>();
    const steps = Math.max(1, Math.ceil(s.len / (CELL / 2)));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      cells.add(key(Math.floor((s.ax + (s.bx - s.ax) * t) / CELL), Math.floor((s.ay + (s.by - s.ay) * t) / CELL)));
    }
    for (const k of cells) {
      let list = this.segGrid.get(k);
      if (!list) this.segGrid.set(k, (list = []));
      list.push(idx);
    }
  }

  /** Segment indices whose cells touch the box (each once). */
  private segsNear(x0: number, y0: number, x1: number, y1: number, out: number[]): number[] {
    out.length = 0;
    this.stamp = (this.stamp + 1) >>> 0;
    if (this.stamp === 0) {
      this.seen.fill(0);
      this.stamp = 1;
    }
    const cx0 = Math.floor(x0 / CELL) - 1;
    const cx1 = Math.floor(x1 / CELL) + 1;
    const cy0 = Math.floor(y0 / CELL) - 1;
    const cy1 = Math.floor(y1 / CELL) + 1;
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cy = cy0; cy <= cy1; cy++) {
        const list = this.segGrid.get(key(cx, cy));
        if (!list) continue;
        for (const i of list) {
          if (this.seen[i] === this.stamp) continue;
          this.seen[i] = this.stamp;
          out.push(i);
        }
      }
    }
    return out;
  }

  private readonly scratch: number[] = [];

  /** True when the hull rectangle touches drawn land, a pier or a breakwater. */
  hullHitsLand(o: Obb): boolean {
    const ex = Math.abs(o.ux) * o.hl + Math.abs(o.uy) * o.hb + 10;
    const ey = Math.abs(o.uy) * o.hl + Math.abs(o.ux) * o.hb + 10;
    for (const i of this.segsNear(o.cx - ex, o.cy - ey, o.cx + ex, o.cy + ey, this.scratch)) {
      const s = this.segs[i];
      if (segmentHitsObb(s.ax, s.ay, s.bx, s.by, o, s.half)) return true;
    }
    // No wall crosses the hull. The centre alone decides nothing: a hull nose-in against a quay, or
    // lying along a narrow channel, can keep its centre on water while a corner is over a roof. The
    // 2026-12-11 Hamburg review measured exactly that at the WS35 pier - a hull pushed into a long
    // warehouse roof, with the water there only a pixel or two wide between the sheds.
    if (this.isLand(o.cx, o.cy)) return true;
    // The beam direction is the bow vector turned 90 degrees.
    const bx = -o.uy;
    const by = o.ux;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        if (this.isLand(o.cx + o.ux * o.hl * sx + bx * o.hb * sy, o.cy + o.uy * o.hl * sx + by * o.hb * sy)) return true;
      }
    }
    // And the four edge midpoints, so a long hull cannot straddle a shed that no corner touches.
    for (const [fx, fy] of [
      [o.ux, o.uy],
      [-o.ux, -o.uy],
      [bx, by],
      [-bx, -by],
    ] as const) {
      const ax = Math.abs(fx) * o.hl + Math.abs(fy) * o.hb;
      const ay = Math.abs(fy) * o.hl + Math.abs(fx) * o.hb;
      if (this.isLand(o.cx + fx * (fx === o.ux || fx === -o.ux ? o.hl : o.hb), o.cy + fy * (fy === o.uy || fy === -o.uy ? o.hl : o.hb))) return true;
      void ax;
      void ay;
    }
    return false;
  }

  /**
   * Quay walls near a point, best first: the wall direction (smoothed over the hull length)
   * and the water-side normal. Two-sided lines (piers) take the side the ship is on.
   */
  quaysNear(x: number, y: number, reach: number, hullHalf: number): QuayFit[] {
    // From a point inside the land every wall faces away; any of them may be the berth.
    const inland = this.isLand(x, y);
    const fits: Array<QuayFit & { score: number }> = [];
    const near = this.segsNear(x - reach, y - reach, x + reach, y + reach, []);
    for (const i of near) {
      const s = this.segs[i];
      const t = Math.max(0, Math.min(s.len, (x - s.ax) * s.dx + (y - s.ay) * s.dy));
      const fx = s.ax + s.dx * t;
      const fy = s.ay + s.dy * t;
      const d = Math.hypot(x - fx, y - fy) - s.half;
      if (d > reach) continue;
      let nx = s.nx;
      let ny = s.ny;
      if (nx === 0 && ny === 0) {
        nx = -s.dy;
        ny = s.dx;
        if ((x - fx) * nx + (y - fy) * ny < 0) {
          nx = -nx;
          ny = -ny;
        }
      } else if (!inland && (x - fx) * nx + (y - fy) * ny < -Math.max(12, hullHalf)) {
        continue; // the ship is well behind this wall: it belongs to another basin
      }
      fits.push({ seg: i, fx, fy, dx: s.dx, dy: s.dy, nx, ny, half: s.half, dist: d, score: d - 0.25 * Math.min(s.len, 2 * hullHalf) });
    }
    fits.sort((a, b) => a.score - b.score || a.seg - b.seg);
    const out: QuayFit[] = [];
    for (const f of fits) {
      if (out.some((o) => Math.abs(o.dx * f.dx + o.dy * f.dy) > 0.95 && Math.abs((f.fx - o.fx) * o.nx + (f.fy - o.fy) * o.ny) < 8)) continue;
      out.push(this.smooth(f, hullHalf));
      if (out.length >= 5) break;
    }
    return out;
  }

  /** Average the wall direction over nearly collinear neighbours within a hull length. */
  private smooth(f: QuayFit, hullHalf: number): QuayFit {
    let sx = 0;
    let sy = 0;
    const r = hullHalf + 10;
    for (const i of this.segsNear(f.fx - r, f.fy - r, f.fx + r, f.fy + r, this.scratch)) {
      const s = this.segs[i];
      const dot = s.dx * f.dx + s.dy * f.dy;
      if (Math.abs(dot) < 0.94) continue;
      const mx = (s.ax + s.bx) / 2 - f.fx;
      const my = (s.ay + s.by) / 2 - f.fy;
      if (Math.abs(mx * f.nx + my * f.ny) > 15) continue;
      if (Math.abs(mx * f.dx + my * f.dy) > r + s.len / 2) continue;
      const k = dot >= 0 ? 1 : -1;
      sx += s.dx * k * s.len;
      sy += s.dy * k * s.len;
    }
    const l = Math.hypot(sx, sy);
    if (l < 1e-6) return f;
    const dx = sx / l;
    const dy = sy / l;
    // Keep the normal pointing at the water.
    let nx = -dy;
    let ny = dx;
    if (nx * f.nx + ny * f.ny < 0) {
      nx = -nx;
      ny = -ny;
    }
    return { ...f, dx, dy, nx, ny };
  }

  /** Clear water straight out from a wall point along its normal (m), up to `max`. */
  clearWidth(x: number, y: number, nx: number, ny: number, max: number): number {
    for (let d = 2; d <= max; d += 2) if (this.isLand(x + nx * d, y + ny * d)) return d;
    return Infinity;
  }
}

export interface QuayFit {
  seg: number;
  /** Foot of the perpendicular on the wall. */
  fx: number;
  fy: number;
  /** Wall direction and water-side normal (unit). */
  dx: number;
  dy: number;
  nx: number;
  ny: number;
  half: number;
  dist: number;
}

/** Liang–Barsky: does segment a→b (thickened by `pad`) touch the box? */
export function segmentHitsObb(ax: number, ay: number, bx: number, by: number, o: Obb, pad = 0): boolean {
  const vx = o.uy * -1;
  const vy = o.ux;
  const lax = (ax - o.cx) * o.ux + (ay - o.cy) * o.uy;
  const lay = (ax - o.cx) * vx + (ay - o.cy) * vy;
  const lbx = (bx - o.cx) * o.ux + (by - o.cy) * o.uy;
  const lby = (bx - o.cx) * vx + (by - o.cy) * vy;
  const hx = o.hl + pad;
  const hy = o.hb + pad;
  const dx = lbx - lax;
  const dy = lby - lay;
  let t0 = 0;
  let t1 = 1;
  const clip = (p: number, q: number): boolean => {
    if (p === 0) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };
  return (
    clip(-dx, lax + hx) && clip(dx, hx - lax) && clip(-dy, lay + hy) && clip(dy, hy - lay) && t0 <= t1
  );
}

/** Separating-axis test for two boxes, each grown by `pad`. */
export function obbsOverlap(a: Obb, b: Obb, pad = 0): boolean {
  const axes: Pt[] = [
    [a.ux, a.uy],
    [-a.uy, a.ux],
    [b.ux, b.uy],
    [-b.uy, b.ux],
  ];
  const dx = b.cx - a.cx;
  const dy = b.cy - a.cy;
  for (const [x, y] of axes) {
    const ra = (a.hl + pad) * Math.abs(a.ux * x + a.uy * y) + (a.hb + pad) * Math.abs(-a.uy * x + a.ux * y);
    const rb = (b.hl + pad) * Math.abs(b.ux * x + b.uy * y) + (b.hb + pad) * Math.abs(-b.uy * x + b.ux * y);
    if (Math.abs(dx * x + dy * y) > ra + rb) return false;
  }
  return true;
}

export function hullObb(x: number, y: number, headingDeg: number, length: number, beam: number): Obb {
  const r = (headingDeg * Math.PI) / 180;
  return { cx: x, cy: y, ux: Math.sin(r), uy: -Math.cos(r), hl: length / 2, hb: beam / 2 };
}

const headingOf = (ux: number, uy: number): number => ((Math.atan2(ux, -uy) * 180) / Math.PI + 360) % 360;

/** Rings of offsets around a point, nearest first, in a fixed order. */
function* ringOffsets(maxR: number): Generator<Pt> {
  yield [0, 0];
  for (let r = 3; r <= maxR; r += r < 30 ? 3 : r < 90 ? 6 : r < 240 ? 12 : 24) {
    // Points about 6 m apart close in; further out the spacing grows with the radius.
    const n = Math.max(12, Math.round((2 * Math.PI * r) / Math.max(6, r * 0.08)));
    for (let k = 0; k < n; k++) {
      const a = (2 * Math.PI * k) / n;
      yield [Math.cos(a) * r, Math.sin(a) * r];
    }
  }
}

/** Clear water kept between two hulls (m): mooring lines and fenders between neighbours. */
export const SHIP_GAP = 15;

/** Hull grown by a safety margin: positions must stay clear of the wall by at least this much. */
const MARGIN = 1;

function grown(o: Obb): Obb {
  return { ...o, hl: o.hl + MARGIN, hb: o.hb + MARGIN };
}

/**
 * Nearest clear spot for a hull that keeps its heading. Returns null when nothing within
 * `maxR` is clear.
 */
export function nudgeOffLand(
  shore: ShoreIndex,
  ship: { x: number; y: number; heading: number; length: number; beam: number },
  maxR: number,
  others: readonly Obb[] = []
): Pt | null {
  const base = hullObb(ship.x, ship.y, ship.heading, ship.length, ship.beam);
  for (const [dx, dy] of ringOffsets(maxR)) {
    const o = grown({ ...base, cx: base.cx + dx, cy: base.cy + dy });
    if (shore.hullHitsLand(o)) continue;
    if (others.some((b) => obbsOverlap(o, b, SHIP_GAP / 2))) continue;
    return [dx, dy];
  }
  return null;
}

/**
 * Lay a stopped ship along one quay wall. Tries centred-in-chamber first for narrow basins,
 * then the wall berth slid along the quay and stepped off it, cheapest move first.
 */
/** Ships this long or longer carry an aft deckhouse that quay cranes keep clear of. */
export const DECKHOUSE_MIN_LEN = 120;
/** Largest slide along the quay to get the superstructure out from under a crane (m). */
const CRANE_SLIDE_M = 90;
/** Half width of a quay crane's working lane along the quay: portal legs and boom (m). */
const CRANE_HALF_LANE_M = 14;

/**
 * Superstructure of the baked ship models (tools/models/ships.py), as stretches of the hull axis in
 * half-length fractions (+1 bow, -1 stern). A container ship of 230 m or more uses
 * ship-container-large: accommodation island and bridge forward (0.37-0.47) and the engine casing with
 * the funnel aft (-0.67 to -0.58). Shorter ships carry one aft house (feeder, bulk, general cargo:
 * -0.86 to -0.67; the flat fallback sprite draws it at -0.86 to -0.52).
 */
export function superstructureZones(length: number): readonly [number, number][] {
  return length >= 230
    ? [
        [0.37, 0.47],
        [-0.68, -0.57],
      ]
    : [[-0.86, -0.52]];
}

/**
 * True when a quay crane's lane along the quay (a crane within 120 m of the hull axis, across the
 * quay) overlaps the ship's deckhouse or engine casing: cranes work over the cargo bays only.
 */
export function deckhouseUnderCrane(
  cx: number,
  cy: number,
  ux: number,
  uy: number,
  hl: number,
  cranes: readonly Pt[]
): boolean {
  const zones = superstructureZones(hl * 2);
  for (const [x, y] of cranes) {
    const along = (x - cx) * ux + (y - cy) * uy;
    const across = Math.abs(-(x - cx) * uy + (y - cy) * ux);
    if (across >= 120) continue;
    for (const [lo, hi] of zones) {
      if (along > lo * hl - CRANE_HALF_LANE_M && along < hi * hl + CRANE_HALF_LANE_M) return true;
    }
  }
  return false;
}

function berthAlong(
  shore: ShoreIndex,
  ship: ShipInput,
  q: QuayFit,
  others: readonly Obb[],
  maxSlide = Infinity,
  minSqueeze = 0.85,
  cranes?: readonly Pt[]
): ShipPose | null {
  const hl = ship.length / 2;
  const hb = ship.beam / 2;
  const r = (ship.heading * Math.PI) / 180;
  const hx = Math.sin(r);
  const hy = -Math.cos(r);
  const sign = hx * q.dx + hy * q.dy >= 0 ? 1 : -1;
  const ux = q.dx * sign;
  const uy = q.dy * sign;
  // Start from the foot of the perpendicular: the ship's own place along the quay.
  const ox = q.fx;
  const oy = q.fy;
  const wall = q.half + hb + FENDER_M + MARGIN;
  const offs: number[] = [];
  const width = shore.clearWidth(ox + q.nx * q.half, oy + q.ny * q.half, q.nx, q.ny, 2 * hb + 2 * FENDER_M + 60);
  // Lock chamber or narrow slip: on the axis. A Panamax fills a 33.5 m chamber to within a
  // metre, so a hull wider than the mapped chamber is drawn at the chamber's width.
  let fitHb = hb;
  if (Number.isFinite(width) && width < 2 * hb + 2 * FENDER_M + 40) {
    if (width < 2 * hb + 2 * MARGIN + 1) fitHb = Math.max(1, width / 2 - MARGIN - 0.75);
    if (fitHb >= hb * minSqueeze) offs.push(q.half + width / 2);
    else fitHb = hb;
  }
  for (const extra of [0, 3, 8, 15, 25, 40, 60]) offs.push(wall + extra);
  const step = Math.max(6, ship.length / 10);
  const slides: number[] = [0];
  for (let s = step; s <= Math.min(maxSlide, ship.length + 40); s += step) slides.push(s, -s);
  const cands: Array<{ off: number; slide: number; cost: number }> = [];
  offs.forEach((off, i) => {
    for (const slide of slides) cands.push({ off, slide, cost: Math.abs(slide) + 1.2 * Math.abs(off - offs[0]) + i * 0.01 });
  });
  cands.sort((a, b) => a.cost - b.cost || a.off - b.off || a.slide - b.slide);
  const centred = offs.length > 7 ? offs[0] : NaN;
  // Quay cranes work over the cargo bays, never over the bridge: a laden ship lies with its
  // deckhouse between two cranes. First look for such a spot within a short slide, then fall
  // back to the nearest clear spot.
  if (cranes && cranes.length > 0 && ship.length >= DECKHOUSE_MIN_LEN) {
    for (const c of cands) {
      if (Math.abs(c.slide) > CRANE_SLIDE_M || c.off !== offs[0]) continue;
      const cx = ox + q.nx * c.off + q.dx * c.slide;
      const cy = oy + q.ny * c.off + q.dy * c.slide;
      if (deckhouseUnderCrane(cx, cy, ux, uy, hl, cranes)) continue;
      const half = c.off === centred ? fitHb : hb;
      const o: Obb = { cx, cy, ux, uy, hl: hl + MARGIN, hb: half + MARGIN };
      if (shore.hullHitsLand(o)) continue;
      if (others.some((b) => obbsOverlap(o, b, SHIP_GAP / 2))) continue;
      const pose: ShipPose = { x: cx, y: cy, heading: headingOf(ux, uy), how: "berthed" };
      if (half < hb) pose.beam = half * 2;
      return pose;
    }
  }
  for (const c of cands) {
    const cx = ox + q.nx * c.off + q.dx * c.slide;
    const cy = oy + q.ny * c.off + q.dy * c.slide;
    const half = c.off === centred ? fitHb : hb;
    const o: Obb = { cx, cy, ux, uy, hl: hl + MARGIN, hb: half + MARGIN };
    if (shore.hullHitsLand(o)) continue;
    if (others.some((b) => obbsOverlap(o, b, SHIP_GAP / 2))) continue;
    const pose: ShipPose = { x: cx, y: cy, heading: headingOf(ux, uy), how: "berthed" };
    if (half < hb) pose.beam = half * 2;
    return pose;
  }
  return null;
}

export interface SolveOptions {
  /** How far a stopped ship may be from a quay wall and still be laid alongside it (m beyond its half beam). */
  berthReach?: number;
  /** Largest shift allowed to get a hull off land (m). */
  maxNudge?: number;
  /** Quay crane positions: a berthed ship slides up to 60 m so no crane stands over its deckhouse. */
  cranes?: readonly Pt[];
}

/**
 * Poses for every ship. Stopped ships are solved as one group (largest first, then id) so the
 * answer does not depend on input order; moving ships only step off land.
 */
export function solveShipPoses(shore: ShoreIndex, ships: readonly ShipInput[], opts: SolveOptions = {}): Map<string, ShipPose> {
  const reach = opts.berthReach ?? 80;
  const cranes = opts.cranes;
  const maxNudge = opts.maxNudge ?? 220;
  const out = new Map<string, ShipPose>();
  const stopped = ships
    .filter(isStopped)
    .sort((a, b) => b.length - a.length || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const placed: Obb[] = [];
  for (const s of stopped) {
    const pose = solveStopped(shore, s, placed, reach, maxNudge, cranes);
    out.set(s.id, pose);
    placed.push(hullObb(pose.x, pose.y, pose.heading, s.length, pose.beam ?? s.beam));
  }
  const moving = ships.filter((s) => !isStopped(s));
  for (const s of moving) out.set(s.id, solveMoving(shore, s, maxNudge));
  separateMoving(shore, moving, out, placed);
  return out;
}

function solveStopped(
  shore: ShoreIndex,
  s: ShipInput,
  placed: readonly Obb[],
  reach: number,
  maxNudge: number,
  cranes?: readonly Pt[]
): ShipPose {
  const anchored = s.navStatus === 1;
  if (!anchored) {
    // Nearest wall first; look further out when the reported position is inside the land or
    // the hull already crosses it (AIS antennas sit up to half a hull from the centre), or
    // when the ship reports itself moored.
    const hull = hullObb(s.x, s.y, s.heading, s.length, s.beam);
    const far = s.navStatus === 5 || shore.hullHitsLand(hull);
    const reaches = far ? [s.beam / 2 + reach, s.length / 2 + 60, Math.max(300, s.length / 2 + 120)] : [s.beam / 2 + reach];
    // A position deep inside a terminal is a bad fix: the nearest wall is the best guess.
    if (shore.isLand(s.x, s.y)) reaches.push(700);
    const tried = new Set<number>();
    for (const r of reaches) {
      for (const q of shore.quaysNear(s.x, s.y, r, s.length / 2)) {
        if (tried.has(q.seg)) continue;
        tried.add(q.seg);
        const pose = berthAlong(shore, s, q, placed, Infinity, 0.85, cranes);
        if (pose) return pose;
      }
    }
  }
  // No wall to lie along: the nearest clear water (further out from inside the land); failing
  // that, the same channel search as a moving ship (lock chambers narrower than the hull).
  const free = solveFree(shore, s, shore.isLand(s.x, s.y) ? Math.max(maxNudge, 450) : maxNudge, placed);
  if (free.how !== "kept" || !shore.hullHitsLand(hullObb(s.x, s.y, s.heading, s.length, s.beam))) return free;
  return solveMoving(shore, s, maxNudge, placed);
}

function solveFree(shore: ShoreIndex, s: ShipInput, maxNudge: number, others: readonly Obb[]): ShipPose {
  const d = nudgeOffLand(shore, s, maxNudge, others);
  if (d) {
    return d[0] === 0 && d[1] === 0
      ? { x: s.x, y: s.y, heading: s.heading, how: "kept" }
      : { x: s.x + d[0], y: s.y + d[1], heading: s.heading, how: "moved" };
  }
  return { x: s.x, y: s.y, heading: s.heading, how: "kept" };
}

/**
 * A moving ship keeps its AIS heading and steps only as far as the nearest clear water. When
 * no clear spot with that heading is near (a lock chamber, a canal reach, a track that cuts a
 * corner of the map), it follows the nearest channel wall instead, squeezed into a mapped lock
 * chamber narrower than the ship if need be; a position deep inside the land goes to the
 * nearest water that fits the hull.
 */
export function solveMoving(shore: ShoreIndex, s: ShipInput, maxNudge = 220, others: readonly Obb[] = []): ShipPose {
  const d = nudgeOffLand(shore, s, maxNudge, others);
  if (d) {
    return d[0] === 0 && d[1] === 0
      ? { x: s.x, y: s.y, heading: s.heading, how: "kept" }
      : { x: s.x + d[0], y: s.y + d[1], heading: s.heading, how: "moved" };
  }
  for (const q of shore.quaysNear(s.x, s.y, s.beam / 2 + 120, s.length / 2)) {
    const pose = berthAlong(shore, s, q, others, 80, 0.6);
    if (pose) return { ...pose, how: "moved" };
  }
  const far = Math.min(MAX_FAR_NUDGE, Math.max(450, s.length + 100));
  const f = nudgeOffLand(shore, s, far, others);
  if (f) return { x: s.x + f[0], y: s.y + f[1], heading: s.heading, how: "moved" };
  // Turn the hull along the nearest channel walls, then find the nearest water that fits it.
  const r = (s.heading * Math.PI) / 180;
  for (const q of shore.quaysNear(s.x, s.y, far, s.length / 2)) {
    const pose = berthAlong(shore, s, q, others, 120, 0.6);
    if (pose) return { ...pose, how: "moved" };
    const sign = Math.sin(r) * q.dx - Math.cos(r) * q.dy >= 0 ? 1 : -1;
    const heading = headingOf(q.dx * sign, q.dy * sign);
    const g = nudgeOffLand(shore, { ...s, heading }, far, others);
    if (g) return { x: s.x + g[0], y: s.y + g[1], heading, how: "moved" };
  }
  // In a mapped channel narrower than the hull (a lock drawn with its walls): along the axis,
  // drawn at the channel's width rather than across its walls.
  for (const q of shore.quaysNear(s.x, s.y, s.beam / 2 + 200, s.length / 2)) {
    const pose = berthAlong(shore, s, q, others, 200, 0.3);
    if (pose) return { ...pose, how: "moved" };
  }
  return { x: s.x, y: s.y, heading: s.heading, how: "kept" };
}

/** Furthest a ship is moved to get its hull off land (m). */
export const MAX_FAR_NUDGE = 700;

/**
 * Moving ships that touch each other (or a berthed ship): the smaller one steps aside to the
 * nearest spot clear of land and of every hull already placed. Larger ships keep their place.
 */
export function separateMoving(
  shore: ShoreIndex,
  ships: readonly ShipInput[],
  poses: Map<string, ShipPose>,
  fixed: readonly Obb[]
): void {
  const order = [...ships].sort((a, b) => b.length - a.length || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const placed: Obb[] = [...fixed];
  for (const s of order) {
    const p = poses.get(s.id);
    if (!p) continue;
    const o = hullObb(p.x, p.y, p.heading, s.length, p.beam ?? s.beam);
    if (placed.some((b) => obbsOverlap(o, b, SHIP_GAP / 2))) {
      const d = nudgeOffLand(shore, { x: p.x, y: p.y, heading: p.heading, length: s.length, beam: p.beam ?? s.beam }, 160, placed);
      if (d) {
        const moved: ShipPose = { ...p, x: p.x + d[0], y: p.y + d[1], how: "moved" };
        poses.set(s.id, moved);
        placed.push(hullObb(moved.x, moved.y, moved.heading, s.length, moved.beam ?? s.beam));
        continue;
      }
    }
    placed.push(o);
  }
}

/** Smallest on-screen hull length (px): small craft are drawn up to this size when there is room. */
export const MIN_SHIP_PX = 10;

/**
 * How much each hull may be enlarged on screen (scale >= 1 on length and beam about its centre).
 *
 * Far out a 15 m launch is 3 px long, so small craft are drawn up to `minLenM` metres
 * (MIN_SHIP_PX / zoom). An enlarged hull must stay clear of the drawn land and of every other
 * hull as drawn; where a marina pontoon or a ferry pier leaves no room, the boat is drawn closer
 * to its real size instead of spilling onto the quay or over its neighbours. Larger ships choose
 * first; ties by id, so the answer does not depend on input order.
 */
export function drawScaleLimits(
  shore: ShoreIndex,
  ships: readonly { id: string; x: number; y: number; heading: number; length: number; beam: number }[],
  minLenM: number
): Map<string, number> {
  const out = new Map<string, number>();
  const order = [...ships].sort((a, b) => b.length - a.length || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const own = new Map(order.map((s) => [s.id, hullObb(s.x, s.y, s.heading, s.length, s.beam)]));
  const drawn: Obb[] = [];
  const pending = new Set(order.map((s) => s.id));
  for (const s of order) {
    pending.delete(s.id);
    const base = own.get(s.id)!;
    const need = s.length > 0 ? minLenM / s.length : 1;
    if (need <= 1) {
      out.set(s.id, 1);
      drawn.push(base);
      continue;
    }
    // The hulls this one could touch once enlarged (drawn ones and the not yet placed ones).
    const reach = (s.length * need) / 2 + 80;
    const near = [
      ...drawn.filter((o) => Math.abs(o.cx - s.x) < reach + o.hl && Math.abs(o.cy - s.y) < reach + o.hl),
      ...[...pending]
        .map((id) => own.get(id)!)
        .filter((o) => Math.abs(o.cx - s.x) < reach + o.hl && Math.abs(o.cy - s.y) < reach + o.hl),
    ];
    let k = 1;
    for (let t = need; t > 1.02; t = t > 1.25 ? t / 1.18 : 1) {
      const o: Obb = { ...base, hl: base.hl * t, hb: base.hb * t };
      if (shore.hullHitsLand(o)) continue;
      // The same clear water as between true hulls (SHIP_GAP): a gap of a metre or two is under
      // a pixel far out and the boats read as one heap.
      if (near.some((b) => obbsOverlap(o, b, SHIP_GAP / 2))) continue;
      k = t;
      break;
    }
    out.set(s.id, k);
    drawn.push({ ...base, hl: base.hl * k, hb: base.hb * k });
  }
  return out;
}
