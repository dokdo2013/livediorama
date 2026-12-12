import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DioramaCamera } from "../src/core/camera";
import { LocalProjection } from "../src/core/projection";
import { BuildingGrid, UrbanMapLayer, type UrbanMapData } from "../src/renderer/urban-map-layer";
import type { Pt } from "../src/renderer/diorama/geometry";

/**
 * Performance work on the occlusion tests (2026-12-12): `underBuilding` and `occludedByBuilding`
 * now look buildings up in a grid, and the subway ghost pass caches its split per camera angle.
 * Both are only allowed if the answers are exactly what the full scan gave. This compares the grid
 * against a grid whose every cell is "all buildings" (the old loop) on the real scene data.
 */

const ROOT = path.resolve(process.cwd());

function load(id: string): UrbanMapLayer {
  const map = JSON.parse(
    fs.readFileSync(path.join(ROOT, "public", "scenes", id, "data", "map-osm.json"), "utf8")
  ) as UrbanMapData;
  return new UrbanMapLayer(map, new LocalProjection(map.bbox));
}

type Internals = {
  buildings: unknown[];
  buildingIndex(): { under: { near(x: number, y: number): readonly unknown[] }; occ: { near(x: number, y: number): readonly unknown[] } };
  trackRunsShownAtGround(pts: readonly Pt[], camera?: DioramaCamera): Pt[][];
  ghostRunsFor(pts: readonly Pt[], camera: DioramaCamera): Pt[][];
  subwayTracks: Array<{ pts: Pt[] }>;
};

/** Same layer, but every lookup returns every building: the loop before the grid. */
function withFullScan<T>(layer: UrbanMapLayer, fn: () => T): T {
  const inner = layer as unknown as Internals;
  const original = inner.buildingIndex;
  const all = { near: () => inner.buildings };
  inner.buildingIndex = () => ({ under: all, occ: all });
  try {
    return fn();
  } finally {
    inner.buildingIndex = original;
  }
}

function camera(headingDeg: number, tiltDeg: number, x = 0, y = 0, zoom = 0.4): DioramaCamera {
  const c = new DioramaCamera({ minX: -5000, maxX: 5000, minY: -5000, maxY: 5000, width: 10000, height: 10000 }, {
    initialX: x,
    initialY: y,
    initialZoom: zoom,
  });
  c.setView({ headingDeg, tiltDeg });
  return c;
}

describe("BuildingGrid", () => {
  it("returns every item whose reach box contains the point", () => {
    const grid = new BuildingGrid<string>(64);
    grid.add("a", 0, 0, 10);
    grid.add("b", 500, 500, 300);
    grid.add("nan", Number.NaN, 0, 5);
    expect(grid.near(9.9, -9.9)).toContain("a");
    expect(grid.near(260, 260)).toContain("b");
    expect(grid.near(-3000, 4000)).toEqual(["nan"]);
  });
});

describe("occlusion lookups give the full-scan answer", () => {
  for (const id of ["new-york-gct", "tokyo-station", "zurich-hb", "shinjuku-busta"]) {
    it(id, () => {
      const layer = load(id);
      const inner = layer as unknown as Internals;
      const cams = [camera(0, 45), camera(37, 30), camera(212, 55)];
      // Deterministic probes over the scene: on every building centre and a scatter around them.
      const probes: Pt[] = [];
      const bs = inner.buildings as Array<{ cx: number; cy: number }>;
      for (let i = 0; i < bs.length; i += Math.max(1, Math.floor(bs.length / 300))) {
        const b = bs[i];
        probes.push([b.cx, b.cy], [b.cx + 17.3, b.cy - 9.1], [b.cx - 41.7, b.cy + 63.2]);
      }
      for (const tr of inner.subwayTracks.slice(0, 20)) probes.push(...tr.pts);
      expect(probes.length).toBeGreaterThan(100);
      const run = () =>
        probes.map(([x, y]) => [
          layer.underBuilding(x, y),
          layer.underBuilding(x, y, 6, true, 3),
          ...cams.map((c) => layer.occludedByBuilding(c, x, y, 0)),
          ...cams.map((c) => layer.occludedByBuilding(c, x, y, 2, true, true)),
        ]);
      const fast = run();
      const full = withFullScan(layer, run);
      expect(fast).toEqual(full);
    });
  }
});

describe("subway ghost runs are cached per camera angle only", () => {
  it("panning and zooming return the same split as a fresh full computation", () => {
    const layer = load("new-york-gct");
    const inner = layer as unknown as Internals;
    const tracks = inner.subwayTracks;
    expect(tracks.length).toBeGreaterThan(0);
    const a = camera(29, 45, 0, 0, 0.3);
    const panned = camera(29, 45, 420, -180, 0.9);
    for (const tr of tracks) {
      const cached = inner.ghostRunsFor(tr.pts, a);
      expect(inner.ghostRunsFor(tr.pts, panned)).toBe(cached);
      const fresh = withFullScan(layer, () => inner.trackRunsShownAtGround(tr.pts, panned));
      expect(cached).toEqual(fresh);
    }
    const turned = camera(120, 45);
    const t0 = tracks[0];
    const before = inner.ghostRunsFor(t0.pts, a);
    const after = inner.ghostRunsFor(t0.pts, turned);
    expect(after).toEqual(withFullScan(layer, () => inner.trackRunsShownAtGround(t0.pts, turned)));
    if (JSON.stringify(after) !== JSON.stringify(before)) expect(after).not.toBe(before);
  });
});
