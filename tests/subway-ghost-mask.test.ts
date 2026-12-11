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

type Log = {
  strokes: number;
  cutFills: number;
  sawCut: boolean;
  strokeAfterCut: boolean;
  clipped: boolean;
  deckStrokes: number;
};

/** Records the mask pass: strokes, destination-out fills, and whether they interleave. */
function recordingCtx() {
  let op = "source-over";
  const log: Log = {
    strokes: 0,
    cutFills: 0,
    sawCut: false,
    strokeAfterCut: false,
    clipped: false,
    deckStrokes: 0,
  };
  const stack: boolean[] = [];
  const ctx = {
    save() {
      stack.push(log.clipped);
    },
    restore() {
      op = "source-over";
      const wasClipped = stack.length > 0 ? stack.pop() : false;
      log.clipped = Boolean(wasClipped);
    },
    setTransform() {},
    translate() {},
    scale() {},
    rotate() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    clip() {
      log.clipped = true;
    },
    stroke() {
      log.strokes++;
      if (log.sawCut) {
        // The only strokes allowed after a cut are the bus-deck copy, which is clipped to the deck.
        if (log.clipped) log.deckStrokes++;
        else log.strokeAfterCut = true;
      }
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
    },
    globalAlpha: 1,
    lineWidth: 1,
    lineCap: "butt",
    strokeStyle: "",
    fillStyle: "",
    setLineDash() {},
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, log };
}

/**
 * The x-ray subway is baked over the blocks with every opaque building silhouette cut out of it.
 *
 * Three earlier attempts are recorded here because each failed a review:
 * - cutting with `upVector()` inside the ground transform (that vector is already screen pixels);
 * - drawing the line in the ground bake (the block layer is a separate layer blitted over the whole
 *   frame, so every line disappeared on a city scene);
 * - leaving the Shinjuku bus deck uncut (the deck is a volume between the camera and the ground, so
 *   the span it covers has to be drawn on the deck surface, not through it).
 */
describe("masked subway ghost", () => {
  for (const id of ["seoul-station", "seoul-express-bus", "shinjuku-busta", "new-york-gct"]) {
    it(`${id}: strokes, then one destination-out pass; only the clipped deck copy may follow`, () => {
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

  it("shinjuku-busta: the bus deck is cut, then the line is redrawn clipped on the deck", () => {
    const map = load("shinjuku-busta");
    const proj = new LocalProjection(map.bbox);
    const layer = new UrbanMapLayer(map, proj);
    const cam = new DioramaCamera(proj.worldBounds);
    cam.setViewport(1600, 913);
    const { ctx, log } = recordingCtx();
    layer.drawSubwayGhostMasked(ctx, cam, { night: 0 } as unknown as ResolvedMapPalette);
    expect(log.deckStrokes).toBeGreaterThan(0);
  });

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
