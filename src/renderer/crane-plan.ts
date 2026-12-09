import type { SurveyedCraneCode } from "../scenes/crane-survey";
import type { CraneLivery, SceneCranePolicy, StsSize } from "../scenes/crane-terminals";
import { pointInPolygon, type Pt } from "./diorama/geometry";

/**
 * Turns the scene's crane points into the cranes that are actually drawn: classifies each
 * OpenStreetMap crane (container quay crane, small harbour crane, heritage crane, or not a quay
 * crane at all), merges duplicates, and lines ship-to-shore cranes up on their quay rail.
 * Pure geometry in world metres; computed once per scene in the HarborMapLayer constructor.
 */

export type CraneKind = "sts" | "harbour" | "heritage";

/** Shape of the baked crane models (tools/models/cranes.py). Metres. */
export interface StsSpec {
  model: string;
  gauge: number;
  halfW: number;
  girderZ: number;
  apexZ: number;
  /** Boom reach beyond the waterside rail. */
  outreach: number;
  /** Girder length beyond the landside rail. */
  backreach: number;
}

export const CRANE_SPECS: Record<StsSize, StsSpec> = {
  large: { model: "crane-sts-large", gauge: 30.5, halfW: 9, girderZ: 50, apexZ: 80, outreach: 68, backreach: 22 },
  medium: { model: "crane-sts-medium", gauge: 30.5, halfW: 8.5, girderZ: 40, apexZ: 66, outreach: 52, backreach: 16 },
};

export const HARBOUR_CRANE = { model: "crane-harbour", portalZ: 9, jibZ: 20, reach: 25 } as const;
/** Heritage cranes reuse the harbour model, a little smaller. */
export const HERITAGE_SCALE = 0.8;

/** Merge radius: two cranes closer than this are one crane mapped twice (or a crane drawn into another). */
export const MERGE_RADIUS: Record<CraneKind, number> = { sts: 25, harbour: 12, heritage: 6 };

/**
 * Merge radius for quay cranes: two mapped points closer than this are one crane the map recorded
 * twice. Real quay cranes stand 26-34 m apart on their rail, so this is not a spacing rule for
 * real neighbours, only a duplicate rule.
 */
export const MIN_STS_SPACING = 25;

/**
 * A quay crane stands on the quay edge (its waterside rail 3-8 m inland, so its centre is about
 * gauge/2 + 5..+26 m from the edge). A mapped point further inland than that is not a quay crane,
 * or not where the quay is: snap it onto the nearest quay line when the move is at most
 * QUAY_SNAP_MAX, and do not draw it at all when it is further inland than that.
 */
export const QUAY_SNAP_MAX = 60;
/** Centre standoff from the quay edge after snapping: waterside legs ~6 m inland of the edge. */
export const quayStandoff = (gauge: number): number => gauge / 2 + 6;

/**
 * How much a crane keeps its own colour under port floodlighting at night. Quay cranes pass 0.8:
 * container terminals are lit all night, and at the old night shading (0.40 of the day colour) the
 * crane body disappeared into the water and the container yards behind it.
 */
export const CRANE_NIGHT_LIFT = 0.8;

/**
 * A mapped crane outline that is this wide across AND this long cannot be one crane: OSM in
 * Hamburg also records whole yard gantry rails and terminal areas as `man_made=crane`
 * (`crane:type=gantry_crane`, `crane:mobile=rail`): 250 x 331 m and 240 x 325 m for the yard rails
 * behind Burchardkai, 675 x 483 m for the terminal areas, 1204 x 856 m for a rail yard,
 * 146 x 1217 m for Tollerort's gantry area. An outline that is a crane row is excluded first
 * (see isCraneRow): the row test fires on elongation, this one on a broad shape near the quay.
 */
export const MAX_CRANE_WIDTH = 60;
export const MAX_CRANE_LENGTH = 200;

/** True when a mapped crane outline is far too big to be a single crane and is not a row. */
export function tooBigForOneCrane(width: number, length: number): boolean {
  if (isCraneRow(width, length)) return false;
  return width >= MAX_CRANE_WIDTH && length >= MAX_CRANE_LENGTH;
}

