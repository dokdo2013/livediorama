import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { DioramaCamera } from "../src/core/camera";
import { UrbanMapLayer, type UrbanMapData } from "../src/renderer/urban-map-layer";
import { resolvePalette } from "../src/renderer/palette";

/** Canvas stub: every method is a no-op, every property write is accepted. */
function stubCtx(): CanvasRenderingContext2D {
  const ctx = new Proxy({} as Record<string | symbol, unknown>, {
    get: (t, k) => {
      if (k === "measureText") return () => ({ width: 20 });
      return k in t ? t[k] : () => undefined;
    },
    set: (t, k, v) => {
      t[k] = v;
      return true;
    },
  });
  return ctx as unknown as CanvasRenderingContext2D;
}

type DrawPalette = Parameters<UrbanMapLayer["drawStatic"]>[2];

describe("static bake cost with a real city", () => {
  // The bundles now hold 1,300 to 3,000 buildings instead of the old 340 cap. The static layer
  // bakes once per camera/light signature, so the whole city has to fit in one bake.
  for (const scene of ["new-york-gct", "zurich-hb", "tokyo-station", "london-st-pancras"]) {
    it(`${scene}: ground, blocks and roofs bake once inside the frame budget`, () => {
      const map = JSON.parse(
        fs.readFileSync(`public/scenes/${scene}/data/map-osm.json`, "utf8")
      ) as UrbanMapData;
      const layer = new UrbanMapLayer(map, new LocalProjection(map.bbox));
      const camera = new DioramaCamera({
        minX: -3000,
        maxX: 3000,
        minY: -3000,
        maxY: 3000,
        width: 6000,
        height: 6000,
      });
      camera.setViewport(1280, 800);
      const palette: DrawPalette = resolvePalette({ night: 0, dusk: 0 }) as DrawPalette;
      const ctx = stubCtx();
      const parts = ["ground", "blocks", "roofs"] as const;
      for (const part of parts) layer.drawStatic(ctx, camera, palette, undefined, part);
      const t0 = performance.now();
      for (let i = 0; i < 3; i++) {
        for (const part of parts) layer.drawStatic(ctx, camera, palette, undefined, part);
      }
      const ms = (performance.now() - t0) / 3;
      const n = (map.layers.buildings ?? []).length;
      console.log(`${scene}: ${n} buildings, one full bake ${ms.toFixed(1)} ms`);
      // A rebuilt cache must not stall a frame budget by an order of magnitude.
      expect(ms).toBeLessThan(900);
    });
  }
});
