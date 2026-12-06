import fs from "node:fs";
import { describe, expect, it } from "vitest";
import type { UrbanMapData } from "../src/renderer/urban-map-layer";
import { pointInPolygon, signedArea } from "../src/renderer/diorama/geometry";

const map = JSON.parse(fs.readFileSync("public/scenes/seoul-station/data/map-osm.json", "utf8")) as UrbanMapData;
const station = map.layers.buildings!.filter(b => b.name === "Seoul Station (OSM relation 7307085)");
describe("Seoul Station missing multipolygon recovery", () => {
  it("retains all three separate OSM outer rings, not one giant bounding box", () => {
    expect(station).toHaveLength(3);
    expect(station.map(b => b.pts.length).sort((a,b) => a-b)).toEqual([5, 23, 67]);
    for (const b of station) {
      expect(b.pts[0]).toEqual(b.pts.at(-1));
      expect(b.kind).toBe("train_station");
      expect(b.levels).toBe(6);
      expect(b.height).toBeUndefined(); // OSM supplies floor count, NOT measured height.
      expect(Math.abs(signedArea(b.pts))).toBeGreaterThan(0);
    }
  });
  it("covers the formerly empty KTX concourse without extending into Culture Station 284", () => {
    expect(station.some(b => pointInPolygon(126.9707, 37.5547, b.pts))).toBe(true);
    expect(station.some(b => pointInPolygon(126.9716, 37.5559, b.pts))).toBe(false);
    expect(map.layers.buildings!.some(b => /284/.test(b.name ?? ""))).toBe(true);
  });
  it("keeps the narrow uncovered gap between concourse and north retail block", () => {
    expect(station.some(b => pointInPolygon(126.9707, 37.55505, b.pts))).toBe(false);
  });
});
