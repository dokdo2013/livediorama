import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { LocalProjection, distanceMeters } from "../src/core/projection";
import { pointInPolygon } from "../src/renderer/diorama/geometry";
import {
  BUSAN_PASSENGER_TERMINAL,
  ERASMUS,
  HARBOR_LANDMARKS,
  SYDNEY_BRIDGE,
  SYDNEY_BRIDGE_PIECES,
  landmarkModelFiles,
  landmarkPoint,
  landmarkStation,
  placeLandmark,
} from "../src/renderer/diorama/harbor-landmarks";
import { HarborMapLayer } from "../src/renderer/map-layer";
import { parseLdm } from "../src/renderer/models/ldm";
import { operatorLivery } from "../src/renderer/vessel-liveries";
import { shipModel } from "../src/renderer/vessel-sprites";
import { BUSAN_NORTH_PORT_SCENE, ROTTERDAM_PORT_SCENE, SYDNEY_HARBOUR_SCENE } from "../src/scenes/registry";
import type { OsmMapData } from "../src/types/diorama";

const loadModel = (name: string) => {
  const bytes = fs.readFileSync(`public/models/${name}.ldm`);
  return { model: parseLdm(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)), size: bytes.byteLength };
};
const lonLatOf = (projection: LocalProjection, x: number, y: number) => projection.worldToLonLat(x, y);

describe("Sydney Harbour Bridge", () => {
  const projection = new LocalProjection(SYDNEY_HARBOUR_SCENE.bbox);
  const bridge = HARBOR_LANDMARKS["sydney-harbour"].find((l) => l.id === "syd-harbour-bridge")!;
  const placed = placeLandmark(bridge, projection);

  it("puts the four pylons on the mapped pylon tops (OSM ways 142518160-142518163)", () => {
    const osm: Record<string, [number, number]> = {
      SE: [151.209457, -33.854634],
      SW: [151.209069, -33.854461],
      NE: [151.212285, -33.850114],
      NW: [151.211888, -33.849939],
    };
    const model: Record<string, [number, number]> = {
      SE: [-SYDNEY_BRIDGE.pylonU, -SYDNEY_BRIDGE.pylonY],
      SW: [-SYDNEY_BRIDGE.pylonU, SYDNEY_BRIDGE.pylonY],
      NE: [SYDNEY_BRIDGE.pylonU, -SYDNEY_BRIDGE.pylonY],
      NW: [SYDNEY_BRIDGE.pylonU, SYDNEY_BRIDGE.pylonY],
    };
    for (const k of Object.keys(osm)) {
      const g = landmarkPoint(placed, [model[k][0], model[k][1], 0]);
      const ll = lonLatOf(projection, g.x, g.y);
      expect(distanceMeters(ll.lon, ll.lat, osm[k][0], osm[k][1]), k).toBeLessThan(3);
    }
  });

  it("covers the whole 618 m model with contiguous pieces", () => {
    for (let i = 1; i < SYDNEY_BRIDGE_PIECES.length; i++) {
      expect(SYDNEY_BRIDGE_PIECES[i][1]).toBe(SYDNEY_BRIDGE_PIECES[i - 1][2]);
    }
    expect(SYDNEY_BRIDGE_PIECES[0][1]).toBeLessThan(-SYDNEY_BRIDGE.pylonU - 12);
    expect(SYDNEY_BRIDGE_PIECES[SYDNEY_BRIDGE_PIECES.length - 1][2]).toBeGreaterThan(SYDNEY_BRIDGE.pylonU + 12);
  });

  it("bakes the published heights: 134 m summit, 89 m pylons, deck cut at 59 m", () => {
    const crown = loadModel("landmark-syd-harbour-bridge-crown-upper").model;
    expect(crown.max[2]).toBeGreaterThan(133);
    expect(crown.max[2]).toBeLessThan(136);
    expect(crown.min[2]).toBeCloseTo(SYDNEY_BRIDGE.deckM, 0);
    const end = loadModel("landmark-syd-harbour-bridge-n-end-upper").model;
    expect(end.max[2]).toBeCloseTo(SYDNEY_BRIDGE.pylonM, 0);
    const lower = loadModel("landmark-syd-harbour-bridge-s-end-lower").model;
    expect(lower.max[2]).toBeLessThanOrEqual(SYDNEY_BRIDGE.deckM + 0.01);
  });
});

