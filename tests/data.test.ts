import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type {
  BerthSchedulePayload,
  OsmMapData,
  SampleReplayData,
  WorldAtlasData,
} from "../src/types/diorama";

const ROOT = path.resolve(process.cwd());

const SCENES = [
  { id: "busan-north-port", minVessels: 20, minLandmarks: 6 },
  { id: "busan-new-port", minVessels: 8, minLandmarks: 6 },
] as const;

describe("Scene Open Data JSON Integrity", () => {
  for (const sc of SCENES) {
    it(`validates ${sc.id} OSM map geometry and sample AIS replay`, () => {
      const mapPath = path.join(ROOT, "public", "scenes", sc.id, "data", "map-osm.json");
      const replayPath = path.join(ROOT, "public", "scenes", sc.id, "data", "sample-replay.json");

      expect(fs.existsSync(mapPath)).toBe(true);
      expect(fs.existsSync(replayPath)).toBe(true);

      const mapData = JSON.parse(fs.readFileSync(mapPath, "utf8")) as OsmMapData;
      expect(mapData.scene).toBe(sc.id);
      expect(mapData.landmarks.length).toBeGreaterThanOrEqual(sc.minLandmarks);
      expect(mapData.layers.landPolygons.length).toBeGreaterThan(0);
      expect(mapData.layers.seamarks.length).toBeGreaterThan(0);
      for (const lm of mapData.landmarks) {
        expect(lm.en.length).toBeGreaterThan(0);
        expect(lm.ko.length).toBeGreaterThan(0);
      }

      const replayData = JSON.parse(fs.readFileSync(replayPath, "utf8")) as SampleReplayData;
      expect(replayData.vessels.length).toBeGreaterThanOrEqual(sc.minVessels);
      const tracked = replayData.vessels.filter((v) => Array.isArray(v.track) && v.track.length >= 2);
      expect(tracked.length).toBeGreaterThanOrEqual(5);
    });
  }

  it("validates Busan New Port official berth schedule fallback and World Atlas land polygons", () => {
    const berthsPath = path.join(
      ROOT,
      "public",
      "scenes",
      "busan-new-port",
      "data",
      "sample-berths.json"
    );
    expect(fs.existsSync(berthsPath)).toBe(true);
    const berthsData = JSON.parse(fs.readFileSync(berthsPath, "utf8")) as BerthSchedulePayload;
    expect(berthsData.berths.length).toBeGreaterThanOrEqual(8);

    const atlasPath = path.join(ROOT, "public", "data", "world-atlas.json");
    expect(fs.existsSync(atlasPath)).toBe(true);
    const atlas = JSON.parse(fs.readFileSync(atlasPath, "utf8")) as WorldAtlasData;
    expect(atlas.polygons.length).toBeGreaterThanOrEqual(80);
  });

  it("includes DESIGN.md specification at repo root", () => {
    const designPath = path.join(ROOT, "DESIGN.md");
    expect(fs.existsSync(designPath)).toBe(true);
    const content = fs.readFileSync(designPath, "utf8");
    expect(content).toContain("version: alpha");
    expect(content).toContain("Cartographic Diorama Instrument");
  });
});
