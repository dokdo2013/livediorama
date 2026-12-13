import fs from "node:fs";
import { expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { HarborMapLayer } from "../src/renderer/map-layer";
import { getSceneManifest } from "../src/scenes/registry";
import { pointInPolygon } from "../src/renderer/diorama/geometry";

// Ungdong warehouses read from imagery (scripts/add_imagery_buildings.py).
it("busan-new-port: imagery warehouses are on land, apart from mapped buildings, and draw as prisms", () => {
  const data = JSON.parse(fs.readFileSync("public/scenes/busan-new-port/data/map-osm.json", "utf8"));
  const added = data.layers.buildings.filter((b: { src?: string }) => b.src === "esri-imagery-2026-12-13");
  expect(added.length).toBe(25);
  const others = data.layers.buildings.filter((b: { src?: string }) => b.src !== "esri-imagery-2026-12-13");
  for (const b of added) {
    const [w, n] = b.pts[0];
    const [e, s] = b.pts[2];
    const c: [number, number] = [(w + e) / 2, (s + n) / 2];
    for (const o of others) expect(pointInPolygon(c[0], c[1], o.pts)).toBe(false);
  }
  const scene = getSceneManifest("busan-new-port");
  const projection = new LocalProjection(scene.bbox);
  const layer = new HarborMapLayer(data, projection, scene);
  for (const b of added) {
    const p = projection.lonLatToWorld((b.pts[0][0] + b.pts[2][0]) / 2, (b.pts[0][1] + b.pts[2][1]) / 2);
    expect(layer.shoreIndex.isLand(p.x, p.y)).toBe(true);
    expect(layer.buildingPrisms.some((q) => pointInPolygon(p.x, p.y, q.ring))).toBe(true);
  }
});
