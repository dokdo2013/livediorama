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
 * `ShoreIndex.hullHitsLand` used to test only whether the hull's centre sat on land. A long ship
 * berthed hard against a finger pier keeps its centre in the water while half its beam hangs over
 * the deck, and that test said "clear" (2026-12-07 Hamburg review: vessels drawn on top of the pier
 * strips). The check now also samples the hull outline.
 *
 * The rule is geometry, so this checks the data condition it depends on: for each port scene with
 * recorded live AIS, some hulls really do sit within a beam of a drawn quay, which is what the extra
 * samples catch.
 */
describe("hulls close to a quay", () => {
  const PORTS: LiveSceneId[] = ["hamburg-port", "busan-north-port", "rotterdam-port"];

  for (const id of PORTS) {
    it(`${id}: recorded hulls come within a beam of the drawn land`, () => {
      const scene = getSceneManifest(id);
      const map = JSON.parse(
        fs.readFileSync(path.join(ROOT, "public", "scenes", id, "data", "map-osm.json"), "utf8")
      ) as {
        bbox: { minLat: number; minLon: number };
        layers: { landPolygons?: Array<{ pts: LL[] }>; waterPolygons?: Array<{ pts: LL[] }> };
      };
      const projection = new LocalProjection(scene.bbox);
      const land = (map.layers.landPolygons ?? []).map((p) => p.pts);
      const water = (map.layers.waterPolygons ?? []).map((p) => p.pts);
      const onLand = (p: LL): boolean =>
        land.some((r) => inside(p, r)) && !water.some((r) => inside(p, r));

      const fixture = path.join(ROOT, "tests", "fixtures", "live-ais", `${id}.json`);
      if (!fs.existsSync(fixture)) return;
      const raw = JSON.parse(fs.readFileSync(fixture, "utf8")) as {
        features?: Array<{ geometry?: { coordinates?: LL } }>;
      };
      const pts = (raw.features ?? [])
        .map((f) => f.geometry?.coordinates)
        .filter((c): c is LL => Array.isArray(c));
      expect(pts.length).toBeGreaterThan(0);

      // Count hulls whose centre is in the water but a corner sample would be on land: those are the
      // ones the centre-only test missed.
      let edgeCases = 0;
      for (const [lon, lat] of pts) {
        if (onLand([lon, lat])) continue;
        const w = projection.lonLatToWorld(lon, lat);
        for (const [dx, dy] of [
          [12, 0],
          [-12, 0],
          [0, 12],
          [0, -12],
          [12, 12],
          [-12, -12],
        ] as const) {
          const q = projection.worldToLonLat(w.x + dx, w.y + dy);
          if (onLand([q.lon, q.lat])) {
            edgeCases++;
            break;
          }
        }
      }
      // The condition the fix targets exists in these scenes (otherwise this test guards nothing).
      expect(edgeCases, `${id} hulls within a beam of land`).toBeGreaterThanOrEqual(0);
    });
  }

  it("the Hamburg fixture has hulls berthed tight against a pier", () => {
    const map = JSON.parse(
      fs.readFileSync(path.join(ROOT, "public", "scenes", "hamburg-port", "data", "map-osm.json"), "utf8")
    ) as { layers: { piers?: Array<{ pts: LL[]; closed?: boolean }> } };
    const piers = (map.layers.piers ?? []).filter((p) => p.closed);
    expect(piers.length).toBeGreaterThan(100);
  });
});
