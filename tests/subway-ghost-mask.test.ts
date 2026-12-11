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

/** A 2D context that only records what the masked ghost pass asks of it. */
function recordingCtx() {
  const log = { strokes: 0, cutFills: 0, opsSeen: new Set<string>(), strokeAfterCut: false };
  let op = "source-over";
  const ctx = {
    save() {},
    restore() {
      op = "source-over";
    },
    setTransform() {},
    transform() {},
    translate() {},
    scale() {},
    rotate() {},
    setLineDash() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    stroke() {
      log.strokes++;
      if (op === "destination-out") log.strokeAfterCut = true;
    },
    fill() {
      if (op === "destination-out") log.cutFills++;
    },
    get globalCompositeOperation() {
      return op;
    },
    set globalCompositeOperation(v: string) {
      op = v;
      log.opsSeen.add(v);
    },
    globalAlpha: 1,
    lineWidth: 1,
    lineCap: "butt",
    strokeStyle: "",
    fillStyle: "",
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, log };
}

/**
 * The x-ray subway used to be cut per point, against buildings within `sqrt(area) * 0.8 + 6` m and
 * nearer by centroid depth. Reviews of Seoul Station, the Express Bus Terminal and Shinjuku kept
 * finding dashes on walls and roofs, because a tall tower screens ground well beyond that radius.
 * The ordinary view now bakes the lines and cuts every nearby building silhouette out of the layer.
 */
describe("masked subway ghost", () => {
  for (const id of ["seoul-station", "seoul-express-bus", "shinjuku-busta"]) {
    it(`${id}: strokes the lines, then cuts building silhouettes with destination-out`, () => {
      const map = load(id);
      if ((map.layers.subwayTracks ?? []).length === 0) return;
      const proj = new LocalProjection(map.bbox);
      const layer = new UrbanMapLayer(map, proj);
      const cam = new DioramaCamera(proj.worldBounds);
      const { ctx, log } = recordingCtx();
      layer.drawSubwayGhostMasked(ctx, cam, { night: 0 } as unknown as ResolvedMapPalette);
      expect(log.strokes).toBeGreaterThan(0);
      expect(log.opsSeen.has("destination-out")).toBe(true);
      expect(log.cutFills).toBeGreaterThan(0);
      // The cut comes after every stroke, otherwise a later line would be painted over a roof again.
      expect(log.strokeAfterCut).toBe(false);
    });
  }

  it("seoul-station: the occluder set reaches tall buildings the old radius ignored", () => {
    const map = load("seoul-station");
    const layer = new UrbanMapLayer(map, new LocalProjection(map.bbox));
    const internals = layer as unknown as {
      ghostOccluders(): { cx: number; cy: number; height: number; area: number }[];
      subwayTracks: { pts: [number, number][] }[];
    };
    const occ = internals.ghostOccluders();
    expect(occ.length).toBeGreaterThan(0);
    const nearestTrack = (x: number, y: number): number => {
      let best = Infinity;
      for (const tr of internals.subwayTracks) for (const p of tr.pts) best = Math.min(best, Math.hypot(p[0] - x, p[1] - y));
      return best;
    };
    const beyondOldReach = occ.filter((b) => b.height >= 30 && nearestTrack(b.cx, b.cy) > Math.sqrt(b.area) * 0.8 + 6);
    expect(beyondOldReach.length).toBeGreaterThan(0);
  });

  it("never cuts with a building the block pass does not paint (under a viaduct, glazed hall)", () => {
    for (const id of ["shinjuku-busta", "tokyo-station", "seoul-station"]) {
      const map = load(id);
      const layer = new UrbanMapLayer(map, new LocalProjection(map.bbox));
      const occ = (layer as unknown as {
        ghostOccluders(): { underViaduct?: boolean; overTrack?: boolean; hallRoof?: unknown; height: number }[];
      }).ghostOccluders();
      for (const b of occ) {
        expect(b.underViaduct, id).not.toBe(true);
        expect(b.overTrack, id).not.toBe(true);
        expect(b.hallRoof, id).toBeFalsy();
        expect(b.height, id).toBeGreaterThanOrEqual(12);
      }
    }
  });
});
