/**
 * Container yard generator for the harbour scenes.
 *
 * A yard part (an OSM terminal area, optionally cut by an imagery-checked box) is filled with a
 * lane grid of container blocks along the block bearing read from imagery. Every bay is checked
 * against a raster of the scene: it has to sit on land, inside every ring of the part, off
 * buildings, roads and railways, and behind the quay apron. The result is computed once per
 * scene load and is drawn into the static cache (never per frame).
 *
 * All coordinates are scene-local metres (x east, y south). Pure: no canvas, no DOM.
 */
import { hash01, type Pt } from "./geometry";

export type YardLayout = "rtg" | "asc" | "straddle" | "stacker";

export interface YardLayoutSpec {
  /** Container rows drawn across one block (top-face stripes). */
  rows: number;
  /** Width of the stacked part of a block (m). */
  stackW: number;
  /** Centre-to-centre spacing of neighbouring block lanes (m). */
  pitch: number;
  /** Stacked block length between cross aisles (m). */
  blockLen: number;
  /** Cross aisle between consecutive blocks of a lane (m). */
  aisle: number;
  /** Length of one drawn bay (m): the unit with its own height and colours. */
  bay: number;
  /**
   * Clear apron between the water and the first bay (m): STS gauge (30.5 m) plus backreach
   * (16-22 m) and the hatch-cover and lashing lane behind it.
   */
  apron: number;
  /** Lowest and highest stack tier. */
  tiers: [number, number];
  /** Mean share of a block's bays that hold containers (the empty bays sit at one block end). */
  fill: number;
  /** Shortest run of bays kept as a block. */
  minBays: number;
  /** Empty transfer zone at both ends of a block (automated stacking cranes), in metres. */
  endZone: number;
  /** Spacing of the yard high-mast lights along the aisles (m). */
  mastEvery: number;
}

/**
 * Layout defaults. Sources (see docs/fidelity/maritime-yards.md):
 * - RTG: 6 rows plus a truck lane under a 23.5 m gantry; Esri imagery reads of Busan New Port,
 *   Pasir Panjang, Kwai Tsing, Balboa (6 rows, 15-22 m stack, 10-25 m lanes, 150-330 m blocks).
 * - ASC: 9-10 rows, blocks at right angles to the quay with transfer zones at both ends;
 *   imagery of Altenwerder, Burchardkai, DGT and the west South Quay at Busan New Port
 *   (25-30 m blocks, 5-12 m gaps, 260-350 m long).
 * - Straddle carrier: single container rows about 4-5 m apart; imagery of Tollerort, Eurogate
 *   Hamburg and Pier 400 (35-45 rows per field, 120-260 m long, 1-3 high).
 * - Stacker: reach-stacker and top-handler fields (Eemhaven, Yusen), 2-4 rows, short blocks.
 */
/** Tile size of the "quay" bearing mode (m). */
const QUAY_TILE = 420;

export const YARD_LAYOUTS: Record<YardLayout, YardLayoutSpec> = {
  rtg: {
    rows: 6, stackW: 16, pitch: 34, blockLen: 240, aisle: 22, bay: 24.8, apron: 75,
    tiers: [2, 5], fill: 0.86, minBays: 3, endZone: 0, mastEvery: 110,
  },
  asc: {
    rows: 10, stackW: 25, pitch: 34, blockLen: 300, aisle: 40, bay: 24.8, apron: 85,
    tiers: [3, 5], fill: 0.9, minBays: 4, endZone: 22, mastEvery: 130,
  },
  straddle: {
    rows: 6, stackW: 26, pitch: 28, blockLen: 160, aisle: 22, bay: 24.8, apron: 65,
    tiers: [1, 3], fill: 0.88, minBays: 2, endZone: 0, mastEvery: 100,
  },
  stacker: {
    rows: 3, stackW: 8, pitch: 16, blockLen: 70, aisle: 14, bay: 12.4, apron: 30,
    tiers: [2, 6], fill: 0.8, minBays: 2, endZone: 0, mastEvery: 80,
  },
};

