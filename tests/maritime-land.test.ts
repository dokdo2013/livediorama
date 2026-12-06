import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { OsmMapData, OsmPolygon } from "../src/types/diorama";
import { pointInPolygon } from "../src/renderer/diorama/geometry";

/**
 * Land / water / tunnel checks on the bundled maritime map data, using the same
 * paint order as HarborMapLayer.drawStatic: sea backdrop, land polygons (landuse is
 * clipped to them), then water polygons whose holes stay land.
 * Probe points come from tests/fixtures/maritime-surface-probes.json (see its _source).
 */

type LonLat = [number, number];
interface Probes {
  scenes: Record<
    string,
    {
      surface: Array<{ expect: "land" | "water"; name: string; lonLat: LonLat }>;
      tunnels: Array<{ name: string; way: number; lonLat: LonLat }>;
    }
  >;
}

const ROOT = path.resolve(process.cwd());
const probes = JSON.parse(
  fs.readFileSync(path.join(ROOT, "tests/fixtures/maritime-surface-probes.json"), "utf8")
) as Probes;

const loadMap = (id: string): OsmMapData =>
  JSON.parse(fs.readFileSync(path.join(ROOT, "public/scenes", id, "data/map-osm.json"), "utf8"));

const inside = (p: LonLat, poly: OsmPolygon): boolean =>
  pointInPolygon(p[0], p[1], poly.pts) && !(poly.holes ?? []).some((h) => pointInPolygon(p[0], p[1], h));

function surfaceAt(map: OsmMapData, p: LonLat): "land" | "water" {
  if ((map.layers.waterPolygons ?? []).some((w) => inside(p, w))) return "water";
  if (map.layers.landPolygons.some((l) => pointInPolygon(p[0], p[1], l.pts))) return "land";
  return "water";
}

/** Distance in metres from p to the nearest segment of any polyline. */
function nearestMetres(p: LonLat, lines: readonly OsmPolygon[]): number {
  const kx = Math.cos((p[1] * Math.PI) / 180);
  let best = Infinity;
  for (const line of lines) {
    for (let i = 0; i + 1 < line.pts.length; i++) {
      const ax = (line.pts[i][0] - p[0]) * kx;
      const ay = line.pts[i][1] - p[1];
      const dx = (line.pts[i + 1][0] - p[0]) * kx - ax;
      const dy = line.pts[i + 1][1] - p[1] - ay;
      const l2 = dx * dx + dy * dy;
      const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2));
      best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy) * 111_320);
    }
  }
  return best;
}

describe("maritime land, water and tunnels", () => {
  for (const [id, sc] of Object.entries(probes.scenes)) {
    describe(id, () => {
      const map = loadMap(id);

      it("has land polygons and closed water rings", () => {
        expect(map.layers.landPolygons.length).toBeGreaterThan(0);
        for (const w of map.layers.waterPolygons ?? []) {
          expect(w.pts.length).toBeGreaterThanOrEqual(4);
          expect(w.pts[0]).toEqual(w.pts[w.pts.length - 1]);
        }
      });

      for (const pt of sc.surface) {
        it(`${pt.name} is ${pt.expect}`, () => {
          expect(surfaceAt(map, pt.lonLat)).toBe(pt.expect);
        });
      }

      for (const tn of sc.tunnels) {
        it(`${tn.name} (way ${tn.way}) is not drawn across the water`, () => {
          expect(surfaceAt(map, tn.lonLat)).toBe("water");
          expect(nearestMetres(tn.lonLat, map.layers.roads)).toBeGreaterThan(25);
          expect(nearestMetres(tn.lonLat, map.layers.railways)).toBeGreaterThan(25);
        });
      }
    });
  }
});
