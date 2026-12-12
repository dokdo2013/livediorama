import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { HarborMapLayer } from "../src/renderer/map-layer";
import { LocalProjection } from "../src/core/projection";
import { getSceneManifest } from "../src/scenes/registry";
import { pointInPolygon, type Pt } from "../src/renderer/diorama/geometry";
import type { LiveSceneId, OsmMapData } from "../src/types/diorama";

function interior(ring: Pt[]): Pt | null {
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
  for (let iy = 1; iy < 20; iy++) for (let ix = 1; ix < 20; ix++) {
    const p: Pt = [Math.min(...xs) + (Math.max(...xs) - Math.min(...xs)) * ix / 20,
      Math.min(...ys) + (Math.max(...ys) - Math.min(...ys)) * iy / 20];
    if (pointInPolygon(p[0], p[1], ring)) return p;
  }
  return null;
}

describe("water multipolygon island holes", () => {
  for (const id of ["port-of-los-angeles", "panama-canal", "sydney-harbour", "hong-kong-port", "rotterdam-port", "singapore-strait", "hamburg-port"] as LiveSceneId[]) {
    it(`${id}: known solid island interiors are not classified as navigable water`, () => {
      const data = JSON.parse(fs.readFileSync(`public/scenes/${id}/data/map-osm.json`, "utf8")) as OsmMapData;
      const scene = getSceneManifest(id), projection = new LocalProjection(scene.bbox);
      const layer = new HarborMapLayer(data, projection, scene);
      let checked = 0;
      for (const water of data.layers.waterPolygons ?? []) for (const hole of water.holes ?? []) {
        const p = interior(hole);
        if (!p) continue;
        const w = projection.lonLatToWorld(p[0], p[1]);
        // Assert only holes also marked solid by the independently built berth shoreline index.
        if (!layer.shoreIndex.isLand(w.x, w.y)) continue;
        checked++;
        expect(layer.isWater(w.x, w.y), `${id} hole at ${p.join(",")}`).toBe(false);
      }
      expect(checked).toBeGreaterThan(0);
    });
  }
});
