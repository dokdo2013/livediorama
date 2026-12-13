import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { HarborMapLayer } from "../src/renderer/map-layer";
import { getSceneManifest } from "../src/scenes/registry";

// Minor streets (town lanes, terminal back roads) got their own sparser lamps after #857 lit the
// main roads only (#858, #862 reviews: "most roads are dark").
describe("street lamps on the minor streets", () => {
  // Only Busan New Port carries the OSM minor-street layer (scripts/add_minor_roads.py).
for (const id of ["busan-new-port"] as const) {
    it(`${id}: lights the minor grid, stays bounded, keeps lamps off water`, () => {
      const scene = getSceneManifest(id);
      const layer = new HarborMapLayer(JSON.parse(fs.readFileSync(`public/scenes/${id}/data/map-osm.json`, "utf8")), new LocalProjection(scene.bbox), scene);
      expect(layer.minorRoads.length).toBeGreaterThan(10);
      expect(layer.streetLamps.length).toBeLessThanOrEqual(3300);
      for (const [x, y] of layer.streetLamps) expect(layer.isWater(x, y)).toBe(false);
      // At least one lamp within 120 m of most minor-road vertices' neighbourhood: sample lane points.
      let lit = 0;
      let sampled = 0;
      for (const rd of layer.minorRoads.slice(0, 60)) {
        const mid = rd.pts[Math.floor(rd.pts.length / 2)];
        sampled++;
        if (layer.streetLamps.some(([x, y]) => Math.hypot(x - mid[0], y - mid[1]) < 130)) lit++;
      }
      expect(lit / sampled).toBeGreaterThan(0.5);
    });
  }
});
