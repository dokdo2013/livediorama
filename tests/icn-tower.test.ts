import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { parseLdm } from "../src/renderer/models/ldm";
import { AIRPORT_TOWERS, isControlTowerBuilding, type AirportMapData } from "../src/renderer/airport-map-layer";

const map = JSON.parse(
  fs.readFileSync("public/scenes/incheon-airport/data/map-osm.json", "utf8")
) as AirportMapData;
const projection = new LocalProjection(map.bbox);
const world = (lon: number, lat: number): [number, number] => {
  const p = projection.lonLatToWorld(lon, lat);
  return [p.x, p.y];
};
const lm = (id: string) => map.landmarks.find((l) => l.id === id)!;

function distToSegment(p: [number, number], a: [number, number], b: [number, number]): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dy * t));
}

function model(name: string) {
  const bytes = fs.readFileSync(`public/models/${name}.ldm`);
  return { bytes, ldm: parseLdm(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)) };
}

describe("Incheon control towers", () => {
  it("puts the main tower on OSM node 3955261484 at the official 100.4 m", () => {
    expect(map.tower).toEqual({ lon: 126.4405567, lat: 37.4609978, height: 100.4 });
    const tower = lm("icn-tower");
    expect(tower.kind).toBe("station");
    expect([tower.lon, tower.lat]).toEqual([map.tower!.lon, map.tower!.lat]);
    // The former hard-coded point (126.4482, 37.4525) had no tower: more than 1 km away.
    const [ox, oy] = world(126.4482, 37.4525);
    const [nx, ny] = world(tower.lon, tower.lat);
    expect(Math.hypot(ox - nx, oy - ny)).toBeGreaterThan(1000);
  });

  it("adds the concourse apron tower from the airport landmark table", () => {
    const extra = AIRPORT_TOWERS["incheon-airport"].extra!;
    expect(extra).toHaveLength(1);
    const apron = extra[0];
    expect([apron.lon, apron.lat]).toEqual([126.4446284, 37.4564881]);
    const label = lm(apron.id);
    expect(label.kind).toBe("tower");
    expect([label.lon, label.lat]).toEqual([apron.lon, apron.lat]);
    // It stands on the concourse, well clear of the main tower.
    const [ax, ay] = world(apron.lon, apron.lat);
    const [mx, my] = world(map.tower!.lon, map.tower!.lat);
    expect(Math.hypot(ax - mx, ay - my)).toBeGreaterThan(500);
    expect(apron.height).toBeLessThan(AIRPORT_TOWERS["incheon-airport"].main.height);
  });

  it("keeps the SFO landmark entry as it was", () => {
    const sfo = AIRPORT_TOWERS["san-francisco-airport"];
    expect(sfo.main.model).toBe("landmark-sfo-tower");
    expect(sfo.main.height).toBeCloseTo(67.36, 2);
    expect(sfo.main.shadowWidth).toBeCloseTo(16.8, 5);
    expect(sfo.extra).toBeUndefined();
  });

  it("ships every table model and reports its height", () => {
    for (const entry of Object.values(AIRPORT_TOWERS)) {
      for (const t of [entry.main, ...(entry.extra ?? [])]) {
        const { bytes, ldm } = model(t.model);
        expect(ldm.height ?? ldm.max[2]).toBeCloseTo(t.height, 1);
        expect(bytes.length).toBeLessThan(65000);
      }
    }
  });

  it("builds a pale shaft, glazed cab and radome 100.4 m main tower", () => {
    const { ldm } = model("landmark-icn-tower");
    expect(ldm.max[2]).toBeCloseTo(100.4, 1);
    expect(ldm.min[2]).toBe(0);
    expect(ldm.vertexCount % 3).toBe(0);
    expect(ldm.slots.map((s) => s.name)).toEqual(expect.arrayContaining(["shaft", "cab", "glass", "radome"]));
    // Shaft plus the south-east podium: a compact footprint, not a 40 m saucer.
    expect(ldm.max[0] - ldm.min[0]).toBeLessThan(60);
    expect(ldm.max[1] - ldm.min[1]).toBeLessThan(60);
  });

  it("builds a smaller round apron tower", () => {
    const { ldm } = model("landmark-icn-apron-tower");
    expect(ldm.max[2]).toBeCloseTo(62, 1);
    expect(ldm.min[2]).toBe(0);
    expect(ldm.vertexCount % 3).toBe(0);
    expect(ldm.max[0] - ldm.min[0]).toBeLessThan(20);
    expect(ldm.slots.map((s) => s.name)).toEqual(expect.arrayContaining(["cab", "radome"]));
  });
});

describe("Incheon airfield labels", () => {
  const runways = new Map(
    map.layers.runways.map((r) => [r.ref!, [world(...r.pts[0]), world(...r.pts[r.pts.length - 1])] as const])
  );

  it("puts each runway name on its centre line near the threshold of the first designator", () => {
    for (const id of ["icn-rwy-15l", "icn-rwy-15r", "icn-rwy-16l", "icn-rwy-16r"]) {
      const l = lm(id);
      const [a, b] = /(\d{2}[LR]) \/ (\d{2}[LR])/.exec(l.en)!.slice(1);
      const seg = runways.get(`${a}/${b}`) ?? runways.get(`${b}/${a}`);
      expect(seg, id).toBeDefined();
      const p = world(l.lon, l.lat);
      expect(distToSegment(p, seg![0], seg![1]), id).toBeLessThan(5);
      // 15x / 16x thresholds are the north-west ends (runways run 145 / 325 degrees).
      const north = seg![0][1] < seg![1][1] ? seg![0] : seg![1];
      expect(Math.hypot(p[0] - north[0], p[1] - north[1]), id).toBeLessThan(500);
    }
  });

  it("puts the cargo label over the cargo terminals east of runway 15L", () => {
    const cargo = world(lm("icn-cargo").lon, lm("icn-cargo").lat);
    const terminals = map.layers.buildings.filter((b) => /cargo terminal|cargo transport/i.test(b.name ?? ""));
    expect(terminals.length).toBeGreaterThanOrEqual(6);
    const mean = terminals
      .map((b) => world(...b.pts[0]))
      .reduce((acc, p) => [acc[0] + p[0] / terminals.length, acc[1] + p[1] / terminals.length], [0, 0]);
    expect(Math.hypot(cargo[0] - mean[0], cargo[1] - mean[1])).toBeLessThan(400);
    const r15l = runways.get("15L/33R")!;
    expect(distToSegment(cargo, r15l[0], r15l[1])).toBeGreaterThan(700);
  });
});

describe("airfield tower detection", () => {
  it("does not lift hotels named Tower to control tower height", () => {
    expect(isControlTowerBuilding("hotel", "Grand Hyatt Incheon West Tower")).toBe(false);
    expect(isControlTowerBuilding("yes", "Airport Control Tower")).toBe(true);
    expect(isControlTowerBuilding("tower", "")).toBe(true);
    expect(isControlTowerBuilding("yes", "인천공항 관제탑")).toBe(true);
  });
});
