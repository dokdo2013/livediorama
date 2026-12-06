import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { SCENE_LIST, GLOBAL_SCENE_CATALOG, getSceneManifest, isSceneId, SHANGHAI_YANGSHAN_SCENE, getSceneTimezone } from "../src/scenes/registry";
import { LocalProjection } from "../src/core/projection";
import { HarborMapLayer } from "../src/renderer/map-layer";
import { parseWeatherPhenomena } from "../src/renderer/atmosphere";
import type { OsmMapData } from "../src/types/diorama";
// Same server allowlist used by live AIS, weather and traffic, not a new fake feed.
// @ts-expect-error Pages Functions are intentionally plain JS.
import { getAllowedScene } from "../functions/api/_guard.js";
const id = "shanghai-yangshan";
const map = JSON.parse(fs.readFileSync(`public/scenes/${id}/data/map-osm.json`, "utf8")) as OsmMapData;

describe("Yangshan is a real maritime scene, not the Busan fallback", () => {
  it("resolves the URL ID, world card and server-side AIS configuration", () => {
    expect(isSceneId(id)).toBe(true);
    expect(getSceneManifest(id)).toBe(SHANGHAI_YANGSHAN_SCENE);
    expect(SCENE_LIST.some(s => s.id === id)).toBe(true);
    expect(GLOBAL_SCENE_CATALOG.find(s => s.id === id)?.status).toBe("live");
    expect(getAllowedScene(id).aisBbox).toBe("30.570,121.960,30.700,122.155");
    expect(getAllowedScene(id).weather).toBe("ZSPD");
    expect(getSceneTimezone(SHANGHAI_YANGSHAN_SCENE)).toEqual({offsetMin:480,label:"CST"});
    expect(map.scene).toBe(id);
  });
  it("loads island geometry, quays and the southern bridge approach in the shared renderer", () => {
    expect(map.layers.landPolygons.length).toBeGreaterThan(10);
    expect(map.layers.piers.length).toBeGreaterThan(10);
    expect(map.layers.bridges.some(b => b.pts.some(([lon,lat]) => lon < 122.01 && lat > 30.665))).toBe(true);
    const layer = new HarborMapLayer(map, new LocalProjection(SHANGHAI_YANGSHAN_SCENE.bbox), SHANGHAI_YANGSHAN_SCENE);
    expect(layer.landPolygons.length).toBeGreaterThan(10);
  });
  it("does not invent vessel positions", () => {
    const replay = JSON.parse(fs.readFileSync(`public/scenes/${id}/data/sample-replay.json`, "utf8"));
    expect(replay.vessels).toEqual([]);
  });
});

