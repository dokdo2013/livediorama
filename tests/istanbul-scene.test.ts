import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { getSceneManifest, isSceneId, GLOBAL_SCENE_CATALOG } from "../src/scenes/registry";
import { AIRPORT_TOWERS, type AirportMapData } from "../src/renderer/airport-map-layer";
import { AIRLINE_LIVERIES, AIRPORT_LIVERY_PROFILES, identifyAirline, SCENE_LIVERY_PROFILES } from "../src/renderer/diorama/airline-liveries";
import { getRegionStyle } from "../src/regions";
import { parseLdm } from "../src/renderer/models/ldm";
import { distanceMeters } from "../src/core/projection";
import { compassToWorldRad } from "../src/renderer/diorama/airfield";

const scene = getSceneManifest("istanbul-airport");
const map = JSON.parse(fs.readFileSync(`public${scene.mapUrl}`, "utf8")) as AirportMapData;
const lm = (id: string) => map.landmarks!.find((l) => l.id === `ist-${id}`)!;
const rwy = (ref: string) => map.layers.runways.find((r) => r.ref === ref)!;

describe("Istanbul Airport actual scene, not North Port fallback", () => {
  it("resolves URL id, real manifest, region, weather and common flight feed allowlists", () => {
    expect(isSceneId("istanbul-airport")).toBe(true);
    expect(scene.id).toBe("istanbul-airport");
    expect(scene.domain).toBe("aviation");
    expect(scene.weatherStation).toBe("LTFM");
    expect(getRegionStyle(scene.region).id).toBe("tr-istanbul");
    expect(GLOBAL_SCENE_CATALOG.find((s) => s.id === scene.id)?.status).toBe("live");
    expect(fs.readFileSync("functions/api/_guard.js", "utf8")).toContain('"istanbul-airport": { domain: "aviation"');
    expect(fs.readFileSync("ops/adsb-relay/relay.py", "utf8")).toContain('"istanbul-airport": (41.2753, 28.7519, 24)');
    const sample = JSON.parse(fs.readFileSync(`public${scene.sampleFlightsUrl}`, "utf8"));
    expect(sample.flights).toEqual([]); // No invented aircraft movement in the live view.
  });

  it("ships every mapped runway with OSM widths and the parallel west/east layout", () => {
    const refs = map.layers.runways.map((r) => r.ref).sort();
    // "09" was a partial designator; every other runway carries both ends, and the reciprocal of 09
    // is 27 (2026-07 Istanbul review).
    // OSM for the IST field itself carries exactly three runways (ways 584275418, 612294181,
    // 779050479). The scene used to include 09/27 and 16R/34L / 16L/34R, which belong to other
    // historic Istanbul airfields inside its wide bbox (2026-07 review).
    expect(refs).toEqual(["17L/35R", "17R/35L", "18/36"]);
    expect(rwy("17L/35R").width).toBe(60);
    expect(rwy("17R/35L").width).toBe(45);
    const len = (ref: string) => { const [a, b] = rwy(ref).pts; return distanceMeters(a[0], a[1], b[0], b[1]); };
    expect(len("17L/35R")).toBeGreaterThan(3900); // 4,100 m published
    expect(len("18/36")).toBeGreaterThan(2900);   // 3,060 m
    // 17-pair west of the terminal, 18/36 east of it.
    expect(lm("rwy-17l").lon).toBeLessThan(lm("terminal").lon);
    expect(lm("rwy-18").lon).toBeGreaterThan(lm("terminal").lon);
  });

  it("ships the single terminal, pier labels from gate refs, gates, aprons and taxiways", () => {
    expect(map.scene).toBe(scene.id);
    const terminals = map.layers.buildings.filter((b) => b.name === "Istanbul Airport Terminal Building");
    expect(terminals).toHaveLength(1);
    expect(map.layers.taxiways.length).toBeGreaterThan(300);
    expect(map.layers.gates!.length).toBeGreaterThan(80);
    expect(map.layers.aprons.length).toBeGreaterThan(10);
    for (const id of ["terminal", "tower", "pier-a", "pier-b", "pier-d", "pier-f", "pier-g"]) {
      const l = lm(id);
      expect(l).toBeDefined();
      expect(l.lon).toBeGreaterThan(scene.bbox.minLon);
      expect(l.lon).toBeLessThan(scene.bbox.maxLon);
      expect(l.lat).toBeGreaterThan(scene.bbox.minLat);
      expect(l.lat).toBeLessThan(scene.bbox.maxLat);
    }
    expect(lm("pier-a").lat).toBeLessThan(lm("pier-b").lat); // A south-west, B north-west
    expect(lm("pier-g").lat).toBeLessThan(lm("pier-f").lat); // G (domestic) south-east
    // The generic 98 m tower lift must not draw a second tower over the model or the unknown-height apron tower.
    expect(map.layers.buildings.some((b) => b.kind === "tower")).toBe(false);
    expect(distanceMeters(lm("tower").lon, lm("tower").lat, lm("terminal").lon, lm("terminal").lat)).toBeGreaterThan(2500);
  });

  it("turns OSM compass gate directions into world angles (x east, y south)", () => {
    const v = (deg: number) => [Math.cos(compassToWorldRad(deg)), Math.sin(compassToWorldRad(deg))].map((n) => Math.round(n * 1e6) / 1e6 + 0);
    expect(v(0)).toEqual([0, -1]);   // north
    expect(v(90)).toEqual([1, 0]);   // east
    expect(v(180)).toEqual([0, 1]);  // south
    const directed = map.layers.gates!.filter((g) => g.direction !== undefined);
    expect(directed.length).toBeGreaterThan(40); // from mapped aeroway=parking_position lines
  });

  it("uses a dedicated Turkish Airlines / AJet stand profile and identifies Pegasus only from live data", () => {
    expect(map.liveryProfile).toBe("ist");
    expect(SCENE_LIVERY_PROFILES[scene.id]).toBe("ist");
    expect(new Set(AIRPORT_LIVERY_PROFILES.ist)).toEqual(new Set(["TK", "VF"]));
    expect(identifyAirline("THY1KF")).toBe("TK");
    expect(identifyAirline("TKJ8YZ")).toBe("VF");
    expect(identifyAirline("PGT123")).toBe("PC");
    expect(identifyAirline("", "AJet")).toBe("VF");
    expect(identifyAirline("", "Turkish Airlines")).toBe("TK");
    expect(identifyAirline("", "Pegasus Airlines")).toBe("PC");
    expect(AIRLINE_LIVERIES.TK).toMatchObject({ fuselage: "#FFFFFF", tail: "#C70A0C", pattern: 18 });
    expect(AIRLINE_LIVERIES.PC.pattern).toBe(19);
    expect(AIRLINE_LIVERIES.VF).toMatchObject({ tail: "#002554", tailAccent: "#008FDA", pattern: 20 });
  });

  it("loads the Blender tulip tower through the common static tower table at metre scale", () => {
    const tower = AIRPORT_TOWERS[scene.id].main;
    expect(tower.model).toBe("landmark-ist-tower");
    expect(map.tower!.height).toBe(tower.height);
    expect([lm("tower").lon, lm("tower").lat]).toEqual([map.tower!.lon, map.tower!.lat]);
    const bytes = fs.readFileSync(`public/models/${tower.model}.ldm`);
    const model = parseLdm(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    expect(model.max[2]).toBeCloseTo(90, 1);
    expect(model.min[2]).toBe(0);
    expect(model.max[0] - model.min[0]).toBeGreaterThan(15);
    expect(model.max[0] - model.min[0]).toBeLessThan(22);
    expect(model.slots.map((s) => s.name)).toEqual(expect.arrayContaining(["shaft", "petal", "glass", "cab", "roof"]));
    expect(bytes.length).toBeLessThan(80000);
  });
});
