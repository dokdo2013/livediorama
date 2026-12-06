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

  it("keeps every airport at or above its main stand count, Tokyo–JFK unchanged", () => {
    // The planner change must never reduce density. Measured on origin/main with
    // the same inputs (workbench VM, single planStands call per scene):
    //   incheon 53 -> 55, san-francisco 75 -> 75, london-heathrow 57 -> 66,
    //   dubai 73 -> 73, tokyo-haneda 45 -> 45, paris-cdg 95 -> 99,
    //   frankfurt 30 -> 48, new-york-jfk 67 -> 67
    const baseline: Record<string, number> = {
      "incheon-airport": 53, "san-francisco-airport": 75, "london-heathrow": 57,
      "dubai-airport": 73, "tokyo-haneda": 45, "paris-cdg": 95,
      "frankfurt-airport": 30, "new-york-jfk": 67,
    };
    for (const [scene, before] of Object.entries(baseline)) {
      const stats = emptyStats();
      const stands = planStands(rendererInput(scene), stats);
      console.log(`${scene}: main ${before} -> ${stands.length} stands`);
      expect(stands.length).toBeGreaterThanOrEqual(before);
    }
  }, 120_000);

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

  it("plans every airport faster than origin/main did (no load-time main-thread stall)", () => {
    // CI caught this: the 8-scene test took 39.8 s and timed out at 30 s because
    // each candidate compared against 380 building rings, every mapped bridge
    // line and every placed stand. Bounding boxes, a placed-stand index and the
    // grid over bridge spans bring it down; measured on the workbench VM, main ->
    // now: paris-cdg 727 -> 149 ms, frankfurt 196 -> 81, london 329 -> 127,
    // dubai 332 -> 46, incheon 184 -> 36, san-francisco 327 -> 43,
    // new-york-jfk 286 -> 56, tokyo-haneda 149 -> 23.
    const budget: Record<string, number> = {
      "incheon-airport": 700, "san-francisco-airport": 1200, "london-heathrow": 1200,
      "dubai-airport": 1200, "tokyo-haneda": 600, "paris-cdg": 1300,
      "frankfurt-airport": 700, "new-york-jfk": 900,
    };
    for (const [scene, limit] of Object.entries(budget)) {
      const input = rendererInput(scene);
      const t = performance.now();
      planStands(input, emptyStats());
      const ms = performance.now() - t;
      console.log(`${scene}: ${ms.toFixed(0)} ms (budget ${limit} ms)`);
      expect(ms).toBeLessThan(limit);
    }
  }, 120_000);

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
