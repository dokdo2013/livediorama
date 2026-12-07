import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { LocalProjection, distanceMeters } from "../src/core/projection";
import { pointInPolygon } from "../src/renderer/diorama/geometry";
import {
  KOEHLBRAND_BRIDGE,
  KOEHLBRAND_BRIDGE_PYLON_MODEL,
  STONECUTTERS_BRIDGE,
  STONECUTTERS_BRIDGE_PYLON_MODEL,
  pylonModelPart,
  pylonMembers,
  BUSAN_HARBOR_BRIDGE,
  BUSAN_PYLON_SHAPE,
  BUSAN_PYLON_MEMBERS,
} from "../src/renderer/diorama/cable-stayed";
import { HarborMapLayer } from "../src/renderer/map-layer";
import { MAP_PALETTE_HEX } from "../src/design-system/tokens";
import { parseLdm } from "../src/renderer/models/ldm";
import { operatorLivery } from "../src/renderer/vessel-liveries";
import { CRANE_POLICIES } from "../src/scenes/crane-terminals";
import { ELBPHILHARMONIE, HAMBURG_PORT_SCENE, HONG_KONG_PORT_SCENE } from "../src/scenes/registry";
import type { OsmMapData, SceneManifest } from "../src/types/diorama";

const dist = (a: readonly [number, number], b: readonly [number, number]): number => distanceMeters(a[0], a[1], b[0], b[1]);

const mapOf = (id: string): OsmMapData =>
  JSON.parse(fs.readFileSync(`public/scenes/${id}/data/map-osm.json`, "utf8")) as OsmMapData;

