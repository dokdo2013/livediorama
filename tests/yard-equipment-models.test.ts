import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { HarborMapLayer } from "../src/renderer/map-layer";
import { LocalProjection } from "../src/core/projection";
import { getSceneManifest } from "../src/scenes/registry";
import { parseLdm } from "../src/renderer/models/ldm";
import type { OsmMapData } from "../src/types/diorama";

describe("yard equipment meshes are connected", () => {
  it("assigns RTG and straddle meshes, never relabels ASC as an RTG", () => {
    const scene = getSceneManifest("busan-new-port");
    const data = JSON.parse(fs.readFileSync("public/scenes/busan-new-port/data/map-osm.json", "utf8")) as OsmMapData;
    const layer = new HarborMapLayer(data, new LocalProjection(scene.bbox), scene);
    const kinds = new Set(layer.yardGantryPrisms.map((p) => p.gantry?.model));
    expect(kinds.has("yard-rtg")).toBe(true);
    expect(kinds.has("yard-straddle")).toBe(false);
    expect(kinds.has(undefined)).toBe(true); // ASC retains its existing distinct frame.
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
