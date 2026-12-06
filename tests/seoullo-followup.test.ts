import fs from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { DioramaCamera } from "../src/core/camera";
import { UrbanMapLayer, SEOULLO_LED, SEOULLO_LED_RGB, type UrbanMapData } from "../src/renderer/urban-map-layer";
import { isSeoulloName, seoulloBranchFlags } from "../src/renderer/diorama/seoullo";
import type { Pt } from "../src/renderer/diorama/geometry";

const map = JSON.parse(
  fs.readFileSync("public/scenes/seoul-station/data/map-osm.json", "utf8")
) as UrbanMapData;

type Bridge = { pts: Pt[]; kind: string; name: string; level?: string; covered?: boolean; seoulloBranch?: boolean };

function worldBridges(): Bridge[] {
  const projection = new LocalProjection(map.bbox);
  return map.layers.bridges!.map((b) => ({
    kind: b.kind ?? "",
    name: b.name ?? "",
    level: b.level,
    covered: b.covered,
    pts: b.pts.map(([lon, lat]) => {
      const p = projection.lonLatToWorld(lon, lat);
      return [p.x, p.y] as Pt;
    }),
  }));
}

const startsAt = (b: { pts: [number, number][] }, lon: number, lat: number): boolean =>
  b.pts.some(([x, y]) => Math.abs(x - lon) < 1e-6 && Math.abs(y - lat) < 1e-6);

