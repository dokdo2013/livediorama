import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { getSceneManifest, isSceneId, GLOBAL_SCENE_CATALOG } from "../src/scenes/registry";
import { AIRPORT_TOWERS, slenderDrawDepth, type AirportMapData } from "../src/renderer/airport-map-layer";
import { pointInPolygon, type Pt } from "../src/renderer/diorama/geometry";
import { AIRLINE_LIVERIES, AIRPORT_LIVERY_PROFILES, identifyAirline, SCENE_LIVERY_PROFILES, drawTailPattern } from "../src/renderer/diorama/airline-liveries";
import { REGION_STYLES } from "../src/regions";
import { parseLdm } from "../src/renderer/models/ldm";
import { distanceMeters } from "../src/core/projection";

const scene = getSceneManifest("sao-paulo-gru");
const map = JSON.parse(fs.readFileSync(`public${scene.mapUrl}`, "utf8")) as AirportMapData;
const lm = (id: string) => map.landmarks!.find(l => l.id === `gru-${id}`)!;

describe("São Paulo GRU actual scene, not North Port fallback", () => {
  it("resolves URL id, real manifest, region pack, weather and common flight feed allowlists", () => {
    expect(isSceneId("sao-paulo-gru")).toBe(true);
    expect(scene.id).toBe("sao-paulo-gru");
    expect(scene.domain).toBe("aviation");
    expect(scene.weatherStation).toBe("SBGR");
    expect(REGION_STYLES[scene.region!]?.id).toBe("br-sao-paulo");
    expect(GLOBAL_SCENE_CATALOG.find(s => s.id === scene.id)?.status).toBe("live");
    expect(fs.readFileSync("functions/api/_guard.js", "utf8")).toContain('"sao-paulo-gru": { domain: "aviation"');
    expect(fs.readFileSync("ops/adsb-relay/relay.py", "utf8")).toContain('"sao-paulo-gru": (-23.4300, -46.4745, 24)');
    const sample = JSON.parse(fs.readFileSync(`public${scene.sampleFlightsUrl}`, "utf8"));
    expect(sample.flights).toEqual([]); // No invented aircraft movement in the live view.
  });

  it("ships the two mapped parallel runways with their current 10/28 designators and widths", () => {
    const refs = map.layers.runways.map(r => r.ref).sort();
    expect(refs).toEqual(["10L/28R", "10R/28L"]);
    const rwy = (ref: string) => map.layers.runways.find(r => r.ref === ref)!;
    const len = (ref: string) => { const [a, b] = rwy(ref).pts; return distanceMeters(a[0], a[1], b[0], b[1]); };
    // OurAirports/OSM: 10L/28R 3,700 m x 60 m (widened 2015), 10R/28L 3,000 m x 45 m.
    expect(len("10L/28R")).toBeGreaterThan(3500);
    expect(len("10L/28R")).toBeLessThan(3800);
    expect(len("10R/28L")).toBeGreaterThan(2850);
    expect(len("10R/28L")).toBeLessThan(3100);
    expect(rwy("10L/28R").width).toBe(60);
    expect(rwy("10R/28L").width).toBe(45);
    // 10L is the northern runway, nearer the terminals.
    expect(lm("rwy-10l").lat).toBeGreaterThan(lm("rwy-10r").lat);
  });

  it("ships mapped terminals, gates, bridges and woodland, in their real order", () => {
    expect(map.scene).toBe(scene.id);
    expect(map.layers.taxiways.length).toBeGreaterThan(100);
    expect(map.layers.jetBridges!.length).toBeGreaterThan(30);
    expect(map.layers.gates!.length).toBeGreaterThan(60);
    expect(map.layers.buildings.length).toBeGreaterThan(100);
    expect(map.layers.parks.filter(p => p.kind === "wood" || p.kind === "scrub").length).toBeGreaterThan(10);
    for (const id of ["t1", "t2", "t3", "cargo", "tower"]) {
      const l = lm(id);
      expect(l).toBeDefined();
      expect(l.lon).toBeGreaterThan(scene.bbox.minLon);
      expect(l.lon).toBeLessThan(scene.bbox.maxLon);
      expect(l.lat).toBeGreaterThan(scene.bbox.minLat);
      expect(l.lat).toBeLessThan(scene.bbox.maxLat);
    }
    // Numbered west to east along the access road; terminals north of the runways.
    expect(lm("t1").lon).toBeLessThan(lm("t2").lon);
    expect(lm("t2").lon).toBeLessThan(lm("t3").lon);
    expect(lm("t2").lat).toBeGreaterThan(lm("rwy-10l").lat);
    // Tower stands between T2 and T3; its 6 m OSM stub is not extruded under the model.
    expect(lm("tower").lon).toBeGreaterThan(lm("t2").lon);
    expect(lm("tower").lon).toBeLessThan(lm("t3").lon);
    for (const b of map.layers.buildings) {
      const cx = b.pts.reduce((s, p) => s + p[0], 0) / b.pts.length;
      const cy = b.pts.reduce((s, p) => s + p[1], 0) / b.pts.length;
      const span = Math.max(...b.pts.map(p => distanceMeters(cx, cy, p[0], p[1])));
      if (span < 10) expect(distanceMeters(cx, cy, map.tower!.lon, map.tower!.lat)).toBeGreaterThan(10);
    }
  });

  it("paints LATAM, GOL and Azul from a dedicated GRU profile", () => {
    expect(map.liveryProfile).toBe("gru");
    expect(SCENE_LIVERY_PROFILES[scene.id]).toBe("gru");
    expect(new Set(AIRPORT_LIVERY_PROFILES.gru)).toEqual(new Set(["LA", "G3", "AD"]));
    expect(identifyAirline("TAM3456")).toBe("LA");
    expect(identifyAirline("LAN8070")).toBe("LA");
    expect(identifyAirline("GLO1234")).toBe("G3");
    expect(identifyAirline("AZU4521")).toBe("AD");
    expect(identifyAirline("", "LATAM Airlines Brasil")).toBe("LA");
    expect(identifyAirline("", "Gol Linhas Aéreas")).toBe("G3");
    expect(identifyAirline("", "Azul Linhas Aéreas")).toBe("AD");
    // Callsigns that merely start with the same letters are not captured.
    expect(identifyAirline("TAMXX")).toBeUndefined();
    expect(identifyAirline("GLOBAL1")).toBeUndefined();
    expect(AIRLINE_LIVERIES.LA.tail).toBe("#1B0088");
    expect(AIRLINE_LIVERIES.G3.tail).toBe("#F26A21");
    expect(AIRLINE_LIVERIES.AD.belly).toBe("#0B1B5E");
    expect([AIRLINE_LIVERIES.LA.pattern, AIRLINE_LIVERIES.G3.pattern, AIRLINE_LIVERIES.AD.pattern]).toEqual([15, 16, 17]);
  });

  it("loads the Blender tower through the common static tower table at approximate metre scale", () => {
    const tower = AIRPORT_TOWERS[scene.id].main;
    expect(tower.model).toBe("landmark-gru-tower");
    expect(map.tower!.height).toBe(tower.height);
    expect([lm("tower").lon, lm("tower").lat]).toEqual([map.tower!.lon, map.tower!.lat]);
    const bytes = fs.readFileSync(`public/models/${tower.model}.ldm`);
    const model = parseLdm(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    expect(model.max[2]).toBeCloseTo(48, 1);
    expect(model.min[2]).toBeCloseTo(0, 3);
    // 6 m square shaft under a ~14 m faceted head.
    expect(model.max[0] - model.min[0]).toBeGreaterThan(12);
    expect(model.max[0] - model.min[0]).toBeLessThan(15);
    expect(model.slots.map(s => s.name)).toEqual(expect.arrayContaining(["shaft", "glass", "roof", "radome"]));
    expect(bytes.length).toBeLessThan(65000);
  });

  it("keeps Changi (13, 14) and GRU (15-17) tail patterns in separate shader and canvas branches", () => {
    // GPU: walk the fragment shader's uPattern if/else chain in order; the first true branch wins.
    const src = fs.readFileSync("src/renderer/models/sprites.ts", "utf8");
    const body = src.slice(src.indexOf("vec3 ink = uTailBase;"), src.indexOf("float shade = uNight"));
    const branches = [...body.matchAll(/(?:^ *|\} else )if \(([^{\n]*uPattern[^{\n]*)\) \{ *(?:\/\/ *(.*))?/gm)]
      .map(m => ({ test: new Function("uPattern", `return ${m[1]};`) as (p: number) => boolean, label: m[2] ?? "" }));
    const branchOf = (p: number) => branches.findIndex(b => b.test(p));
    const expected: Record<number, RegExp> = { 13: /Singapore/, 14: /Scoot/, 15: /LATAM/, 16: /GOL/, 17: /Azul/ };
    for (const [p, re] of Object.entries(expected)) expect(branches[branchOf(Number(p))]?.label, `pattern ${p}`).toMatch(re);
    expect(new Set([12, 13, 14, 15, 16, 17].map(branchOf)).size).toBe(6);
    // 18 is Istanbul's Turkish Airlines (PR #34): its own branch, not Azul's mosaic. Unassigned ids paint plain.
    expect(branches[branchOf(18)]?.label).toMatch(/Turkish/);
    expect(branchOf(18)).not.toBe(branchOf(17));
    expect(branchOf(99)).toBe(-1);

    // Canvas fallback: record what each pattern draws; all five must differ.
    const draw = (pattern: number) => {
      const log: unknown[] = [];
      const ctx = new Proxy({}, {
        get: (_t, k) => (...args: unknown[]) => { log.push([k, ...args]); },
        set: (_t, k, v) => { log.push(["set", k, v]); return true; },
      }) as unknown as CanvasRenderingContext2D;
      drawTailPattern(ctx, pattern, 0, 0, 100, 100, "#000000", "#FFFFFF");
      return JSON.stringify(log);
    };
    const drawn = [13, 14, 15, 16, 17].map(draw);
    expect(new Set(drawn).size).toBe(5);
    expect(drawn[4]).toContain("#D0307E"); // Azul mosaic tiles only on 17
    for (const d of drawn.slice(0, 4)) expect(d).not.toContain("#D0307E");
  });

  it("anchors terminal labels on their own OSM footprints, not on apron", () => {
    for (const [id, name] of [["t1", "Terminal 1"], ["t2", "Terminal 2"], ["t3", "Terminal 3"], ["cargo", "Terminal de Cargas"]]) {
      const rings = map.layers.buildings.filter(b => b.name === name).map(b => b.pts as Pt[]);
      expect(rings.length, name).toBeGreaterThan(0);
      expect(rings.some(r => pointInPolygon(lm(id).lon, lm(id).lat, r)), name).toBe(true);
    }
  });

  it("draws a slender tower after an L-shaped pier behind it whose centroid is nearer the viewer", () => {
    // Viewer toward -y, so depth = -y (larger = nearer = drawn later), as camera.depthOf.
    const view = { vx: 0, vy: -1 };
    const depth = (pts: Pt[]) => { const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length; return -cy; };
    // Thin arm just behind the tower at (-100, 0), main body reaching far toward the viewer.
    const pier: Pt[] = [[-300, 30], [300, 30], [300, -400], [0, -400], [0, 10], [-300, 10]];
    const front: Pt[] = [[-120, -60], [-80, -60], [-80, -40], [-120, -40]];
    const far: Pt[] = [[-120, 900], [-80, 900], [-80, 940], [-120, 940]];
    const rings = [pier, front, far].map(pts => ({ pts, depth: depth(pts) }));
    expect(depth(pier)).toBeGreaterThan(0); // old centroid order painted the pier over the tower
    const d = slenderDrawDepth(-100, 0, rings, view, 0, 80);
    expect(d).toBeGreaterThan(depth(pier));
    // A footprint beyond the tower's projected height is never reordered.
    expect(slenderDrawDepth(-100, 0, [{ pts: far, depth: 50 }], view, 0, 80)).toBe(0);
    // Standing inside a podium also puts the tower after it.
    const podium: Pt[] = [[-110, -5], [-90, -5], [-90, 5], [-110, 5]];
    expect(slenderDrawDepth(-100, 0, [{ pts: podium, depth: 3 }], view, 0, 80)).toBeGreaterThan(3);
  });
});
