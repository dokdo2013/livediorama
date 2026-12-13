import fs from "node:fs";
import { expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { DioramaCamera } from "../src/core/camera";
import { HarborMapLayer } from "../src/renderer/map-layer";
import { getSceneManifest } from "../src/scenes/registry";

// The reflection has to read as a patch on the water, not a column. Two rejections shaped this:
// a seaward run read as a vertical pillar, and a "toward the viewer" run vanished wherever the water is
// on the far side of the quay. The drawn run is now capped by its length on screen.
it("busan-new-port: drawn reflections stay on water and short on screen", () => {
  const scene = getSceneManifest("busan-new-port");
  const projection = new LocalProjection(scene.bbox);
  const layer = new HarborMapLayer(JSON.parse(fs.readFileSync("public/scenes/busan-new-port/data/map-osm.json", "utf8")), projection, scene);
  const camera = new DioramaCamera(projection.worldBounds);
  camera.setViewport(2000, 1113);
  camera.setView(scene.view!);
  const c = projection.lonLatToWorld(scene.defaultCenter.lon, scene.defaultCenter.lat);
  camera.fitDefault(c.x, c.y, 1.5, scene.defaultZoomScale);
  const runs = layer.craneReflectionRuns(camera);
  expect(runs.length).toBeGreaterThan(2);
  for (const r of runs) {
    for (let t = 0; t <= 1.0001; t += 0.25) {
      expect(layer.isWater(r.x0 + (r.x1 - r.x0) * t, r.y0 + (r.y1 - r.y0) * t)).toBe(true);
    }
    const a = camera.worldToScreen(r.x0, r.y0);
    const b = camera.worldToScreen(r.x1, r.y1);
    expect(Math.hypot(b.sx - a.sx, b.sy - a.sy)).toBeLessThanOrEqual(47);
  }
});