/** Canvas stub: every method is a no-op, every property write is accepted. */
function stubCtx(): CanvasRenderingContext2D {
  return new Proxy({} as Record<string | symbol, unknown>, {
    get: (target, key) => (key in target ? target[key] : () => undefined),
    set: (target, key, value) => {
      target[key] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

describe("Seoullo branches (지선)", () => {
  it("flags the unnamed stair and lift links on the deck, not the station passage or other bridges", () => {
    const bridges = worldBridges();
    const flags = seoulloBranchFlags(bridges);
    const branches = map.layers.bridges!.filter((_, i) => flags[i]);
    // OSM ways 495003429, 495011618, 495011620, 495011621, 495011622, 495011625, 767089221,
    // 767089222, 781442236, 1275296580, 1385817991 (bridge=yes, layer=1, read 2026-12-07).
    expect(branches.length).toBeGreaterThanOrEqual(10);
    expect(branches.every((b) => b.kind === "pedestrian" || b.kind === "footway")).toBe(true);
    expect(branches.some((b) => isSeoulloName(b.name))).toBe(false);
    expect(branches.some((b) => b.level)).toBe(false);
    // Reached through another branch (781442236 hangs off 767089221), not from the deck directly.
    expect(branches.some((b) => startsAt(b, 126.97452, 37.55653) && startsAt(b, 126.97467, 37.55628))).toBe(true);
    // The Daewoo-Hilton link does not touch the deck network.
    expect(branches.some((b) => /힐튼|Hilton/.test(b.name ?? ""))).toBe(false);
  });

  it("lifts branches to the deck height and gives them railing edges, planned once", () => {
    const layer = new UrbanMapLayer(map, new LocalProjection(map.bbox));
    const flagged = (layer as unknown as { bridges: Bridge[] }).bridges.filter((b) => b.seoulloBranch);
    expect(flagged.length).toBeGreaterThanOrEqual(10);
    expect(layer.seoullo.branchEdges).toHaveLength(flagged.length * 2);
    expect(layer.seoullo.branchEdges).toBe(layer.seoullo.branchEdges);
  });
});

describe("Seoul Station level-2 passage beside the concourse", () => {
  it("carries the OSM level and covered tags of the surveyed L-shaped passage", () => {
    const passages = map.layers.bridges!.filter((b) => b.level === "2");
    // OSM ways 331947402, 331947849, 331947858, 331947861, 331947864, 331947866.
    expect(passages).toHaveLength(6);
    expect(passages.filter((b) => b.covered)).toHaveLength(3);
    expect(passages.every((b) => b.kind === "footway" && !isSeoulloName(b.name))).toBe(true);
  });

  it("moves it into the roof pass, under the concourse roof, and keeps the ground out of that pass", () => {
    const layer = new UrbanMapLayer(map, new LocalProjection(map.bbox));
    expect(layer.hasOverTrackRoofs).toBe(true);
    const internals = layer as unknown as {
      bridges: Bridge[];
      isStationPassage(b: Bridge): boolean;
    };
    expect(internals.bridges.filter((b) => internals.isStationPassage(b))).toHaveLength(6);

    const proto = UrbanMapLayer.prototype as unknown as Record<string, (...args: unknown[]) => unknown>;
    const grid = vi.spyOn(proto, "drawCityGrid").mockImplementation(() => undefined);
    const passages = vi.spyOn(proto, "drawStationPassages").mockImplementation(() => undefined);
    const blocks = vi.spyOn(proto, "drawExtrudedBuildings").mockImplementation(() => undefined);
    const camera = new DioramaCamera({ minX: -2000, maxX: 2000, minY: -2000, maxY: 2000, width: 4000, height: 4000 });
    camera.setViewport(800, 600);
    const palette = { land: "#000", park: "#000" } as unknown as Parameters<UrbanMapLayer["drawStatic"]>[2];
    try {
      layer.drawStatic(stubCtx(), camera, palette, undefined, "roofs");
      // PR13 repainted grid, roads and tracks into the roof layer, which sits over the trains.
      expect(grid).not.toHaveBeenCalled();
      expect(passages).toHaveBeenCalledTimes(1);
      layer.drawStatic(stubCtx(), camera, palette, undefined, "blocks");
      expect(passages).toHaveBeenCalledTimes(1);
      expect(grid).not.toHaveBeenCalled();
    } finally {
      grid.mockRestore();
      passages.mockRestore();
      blocks.mockRestore();
    }
  });
});

describe("Seoullo night LEDs", () => {
  it("keeps the glow tight around each ring instead of a deck-wide neon band", () => {
    // Rings of pots more than about half a metre apart do not touch.
    expect(SEOULLO_LED.ringOffsetM * 2 + SEOULLO_LED.haloWidthM).toBeLessThan(0.75);
    expect(SEOULLO_LED.haloAlpha).toBeLessThanOrEqual(0.15);
    // The deck edge only gets a faint thin line.
    expect(SEOULLO_LED.edgeWidthM).toBeLessThanOrEqual(0.2);
    expect(SEOULLO_LED.edgeAlpha).toBeLessThan(SEOULLO_LED.ringAlpha / 2);
  });

  it("uses a deeper blue than PR15 so it separates from the pale track glow", () => {
    const [r, g, b] = SEOULLO_LED_RGB.split(",").map((v) => Number(v.trim()));
    expect(b).toBe(255);
    // Hue toward ultramarine: green well under half of blue (PR15 was 120/255).
    expect(g / b).toBeLessThan(0.4);
    expect(r).toBeLessThan(g);
  });
});

describe("Old station north wing against the deck", () => {
  it("re-paints the mesh over the deck only when the station is nearer the viewer", () => {
    const layer = new UrbanMapLayer(map, new LocalProjection(map.bbox));
    const internals = layer as unknown as {
      replacesSeoul284: boolean;
      seoul284InFrontOfDeck(camera: Pick<DioramaCamera, "towardViewer">): boolean;
    };
    expect(internals.replacesSeoul284).toBe(true);
    // World y grows southward. Looking north (viewer to the south) the station is in front of the deck.
    expect(internals.seoul284InFrontOfDeck({ towardViewer: () => ({ vx: 0, vy: 1 }) })).toBe(true);
    expect(internals.seoul284InFrontOfDeck({ towardViewer: () => ({ vx: 0, vy: -1 }) })).toBe(false);
  });
});
