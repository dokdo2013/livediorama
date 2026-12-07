import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { SCENE_MAP } from "../src/scenes/registry";
import { AIRPORT_TOWERS } from "../src/renderer/airport-map-layer";
import {
  bridgeRingCenterline,
  planStands,
  standFootprints,
  type StandInput,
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
  tower?: { lon: number; lat: number; height?: number };
  landmarks?: { lon: number; lat: number; kind?: string; id?: string }[];
}

/**
 * The renderer's airport inputs, optionally with the towers it draws added as
 * parking obstacles. Mirrors `AirportMapLayer`: terminals are the glass
 * buildings, every building is an obstacle, and `towerFootprints()` supplies the
 * control towers (which are never OSM building footprints).
 */
function rendererInput(scene: string, opts: { towers?: boolean; closedRings?: boolean } = {}): StandInput {
  const { towers = true, closedRings = true } = opts;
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
  const disc = (x: number, y: number, r: number): Pt[] => {
    const pts: Pt[] = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      pts.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
    }
    return pts;
  };
  const towerRings: Pt[][] = [];
  if (towers) {
    const table = (AIRPORT_TOWERS as Record<string, { main?: { shadowWidth?: number; clearance?: number }; extra?: { lon: number; lat: number; shadowWidth?: number }[] }>)[scene];
    const station = (data.landmarks ?? []).find((l) => l.kind === "station");
    const mainLonLat = data.tower ?? station;
    let mainPos: Pt | null = null;
    if (mainLonLat) {
      mainPos = world([[mainLonLat.lon, mainLonLat.lat]])[0];
      towerRings.push(disc(mainPos[0], mainPos[1], table?.main?.clearance ?? Math.max(9, (table?.main?.shadowWidth ?? 21) * 0.6)));
    }
    for (const extra of table?.extra ?? []) {
      const p = world([[extra.lon, extra.lat]])[0];
      towerRings.push(disc(p[0], p[1], Math.max(9, (extra.shadowWidth ?? 16) * 0.6)));
    }
    for (const lm of data.landmarks ?? []) {
      if (lm.kind !== "station") continue;
      const p = world([[lm.lon, lm.lat]])[0];
      if (mainPos && Math.hypot(p[0] - mainPos[0], p[1] - mainPos[1]) < 1) continue;
      if ((table?.extra ?? []).some((e) => { const q = world([[e.lon, e.lat]])[0]; return Math.hypot(q[0] - p[0], q[1] - p[1]) < 1; })) continue;
      towerRings.push(disc(p[0], p[1], 12));
    }
  }
  return {
    bridges: [
      ...data.layers.jetBridges.filter((j) => j.pts.length >= 2 && !j.closed).map((j) => world(j.pts)),
      ...(closedRings
        ? data.layers.jetBridges.filter((j) => j.closed && j.pts.length >= 3)
          .map((j) => bridgeRingCenterline(world(j.pts))).filter((line) => line.length >= 2)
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
    obstacles: [...buildings.map((b) => b.pts), ...towerRings],
  };
}

const emptyStats = (): StandStats => ({
  bridges: 0, wallContact: 0, gateLinked: 0, detached: 0, doorRange: 0, pathClash: 0,
  doorPath: 0, building: 0, standOverlap: 0, capped: 0, stands: 0, linkedStands: 0, gateOnly: 0, gateStands: 0,
  heavy: 0, gateDirected: 0, gateSide: 0, gateFacet: 0, gateEndCap: 0,
});

const AIRPORTS = [
  "incheon-airport", "san-francisco-airport", "london-heathrow", "dubai-airport",
  "tokyo-haneda", "paris-cdg", "frankfurt-airport", "new-york-jfk", "singapore-changi",
  "sao-paulo-gru",
  "istanbul-airport",
];

describe("Airport stands: towers, building clearance and density floor", () => {
  it("keeps every airframe envelope out of every building, tower included", () => {
    // The setback search that fills pier flanks could put an airframe over a
    // control tower, because towers are drawn from the scene tower table and are
    // never OSM building footprints: no footprint clearance covered them.
    // Frankfurt's DFS tower ended up 10 m from a stand centre.
    for (const scene of AIRPORTS) {
      const input = rendererInput(scene);
      const stands = planStands(input, emptyStats());
      let inside = 0;
      const where: string[] = [];
      for (const s of stands) {
        for (const hull of standFootprints(s)) {
          for (const [x, y] of hull) {
            if (!input.obstacles.some((o) => pointInPolygon(x, y, o))) continue;
            inside++;
            if (where.length < 3) where.push(`(${s.x.toFixed(0)},${s.y.toFixed(0)})`);
          }
        }
      }
      console.log(`${scene}: ${stands.length} stands, ${inside} envelope vertices inside a building or tower ${where.join(" ")}`);
      expect(inside).toBe(0);
    }
  }, 120_000);

  it("plans CDG, Frankfurt and JFK with their OSM-sited towers as obstacles without losing a stand", () => {
    // The hand-written Frankfurt point sat on the Pier A tip and took one flank stand (47 of 48). On the
    // OSM DFS site (way 643536706, on the Kontrollturm base building) the tower blocks no stand; CDG Tour
    // Sud stands landside and the JFK tower on its own base building next to Terminal 4.
    for (const scene of ["paris-cdg", "frankfurt-airport", "new-york-jfk"]) {
      const withTowers = planStands(rendererInput(scene, { towers: true }), emptyStats());
      const without = planStands(rendererInput(scene, { towers: false }), emptyStats());
      console.log(`${scene}: ${without.length} stands without towers, ${withTowers.length} with the tower obstacle`);
      expect(without.length - withTowers.length).toBe(0);
    }
  }, 60_000);

  it("holds the density floor for every bundled airport", () => {
    // Main-frame baselines measured on origin/main with the same inputs; every
    // control tower is a parking obstacle.
    const floor: Record<string, number> = {
      "incheon-airport": 55,
      "san-francisco-airport": 75,
      "london-heathrow": 66,
      "dubai-airport": 73,
      "tokyo-haneda": 45,
      "paris-cdg": 99,
      // The DFS tower moved off the Pier A tip to its OSM site (PR towers-cdg-fra-jfk): 47 -> 48.
      "frankfurt-airport": 48,
      "new-york-jfk": 67,
      // PR #35 dropped eight unevidenced 60 m+ OSM bridges from the Changi data (87 -> 79).
      "singapore-changi": 39,
      // Measured after rebasing PR #32 onto #31; T3 east pier still loses bridges to doorPath.
      "sao-paulo-gru": 37,
      // Gate-mounted stands from mapped parking_position lines (PR #34).
      "istanbul-airport": 60,
    };
    for (const [scene, want] of Object.entries(floor)) {
      const stands = planStands(rendererInput(scene), emptyStats());
      console.log(`${scene}: ${stands.length} stands (floor ${want})`);
      expect(stands.length).toBeGreaterThanOrEqual(want);
    }
  }, 120_000);

  it("plans every airport well under the load-time budget", () => {
    // CI timed out at 39.8 s on the eight-scene test when each candidate scanned
    // every building ring, bridge line and placed stand. Boxes, a placed-stand
    // index and per-airframe offsets bring Paris CDG from 848 ms to ~150 ms.
    const budget: Record<string, number> = {
      "incheon-airport": 800, "san-francisco-airport": 900, "london-heathrow": 1200,
      "dubai-airport": 1000, "tokyo-haneda": 600, "paris-cdg": 1300,
      "frankfurt-airport": 800, "new-york-jfk": 900, "singapore-changi": 600,
      "sao-paulo-gru": 600,
      "istanbul-airport": 900,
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
