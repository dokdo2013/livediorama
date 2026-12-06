import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { parseLdm } from "../src/renderer/models/ldm";
import type { AirportMapData } from "../src/renderer/airport-map-layer";

describe("SFO photo-derived control tower", () => {
  it("uses the T1/T2 connector POI, not the central garage", () => {
    const map = JSON.parse(fs.readFileSync("public/scenes/san-francisco-airport/data/map-osm.json", "utf8")) as AirportMapData;
    // OSM maps the 60-67.36 m control cab as a building:part; its centroid is the mapped tower.
    expect(map.tower).toEqual({ lon: -122.383802, lat: 37.6158972, height: 67.36 });
    const lm = map.landmarks.find(l => l.id === "sfo-tower")!;
    expect(lm.lon).toBe(map.tower!.lon);
    expect(lm.lat).toBe(map.tower!.lat);
    // Old wrong centre was more than 250m west, on the garage.
    expect(Math.abs(lm.lon - -122.3868) * 88000).toBeGreaterThan(250);
  });
  it("ships a compact Blender baked mesh with a silver shell, cab and waterfall", () => {
    const bytes = fs.readFileSync("public/models/landmark-sfo-tower.ldm");
    const model = parseLdm(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    expect(model.height).toBeCloseTo(67.36, 2);
    expect(model.min[2]).toBe(0);
    expect(model.max[0] - model.min[0]).toBeLessThan(25);
    expect(model.slots.map(s => s.name)).toEqual(expect.arrayContaining(["aluminium", "cab", "waterfall"]));
    expect(bytes.length).toBeLessThan(65000);
    expect(model.vertexCount % 3).toBe(0);
  });
});