describe("Yangshan follow-up: bridge, reclamation, Phase IV, night", () => {
  const projection = new LocalProjection(SHANGHAI_YANGSHAN_SCENE.bbox);
  const layer = new HarborMapLayer(map, projection, SHANGHAI_YANGSHAN_SCENE);
  const world = (lon: number, lat: number) => projection.lonLatToWorld(lon, lat);
  const len = (pts: [number, number][]) =>
    pts.slice(1).reduce((s, p, i) => s + Math.hypot((p[0] - pts[i][0]) * 96000, (p[1] - pts[i][1]) * 111000), 0);

  it("keeps the Xiaoyangshan Tunnel between the two Donghai Bridge viaducts instead of a gap", () => {
    const tunnels = map.layers.tunnels ?? [];
    expect(tunnels.length).toBe(2);
    const ends = [...map.layers.bridges, ...map.layers.roads].flatMap((r) => [r.pts[0], r.pts[r.pts.length - 1]]);
    for (const t of tunnels) {
      for (const end of [t.pts[0], t.pts[t.pts.length - 1]]) {
        const d = Math.min(...ends.map((e) => Math.hypot((e[0] - end[0]) * 96000, (e[1] - end[1]) * 111000)));
        expect(d).toBeLessThan(30);
      }
    }
    // The hill the tunnel runs under is drawn (OSM natural=bare_rock).
    expect(map.layers.landuse.filter((l) => l.kind === "bare_rock").length).toBeGreaterThan(20);
  });

  it("drops the unverified 2.3 km offshore breakwater and keeps the imagery-checked seawall", () => {
    for (const bw of map.layers.breakwaters) expect(len(bw.pts)).toBeLessThan(1500);
    expect(map.layers.breakwaters.some((b) => b.pts[0][0] === 122.0892 && b.pts[0][1] === 30.6361)).toBe(true);
  });

  it("puts imagery-read quay cranes on the Phase IV quay with their terminal paint", () => {
    expect(SHANGHAI_YANGSHAN_SCENE.extraCranes?.length).toBe(28);
    const p4 = layer.cranes.filter((c) => c.terminal === "yangshan-p4");
    expect(p4.length).toBeGreaterThanOrEqual(26);
    for (const c of p4) {
      expect(c.kind).toBe("sts");
      expect(c.livery?.key).toBe("ys-p4");
      // Boom points to the sea south of the quay.
      expect(c.dy).toBeGreaterThan(0.5);
    }
  });

  it("fills yards only on land, with Phase IV blocks perpendicular to the quay", () => {
    const seeds = SHANGHAI_YANGSHAN_SCENE.containerYards;
    expect(seeds.length).toBeGreaterThan(100);
    const p4 = seeds.filter((s) => s.lat > 30.648 && s.lon < 122.04);
    expect(p4.length).toBeGreaterThan(40);
    for (const s of p4) {
      // Seed x axis bearing N18E in world coordinates (x east, y south).
      expect(Math.cos(s.ang)).toBeCloseTo(Math.sin((18 * Math.PI) / 180), 2);
    }
    for (const s of seeds) {
      const w = world(s.lon, s.lat);
      expect(map.layers.landPolygons.some((l) => {
        const ring = l.pts.map(([lon, lat]) => world(lon, lat));
        let inside = false;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const a = ring[i];
          const b = ring[j];
          if (a.y > w.y !== b.y > w.y && w.x < ((b.x - a.x) * (w.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
        }
        return inside;
      })).toBe(true);
    }
    // Total drawn bays stay bounded (static bake cost).
    expect(layer.stackPrisms.length).toBeLessThan(1400);
  });

  it("lets ?wx=CLR replace a live mist report (no screen-fixed fog ellipses on a clear preview)", () => {
    const mist = { station: "ZSPD", tempC: 12, windDir: 40, windKt: 8, visib: 4, wx: "BR", raw: "" };
    expect(parseWeatherPhenomena(mist).fog).toBe(true);
    expect(parseWeatherPhenomena(mist, "CLR")).toMatchObject({ fog: false, rain: "none", snow: "none", tag: null });
  });

  it("does not stack the two quay legs' yard rows on top of each other at the bend", () => {
    const pts = SHANGHAI_YANGSHAN_SCENE.containerYards.flatMap((s) => {
      const o = world(s.lon, s.lat);
      const [px] = s.pitch ?? [34, 18];
      return Array.from({ length: s.cols }, (_, c) => {
        const lx = (c - s.cols / 2) * px;
        return { x: o.x + lx * Math.cos(s.ang), y: o.y + lx * Math.sin(s.ang), ang: s.ang };
      });
    });
    let closest = Infinity;
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        if (Math.abs(pts[i].ang - pts[j].ang) < 0.01) continue;
        const d = Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y);
        if (d < closest) closest = d;
      }
    }
    expect(closest).toBeGreaterThan(30);
  });

  it("lights yards and raised decks at night from precomputed positions", () => {
    expect(layer.yardLights.length).toBeGreaterThan(8);
    expect(layer.yardLights.length).toBeLessThan(SHANGHAI_YANGSHAN_SCENE.containerYards.length / 3);
    expect(layer.deckLamps.length).toBeGreaterThan(40);
    for (const l of layer.deckLamps) expect(l.z).toBeGreaterThan(3);
  });
});

describe("Yangshan OSM crane provenance", () => {
  it("only imports cranes that exist in the OSM node evidence", async () => {
    const { CRANE_SURVEY } = await import("../src/scenes/crane-survey");
    const raw = JSON.parse(fs.readFileSync("tests/fixtures/yangshan-cranes-osm.json", "utf8"));
    expect(CRANE_SURVEY[id]?.length).toBe(217);
    for (const row of CRANE_SURVEY[id] ?? []) {
      const node = raw.elements.find((e: {id:number}) => `n${e.id}` === row[3]);
      expect(node).toBeDefined();
      expect(row[0]).toBeCloseTo(node.lon, 4);
      expect(row[1]).toBeCloseTo(node.lat, 4);
      expect(row[2]).toBe(node.tags["crane:type"] === "gantry_crane" ? "c" : "p");
    }
  });
});