/**
 * A mapped outline along the quay is a crane row, not one crane: OSM maps the Burchardkai,
 * Altenwerder and Tollerort quay crane rows as one long thin `crane:type=gantry_crane` way each
 * (1013 x 23 m, 103 x 1445 m, 38 x 1447 m, 69 x 1445 m) and the map importer reduces each to one
 * point, so the row has to be spread back out along its long axis.
 *
 * A row is recognised by elongation, not by absolute size: `long / wide >= 8` with `long >= 120 m`
 * and `wide <= 100 m`. Elongation is what separates the quay rows from the broad shapes also
 * tagged as cranes: the yard rails behind Burchardkai are 63 x 376 m and 64 x 375 m (ratio 6),
 * Tollerort's gantry area is 146 x 1217 m (ratio 8 but 146 m across), and the terminal areas are
 * 675 x 483 m and 1204 x 856 m. A crane row way includes the boom reach, so up to about 100 m
 * across (a super-post-Panamax boom reaches 68 m past the rail).
 */
export const ROW_MIN_LENGTH = 120;
export const ROW_MAX_WIDTH = 100;
// 8 rejected the Burchardkai and Tollerort quay crane ROWS outright, and 31 cranes in the Hamburg
// scene were dropped as "not-one-crane" because of it. Measured from the scene's own crane survey,
// those rows are 62-85 m across and 375-377 m long: ratio 4.4-6.0. They are rows (the wide side is
// the boom reach, which the note above already allows up to ~100 m), just not very elongated ones.
// The threshold drops to 4 so an outline 4x longer than it is wide counts as a row; anything
// squarer stays a single crane.
export const ROW_MIN_ELONGATION = 4;
/**
 * Spacing of the cranes a row is spread into. A terminal works ships with its quay cranes spread
 * along the rail: Altenwerder's 2600 m quay carries 26 quay cranes, about 55 m apart, and the
 * Altenwerder row way in OSM is 1445 m long. A row outline is filled at this pitch rather than at
 * the duplicate-merge radius.
 */
export const ROW_CRANE_PITCH = 55;

export function isCraneRow(width: number, length: number): boolean {
  if (length < ROW_MIN_LENGTH) return false;
  if (width > ROW_MAX_WIDTH) return false;
  if (width <= 0) return length >= ROW_MIN_LENGTH;
  return length / width >= ROW_MIN_ELONGATION;
}

export interface CraneInput {
  x: number;
  y: number;
  /** Survey code for OSM cranes (undefined when the survey has no match); "c" for registry extras. */
  code: SurveyedCraneCode | undefined;
  /** Mapped outline sides in meters (the way's oriented box), 0 for a node. */
  wide?: number;
  long?: number;
  /** Long axis of a mapped crane row (unit vector), when the outline is a thin strip. */
  rowAxis?: Pt;
}


export interface CraneGeometry {
  /** Unit vector from the crane toward the nearest open water. */
  waterDir(x: number, y: number): Pt;
  /** True when the point is inside a mapped water area. */
  isWater(x: number, y: number): boolean;
  /** True when the point is inside a mapped building footprint. */
  inBuilding(x: number, y: number): boolean;
  /**
   * Nearest point on the quay edge (the water boundary: coastline, land polygon or pier outline),
   * with the unit normal pointing toward the water and the distance in meters, or null when the
   * scene maps no edge at all. Used to pull a crane whose mapped point stands inland onto the quay.
   */
  quayEdge?(x: number, y: number): { x: number; y: number; nx: number; ny: number; d: number } | null;
}

export interface ProjectedTerminal {
  key: string;
  ring: Pt[];
  size: StsSize;
  livery?: CraneLivery;
}

export interface PlannedCrane {
  x: number;
  y: number;
  /** Unit vector from the quay toward the water (boom direction). */
  dx: number;
  dy: number;
  kind: CraneKind;
  size: StsSize;
  livery: CraneLivery | null;
  terminal: string | null;
  /** How many mapped points this crane stands for (duplicates merged). */
  merged: number;
}

