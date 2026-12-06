import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { getSceneManifest, isSceneId, GLOBAL_SCENE_CATALOG } from "../src/scenes/registry";
import { AIRPORT_TOWERS, type AirportMapData } from "../src/renderer/airport-map-layer";
import { AIRLINE_LIVERIES, AIRPORT_LIVERY_PROFILES, identifyAirline, SCENE_LIVERY_PROFILES } from "../src/renderer/diorama/airline-liveries";
import { parseLdm } from "../src/renderer/models/ldm";
import { distanceMeters, LocalProjection } from "../src/core/projection";
import { AirportMapLayer } from "../src/renderer/airport-map-layer";
import { standFootprints } from "../src/renderer/diorama/airfield";
import { pointInPolygon } from "../src/renderer/diorama/geometry";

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

const ldm = (name: string) => {
  const bytes = fs.readFileSync(`public/models/${name}.ldm`);
  return { size: bytes.length, model: parseLdm(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)) };
};
const lengthM = (pts: [number, number][]) => pts.slice(1).reduce((s, q, i) => s + distanceMeters(pts[i][0], pts[i][1], q[0], q[1]), 0);

describe("Changi follow-up: Jewel dome, tower scale, data hygiene, labels, lights", () => {
  it("draws Jewel with the baked toroidal dome in place of the OSM block, lit at night", () => {
    const jewel = AIRPORT_TOWERS[scene.id].extra!.find((t) => t.id === "sin-jewel")!;
    expect(jewel.model).toBe("landmark-changi-jewel");
    expect(jewel.lit).toBe(true);
    expect(jewel.nightHalo).toBeGreaterThan(0);
    // The OSM footprint it replaces (way 744520551, height 37) still exists for shadow and stands.
    const osm = map.layers.buildings.find((b) => b.name === jewel.replaces)!;
    expect(osm.height).toBe(37);
    expect(jewel.height).toBe(37);
    expect([jewel.lon, jewel.lat]).toEqual([lm("jewel").lon, lm("jewel").lat]);
    const { size, model } = ldm(jewel.model);
    // 200 x 150 m toroid turned 26.2 deg off east: about 192 x 162 m on the map axes, 37 m high.
    expect(model.max[0] - model.min[0]).toBeGreaterThan(180);
    expect(model.max[0] - model.min[0]).toBeLessThan(205);
    expect(model.max[1] - model.min[1]).toBeGreaterThan(150);
    expect(model.max[2]).toBeGreaterThan(36.5);
    expect(model.max[2]).toBeLessThan(38);
    expect(model.slots.map((s) => s.name)).toEqual(expect.arrayContaining(["glass", "lattice", "vortex", "oculus"]));
    expect(model.slots.find((s) => s.name === "glass")!.kind).toBe("glass");
    expect(model.slots.find((s) => s.name === "vortex")!.kind).toBe("light");
    expect(size).toBeLessThan(65_000);
  });

  it("scales every airport tower model by the same metre rule as SFO and ICN", () => {
    // OSM way 173010406: height=78. The renderer draws every baked tower at model metres, so the
    // only scale input is the table height, which must equal the baked mesh height for each scene.
    for (const [id, towers] of Object.entries(AIRPORT_TOWERS)) {
      for (const t of [towers.main, ...(towers.extra ?? [])]) {
        expect(ldm(t.model).model.max[2], `${id} ${t.model}`).toBeCloseTo(t.height, 0);
      }
    }
    expect(AIRPORT_TOWERS[scene.id].main.height / AIRPORT_TOWERS[scene.id].extra![0].height).toBeCloseTo(78 / 37, 2);
  });

  it("drops the duplicate T1 outline and over-long mapped bridges from the bundled data", () => {
    const t1 = map.layers.buildings.find((b) => b.name === "Changi Airport Terminal 1")!;
    const dupes = map.layers.buildings.filter((b) => b !== t1 && b.kind === "terminal" &&
      b.pts.filter(([x, y]) => pointInPolygon(x, y, t1.pts)).length / b.pts.length > 0.95);
    expect(dupes).toEqual([]);
    expect(map.layers.jetBridges!.every((j) => lengthM(j.pts) <= 60)).toBe(true);
    expect(map.layers.jetBridges!.length).toBe(79);
    for (const [id, name] of [["t1", "Terminal 1"], ["t2", "Terminal 2"], ["t3", "Terminal 3"], ["t4", "Terminal 4"]]) {
      const ring = map.layers.buildings.find((b) => b.name === `Changi Airport ${name}`)!.pts;
      expect(pointInPolygon(lm(id).lon, lm(id).lat, ring), `${name} label inside its outline`).toBe(true);
    }
    expect(lm("tower").en).toBe("Changi Control Tower");
    // Three runways, each named: the old log claimed a 4-runway airfield.
    expect(map.landmarks!.filter((l) => l.kind === "runway").map((l) => l.en).sort())
      .toEqual(["Runway 02C/20C", "Runway 02L/20R", "Runway 02R/20L"]);
    for (const f of ["src/i18n/en.ts", "src/i18n/ko.ts"]) expect(fs.readFileSync(f, "utf8")).not.toMatch(/4-runway|4활주로/);
  });

  it("parks no airframe on a taxiway and keeps every drawn bridge under 60 m", () => {
    const layer = new AirportMapLayer(map, new LocalProjection(scene.bbox)) as unknown as {
      stands: Array<{ x: number; y: number; headingRad: number; heavy: boolean }>;
      bridgeLines: [number, number][][];
      taxiways: [number, number][][];
    };
    expect(layer.stands.length).toBeGreaterThan(30);
    const len = (p: [number, number][]) => p.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);
    expect(Math.max(...layer.bridgeLines.map(len))).toBeLessThan(60);
    const gap = (p: [number, number], a: [number, number], b: [number, number]) => {
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
    };
    let nearest = Infinity;
    for (const s of layer.stands) {
      for (const hull of standFootprints(s)) for (const v of hull) for (const tw of layer.taxiways) {
        for (let k = 0; k + 1 < tw.length; k++) nearest = Math.min(nearest, gap(v, tw[k], tw[k + 1]));
      }
    }
    expect(nearest).toBeGreaterThanOrEqual(3);
  }, 20_000);

  it("samples taxiway lamps once: green centre line every 30 m, blue edges off the aprons", () => {
    const layer = new AirportMapLayer(map, new LocalProjection(scene.bbox)) as unknown as {
      planTaxiwayLamps(): { centre: Float32Array; edge: Float32Array };
    };
    const lamps = layer.planTaxiwayLamps();
    expect(lamps.centre.length / 2).toBeGreaterThan(3000);
    expect(lamps.edge.length / 2).toBeGreaterThan(1000);
    expect(lamps.edge.length).toBeLessThan(lamps.centre.length * 2);
  });
});
