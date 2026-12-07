import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { LocalProjection, distanceMeters } from "../src/core/projection";
import { layoutCableStayed, pylonModelPart } from "../src/renderer/diorama/cable-stayed";
import { CANAL_SIDE_WALL_M, MULE_MODEL, nearestOnTracks } from "../src/renderer/diorama/canal-locks";
import { cablePolyline, layoutSuspension, suspenders } from "../src/renderer/diorama/suspension";
import { mixHex } from "../src/renderer/diorama/terrain";
import { HarborMapLayer } from "../src/renderer/map-layer";
import { parseLdm } from "../src/renderer/models/ldm";
import { LB_GATEWAY, LB_GATEWAY_SPAN, VINCENT_THOMAS } from "../src/scenes/la-bridges";
import { PANAMA_LOCK_SITES, PANAMA_MULE_TRACKS } from "../src/scenes/panama-locks";
import { PANAMA_CANAL_SCENE, PORT_OF_LA_SCENE } from "../src/scenes/registry";
import type { OsmMapData, SceneManifest } from "../src/types/diorama";

const load = (scene: SceneManifest): HarborMapLayer => {
  const map = JSON.parse(fs.readFileSync(`public${scene.mapUrl}`, "utf8")) as OsmMapData;
  return new HarborMapLayer(map, new LocalProjection(scene.bbox), scene);
};

describe("Panama Canal locks from OSM lock gates", () => {
  it("has two lanes of two ~305-328 m chambers at Miraflores and one step at Pedro Miguel", () => {
    const mira = PANAMA_LOCK_SITES.miraflores;
    expect(mira.lanes).toHaveLength(2);
    for (const lane of mira.lanes) {
      expect(lane.chambers).toHaveLength(2);
      for (const c of lane.chambers) {
        // Published 1,050 ft (320 m) chamber; mapped gate-to-gate lengths.
        expect(c.lengthM).toBeGreaterThan(300);
        expect(c.lengthM).toBeLessThan(335);
      }
    }
    expect(PANAMA_LOCK_SITES.pedroMiguel.lanes).toHaveLength(2);
    for (const lane of PANAMA_LOCK_SITES.pedroMiguel.lanes) expect(lane.chambers).toHaveLength(1);
    expect(mira.widthM).toBeCloseTo(33.53, 2);
  });

  it("has three Neopanamax chambers at Cocoli with rolling gates, 55 m wide", () => {
    const co = PANAMA_LOCK_SITES.cocoli;
    expect(co.gate).toBe("rolling");
    expect(co.mules).toBe(false);
    expect(co.widthM).toBe(55);
    expect(co.lanes).toHaveLength(1);
    expect(co.lanes[0].chambers).toHaveLength(3);
    // Published 427 m usable chamber; mapped gate pitch about 443 m.
    for (const c of co.lanes[0].chambers) expect(c.lengthM).toBeGreaterThan(427);
  });

  it("puts the lanes of a flight 50 m apart, leaving the ~17-18 m centre wall", () => {
    const [a, b] = PANAMA_LOCK_SITES.miraflores.lanes.map((l) => l.chambers[0].a);
    const d = distanceMeters(a[0], a[1], b[0], b[1]);
    expect(d - 33.53).toBeGreaterThan(14);
    expect(d - 33.53).toBeLessThan(22);
  });

  it("builds walls, gates and mules only on mapped towing tracks", () => {
    const layer = load(PANAMA_CANAL_SCENE);
    const locks = layer.canalLocks!;
    expect(locks).not.toBeNull();
    // Miraflores 12 + Pedro Miguel 10 + Cocoli 7 mapped gates, plus Cocoli's unmapped sea-side head.
    expect(locks.gates).toHaveLength(30);
    expect(locks.chambers).toHaveLength(9);
    // No train runs on a mule track.
    for (const chain of layer.railChains) {
      expect(chain.pts.every(([x, y]) => locks.onMuleTrack(x, y, 6))).toBe(false);
    }
    expect(locks.walls.length).toBeGreaterThanOrEqual(7);
    expect(locks.mules.length).toBeGreaterThanOrEqual(12);
    for (const m of locks.mules) {
      expect(m.model).toBe(MULE_MODEL);
      expect(nearestOnTracks(locks.tracks, m.x, m.y, 0.01)).not.toBeNull();
    }
    expect(CANAL_SIDE_WALL_M).toBe(15);
    expect(PANAMA_MULE_TRACKS.every((t) => t.pts.length >= 2)).toBe(true);
  });

  it("keeps two ships in one chamber apart and on the lane axis", () => {
    const layer = load(PANAMA_CANAL_SCENE);
    const locks = layer.canalLocks!;
    const lane = locks.lanes.find((l) => l.site === "miraflores")!;
    const mid = (lane.s0 + lane.s1) / 2;
    const x = lane.ox + lane.ax * mid + lane.nx * 9;
    const y = lane.oy + lane.ay * mid + lane.ny * 9;
    const poses = locks.snapShips([
      { id: "a", x, y, heading: 320, length: 290, beam: 32 },
      { id: "b", x: x + 20, y: y + 5, heading: 335, length: 260, beam: 40 },
    ]);
    const a = poses.get("a")!;
    const b = poses.get("b")!;
    for (const p of [a, b]) {
      const t = Math.min(
        ...locks.lanes.map((l) => Math.abs((p.x - l.ox) * l.nx + (p.y - l.oy) * l.ny))
      );
      expect(t).toBeLessThan(0.01);
    }
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(30);
    expect(b.beam).toBeLessThanOrEqual(33);
  });

  it("moves the Cocoli label onto the Neopanamax chambers", () => {
    const map = JSON.parse(fs.readFileSync("public/scenes/panama-canal/data/map-osm.json", "utf8")) as OsmMapData;
    const lm = map.landmarks!.find((l) => l.id === "pa-cocoli")!;
    const [c0, , c2] = PANAMA_LOCK_SITES.cocoli.lanes[0].chambers;
    const cx = (c0.a[0] + c2.b[0]) / 2;
    const cy = (c0.a[1] + c2.b[1]) / 2;
    expect(distanceMeters(lm.lon, lm.lat, cx, cy)).toBeLessThan(60);
  });

  it("maps jungle cover and keeps the land past the fetch rectangle", () => {
    const map = JSON.parse(fs.readFileSync("public/scenes/panama-canal/data/map-osm.json", "utf8")) as OsmMapData;
    const forest = map.layers.landuse!.filter((l) => l.kind === "forest");
    expect(forest.length).toBeGreaterThan(20);
    const land = map.layers.landPolygons![0].pts;
    expect(Math.min(...land.map((p) => p[0]))).toBeLessThan(PANAMA_CANAL_SCENE.bbox.minLon - 0.05);
    expect(Math.max(...land.map((p) => p[1]))).toBeGreaterThan(PANAMA_CANAL_SCENE.bbox.maxLat + 0.05);
    expect(PANAMA_CANAL_SCENE.groundCover).toBe("tropical");
    expect(fs.existsSync("public/scenes/panama-canal/data/terrain-shade.png")).toBe(true);
    expect(mixHex("#000000", "#ffffff", 0.5)).toBe("#808080");
  });
});

