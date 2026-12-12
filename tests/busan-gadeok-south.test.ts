import fs from "node:fs";
import { expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { gadeokPortals } from "../src/renderer/diorama/gadeok-portals";
import type { OsmMapData } from "../src/types/diorama";

it("joins both south tunnel mouths to their mapped approaches and preserves their different covers", () => {
  const map = JSON.parse(fs.readFileSync("public/scenes/busan-new-port/data/map-osm.json", "utf8")) as OsmMapData;
  const projection = new LocalProjection(map.bbox);
  const portals = gadeokPortals(projection);
  expect(portals.map((p) => p.cover)).toEqual([3, 16]);
  for (const p of portals) {
    const approaches = (map.layers.roads ?? []).filter((r) => r.kind === "trunk");
    expect(approaches.some((r) => [r.pts[0], r.pts.at(-1)!].some(([lon, lat]) => {
      const a = projection.lonLatToWorld(lon, lat);
      return Math.hypot(a.x - p.x, a.y - p.y) < 0.01;
    }))).toBe(true);
    expect(p.uy).toBeLessThan(0);
  }
});
