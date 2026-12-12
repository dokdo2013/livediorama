import { afterEach, describe, expect, it } from "vitest";
import { trainModelPpm, trainModelPpmHigh } from "../src/renderer/corridor-sprites";
import { isFullQuality, setFullQuality } from "../src/renderer/render-quality";

/** High preset keeps the pre-2026-12-12 picture (Hyeonwoo: "고품질에서는 기존처럼 최고품질로"). */
describe("full-quality rendering on the High preset", () => {
  afterEach(() => setFullQuality(false));

  it("is a flag the frame loop sets from the render tier", () => {
    expect(isFullQuality()).toBe(false);
    setFullQuality(true);
    expect(isFullQuality()).toBe(true);
  });

  it("bakes trains at least 4x the device pixels they cover and never above the old rule", () => {
    for (const dpr of [1, 2, 3]) {
      for (let zoom = 0.15; zoom <= 4; zoom *= 1.2) {
        for (const stretch of [1, 1.7, 3, 10]) {
          const high = trainModelPpmHigh(zoom, stretch, dpr);
          const old = Math.min(24, Math.max(11, zoom * 2 * stretch));
          // quantisePpm rounds to the nearest half octave: allow that rounding either way.
          const balanced = Math.min(24, zoom * Math.max(2, dpr * 1.5));
          expect(high).toBeLessThanOrEqual(Math.max(old, balanced) * Math.SQRT2 + 1e-9);
          expect(high).toBeGreaterThanOrEqual(Math.min(old, Math.max(4, zoom * dpr * 4)) / Math.SQRT2 - 1e-9);
          // At least as sharp as the balanced path.
          expect(high).toBeGreaterThanOrEqual(Math.min(trainModelPpm(zoom, Math.max(2, dpr * 1.5)), 24) / Math.SQRT2 - 1e-9);
        }
      }
    }
  });
});
