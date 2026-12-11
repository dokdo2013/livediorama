import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DioramaCamera } from "../src/core/camera";
import { LocalProjection } from "../src/core/projection";
import { UrbanMapLayer, type UrbanMapData } from "../src/renderer/urban-map-layer";
import type { ResolvedMapPalette } from "../src/renderer/palette";

const ROOT = path.resolve(process.cwd());

function load(id: string): UrbanMapData {
  return JSON.parse(
    fs.readFileSync(path.join(ROOT, "public", "scenes", id, "data", "map-osm.json"), "utf8")
  ) as UrbanMapData;
}

/** Records the mask pass: strokes, then destination-out fills, and whether they interleave. */
function recordingCtx() {
  let op = "source-over";
  const log = { strokes: 0, cutFills: 0, sawCut: false, strokeAfterCut: false };
  const ctx = {
    save() {},
    restore() {
      op = "source-over";
    },
    setTransform() {},
    translate() {},
    scale() {},
    rotate() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    stroke() {
      log.strokes++;
      if (log.sawCut) log.strokeAfterCut = true;
    },
    fill() {
      if (op === "destination-out") {
        log.cutFills++;
        log.sawCut = true;
      }
    },
    get globalCompositeOperation() {
      return op;
    },
    set globalCompositeOperation(v: string) {
      op = v;
      log.cutFills += 0;
    },
    globalAlpha: 1,
    lineWidth: 1,
    lineCap: "butt",
    lineDashOffset: 0,
    strokeStyle: "",
    fillStyle: "",
    setLineDash() {},
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, log };
}

/**
 * The x-ray subway is baked over the blocks and every opaque building silhouette is cut out of it.
 *
 * Two earlier attempts are recorded here because both failed a review:
 * - drawing the line in the ground bake (blocks are a separate layer blitted over the whole frame,
 *   so every line disappeared on a city scene);
 * - cutting with a world-space `up` vector inside the ground transform (the vector is already in
 *   screen pixels, so the cut shapes were nonsense and lines vanished on open road).
 */
describe("masked subway ghost", () => {
  for (const id of ["seoul-station", "seoul-express-bus", "shinjuku-busta", "new-york-gct"]) {
    it(`${id}: strokes first, then one destination-out pass, no stroke after a cut`, () => {
      const map = load(id);
      if ((map.layers.subwayTracks ?? []).length === 0) return;
      const proj = new LocalProjection(map.bbox);
      const layer = new UrbanMapLayer(map, proj);
      const cam = new DioramaCamera(proj.worldBounds);
      cam.setViewport(1600, 913);
      const { ctx, log } = recordingCtx();
      layer.drawSubwayGhostMasked(ctx, cam, { night: 0 } as unknown as ResolvedMapPalette);
      expect(log.strokes).toBeGreaterThan(0);
      expect(log.cutFills).toBeGreaterThan(0);
      expect(log.strokeAfterCut).toBe(false);
    });
  }

  it("occluders are painted opaque bodies only, and reach towers the old radius ignored", () => {
    const map = load("seoul-station");
    const layer = new UrbanMapLayer(map, new LocalProjection(map.bbox));
    const internals = layer as unknown as {
      ghostOccluders(): {
        cx: number;
        cy: number;
        height: number;
        area: number;
        underViaduct?: boolean;
        overTrack?: boolean;
        hallRoof?: unknown;
        canopy?: boolean;
      }[];
      subwayTracks: { pts: [number, number][] }[];
    };
    const occ = internals.ghostOccluders();
    expect(occ.length).toBeGreaterThan(0);
    for (const b of occ) {
      expect(b.underViaduct).not.toBe(true);
      expect(b.overTrack).not.toBe(true);
      expect(b.hallRoof).toBeFalsy();
      expect(b.height).toBeGreaterThanOrEqual(12);
      if (b.canopy) expect(b.height).toBeGreaterThanOrEqual(12);
    }
    const distanceToTracks = (x: number, y: number): number => {
      let best = Infinity;
      for (const tr of internals.subwayTracks) {
        for (const p of tr.pts) best = Math.min(best, Math.hypot(p[0] - x, p[1] - y));
      }
      return best;
    };
    const beyondOldReach = occ.filter(
      (b) => b.height >= 30 && distanceToTracks(b.cx, b.cy) > Math.sqrt(b.area) * 0.8 + 6
    );
    expect(beyondOldReach.length).toBeGreaterThan(0);
  });
});
