import fs from "node:fs";
import { expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { HarborMapLayer } from "../src/renderer/map-layer";
import { getSceneManifest } from "../src/scenes/registry";
import type { OsmMapData } from "../src/types/diorama";
import { pointInPolygon } from "../src/renderer/diorama/geometry";

// OSM minor streets (scripts/add_minor_roads.py): a ground-only street grid for the towns.
it("busan-new-port: minor streets load as their own layer and stay out of traffic and yard layout", () => {
  const data = JSON.parse(fs.readFileSync("public/scenes/busan-new-port/data/map-osm.json", "utf8")) as OsmMapData;
  const scene = getSceneManifest("busan-new-port");
  const layer = new HarborMapLayer(data, new LocalProjection(scene.bbox), scene);
  expect(layer.minorRoads.length).toBeGreaterThan(300);
  expect(new Set(layer.minorRoads.map((r) => r.kind))).toEqual(new Set(["residential", "service", "unclassified", "living_street"]));
  const bb = scene.bbox;
  for (const r of data.layers.minorRoads!) {
    for (const [lon, lat] of r.pts) {
      expect(lon >= bb.minLon && lon <= bb.maxLon && lat >= bb.minLat && lat <= bb.maxLat).toBe(true);
    }
  }
  // No minor street runs under a generated container block or bay (#848 review: a BNCT service way
  // surfaced on both sides of a reefer block).
  const rings = [...layer.yardBlockPrisms, ...layer.yardBayPrisms, ...layer.stackPrisms].map((p) => p.ring);
  const under = layer.minorRoads.filter((r) => r.pts.some(([x, y]) => rings.some((g) => pointInPolygon(x, y, g))));
  expect(under).toEqual([]);
  // The main road layer is untouched, so traffic, lamps and yard clearances do not change.
  expect(layer.roads.every((r) => !["residential", "service", "unclassified", "living_street"].includes(r.kind ?? ""))).toBe(true);
});
