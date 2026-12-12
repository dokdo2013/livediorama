import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { wetLineRuns } from "../src/renderer/diorama/water-line";
import { LocalProjection } from "../src/core/projection";
import { HarborMapLayer } from "../src/renderer/map-layer";
import { getSceneManifest } from "../src/scenes/registry";
import type { OsmMapData } from "../src/types/diorama";

describe("wet-only fairway", () => {
  it("splits around a solid land interval without drawing a replacement chord", () => {
    const runs = wetLineRuns([[0, 0], [100, 0]], (x) => x < 40 || x > 60, 5, 0);
    expect(runs).toHaveLength(2);
    expect(runs[0].at(-1)![0]).toBe(35);
    expect(runs[1][0][0]).toBe(65);
  });
  it("retains a continuous open-water bend", () => {
    const runs = wetLineRuns([[0, 0], [20, 0], [20, 20]], () => true, 5, 0);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toContainEqual([20, 0]);
    expect(runs[0].at(-1)).toEqual([20, 20]);
  });
  it("cuts the actual BCT land crossing and keeps retained segment samples wet", () => {
    const scene = getSceneManifest("busan-new-port");
    const data = JSON.parse(fs.readFileSync("public/scenes/busan-new-port/data/map-osm.json", "utf8")) as OsmMapData;
    const layer = new HarborMapLayer(data, new LocalProjection(scene.bbox), scene);
    const point = new LocalProjection(scene.bbox).lonLatToWorld(128.795, 35.056);
    expect(layer.isWater(point.x, point.y)).toBe(false);
    expect(layer.channelRuns.length).toBeGreaterThan(1);
    for (const run of layer.channelRuns) {
      for (let i = 1; i < run.length; i++) {
        const a = run[i - 1], b = run[i];
        for (let k = 0; k <= 4; k++) {
          const t = k / 4;
          expect(layer.isWater(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)).toBe(true);
        }
      }
    }
  });
});
