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

export interface CraneInput {
  x: number;
  y: number;
  /** Survey code for OSM cranes (undefined when the survey has no match); "c" for registry extras. */
  code: SurveyedCraneCode | undefined;
}

export interface CraneGeometry {
  /** Unit vector from the crane toward the nearest open water. */
  waterDir(x: number, y: number): Pt;
  /** True when the point is inside a mapped water area. */
  isWater(x: number, y: number): boolean;
  /** True when the point is inside a mapped building footprint. */
  inBuilding(x: number, y: number): boolean;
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

export function planCranes(
  inputs: readonly CraneInput[],
  policy: SceneCranePolicy,
  terminals: readonly ProjectedTerminal[],
  geo: CraneGeometry,
  stats?: CranePlanStats
): PlannedCrane[] {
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
  for (const c of inputs) {
    const terminal = terminalAt(terminals, c.x, c.y);
    const kind = classifyCrane(c.code, terminal !== null, inRow.has(c), policy);
    if (!kind) {
      drop(c.code === "x" ? "not-quay-crane" : policy.sts ? "untagged-outside-terminal" : "no-container-quay", c);
      continue;
    }
    if (geo.inBuilding(c.x, c.y)) {
      drop("inside-building", c);
      continue;
    }
    work.push({ x: c.x, y: c.y, kind, terminal, merged: 1 });
  }

  const merged = mergeCranes(work);
  if (stats) stats.dropped.merged = (stats.dropped.merged ?? 0) + (work.length - merged.length);

  // Ship-to-shore cranes stand on one rail: align each to the straight row of its neighbours.
  const sts = merged.filter((m) => m.kind === "sts");
  const stsPts: Pt[] = sts.map((m) => [m.x, m.y]);
  const planned: PlannedCrane[] = [];
  for (const m of merged) {
    const terminal = m.terminal;
    const size = terminal?.size ?? policy.defaultSize;
    let [dx, dy] = geo.waterDir(m.x, m.y);
    let x = m.x;
    let y = m.y;
    if (m.kind === "sts") {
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
    planned.push({ x, y, dx, dy, kind: m.kind, size, livery, terminal: terminal?.key ?? null, merged: m.merged });
  }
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
