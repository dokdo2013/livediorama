import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { SCENE_MAP } from "../src/scenes/registry";
import { AIRFRAME, nearestOnPolys, planStands, standFootprints, type StandInput, type StandStats } from "../src/renderer/diorama/airfield";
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
  doorPath: 0, building: 0, standOverlap: 0, capped: 0, stands: 0, linkedStands: 0, heavy: 0,
});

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
    expect(stats.gateLinked).toBe(67);
    expect(stats.detached).toBe(18);
    expect(stands).toHaveLength(31);
    expect(stats.linkedStands).toBe(stands.length);
    expect(planStands(input)).toEqual(stands);
  });

  it("keeps the cab on the front port door and the link outside every building", () => {
    const nonTerminal = input.obstacles.filter((o) => !input.terminals.includes(o));
    for (const s of stands) {
      const f = s.heavy ? AIRFRAME.heavy : AIRFRAME.narrow;
      const fx = Math.cos(s.headingRad), fy = Math.sin(s.headingRad);
      expect(s.x + fx * f.doorF + fy * f.halfW).toBeCloseTo(s.doorX, 6);
      expect(s.y + fy * f.doorF - fx * f.halfW).toBeCloseTo(s.doorY, 6);
      const bridge = s.bridges[0];
      // Link starts on a terminal wall, cab ends on the mapped tunnel end.
      expect(nearestOnPolys(bridge[0], input.terminals)!.d).toBeLessThan(0.01);
      expect(input.bridges.some((b) => [b[0], b[b.length - 1]].some((p) => p[0] === s.doorX && p[1] === s.doorY))).toBe(true);
      for (const p of bridge.slice(1)) expect(input.terminals.some((r) => pointInPolygon(p[0], p[1], r))).toBe(false);
      for (const hull of standFootprints(s)) for (const [x, y] of hull) {
        expect(input.obstacles.some((r) => pointInPolygon(x, y, r))).toBe(false);
      }
      for (const o of nonTerminal) for (const [x, y] of bridge) expect(pointInPolygon(x, y, o)).toBe(false);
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
    // Gate-evidenced links may only add stands; wall-attached SFO stands stay identical.
    const key = (s: { doorX: number; doorY: number }) => `${s.doorX},${s.doorY}`;
    const added = new Set(plans.map(key));
    expect(base.every((s) => added.has(key(s)))).toBe(true);
  });
});