/** One weighted carrier colour of the box mix. */
export interface CarrierShare {
  hex: string;
  weight: number;
  /** Reefer (white) boxes: grouped into reefer blocks rather than spread. */
  reefer?: boolean;
}

export interface YardPartInput {
  key: string;
  /** Every ring must contain a bay (OSM terminal area and, where set, the imagery box). */
  rings: Pt[][];
  layout: YardLayout;
  /**
   * Compass bearing of the block long axis (deg, 0 = north, clockwise), or null to lay each tile
   * parallel to the nearest quay.
   */
  bearingDeg: number | null;
  /** Bearing for tiles with no quay nearby (null bearing only). */
  fallbackDeg?: number;
  /** Bearings read from imagery; a tile takes the one closest to its quay direction. */
  snapDeg?: number[];
  spec?: Partial<YardLayoutSpec>;
  mix: readonly CarrierShare[];
}

export interface YardEnv {
  /** Water polygons (outer ring and holes): water wins over land, holes stay land. */
  water: Array<{ ring: Pt[]; holes?: Pt[][] }>;
  /** Land polygons and closed pier outlines. */
  land: Pt[][];
  /** Building footprints. */
  buildings: Pt[][];
  /** Roads and railways with their half width (m) including clearance. */
  lines: Array<{ pts: Pt[]; half: number }>;
}

export interface YardBay {
  cx: number;
  cy: number;
  /** Unit vector along the block. */
  ux: number;
  uy: number;
  /** Bay length along u and stack width across (m). */
  len: number;
  wid: number;
  tiers: number;
  /** Colour of each container row across the bay. */
  rowColors: string[];
  block: number;
}

export interface YardBlock {
  ring: Pt[];
  cx: number;
  cy: number;
  area: number;
  tiers: number;
  color: string;
}

/** A yard gantry (RTG, ASC) or straddle carrier standing over a block. */
export interface YardGantry {
  x: number;
  y: number;
  /** Unit vector along the block (the machine travels this way). */
  ux: number;
  uy: number;
  /** Span across the block between the leg pairs, wheelbase along it, height (m). */
  span: number;
  base: number;
  h: number;
  /** How far the machine may travel along the block from this pose (m, negative then positive). */
  travel?: [number, number];
}

/** Machine sizes per layout: RTG 23.5 m span over 6 rows and a truck lane, about 18 m high
 *  (1-over-5); ASC 10-row span, about 24 m; straddle carrier one row, 14-15 m (1-over-3). */
const GANTRY: Record<YardLayout, { extra: number; base: number; h: number; per: number; max: number } | null> = {
  rtg: { extra: 7.5, base: 7, h: 18, per: 110, max: 3 },
  asc: { extra: 4, base: 10, h: 24, per: 140, max: 2 },
  straddle: { extra: 0, base: 6, h: 14.5, per: 70, max: 3 },
  stacker: null,
};

export interface YardResult {
  bays: YardBay[];
  blocks: YardBlock[];
  gantries: YardGantry[];
  masts: Pt[];
  /** Raster cells, candidate bays and the time spent (ms). */
  stats: { cells: number; candidates: number; kept: number; ms: number };
}

const CELL = 5;

/** Stable 32-bit seed from a string. */
function seedOf(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) % 100003;
}

