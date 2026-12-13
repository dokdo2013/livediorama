import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { DioramaCamera } from "../src/core/camera";
import { HarborMapLayer } from "../src/renderer/map-layer";
import { getSceneManifest } from "../src/scenes/registry";
import type { OsmMapData } from "../src/types/diorama";

const data = JSON.parse(fs.readFileSync("public/scenes/busan-new-port/data/map-osm.json", "utf8")) as OsmMapData;
const scene = getSceneManifest("busan-new-port");
const projection = new LocalProjection(scene.bbox);

describe("surveyed forest canopy clusters", () => {
  it("covers the southern hills without a north-first budget cutoff", () => {
    const points = data.layers.forestClusters!;
    expect(points.length).toBe(6200);
    expect(points.filter(([, lat]) => lat < 35.05).length).toBeGreaterThan(800);
    expect(points.filter(([, lat]) => lat > 35.08).length).toBeGreaterThan(100);
    expect(new Set(points.map((p) => p.join(","))).size).toBe(points.length);
  });

  it("plants before the first bake without Image or document and never on drawn water", () => {
    const layer = new HarborMapLayer(data, projection, scene);
    const clusters = layer.trees.filter((t) => t.cluster);
    expect(clusters.length).toBeGreaterThan(1000);
    expect(clusters.length).toBeLessThanOrEqual(6200);
    for (const t of clusters) expect(layer.shoreIndex.isLand(t.x, t.y)).toBe(true);
    const again = new HarborMapLayer(data, projection, scene);
    expect(again.trees.filter((t) => t.cluster)).toEqual(clusters);
  });

  it("places visible canopy clusters in the Gadeokdo default-view foreground", () => {
    const layer = new HarborMapLayer(data, projection, scene);
    const camera = new DioramaCamera(projection.worldBounds);
    camera.setViewport(2000, 1113);
    camera.setView(scene.view!);
    const c = projection.lonLatToWorld(scene.defaultCenter.lon, scene.defaultCenter.lat);
    camera.fitDefault(c.x, c.y, 0.88, scene.defaultZoomScale);
    const visible = layer.trees.filter((t) => {
      const p = camera.worldToScreen(t.x, t.y);
      return t.cluster && p.sx > 950 && p.sx < 1800 && p.sy > 620 && p.sy < 1113;
    });
    expect(visible.length).toBeGreaterThan(100);
    expect(visible.every((t) => t.r * camera.zoom >= 1.5)).toBe(true);
  });

  it("fills the drawn terrain margin north of the bbox, where the default view shows the Gadeokdo hills", () => {
    const points = data.layers.forestClusters!;
    const bbox = scene.bbox;
    const h = bbox.maxLat - bbox.minLat;
    const margin = points.slice(4200);
    expect(margin.length).toBeGreaterThan(0);
    expect(margin.length).toBeLessThanOrEqual(2000);
    // Margin clusters are only outside the bbox and inside the 20 % terrain margin.
    for (const [lon, lat] of margin) {
      const outside = lon < bbox.minLon || lon > bbox.maxLon || lat < bbox.minLat || lat > bbox.maxLat;
      expect(outside).toBe(true);
      expect(lat).toBeLessThanOrEqual(bbox.maxLat + h * 0.2 + 1e-6);
    }
    const layer = new HarborMapLayer(data, projection, scene);
    const north = layer.trees.filter((t) => t.cluster && projection.worldToLonLat(t.x, t.y).lat > bbox.maxLat);
    expect(north.length).toBeGreaterThan(500);
    for (const t of north) expect(layer.shoreIndex.isLand(t.x, t.y)).toBe(true);
  });
});
