import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { HarborMapLayer } from "../src/renderer/map-layer";
import { LocalProjection } from "../src/core/projection";
import { getSceneManifest } from "../src/scenes/registry";
import { parseLdm } from "../src/renderer/models/ldm";
import type { OsmMapData } from "../src/types/diorama";

describe("yard equipment meshes are connected", () => {
  it("assigns verified RTG and ARMG meshes in Busan New Port, no straddle mesh", () => {
    const scene = getSceneManifest("busan-new-port");
    const data = JSON.parse(fs.readFileSync("public/scenes/busan-new-port/data/map-osm.json", "utf8")) as OsmMapData;
    const layer = new HarborMapLayer(data, new LocalProjection(scene.bbox), scene);
    const kinds = new Set(layer.yardGantryPrisms.map((p) => p.gantry?.model));
    expect(kinds.has("yard-rtg")).toBe(true);
    expect(kinds.has("yard-straddle")).toBe(false);
    // Every Busan New Port stacking-crane yard is surveyed: BNCT pink ARMG, BCT and DGT orange ARMG.
    expect(kinds.has("yard-bnct-armg")).toBe(true);
    expect(kinds.has("yard-dgt-armg")).toBe(true);
    expect(kinds.has(undefined)).toBe(false);
  });
  it("preserves nominal girder height rather than shrinking to machinery-house bounds", () => {
    const bytes = fs.readFileSync("public/models/yard-rtg.ldm");
    const model = parseLdm(Uint8Array.from(bytes).buffer);
    expect(model.height).toBe(18);
    expect(model.max[2]).toBeCloseTo(20.6);
    const scaleZ = 18 / model.height;
    expect(15.5 * scaleZ - 5 * 2.9).toBeGreaterThanOrEqual(1);
    expect(15.5 * 18 / model.max[2]).toBeLessThan(5 * 2.9);
  });
  it("both referenced models have finite dimensions and distinct cab/tyre materials", () => {
    for (const name of ["yard-rtg", "yard-straddle"]) {
      const bytes = fs.readFileSync(`public/models/${name}.ldm`);
      const model = parseLdm(Uint8Array.from(bytes).buffer);
      expect(model.length).toBeGreaterThan(0);
      expect(model.width).toBeGreaterThan(0);
      expect(model.height).toBeGreaterThan(10);
      expect(model.vertexCount).toBeGreaterThan(100);
      expect(model.slots.map((s) => s.name)).toEqual(expect.arrayContaining(["frame", "house", "dark"]));
    }
  });
});