class Grid {
  readonly nx: number;
  readonly ny: number;
  constructor(readonly x0: number, readonly y0: number, w: number, h: number) {
    this.nx = Math.max(1, Math.ceil(w / CELL));
    this.ny = Math.max(1, Math.ceil(h / CELL));
  }
  make(): Uint8Array {
    return new Uint8Array(this.nx * this.ny);
  }
  /** Mark cells whose centre lies inside the ring (even-odd), with a scanline per row. */
  fillRing(ring: readonly Pt[], out: Uint8Array, value: number, mode: "set" | "xor"): void {
    const n = ring.length;
    if (n < 3) return;
    const rows: number[][] = [];
    for (let i = 0; i < n; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % n];
      if (a[1] === b[1]) continue;
      const lo = Math.min(a[1], b[1]);
      const hi = Math.max(a[1], b[1]);
      const r0 = Math.max(0, Math.ceil((lo - this.y0) / CELL - 0.5));
      const r1 = Math.min(this.ny - 1, Math.floor((hi - this.y0) / CELL - 0.5));
      for (let r = r0; r <= r1; r++) {
        const y = this.y0 + (r + 0.5) * CELL;
        if (y < lo || y >= hi) continue;
        const x = a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]);
        (rows[r] ??= []).push(x);
      }
    }
    for (let r = 0; r < rows.length; r++) {
      const xs = rows[r];
      if (!xs || xs.length < 2) continue;
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const c0 = Math.max(0, Math.ceil((xs[k] - this.x0) / CELL - 0.5));
        const c1 = Math.min(this.nx - 1, Math.floor((xs[k + 1] - this.x0) / CELL - 0.5));
        const base = r * this.nx;
        for (let c = c0; c <= c1; c++) {
          if (mode === "set") out[base + c] = value;
          else out[base + c] ^= value;
        }
      }
    }
  }
  overlaps(ring: readonly Pt[], pad = 0): boolean {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of ring) {
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] < minY) minY = p[1];
      if (p[1] > maxY) maxY = p[1];
    }
    return !(
      maxX < this.x0 - pad ||
      minX > this.x0 + this.nx * CELL + pad ||
      maxY < this.y0 - pad ||
      minY > this.y0 + this.ny * CELL + pad
    );
  }
  at(mask: Uint8Array, x: number, y: number): number {
    const c = Math.floor((x - this.x0) / CELL);
    const r = Math.floor((y - this.y0) / CELL);
    if (c < 0 || r < 0 || c >= this.nx || r >= this.ny) return 0;
    return mask[r * this.nx + c];
  }
}

/** Two-pass chamfer distance (metres) from every cell to the nearest zero cell of `src`. */
function distanceTo(grid: Grid, isSource: (i: number) => boolean): Float32Array {
  const { nx, ny } = grid;
  const d = new Float32Array(nx * ny);
  const big = 1e9;
  for (let i = 0; i < d.length; i++) d[i] = isSource(i) ? 0 : big;
  const a = CELL;
  const b = CELL * Math.SQRT2;
  for (let r = 0; r < ny; r++) {
    for (let c = 0; c < nx; c++) {
      const i = r * nx + c;
      let v = d[i];
      if (c > 0) v = Math.min(v, d[i - 1] + a);
      if (r > 0) {
        v = Math.min(v, d[i - nx] + a);
        if (c > 0) v = Math.min(v, d[i - nx - 1] + b);
        if (c < nx - 1) v = Math.min(v, d[i - nx + 1] + b);
      }
      d[i] = v;
    }
  }
  for (let r = ny - 1; r >= 0; r--) {
    for (let c = nx - 1; c >= 0; c--) {
      const i = r * nx + c;
      let v = d[i];
      if (c < nx - 1) v = Math.min(v, d[i + 1] + a);
      if (r < ny - 1) {
        v = Math.min(v, d[i + nx] + a);
        if (c < nx - 1) v = Math.min(v, d[i + nx + 1] + b);
        if (c > 0) v = Math.min(v, d[i + nx - 1] + b);
      }
      d[i] = v;
    }
  }
  return d;
}

function pickColor(mix: readonly CarrierShare[], total: number, h: number, reeferBlock: boolean): string {
  if (reeferBlock) {
    const reefer = mix.find((m) => m.reefer);
    if (reefer && h < 0.82) return reefer.hex;
  }
  let t = h * total;
  for (const m of mix) {
    t -= m.weight;
    if (t <= 0) return m.hex;
  }
  return mix[mix.length - 1].hex;
}

