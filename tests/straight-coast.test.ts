import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DioramaCamera } from "../src/core/camera";
import { LocalProjection } from "../src/core/projection";
import { reachLandEdges } from "../src/renderer/map-layer";
import { getSceneManifest } from "../src/scenes/registry";
import type { LiveSceneId } from "../src/types/diorama";

const ROOT = path.resolve(process.cwd());

/**
 * The OSM fetch closes its rings along its own clip box, so a ring can end in a perfectly straight
 * run tens of kilometres long (Panama Canal: 15.8 km along lat 8.9455, inside a view whose visible
 * height is about 7 km). The tilted ground draws that run as a ruler-straight coastline with open
 * water beyond it. `landReachM` pushes the ring's own bounding edges off-screen, which is the fix
 * Singapore Strait already uses for its fetch edge.
 */
function overview(sceneId: LiveSceneId) {
  const scene = getSceneManifest(sceneId);
  const projection = new LocalProjection(scene.bbox);
  const camera = new DioramaCamera(projection.worldBounds);
  camera.setViewport(1600, 1000);
  camera.setView(scene.view!);
  const c = projection.lonLatToWorld(scene.defaultCenter.lon, scene.defaultCenter.lat);
  camera.fitDefault(c.x, c.y, 0.88, scene.defaultZoomScale ?? 1.12);
  return { scene, projection, camera };
}

function visibleStraightRunSamples(sceneId: LiveSceneId): number {
  const map = JSON.parse(
    fs.readFileSync(path.join(ROOT, "public", "scenes", sceneId, "data", "map-osm.json"), "utf8")
  );
  const { scene, projection, camera } = overview(sceneId);
  const polys = reachLandEdges(map.layers.landPolygons, scene.landReachM ?? {}, projection);
  const mlat = 110574;
  const mlon = 111320 * Math.cos((map.bbox.minLat * Math.PI) / 180);
  let seen = 0;
  for (const poly of polys) {
    const pts = poly.pts;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const axis = Math.abs(a[0] - b[0]) < 1e-9 ? "lon" : Math.abs(a[1] - b[1]) < 1e-9 ? "lat" : null;
      if (!axis) continue;
      const km =
        axis === "lon" ? (Math.abs(a[1] - b[1]) * mlat) / 1000 : (Math.abs(a[0] - b[0]) * mlon) / 1000;
      if (km < 1) continue;
      for (let t = 0; t <= 1; t += 0.05) {
        const lon = a[0] + (b[0] - a[0]) * t;
        const lat = a[1] + (b[1] - a[1]) * t;
        const w = projection.lonLatToWorld(lon, lat);
        const s = camera.worldToScreen(w.x, w.y);
        if (s.sx > 0 && s.sx < camera.viewportW && s.sy > 0 && s.sy < camera.viewportH) seen++;
      }
    }
  }
  return seen;
}

describe("no straight coastline crosses the default view", () => {
  it("panama-canal: long ring runs stay off-screen", () => {
    // Singapore Strait pushes only its north fetch edge (landReachM n: 12000); its remaining
    // straight runs are a separate job.
    expect(visibleStraightRunSamples("panama-canal")).toBe(0);
  });

  it("Panama pushes only its south fetch edge, leaving the real coast in place", () => {
    const scene = getSceneManifest("panama-canal");
    expect(scene.landReachM?.s).toBeGreaterThanOrEqual(5000);
    expect(scene.landReachM?.n ?? 0).toBe(0);
    expect(scene.landReachM?.e ?? 0).toBe(0);
    expect(scene.landReachM?.w ?? 0).toBe(0);
  });
});
