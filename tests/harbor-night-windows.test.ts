import { describe, expect, it } from "vitest";
import { nightWindowGrid } from "../src/renderer/map-layer";

describe("nightWindowGrid", () => {
  it("keeps one window per cell when zoomed in", () => {
    expect(nightWindowGrid(0.5)).toEqual({ cellM: 6, rowM: 3.3, share: 0.36, alpha: 1 });
    expect(nightWindowGrid(2)).toEqual({ cellM: 6, rowM: 3.3, share: 0.36, alpha: 1 });
  });

  it("merges windows into cells of about 2 px at the wide default view", () => {
    for (const z of [0.08, 0.12, 0.18, 0.25]) {
      const g = nightWindowGrid(z);
      expect(g.cellM * z).toBeGreaterThanOrEqual(2.2 - 1e-9);
      expect(g.rowM * z).toBeGreaterThanOrEqual(2.0 - 1e-9);
      expect(g.cellM).toBeGreaterThanOrEqual(6);
      expect(g.alpha).toBeLessThan(1);
    }
  });

  it("gives a 60 m wide, 30 m tall block at zoom 0.18 at least one lit-able cell", () => {
    const g = nightWindowGrid(0.18);
    expect(Math.floor(60 / g.cellM)).toBeGreaterThanOrEqual(4);
    expect(Math.floor(30 / g.rowM)).toBeGreaterThanOrEqual(2);
  });
});
