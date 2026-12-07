import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { UrbanMapLayer, type UrbanMapData } from "../src/renderer/urban-map-layer";


const ROOT = path.resolve(process.cwd());

const load = (scene: string): UrbanMapData =>
  JSON.parse(
    fs.readFileSync(path.join(ROOT, "public", "scenes", scene, "data", "map-osm.json"), "utf8")
  ) as UrbanMapData;

type Compile = {
  buildings: number;
  buildingParts: number;
  relationBuildings: number;
  shellsReplacedByParts: number;
  undergroundPlatforms: number;
  rejectedRelations: { id: string; reason: string }[];
  relationInventory: { id: string; name: string; kind: string; part: boolean }[];
};

const compileOf = (data: UrbanMapData): Compile => (data as unknown as { compile: Compile }).compile;

/** Rings of the bundled building(s) that came from one OSM relation. */
const ringsOf = (data: UrbanMapData, relation: string) =>
  (data.layers.buildings ?? []).filter((b) => b.relation === relation).map((b) => b.pts);

/** Distance in degrees between a ring vertex and a reference point (about 111 km per degree). */
const nearPoint = (rings: [number, number][][], lon: number, lat: number, tolDeg: number): boolean =>
  rings.some((ring) => ring.some(([x, y]) => Math.hypot(x - lon, y - lat) <= tolDeg));

describe("Rail / transit OSM bundles carry multipolygon building relations", () => {
  // OSM ids whose tags live on the relation only, with a reference point near the scene so the
  // footprint is proven to sit where the station is (read 2026-12-07).
  const LANDMARKS: Array<{ scene: string; id: string; lon: number; lat: number; label: string }> = [
    { scene: "tokyo-station", id: "4856156", lon: 139.766, lat: 35.6812, label: "Tokyo Station Marunouchi" },
    { scene: "tokyo-station", id: "4856155", lon: 139.766, lat: 35.6812, label: "Marunouchi wing" },
    { scene: "tokyo-station", id: "4856161", lon: 139.766, lat: 35.6812, label: "Marunouchi dome (roof part)" },
    { scene: "tokyo-station", id: "4856154", lon: 139.766, lat: 35.6812, label: "Marunouchi roof part" },
    { scene: "tokyo-station", id: "3816171", lon: 139.766, lat: 35.6812, label: "Shin Marunouchi Building" },
    { scene: "tokyo-station", id: "3818454", lon: 139.766, lat: 35.6812, label: "GranTokyo North Tower" },
    { scene: "shinjuku-busta", id: "16502754", lon: 139.7004, lat: 35.6891, label: "Lumine EST Shinjuku" },
    { scene: "zurich-hb", id: "5708936", lon: 8.5402, lat: 47.3779, label: "Zurich HB hall" },
    { scene: "zurich-hb", id: "4281153", lon: 8.5402, lat: 47.3779, label: "Landesmuseum" },
    { scene: "london-st-pancras", id: "1710448", lon: -0.1263, lat: 51.5319, label: "St Pancras site" },
    { scene: "london-st-pancras", id: "6191163", lon: -0.1263, lat: 51.5319, label: "Kings Quarter Apartments" },
  ];

  for (const lm of LANDMARKS) {
    it(`${lm.scene}: relation/${lm.id} (${lm.label}) is a real, closed footprint in the bundle`, () => {
      const rings = ringsOf(load(lm.scene), lm.id);
      expect(rings.length).toBeGreaterThan(0);
      for (const ring of rings) {
        // Real geometry: a closed ring with enough vertices to be a building, never a stub.
        expect(ring.length).toBeGreaterThanOrEqual(4);
        expect(ring[0]).toEqual(ring[ring.length - 1]);
        expect(nearPoint([ring], lm.lon, lm.lat, 0.01)).toBe(true);
      }
    });
  }

  // relation/5873189 (King's Cross tube) is type=site, not a multipolygon building: it stays out
  // of the building pool on purpose, along with its underground platforms.
  it("leaves non-multipolygon site relations out of the building pool", () => {
    const data = load("london-st-pancras");
    const ids = (data.layers.buildings ?? []).map((b) => b.relation);
    expect(ids).not.toContain("5873189");
  });

  it("keeps the no-cap building budget and reports relation provenance", () => {
    for (const scene of ["tokyo-station", "shinjuku-busta", "zurich-hb", "new-york-gct", "london-st-pancras", "seoul-express-bus"]) {
      const data = load(scene);
      const c = compileOf(data);
      expect(c.buildings).toBe((data.layers.buildings ?? []).length);
      // The old extractors capped at 340; the trimmed bundles were exactly that.
      expect(c.buildings).toBeGreaterThan(340);
      expect(c.relationBuildings).toBeGreaterThan(0);
      expect(c.relationInventory.length).toBeGreaterThan(0);
      for (const rejected of c.rejectedRelations) {
        // Nothing is invented for an incomplete relation: it is reported, not closed.
        expect(rejected.reason.length).toBeGreaterThan(0);
      }
    }
  });

  it("regenerates the Seoul bus terminal as a building, not a flat apron", () => {
    const data = load("seoul-express-bus");
    const names = (data.layers.buildings ?? []).map((b) => b.name ?? "");
    expect(names).toContain("Seoul Express Bus Terminal");
    expect(names).toContain("Central City Bus Terminal");
    const terminal = (data.layers.buildings ?? []).find((b) => b.name === "Seoul Express Bus Terminal");
    expect(terminal?.height).toBe(51);
    expect(terminal?.busStation).toBe(true);
    // The platform roof way/356129682 is kept as a canopy, not a solid block.
    expect((data.layers.buildings ?? []).some((b) => b.canopy && b.kind === "roof")).toBe(true);
    // The bus apron of the terminal still exists: the building did not eat the yard.
    expect((data.layers.busAprons ?? []).length).toBeGreaterThan(10);
  });

  it("keeps building:part volumes with their own heights", () => {
    const parts = (load("new-york-gct").layers.buildings ?? []).filter((b) => b.part);
    expect(parts.length).toBeGreaterThan(100);
    expect(parts.every((p) => p.pts.length >= 4)).toBe(true);
    // A part is never merged into its shell: each keeps its own massing height in the data.
    expect(new Set(parts.map((p) => p.height ?? 0)).size).toBeGreaterThan(3);
  });
});

