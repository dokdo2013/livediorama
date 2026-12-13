import fs from "node:fs";
import { expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { HarborMapLayer } from "../src/renderer/map-layer";
import { getSceneManifest } from "../src/scenes/registry";

// A crane floodlight reflection is the light that falls on water: it must start and end on water and
// must not be drawn over the quay or the stacks (#864 preview: "hard-edged shapes, one on land").
it("busan-new-port: every crane reflection run lies entirely on water", () => {
  const scene = getSceneManifest("busan-new-port");
  const layer = new HarborMapLayer(JSON.parse(fs.readFileSync("public/scenes/busan-new-port/data/map-osm.json", "utf8")), new LocalProjection(scene.bbox), scene);
  const runs = layer.craneWaterLamps();
  expect(runs.length).toBeGreaterThan(2);
  for (const r of runs) {
    expect(layer.isWater(r.x0, r.y0)).toBe(true);
    expect(layer.isWater(r.x1, r.y1)).toBe(true);
    // Sample the whole run, so a spur that crosses the quay edge is caught.
    for (let t = 0; t <= 1.0001; t += 0.1) {
      expect(layer.isWater(r.x0 + (r.x1 - r.x0) * t, r.y0 + (r.y1 - r.y0) * t)).toBe(true);
    }
    expect(Math.hypot(r.x1 - r.x0, r.y1 - r.y0)).toBeGreaterThan(30);
  }
  expect(layer.craneWaterLamps()).toBe(runs); // computed once
});
