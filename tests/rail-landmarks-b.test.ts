import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { parseLdm } from "../src/renderer/models/ldm";
import { matchUrbanLandmark, URBAN_LANDMARKS } from "../src/renderer/diorama/urban-landmarks";
import { ElevationIndex } from "../src/renderer/diorama/rail-structures";
import type { UrbanMapData } from "../src/renderer/urban-map-layer";
import type { OsmPolygon } from "../src/types/diorama";

const bundle = (scene: string): UrbanMapData =>
  JSON.parse(fs.readFileSync(`public/scenes/${scene}/data/map-osm.json`, "utf8")) as UrbanMapData;

const open = (pts: [number, number][]): [number, number][] =>
  pts.length > 2 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1] ? pts.slice(0, -1) : pts;

describe("rail landmark meshes (Zurich HB, Landesmuseum, Tokyo Marunouchi)", () => {
  for (const lm of URBAN_LANDMARKS) {
    it(`${lm.model}: placed on the vertex mean of OSM relation ${lm.relation}`, () => {
      const shell = bundle(lm.scene).layers.buildings!.find((b) => b.relation === lm.relation && !b.part)!;
      expect(shell).toBeTruthy();
      const ring = open(shell.pts);
      const lon = ring.reduce((a, p) => a + p[0], 0) / ring.length;
      const lat = ring.reduce((a, p) => a + p[1], 0) / ring.length;
      expect(Math.abs(lon - lm.anchor.lon)).toBeLessThan(2e-6);
      expect(Math.abs(lat - lm.anchor.lat)).toBeLessThan(2e-6);
      expect(Math.hypot(lm.axis.east, lm.axis.south)).toBeCloseTo(1, 4);
    });

    it(`${lm.model}: the baked model carries the same frame and fits the outline`, () => {
      const bytes = fs.readFileSync(`public/models/${lm.model}.ldm`);
      const model = parseLdm(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
      const header = model as unknown as { anchor: [number, number]; worldAxis: [number, number] };
      expect(header.anchor[0]).toBeCloseTo(lm.anchor.lon, 6);
      expect(header.anchor[1]).toBeCloseTo(lm.anchor.lat, 6);
      expect(header.worldAxis[0]).toBeCloseTo(lm.axis.east, 5);
      expect(header.worldAxis[1]).toBeCloseTo(lm.axis.south, 5);
      expect(model.min[2]).toBeGreaterThanOrEqual(-0.01);
      expect(model.max[2]).toBeCloseTo(lm.height, 0);
      expect(model.vertexCount).toBeLessThan(60_000);
    });
  }

  it("replaces the station shell and hides its named parts in its own scene only", () => {
    const zurich = bundle("zurich-hb").layers.buildings!;
    const shell = zurich.find((b) => b.relation === "5708936")!;
    expect(matchUrbanLandmark("zurich-hb", shell)?.shell).toBe(true);
    for (const name of ["Südtrakt", "Wannerhalle", "Nordtrakt"]) {
      const part = zurich.find((b) => b.name === name)!;
      expect(matchUrbanLandmark("zurich-hb", part)?.shell).toBe(false);
    }
    expect(matchUrbanLandmark("tokyo-station", shell)).toBeNull();
    expect(matchUrbanLandmark("zurich-hb", { name: "Sihlpost" })).toBeNull();
  });
});

describe("Zurich Gleishalle and Limmat (rail_landmarks_b.py)", () => {
  const map = bundle("zurich-hb");
  it("splits the one 4.4 ha shed slab into one roof per platform", () => {
    const strips = map.layers.buildings!.filter((b) => (b as OsmPolygon).hallRoof);
    expect(strips.length).toBe(9);
    const refs = strips.map((b) => (b as OsmPolygon).hallRoof!.platform).sort();
    expect(refs).toEqual(["10;11", "12;13", "14;15", "16;17", "18", "3", "4;5", "6;7", "8;9"].sort());
    // No slab wider than 4,000 m2 is left over the tracks.
    expect(map.layers.buildings!.some((b) => b.kind === "roof" && b.height === 6 && !(b as OsmPolygon).hallRoof && b.pts.length > 10)).toBe(false);
  });
  it("adds the Limmat river surface from relation 1598599", () => {
    expect(map.layers.water!.some((w) => (w as OsmPolygon).source === "relation/1598599")).toBe(true);
  });
});

describe("Tokyo viaduct and moats", () => {
  const map = bundle("tokyo-station");
  it("lifts every OSM layer>=1 surface track onto the viaduct", () => {
    const tracks = map.layers.surfaceTracks!;
    expect(tracks.every((t) => (t.layer ?? 0) < 1 || (t.elev ?? 0) >= 7)).toBe(true);
  });
  it("draws the Imperial Palace moats", () => {
    const names = new Set(map.layers.water!.map((w) => w.name));
    for (const moat of ["和田倉濠", "馬場先濠", "日比谷濠"]) expect(names.has(moat)).toBe(true);
  });
});

describe("Busta Shinjuku deck", () => {
  const map = bundle("shinjuku-busta");
  it("keeps one bus deck on OSM way 137189956 and no floating bridge", () => {
    const decks = map.layers.buildings!.filter((b) => (b as OsmPolygon).busDeck);
    expect(decks.length).toBe(1);
    expect((decks[0] as OsmPolygon).source).toBe("way/137189956");
    expect(map.layers.bridges!.every((b) => (b as OsmPolygon).lift === 0)).toBe(true);
  });
});

describe("ElevationIndex", () => {
  it("lifts points on a viaduct or a deck and leaves the street at 0", () => {
    const idx = new ElevationIndex(
      [{ a: [0, 0], b: [100, 0], z: 7 }],
      [{ pts: [[200, 200], [240, 200], [240, 240], [200, 240]], z: 10, minX: 200, maxX: 240, minY: 200, maxY: 240 }]
    );
    expect(idx.at(50, 3)).toBe(7);
    expect(idx.at(50, 20)).toBe(0);
    expect(idx.at(220, 220)).toBe(10);
    expect(idx.at(260, 220)).toBe(0);
  });
});
