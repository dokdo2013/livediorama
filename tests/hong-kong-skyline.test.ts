import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { LocalProjection, distanceMeters } from "../src/core/projection";
import { estimateBuildingHeight } from "../src/renderer/diorama/geometry";
import { HarborMapLayer } from "../src/renderer/map-layer";
import { HONG_KONG_PORT_SCENE } from "../src/scenes/registry";
import type { OsmMapData } from "../src/types/diorama";

const map = JSON.parse(
  fs.readFileSync("public/scenes/hong-kong-port/data/map-osm.json", "utf8")
) as OsmMapData;

const heightOf = (b: { height?: number; levels?: number }): number => (b.height ?? (b.levels ?? 0) * 3.3 + 2);

/** Tallest mapped tower of each landmark, matched by OSM name. */
const TOWERS = [
  { name: "International Commerce Centre", height: 484 },
  { name: "Two International Finance Centre", height: 415.8 },
  { name: "Bank of China Tower", height: 367 },
  { name: "The Center", height: 346 },
  { name: "Central Plaza", height: 309 },
] as const;

describe("Hong Kong skyline carries surveyed heights", () => {
  it("keeps the OSM height and building:levels tags on the mapped buildings", () => {
    const b = map.layers.buildings;
    const withHeight = b.filter((x) => (x.height ?? 0) > 1).length;
    const withLevels = b.filter((x) => (x.levels ?? 0) >= 1).length;
    // Before this change every one of the 280 buildings had neither tag.
    expect(withHeight).toBeGreaterThan(150);
    expect(withLevels).toBeGreaterThan(700);
  });

  it("names the four silhouette towers as scene landmarks, anchored on their OSM footprints", () => {
    for (const t of TOWERS.filter((x) => x.name !== "The Center")) {
      const lm = (map.landmarks ?? []).find((l) => l.en === t.name);
      expect(lm, `${t.name} is not a scene landmark`).toBeTruthy();
      const mapped = map.layers.buildings.find((b) => b.name === t.name)!;
      const ring = mapped.pts.slice(0, -1);
      const lon = ring.reduce((a, p) => a + p[0], 0) / ring.length;
      const lat = ring.reduce((a, p) => a + p[1], 0) / ring.length;
      // The label anchor sits on the mapped footprint, not in the water next to it.
      expect(distanceMeters(lm!.lon, lm!.lat, lon, lat)).toBeLessThan(40);
      expect(lm!.ko.length).toBeGreaterThan(0);
    }
  });

  it("keeps the mapped tower of every Victoria Harbour landmark, with its published height", () => {
    for (const t of TOWERS) {
      const mapped = map.layers.buildings.find((b) => b.name === t.name);
      expect(mapped, `${t.name} missing from the scene map`).toBeTruthy();
      expect(heightOf(mapped!)).toBeCloseTo(t.height, 0);
    }
  });

  it("passes the surveyed height through estimateBuildingHeight instead of a type default", () => {
    expect(estimateBuildingHeight({ height: 484 }, 900, 1, 2)).toBe(484);
    expect(estimateBuildingHeight({ height: 367 }, 900, 1, 2)).toBe(367);
    // A 118-floor tag is 391.4 m, above the old 420 m ceiling's neighbours and below the new one.
    expect(estimateBuildingHeight({ levels: 118 }, 900, 1, 2)).toBeCloseTo(118 * 3.3 + 2, 5);
    // The estimate stays the fallback for a building with no surveyed tag.
    expect(estimateBuildingHeight({ kind: "office" }, 900, 1, 2)).toBeLessThan(90);
  });

  it("raises the skyline above the old office default in the rendered layer", () => {
    const layer = new HarborMapLayer(map, new LocalProjection(HONG_KONG_PORT_SCENE.bbox), HONG_KONG_PORT_SCENE);
    const heights = layer.buildingPrisms.map((p) => p.h).sort((a, b) => b - a);
    expect(heights[0]).toBeCloseTo(484, 0);
    expect(heights.filter((h) => h >= 100).length).toBeGreaterThan(80);
    expect(heights.filter((h) => h >= 200).length).toBeGreaterThan(20);
    // Every prism that carries a survey tag reports it as surveyed (no invented skyline).
    const surveyed = layer.buildingPrisms.filter((p) => p.surveyed).length;
    expect(surveyed).toBeGreaterThan(700);
  });

  it("does not cut the towers with the old 280-building cap", () => {
    expect(map.layers.buildings.length).toBeGreaterThan(280);
    expect(map.layers.buildings.length).toBeLessThanOrEqual(1500);
  });

  it("stands the towers inside the scene bbox, on the mapped land", () => {
    const projection = new LocalProjection(HONG_KONG_PORT_SCENE.bbox);
    const layer = new HarborMapLayer(map, projection, HONG_KONG_PORT_SCENE);
    const tower = layer.buildingPrisms.find((p) => Math.abs(p.h - 484) < 0.5)!;
    const { lon, lat } = projection.worldToLonLat(tower.cx, tower.cy);
    expect(lon).toBeGreaterThan(HONG_KONG_PORT_SCENE.bbox.minLon);
    expect(lon).toBeLessThan(HONG_KONG_PORT_SCENE.bbox.maxLon);
    expect(lat).toBeGreaterThan(HONG_KONG_PORT_SCENE.bbox.minLat);
    expect(lat).toBeLessThan(HONG_KONG_PORT_SCENE.bbox.maxLat);
    // ICC stands at the Union Square reclamation in West Kowloon (OSM way 25590249).
    expect(distanceMeters(lon, lat, 114.1612, 22.3049)).toBeLessThan(400);
  });

  it("bakes Victoria Peak relief for this scene and leaves the other scenes' terrain files alone", () => {
    expect(HONG_KONG_PORT_SCENE.terrainUrl).toBe("/scenes/hong-kong-port/data/terrain.webp");
    expect(fs.existsSync("public/scenes/hong-kong-port/data/terrain.webp")).toBe(true);
    expect(fs.statSync("public/scenes/hong-kong-port/data/terrain.webp").size).toBeGreaterThan(50_000);
    for (const other of ["busan-north-port", "busan-new-port", "singapore-strait"]) {
      expect(fs.existsSync(`public/scenes/${other}/data/terrain.webp`)).toBe(true);
    }
  });
});
