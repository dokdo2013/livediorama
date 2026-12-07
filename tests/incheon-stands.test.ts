import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { SCENE_MAP } from "../src/scenes/registry";
import {
  AIRFRAME,
  bridgeRingCenterline,
  nearestOnPolys,
  planStands,
  RETRACTED_TUNNEL,
  retractedBridge,
  standFootprints,
  STAND_CLEARANCE,
  type StandInput,
  type StandPlan,
  type StandStats,
  compassToWorldRad,
} from "../src/renderer/diorama/airfield";
import { openRing, pointInPolygon, type Pt } from "../src/renderer/diorama/geometry";

interface MapBundle {
  layers: {
    buildings: { pts: Pt[]; kind?: string; name?: string }[];
    jetBridges: { pts: Pt[]; closed?: boolean }[];
    gates?: { pt: Pt; ref?: string; direction?: number }[];
  };
}

/**
 * Mirror the renderer's inputs: scene projection, glass terminals, all buildings
 * as obstacles, and the same two bridge stages (open ways as they are, closed
 */
function rendererInput(scene: string, withClosedRings = true): StandInput {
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
      ...(withClosedRings
        ? data.layers.jetBridges
          .filter((j) => j.closed && j.pts.length >= 3)
          .map((j) => bridgeRingCenterline(world(j.pts)))
          .filter((line) => line.length >= 2)
        : []),
    ],
    gates: (data.layers.gates ?? []).map((g) => {
      const pt = world([g.pt])[0];
      const ref = g.ref?.trim() || undefined;
      return g.direction === undefined && !ref
        ? pt
        : { pt, ...(g.direction !== undefined ? { dir: compassToWorldRad(g.direction) } : {}), ...(ref ? { ref } : {}) };
    }),
    terminals: buildings.filter((b) => b.glass).map((b) => b.pts),
    obstacles: buildings.map((b) => b.pts),
  };
}

/** Longest gate-evidenced fixed link the planner accepts (MAX_FIXED_LINK). */
const MAX_LINK_FOR_TEST = 60;

const emptyStats = (): StandStats => ({
  bridges: 0, wallContact: 0, gateLinked: 0, detached: 0, doorRange: 0, pathClash: 0,
  doorPath: 0, building: 0, standOverlap: 0, capped: 0, stands: 0, linkedStands: 0, gateOnly: 0, gateStands: 0,
  heavy: 0, gateDirected: 0, gateSide: 0, gateFacet: 0, gateEndCap: 0,
});

