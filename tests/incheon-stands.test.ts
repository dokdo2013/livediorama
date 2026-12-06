import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { SCENE_MAP } from "../src/scenes/registry";
import { AIRFRAME, nearestOnPolys, planStands, RETRACTED_TUNNEL, retractedBridge, standFootprints, type StandInput, type StandPlan, type StandStats } from "../src/renderer/diorama/airfield";
import { openRing, pointInPolygon, type Pt } from "../src/renderer/diorama/geometry";

interface MapBundle {
  layers: {
    buildings: { pts: Pt[]; kind?: string; name?: string }[];
    jetBridges: { pts: Pt[]; closed?: boolean }[];
    gates?: { pt: Pt; ref?: string }[];
  };
}

/** Mirror the renderer's inputs: scene projection, glass terminals, all buildings as obstacles. */
function rendererInput(scene: "incheon-airport" | "san-francisco-airport"): StandInput {
  const data = JSON.parse(readFileSync(new URL(`../public/scenes/${scene}/data/map-osm.json`, import.meta.url), "utf8")) as MapBundle;
  const projection = new LocalProjection(SCENE_MAP[scene].bbox);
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
    bridges: data.layers.jetBridges.filter((j) => j.pts.length >= 2 && !j.closed).map((j) => world(j.pts)),
    gates: (data.layers.gates ?? []).map((g) => world([g.pt])[0]),
    terminals: buildings.filter((b) => b.glass).map((b) => b.pts),
    obstacles: buildings.map((b) => b.pts),
  };
}

/** Longest gate-evidenced fixed link the planner accepts (MAX_FIXED_LINK). */
const MAX_LINK_FOR_TEST = 60;

const emptyStats = (): StandStats => ({
  bridges: 0, wallContact: 0, gateLinked: 0, detached: 0, doorRange: 0, pathClash: 0,
  doorPath: 0, building: 0, standOverlap: 0, capped: 0, stands: 0, linkedStands: 0, gateOnly: 0, gateStands: 0, heavy: 0,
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
    for (const [P, Q] of [[A, B], [B, A]]) for (const p of P) for (let i = 0; i < Q.length; i++) m = Math.min(m, seg(p, Q[i], Q[(i + 1) % Q.length]));
    return m;
  };
  let m = Infinity;
  for (const h of standFootprints(a)) for (const k of standFootprints(b)) m = Math.min(m, ringGap(h, k));
  return m;
}

