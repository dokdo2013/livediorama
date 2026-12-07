import { describe, expect, it } from "vitest";
import { DioramaCamera } from "../src/core/camera";
import { LocalProjection } from "../src/core/projection";
import { PRISM_MIN_ZOOM } from "../src/renderer/map-layer";
import { getSceneManifest } from "../src/scenes/registry";
import type { LiveSceneId } from "../src/types/diorama";

function overviewZoom(id: LiveSceneId, w: number, h: number): number {
  const scene = getSceneManifest(id);
  const projection = new LocalProjection(scene.bbox);
  const camera = new DioramaCamera(projection.worldBounds);
  camera.setViewport(w, h);
  camera.setView(scene.view!);
  const c = projection.lonLatToWorld(scene.defaultCenter.lon, scene.defaultCenter.lat);
  camera.fitDefault(c.x, c.y, 0.88, scene.defaultZoomScale ?? 1.12);
  return camera.zoom;
}

const SCENES: LiveSceneId[] = [
  "busan-new-port",
  "busan-north-port",
  "hamburg-port",
  "rotterdam-port",
  "new-york-gct",
  "tokyo-station",
  "sydney-harbour",
  "shanghai-yangshan",
];

describe("overview draws buildings", () => {
  it("every maritime and rail scene draws its building prisms at its own overview zoom", () => {
    // Desktop, phone portrait and a large window: the prisms must draw on all of them.
    for (const [w, h] of [
      [1600, 1000],
      [390, 844],
      [2560, 1400],
    ] as const) {
      for (const id of SCENES) {
        const z = overviewZoom(id, w, h);
        expect(z, `${id} ${w}x${h}`).toBeGreaterThan(PRISM_MIN_ZOOM);
      }
    }
  });

  it("keeps the threshold low enough for a 5 m shed to be a visible sliver", () => {
    // heightScale() lifts buildings at low zoom, so 5 m * 1.7 * 0.06 is still over a quarter pixel.
    expect(PRISM_MIN_ZOOM * 5 * 1.7).toBeGreaterThan(0.25);
    expect(PRISM_MIN_ZOOM).toBeLessThan(0.1);
  });
});