describe("LA harbour bridges", () => {
  it("places the Vincent Thomas towers on the OSM tower ways, the published 457 m apart", () => {
    const [t0, t1] = VINCENT_THOMAS.towers;
    const d = distanceMeters(t0[0], t0[1], t1[0], t1[1]);
    expect(d).toBeGreaterThan(450);
    expect(d).toBeLessThan(462);
    expect(VINCENT_THOMAS.spec.towerHeightM).toBe(111);
  });

  it("hangs the main cables from the saddles down to just above the deck", () => {
    const projection = new LocalProjection(PORT_OF_LA_SCENE.bbox);
    const [a, b] = VINCENT_THOMAS.towers.map(([lon, lat]) => projection.lonLatToWorld(lon, lat));
    const layout = layoutSuspension(a, b, VINCENT_THOMAS.spec);
    const line = cablePolyline(layout, VINCENT_THOMAS.spec, 1);
    const zs = line.map((p) => p.z);
    expect(Math.max(...zs)).toBeLessThanOrEqual(VINCENT_THOMAS.spec.towerHeightM);
    expect(Math.min(...zs)).toBeGreaterThan(VINCENT_THOMAS.spec.deckHeightM);
    const hangers = suspenders(layout, VINCENT_THOMAS.spec, 1);
    expect(hangers.length).toBeGreaterThan(20);
    for (const [top, deck] of hangers) expect(top.z).toBeGreaterThan(deck.z);
  });

  it("lifts the Vincent Thomas deck (OSM construction ways) to the real height", () => {
    const layer = load(PORT_OF_LA_SCENE);
    const t = layer.suspension!.layout.towers[0];
    const near = layer.roadChains.filter((c) =>
      c.pts.some((p, i) => Math.hypot(p[0] - t.x, p[1] - t.y) < 120 && c.z[i] > 0)
    );
    expect(near.length).toBeGreaterThan(0);
    expect(Math.max(...near.flatMap((c) => c.z))).toBeCloseTo(VINCENT_THOMAS.spec.deckHeightM, 0);
  });

  it("names the new bridge and lays the Cerritos rail crossing on a deck", () => {
    const layer = load(PORT_OF_LA_SCENE);
    expect(layer.landmarks.some((l) => l.id === "lb-gateway" && l.kind === "bridge")).toBe(true);
    expect((layer as unknown as { railDecks: unknown[] }).railDecks.length).toBeGreaterThan(0);
  });

  it("fits the Long Beach International Gateway section to the mapped outline", () => {
    const s = LB_GATEWAY_SPAN;
    const total = distanceMeters(s.approachSW[0], s.approachSW[1], s.approachNE[0], s.approachNE[1]);
    expect(Math.abs(total - 609.6)).toBeLessThan(3);
    const main = distanceMeters(s.p1[0], s.p1[1], s.p2[0], s.p2[1]);
    expect(Math.abs(main - 304.8)).toBeLessThan(3);
    const projection = new LocalProjection(PORT_OF_LA_SCENE.bbox);
    const w = ([lon, lat]: readonly [number, number]) => projection.lonLatToWorld(lon, lat);
    const layout = layoutCableStayed(w(s.approachSW), w(s.approachNE), LB_GATEWAY);
    expect(Math.hypot(layout.pylons[0].x - w(s.p1).x, layout.pylons[0].y - w(s.p1).y)).toBeLessThan(3);
    expect(LB_GATEWAY.pylonHeightM).toBe(157);
  });

  it("ships the baked tower and lock models", () => {
    for (const name of [
      pylonModelPart("landmark-vincent-thomas-tower", "lower"),
      pylonModelPart("landmark-vincent-thomas-tower", "upper"),
      pylonModelPart("landmark-lb-gateway-tower", "lower"),
      pylonModelPart("landmark-lb-gateway-tower", "upper"),
      "landmark-panama-miter-gate",
      "landmark-panama-rolling-gate",
      "landmark-panama-mule",
    ]) {
      const buf = fs.readFileSync(`public/models/${name}.ldm`);
      const model = parseLdm(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer);
      expect(model.vertices.length).toBeGreaterThan(0);
    }
  });
});
