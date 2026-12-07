import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { parseLdm } from "../src/renderer/models/ldm";
import { AIRPORT_TOWERS, type AirportMapData } from "../src/renderer/airport-map-layer";
import { pointInPolygon, type Pt } from "../src/renderer/diorama/geometry";

type Scene = "paris-cdg" | "frankfurt-airport" | "new-york-jfk";

const load = (scene: Scene) =>
  JSON.parse(fs.readFileSync(`public/scenes/${scene}/data/map-osm.json`, "utf8")) as AirportMapData;

function seg(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dy * t));
}

function setup(scene: Scene) {
  const map = load(scene);
  const projection = new LocalProjection(map.bbox);
  const world = (lon: number, lat: number): Pt => {
    const p = projection.lonLatToWorld(lon, lat);
    return [p.x, p.y];
  };
  return { map, world };
}

// OSM sources (docs/fidelity/<scene>.md): CDG Tour Sud way 52667314 centroid, FRA DFS tower way 643536706
// centroid, JFK node 5561856349. Old hand-written points: 212 m, 362 m and 604 m away.
const TOWERS: Record<Scene, { osm: [number, number]; old: [number, number]; height: number; model: string }> = {
  "paris-cdg": { osm: [2.5735082, 49.0034516], old: [2.5712, 49.0046], height: 75, model: "landmark-cdg-tower" },
  "frankfurt-airport": { osm: [8.5580596, 50.0453469], old: [8.5628, 50.0442], height: 70, model: "landmark-fra-tower" },
  "new-york-jfk": { osm: [-73.7813011, 40.642514], old: [-73.7881, 40.6442], height: 98, model: "landmark-jfk-tower" },
};

describe("CDG, Frankfurt and JFK control towers and labels", () => {
  for (const scene of Object.keys(TOWERS) as Scene[]) {
    const want = TOWERS[scene];

    it(`${scene}: tower stands on its OSM position with the sourced height`, () => {
      const { map, world } = setup(scene);
      const [x, y] = world(map.tower!.lon, map.tower!.lat);
      const [ox, oy] = world(...want.osm);
      expect(Math.hypot(x - ox, y - oy)).toBeLessThan(1);
      expect(map.tower!.height).toBe(want.height);
      const station = map.landmarks.filter((l) => l.kind === "station");
      expect(station).toHaveLength(1);
      expect(Math.hypot(...(world(station[0].lon, station[0].lat).map((v, i) => v - [x, y][i]) as [number, number]))).toBeLessThan(1);
      const [px, py] = world(...want.old);
      expect(Math.hypot(x - px, y - py)).toBeGreaterThan(200);
    });

    it(`${scene}: bakes a photo-derived tower model under 65 KB`, () => {
      const entry = AIRPORT_TOWERS[scene];
      expect(entry.main.model).toBe(want.model);
      expect(entry.main.height).toBe(want.height);
      const bytes = fs.readFileSync(`public/models/${want.model}.ldm`);
      expect(bytes.length).toBeLessThan(65 * 1024);
      const ldm = parseLdm(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
      expect(ldm.min[2]).toBeCloseTo(0, 3);
      expect(ldm.vertexCount % 3).toBe(0);
      expect(ldm.slots.some((s) => s.kind === "glass")).toBe(true);
      expect(entry.main.cabZ!).toBeLessThan(want.height);
    });

    it(`${scene}: one label per runway, within 5 m of its centre line`, () => {
      const { map, world } = setup(scene);
      const labels = map.landmarks.filter((l) => l.kind === "runway");
      expect(labels).toHaveLength(map.layers.runways.length);
      for (const r of map.layers.runways) {
        const [a, b] = [world(...r.pts[0]), world(...r.pts[r.pts.length - 1])];
        const own = labels.filter((l) => l.en === `Runway ${r.ref}`);
        expect(own, r.ref).toHaveLength(1);
        expect(seg(world(own[0].lon, own[0].lat), a, b), r.ref).toBeLessThan(5);
      }
      // No label names two runways any more.
      expect(labels.every((l) => !/&|·|Pair/.test(l.en))).toBe(true);
    });

    it(`${scene}: terminal labels sit inside a terminal footprint`, () => {
      const { map, world } = setup(scene);
      const terminals = map.layers.buildings
        .filter((b) => (b.kind ?? "") === "terminal" || /terminal|flugsteig/i.test(b.name ?? ""))
        .map((b) => b.pts.map(([lon, lat]) => world(lon, lat)));
      const labels = map.landmarks.filter((l) => l.kind === "terminal");
      expect(labels.length).toBeGreaterThanOrEqual(3);
      for (const l of labels) {
        const [x, y] = world(l.lon, l.lat);
        expect(terminals.some((t) => pointInPolygon(x, y, t)), l.id).toBe(true);
      }
    });
  }

  it("new-york-jfk: Jamaica Bay comes from the OSM coastline and stays off the airfield", () => {
    const { map, world } = setup("new-york-jfk");
    const sea = (map.layers.water ?? []).filter((w) => w.kind === "sea")
      .map((w) => ({ pts: w.pts.map(([lon, lat]) => world(lon, lat)), holes: (w.holes ?? []).map((h) => h.map(([lon, lat]) => world(lon, lat))) }));
    const wet = ([x, y]: Pt) => sea.some((w) => pointInPolygon(x, y, w.pts) && !w.holes.some((h) => pointInPolygon(x, y, h)));
    // Grassy Bay south-west of 13R/31L, the bay west of the 13R threshold, south of 04L/22R, and east of
    // 04R/22L towards the Thurston Basin mouth.
    for (const p of [[-73.80, 40.628], [-73.81, 40.640], [-73.778, 40.622], [-73.756, 40.632]] as const) {
      expect(wet(world(p[0], p[1])), p.join(",")).toBe(true);
    }
    expect(sea.some((w) => w.holes.length > 0)).toBe(true);
    for (const layer of ["runways", "aprons", "buildings"] as const) {
      for (const f of map.layers[layer]) for (const [lon, lat] of f.pts) expect(wet(world(lon, lat)), layer).toBe(false);
    }
    for (const t of map.layers.taxiways) for (const [lon, lat] of t.pts) expect(wet(world(lon, lat))).toBe(false);
  });
});