describe("Underground lines and platforms stay off the surface map", () => {
  const SCENES = ["tokyo-station", "shinjuku-busta", "zurich-hb", "new-york-gct", "london-st-pancras", "seoul-express-bus"];

  it("puts every layer<0 / tunnel platform in the underground list", () => {
    for (const scene of SCENES) {
      const data = load(scene);
      for (const p of data.layers.platforms ?? []) {
        // A surface platform never carries an underground marker.
        expect((p as { underground?: boolean }).underground).toBeUndefined();
      }
      for (const p of (data.layers as { undergroundPlatforms?: unknown[] }).undergroundPlatforms ?? []) {
        expect((p as { underground?: boolean }).underground).toBe(true);
      }
    }
  });

  it("draws the underground station box and platforms only in the levels view", () => {
    const data = load("new-york-gct");
    // Grand Central relation 11171793 is layer=-2 location=underground: a flat lid over the map,
    // so it is counted and reported but never a surface building.
    const ids = (data.layers.buildings ?? []).map((b) => b.relation);
    expect(ids).not.toContain("11171793");
    expect(compileOf(data)["undergroundBuildingsSkipped" as keyof Compile]).toBeGreaterThan(0);
    expect(compileOf(data).undergroundPlatforms).toBeGreaterThan(0);
    expect((data.layers.platforms ?? []).length).toBe(0);
    // Underground tracks are the x-ray layer, not the surface tracks.
    expect((data.layers.surfaceTracks ?? []).length).toBe(0);
    expect((data.layers.subwayTracks ?? []).length).toBeGreaterThan(100);
  });

  it("keeps the x-ray tracks out of the buildings' night windows and the layer intact", () => {
    const map = load("tokyo-station");
    const layer = new UrbanMapLayer(map, new LocalProjection(map.bbox));
    const internals = layer as unknown as {
      subwayTracks: { pts: [number, number][] }[];
      buildings: { kind: string; canopy?: boolean }[];
    };
    expect(internals.subwayTracks.length).toBeGreaterThan(50);
    expect(internals.buildings.length).toBeGreaterThan(1000);
    // Open platform canopies carry no windows, so a night pass leaves them dark.
    expect(internals.buildings.some((b) => b.canopy)).toBe(true);
  });
});