export interface CranePlanStats {
  input: number;
  dropped: Record<string, number>;
  /** Where each mapped crane that is not drawn stood, and why. */
  removed?: Array<{ x: number; y: number; why: string }>;
  kinds: Record<CraneKind, number>;
  /** How many cranes were shifted along their row to keep the minimum spacing. */
  spread?: number;
}

const RANK: Record<CraneKind, number> = { sts: 3, harbour: 2, heritage: 1 };

/** Classify a crane from its survey code and terminal membership. Null: do not draw. */
export function classifyCrane(
  code: SurveyedCraneCode | undefined,
  inTerminal: boolean,
  inQuayRow: boolean,
  policy: Pick<SceneCranePolicy, "sts">
): CraneKind | null {
  let kind: CraneKind | null;
  switch (code) {
    case "x":
      return null;
    case "h":
      return "heritage";
    case "c":
      kind = "sts";
      break;
    case "p":
      kind = inTerminal ? "sts" : "harbour";
      break;
    default:
      // Untagged: only a quay crane where the map shows a container terminal or a crane row.
      kind = inTerminal || inQuayRow ? "sts" : null;
  }
  if (kind === "sts" && !policy.sts) return code === "c" || code === "p" ? "harbour" : null;
  return kind;
}

interface Work {
  x: number;
  y: number;
  kind: CraneKind;
  terminal: ProjectedTerminal | null;
  merged: number;
  /** Unit vector toward the water when the planner snapped the crane onto the quay. */
  quay?: Pt;
}

function terminalAt(terminals: readonly ProjectedTerminal[], x: number, y: number): ProjectedTerminal | null {
  for (const t of terminals) if (pointInPolygon(x, y, t.ring)) return t;
  return null;
}

/** Principal axis of a point set: unit direction and how line-like it is (minor/major spread). */
function principalAxis(pts: readonly Pt[]): { ux: number; uy: number; cx: number; cy: number; flat: number } {
  let cx = 0;
  let cy = 0;
  for (const p of pts) {
    cx += p[0];
    cy += p[1];
  }
  cx /= pts.length;
  cy /= pts.length;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (const p of pts) {
    const dx = p[0] - cx;
    const dy = p[1] - cy;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  const tr = sxx + syy;
  const det = sxx * syy - sxy * sxy;
  const disc = Math.sqrt(Math.max(0, (tr * tr) / 4 - det));
  const l1 = tr / 2 + disc;
  const l2 = Math.max(0, tr / 2 - disc);
  const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  return { ux: Math.cos(ang), uy: Math.sin(ang), cx, cy, flat: l1 > 1e-6 ? Math.sqrt(l2 / l1) : 1 };
}

const ROW_RADIUS = 200;
const ROW_REACH = 450;
const ROW_TOLERANCE = 10;
const ROW_FLATNESS = 0.2;

/** True when the crane and at least 3 other distinct cranes within ROW_REACH stand on one straight line. */
export function onCraneRow(c: { x: number; y: number }, all: readonly { x: number; y: number }[]): boolean {
  const near = all.filter((o) => {
    const d = Math.hypot(o.x - c.x, o.y - c.y);
    return d >= 15 && d <= ROW_REACH;
  });
  for (const o of near) {
    const len = Math.hypot(o.x - c.x, o.y - c.y);
    const ux = (o.x - c.x) / len;
    const uy = (o.y - c.y) / len;
    // Distinct cranes on the line (a crane mapped twice counts once).
    const line: { x: number; y: number }[] = [c];
    for (const q of near) {
      if (Math.abs((q.x - c.x) * uy - (q.y - c.y) * ux) > ROW_TOLERANCE) continue;
      if (line.every((p) => Math.hypot(p.x - q.x, p.y - q.y) >= 15)) line.push(q);
    }
    if (line.length >= 4) return true;
  }
  return false;
}

/** Neighbours (including the crane itself) that lie on one straight row with it. */
function rowNeighbours(i: number, pts: readonly Pt[]): number[] {
  const [x, y] = pts[i];
  const near: number[] = [];
  for (let j = 0; j < pts.length; j++) {
    if (Math.hypot(pts[j][0] - x, pts[j][1] - y) <= ROW_RADIUS) near.push(j);
  }
  return near;
}

/** Agglomerative merge: repeatedly fuse the closest pair that is nearer than its merge radius. */
export function mergeCranes<T extends { x: number; y: number; kind: CraneKind; merged: number }>(items: T[]): T[] {
  const out = items.slice();
  for (;;) {
    let best = Infinity;
    let bi = -1;
    let bj = -1;
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const d = Math.hypot(out[i].x - out[j].x, out[i].y - out[j].y);
        const r = Math.max(MERGE_RADIUS[out[i].kind], MERGE_RADIUS[out[j].kind]);
        if (d < r && d / r < best) {
          best = d / r;
          bi = i;
          bj = j;
        }
      }
    }
    if (bi < 0) return out;
    const a = out[bi];
    const b = out[bj];
    let keep: T;
    if (a.kind === b.kind) {
      const n = a.merged + b.merged;
      keep = { ...a, x: (a.x * a.merged + b.x * b.merged) / n, y: (a.y * a.merged + b.y * b.merged) / n, merged: n };
    } else {
      // A small crane mapped inside a quay crane's portal: keep the bigger crane where it stands.
      const top = RANK[a.kind] >= RANK[b.kind] ? a : b;
      keep = { ...top, merged: a.merged + b.merged };
    }
    out.splice(bj, 1);
    out[bi] = keep;
  }
}