describe("harbour landmark models", () => {
  it("ships every model file, each under 65 KB", () => {
    for (const list of Object.values(HARBOR_LANDMARKS)) {
      for (const def of list) {
        for (const f of landmarkModelFiles(def)) {
          const { size } = loadModel(f);
          expect(size, f).toBeLessThan(65 * 1024);
        }
      }
    }
  });

  it("Opera House: 67 m highest point on the mapped 170 x 114 m podium", () => {
    const { model } = loadModel("landmark-syd-opera-house");
    expect(model.max[2]).toBeGreaterThan(65);
    expect(model.max[2]).toBeLessThan(69);
    expect(model.max[0] - model.min[0]).toBeGreaterThan(165);
    expect(model.max[0] - model.min[0]).toBeLessThan(175);
  });

  it("Erasmusbrug: 139 m pylon cut at the deck", () => {
    const upper = loadModel("landmark-rtm-erasmus-pylon-upper").model;
    expect(upper.max[2]).toBeGreaterThan(138.5);
    expect(upper.max[2]).toBeLessThan(141);
    expect(upper.min[2]).toBeCloseTo(ERASMUS.deckM, 0);
    const lower = loadModel("landmark-rtm-erasmus-pylon-lower").model;
    expect(lower.max[2]).toBeLessThanOrEqual(ERASMUS.deckM + 0.01);
  });
});

describe("Busan Port International Passenger Terminal", () => {
  const projection = new LocalProjection(BUSAN_NORTH_PORT_SCENE.bbox);
  const def = HARBOR_LANDMARKS["busan-north-port"].find((l) => l.id === "bpt-intl-passenger-terminal")!;
  const placed = placeLandmark(def, projection);
  const ring = BUSAN_PASSENGER_TERMINAL.footprint.map(([lon, lat]) => {
    const p = projection.lonLatToWorld(lon, lat);
    return [p.x, p.y] as [number, number];
  });
  const { model, size } = loadModel("landmark-busan-passenger-terminal");
  /** Every vertex of the model in model axes (metres). */
  const points = (): Array<[number, number, number]> => {
    const v = new DataView(model.vertices.buffer, model.vertices.byteOffset, model.vertices.byteLength);
    const out: Array<[number, number, number]> = [];
    for (let i = 0; i < model.vertexCount; i++) {
      const q = [0, 1, 2].map((k) => v.getInt16(i * 10 + k * 2, true));
      out.push(
        [0, 1, 2].map(
          (k) => model.min[k] + ((q[k] + 32767) / 65534) * Math.max(model.max[k] - model.min[k], 1e-6)
        ) as [number, number, number]
      );
    }
    return out;
  };

  it("bakes a 46 m prow over the 283 m mapped length, under 70 KB", () => {
    expect(size).toBeLessThan(70 * 1024);
    expect(model.max[2]).toBeGreaterThan(44);
    expect(model.max[2]).toBeLessThan(47);
    expect(model.max[0] - model.min[0]).toBeGreaterThan(278);
    expect(model.max[0] - model.min[0]).toBeLessThan(BUSAN_PASSENGER_TERMINAL.lengthM + 2);
    expect(model.slots.find((s) => s.name === "glass")!.kind).toBe("glass");
    expect(model.slots.map((s) => s.name)).toEqual(expect.arrayContaining(["skin", "roof", "glass", "louvre", "sign"]));
  });

  it("stands on the quay with every vertex inside OSM way 368597686", () => {
    expect(Math.abs(model.min[2])).toBeLessThan(0.01);
    const pts = points();
    expect(pts.length).toBe(model.vertexCount);
    for (const [x, y, z] of pts) {
      expect(z).toBeGreaterThanOrEqual(-0.01);
      const g = landmarkPoint(placed, [x, y, z]);
      expect(pointInPolygon(g.x, g.y, ring), `${x.toFixed(1)}, ${y.toFixed(1)}`).toBe(true);
    }
  });

  it("uses the mapped outline of the scene's own building", () => {
    const map = JSON.parse(fs.readFileSync("public/scenes/busan-north-port/data/map-osm.json", "utf8")) as OsmMapData;
    const b = map.layers.buildings!.find((x) => x.name === BUSAN_PASSENGER_TERMINAL.name)!;
    expect(b).toBeTruthy();
    // The scene map keeps 5 decimals; every scene vertex is within 2 m of an OSM vertex.
    for (const [lon, lat] of b.pts) {
      const d = Math.min(...BUSAN_PASSENGER_TERMINAL.footprint.map(([a, c]) => distanceMeters(lon, lat, a, c)));
      expect(d).toBeLessThan(2);
    }
  });

  it("replaces the flat mapped block and lifts the terminal's name above the prow", () => {
    const map = JSON.parse(fs.readFileSync("public/scenes/busan-north-port/data/map-osm.json", "utf8")) as OsmMapData;
    const layer = new HarborMapLayer(map, projection, BUSAN_NORTH_PORT_SCENE);
    expect(layer.harborLandmarks.map((p) => p.def.id)).toContain("bpt-intl-passenger-terminal");
    expect(layer.buildingPrisms.some((p) => p.name === BUSAN_PASSENGER_TERMINAL.name)).toBe(false);
    expect(def.labelOver!.ids).toContain("intl-passenger-terminal");
    expect(def.labelOver!.topM).toBeGreaterThan(model.max[2]);
    expect(def.lit).toBe(true);
  });
});

