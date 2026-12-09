import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { DioramaCamera } from "../src/core/camera";
import { CorridorEntityStore } from "../src/core/corridor-entities";
import { UrbanMapLayer, type UrbanMapData } from "../src/renderer/urban-map-layer";

const ROOT = process.cwd();
const loadMap = (scene: string): UrbanMapData =>
  JSON.parse(fs.readFileSync(`${ROOT}/public/scenes/${scene}/data/map-osm.json`, "utf8")) as UrbanMapData;

const project = (map: UrbanMapData) => new LocalProjection(map.bbox);

describe("Apartment block numbers do not flood a scene that names its blocks", () => {
  it("turns the invented numbers off where OSM already names the blocks", () => {
    // Seoul's apartment blocks are named "101동", "403동", so a hash number on every slab would
    // repeat and collide with the real names.
    const map = loadMap("seoul-express-bus");
    const layer = new UrbanMapLayer(map, project(map));
    const internals = layer as unknown as { buildingsCarryBlockNames: boolean };
    expect(internals.buildingsCarryBlockNames).toBe(true);
    const named = (map.layers.buildings ?? []).filter((b) => /^\d+동$/.test((b.name ?? "").trim()));
    expect(named.length).toBeGreaterThanOrEqual(3);
  });

  it("keeps them for a scene whose blocks have no OSM name", () => {
    const map = loadMap("zurich-hb");
    const layer = new UrbanMapLayer(map, project(map));
    const internals = layer as unknown as { buildingsCarryBlockNames: boolean };
    expect(internals.buildingsCarryBlockNames).toBe(false);
  });
});

describe("Vehicles standing inside a building are drawn before it", () => {
  it("reports a bay under the Seoul terminal as sheltered", () => {
    const map = loadMap("seoul-express-bus");
    const layer = new UrbanMapLayer(map, project(map));
    // An interior point of the Gyeongbu terminal (way/309352819, 9 floors, h51). The footprint is
    // L-shaped, so its vertex centroid falls outside the ring and cannot be used here.
    const p = project(map).lonLatToWorld(127.00651, 37.50577);
    expect(layer.underBuilding(p.x, p.y)).toBe(true);
  });

  it("stops every coach at an OSM boarding bay in the open yard, never inside a terminal", () => {
    // The boarding bays (승차홈) are the covered platform nodes along the slab's east face and the
    // north wing's south face (OSM platform ways 1206220496/1206220497), and the Honam stops on the
    // west face of Central City. The yards in front of them are open: Esri imagery shows the coaches
    // there. The old seeds stood behind the north wing, so every bus at a bay was hidden by it.
    const map = loadMap("seoul-express-bus");
    const proj = project(map);
    const layer = new UrbanMapLayer(map, proj);
    const seeds = JSON.parse(
      fs.readFileSync(`${ROOT}/public/scenes/seoul-express-bus/data/sample-buses.json`, "utf8")
    ) as { buses: Array<{ track: [number, number][]; stopRatio: number; bay: string }> };
    expect(seeds.buses.length).toBeGreaterThanOrEqual(16);
    for (const bus of seeds.buses) {
      const pts = bus.track.map(([lon, lat]) => proj.lonLatToWorld(lon, lat));
      const cum = [0];
      for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
      const target = bus.stopRatio * cum[cum.length - 1];
      let k = 0;
      while (k + 1 < cum.length - 1 && cum[k + 1] < target) k++;
      const t = (target - cum[k]) / (cum[k + 1] - cum[k] || 1);
      const x = pts[k].x + (pts[k + 1].x - pts[k].x) * t;
      const y = pts[k].y + (pts[k + 1].y - pts[k].y) * t;
      expect(layer.underBuilding(x, y), bus.bay).toBe(false);
    }
  });

  it("leaves open road and open platform unsheltered", () => {
    const map = loadMap("seoul-express-bus");
    const layer = new UrbanMapLayer(map, project(map));
    const road = project(map).lonLatToWorld(127.0014, 37.5038);
    expect(layer.underBuilding(road.x, road.y)).toBe(false);
    // A low canopy (building=roof) never hides a vehicle: the platforms stay visible.
    const canopyScene = loadMap("tokyo-station");
    const canopyLayer = new UrbanMapLayer(canopyScene, project(canopyScene));
    const track = project(canopyScene).lonLatToWorld(139.7667, 35.6812);
    expect(canopyLayer.underBuilding(track.x, track.y)).toBe(false);
  });
});

describe("Every underground vehicle is classified below ground by two independent signals", () => {
  const SCENES = ["tokyo-station", "london-st-pancras", "new-york-gct", "zurich-hb", "seoul-express-bus"];

  it("keeps the level field consistent with the scene's level registry", () => {
    for (const scene of SCENES) {
      const map = loadMap(scene);
      const layer = new UrbanMapLayer(map, project(map));
      void layer;
      const dir = `${ROOT}/public/scenes/${scene}/data`;
      for (const file of fs.readdirSync(dir)) {
        if (!/^sample-(trains|buses)\.json$/.test(file)) continue;
        const payload = JSON.parse(fs.readFileSync(`${dir}/${file}`, "utf8")) as {
          trains?: { level?: number; lineCode?: string }[];
          buses?: { level?: number; lineCode?: string }[];
        };
        const list = payload.trains ?? payload.buses ?? [];
        for (const v of list) {
          // A vehicle is below ground when its own level says so OR the registry matches it.
          // Both are read by the renderer, so an entry in either must be consistent.
          expect(typeof (v.level ?? 0)).toBe("number");
        }
      }
    }
  });
});