/**
 * Separates two ship-to-shore cranes that would be drawn through each other, without deleting a
 * real neighbour: the weaker crane is shifted along its row by at most `nudge` metres, and only
 * when it cannot be separated that way is it fused into the stronger one (its mapped point
 * disappears, the stronger crane's `merged` count grows).
 *
 * Real quay cranes stand 26-34 m apart on their rail, so this fires only for points the map
 * recorded twice or for two rows that run into each other. `spacing` is measured between rail
 * centres: a crane's own body is 2 * (halfW + 2.6) = 22-23 m across, so 25 m is the least gap that
 * keeps two silhouettes distinct.
 *
 * Strength: kind, then how many mapped points the crane already stands for, then input order.
 */
/**
 * Call counters for the planner stages, so a test can prove each stage runs on the real render
 * path rather than only in a unit test. Reset with resetCraneCalls(); read with plannedCraneCalls().
 */
export interface CraneCalls {
  planCranes: number;
  separateSts: number;
  /** Times the quay-edge lookup was asked (once per STS candidate). */
  quayEdge: number;
  /** STS candidates dropped because they stood further inland than QUAY_SNAP_MAX. */
  inlandDropped: number;
  /** STS candidates pulled onto the quay edge. */
  quaySnapped: number;
  /** Thin mapped outlines expanded into a crane row. */
  rowExpanded: number;
  /** Overlapping row ways on one frontage fused into the first row instead of doubling it. */
  rowDuplicateFused: number;
  /** Cranes fused by the spacing pass. */
  spacingFused: number;
  /** Cranes shifted by the spacing pass. */
  spacingSpread: number;
}

const craneCalls: CraneCalls = {
  planCranes: 0,
  separateSts: 0,
  quayEdge: 0,
  inlandDropped: 0,
  quaySnapped: 0,
  rowExpanded: 0,
  rowDuplicateFused: 0,
  spacingFused: 0,
  spacingSpread: 0,
};

export function resetCraneCalls(): void {
  for (const k of Object.keys(craneCalls) as Array<keyof CraneCalls>) craneCalls[k] = 0;
}

export function plannedCraneCalls(): Readonly<CraneCalls> {
  return { ...craneCalls };
}

