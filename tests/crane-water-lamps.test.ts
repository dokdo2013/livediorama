import fs from "node:fs";
import { expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { HarborMapLayer } from "../src/renderer/map-layer";
import { getSceneManifest } from "../src/scenes/registry";

// #843 added a pool per seaward quay crane; #864 turned it into the water the light actually falls on.
it.each(["busan-new-port", "busan-north-port"] as const)("%s: a reflection run per seaward STS, cached", (id) => {
  const scene = getSceneManifest(id);
  const layer = new HarborMapLayer(JSON.parse(fs.readFileSync(`public/scenes/${id}/data/map-osm.json`, "utf8")), new LocalProjection(scene.bbox), scene);
  const runs = layer.craneWaterLamps();
  const sts = layer.cranes.filter((c) => c.kind === "sts").length;
  expect(runs.length).toBeGreaterThan(sts * 0.5);
  expect(runs.length).toBeLessThanOrEqual(sts);
  for (const r of runs) {
    expect(layer.isWater(r.x, r.y)).toBe(true);
    expect(Math.max(r.fwd, r.back)).toBeGreaterThan(0);
  }
  expect(layer.craneWaterLamps()).toBe(runs);
});