export function generateYardPart(part: YardPartInput, env: YardEnv, nowMs: () => number = () => 0): YardResult {
  const t0 = nowMs();
  const spec: YardLayoutSpec = { ...YARD_LAYOUTS[part.layout], ...part.spec };
  const empty: YardResult = { bays: [], blocks: [], gantries: [], masts: [], stats: { cells: 0, candidates: 0, kept: 0, ms: 0 } };
  if (part.rings.length === 0 || part.mix.length === 0) return empty;

  // Raster over the tightest ring bounds, padded so the water next to the yard is seen.
  let minX = -Infinity;
  let minY = -Infinity;
  let maxX = Infinity;
  let maxY = Infinity;
  for (const ring of part.rings) {
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    for (const p of ring) {
      a = Math.min(a, p[0]);
      b = Math.min(b, p[1]);
      c = Math.max(c, p[0]);
      d = Math.max(d, p[1]);
    }
    minX = Math.max(minX, a);
    minY = Math.max(minY, b);
    maxX = Math.min(maxX, c);
    maxY = Math.min(maxY, d);
  }
  if (!(maxX > minX && maxY > minY)) return empty;
  const pad = spec.apron + 2 * CELL;
  const grid = new Grid(minX - pad, minY - pad, maxX - minX + 2 * pad, maxY - minY + 2 * pad);
  const cells = grid.nx * grid.ny;

  // Land: (land or pier) and not (water outside its holes), the same rule as HarborMapLayer.isLand.
  const land = grid.make();
  for (const ring of env.land) {
    if (!grid.overlaps(ring)) continue;
    const m = grid.make();
    grid.fillRing(ring, m, 1, "xor");
    for (let i = 0; i < cells; i++) if (m[i]) land[i] = 1;
  }
  for (const w of env.water) {
    if (!grid.overlaps(w.ring)) continue;
    const m = grid.make();
    grid.fillRing(w.ring, m, 1, "xor");
    for (const h of w.holes ?? []) grid.fillRing(h, m, 1, "xor");
    for (let i = 0; i < cells; i++) if (m[i]) land[i] = 0;
  }

  // Inside every ring of the part.
  const inside = grid.make();
  inside.fill(1);
  for (const ring of part.rings) {
    const m = grid.make();
    grid.fillRing(ring, m, 1, "xor");
    for (let i = 0; i < cells; i++) inside[i] &= m[i];
  }

  // Obstacles: buildings (one cell of clearance), roads and railways.
  const blocked = grid.make();
  for (const b of env.buildings) {
    if (!grid.overlaps(b, CELL)) continue;
    grid.fillRing(b, blocked, 1, "set");
  }
  {
    const grown = grid.make();
    for (let r = 0; r < grid.ny; r++) {
      for (let c = 0; c < grid.nx; c++) {
        if (!blocked[r * grid.nx + c]) continue;
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const rr = r + dr;
            const cc = c + dc;
            if (rr >= 0 && cc >= 0 && rr < grid.ny && cc < grid.nx) grown[rr * grid.nx + cc] = 1;
          }
        }
      }
    }
    blocked.set(grown);
  }
  for (const line of env.lines) {
    if (!grid.overlaps(line.pts, line.half + CELL)) continue;
    const reach = line.half + CELL * 0.71;
    for (let i = 0; i + 1 < line.pts.length; i++) {
      const a = line.pts[i];
      const b = line.pts[i + 1];
      const ex = b[0] - a[0];
      const ey = b[1] - a[1];
      const l2 = ex * ex + ey * ey || 1;
      const c0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - reach - grid.x0) / CELL));
      const c1 = Math.min(grid.nx - 1, Math.floor((Math.max(a[0], b[0]) + reach - grid.x0) / CELL));
      const r0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - reach - grid.y0) / CELL));
      const r1 = Math.min(grid.ny - 1, Math.floor((Math.max(a[1], b[1]) + reach - grid.y0) / CELL));
      for (let r = r0; r <= r1; r++) {
        const y = grid.y0 + (r + 0.5) * CELL;
        for (let c = c0; c <= c1; c++) {
          const x = grid.x0 + (c + 0.5) * CELL;
          const t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (y - a[1]) * ey) / l2));
          const dx = x - a[0] - ex * t;
          const dy = y - a[1] - ey * t;
          if (dx * dx + dy * dy <= reach * reach) blocked[r * grid.nx + c] = 1;
        }
      }
    }
  }

  // Distance to water, so the quay apron stays clear.
  const water = distanceTo(grid, (i) => land[i] === 0);
  const ok = grid.make();
  let okCount = 0;
  for (let i = 0; i < cells; i++) {
    if (land[i] && inside[i] && !blocked[i] && water[i] >= spec.apron) {
      ok[i] = 1;
      okCount++;
    }
  }
  if (okCount === 0) return { ...empty, stats: { ...empty.stats, cells } };

  const seed = seedOf(part.key);
  const total = part.mix.reduce((s, m) => s + m.weight, 0);
  const halfL = spec.bay / 2 - 0.4;
  const halfW = spec.stackW / 2;
  const bays: YardBay[] = [];
  const blocks: YardBlock[] = [];
  const gantries: YardGantry[] = [];
  const machine = GANTRY[part.layout];
  const mastCandidates: Pt[] = [];
  let candidates = 0;
  const period = spec.blockLen + spec.aisle;
  const baysPerBlock = Math.max(1, Math.floor(spec.blockLen / spec.bay));
  const endBays = spec.endZone > 0 ? Math.ceil(spec.endZone / spec.bay) : 0;

  /** Lay block lanes at one bearing over the valid cells (inside `tile` when given). */
  const lay = (bearingDeg: number, tile: [number, number, number, number] | null, tileId: number): void => {
    const br = (bearingDeg * Math.PI) / 180;
    const ux = Math.sin(br);
    const uy = -Math.cos(br);
    const vx = -uy;
    const vy = ux;
    const inTile = (x: number, y: number): boolean =>
      !tile || (x >= tile[0] && x < tile[2] && y >= tile[1] && y < tile[3]);
    let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity;
    for (let r = 0; r < grid.ny; r++) {
      for (let c = 0; c < grid.nx; c++) {
        if (!ok[r * grid.nx + c]) continue;
        const x = grid.x0 + (c + 0.5) * CELL;
        const y = grid.y0 + (r + 0.5) * CELL;
        if (!inTile(x, y)) continue;
        const u = x * ux + y * uy;
        const v = x * vx + y * vy;
        if (u < uMin) uMin = u;
        if (u > uMax) uMax = u;
        if (v < vMin) vMin = v;
        if (v > vMax) vMax = v;
      }
    }
    if (!(uMax > uMin)) return;
    const sampleOk = (cx: number, cy: number): boolean => {
      const nu = Math.max(2, Math.ceil((2 * halfL) / (CELL * 0.8)) + 1);
      const nv = Math.max(2, Math.ceil((2 * halfW) / (CELL * 0.8)) + 1);
      for (let i = 0; i < nu; i++) {
        const su = -halfL + (2 * halfL * i) / (nu - 1);
        for (let j = 0; j < nv; j++) {
          const sv = -halfW + (2 * halfW * j) / (nv - 1);
          const x = cx + ux * su + vx * sv;
          const y = cy + uy * su + vy * sv;
          if (!inTile(x, y) || !grid.at(ok, x, y)) return false;
        }
      }
      return true;
    };
    const lanes = Math.floor((vMax - vMin - spec.stackW) / spec.pitch) + 1;
    const segs = Math.floor((uMax - uMin) / period) + 1;
    const tseed = seed + tileId * 101;
    for (let k = 0; k < lanes; k++) {
      const v = vMin + halfW + k * spec.pitch;
      for (let j = 0; j < segs; j++) {
        const s = uMin + j * period;
        // Valid bays of this block segment, then runs of consecutive bays.
        const valid: boolean[] = [];
        for (let b = 0; b < baysPerBlock; b++) {
          const u = s + (b + 0.5) * spec.bay;
          candidates++;
          valid.push(sampleOk(u * ux + v * vx, u * uy + v * vy));
        }
        let b = 0;
        while (b < baysPerBlock) {
          if (!valid[b]) {
            b++;
            continue;
          }
          let e = b;
          while (e + 1 < baysPerBlock && valid[e + 1]) e++;
          const first = b + endBays;
          const last = e - endBays;
          b = e + 1;
          if (last - first + 1 < spec.minBays) continue;

          const blockId = blocks.length;
          const reeferBlock = hash01(tseed + k * 7.31, j * 3.17 + 11) < 0.07;
          const baseTier =
            spec.tiers[0] + Math.floor(hash01(tseed + j, k + 0.5) * (spec.tiers[1] - spec.tiers[0] + 1));
          let tierSum = 0;
          let stacked = 0;
          let sampleColor = "";
          // Blocks are stacked solid from one end; the empty slots of a block gather at the
          // other end, so a block reads as one stack and not as scattered boxes.
          const count = last - first + 1;
          // Share and filled end are per block column (j), so neighbouring lanes end together and
          // the cross aisles stay straight, as on the imagery.
          const share = Math.max(0, Math.min(1, spec.fill + (hash01(tseed + j * 1.7, 5) - 0.5) * 0.16));
          const keep = Math.max(Math.min(count, spec.minBays), Math.round(count * share));
          const fromStart = hash01(tseed + j * 4.1, 3) < 0.5;
          const qa = fromStart ? first : last - keep + 1;
          const qb = fromStart ? first + keep - 1 : last;
          for (let q = qa; q <= qb; q++) {
            const jitter = Math.floor(hash01(q * 2.1 + tseed, k * 3.7 + j) * 3) - 1;
            const tiers = Math.max(spec.tiers[0], Math.min(spec.tiers[1], baseTier + jitter));
            const u = s + (q + 0.5) * spec.bay;
            const rowColors: string[] = [];
            for (let row = 0; row < spec.rows; row++) {
              rowColors.push(
                pickColor(part.mix, total, hash01(tseed + q * 3.3 + row * 17.9, k * 9.1 + j * 2.3 + row), reeferBlock)
              );
            }
            bays.push({
              cx: u * ux + v * vx,
              cy: u * uy + v * vy,
              ux,
              uy,
              len: 2 * halfL,
              wid: spec.stackW,
              tiers,
              rowColors,
              block: blockId,
            });
            tierSum += tiers;
            stacked++;
            if (!sampleColor || stacked === 2) sampleColor = rowColors[Math.floor(spec.rows / 2)];
          }
          if (stacked === 0) continue;
          const u0 = s + first * spec.bay;
          const u1 = s + (last + 1) * spec.bay;
          const corner = (u: number, w: number): Pt => [u * ux + (v + w) * vx, u * uy + (v + w) * vy];
          const ring: Pt[] = [
            corner(u0 + 0.4, -halfW),
            corner(u1 - 0.4, -halfW),
            corner(u1 - 0.4, halfW),
            corner(u0 + 0.4, halfW),
          ];
          const cu = (u0 + u1) / 2;
          if (machine) {
            // Machines over the stacked part of the block, at stable positions.
            const su0 = s + qa * spec.bay;
            const su1 = s + (qb + 1) * spec.bay;
            const n = Math.max(1, Math.min(machine.max, Math.round((su1 - su0) / machine.per)));
            for (let g = 0; g < n; g++) {
              const t = (g + 0.25 + 0.5 * hash01(tseed + k * 2.3 + g, j * 1.3 + 7)) / n;
              const gu = su0 + (su1 - su0) * t;
              let gv = v;
              let span = spec.stackW + machine.extra;
              if (part.layout === "rtg") gv = v + machine.extra / 2; // truck lane on one side
              if (part.layout === "straddle") {
                const row = Math.floor(hash01(tseed + g * 5.1, k * 3.3 + j) * spec.rows);
                gv = v - halfW + ((row + 0.5) * spec.stackW) / spec.rows;
                span = spec.stackW / spec.rows + 1.2;
              }
              gantries.push({ x: gu * ux + gv * vx, y: gu * uy + gv * vy, ux, uy, span, base: machine.base, h: machine.h,
                travel: [Math.min(0, su0 + machine.base / 2 - gu), Math.max(0, su1 - machine.base / 2 - gu)] });
            }
          }
          blocks.push({
            ring,
            cx: cu * ux + v * vx,
            cy: cu * uy + v * vy,
            area: (u1 - u0) * spec.stackW,
            tiers: Math.round(tierSum / stacked),
            color: sampleColor,
          });
          // High masts stand in the lane gap beside the block, one at each block end.
          const gap = v + spec.pitch / 2;
          for (const u of [u0 - spec.aisle / 2, u1 + spec.aisle / 2]) {
            mastCandidates.push([u * ux + gap * vx, u * uy + gap * vy]);
          }
        }
      }
    }
  };

  if (part.bearingDeg !== null) {
    lay(part.bearingDeg, null, 0);
  } else {
    // "Quay" mode: square tiles, each laid parallel to the dominant quay direction near it. The
    // quay normal is the gradient of the distance-to-water field, averaged as a doubled angle
    // so opposite normals of a pier agree.
    const T = QUAY_TILE;
    const reach = T * 0.5 + 200;
    let tileId = 0;
    for (let ty = grid.y0; ty < grid.y0 + grid.ny * CELL; ty += T) {
      for (let tx = grid.x0; tx < grid.x0 + grid.nx * CELL; tx += T) {
        tileId++;
        const tile: [number, number, number, number] = [tx, ty, tx + T, ty + T];
        let any = false;
        for (let y = ty + CELL / 2; y < ty + T && !any; y += CELL * 2) {
          for (let x = tx + CELL / 2; x < tx + T; x += CELL * 2) {
            if (grid.at(ok, x, y)) {
              any = true;
              break;
            }
          }
        }
        if (!any) continue;
        const mx = tx + T / 2;
        const my = ty + T / 2;
        let sc = 0;
        let ss = 0;
        const c0 = Math.max(1, Math.floor((mx - reach - grid.x0) / CELL));
        const c1 = Math.min(grid.nx - 2, Math.floor((mx + reach - grid.x0) / CELL));
        const r0 = Math.max(1, Math.floor((my - reach - grid.y0) / CELL));
        const r1 = Math.min(grid.ny - 2, Math.floor((my + reach - grid.y0) / CELL));
        for (let r = r0; r <= r1; r += 2) {
          for (let c = c0; c <= c1; c += 2) {
            const i = r * grid.nx + c;
            const d = water[i];
            if (d <= 0 || d > spec.apron + 120) continue;
            const gx = water[i + 1] - water[i - 1];
            const gy = water[i + grid.nx] - water[i - grid.nx];
            const g = Math.hypot(gx, gy);
            if (g < 1e-3) continue;
            const ang = Math.atan2(gy, gx);
            const wgt = 1 / (1 + d / 40);
            sc += Math.cos(2 * ang) * wgt;
            ss += Math.sin(2 * ang) * wgt;
          }
        }
        let bearing = part.fallbackDeg ?? 0;
        if (Math.hypot(sc, ss) > 1e-6) {
          // Normal angle in world axes (x east, y south); the quay runs at right angles to it.
          const normal = Math.atan2(ss, sc) / 2;
          const qx = -Math.sin(normal);
          const qy = Math.cos(normal);
          bearing = ((Math.atan2(qx, -qy) * 180) / Math.PI + 360) % 180;
          if (part.snapDeg?.length) {
            const diff = (a: number) => {
              const d = Math.abs(((a - bearing) % 180 + 180) % 180);
              return Math.min(d, 180 - d);
            };
            bearing = part.snapDeg.reduce((best, a) => (diff(a) < diff(best) ? a : best), part.snapDeg[0]);
          }
        }
        lay(bearing, tile, tileId);
      }
    }
  }

  // Thin the masts to the lighting spacing (a fixed scan order keeps this deterministic).
  const masts: Pt[] = [];
  const spacing2 = spec.mastEvery * spec.mastEvery;
  for (const m of mastCandidates) {
    if (!grid.at(land, m[0], m[1])) continue;
    if (masts.some((q) => (q[0] - m[0]) ** 2 + (q[1] - m[1]) ** 2 < spacing2)) continue;
    masts.push(m);
  }

  return { bays, blocks, gantries, masts, stats: { cells, candidates, kept: bays.length, ms: nowMs() - t0 } };
}