export function separateSts<T extends { x: number; y: number; kind: CraneKind; merged: number }>(
  items: readonly T[],
  spacing: number = MIN_STS_SPACING,
  nudge = 6
): Array<T & { moved: number }> {
  const order = items
    .map((item, i) => ({ item, i }))
    .sort((a, b) => RANK[b.item.kind] - RANK[a.item.kind] || b.item.merged - a.item.merged || a.i - b.i);
  craneCalls.separateSts++;
  const placed: Array<T & { moved: number }> = [];
  for (const { item } of order) {
    if (item.kind !== "sts") {
      placed.push({ ...item, moved: 0 });
      continue;
    }
    let x = item.x;
    let y = item.y;
    let fuseInto: (T & { moved: number }) | null = null;
    for (let pass = 0; pass < 6; pass++) {
      const clash = placed.find((k) => k.kind === "sts" && Math.hypot(k.x - x, k.y - y) < spacing);
      if (!clash) break;
      const d = Math.hypot(clash.x - x, clash.y - y);
      const push = spacing - d + 0.5;
      const nx = d > 0.5 ? (x - clash.x) / d : 1;
      const ny = d > 0.5 ? (y - clash.y) / d : 0;
      const tx = x + nx * push;
      const ty = y + ny * push;
      if (Math.hypot(tx - item.x, ty - item.y) > nudge) {
        fuseInto = clash;
        break;
      }
      x = tx;
      y = ty;
    }
    if (fuseInto) {
      craneCalls.spacingFused++;
      fuseInto.merged += item.merged;
      continue;
    }
    const moved = Math.hypot(x - item.x, y - item.y);
    if (moved > 0.5) craneCalls.spacingSpread++;
    placed.push({ ...item, x, y, moved });
  }
  return placed;
}

/**
 * True when `a` and `b` are two row ways over the same quay frontage: near-parallel long axes, a
 * small perpendicular offset, and overlapping extent along the axis. Both are reduced to a point by
 * the map importer, so the row geometry comes from the outline sides and the row axis.
 */
export function rowWayDuplicate(a: CraneInput, b: CraneInput, pitch: number): boolean {
  const ua = a.rowAxis;
  const ub = b.rowAxis;
  if (!ua || !ub) return false;
  const parallel = Math.abs(ua[0] * ub[0] + ua[1] * ub[1]);
  if (parallel < 0.95) return false;
  const perp = Math.abs((b.x - a.x) * -ua[1] + (b.y - a.y) * ua[0]);
  if (perp > Math.max(a.wide ?? 0, b.wide ?? 0) + pitch) return false;
  // Overlap of the two extents along a's axis.
  const along = (b.x - a.x) * ua[0] + (b.y - a.y) * ua[1];
  const halfA = (a.long ?? 0) / 2;
  const halfB = (b.long ?? 0) / 2;
  const overlap = Math.min(halfA, along + halfB) - Math.max(-halfA, along - halfB);
  return overlap > pitch;
}

