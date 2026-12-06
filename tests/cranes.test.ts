import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import {
  CRANE_SPECS,
  MIN_STS_SPACING,
  classifyCrane,
  isCraneRow,
  mergeCranes,
  minStsSpacing,
  planCranes,
  quayStandoff,
  separateSts,
  tooBigForOneCrane,
  type CraneKind,
} from "../src/renderer/crane-plan";
import { HarborMapLayer } from "../src/renderer/map-layer";
import { parseLdm } from "../src/renderer/models/ldm";
import { getSceneManifest } from "../src/scenes/registry";
import { CRANE_POLICIES } from "../src/scenes/crane-terminals";
import type { OsmMapData, SceneId } from "../src/types/diorama";

const ROOT = path.resolve(process.cwd());
const PORTS = [
  "busan-north-port",
  "busan-new-port",
  "rotterdam-port",
  "singapore-strait",
  "port-of-los-angeles",
  "panama-canal",
  "hamburg-port",
  "sydney-harbour",
  "hong-kong-port",
] as const;

function layerFor(id: (typeof PORTS)[number]): HarborMapLayer {
  const scene = getSceneManifest(id as SceneId);
  const map = JSON.parse(
    fs.readFileSync(path.join(ROOT, "public", "scenes", id, "data", "map-osm.json"), "utf8")
  ) as OsmMapData;
  return new HarborMapLayer(map, new LocalProjection(scene.bbox), scene);
}

const layers = new Map(PORTS.map((id) => [id, layerFor(id)]));
const count = (id: (typeof PORTS)[number], kind?: CraneKind): number =>
  layers.get(id)!.cranes.filter((c) => !kind || c.kind === kind).length;

describe("crane classification", () => {
  it("never draws tower, floor-mounted or boat-hoist cranes", () => {
    expect(classifyCrane("x", true, true, { sts: true })).toBeNull();
  });
  it("draws untagged cranes as STS only inside a terminal or in a quay row", () => {
    expect(classifyCrane("u", false, false, { sts: true })).toBeNull();
    expect(classifyCrane(undefined, true, false, { sts: true })).toBe("sts");
    expect(classifyCrane("u", false, true, { sts: true })).toBe("sts");
  });
  it("draws a portal crane outside a container terminal as a small harbour crane", () => {
    expect(classifyCrane("p", false, false, { sts: true })).toBe("harbour");
    expect(classifyCrane("p", true, false, { sts: true })).toBe("sts");
    expect(classifyCrane("h", true, true, { sts: true })).toBe("heritage");
  });
  it("has no STS where the scene has no container quay", () => {
    expect(classifyCrane("c", true, true, { sts: false })).toBe("harbour");
    expect(classifyCrane("u", true, true, { sts: false })).toBeNull();
  });

  it("merges duplicates closer than the merge radius and keeps real neighbours", () => {
    const sts = (x: number) => ({ x, y: 0, kind: "sts" as CraneKind, merged: 1 });
    const out = mergeCranes([sts(0), sts(2), sts(40), sts(80), sts(100)]);
    expect(out.map((c) => Math.round(c.x))).toEqual([1, 40, 90]);
    // A small crane inside an STS portal disappears; the STS stays where it was mapped.
    const mixed = mergeCranes([sts(0), { x: 10, y: 0, kind: "harbour" as CraneKind, merged: 1 }]);
    expect(mixed).toHaveLength(1);
    expect(mixed[0].kind).toBe("sts");
    expect(mixed[0].x).toBe(0);
  });

  it("spreads a row of close cranes to the minimum spacing instead of overlapping them", () => {
    const c = (x: number) => ({ x, y: 0, kind: "sts" as CraneKind, merged: 1 });
    // The Singapore pairs the review saw: 26 m apart, well under one crane width on screen.
    const out = separateSts([c(0), c(26), c(52), c(78)]);
    expect(out).toHaveLength(4);
    for (let i = 1; i < out.length; i++) {
      expect(Math.abs(out[i].x - out[i - 1].x)).toBeGreaterThanOrEqual(MIN_STS_SPACING);
    }
    // The row keeps its centre, so the cranes stay on the quay they were mapped on.
    const mean = out.reduce((s, o) => s + o.x, 0) / out.length;
    expect(Math.abs(mean - 39)).toBeLessThan(1);
    // Every move stays small enough that the crane does not leave its mapped berth.
    for (const o of out) expect(o.moved).toBeLessThanOrEqual(16);
  });

  it("fuses two cranes that cannot be spread without inventing a position", () => {
    const out = separateSts([
      { x: 0, y: 0, kind: "sts" as CraneKind, merged: 1 },
      { x: 1, y: 0, kind: "sts" as CraneKind, merged: 2 },
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].merged).toBe(3);
  });

  it("pulls a crane mapped inland onto the quay and drops one far inland", () => {
    const policy = { sts: true as const, defaultSize: "large" as const, terminals: [] };
    // The quay edge sits at y = -40 with the water on the lower-y side; one point is 40 m inland of
    // it (snappable) and the other 200 m inland (not a quay crane at all).
    const geo = {
      waterDir: () => [0, -1] as [number, number],
      isWater: () => false,
      inBuilding: () => false,
      quayEdge: (x: number) =>
        x < 100 ? { x, y: -40, nx: 0, ny: -1, d: 40 } : { x, y: -200, nx: 0, ny: -1, d: 200 },
    };
    const stats = { input: 0, dropped: {} as Record<string, number>, kinds: { sts: 0, harbour: 0, heritage: 0 } };
    const out = planCranes(
      [
        { x: 0, y: 0, code: "c" },
        { x: 500, y: 0, code: "c" },
      ],
      policy,
      [],
      geo,
      stats
    );
    expect(out).toHaveLength(1);
    const standoff = quayStandoff(30.5);
    // The crane lands standoff metres inland of the edge, never in the water.
    expect(out[0].y - -40).toBeCloseTo(standoff, 1);
    expect(stats.dropped["inland-of-quay"]).toBe(1);
  });

  it("treats a thin long mapped outline as a crane row, not one crane", () => {
    expect(isCraneRow(23, 1013)).toBe(true); // Hamburg Burchardkai quay row
    expect(isCraneRow(31, 1444)).toBe(true); // Altenwerder quay row
    expect(isCraneRow(86, 74)).toBe(false); // one real STS
    // A whole yard or terminal area tagged as a crane is not one crane and is not drawn.
    expect(tooBigForOneCrane(250, 331)).toBe(true);
    expect(tooBigForOneCrane(675, 483)).toBe(true);
    expect(tooBigForOneCrane(86, 74)).toBe(false);
  });
});


