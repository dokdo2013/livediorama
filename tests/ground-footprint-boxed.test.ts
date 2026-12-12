import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { SCENE_MAP } from "../src/scenes/registry";
import { boxRing, groundFootprintClear, groundFootprintClearFullScan } from "../src/renderer/diorama/airfield";
import { openRing, type Pt } from "../src/renderer/diorama/geometry";

/**
 * `groundFootprintClear` rejects far-apart outlines by bounding box before the exact tests
 * (performance, 2026-12-12). The answer must not change: this runs it and the unboxed reference over
 * a dense scatter (600 per airport; the unboxed reference is the slow part, hence the 30 s limit) of aircraft-sized footprints on real airport geometry, including footprints that
 * straddle buildings, touch jet bridges and overlap each other.
 */

interface MapBundle {
  layers: { buildings: { pts: Pt[] }[]; jetBridges?: { pts: Pt[] }[] };
}

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

describe("groundFootprintClear box rejection keeps the full-scan answer", () => {
  for (const scene of ["london-heathrow", "tokyo-haneda", "incheon-airport"]) {
    it(scene, () => {
      const data = JSON.parse(readFileSync(new URL(`../public/scenes/${scene}/data/map-osm.json`, import.meta.url), "utf8")) as MapBundle;
      const projection = new LocalProjection(SCENE_MAP[scene as keyof typeof SCENE_MAP].bbox);
      const world = (pts: Pt[]): Pt[] => pts.map(([lon, lat]) => { const p = projection.lonLatToWorld(lon, lat); return [p.x, p.y]; });
      const obstacles = data.layers.buildings.filter((b) => b.pts.length >= 4).map((b) => openRing(world(b.pts)));
      const bridges = (data.layers.jetBridges ?? []).filter((b) => b.pts.length >= 2).map((b) => world(b.pts));
      expect(obstacles.length).toBeGreaterThan(20);
      const rnd = seeded(7);
      const occupied: Pt[][] = [];
      let hits = 0;
      let clear = 0;
      // Centre the scatter on obstacle and bridge vertices so most samples are near something.
      const anchors: Pt[] = [...obstacles.map((r) => r[0]), ...bridges.map((p) => p[0])];
      for (let i = 0; i < 600; i++) {
        const a = anchors[Math.floor(rnd() * anchors.length)];
        const cx = a[0] + (rnd() - 0.5) * 180;
        const cy = a[1] + (rnd() - 0.5) * 180;
        const h = rnd() * Math.PI * 2;
        const ring = boxRing(cx, cy, Math.sin(h), -Math.cos(h), 30 + rnd() * 50, 30 + rnd() * 50);
        const fast = groundFootprintClear(ring, obstacles, bridges, occupied);
        const full = groundFootprintClearFullScan(ring, obstacles, bridges, occupied);
        expect(fast, `sample ${i} at ${cx.toFixed(1)},${cy.toFixed(1)}`).toBe(full);
        if (full) clear++;
        else hits++;
        if (i % 10 === 0) occupied.push(ring);
      }
      // Both outcomes must actually be exercised.
      expect(hits).toBeGreaterThan(50);
      expect(clear).toBeGreaterThan(50);
    }, 30_000);
  }
});
