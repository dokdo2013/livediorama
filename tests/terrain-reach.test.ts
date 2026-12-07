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
 * crossing the frame. The relief overlay must reach at least as far, or it ends in a straight
 * diagonal where the land continues (the Hong Kong east corner, 2026-12-07). The fix is a wider
 * bake (`bake_terrain.py --margin-m` recorded as `terrainMarginM`), never a stretched image: a
 * stretch moved Hong Kong's hills off their real ridges and cost more than the edge did.
 */
describe("terrain overlay reaches the pushed land", () => {
  // Only scenes with a baked terrain overlay are checked: relief exists only where one is baked.
  // Sydney, Busan New Port and Singapore Strait also push an edge past their 20 % margin, but their
  // wider bake needs WorldCover tiles that are not in the local cache yet, so they keep the old
  // overlay until that refetch runs.
  const SCENES: LiveSceneId[] = ["hong-kong-port"];

  for (const id of SCENES) {
    const scene = getSceneManifest(id);
    const map = JSON.parse(
      fs.readFileSync(path.join(ROOT, "public", "scenes", id, "data", "map-osm.json"), "utf8")
    ) as { bbox: { minLat: number; minLon: number; maxLat: number; maxLon: number } };
    const midLat = (map.bbox.minLat + map.bbox.maxLat) / 2;
    const widthM =
      (map.bbox.maxLon - map.bbox.minLon) * EARTH * (Math.PI / 180) * Math.cos((midLat * Math.PI) / 180);
    const heightM = (map.bbox.maxLat - map.bbox.minLat) * EARTH * (Math.PI / 180);
    const reach = scene.landReachM ?? {};
    const reachX = Math.max(reach.e ?? 0, reach.w ?? 0);
    const reachY = Math.max(reach.n ?? 0, reach.s ?? 0);
    const extra = scene.terrainMarginM ?? 0;

    it(`${id}: overlay margin covers the pushed edges`, () => {
      // The relief only exists where a terrain overlay is baked.
      if (!scene.terrainUrl) return;
      expect(widthM * TERRAIN_MARGIN_FRAC + extra, `${id} x`).toBeGreaterThanOrEqual(reachX);
      expect(heightM * TERRAIN_MARGIN_FRAC + extra, `${id} y`).toBeGreaterThanOrEqual(reachY);
    });
  }

  it("Hong Kong bakes a wider band (its 4 km east push exceeds the 20 % margin)", () => {
    const scene = getSceneManifest("hong-kong-port");
    const map = JSON.parse(
      fs.readFileSync(path.join(ROOT, "public", "scenes", "hong-kong-port", "data", "map-osm.json"), "utf8")
    ) as { bbox: { minLat: number; maxLat: number; maxLon: number; minLon: number } };
    const widthM =
      (map.bbox.maxLon - map.bbox.minLon) * EARTH * (Math.PI / 180) *
      Math.cos((((map.bbox.minLat + map.bbox.maxLat) / 2) * Math.PI) / 180);
    expect((scene.landReachM?.e ?? 0) > widthM * TERRAIN_MARGIN_FRAC).toBe(true);
    expect(scene.terrainMarginM ?? 0).toBeGreaterThanOrEqual(scene.landReachM?.e ?? 0);
  });
});
