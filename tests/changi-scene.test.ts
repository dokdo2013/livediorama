import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { getSceneManifest, isSceneId, GLOBAL_SCENE_CATALOG } from "../src/scenes/registry";
import { AIRPORT_TOWERS, type AirportMapData } from "../src/renderer/airport-map-layer";
import { AIRLINE_LIVERIES, AIRPORT_LIVERY_PROFILES, identifyAirline, SCENE_LIVERY_PROFILES } from "../src/renderer/diorama/airline-liveries";
import { parseLdm } from "../src/renderer/models/ldm";
import { distanceMeters } from "../src/core/projection";

const scene = getSceneManifest("singapore-changi");
const map = JSON.parse(fs.readFileSync(`public${scene.mapUrl}`, "utf8")) as AirportMapData;
const lm = (id: string) => map.landmarks!.find(l => l.id === `sin-${id}`)!;

describe("Changi actual scene, not North Port fallback", () => {
  it("resolves URL id, real manifest, weather and common flight feed allowlists", () => {
    expect(isSceneId("singapore-changi")).toBe(true);
    expect(scene.id).toBe("singapore-changi");
    expect(scene.domain).toBe("aviation");
    expect(scene.weatherStation).toBe("WSSS");
    expect(GLOBAL_SCENE_CATALOG.find(s => s.id === scene.id)?.status).toBe("live");
    expect(fs.readFileSync("functions/api/_guard.js", "utf8")).toContain('"singapore-changi": { domain: "aviation"');
    expect(fs.readFileSync("ops/adsb-relay/relay.py", "utf8")).toContain('"singapore-changi": (1.3598, 103.9915, 24)');
    const sample = JSON.parse(fs.readFileSync(`public${scene.sampleFlightsUrl}`, "utf8"));
    expect(sample.flights).toEqual([]); // No invented aircraft movement in the live view.
  });
  it("ships mapped runways, terminals, gate nodes and bridge geometry", () => {
    expect(map.scene).toBe(scene.id);
    expect(map.layers.runways.length).toBeGreaterThanOrEqual(3);
    expect(map.layers.taxiways.length).toBeGreaterThan(50);
    expect(map.layers.jetBridges!.length).toBeGreaterThan(40);
    expect(map.layers.gates!.length).toBeGreaterThan(40);
    expect(map.layers.buildings.length).toBeGreaterThan(30);
    for (const id of ["t1", "t2", "t3", "t4", "jewel", "tower"]) {
      const l = lm(id);
      expect(l).toBeDefined();
      expect(l.lon).toBeGreaterThan(scene.bbox.minLon);
      expect(l.lon).toBeLessThan(scene.bbox.maxLon);
      expect(l.lat).toBeGreaterThan(scene.bbox.minLat);
      expect(l.lat).toBeLessThan(scene.bbox.maxLat);
    }
    expect(lm("t1").lat).toBeGreaterThan(lm("t2").lat);
    expect(lm("t3").lon).toBeLessThan(lm("t2").lon);
    expect(lm("t4").lat).toBeLessThan(lm("t2").lat);
    expect(distanceMeters(lm("tower").lon,lm("tower").lat,lm("jewel").lon,lm("jewel").lat)).toBeGreaterThan(100);
  });
  it("uses a dedicated Singapore / Scoot profile for both live and parked aircraft", () => {
    expect(map.liveryProfile).toBe("sin");
    expect(SCENE_LIVERY_PROFILES[scene.id]).toBe("sin");
    expect(AIRPORT_LIVERY_PROFILES.sin).toEqual(["SQ", "TR"]);
    expect(identifyAirline("SIA318")).toBe("SQ");
    expect(identifyAirline("TGW12")).toBe("TR");
    expect(identifyAirline("", "Scoot")).toBe("TR");
    expect(AIRLINE_LIVERIES.SQ.pattern).toBe(13);
    expect(AIRLINE_LIVERIES.TR.pattern).toBe(14);
  });
  it("loads the Blender landmark through the common static tower table at approximate metre scale", () => {
    const tower = AIRPORT_TOWERS[scene.id].main;
    expect(tower.model).toBe("landmark-changi-tower");
    expect(map.tower!.height).toBe(tower.height);
    expect([lm("tower").lon,lm("tower").lat]).toEqual([map.tower!.lon,map.tower!.lat]);
    const bytes = fs.readFileSync(`public/models/${tower.model}.ldm`);
    const model = parseLdm(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
    expect(model.max[2]).toBeCloseTo(78, 1);
    expect(model.min[2]).toBe(0);
    expect(model.max[0]-model.min[0]).toBeCloseTo(24,1);
    expect(model.slots.map(s=>s.name)).toEqual(expect.arrayContaining(["shaft","glass","cab","roof"]));
    expect(bytes.length).toBeLessThan(65000);
  });
});
