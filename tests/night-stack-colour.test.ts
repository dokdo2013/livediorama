import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { HarborMapLayer } from "../src/renderer/map-layer";
import { getSceneManifest } from "../src/scenes/registry";

// Every generated yard block keeps its own colour at night (#862 review: PNIT stacks all turned blue).
describe("night yard blocks keep their colours", () => {
  for (const id of ["busan-new-port", "busan-north-port"] as const) {
    it(`${id}: most plain blocks carry more than one colour`, () => {
      const scene = getSceneManifest(id);
      const layer = new HarborMapLayer(JSON.parse(fs.readFileSync(`public/scenes/${id}/data/map-osm.json`, "utf8")), new LocalProjection(scene.bbox), scene);
      const plain = layer.yardBlockPrisms.filter((p) => !p.stripes);
      expect(plain.length).toBeGreaterThan(50);
      const colours = new Set(plain.map((p) => p.color));
      expect(colours.size).toBeGreaterThan(Math.min(8, plain.length / 4));
    });
  }
});