describe("Erasmusbrug placement", () => {
  const projection = new LocalProjection(ROTTERDAM_PORT_SCENE.bbox);
  const def = HARBOR_LANDMARKS["rotterdam-port"][0];
  const placed = placeLandmark(def, projection);
  const at = (u: number) => {
    const g = landmarkPoint(placed, [u, 0, 0]);
    return lonLatOf(projection, g.x, g.y);
  };

  it("ends the main span on the north pier and the horizontal base on its pier (OSM)", () => {
    const north = at(ERASMUS.mainSpanM - 3);
    expect(distanceMeters(north.lon, north.lat, 4.483783, 51.91027)).toBeLessThan(12);
    const base = at(ERASMUS.baseEndU);
    expect(distanceMeters(base.lon, base.lat, 4.488571, 51.908426)).toBeLessThan(8);
  });

  it("anchors 16 pairs of front stays and two sets of back stays", () => {
    const stays = def.stays ?? [];
    const front = stays.filter((s) => s.deck[0] > 0);
    const back = stays.filter((s) => s.deck[0] < 0);
    expect(front).toHaveLength(32);
    expect(back.filter((s) => s.plane === 1).length).toBeGreaterThan(0);
    expect(back.filter((s) => s.plane === -1).length).toBeGreaterThan(0);
    for (const s of stays) {
      expect(s.top[2]).toBeGreaterThan(0.54 * ERASMUS.heightM);
      expect(s.top[2]).toBeLessThan(ERASMUS.heightM);
      expect(s.deck[2]).toBe(ERASMUS.deckM);
    }
  });
});

describe("scene wiring", () => {
  const sydMap = JSON.parse(fs.readFileSync("public/scenes/sydney-harbour/data/map-osm.json", "utf8")) as OsmMapData;
  const sydProjection = new LocalProjection(SYDNEY_HARBOUR_SCENE.bbox);
  const syd = new HarborMapLayer(sydMap, sydProjection, SYDNEY_HARBOUR_SCENE);
  const bridge = syd.harborLandmarks.find((p) => p.def.id === "syd-harbour-bridge")!;

  it("lifts the bridge carriageways to the 59 m deck over the harbour", () => {
    let lifted = 0;
    for (const chain of syd.roadChains) {
      chain.pts.forEach((p, i) => {
        const { s, t } = landmarkStation(bridge, p[0], p[1]);
        if (Math.abs(s) < 200 && Math.abs(t) < 30 && chain.edgeBridge[Math.min(i, chain.edgeBridge.length - 1)]) {
          expect(chain.z[i]).toBe(SYDNEY_BRIDGE.deckM);
          lifted++;
        }
      });
    }
    expect(lifted).toBeGreaterThan(0);
  });

  it("drops the flat rail line on the water under the deck and the generic pylon blocks", () => {
    for (const r of syd.railways) {
      for (let i = 0; i + 1 < r.pts.length; i++) {
        const { s, t } = landmarkStation(bridge, (r.pts[i][0] + r.pts[i + 1][0]) / 2, (r.pts[i][1] + r.pts[i + 1][1]) / 2);
        expect(Math.abs(s) <= 200 && Math.abs(t) <= 30).toBe(false);
      }
    }
    expect(syd.buildingPrisms.some((p) => /Harbour Bridge - (South|North) Pylons/.test(p.name ?? ""))).toBe(false);
  });

  it("places Rotterdam's water labels on mapped water", () => {
    const map = JSON.parse(fs.readFileSync("public/scenes/rotterdam-port/data/map-osm.json", "utf8")) as OsmMapData;
    const projection = new LocalProjection(ROTTERDAM_PORT_SCENE.bbox);
    const layer = new HarborMapLayer(map, projection, ROTTERDAM_PORT_SCENE);
    for (const id of ["rtm-maashaven", "rtm-waalhaven", "rtm-nieuwe-maas", "rtm-erasmus"]) {
      const lm = layer.landmarks.find((l) => l.id === id)!;
      expect(layer.shoreIndex.isLand(lm.x, lm.y), id).toBe(false);
      expect(layer.waterPolygons.some((w) => pointInPolygon(lm.x, lm.y, w.pts)), id).toBe(true);
    }
  });
});

