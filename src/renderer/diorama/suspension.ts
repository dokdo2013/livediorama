/**
 * Two-tower suspension bridge (Vincent Thomas Bridge): tower positions from OSM, the two main
 * cables as parabolas between the tower saddles, back stays down to the side-span ends, vertical
 * suspenders, and the deck height profile of the road chains on it.
 *
 * Everything is computed once at scene load; the towers and cables are painted into the static
 * overhead layer (like the Busan cable-stayed pylons), so per frame there is one blit.
 *
 * Values and sources: docs/fidelity/port-of-los-angeles.md.
 */
import type { CableStayedLayout, XY, Xyz } from "./cable-stayed";

export const VINCENT_THOMAS_TOWER_MODEL = "landmark-vincent-thomas-tower";

export interface SuspensionSpec {
  /** Published main span (m); the mapped towers are used as they are. */
  mainSpanM: number;
  towerHeightM: number;
  /** Road surface over the suspended spans. */
  deckHeightM: number;
  /** Side span from each tower to where the back stay meets the deck (m). */
  sideSpanM: number;
  /** Half spacing of the two cable planes (= tower leg centre lines). */
  cableHalfSpreadM: number;
  /** Lowest point of the main cable above the deck at midspan. */
  sagLowM: number;
  /** Suspender spacing along the deck. */
  suspenderStepM: number;
}

/**
 * Vincent Thomas Bridge. Published: main span 1,500 ft (457 m, de.wikipedia 457.5 m), towers
 * 365 ft (111 m, also OSM height=111 on both tower ways), clearance about 185 ft (56 m), overall
 * 6,060 ft (1,848 m). Deck surface, side span, cable spread and suspender spacing are photo
 * estimates (see the fidelity note).
 */
export const VINCENT_THOMAS_BRIDGE: SuspensionSpec = {
  mainSpanM: 457.2,
  towerHeightM: 111,
  deckHeightM: 62,
  sideSpanM: 154,
  cableHalfSpreadM: 10,
  sagLowM: 3,
  suspenderStepM: 15.2,
};

export interface SuspensionBridgeConfig {
  /** Tower centres (lon, lat), from the OSM tower ways. */
  towers: [[number, number], [number, number]];
  spec: SuspensionSpec;
  /** Baked tower model base name (split `-lower` / `-upper` at the deck). */
  towerModel?: string;
}

export interface SuspensionLayout {
  towers: [XY, XY];
  axis: XY;
  across: XY;
  /** Section from one side-span end to the other, as a straight layout for the deck lift. */
  section: CableStayedLayout;
}

export function layoutSuspension(t0: XY, t1: XY, spec: SuspensionSpec): SuspensionLayout {
  const dx = t1.x - t0.x;
  const dy = t1.y - t0.y;
  const len = Math.hypot(dx, dy) || 1;
  const axis = { x: dx / len, y: dy / len };
  const across = { x: axis.y, y: -axis.x };
  const start = { x: t0.x - axis.x * spec.sideSpanM, y: t0.y - axis.y * spec.sideSpanM };
  const end = { x: t1.x + axis.x * spec.sideSpanM, y: t1.y + axis.y * spec.sideSpanM };
  return {
    towers: [t0, t1],
    axis,
    across,
    section: {
      start,
      end,
      axis,
      across,
      length: len + 2 * spec.sideSpanM,
      pylons: [t0, t1],
    },
  };
}

/**
 * One cable plane as a polyline of points (x, y on the ground, z height): back stay from the
 * first side-span end up to tower 0's saddle, the parabolic main cable to tower 1, back stay
 * down to the far side-span end.
 */
export function cablePolyline(layout: SuspensionLayout, spec: SuspensionSpec, plane: 1 | -1, samples = 24): Xyz[] {
  const [t0, t1] = layout.towers;
  const off = (p: XY): XY => ({ x: p.x + layout.across.x * spec.cableHalfSpreadM * plane, y: p.y + layout.across.y * spec.cableHalfSpreadM * plane });
  const top = spec.towerHeightM - 1;
  const low = spec.deckHeightM + spec.sagLowM;
  const a = off(t0);
  const b = off(t1);
  const out: Xyz[] = [];
  const s = layout.section;
  const sa = off(s.start);
  const sb = off(s.end);
  // Side spans: shallow sag between the deck end (just above the deck) and the saddle.
  const side = (p: XY, q: XY, z0: number, z1: number): void => {
    for (let i = 0; i <= 6; i++) {
      const f = i / 6;
      const sag = 4 * f * (1 - f) * 6;
      out.push({ x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f, z: z0 + (z1 - z0) * f - sag });
    }
  };
  side(sa, a, spec.deckHeightM + 1.5, top);
  out.pop();
  for (let i = 0; i <= samples; i++) {
    const f = i / samples;
    const u = 2 * f - 1;
    out.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: low + (top - low) * u * u });
  }
  out.pop();
  side(b, sb, top, spec.deckHeightM + 1.5);
  return out;
}

/** Suspenders: vertical hangers from the main cable down to the deck edge, one plane. */
export function suspenders(layout: SuspensionLayout, spec: SuspensionSpec, plane: 1 | -1): Array<[Xyz, Xyz]> {
  const [t0, t1] = layout.towers;
  const len = Math.hypot(t1.x - t0.x, t1.y - t0.y);
  const top = spec.towerHeightM - 1;
  const low = spec.deckHeightM + spec.sagLowM;
  const out: Array<[Xyz, Xyz]> = [];
  const n = Math.floor(len / spec.suspenderStepM);
  for (let i = 1; i < n; i++) {
    const f = i / n;
    const u = 2 * f - 1;
    const x = t0.x + (t1.x - t0.x) * f + layout.across.x * spec.cableHalfSpreadM * plane;
    const y = t0.y + (t1.y - t0.y) * f + layout.across.y * spec.cableHalfSpreadM * plane;
    const z = low + (top - low) * u * u;
    if (z - spec.deckHeightM < 1.5) continue;
    out.push([{ x, y, z }, { x, y, z: spec.deckHeightM }]);
  }
  return out;
}
