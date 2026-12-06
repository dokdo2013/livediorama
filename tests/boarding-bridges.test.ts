import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { AIRFRAME, groundFootprintClear, boxRing, planStands } from "../src/renderer/diorama/airfield";
import { signedArea, type Pt } from "../src/renderer/diorama/geometry";

const terminal: Pt[] = [[0, 0], [400, 0], [400, 60], [0, 60]];
const plan = (bridges: Pt[][], gates: Pt[] = []) => planStands({ bridges, gates, terminals: [terminal], obstacles: [terminal] });

describe("Mapped boarding bridge safety", () => {
  it("does not fabricate bridges at gate-only and bus stands", () => {
    expect(plan([], [[100, 60], [200, 80]])).toEqual([]);
  });
  it("draws each mapped path only once, including reversed duplicates", () => {
    const bridge: Pt[] = [[100, 60], [104, 90]];
    const stands = plan([bridge, [...bridge].reverse(), bridge]);
    expect(stands).toHaveLength(1);
    expect(stands[0].bridges).toEqual([bridge]);
  });
  it("clips two-node bridges at the wall without losing the outside segment", () => {
    const source: Pt[] = [[100, 40], [104, 90]];
    const copy = JSON.stringify(source);
    const [stand] = plan([source]);
    expect(stand).toBeDefined();
    expect(stand.bridges[0][0][1]).toBeCloseTo(60, 5);
    expect(stand.bridges[0].at(-1)).toEqual([104, 90]);
    expect(JSON.stringify(source)).toBe(copy);
  });
  it("rejects bridge paths that enter the fuselage from the wrong side", () => {
    expect(plan([[[120, 60], [104, 90]]])).toHaveLength(0);
  });
  it("rejects a bridge that loops behind the front door through the wing", () => {
    expect(plan([[[80, 60], [80, 120], [110, 120], [104, 90]]])).toHaveLength(0);
  });
  it("rejects crossing branches and closely overlapping parallel duplicates", () => {
    expect(plan([
      [[100, 60], [110, 100]],
      [[80, 60], [80, 80], [120, 80], [130, 100]],
      [[100.5, 60], [110.5, 100]],
    ])).toHaveLength(1);
  });
  it("rejects detached lines instead of inventing terminal connectors", () => {
    expect(plan([[[100, 80], [104, 100]]])).toHaveLength(0);
  });
  it("aligns mapped endpoints with the actual front port door", () => {
    const stands = plan([[[100, 60], [104, 90]], [[220, 60], [224, 90]]]);
    expect(stands).toHaveLength(2);
    for (const s of stands) {
      const f = s.heavy ? AIRFRAME.heavy : AIRFRAME.narrow;
      const fx = Math.cos(s.headingRad), fy = Math.sin(s.headingRad);
      expect(s.x + fx * f.doorF + fy * f.halfW).toBeCloseTo(s.doorX, 7);
      expect(s.y + fy * f.doorF - fx * f.halfW).toBeCloseTo(s.doorY, 7);
    }
  });
  it("keeps deterministic nonempty stands using bundled SFO map geometry", () => {
    const data = JSON.parse(readFileSync(new URL("../public/scenes/san-francisco-airport/data/map-osm.json", import.meta.url), "utf8"));
    const world = (pts: Pt[]): Pt[] => pts.map(([lon, lat]) => [(lon + 122.3895) * 111320 * Math.cos(37.6155 * Math.PI / 180), (37.6155 - lat) * 111320]);
    const buildings = data.layers.buildings.map((b: { pts: Pt[]; kind?: string; name?: string }) => ({ ...b, pts: world(b.pts) }));
    const terminals = buildings.filter((b: { pts: Pt[]; kind?: string; name?: string }) => /terminal|transportation/.test(b.kind ?? "") || /terminal|concourse/i.test(b.name ?? "") || Math.abs(signedArea(b.pts)) > 18000).map((b: { pts: Pt[] }) => b.pts);
    const input = {
      bridges: data.layers.jetBridges.filter((b: { closed?: boolean }) => !b.closed).map((b: { pts: Pt[] }) => world(b.pts)),
      gates: [], terminals, obstacles: buildings.map((b: { pts: Pt[] }) => b.pts),
    };
    const stands = planStands(input);
    console.log(`SFO validated mapped stands: ${stands.length}/${input.bridges.length}`);
    expect(stands.length).toBeGreaterThan(15);
    expect(planStands(input)).toEqual(stands);
    expect(stands.every((s) => s.bridges.length === 1)).toBe(true);
  });
});


describe("Ground traffic geometry (live and replay)", () => {
  const aircraft = boxRing(100, 100, 1, 0, 74, 65);
  it("rejects a roof wholly contained inside the ground aircraft envelope", () => {
    expect(groundFootprintClear(aircraft, [boxRing(100, 100, 1, 0, 10, 10)], [], [])).toBe(false);
  });
  it("rejects terminal intersection without centre-point containment", () => {
    expect(groundFootprintClear(aircraft, [boxRing(140, 100, 1, 0, 15, 90)], [], [])).toBe(false);
  });
  it("rejects bridge penetration and adjacent decorative or live aircraft", () => {
    expect(groundFootprintClear(aircraft, [], [[[90, 30], [90, 150]]], [])).toBe(false);
    expect(groundFootprintClear(aircraft, [], [], [boxRing(145, 100, 1, 0, 45, 36)])).toBe(false);
  });
  it("keeps clear taxiway positions without making up a gate assignment", () => {
    expect(groundFootprintClear(aircraft, [terminal], [[[200, 60], [204, 90]]], [])).toBe(true);
  });
});
