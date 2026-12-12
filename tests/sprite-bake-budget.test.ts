import { describe, expect, it } from "vitest";
import { quantiseStretch, trainModelPpm, bodyStretchForMinPx } from "../src/renderer/corridor-sprites";
import { spriteFamilyKey } from "../src/renderer/models/sprites";

describe("sprite bake budget", () => {
  it("quantises the livery stretch to a handful of keys across a full zoom-out", () => {
    const keys = new Set<number>();
    for (let zoom = 1.2; zoom >= 0.12; zoom -= 0.002) {
      keys.add(quantiseStretch(Math.max(1, bodyStretchForMinPx(0.6, zoom))));
    }
    // ~540 zoom steps, but only a few dozen distinct stretches.
    expect(keys.size).toBeLessThan(40);
  });

  it("keeps quantised stretch within 5 % of the exact one", () => {
    for (let s = 1; s < 14; s += 0.013) {
      expect(Math.abs(quantiseStretch(s) - s) / s).toBeLessThan(0.05);
    }
  });

  it("bakes trains at the drawn resolution, not a fixed floor", () => {
    // Zoomed out at 2x DPR (oversample 3): far below the old 4 / 11 ppm floors.
    expect(trainModelPpm(0.3, 3)).toBeLessThanOrEqual(1.5);
    // Default rail zoom keeps a sharp raster.
    expect(trainModelPpm(1.1, 3)).toBeGreaterThanOrEqual(2.8);
    // Never above the 24 ppm cap.
    expect(trainModelPpm(20, 3)).toBeLessThanOrEqual(24);
  });

  it("puts bakes that differ only by stretch, pitch or scale in one stand-in family", () => {
    const base = { angle: 0, pitch: 0.6, lift: 1, ppm: 4, colors: { body: "#fff" }, livery: "KTX/1.35", scale: [1, 1.35, 1.35] as [number, number, number] };
    const a = spriteFamilyKey("train-ktx-car", base, 72);
    const b = spriteFamilyKey("train-ktx-car", { ...base, pitch: 0.7, livery: "KTX/4.76", scale: [1, 4.76, 4.76] }, 72);
    const c = spriteFamilyKey("train-ktx-car", { ...base, colors: { body: "#000" } }, 72);
    const d = spriteFamilyKey("train-ktx-power", base, 72);
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).not.toBe(d);
  });
});
