import fs from "node:fs";
import { expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { DioramaCamera } from "../src/core/camera";
import { HarborMapLayer } from "../src/renderer/map-layer";
import { getSceneManifest } from "../src/scenes/registry";

// The reflection must lie on water between the light and the viewer, not beyond the crane and not over
// the quay. The #864 close-zoom review rejected a seaward run that read as a vertical pillar.
it("busan-new-port: the drawn reflection run stays on water toward the camera", () => {
  const scene = getSceneManifest("busan-new-port");
  const projection = new LocalProjection(scene.bbox);
  const layer = new HarborMapLayer(JSON.parse(fs.readFileSync("public/scenes/busan-new-port/data/map-osm.json", "utf8")), projection, scene);
  const camera = new DioramaCamera(projection.worldBounds);
  camera.setViewport(2000, 1113);
  camera.setView(scene.view!);
  const c = projection.lonLatToWorld(scene.defaultCenter.lon, scene.defaultCenter.lat);
  camera.fitDefault(c.x, c.y, 1.5, scene.defaultZoomScale);
  const down = camera.toScreenGround(0, 1);
  const run = layer.craneReflectionRuns(camera);
  expect(run.length).toBeGreaterThan(2);
  for (const r of run) {
    // Every sampled point of the drawn run is water.
    for (let t = 0; t <= 1.0001; t += 0.25) {
      expect(layer.isWater(r.x0 + (r.x1 - r.x0) * t, r.y0 + (r.y1 - r.y0) * t)).toBe(true);
    }
    // And it heads toward the viewer: positive dot product with the screen-down ground vector.
    const dot = (r.x1 - r.x0) * down.x + (r.y1 - r.y0) * down.y;
    expect(dot).toBeGreaterThanOrEqual(0);
  }
});