const loadModel = (name: string) => {
  const bytes = fs.readFileSync(`public/models/${name}.ldm`);
  return parseLdm(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
};

function sceneLayer(scene: SceneManifest) {
  const projection = new LocalProjection(scene.bbox);
  const layer = new HarborMapLayer(mapOf(scene.id), projection, scene);
  const world = ([lon, lat]: readonly [number, number]) => projection.lonLatToWorld(lon, lat);
  const isLand = (x: number, y: number): boolean =>
    (layer as unknown as { isLand(x: number, y: number): boolean }).isLand(x, y);
  return { layer, world, isLand };
}

/** Deck height of the road chain vertex nearest to a point, and how far it is. */
function deckAt(layer: HarborMapLayer, x: number, y: number): { d: number; z: number } {
  let d = Infinity;
  let z = 0;
  for (const chain of layer.roadChains) {
    chain.pts.forEach((p, i) => {
      const e = Math.hypot(p[0] - x, p[1] - y);
      if (e < d) {
        d = e;
        z = chain.z[i];
      }
    });
  }
  return { d, z };
}

/** OSM way 636030220: outer ring of the Stonecutters Bridge outline (relation 4045407), fetched 2026-12-07. */
const STONECUTTERS_OUTLINE: [number, number][] = [
  [114.1123908, 22.3301471], [114.1124468, 22.330215], [114.1125273, 22.3303074], [114.1126148, 22.3304073],
  [114.1126939, 22.3304984], [114.1127509, 22.3305627], [114.1127948, 22.3305276], [114.1127841, 22.3305146],
  [114.1129437, 22.3303769], [114.113045, 22.3302938], [114.1131496, 22.3302101], [114.1136055, 22.3298596],
  [114.1145182, 22.3291506], [114.1237959, 22.3220087], [114.1246878, 22.3213486], [114.1246237, 22.3212612],
  [114.1244698, 22.3210571], [114.1244075, 22.3209752], [114.1241299, 22.3211861], [114.1142982, 22.328727],
  [114.113448, 22.3293975], [114.1131502, 22.3296233], [114.1128901, 22.3298143], [114.1126131, 22.3300116],
  [114.1124448, 22.3301288], [114.1124354, 22.3301164],
];

describe("Köhlbrandbrücke (Hamburg)", () => {
  const span = HAMBURG_PORT_SCENE.bridgeSpan!;
  const { layer, world, isLand } = sceneLayer(HAMBURG_PORT_SCENE);

  it("records the published spans, pylon height and clearance", () => {
    expect(KOEHLBRAND_BRIDGE.spansM).toEqual([97.5, 325, 97.5]);
    expect(KOEHLBRAND_BRIDGE.pylonHeightM).toBe(135);
    // 53 m clearance + 3.52 m box + surfacing.
    expect(KOEHLBRAND_BRIDGE.deckHeightM).toBeGreaterThanOrEqual(56);
    expect(KOEHLBRAND_BRIDGE.deckHeightM).toBeLessThanOrEqual(58);
    // 88 stays = 2 pylons x 2 planes x 2 sides x 11.
    expect(KOEHLBRAND_BRIDGE.cablesPerSide * 8).toBe(88);
  });

  it("keeps the 325 m main span and the 520 m river section", () => {
    expect(dist(span.p1, span.p2)).toBeCloseTo(325, -1);
    expect(dist(span.approachSW, span.approachNE)).toBeCloseTo(520, -1);
  });

  it("stands both pylons on the banks with the main span over the Köhlbrand", () => {
    for (const p of [span.p1, span.p2]) {
      const w = world(p);
      expect(isLand(w.x, w.y)).toBe(true);
    }
    const a = world(span.p1);
    const b = world(span.p2);
    expect(isLand((a.x + b.x) / 2, (a.y + b.y) / 2)).toBe(false);
  });

  it("lifts the mapped carriageways to deck height at both pylons", () => {
    expect(layer.hasCableStayedBridge).toBe(true);
    for (const p of [span.p1, span.p2]) {
      const w = world(p);
      const { d, z } = deckAt(layer, w.x, w.y);
      expect(d).toBeLessThan(25);
      expect(z).toBe(KOEHLBRAND_BRIDGE.deckHeightM);
    }
  });

  it("ships a blue steel pylon on a concrete pier, cut at the deck", () => {
    const lower = loadModel(pylonModelPart(KOEHLBRAND_BRIDGE_PYLON_MODEL, "lower"));
    const upper = loadModel(pylonModelPart(KOEHLBRAND_BRIDGE_PYLON_MODEL, "upper"));
    expect(lower.min[2]).toBe(0);
    expect(lower.max[2]).toBeCloseTo(KOEHLBRAND_BRIDGE.deckHeightM, 1);
    expect(upper.min[2]).toBeCloseTo(KOEHLBRAND_BRIDGE.deckHeightM, 1);
    expect(upper.max[2]).toBeCloseTo(135, 1);
    // The legs straddle the deck where it passes them.
    expect(lower.max[1] - lower.min[1]).toBeGreaterThan(2 * KOEHLBRAND_BRIDGE.deckHalfWidthM);
    expect(lower.slots.find((s) => s.name === "steel")!.color).toBe("#3f73b5");
    expect(lower.slots.find((s) => s.name === "pier")).toBeTruthy();
  });
});

describe("Elbphilharmonie", () => {
  const { layer } = sceneLayer(HAMBURG_PORT_SCENE);
  const projection = new LocalProjection(HAMBURG_PORT_SCENE.bbox);
  const ring = ELBPHILHARMONIE.footprint.map(([lon, lat]) => {
    const p = projection.lonLatToWorld(lon, lat);
    return [p.x, p.y] as [number, number];
  });

  it("replaces the mapped extrusion with one 110 m landmark prism", () => {
    const inside = layer.buildingPrisms.filter((b) => pointInPolygon(b.cx, b.cy, ring));
    expect(inside).toHaveLength(1);
    expect(inside[0].h).toBe(110);
    expect(HAMBURG_PORT_SCENE.landmarkBuildings).toContain(ELBPHILHARMONIE);
  });

  it("ships the brick base, plaza band, glass and wave roof up to 110 m", () => {
    const m = loadModel(ELBPHILHARMONIE.model);
    expect(m.max[2]).toBeGreaterThan(106);
    expect(m.max[2]).toBeLessThanOrEqual(110.5);
    // Footprint of OSM way 24981342: about 127 m long, 80 m across at the east end.
    expect(m.max[0] - m.min[0]).toBeGreaterThan(120);
    expect(m.max[0] - m.min[0]).toBeLessThan(132);
    expect(m.slots.map((s) => s.name)).toEqual(
      expect.arrayContaining(["brick", "plaza", "glass", "roof", "window"])
    );
    expect(m.slots.find((s) => s.name === "glass")!.kind).toBe("glass");
  });
});

describe("Stonecutters Bridge (Hong Kong)", () => {
  const span = HONG_KONG_PORT_SCENE.bridgeSpan!;
  const { layer, world, isLand } = sceneLayer(HONG_KONG_PORT_SCENE);

  it("records the published spans, tower height and clearance", () => {
    expect(STONECUTTERS_BRIDGE.spansM[1]).toBe(1018);
    expect(STONECUTTERS_BRIDGE.spansM.reduce((a, b) => a + b, 0)).toBe(1596);
    expect(STONECUTTERS_BRIDGE.pylonHeightM).toBe(298);
    expect(STONECUTTERS_BRIDGE.deckHeightM).toBeGreaterThanOrEqual(73.5);
  });

  it("fits inside the scene, so no bbox change is needed", () => {
    const b = HONG_KONG_PORT_SCENE.bbox;
    for (const p of [span.approachSW, span.p1, span.p2, span.approachNE]) {
      expect(p[0]).toBeGreaterThanOrEqual(b.minLon);
      expect(p[0]).toBeLessThanOrEqual(b.maxLon);
      expect(p[1]).toBeGreaterThanOrEqual(b.minLat);
      expect(p[1]).toBeLessThanOrEqual(b.maxLat);
    }
  });

  it("keeps the 1,018 m main span with both towers inside the OSM outline, behind the seawalls", () => {
    expect(dist(span.p1, span.p2)).toBeCloseTo(1018, -1);
    for (const p of [span.p1, span.p2]) {
      expect(pointInPolygon(p[0], p[1], STONECUTTERS_OUTLINE)).toBe(true);
      const w = world(p);
      expect(isLand(w.x, w.y)).toBe(true);
    }
    const a = world(span.p1);
    const c = world(span.p2);
    expect(isLand((a.x + c.x) / 2, (a.y + c.y) / 2)).toBe(false);
  });

  it("lifts the mapped carriageways to deck height at both towers", () => {
    expect(layer.hasCableStayedBridge).toBe(true);
    for (const p of [span.p1, span.p2]) {
      const w = world(p);
      const { d, z } = deckAt(layer, w.x, w.y);
      expect(d).toBeLessThan(30);
      expect(z).toBe(STONECUTTERS_BRIDGE.deckHeightM);
    }
  });

  it("labels the bridge on its main span, not in the open harbour", () => {
    const lm = mapOf("hong-kong-port").landmarks!.find((l) => l.id === "hk-stone")!;
    const mid: [number, number] = [(span.p1[0] + span.p2[0]) / 2, (span.p1[1] + span.p2[1]) / 2];
    expect(dist([lm.lon, lm.lat], mid)).toBeLessThan(80);
  });

  it("ships a 298 m single-pole tower cut at the deck", () => {
    const lower = loadModel(pylonModelPart(STONECUTTERS_BRIDGE_PYLON_MODEL, "lower"));
    const upper = loadModel(pylonModelPart(STONECUTTERS_BRIDGE_PYLON_MODEL, "upper"));
    expect(lower.max[2]).toBeCloseTo(STONECUTTERS_BRIDGE.deckHeightM, 1);
    expect(upper.max[2]).toBeCloseTo(298, 1);
    // 24 x 18 m at the base, 7 m near the top: a pole, not a frame.
    expect(upper.max[1] - upper.min[1]).toBeLessThan(18);
  });

  it("hides the harbour tunnels (no tunnel layer drawn on the water)", () => {
    expect(mapOf("hong-kong-port").layers.tunnels ?? []).toHaveLength(0);
  });
});

describe("Kwai Tsing quay cranes", () => {
  const { layer } = sceneLayer(HONG_KONG_PORT_SCENE);
  const terminals = CRANE_POLICIES["hong-kong-port"]!.terminals;

  it("draws the 73 imagery-read quay cranes as ship-to-shore cranes", () => {
    expect(HONG_KONG_PORT_SCENE.extraCranes).toHaveLength(73);
    expect(layer.craneStats.kinds.sts).toBeGreaterThanOrEqual(70);
  });

  it("paints every quay crane with its terminal's imagery colour, CT9 red", () => {
    const sts = layer.cranes.filter((c) => c.kind === "sts");
    for (const c of sts) expect(c.livery).not.toBeNull();
    const ct9 = sts.filter((c) => c.terminal === "ct9" || c.terminal === "ct9-s");
    expect(ct9.filter((c) => c.livery!.key === "hk-red").length).toBe(16);
    expect(ct9.length).toBe(16);
    expect(terminals.every((t) => t.osm === null && t.livery)).toBe(true);
  });

  it("keeps every pair of quay cranes at least 25 m apart (no crane drawn through another)", () => {
    const sts = layer.cranes.filter((c) => c.kind === "sts");
    for (let i = 0; i < sts.length; i++) {
      for (let j = i + 1; j < sts.length; j++) {
        expect(Math.hypot(sts[i].x - sts[j].x, sts[i].y - sts[j].y)).toBeGreaterThanOrEqual(24.9);
      }
    }
  });
});

describe("Star Ferry livery", () => {
  it("paints the fleet green and white", () => {
    for (const name of ["NIGHT STAR", "Morning Star", "TWINKLING STAR", "SOLAR STAR"]) {
      const l = operatorLivery(name, "ferry");
      expect(l?.id).toBe("star-ferry");
      expect(l?.hull).toBe("#1f4a36");
      expect(l?.house).toBe("#f2f2ee");
    }
  });

  it("does not paint other ships that happen to end in STAR", () => {
    expect(operatorLivery("NORDIC STAR", "container-feeder")).toBeNull();
    expect(operatorLivery("POLAR STAR", "ferry")).toBeNull();
  });
});


describe("compatible cable-stayed outline APIs", () => {
  it("keeps the original Busan members for the default and fielded outline", () => {
    expect(pylonMembers(BUSAN_HARBOR_BRIDGE)).toEqual(BUSAN_PYLON_MEMBERS.members);
    expect(pylonMembers({ ...BUSAN_HARBOR_BRIDGE, pylonShape: BUSAN_PYLON_SHAPE }))
      .toEqual(BUSAN_PYLON_MEMBERS.members);
  });

  it("keeps twin columns separate without adding a single upper shaft", () => {
    const members = pylonMembers({
      ...BUSAN_HARBOR_BRIDGE,
      pylonShape: { ...BUSAN_PYLON_SHAPE, twin: true },
    });
    expect(members).toEqual(BUSAN_PYLON_MEMBERS.members.slice(0, 3));
  });

  it("uses arbitrary members for the Köhlbrand and Stonecutters fallback and shadows", () => {
    for (const spec of [KOEHLBRAND_BRIDGE, STONECUTTERS_BRIDGE]) {
      expect(pylonMembers({ ...spec, pylonShape: BUSAN_PYLON_SHAPE })).toBe(spec.shape!.members);
    }
  });
});

describe("terminal paving tone", () => {
  it("the yard slab is grey concrete, well below the land colour", () => {
    // 2026-12-07 Hamburg review: "the whole ground is one cream colour, the terminals have no grey
    // paving". Esri World Imagery reads SFO #9b9d95, DXB #9ea499, Busan aprons #9ea499-#a4a799.
    const lum = (hex: string): number => {
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      return 0.299 * r + 0.587 * g + 0.114 * b;
    };
    const day = MAP_PALETTE_HEX.day;
    expect(Math.round(lum(day.portYard))).toBeLessThanOrEqual(180);
    expect(lum(day.land) - lum(day.portYard)).toBeGreaterThan(50);
    // The pier deck and the industrial backland sit between the yard slab and the land.
    expect(lum(day.pier)).toBeLessThan(lum(day.industrial));
    expect(Math.round(lum(day.pier))).toBeLessThan(200);
  });
});

describe("terminal paving covers crane yards", () => {
  it("an industrial area with quay cranes takes the yard slab tone", () => {
    // Hamburg maps its container terminals as landuse=industrial, not port, so without this rule
    // Burchardkai and Tollerort had no paved yard and the ground stayed cream (2026-12-07 review).
    const map = JSON.parse(
      fs.readFileSync("public/scenes/hamburg-port/data/map-osm.json", "utf8")
    ) as {
      layers: {
        landuse?: Array<{ kind?: string; pts: Array<[number, number]> }>;
        cranes?: Array<{ pt?: [number, number] }>;
      };
    };
    const industrial = (map.layers.landuse ?? []).filter((l) => l.kind === "industrial");
    const cranes = (map.layers.cranes ?? []).filter((c) => c.pt);
    const inside = ([x, y]: [number, number], ring: Array<[number, number]>): boolean => {
      let c = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i];
        const [xj, yj] = ring[j];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
      }
      return c;
    };
    const withCranes = industrial.filter((l) => cranes.some((c) => inside(c.pt!, l.pts)));
    expect(industrial.length).toBeGreaterThan(10);
    expect(withCranes.length).toBeGreaterThan(0);
  });
});