describe("Sydney Ferries livery", () => {
  it("paints Freshwater and First Fleet class ferries by MMSI on the double-ended model", () => {
    const freshwater = shipModel("passenger", 70.4, 1, "FRESHWATER", 13, { mmsi: 503603000 });
    expect(freshwater.name).toBe("ship-ferry-double");
    expect(freshwater.colors.hull).toBe("#1e6b35");
    expect(freshwater.colors.house).toBe("#ede3be");
    const sirius = shipModel("passenger", 25.4, 1, "SIRIUS", 8, { mmsi: 503345700 });
    expect(sirius.name).toBe("ship-ferry-double");
    // The same names elsewhere keep the generic paint.
    expect(operatorLivery("FRESHWATER", "ferry", undefined, 235000000)).toBeNull();
    expect(shipModel("passenger", 70, 1, "FRESHWATER", 13).name).toBe("ship-ferry");
  });
});

describe("night floodlight lift", () => {
  it("keeps the default port lift but lets a pale landmark ask for less", () => {
    // The Busan passenger terminal review measured the white roof at 146-156 luminance against
    // about 59 for the ground; the per-landmark lift is what fixes that without dimming the rest.
    const list = HARBOR_LANDMARKS["busan-north-port"] ?? [];
    const bpt = list.find((l) => l.id === "bpt-intl-passenger-terminal");
    expect(bpt).toBeTruthy();
    expect(bpt!.nightLift).toBeLessThan(0.5);
    expect(bpt!.nightLift).toBeGreaterThan(0);
    // Every other landmark keeps the shared default by leaving the field unset.
    for (const [scene, defs] of Object.entries(HARBOR_LANDMARKS)) {
      for (const d of defs) {
        if (scene === "busan-north-port" && d.id === "bpt-intl-passenger-terminal") continue;
        expect(d.nightLift ?? 0.8, `${scene}/${d.id}`).toBe(0.8);
      }
    }
  });
});

describe("landmark night lights", () => {
  it("the Chrysler crown windows sit on a 'light' slot so they glow after dark", () => {
    // 2026-12-07 review: the Chrysler crown was unlit at night, while in reality its chevron windows
    // are lit every night and are the signature image of that block. The model puts them on a
    // 'light' slot; this reads the shipped .ldm header so a rebake cannot silently move them back
    // onto the plain 'glass' slot.
    const buf = fs.readFileSync("public/models/landmark-nyc-chrysler.ldm");
    const len = buf.readUInt32LE(4);
    const header = JSON.parse(buf.subarray(8, 8 + len).toString("utf8")) as {
      slots: Array<{ name: string; kind: string }>;
      vertexCount: number;
    };
    const slots = header.slots;
    const idx = slots.findIndex((s) => s.name === "crownWin");
    expect(idx, "crownWin slot").toBeGreaterThanOrEqual(0);
    expect(slots[idx].kind).toBe("light");
    // And it has faces: a slot with no faces would glow nowhere.
    const off = 8 + len;
    let faces = 0;
    for (let i = 0; i < header.vertexCount; i++) {
      if (buf[off + i * 10 + 9] === idx) faces++;
    }
    expect(faces / 3).toBeGreaterThan(20);
  });
});
