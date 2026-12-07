import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { HarborMapLayer, mappedTone } from "../src/renderer/map-layer";
import { getSceneManifest } from "../src/scenes/registry";
import type { OsmMapData } from "../src/types/diorama";

/**
 * Speicherstadt blocks (scripts/patch_hamburg_speicherstadt.py, docs/fidelity/hamburg-port.md):
 * every mapped building of the warehouse district, brick walls, copper or grey roofs.
 */
const MAP = path.resolve("public/scenes/hamburg-port/data/map-osm.json");
const BRICK = "#A9654A";
const COPPER = "#8FA89A";
const GREY_ROOF = "#5E646B";

describe("hamburg-port Speicherstadt", () => {
  const map = JSON.parse(fs.readFileSync(MAP, "utf8")) as OsmMapData;
  const blocks = map.layers.buildings.filter((b) => String(b.source ?? "").startsWith("speicherstadt:"));

  it("carries every mapped warehouse block of the district, each once", () => {
    expect(blocks.length).toBeGreaterThanOrEqual(85);
    const ids = new Set(blocks.map((b) => b.source));
    expect(ids.size).toBe(blocks.length);
    // Known blocks by name (OSM ways 30349960, 60076822, 60578576).
    const names = new Set(blocks.map((b) => b.name));
    for (const n of ["Kaffeebörse", "Block N", "Wasserschloss"]) expect(names.has(n), n).toBe(true);
    for (const b of blocks) {
      const lon = b.pts.reduce((s, p) => s + p[0], 0) / b.pts.length;
      const lat = b.pts.reduce((s, p) => s + p[1], 0) / b.pts.length;
      expect(lon).toBeGreaterThan(9.986);
      expect(lon).toBeLessThan(10.005);
      expect(lat).toBeGreaterThan(53.542);
      expect(lat).toBeLessThan(53.548);
    }
  });

  it("brick walls and the mapped roof covering (copper patina or grey)", () => {
    for (const b of blocks) {
      expect(b.wallColour).toBe(BRICK);
      expect([COPPER, GREY_ROOF]).toContain(b.roofColour);
    }
    const copper = blocks.filter((b) => b.roofColour === COPPER).length;
    expect(copper).toBeGreaterThanOrEqual(30);
  });

  it("the drawn prisms keep the colours, dimmed at night", () => {
    const scene = getSceneManifest("hamburg-port");
    const layer = new HarborMapLayer(map, new LocalProjection(scene.bbox), scene);
    const coloured = layer.buildingPrisms.filter((p) => (p as { wallColour?: string }).wallColour === BRICK);
    expect(coloured.length).toBeGreaterThanOrEqual(85);
    expect(mappedTone(BRICK, 0)).toBe(BRICK);
    expect(mappedTone(BRICK, 0.9)).not.toBe(BRICK);
  });
});
