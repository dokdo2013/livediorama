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
 * The OSM fetch closes each land ring along its own clip box. When that box sits just inside the
 * scene view, the tilted ground draws the closure as a ruler-straight coastline with open water
 * beyond it (seen in the Panama Canal, Hamburg, Hong Kong, Sydney and Singapore scenes).
 * `landReachM` pushes only the vertices on the ring's own bounding edge outward, so the closure
 * leaves the frame while every real coastline vertex stays put.
 *
 * Busan North Port is not covered: its map has several land polygons, so the union bounds that
 * `reachLandEdges` uses do not correspond to any one ring's closure run. That scene needs its map
 * data rebuilt with a tighter fetch box.
 */
function visibleLongRuns(sceneId: LiveSceneId, vw = 1600, vh = 1000): string[] {
  const scene = getSceneManifest(sceneId);
  const map = JSON.parse(
    fs.readFileSync(path.join(ROOT, "public", "scenes", sceneId, "data", "map-osm.json"), "utf8")
  );
  const projection = new LocalProjection(scene.bbox);
  const camera = new DioramaCamera(projection.worldBounds);
  camera.setViewport(vw, vh);
  camera.setView(scene.view!);
  const c = projection.lonLatToWorld(scene.defaultCenter.lon, scene.defaultCenter.lat);
  camera.fitDefault(c.x, c.y, 0.88, scene.defaultZoomScale ?? 1.12);
  const polys = reachLandEdges(map.layers.landPolygons, scene.landReachM ?? {}, projection);
  const mlat = 110574;
  const mlon = 111320 * Math.cos((map.bbox.minLat * Math.PI) / 180);
  const out: string[] = [];
  for (const poly of polys) {
    const pts = poly.pts;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const axis = Math.abs(a[0] - b[0]) < 1e-9 ? "lon" : Math.abs(a[1] - b[1]) < 1e-9 ? "lat" : null;
      if (!axis) continue;
      const km =
        axis === "lon"
          ? (Math.abs(a[1] - b[1]) * mlat) / 1000
          : (Math.abs(a[0] - b[0]) * mlon) / 1000;
      if (km < 2) continue;
      for (let t = 0; t <= 1.0001; t += 0.05) {
        const lon = a[0] + (b[0] - a[0]) * t;
        const lat = a[1] + (b[1] - a[1]) * t;
        const w = projection.lonLatToWorld(lon, lat);
        const s = camera.worldToScreen(w.x, w.y);
        if (s.sx > 0 && s.sx < vw && s.sy > 0 && s.sy < vh) {
          out.push(`${axis} ${km.toFixed(1)}km at ${lon.toFixed(4)},${lat.toFixed(4)}`);
          break;
        }
      }
    }
  }
  return out;
}

const COVERED: LiveSceneId[] = [
  "panama-canal",
  "busan-new-port",
  "hamburg-port",
  "hong-kong-port",
  "rotterdam-port",
  "sydney-harbour",
  "port-of-los-angeles",
  "shanghai-yangshan",
  "singapore-strait",
];

describe("no straight fetch-box coastline crosses the default view", () => {
  for (const id of COVERED) {
    for (const [vw, vh] of [
      [1600, 1000],
      [390, 844],
    ] as const) {
      it(`${id} ${vw}x${vh}`, () => {
        expect(visibleLongRuns(id, vw, vh)).toEqual([]);
      });
    }
  }

  it("Singapore Strait keeps its original north push and gains the east one", () => {
    const scene = getSceneManifest("singapore-strait");
    expect(scene.landReachM?.n).toBeGreaterThanOrEqual(6000);
    expect(scene.landReachM?.e).toBeGreaterThan(0);
  });
});
