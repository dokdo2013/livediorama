import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { TERRAIN_MARGIN_FRAC } from "../src/renderer/map-layer";
import { getSceneManifest } from "../src/scenes/registry";
import type { LiveSceneId } from "../src/types/diorama";

const ROOT = path.resolve(process.cwd());
const EARTH = 6371000;

/**
 * `landReachM` pushes a scene's fetch-box edge off-screen so a straight fake coastline stops
 * crossing the frame. The relief overlay has to reach at least as far: it used to stop at the bbox
 * grown by TERRAIN_MARGIN_FRAC, which left a straight diagonal where the pushed land continued
 * (the Hong Kong east corner in the 2026-12-07 review).
 */
describe("terrain overlay covers the pushed land", () => {
  const SCENES: LiveSceneId[] = [
    "panama-canal",
    "busan-new-port",
    "hamburg-port",
    "hong-kong-port",
    "sydney-harbour",
    "port-of-los-angeles",
    "singapore-strait",
  ];

  for (const id of SCENES) {
    it(`${id}: the overlay reaches past every pushed edge`, () => {
      const scene = getSceneManifest(id);
      const map = JSON.parse(
        fs.readFileSync(path.join(ROOT, "public", "scenes", id, "data", "map-osm.json"), "utf8")
      ) as { bbox: { minLat: number; minLon: number; maxLat: number; maxLon: number } };
      const midLat = (map.bbox.minLat + map.bbox.maxLat) / 2;
      const widthM = (map.bbox.maxLon - map.bbox.minLon) * EARTH * (Math.PI / 180) * Math.cos((midLat * Math.PI) / 180);
      const heightM = (map.bbox.maxLat - map.bbox.minLat) * EARTH * (Math.PI / 180);

      const reach = scene.landReachM ?? {};
      const reachX = Math.max(reach.e ?? 0, reach.w ?? 0);
      const reachY = Math.max(reach.n ?? 0, reach.s ?? 0);

      // Same expression the renderer uses (HarborMapLayer.drawStatic step 4b).
      const marginX = Math.max(widthM * TERRAIN_MARGIN_FRAC, reachX);
      const marginY = Math.max(heightM * TERRAIN_MARGIN_FRAC, reachY);
      expect(marginX, `${id} x`).toBeGreaterThanOrEqual(reachX);
      expect(marginY, `${id} y`).toBeGreaterThanOrEqual(reachY);
    });
  }

  it("Hong Kong needs the bigger margin (its east push is wider than 20 % of the bbox)", () => {
    const scene = getSceneManifest("hong-kong-port");
    const map = JSON.parse(
      fs.readFileSync(path.join(ROOT, "public", "scenes", "hong-kong-port", "data", "map-osm.json"), "utf8")
    ) as { bbox: { minLat: number; minLon: number; maxLat: number; maxLon: number } };
    const widthM =
      (map.bbox.maxLon - map.bbox.minLon) * EARTH * (Math.PI / 180) * Math.cos((((map.bbox.minLat + map.bbox.maxLat) / 2) * Math.PI) / 180);
    expect((scene.landReachM?.e ?? 0) > widthM * TERRAIN_MARGIN_FRAC).toBe(true);
  });
});
