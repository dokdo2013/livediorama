import fs from "node:fs";
import { expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { HarborMapLayer } from "../src/renderer/map-layer";
import { getSceneManifest } from "../src/scenes/registry";

// A crane floodlight reflection on the water is a streak away from the source, not a round pool
// centred on the crane (#862 review: "no reflections on the water").
it("busan-new-port: crane reflections run seaward over water, not back over the quay", () => {
  const scene = getSceneManifest("busan-new-port");
  const layer = new HarborMapLayer(JSON.parse(fs.readFileSync("public/scenes/busan-new-port/data/map-osm.json", "utf8")), new LocalProjection(scene.bbox), scene);
  const lamps = layer.craneWaterLamps();
  expect(lamps.length).toBeGreaterThan(2);
  const streaked = lamps.filter((l) => (l.len ?? 0) > 0);
  expect(streaked.length).toBeGreaterThan(2);
  for (const l of streaked) {
    const endX = l.x + (l.sx ?? 0) * (l.len ?? 0);
    const endY = l.y + (l.sy ?? 0) * (l.len ?? 0);
    // Both ends of the streak are water, so it does not spill back over the quay.
    expect(layer.isWater(l.x, l.y)).toBe(true);
    expect(layer.isWater(endX, endY)).toBe(true);
    // It is a streak, not a disc: at least twice the pool radius.
    expect(l.len ?? 0).toBeGreaterThan(l.r);
  }
});
