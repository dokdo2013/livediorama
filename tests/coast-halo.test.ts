import { describe, expect, it } from "vitest";
import { coastHaloWidthM } from "../src/renderer/map-layer";

describe("coastHaloWidthM", () => {
  it("keeps the 42 m band at the wide default view", () => {
    expect(coastHaloWidthM(0.1)).toBe(42);
    expect(coastHaloWidthM(0.143)).toBeCloseTo(41.96, 1);
  });
  it("narrows to about 6 px on screen when zoomed in, never under 8 m", () => {
    expect(coastHaloWidthM(0.5) * 0.5).toBeCloseTo(6, 5);
    expect(coastHaloWidthM(1.2)).toBe(8);
    expect(coastHaloWidthM(6)).toBe(8);
  });
});
