import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { overTrackBuildings } from "../src/renderer/diorama/over-track";
import { LocalProjection } from "../src/core/projection";
import type { Pt } from "../src/renderer/diorama/geometry";

const rect = (x1: number, y1: number, x2: number, y2: number): Pt[] => [[x1, y1], [x2, y1], [x2, y2], [x1, y2]];

describe("over-track station roofs", () => {
  it("flags a hall crossed by a track even when no track vertex lies inside it", () => {
    const hall = rect(-20, -60, 20, 60);
    const beside = rect(-20, 80, 20, 200);
    expect(overTrackBuildings([hall, beside], [[[-200, 0], [200, 0]]])).toEqual([true, false]);
  });

  it("ignores a building merely touched by a single sample", () => {
    expect(overTrackBuildings([rect(0, 0, 3, 3)], [[[1, 1], [500, 500]]])).toEqual([false]);
  });

  it("flags Seoul Station's restored concourse, not Culture Station 284", () => {
    const map = JSON.parse(fs.readFileSync("public/scenes/seoul-station/data/map-osm.json", "utf8"));
    const proj = new LocalProjection(map.bbox);
    const w = (pts: [number, number][]): Pt[] => pts.map(([lon, lat]) => { const p = proj.lonLatToWorld(lon, lat); return [p.x, p.y]; });
    const buildings = map.layers.buildings as Array<{ pts: [number, number][]; kind?: string; name?: string }>;
    const lines = [...(map.layers.surfaceTracks ?? []), ...(map.layers.platforms ?? [])].map((t: { pts: [number, number][] }) => w(t.pts));
    const flags = overTrackBuildings(buildings.map((b) => w(b.pts)), lines);
    const flagged = buildings.filter((_, i) => flags[i]);
    expect(flagged.some((b) => b.kind === "train_station")).toBe(true);
    expect(flagged.some((b) => /284/.test(b.name ?? ""))).toBe(false);
    // Only a handful of halls should move to the late roof pass.
    expect(flagged.length).toBeLessThan(8);
  });
});
