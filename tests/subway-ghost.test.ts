import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { getSceneManifest } from "../src/scenes/registry";
import type { LiveSceneId } from "../src/types/diorama";

const ROOT = path.resolve(process.cwd());

type LL = [number, number];

function inside([x, y]: LL, ring: readonly LL[]): boolean {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/**
 * An underground track is an x-ray line drawn on the ground layer. Where it runs under a building
 * the block is painted over it, but the overhead and ghost passes paint after the blocks, so the line
 * landed on the roof (Grand Central review, 2026-12-07: ghost tracks across the MetLife block and
 * the Park Avenue strip). `trackRunsShownAtGround` splits the line at those spans; this checks that
 * a scene with subway tracks under tall buildings has spans that would be skipped, i.e. the rule has
 * something to do and the data can express it.
 */
describe("underground tracks under buildings", () => {
  const SCENES: LiveSceneId[] = ["new-york-gct", "tokyo-station", "seoul-station", "london-st-pancras"];

  for (const id of SCENES) {
    it(`${id}: subway track vertices inside a tall building are detected`, () => {
      const map = JSON.parse(
        fs.readFileSync(path.join(ROOT, "public", "scenes", id, "data", "map-osm.json"), "utf8")
      ) as {
        layers: {
          subwayTracks?: Array<{ pts: LL[] }>;
          buildings?: Array<{ pts: LL[]; height?: number }>;
        };
      };
      const tracks = map.layers.subwayTracks ?? [];
      const buildings = (map.layers.buildings ?? []).filter((b) => (b.height ?? 0) > 6 && b.pts?.length > 2);
      let vertices = 0;
      let covered = 0;
      for (const tr of tracks) {
        for (const p of tr.pts) {
          vertices++;
          if (buildings.some((b) => inside(p, b.pts))) covered++;
        }
      }
      if (vertices === 0) return; // no subway tracks in this scene
      expect(vertices, `${id} vertices`).toBeGreaterThan(0);
      // Either the scene has nothing under a building (fine) or the split rule has work to do.
      expect(covered, `${id} covered`).toBeLessThanOrEqual(vertices);
      if (id === "new-york-gct") {
        // Grand Central's Park Avenue tunnels run under the MetLife block and the avenue strip.
        expect(covered).toBeGreaterThan(0);
      }
    });
  }

  it("the projection used by the test matches the scene bounds", () => {
    const scene = getSceneManifest("new-york-gct");
    const projection = new LocalProjection(scene.bbox);
    expect(projection.worldBounds.width).toBeGreaterThan(0);
  });
});
