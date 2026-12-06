import { describe, expect, it } from "vitest";
import { DioramaCamera } from "../src/core/camera";

/**
 * The old-station mesh is a screen-space sprite blitted inside the world-ground transform.
 * These checks pin that transform: the sprite has to sit on the mapped point without picking up
 * the camera's ground rotation or tilt, otherwise the landmark slides off its outline or shears.
 */
function makeCamera(headingDeg: number, tiltDeg: number): DioramaCamera {
  const cam = new DioramaCamera(
    { minX: -1400, maxX: 1400, minY: -1200, maxY: 1200, width: 2800, height: 2400 },
    { initialX: 0, initialY: 0, initialZoom: 0.4 }
  );
  cam.setViewport(1200, 800);
  cam.setView({ headingDeg, tiltDeg });
  return cam;
}

/**
 * World point the blit puts a sprite-local offset at: the ctx transform is
 * translate(anchor), rotate(-rotation), scale(1, 1/pitch), so a local (lx, ly) becomes
 * anchor + R(-rotation) * (lx, ly / pitch).
 */
function worldOfLocal(cam: DioramaCamera, ax: number, ay: number, lx: number, ly: number) {
  const c = Math.cos(-cam.rotation);
  const s = Math.sin(-cam.rotation);
  return { x: ax + lx * c - (ly / cam.pitch) * s, y: ay + lx * s + (ly / cam.pitch) * c };
}

describe("landmark sprite placement", () => {
  const anchor = { x: 11.6, y: -267.9 };

  for (const [heading, tilt] of [
    [344, 45],
    [0, 45],
    [90, 60],
    [200, 30],
  ] as const) {
    it(`keeps one sprite metre equal to one drawn metre at heading ${heading} tilt ${tilt}`, () => {
      const cam = makeCamera(heading, tilt);
      const base = cam.worldToScreen(anchor.x, anchor.y);
      for (const [lx, ly] of [
        [10, 0],
        [0, 10],
        [-10, 0],
        [0, -10],
      ] as const) {
        const w = worldOfLocal(cam, anchor.x, anchor.y, lx, ly);
        const p = cam.worldToScreen(w.x, w.y);
        // Screen x and y are the sprite's own axes: no rotation, no tilt, no shear.
        expect(p.sx - base.sx).toBeCloseTo(lx * cam.zoom, 6);
        expect(p.sy - base.sy).toBeCloseTo(ly * cam.zoom, 6);
      }
    });
  }

  it("centres the sprite on the anchor, so the mapped point stays under the dome", () => {
    const cam = makeCamera(344, 45);
    const centre = cam.worldToScreen(anchor.x, anchor.y);
    const w = worldOfLocal(cam, anchor.x, anchor.y, 0, 0);
    const p = cam.worldToScreen(w.x, w.y);
    expect(p.sx).toBeCloseTo(centre.sx, 6);
    expect(p.sy).toBeCloseTo(centre.sy, 6);
  });
});
