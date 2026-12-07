import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { getSceneManifest } from "../src/scenes/registry";
import { AirportMapLayer, type AirportMapData } from "../src/renderer/airport-map-layer";
import { resolvePalette } from "../src/renderer/palette";
import { LocalProjection } from "../src/core/projection";

/**
 * Terminal roofs are light silver-grey metal in Esri World Imagery (#B0BAB3-#C8CCC5 at SFO, ICN,
 * HND, LHR, DXB and CDG). Every production review read the old cream/peach roofs carrying dark
 * #444C5C panel rows as "solar panels on every roof"; this pins a near-neutral light roof and roof
 * panels that differ from it only slightly.
 */
const scene = getSceneManifest("san-francisco-airport");
const map = JSON.parse(fs.readFileSync(`public${scene.mapUrl}`, "utf8")) as AirportMapData;
type Tones = { roof: string; roofBand: string; plainRoof: string; panel: string };
const tones = (night: number): Tones =>
  (new AirportMapLayer(map, new LocalProjection(scene.bbox)) as unknown as { tones(p: ReturnType<typeof resolvePalette>): Tones }).tones(
    resolvePalette({ night, dusk: 0 })
  );
const rgb = (c: string): [number, number, number] => {
  const m = /^rgb\((\d+),(\d+),(\d+)\)$/.exec(c.replace(/\s/g, ""));
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
  const n = parseInt(c.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const chroma = (c: [number, number, number]) => Math.max(...c) - Math.min(...c);
const luma = (c: [number, number, number]) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];

describe("airport terminal roof tone", () => {
  it("draws day roofs as light, near-neutral metal", () => {
    const t = tones(0);
    for (const k of ["roof", "roofBand", "plainRoof"] as const) {
      const c = rgb(t[k]);
      expect(chroma(c), k).toBeLessThanOrEqual(10);
      expect(luma(c), k).toBeGreaterThan(180);
    }
  });

  it("keeps roof panels a quiet seam, not dark arrays", () => {
    const t = tones(0);
    const gap = luma(rgb(t.roof)) - luma(rgb(t.panel));
    expect(gap).toBeGreaterThan(10);
    expect(gap).toBeLessThan(45);
    expect(chroma(rgb(t.panel))).toBeLessThanOrEqual(12);
  });

  it("leaves the night roof tones dark", () => {
    const t = tones(1);
    expect(luma(rgb(t.roof))).toBeLessThan(110);
  });
});
