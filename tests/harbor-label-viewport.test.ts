import fs from "node:fs";
import { expect, it } from "vitest";
import { DioramaCamera, FLAT_VIEW } from "../src/core/camera";
import { LocalProjection } from "../src/core/projection";
import { HarborMapLayer } from "../src/renderer/map-layer";
import { resolvePalette } from "../src/renderer/palette";
import { getSceneManifest } from "../src/scenes/registry";
import type { OsmMapData } from "../src/types/diorama";

it("draws the HPNT label only when the entire landmark label fits", () => {
  const scene = getSceneManifest("busan-new-port");
  const map = JSON.parse(fs.readFileSync("public/scenes/busan-new-port/data/map-osm.json", "utf8")) as OsmMapData;
  const hpnt = map.landmarks.find((l) => l.id === "hpnt-terminal")!;
  const proj = new LocalProjection(scene.bbox);
  const anchor = proj.lonLatToWorld(hpnt.lon, hpnt.lat);
  const layer = new HarborMapLayer({ ...map, landmarks: [hpnt] }, proj, scene);
  const labels: string[] = [];
  const noop = () => undefined;
  const ctx = new Proxy({ fillText: (text: string) => labels.push(text), measureText: () => ({ width: 100 }),
    createRadialGradient: () => ({ addColorStop: noop }), createLinearGradient: () => ({ addColorStop: noop }) },
  { get: (obj, key) => Reflect.get(obj, key) ?? noop }) as unknown as CanvasRenderingContext2D;
  const drawAt = (sx: number, sy: number) => {
    labels.length = 0;
    const z = 0.139;
    const camera = new DioramaCamera(proj.worldBounds, { initialX: anchor.x - (sx - 533.5) / z,
      initialY: anchor.y - (sy - 665) / z, initialZoom: z });
    camera.setViewport(1067, 1330);
    camera.setView(FLAT_VIEW);
    layer.drawOverhead(ctx, camera, resolvePalette({ night: 0, dusk: 0 }), 1, { dx: 0, dy: 0, strength: 0 });
    return labels.some((l) => l.includes("HPNT"));
  };
  expect(drawAt(990, 872)).toBe(true);
  expect(drawAt(1050, 872)).toBe(false);
  expect(drawAt(30, 872)).toBe(false);
  expect(drawAt(990, 6)).toBe(false);
  expect(drawAt(990, 1324)).toBe(false);
});
