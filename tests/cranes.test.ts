import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import {
  CRANE_SPECS,
  classifyCrane,
  mergeCranes,
  minStsSpacing,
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
