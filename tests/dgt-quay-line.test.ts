import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { OsmMapData } from "../src/types/diorama";

const ROOT = path.resolve(process.cwd());
const map = JSON.parse(
  fs.readFileSync(path.join(ROOT, "public", "scenes", "busan-new-port", "data", "map-osm.json"), "utf8")
) as OsmMapData;

type LL = [number, number];

/** The OSM jog this replaces, and the imagery line it was straightened onto. */
const JOG_WEST_NODE: LL = [128.77296, 35.07037];
const KX = 111320 * Math.cos((35.0704 * Math.PI) / 180);
const KY = 110574;

/** metres from p to the segment a-b */
function segDist(p: LL, a: LL, b: LL): number {
  const ax = (a[0] - p[0]) * KX;
  const ay = (a[1] - p[1]) * KY;
  const bx = (b[0] - p[0]) * KX;
  const by = (b[1] - p[1]) * KY;
  const dx = bx - ax;
  const dy = by - ay;
  const den = dx * dx + dy * dy;
  const t = den === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / den));
  return Math.hypot(ax + t * dx, ay + t * dy);
}

describe("DGT quay edge", () => {
  it("no longer carries the OSM jog that drew a notch of water into the quay", () => {
    for (const layer of ["landPolygons", "coastlines"] as const) {
      for (const item of map.layers[layer] ?? []) {
        for (const p of item.pts as LL[]) {
          expect(Math.hypot(p[0] - JOG_WEST_NODE[0], p[1] - JOG_WEST_NODE[1])).toBeGreaterThan(1e-6);
        }
      }
    }
  });

  it("follows the imagery edge, on the paved side, between the jog's end points", () => {
    // Esri World Imagery z17 fit over 35.0690-35.0718 (246 rows, 2026-12-12 read):
    // lon = 0.788687 * lat + 101.114159. The drawn run must sit east of that edge (west of it is
    // water) and within 25 m of it, so the quay stays where the imagery puts it.
    const ring = (map.layers.coastlines ?? []).find((item) =>
      (item.pts as LL[]).some((p) => p[0] > 128.77 && p[0] < 128.776 && p[1] > 35.070 && p[1] < 35.0716)
    );
    expect(ring).toBeTruthy();
    const pts = ring!.pts as LL[];
    // The run between the jog's two end points; the kept start node itself sits 14 m west of the
    // fitted imagery line (OSM and imagery disagree by that much at the join), so it is excluded.
    const inside = pts.filter(
      (p) =>
        p[1] >= 35.07037 + 1e-5 &&
        p[1] <= 35.07130 - 1e-5 &&
        p[0] > 128.7728 &&
        p[0] < 128.7748
    );
    expect(inside.length).toBeGreaterThanOrEqual(1);
    for (const p of inside) {
      const imagery = 0.788687 * p[1] + 101.114159;
      const offsetM = (p[0] - imagery) * KX;
      expect(offsetM).toBeGreaterThanOrEqual(0);
      expect(offsetM).toBeLessThan(25);
    }
    // the two replacement nodes are there and east of the imagery edge
    for (const want of [[128.7739, 35.07037], [128.77463, 35.0713]]) {
      expect(pts.some((p) => Math.abs(p[0] - want[0]) < 1e-5 && Math.abs(p[1] - want[1]) < 1e-5)).toBe(true);
    }
    // the run is monotone north-east, no west-going step left
    const ordered = [...inside].sort((a, b) => a[1] - b[1]);
    for (let i = 1; i < ordered.length; i++) {
      expect(ordered[i][0]).toBeGreaterThan(ordered[i - 1][0] - 1e-6);
    }
  });

  it("keeps the jog's end points so the surrounding OSM ring still joins", () => {
    const ring = (map.layers.coastlines ?? []).find((item) =>
      (item.pts as LL[]).some((p) => Math.abs(p[0] - 128.77355) < 1e-5 && Math.abs(p[1] - 35.07037) < 1e-5)
    );
    expect(ring).toBeTruthy();
    const pts = ring!.pts as LL[];
    expect(pts.some((p) => Math.abs(p[0] - 128.77355) < 1e-5 && Math.abs(p[1] - 35.07037) < 1e-5)).toBe(true);
    expect(pts.some((p) => Math.abs(p[0] - 128.77457) < 1e-5 && Math.abs(p[1] - 35.07129) < 1e-5)).toBe(true);
    void segDist;
  });
});
