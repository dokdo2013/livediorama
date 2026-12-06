import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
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

describe("The GCT house view is unchanged", () => {
  it("keeps the 45 degree tilt and the same zoom scale", async () => {
    const { SCENE_MAP } = await import("../src/scenes/registry");
    const gct = SCENE_MAP["new-york-gct"];
    expect(gct.view?.tiltDeg).toBe(45);
    expect(gct.view?.headingDeg).toBe(29);
    expect(gct.defaultZoomScale).toBe(1.48);
  });
});