/** Gate positions only; the renderer also keeps an optional tagged direction. */
const gatePts = (gates: StandInput["gates"]): Pt[] =>
  gates.map((g) => (Array.isArray(g) ? (g as Pt) : (g as { pt: Pt }).pt));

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
    // 30 T1 linked stands + Concourse (25) + T2 unmapped gates + T1 east wing unmapped gates.
    // Four concourse gates sit on the rounded end caps, where no stand can be placed.
    expect(stats.gateEndCap).toBe(4);
    expect(stands.length).toBeGreaterThanOrEqual(115);
    expect(planStands(input)).toEqual(stands);
  });

  it("populates Incheon Terminal 2 gates even though OSM maps only 21 partial jetBridges on one corner", () => {
    const t2 = input.terminals[1];
    const t2Stands = stands.filter((s) => nearestOnPolys(s.bridges[0][0], input.terminals)!.poly === 1);
    expect(t2Stands.length).toBeGreaterThanOrEqual(50);
    // Every T2 stand carries its real OSM gate ref (e.g. 248-253 south face, 230-270 wings).
    const refs = new Set(t2Stands.map((s) => s.gateRef).filter(Boolean));
    expect(refs.size).toBeGreaterThanOrEqual(45);
    for (const s of t2Stands) {
      const [wall, door] = s.bridges[0];
      expect(nearestOnPolys(wall, [t2])!.d).toBeLessThan(0.01);
      expect(Math.hypot(door[0] - wall[0], door[1] - wall[1])).toBeLessThanOrEqual(40 + 1e-6);
    }
  });

  it("parks the concourse (relation 6309696): 30 wall gates, 0 mapped bridges -> wall-mounted bridges", () => {
    const gates = gatePts(input.gates);
    const concourse = input.terminals.findIndex((r) => gates.filter((g) => nearestOnPolys(g, [r])!.d <= 15).length === 30);
    expect(concourse).toBeGreaterThanOrEqual(0);
    const ring = input.terminals[concourse];
    // Funnel stage 0: no OSM jet_bridge way ends at the concourse at all.
    expect(input.bridges.filter((b) => nearestOnPolys(b[0], input.terminals)!.poly === concourse ||
      nearestOnPolys(b[b.length - 1], input.terminals)!.poly === concourse)).toHaveLength(0);
    const concourseStands = stands.filter(
      (s) => s.source === "gate" && nearestOnPolys(s.bridges[0][0], input.terminals)!.poly === concourse
    );
    expect(concourseStands).toHaveLength(25);
    for (const s of concourseStands) {
      const [wall, door] = s.bridges[0];
      expect(s.bridges[0]).toHaveLength(2);
      expect(nearestOnPolys(wall, [ring])!.d).toBeLessThan(0.01);
      // Every wall-mounted bridge starts at a mapped gate node's wall foot.
      expect(gates.some((g) => Math.hypot(g[0] - wall[0], g[1] - wall[1]) <= 15)).toBe(true);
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

  it("keeps ICAO stand clearance for every pair type, wide-wide and mixed alike", () => {
    // PR #16 parked T1 wide-bodies with wing envelopes 4.0 m and 6.3 m apart.
    // The earlier check only compared wide-body pairs with each other, so a
    // narrow-body parked beside a wide-body was never measured against it.
    let minHeavy = Infinity, minMixed = Infinity, minNarrow = Infinity;
    for (let i = 0; i < stands.length; i++) {
      for (let j = i + 1; j < stands.length; j++) {
        const a = stands[i], b = stands[j];
        const gap = envelopeGap(a, b);
        if (a.heavy && b.heavy) minHeavy = Math.min(minHeavy, gap);
        else if (a.heavy || b.heavy) minMixed = Math.min(minMixed, gap);
        else minNarrow = Math.min(minNarrow, gap);
      }
    }
    console.log(`ICN envelope gaps: wide-wide ${minHeavy.toFixed(2)} m, mixed ${minMixed.toFixed(2)} m, narrow-narrow ${minNarrow.toFixed(2)} m`);
    expect(minHeavy).toBeGreaterThanOrEqual(STAND_CLEARANCE.heavy);
    expect(minMixed).toBeGreaterThanOrEqual(STAND_CLEARANCE.mixed);
    expect(minNarrow).toBeGreaterThanOrEqual(STAND_CLEARANCE.narrow);
  });

  it("retracts the tunnel of an empty stand: measured reach, not a screenshot", () => {
    // Screen review could only say "the bridge looks the same as before" (review
    // (3)). Measure it instead: for every empty stand the drawn polyline's last
    // span is at most RETRACTED_TUNNEL long, so nothing pokes out toward a door
    // that is not there (the airframe door sits AIRFRAME.doorF off the centre, so
    // a full reach is 2-3x this).
    const length = (line: Pt[]): number =>
      line.reduce((sum, p, i) => (i ? sum + Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) : 0), 0);
    const lastSpan = (line: Pt[]): number =>
      Math.hypot(line[line.length - 1][0] - line[line.length - 2][0], line[line.length - 1][1] - line[line.length - 2][1]);

    const empty = stands.filter((s) => !s.occupied);
    const occupied = stands.filter((s) => s.occupied);
    expect(empty.length).toBeGreaterThan(0);
    expect(occupied.length).toBeGreaterThan(empty.length);

    let maxEmptySpan = 0, maxEmptyDrawn = 0, minOccupiedFullSpan = Infinity;
    for (const s of empty) {
      const full = s.bridges[0];
      const parked = retractedBridge(full);
      expect(parked).toHaveLength(full.length);
      expect(parked.slice(0, -1)).toEqual(full.slice(0, -1));
      expect(lastSpan(parked)).toBeLessThanOrEqual(RETRACTED_TUNNEL + 1e-9);
      expect(lastSpan(parked)).toBeCloseTo(Math.min(lastSpan(full), RETRACTED_TUNNEL), 6);
      maxEmptySpan = Math.max(maxEmptySpan, lastSpan(parked));
      maxEmptyDrawn = Math.max(maxEmptyDrawn, length(parked));
    }
    for (const s of occupied) {
      // The drawn line of an occupied stand is the bridge as planned.
      const full = s.bridges[0];
      expect(lastSpan(full)).toBeGreaterThan(0);
      minOccupiedFullSpan = Math.min(minOccupiedFullSpan, lastSpan(full));
    }
    console.log(`ICN empty-stand tunnels: ${empty.length} of ${stands.length} parked, longest drawn reach ${maxEmptyDrawn.toFixed(1)} m, longest last span ${maxEmptySpan.toFixed(1)} m (cap ${RETRACTED_TUNNEL} m)`);
    expect(maxEmptySpan).toBeLessThanOrEqual(RETRACTED_TUNNEL + 1e-9);
    // An empty stand's whole drawn bridge stays inside its own airframe length,
    // so it cannot reach across the apron to a neighbour.
    expect(maxEmptyDrawn).toBeLessThan(AIRFRAME.heavy.halfLen * 2);
    expect(minOccupiedFullSpan).toBeGreaterThan(RETRACTED_TUNNEL * 0.5);
  });

  it("keeps every concourse airframe in the pier row and inside the building", () => {
    // Review (5): the concourse's west end had one airframe ~45 deg against its
    // neighbours and the east end had a cluster with one pointing out past the
    // building end. Cause: each gate took the normal of whatever short wall facet
    // its node landed on, and a rounded pier end is a fan of such facets, so
    // neighbouring headings spread up to 93 deg. Headings now come from the pier's
    // own parking direction, and gates on the end caps (where no airframe fits
    // inside the mapped footprint) carry no aircraft at all.
    const gates = gatePts(input.gates);
    const concourse = input.terminals.findIndex((r) => gates.filter((g) => nearestOnPolys(g, [r])!.d <= 15).length === 30);
    const gateStands = stands.filter(
      (s) => s.source === "gate" && nearestOnPolys(s.bridges[0][0], input.terminals)!.poly === concourse
    );
    const headings = gateStands.map((s) => {
      const d = (s.headingRad * 180) / Math.PI;
      // A nose-in stand off one flank or the other differs by exactly 180 deg.
      return ((d % 180) + 180) % 180;
    });
    const spread = Math.max(...headings) - Math.min(...headings);
    console.log(`ICN concourse headings: ${new Set(headings.map((h) => h.toFixed(1))).size} distinct, spread ${spread.toFixed(2)} deg`);
    // One row per flank: all gate stands share the pier's parking direction.
    expect(spread).toBeLessThan(1);
    // No parked envelope leaves the mapped footprint of its pier.
    for (const s of gateStands) {
      for (const hull of standFootprints(s)) {
        for (const [x, y] of hull) {
          expect(input.terminals.some((r) => pointInPolygon(x, y, r))).toBe(false);
        }
      }
    }
    // End-cap gates are reported, not silently dropped.
    expect(stats.gateEndCap).toBe(4);
    expect(stats.gateSide + stats.gateFacet + stats.gateEndCap + stats.doorRange).toBe(stats.gateOnly);
  });

  it("converts closed boarding-bridge footprints to centre lines (Frankfurt maps every bridge closed)", () => {
    // Frankfurt maps all 9 of its jet_bridge ways as closed polygons, and the
    // renderer dropped every closed way, so that scene planned 0 stands from
    // bridges. The footprint's long axis gives the centre line.
    const frankfurt = JSON.parse(readFileSync(new URL("../public/scenes/frankfurt-airport/data/map-osm.json", import.meta.url), "utf8")) as MapBundle;
    const closed = frankfurt.layers.jetBridges.filter((b) => b.closed);
    expect(closed).toHaveLength(9);
    expect(frankfurt.layers.jetBridges.filter((b) => !b.closed)).toHaveLength(0);
    // The renderer hands the planner scene metres, not degrees.
    const proj = new LocalProjection(SCENE_MAP["frankfurt-airport"].bbox);
    const toWorld = (pts: Pt[]): Pt[] => pts.map(([lon, lat]) => { const p = proj.lonLatToWorld(lon, lat); return [p.x, p.y]; });
    for (const raw of closed) {
      const ring = toWorld(raw.pts);
      const line = bridgeRingCenterline(ring);
      expect(line).toHaveLength(2);
      // The centre line spans the footprint's long axis, so it is shorter than
      // half the footprint's perimeter (its own length plus two ends).
      const perimeter = ring.reduce((sum, p, i) => i ? sum + Math.hypot(p[0] - ring[i - 1][0], p[1] - ring[i - 1][1]) : 0, 0);
      const len = Math.hypot(line[1][0] - line[0][0], line[1][1] - line[0][1]);
      expect(len).toBeLessThan(perimeter / 2);
      // Deterministic and orientation-independent.
      expect(bridgeRingCenterline(ring)).toEqual(line);
      expect(bridgeRingCenterline([...ring].reverse()).map((p) => p.map((v) => Math.round(v * 1e6) / 1e6)))
        .toEqual(line.map((p) => p.map((v) => Math.round(v * 1e6) / 1e6)));
    }
    // A ring with no usable long axis (a round hut) is dropped, not guessed at.
    expect(bridgeRingCenterline([[0, 0], [3, 0], [3, 3], [0, 3]])).toEqual([]);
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
    // 133 open ways + 3 closed footprints now reach the planner as centre lines.
    expect(noGates.bridges).toBe(136);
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

describe("Gate-only fallback and closed ring bridges across the bundled airport scenes", () => {
  const scenes = [
    "incheon-airport", "san-francisco-airport", "frankfurt-airport",
    "london-heathrow", "paris-cdg", "dubai-airport", "new-york-jfk", "tokyo-haneda", "singapore-changi", "sao-paulo-gru", "istanbul-airport",
  ];

  it("never loses stands when closed footprints are added as centre lines", () => {
    // Reviewing the eight mapped airport scenes found Frankfurt planning no stands
    // from bridges at all, because every one of its jet_bridge ways is a closed
    // footprint the renderer dropped. Adding them as centre lines must only add
    // stands: the first attempt took 22 gate stands off Heathrow, because one
    // mapped ring on a 29-gate pier wrongly switched the gate fallback off for the
    // whole pier.
    for (const scene of scenes) {
      const withRings = emptyStats();
      const withRingsStands = planStands(rendererInput(scene), withRings);
      const openStats = emptyStats();
      const openStands = planStands(rendererInput(scene, false), openStats);
      expect(withRingsStands.length).toBeGreaterThanOrEqual(openStands.length);
      expect(withRings.bridges).toBeGreaterThanOrEqual(openStats.bridges);
      console.log(`${scene}: stands ${openStands.length} -> ${withRingsStands.length}, bridges ${openStats.bridges} -> ${withRings.bridges}`);
    }
    // Eight scenes, two full plans each: this is a measurement, not a unit test.
  }, 30_000);

  it("keeps gate-mounted stands on a pier that maps only a bridge or two", () => {
    // Heathrow's 29-gate pier maps one closed footprint; its gate-mounted stands
    // must survive. A terminal with as many mapped bridges as gates keeps the rule
    // that a gate node alone proves nothing (SFO offers no gate-only stands).
    const heathrow = emptyStats();
    planStands(rendererInput("london-heathrow"), heathrow);
    expect(heathrow.gateStands).toBeGreaterThan(0);
    const sfo = emptyStats();
    planStands(rendererInput("san-francisco-airport"), sfo);
    expect(sfo.gateOnly).toBe(0);
    expect(sfo.gateStands).toBe(0);
  });

  it("parks Istanbul's stands from its mapped gate nodes, which carry the pier letters", () => {
    // OSM maps 89 IST gate nodes (A, B, C, D, E, F, G) but only one short bridge way.
    const ist = emptyStats();
    const stands = planStands(rendererInput("istanbul-airport"), ist);
    console.log(`istanbul-airport: stands ${stands.length}, gateStands ${ist.gateStands}, bridges ${ist.bridges}`);
    expect(ist.gateStands).toBeGreaterThan(40);
  });

  it("reaches Frankfurt's terminals from its closed bridge footprints", () => {
    const frankfurt = emptyStats();
    planStands(rendererInput("frankfurt-airport"), frankfurt);
    // All 9 mapped bridges are closed rings; some of them reach a terminal wall.
    expect(frankfurt.bridges).toBe(9);
    expect(frankfurt.wallContact + frankfurt.gateLinked + frankfurt.detached).toBe(9);
    expect(frankfurt.wallContact).toBeGreaterThan(0);
  });
});
