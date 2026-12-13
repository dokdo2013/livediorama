import fs from "node:fs";
import { expect, it } from "vitest";

// Imagery roof colours for the Ungdong warehouses (scripts/add_roof_colours.py).
it("busan-new-port: imagery roof colours are valid, muted and varied", () => {
  const data = JSON.parse(fs.readFileSync("public/scenes/busan-new-port/data/map-osm.json", "utf8"));
  const roofs: string[] = data.layers.buildings.filter((b: { roofColour?: string }) => b.roofColour).map((b: { roofColour: string }) => b.roofColour);
  expect(roofs.length).toBeGreaterThanOrEqual(30);
  for (const c of roofs) {
    expect(c).toMatch(/^#[0-9A-F]{6}$/);
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    expect(max).toBeLessThanOrEqual(210); // no glaring white roof
    expect(max - min).toBeLessThanOrEqual(80); // no loud saturated roof
  }
  expect(new Set(roofs).size).toBeGreaterThan(roofs.length * 0.6);
});