describe("Incheon mapped stands (OSM T1 relation 3917466, T2, concourse relation 6309696)", () => {
  const input = rendererInput("incheon-airport");
  const stats = emptyStats();
  const stands = planStands(input, stats);
  console.log(`ICN stand funnel: ${JSON.stringify(stats)}`);

  it("reproduces the cause: every mapped ICN tunnel starts off the pier wall", () => {
    expect(input.bridges).toHaveLength(85);
    expect(input.gates).toHaveLength(150);
    // T1, concourse, T2 and the renderer's name-matched CALT terminal.
    expect(input.terminals).toHaveLength(4);
    // OSM maps only the apron-drive tunnel; its rotunda end is 15-60 m off the wall.
    const gaps = input.bridges.map((b) => Math.min(nearestOnPolys(b[0], input.terminals)!.d, nearestOnPolys(b[b.length - 1], input.terminals)!.d));
    expect(gaps.filter((d) => d <= 12)).toHaveLength(0);
    expect(Math.max(...gaps)).toBeLessThan(MAX_LINK_FOR_TEST);
    // Without gate nodes there is no evidence for any fixed link: the old 0-stand result.
    expect(planStands({ ...input, gates: [] })).toHaveLength(0);
  });

  it("joins gate-evidenced tunnels to the wall and plans a populated, deterministic apron", () => {
    expect(stats.wallContact).toBe(0);
    expect(stats.gateLinked + stats.detached).toBe(85);
    // The evidencing gate node must sit next to the link's wall foot (<= 15 m).
    expect(stats.gateLinked).toBe(52);
    expect(stats.detached).toBe(33);
    expect(stats.linkedStands).toBe(30);
    expect(stands.filter((s) => s.source === "linked")).toHaveLength(30);
    expect(stands).toHaveLength(58);
    expect(planStands(input)).toEqual(stands);
  });

  it("parks the concourse (relation 6309696): 30 wall gates, 0 mapped bridges -> wall-mounted bridges", () => {
    const concourse = input.terminals.findIndex((r) => input.gates.filter((g) => nearestOnPolys(g, [r])!.d <= 15).length === 30);
    expect(concourse).toBeGreaterThanOrEqual(0);
    const ring = input.terminals[concourse];
    // Funnel stage 0: no OSM jet_bridge way ends at the concourse at all.
    expect(input.bridges.filter((b) => nearestOnPolys(b[0], input.terminals)!.poly === concourse ||
      nearestOnPolys(b[b.length - 1], input.terminals)!.poly === concourse)).toHaveLength(0);
    expect(stats.gateOnly).toBe(30);
    expect(stats.gateStands).toBe(28);
    const gateStands = stands.filter((s) => s.source === "gate");
    expect(gateStands).toHaveLength(28);
    for (const s of gateStands) {
      const [wall, door] = s.bridges[0];
      expect(s.bridges[0]).toHaveLength(2);
      expect(nearestOnPolys(wall, [ring])!.d).toBeLessThan(0.01);
      // Every wall-mounted bridge starts at a mapped gate node's wall foot.
      expect(input.gates.some((g) => Math.hypot(g[0] - wall[0], g[1] - wall[1]) <= 15)).toBe(true);
      expect(Math.hypot(door[0] - wall[0], door[1] - wall[1])).toBeLessThan(40);
    }
  });

  it("keeps the cab on the front port door and the link outside every building", () => {
    const nonTerminal = input.obstacles.filter((o) => !input.terminals.includes(o));
    for (const s of stands) {
      const f = s.heavy ? AIRFRAME.heavy : AIRFRAME.narrow;
      const fx = Math.cos(s.headingRad), fy = Math.sin(s.headingRad);
      expect(s.x + fx * f.doorF + fy * f.halfW).toBeCloseTo(s.doorX, 6);
      expect(s.y + fy * f.doorF - fx * f.halfW).toBeCloseTo(s.doorY, 6);
      const bridge = s.bridges[0];
      // Link starts on a terminal wall; a linked cab ends on the mapped tunnel end.
      expect(nearestOnPolys(bridge[0], input.terminals)!.d).toBeLessThan(0.01);
      if (s.source === "linked") {
        expect(input.bridges.some((b) => [b[0], b[b.length - 1]].some((p) => p[0] === s.doorX && p[1] === s.doorY))).toBe(true);
      }
      for (const p of bridge.slice(1)) expect(input.terminals.some((r) => pointInPolygon(p[0], p[1], r))).toBe(false);
      for (const hull of standFootprints(s)) for (const [x, y] of hull) {
        expect(input.obstacles.some((r) => pointInPolygon(x, y, r))).toBe(false);
      }
      for (const o of nonTerminal) for (const [x, y] of bridge) expect(pointInPolygon(x, y, o)).toBe(false);
    }
  });

  it("keeps ICAO wide-body stand clearance (7.5 m) between parked envelopes", () => {
    // PR #16 parked T1 wide-bodies with wing envelopes 4.0 m and 6.3 m apart.
    let minHeavy = Infinity, minNarrow = Infinity;
    for (let i = 0; i < stands.length; i++) for (let j = i + 1; j < stands.length; j++) {
      const gap = envelopeGap(stands[i], stands[j]);
      if (stands[i].heavy || stands[j].heavy) minHeavy = Math.min(minHeavy, gap);
      else minNarrow = Math.min(minNarrow, gap);
    }
    expect(minHeavy).toBeGreaterThanOrEqual(7.5);
    expect(minNarrow).toBeGreaterThanOrEqual(3);
  });

  it("retracts the tunnel of an empty stand instead of reaching for a missing door", () => {
    const empty = stands.filter((s) => !s.occupied);
    expect(empty.length).toBeGreaterThan(0);
    for (const s of empty) {
      const full = s.bridges[0];
      const parked = retractedBridge(full);
      expect(parked).toHaveLength(full.length);
      expect(parked.slice(0, -1)).toEqual(full.slice(0, -1));
      const a = parked[parked.length - 2], z = parked[parked.length - 1];
      const fullLen = Math.hypot(full[full.length - 1][0] - a[0], full[full.length - 1][1] - a[1]);
      expect(Math.hypot(z[0] - a[0], z[1] - a[1])).toBeCloseTo(Math.min(fullLen, RETRACTED_TUNNEL), 6);
    }
  });

  it("parks wide-bodies where two tunnels share one rotunda", () => {
    expect(stats.heavy).toBeGreaterThan(stands.length * 0.4);
  });
});


describe("SFO stand regression with renderer inputs", () => {
  it("keeps the bundled SFO fixture plan (gates not needed: bridges touch the walls)", () => {
    const input = rendererInput("san-francisco-airport");
    const noGates = emptyStats();
    const base = planStands({ ...input, gates: [] }, noGates);
    const withGates = emptyStats();
    const plans = planStands(input, withGates);
    console.log(`SFO stand funnel without gates: ${JSON.stringify(noGates)}`);
    console.log(`SFO stand funnel with gates: ${JSON.stringify(withGates)}`);
    expect(noGates.bridges).toBe(133);
    expect(base).toHaveLength(75);
    expect(plans).toHaveLength(75);
    expect(withGates.linkedStands).toBe(0);
    // Every SFO terminal has mapped bridges: no bare-gate stands.
    expect(withGates.gateOnly).toBe(0);
    expect(plans.every((s) => s.source === "wall")).toBe(true);
    // Gate-evidenced links may only add stands; wall-attached SFO stands stay identical.
    const key = (s: { doorX: number; doorY: number }) => `${s.doorX},${s.doorY}`;
    const added = new Set(plans.map(key));
    expect(base.every((s) => added.has(key(s)))).toBe(true);
  });
});
