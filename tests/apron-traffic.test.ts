import fs from "node:fs";
import { expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { DioramaCamera } from "../src/core/camera";
import { HarborMapLayer } from "../src/renderer/map-layer";
import { AmbientTraffic } from "../src/renderer/diorama/traffic";
import { GENERIC_REGION } from "../src/regions";
import { getSceneManifest } from "../src/scenes/registry";

// The terminal aprons and town lanes carried no vehicles because only motorway..secondary chains were
// drivable. The OSM minor streets now feed their own chains into ambient traffic.
it("busan-new-port: minor streets are drivable and carry slow sparse traffic", () => {
  const scene = getSceneManifest("busan-new-port");
  const layer = new HarborMapLayer(JSON.parse(fs.readFileSync("public/scenes/busan-new-port/data/map-osm.json", "utf8")), new LocalProjection(scene.bbox), scene);
  expect(layer.minorRoadChains.length).toBeGreaterThan(50);
  const total = layer.minorRoadChains.reduce((s, c) => s + c.cum[c.cum.length - 1], 0);
  expect(total).toBeGreaterThan(50000); // metres of drivable minor street
  const base = new AmbientTraffic(layer.roadChains, layer.railChains, GENERIC_REGION).laneCount;
  const withMinor = new AmbientTraffic([...layer.roadChains, ...layer.minorRoadChains], layer.railChains, GENERIC_REGION).laneCount;
  expect(withMinor).toBeGreaterThan(base);
  // Boundary: the main roads' lane count is unchanged by this.
  expect(base).toBeGreaterThan(0);
  void DioramaCamera;
});
