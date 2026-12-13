import fs from "node:fs";
import { expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { HarborMapLayer } from "../src/renderer/map-layer";
import { getSceneManifest } from "../src/scenes/registry";

it.each(["busan-new-port", "busan-north-port"] as const)("%s: crane floodlight pools on the water sit on water, one per seaward STS", (id) => {
  const scene = getSceneManifest(id);
  const layer = new HarborMapLayer(JSON.parse(fs.readFileSync(`public/scenes/${id}/data/map-osm.json`, "utf8")), new LocalProjection(scene.bbox), scene);
  const lamps = layer.craneWaterLamps();
  const sts = layer.cranes.filter((c) => c.kind === "sts").length;
  expect(lamps.length).toBeGreaterThan(sts * 0.6);
  expect(lamps.length).toBeLessThanOrEqual(sts);
  for (const l of lamps) expect(layer.isWater(l.x, l.y)).toBe(true);
  expect(layer.craneWaterLamps()).toBe(lamps); // cached
});
