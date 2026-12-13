import fs from "node:fs";
import { expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { HarborMapLayer } from "../src/renderer/map-layer";
import { getSceneManifest } from "../src/scenes/registry";

// #843 added a pool per seaward quay crane; #864 turned it into the run of water the light falls on.
it.each(["busan-new-port", "busan-north-port"] as const)("%s: one reflection run per seaward STS, cached", (id) => {
  const scene = getSceneManifest(id);
  const layer = new HarborMapLayer(JSON.parse(fs.readFileSync(`public/scenes/${id}/data/map-osm.json`, "utf8")), new LocalProjection(scene.bbox), scene);
  const runs = layer.craneWaterLamps();
  const sts = layer.cranes.filter((c) => c.kind === "sts").length;
  expect(runs.length).toBeGreaterThan(sts * 0.5);
  expect(runs.length).toBeLessThanOrEqual(sts);
  for (const r of runs) expect(layer.isWater((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2)).toBe(true);
  expect(layer.craneWaterLamps()).toBe(runs);
});
