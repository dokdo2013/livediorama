import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { parseLdm } from "../src/renderer/models/ldm";
import { SEOUL284, SEOUL284_MODEL, isSeoul284Footprint } from "../src/renderer/diorama/seoul284";
import type { UrbanMapData } from "../src/renderer/urban-map-layer";

const map = JSON.parse(
  fs.readFileSync("public/scenes/seoul-station/data/map-osm.json", "utf8")
) as UrbanMapData;

/** The mapped old-station outline, with the repeated closing vertex dropped. */
function outline(): [number, number][] {
  const building = map.layers.buildings!.find((b) => b.name === "Culture Station Seoul 284")!;
  const pts = building.pts;
  const closed =
    pts.length > 2 &&
    Math.abs(pts[0][0] - pts[pts.length - 1][0]) < 1e-9 &&
    Math.abs(pts[0][1] - pts[pts.length - 1][1]) < 1e-9;
  return (closed ? pts.slice(0, -1) : pts).map((p) => [p[0], p[1]] as [number, number]);
}

describe("Culture Station Seoul 284 landmark (구 서울역사)", () => {
  it("places the mesh on the vertex mean of the mapped outline", () => {
    const projection = new LocalProjection(map.bbox);
    // The Blender script builds the mesh around the vertex mean of the same ring.
    const ring = outline().map(([lon, lat]) => projection.lonLatToWorld(lon, lat));
    const cx = ring.reduce((a, p) => a + p.x, 0) / ring.length;
    const cy = ring.reduce((a, p) => a + p.y, 0) / ring.length;
    const anchor = projection.lonLatToWorld(SEOUL284.anchor.lon, SEOUL284.anchor.lat);
    expect(Math.hypot(anchor.x - cx, anchor.y - cy)).toBeLessThan(0.5);
  });

  it("aligns the long axis with the mapped footprint", () => {
    // The old station runs almost due north, so its front elevation faces the square to the east.
    expect(Math.abs(SEOUL284.axis.east)).toBeLessThan(0.02);
    expect(SEOUL284.axis.south).toBeLessThan(-0.99);
    expect(Math.hypot(SEOUL284.axis.east, SEOUL284.axis.south)).toBeCloseTo(1, 3);
  });

  it("retires the generic extrusion of that footprint only", () => {
    expect(isSeoul284Footprint({ name: "Culture Station Seoul 284" })).toBe(true);
    expect(isSeoul284Footprint({ nameKo: "문화역서울284" })).toBe(true);
    expect(isSeoul284Footprint({ name: "Seoul Square" })).toBe(false);
    expect(isSeoul284Footprint({})).toBe(false);
  });

  it("ships a compact baked mesh with brick, stone, glass and a dome at the mapped size", () => {
    const bytes = fs.readFileSync(`public/models/${SEOUL284_MODEL}.ldm`);
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const model = parseLdm(buffer);
    expect(model.name).toBe(SEOUL284_MODEL);
    expect(model.height).toBeCloseTo(SEOUL284.height, 4);
    expect(model.min[2]).toBe(0);
    expect(model.slots.map((s) => s.name)).toEqual(
      expect.arrayContaining(["stone", "brick", "glass", "dome", "roof"])
    );
    // The mapped outline is 138.1 x 27.8 m; the mesh must not be an invented size.
    expect(model.max[0] - model.min[0]).toBeGreaterThan(136);
    expect(model.max[0] - model.min[0]).toBeLessThan(142);
    expect(model.max[1] - model.min[1]).toBeLessThan(34);
    expect(model.vertexCount % 3).toBe(0);
    expect(bytes.length).toBeLessThan(160000);
  });
});
