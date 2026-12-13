import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { HarborMapLayer } from "../src/renderer/map-layer";
import { getSceneManifest } from "../src/scenes/registry";

// Street lamps walk the road length instead of sitting on sparse OSM vertices (#857).
describe("street lamps along the drivable roads", () => {
  for (const id of ["busan-new-port", "busan-north-port", "hamburg-port", "singapore-strait"] as const) {
    it(`${id}: no long unlit road, no lamp on water, bounded count`, () => {
      const scene = getSceneManifest(id);
      const layer = new HarborMapLayer(JSON.parse(fs.readFileSync(`public/scenes/${id}/data/map-osm.json`, "utf8")), new LocalProjection(scene.bbox), scene);
      const lamps = layer.streetLamps;
      expect(lamps.length).toBeLessThanOrEqual(2600);
      for (const [x, y] of lamps) expect(layer.isWater(x, y)).toBe(false);
      const roadM = layer.roadChains.filter((c) => c.cum[c.cum.length - 1] >= 180).reduce((s, c) => s + c.cum[c.cum.length - 1], 0);
      // On average at least one lamp per 150 m of road (Busan New Port had one per ~400 m before #857).
      expect(lamps.length).toBeGreaterThan(roadM / 150);
    });
  }
});