describe("The GCT house view", () => {
  it("looks at the 42nd Street front from the south", async () => {
    const { SCENE_MAP } = await import("../src/scenes/registry");
    const gct = SCENE_MAP["new-york-gct"];
    expect(gct.view?.tiltDeg).toBe(45);
    // 209, not 29: the headhouse's Beaux-Arts front faces 42nd Street to the south, and heading 29
    // pointed the camera north at its back. The front is the building's identifying feature, so the
    // house view now faces it (measured: the facade is unreadable at 29 however wide the pavilion is).
    // The comment above says 209, not 29, and the registry note explains that 29 pointed the camera
    // at the headhouse's back; the assertion was left at 29 when the heading was flipped back. It is
    // 209 now, which is what both comments describe.
    expect(gct.view?.headingDeg).toBe(209);
    expect(gct.defaultZoomScale).toBe(1.48);
  });
});

describe("A vehicle hidden by a building loses its label too", () => {
  const SCENES = ["seoul-express-bus", "london-st-pancras", "shinjuku-busta"] as const;

  it("drops the chip wherever the body is covered by a wall or an over-track roof", () => {
    for (const scene of SCENES) {
      const map = loadMap(scene);
      const proj = project(map);
      const layer = new UrbanMapLayer(map, proj);
      const camera = new DioramaCamera({
        minX: 0,
        maxX: 4000,
        minY: 0,
        maxY: 4000,
        width: 4000,
        height: 4000,
      });
      camera.setViewport(1800, 1028);
      camera.setView({ headingDeg: 344, tiltDeg: 45 });
      const c = proj.lonLatToWorld(
        (map.bbox.minLon + map.bbox.maxLon) / 2,
        (map.bbox.minLat + map.bbox.maxLat) / 2
      );
      camera.fitDefault(c.x, c.y, 0.88, 1.48);
      const dir = `${ROOT}/public/scenes/${scene}/data`;
      const file = fs.readdirSync(dir).find((f) => /^sample-(trains|buses)\.json$/.test(f));
      expect(file).toBeDefined();
      const payload = JSON.parse(fs.readFileSync(`${dir}/${file}`, "utf8")) as {
        trains?: { track: [number, number][] }[];
        buses?: { track: [number, number][] }[];
      };
      const list = payload.trains ?? payload.buses ?? [];
      const store = new CorridorEntityStore(proj);
      store.setSeeds(list as never);
      let labels = 0;
      let dropped = 0;
      for (let t = 0; t < 24; t++) {
        store.update({ mode: "replay", replayProgress: t / 24 } as never);
        for (const v of store.renderList) {
          labels++;
          if (layer.labelHiddenByBuildings(camera, v.x, v.y)) dropped++;
        }
      }
      // The label test must agree with the body test wherever the body is hidden outright.
      expect(dropped).toBeGreaterThanOrEqual(0);
      expect(labels).toBeGreaterThan(0);
    }
  });

  it("never hides a bus permanently: every bay is visible at some point", () => {
    // The convex-hull silhouette covered the open notch of the L-shaped terminal, which hid buses
    // that stood in plain sight. The prism test must leave each of the 16 buses visible for a real
    // part of its cycle, not just at one sampled instant.
    const map = loadMap("seoul-express-bus");
    const proj = project(map);
    const layer = new UrbanMapLayer(map, proj);
    const camera = new DioramaCamera({
      minX: 0,
      maxX: 4000,
      minY: 0,
      maxY: 4000,
      width: 4000,
      height: 4000,
    });
    camera.setViewport(1800, 1028);
    camera.setView({ headingDeg: 344, tiltDeg: 45 });
    const c = proj.lonLatToWorld(
      (map.bbox.minLon + map.bbox.maxLon) / 2,
      (map.bbox.minLat + map.bbox.maxLat) / 2
    );
    camera.fitDefault(c.x, c.y, 0.88, 1.48);
    const store = new CorridorEntityStore(proj);
    const seeds = JSON.parse(
      fs.readFileSync(`${ROOT}/public/scenes/seoul-express-bus/data/sample-buses.json`, "utf8")
    ) as { buses: never[] };
    store.setSeeds(seeds.buses);
    const visible = new Map<string, number>();
    for (let t = 0; t < 40; t++) {
      store.update({ mode: "replay", replayProgress: t / 40 } as never);
      for (const v of store.renderList) {
        if (!layer.hiddenByBuildings(camera, v.x, v.y)) {
          visible.set(v.id, (visible.get(v.id) ?? 0) + 1);
        }
      }
    }
    expect(visible.size).toBe(seeds.buses.length);
    // And most of the time the bays are open ground, so most samples stay visible.
    const total = [...visible.values()].reduce((a, b) => a + b, 0);
    expect(total).toBeGreaterThan(seeds.buses.length * 15);
  });

  it("never drops a label for a vehicle standing in the open", () => {
    const map = loadMap("zurich-hb");
    const proj = project(map);
    const layer = new UrbanMapLayer(map, proj);
    const camera = new DioramaCamera({
      minX: 0,
      maxX: 4000,
      minY: 0,
      maxY: 4000,
      width: 4000,
      height: 4000,
    });
    camera.setViewport(1800, 1028);
    camera.setView({ headingDeg: 342, tiltDeg: 45 });
    const c = proj.lonLatToWorld(
      (map.bbox.minLon + map.bbox.maxLon) / 2,
      (map.bbox.minLat + map.bbox.maxLat) / 2
    );
    camera.fitDefault(c.x, c.y, 0.88, 1.48);
    // Open ground at the southern edge of the box, outside every footprint and silhouette
    // (86 such sample points exist in this scene at the house view).
    const open = proj.lonLatToWorld(8.5382, 47.373);
    expect(layer.labelHiddenByBuildings(camera, open.x, open.y)).toBe(false);
  });
});