describe("maritime scene cranes", () => {
  it("reports per-scene counts", () => {
    const rows = PORTS.map((id) => {
      const l = layers.get(id)!;
      return `${id}: in=${l.craneStats.input} sts=${count(id, "sts")} harbour=${count(id, "harbour")} heritage=${count(id, "heritage")} minSpacing=${minStsSpacing(l.cranes).toFixed(1)}m dropped=${JSON.stringify(l.craneStats.dropped)}`;
    });
    console.log(rows.join("\n"));
    expect(rows).toHaveLength(PORTS.length);
  });

  it("keeps every drawn quay crane at least 25 m from its neighbours", () => {
    for (const id of PORTS) {
      const spacing = minStsSpacing(layers.get(id)!.cranes);
      expect(spacing, id).toBeGreaterThanOrEqual(25);
    }
  });

  it("draws no ship-to-shore crane in Sydney Harbour", () => {
    expect(count("sydney-harbour", "sts")).toBe(0);
    // The OSM tower cranes, floor-mounted cranes and boat hoists are not drawn at all.
    expect(count("sydney-harbour")).toBeLessThanOrEqual(1);
  });

  it("draws Rotterdam's museum and harbour cranes small, not as container cranes", () => {
    expect(count("rotterdam-port", "sts")).toBe(0);
    expect(count("rotterdam-port", "heritage")).toBeGreaterThanOrEqual(8);
  });

  it("puts no container crane on HafenCity or the Elbphilharmonie", () => {
    const l = layers.get("hamburg-port")!;
    const elphi = l.projection.lonLatToWorld(9.9841, 53.5413);
    const near = l.cranes.filter((c) => c.kind === "sts" && Math.hypot(c.x - elphi.x, c.y - elphi.y) < 900);
    expect(near).toHaveLength(0);
    // Burchardkai, Tollerort, Altenwerder (HHLA) and Eurogate keep their container cranes.
    const byTerminal = (k: string) => l.cranes.filter((c) => c.kind === "sts" && c.terminal === k).length;
    expect(byTerminal("ctb")).toBeGreaterThanOrEqual(8);
    expect(byTerminal("eurogate")).toBeGreaterThanOrEqual(8);
    expect(l.cranes.filter((c) => c.terminal === "ctb").every((c) => c.livery?.key === "hhla")).toBe(true);
  });

  it("paints Busan North Port by terminal and keeps its 36 surveyed gantry cranes", () => {
    const l = layers.get("busan-north-port")!;
    expect(count("busan-north-port", "sts")).toBeGreaterThanOrEqual(30);
    const keys = new Set(l.cranes.map((c) => c.livery?.key));
    expect(keys).toEqual(new Set(["bpt-red", "bpt-blue"]));
  });

  it("paints PSA terminals in Singapore and PNIT/PNC in Busan New Port", () => {
    expect(layers.get("singapore-strait")!.cranes.every((c) => c.livery?.key === "psa")).toBe(true);
    const bnp = new Set(layers.get("busan-new-port")!.cranes.map((c) => c.livery?.key ?? "default"));
    expect(bnp.has("pnit")).toBe(true);
    expect(bnp.has("pnc")).toBe(true);
  });

  it("keeps Long Beach's untagged quay rows and drops the scattered shipyard cranes", () => {
    const l = layers.get("port-of-los-angeles")!;
    const at = (lon: number, lat: number) => l.projection.lonLatToWorld(lon, lat);
    const longBeach = at(-118.196, 33.741);
    const lb = l.cranes.filter((c) => c.kind === "sts" && Math.hypot(c.x - longBeach.x, c.y - longBeach.y) < 1200);
    expect(lb.length).toBeGreaterThanOrEqual(20);
    // Terminal Island south-west (shipyard berth): untagged cranes off any container row.
    const yard = at(-118.2695, 33.7299);
    expect(l.cranes.filter((c) => c.kind === "sts" && Math.hypot(c.x - yard.x, c.y - yard.y) < 150)).toHaveLength(0);
  });

  it("aligns cranes on one quay row in parallel", () => {
    const l = layers.get("busan-north-port")!;
    // Sinseondae west face: the north-south row east of 129.093.
    const xMin = l.projection.lonLatToWorld(129.093, 35.1).x;
    const row = l.cranes.filter((c) => c.x > xMin);
    expect(row.length).toBeGreaterThanOrEqual(8);
    const d0 = row[0];
    for (const c of row) expect(c.dx * d0.dx + c.dy * d0.dy).toBeGreaterThan(0.95);
  });

  it("only uses terminal rings that are real polygons", () => {
    for (const policy of Object.values(CRANE_POLICIES)) {
      for (const t of policy!.terminals) expect(t.ring.length, t.key).toBeGreaterThanOrEqual(4);
    }
  });
});

describe("crane models", () => {
  it("match the dimensions the renderer animates against", () => {
    for (const spec of Object.values(CRANE_SPECS)) {
      const buf = fs.readFileSync(path.join(ROOT, "public", "models", `${spec.model}.ldm`));
      const m = parseLdm(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
      expect(m.max[0]).toBeCloseTo(spec.gauge / 2 + spec.outreach, 0);
      expect(m.min[0]).toBeCloseTo(-spec.gauge / 2 - spec.backreach, 0);
      expect(Math.abs(m.max[2] - spec.apexZ)).toBeLessThan(1.5);
      // Real STS proportions: the boom reaches 50-70 m past the waterside rail.
      expect(spec.outreach).toBeGreaterThanOrEqual(50);
      expect(spec.outreach).toBeLessThanOrEqual(70);
    }
    const harbour = fs.readFileSync(path.join(ROOT, "public", "models", "crane-harbour.ldm"));
    expect(() => parseLdm(harbour.buffer.slice(harbour.byteOffset, harbour.byteOffset + harbour.byteLength))).not.toThrow();
  });
});
