import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { SCENE_MAP } from "../src/scenes/registry";
import {
  bridgeRingCenterline,
  planStands,
  standFootprints,
  STAND_CLEARANCE,
  type StandInput,
  type StandPlan,
  type StandStats,
} from "../src/renderer/diorama/airfield";
import { openRing, type Pt } from "../src/renderer/diorama/geometry";

interface MapBundle {
  layers: {
    buildings: { pts: Pt[]; kind?: string; name?: string }[];
    jetBridges: { pts: Pt[]; closed?: boolean }[];
    gates?: { pt: Pt; ref?: string; direction?: number }[];
  };
}

/** Mirror the renderer's airport inputs (see tests/incheon-stands.test.ts). */
function rendererInput(scene: string): StandInput {
  const data = JSON.parse(readFileSync(new URL(`../public/scenes/${scene}/data/map-osm.json`, import.meta.url), "utf8")) as MapBundle;
  const projection = new LocalProjection(SCENE_MAP[scene as keyof typeof SCENE_MAP].bbox);
  const world = (pts: Pt[]): Pt[] => pts.map(([lon, lat]) => { const p = projection.lonLatToWorld(lon, lat); return [p.x, p.y]; });
  const buildings = data.layers.buildings.filter((b) => b.pts.length >= 4).map((b) => {
    const kind = (b.kind ?? "yes").toLowerCase();
    const name = (b.name ?? "").toLowerCase();
    const tower = kind === "tower" || name.includes("tower");
    const glass = !tower &&
      !["parking", "hangar", "train_station", "roof", "carport", "warehouse", "industrial"].includes(kind) &&
      (kind === "terminal" || name.includes("terminal") || name.includes("concourse") || name.includes("boarding area")) &&
      !name.includes("cargo");
    return { pts: openRing(world(b.pts)), glass };
  });
  return {
    bridges: [
      ...data.layers.jetBridges.filter((j) => j.pts.length >= 2 && !j.closed).map((j) => world(j.pts)),
      ...data.layers.jetBridges.filter((j) => j.closed && j.pts.length >= 3)
        .map((j) => bridgeRingCenterline(world(j.pts))).filter((line) => line.length >= 2),
    ],
    gates: (data.layers.gates ?? []).map((g) => {
      const pt = world([g.pt])[0];
      return g.direction === undefined ? pt : { pt, dir: (g.direction * Math.PI) / 180 };
    }),
    terminals: buildings.filter((b) => b.glass).map((b) => b.pts),
    obstacles: buildings.map((b) => b.pts),
  };
}

const emptyStats = (): StandStats => ({
  bridges: 0, wallContact: 0, gateLinked: 0, detached: 0, doorRange: 0, pathClash: 0,
  doorPath: 0, building: 0, standOverlap: 0, capped: 0, stands: 0, linkedStands: 0, gateOnly: 0, gateStands: 0,
  heavy: 0, gateDirected: 0, gateSide: 0, gateFacet: 0, gateEndCap: 0,
});