export function planCranes(
  inputs: readonly CraneInput[],
  policy: SceneCranePolicy,
  terminals: readonly ProjectedTerminal[],
  geo: CraneGeometry,
  stats?: CranePlanStats
): PlannedCrane[] {
  craneCalls.planCranes++;
  const drop = (why: string, at?: { x: number; y: number }): void => {
    if (!stats) return;
    stats.dropped[why] = (stats.dropped[why] ?? 0) + 1;
    if (at) (stats.removed ??= []).push({ x: at.x, y: at.y, why });
  };
  if (stats) stats.input = inputs.length;

  // Row test for untagged cranes: at least 4 quay-crane candidates (this one included) within
  // ROW_REACH on one straight rail line. Shipyard and bulk-berth cranes scatter instead.
  const candidates = inputs.filter((c) => c.code !== "x" && c.code !== "h");
  const inRow = new Set<CraneInput>(candidates.filter((c) => onCraneRow(c, candidates)));

  const work: Work[] = [];
  /** Row ways already expanded, so a duplicate way on the same frontage is not counted twice. */
  const keptRows: CraneInput[] = [];
  for (const c of inputs) {
    // A thin mapped outline is a crane row, not one crane: the map importer has reduced the whole
    // row to a single point, so spread evenly spaced cranes along its long axis.
    if (c.code === "c" && isCraneRow(c.wide ?? 0, c.long ?? 0) && c.rowAxis) {
      // A row way on a frontage that another row way already covers is the same quay mapped
      // twice (Altenwerder: 38 x 1447 m and 69 x 1445 m, 5 m apart, 1442 m of shared length;
      // Burchardkai: 33 x 1014 m and 70 x 1445 m on one face). Expanding both would double the
      // frontage, so the duplicate is skipped and its cranes are credited to the kept row.
      if (keptRows.some((k) => rowWayDuplicate(c, k, ROW_CRANE_PITCH))) {
        craneCalls.rowDuplicateFused++;
        continue;
      }
      keptRows.push(c);
      craneCalls.rowExpanded++;
      const group: Work[] = [];
      const [ux, uy] = c.rowAxis;
      const length = c.long ?? 0;
      const count = Math.max(2, Math.round(length / ROW_CRANE_PITCH));
      const step = length / count;
      for (let i = 0; i < count; i++) {
        const t = (i - (count - 1) / 2) * step;
        const x = c.x + ux * t;
        const y = c.y + uy * t;
        const rowTerminal = terminalAt(terminals, x, y);
        const rowKind = classifyCrane(c.code, rowTerminal !== null, true, policy);
        if (!rowKind || geo.inBuilding(x, y)) continue;
        if (rowKind !== "sts") {
          work.push({ x, y, kind: rowKind, terminal: rowTerminal, merged: 1 });
          continue;
        }
        const rowSize = rowTerminal?.size ?? policy.defaultSize;
        const rowStandoff = quayStandoff(CRANE_SPECS[rowSize].gauge);
        const rowEdge = geo.quayEdge ? geo.quayEdge(x, y) : null;
        let px = x;
        let py = y;
        let quay: Pt | undefined;
        if (rowEdge) {
          if (rowEdge.d > QUAY_SNAP_MAX) continue;
          if (rowEdge.d > rowStandoff + 15) {
            px = rowEdge.x - rowEdge.nx * rowStandoff;
            py = rowEdge.y - rowEdge.ny * rowStandoff;
            quay = [rowEdge.nx, rowEdge.ny];
          }
        }
        group.push({ x: px, y: py, kind: rowKind, terminal: rowTerminal, merged: 1, quay });
      }
      work.push(...group);
      continue;
    }
    const terminal = terminalAt(terminals, c.x, c.y);
    const kind = classifyCrane(c.code, terminal !== null, inRow.has(c), policy);
    if (!kind) {
      drop(c.code === "x" ? "not-quay-crane" : policy.sts ? "untagged-outside-terminal" : "no-container-quay", c);
      continue;
    }
    if (tooBigForOneCrane(c.wide ?? 0, c.long ?? 0)) {
      drop("not-one-crane", c);
      continue;
    }
    if (geo.inBuilding(c.x, c.y)) {
      drop("inside-building", c);
      continue;
    }
    if (kind !== "sts") {
      work.push({ x: c.x, y: c.y, kind, terminal, merged: 1 });
      continue;
    }
    // A quay crane stands on the water line. When OSM puts it inland (a yard gantry tagged as a
    // gantry crane, or a point that drifted), pull it onto the nearest quay edge; when the move
    // would be longer than QUAY_SNAP_MAX the point is not a quay crane and is not drawn.
    const size = terminal?.size ?? policy.defaultSize;
    const standoff = quayStandoff(CRANE_SPECS[size].gauge);
    craneCalls.quayEdge++;
    const edge = geo.quayEdge ? geo.quayEdge(c.x, c.y) : null;
    let x = c.x;
    let y = c.y;
    let quay: Pt | undefined;
    if (edge) {
      if (edge.d > QUAY_SNAP_MAX) {
        craneCalls.inlandDropped++;
        drop("inland-of-quay", c);
        continue;
      }
      // Only move points that are clearly off the quay edge: a crane already standing there keeps
      // its surveyed position, so the map's own placement is never nudged.
      if (edge.d > standoff + 15) {
        craneCalls.quaySnapped++;
        x = edge.x - edge.nx * standoff;
        y = edge.y - edge.ny * standoff;
        quay = [edge.nx, edge.ny];
      }
    }
    work.push({ x, y, kind, terminal, merged: 1, quay });
  }

  const merged = mergeCranes(work);
  if (stats) stats.dropped.merged = (stats.dropped.merged ?? 0) + (work.length - merged.length);

  // Ship-to-shore cranes stand on one rail: align each to the straight row of its neighbours.
  const sts = merged.filter((m) => m.kind === "sts");
  const stsPts: Pt[] = sts.map((m) => [m.x, m.y]);
  const placed: Array<PlannedCrane & { moved: number }> = [];
  for (const m of merged) {
    const terminal = m.terminal;
    const size = terminal?.size ?? policy.defaultSize;
    let [dx, dy] = m.quay ?? geo.waterDir(m.x, m.y);
    let x = m.x;
    let y = m.y;
    if (m.kind === "sts" && !m.quay) {
      const i = sts.indexOf(m);
      const near = rowNeighbours(i, stsPts).filter((k) => Math.hypot(stsPts[k][0] - x, stsPts[k][1] - y) <= 160);
      if (near.length >= 2) {
        const ax = principalAxis(near.map((k) => stsPts[k]));
        if (near.length === 2 || ax.flat < ROW_FLATNESS) {
          // Normal of the row, pointing to the side where the neighbours see water.
          let nx = -ax.uy;
          let ny = ax.ux;
          let vote = 0;
          for (const k of near) {
            const w = geo.waterDir(stsPts[k][0], stsPts[k][1]);
            vote += w[0] * nx + w[1] * ny;
          }
          if (vote < 0) {
            nx = -nx;
            ny = -ny;
          }
          dx = nx;
          dy = ny;
          // Snap onto the rail line when the mapped point is a few metres off it.
          const off = (x - ax.cx) * nx + (y - ax.cy) * ny;
          if (Math.abs(off) <= 8) {
            x -= nx * off;
            y -= ny * off;
          }
        }
      }
      // Never stand the waterside legs in the water: step back onto the quay (at most 20 m).
      const spec = CRANE_SPECS[size];
      const sea = spec.gauge / 2 + 1;
      for (let back = 0; back <= 20; back += 2) {
        if (!geo.isWater(x - dx * back + dx * sea, y - dy * back + dy * sea)) {
          x -= dx * back;
          y -= dy * back;
          break;
        }
      }
    }
    const livery = m.kind === "heritage" ? policy.heritageLivery ?? null : terminal?.livery ?? null;
    placed.push({ x, y, dx, dy, kind: m.kind, size, livery, terminal: terminal?.key ?? null, merged: m.merged, moved: 0 });
  }

  // The rail snap and the step back from the water can bring two neighbours together again: hold
  // the minimum spacing now that every crane is on its final line.
  const spaced = separateSts(placed);
  if (stats) {
    const fused = placed.reduce((n, m) => n + m.merged, 0) - spaced.reduce((n, m) => n + m.merged, 0);
    stats.dropped.tooClose = (stats.dropped.tooClose ?? 0) + fused;
    stats.spread = spaced.filter((m) => m.moved > 0.5).length;
  }
  const planned: PlannedCrane[] = spaced.map(({ moved: _moved, ...rest }) => rest);
  if (stats) {
    stats.kinds = { sts: 0, harbour: 0, heritage: 0 };
    for (const p of planned) stats.kinds[p.kind]++;
  }
  return planned;
}

/** Smallest distance between two drawn cranes of which at least one is a ship-to-shore crane. */
export function minStsSpacing(cranes: readonly Pick<PlannedCrane, "x" | "y" | "kind">[]): number {
  let best = Infinity;
  for (let i = 0; i < cranes.length; i++) {
    for (let j = i + 1; j < cranes.length; j++) {
      if (cranes[i].kind !== "sts" && cranes[j].kind !== "sts") continue;
      best = Math.min(best, Math.hypot(cranes[i].x - cranes[j].x, cranes[i].y - cranes[j].y));
    }
  }
  return best;
}