/** Smallest distance between two parked airframe envelopes (metres). */
function envelopeGap(a: StandPlan, b: StandPlan): number {
  const seg = (p: Pt, q: Pt, r: Pt) => {
    const dx = r[0] - q[0], dy = r[1] - q[1];
    const t = Math.max(0, Math.min(1, ((p[0] - q[0]) * dx + (p[1] - q[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(p[0] - q[0] - t * dx, p[1] - q[1] - t * dy);
  };
  const ringGap = (A: Pt[], B: Pt[]) => {
    let m = Infinity;
    for (const [P, Q] of [[A, B], [B, A]] as [Pt[], Pt[]][]) {
      for (const p of P) for (let i = 0; i < Q.length; i++) m = Math.min(m, seg(p, Q[i], Q[(i + 1) % Q.length]));
    }
    return m;
  };
  let m = Infinity;
  for (const h of standFootprints(a)) for (const k of standFootprints(b)) m = Math.min(m, ringGap(h, k));
  return m;
}

/** Distance between a polyline and a ring; 0 when the line enters it. */
function lineRingGap(line: readonly Pt[], ring: readonly Pt[]): number {
  const seg = (p: Pt, q: Pt, r: Pt) => {
    const dx = r[0] - q[0], dy = r[1] - q[1];
    const t = Math.max(0, Math.min(1, ((p[0] - q[0]) * dx + (p[1] - q[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(p[0] - q[0] - t * dx, p[1] - q[1] - t * dy);
  };
  for (let i = 1; i < line.length; i++) {
    const steps = Math.max(2, Math.ceil(Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]) / 2));
    for (let k = 0; k <= steps; k++) {
      const x = line[i - 1][0] + (line[i][0] - line[i - 1][0]) * (k / steps);
      const y = line[i - 1][1] + (line[i][1] - line[i - 1][1]) * (k / steps);
      if (pointInside(x, y, ring)) return 0;
    }
  }
  let m = Infinity;
  for (const p of line) for (let k = 0; k < ring.length; k++) m = Math.min(m, seg(p, ring[k], ring[(k + 1) % ring.length]));
  return m;
}

function pointInside(x: number, y: number, ring: readonly Pt[]): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-12) + xi) hit = !hit;
  }
  return hit;
}

describe("Airport stand density and same-pier overlap (LHR T5, FRA A/J, CDG 2E)", () => {
  it("plans flank stands on piers that only map gate nodes (LHR T5A/T5C, FRA A/J)", () => {
    // Screen review scored LHR 5.5 and FRA 6 because these piers read as long
    // rows of boarding bridges with no aircraft. The cause was not missing
    // evidence: every one of these stands was rejected as "the airframe is
    // inside the pier", because a gate stand was built at one fixed standoff
    // from the wall (wide-body depth for every airframe) and the 2 m building
    // gap was also demanded against the pier the gate belongs to.
    for (const [scene, before, after] of [
      ["london-heathrow", 57, 66],
      ["frankfurt-airport", 30, 48],
    ] as [string, number, number][]) {
      const stats = emptyStats();
      const stands = planStands(rendererInput(scene), stats);
      console.log(`${scene}: ${before} -> ${stands.length} stands, ${stats.gateStands} gate stands, ${stats.building} rejected for a building`);
      expect(stands.length).toBeGreaterThan(before);
      expect(stands.length).toBe(after);
      // Piers stay populated, not one global pile: at least five piers carry stands.
      const piers = new Set(stands.map((s) => `${Math.round(s.bridges[0][0][0] / 300)},${Math.round(s.bridges[0][0][1] / 300)}`));
      expect(piers.size).toBeGreaterThanOrEqual(6);
      // The floor those stands are built on: every pair keeps ICAO clearance.
      let narrow = Infinity, mixed = Infinity, heavy = Infinity;
      for (let i = 0; i < stands.length; i++) {
        for (let j = i + 1; j < stands.length; j++) {
          const a = stands[i], b = stands[j];
          if (!pointInside(a.x, a.y, [[-1e6, -1e6], [1e6, -1e6], [1e6, 1e6], [-1e6, 1e6]])) continue;
          const g = envelopeGap(a, b);
          if (a.heavy && b.heavy) heavy = Math.min(heavy, g);
          else if (a.heavy || b.heavy) mixed = Math.min(mixed, g);
          else narrow = Math.min(narrow, g);
        }
      }
      expect(narrow).toBeGreaterThanOrEqual(STAND_CLEARANCE.narrow);
      expect(mixed).toBeGreaterThanOrEqual(STAND_CLEARANCE.mixed);
      if (heavy < Infinity) expect(heavy).toBeGreaterThanOrEqual(STAND_CLEARANCE.heavy);
    }
  }, 60_000);

  it("never parks an airframe across another stand's boarding bridge", () => {
    // Review (3) saw LHR T5A east-side aircraft sitting on top of a bridge
    // bundle at (1160,745) and (1170,800). Only planned bridges were checked
    // against airframes, so a mapped tunnel whose own stand was rejected (a
    // reversed duplicate) ran through a neighbour's wing.
    for (const scene of ["london-heathrow", "paris-cdg", "incheon-airport", "frankfurt-airport"]) {
      const input = rendererInput(scene);
      const stands = planStands(input, emptyStats());
      const ends = (q: readonly Pt[]): Pt[] => [q[0], q[q.length - 1]];
      let crossed = 0;
      for (const s of stands) {
        for (const raw of input.bridges) {
          // Its own tunnel, in either direction.
          if (ends(raw).some(([x, y]) => Math.hypot(x - s.doorX, y - s.doorY) < 0.01)) continue;
          if (standFootprints(s).some((h) => lineRingGap(raw, [...h, h[0]]) <= 0)) { crossed++; break; }
        }
      }
      console.log(`${scene}: ${crossed} of ${stands.length} airframes crossed by another stand's bridge`);
      expect(crossed).toBe(0);
    }
  }, 90_000);

  it("keeps the SFO 75-stand and ICN 55-stand baselines (no density regression)", () => {
    const sfo = emptyStats();
    expect(planStands(rendererInput("san-francisco-airport"), sfo)).toHaveLength(75);
    const icn = emptyStats();
    const icnStands = planStands(rendererInput("incheon-airport"), icn);
    expect(icnStands).toHaveLength(55);
    expect(icn.linkedStands).toBe(30);
    expect(icn.gateStands).toBe(25);
    // Deterministic: one planner run per geometry, same output.
    expect(planStands(rendererInput("incheon-airport"))).toEqual(icnStands);
  }, 60_000);

  it("never builds a wall-mounted bridge longer than a gate node can evidence", () => {
    // A gate node proves a door in the wall, not a 45 m walkway: the setback
    // band is capped at 40 m of drawn bridge.
    for (const scene of ["incheon-airport", "london-heathrow", "paris-cdg"]) {
      const stands = planStands(rendererInput(scene), emptyStats());
      const longest = Math.max(0, ...stands.filter((s) => s.source === "gate").map((s) => {
        const [a, b] = s.bridges[0];
        return Math.hypot(b[0] - a[0], b[1] - a[1]);
      }));
      console.log(`${scene}: longest wall-mounted bridge ${longest.toFixed(1)} m`);
      expect(longest).toBeLessThanOrEqual(40 + 1e-6);
    }
  }, 60_000);
});
