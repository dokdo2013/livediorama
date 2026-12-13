import { bnctParking } from "../src/renderer/diorama/bnct-parking";
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { getSceneManifest, SCENE_LIST } from "../src/scenes/registry";
import { LocalProjection } from "../src/core/projection";
import { DioramaCamera } from "../src/core/camera";
import { HarborMapLayer, mastFaceLight, YARD_BAY_ZOOM } from "../src/renderer/map-layer";
import { resolvePalette } from "../src/renderer/palette";
import { pointInPolygon, type Pt } from "../src/renderer/diorama/geometry";
import { MARITIME_YARDS, yardPartRings } from "../src/scenes/maritime-yards";
import { YARD_RINGS } from "../src/scenes/yard-rings";
import type { LiveSceneId, OsmMapData, SceneManifest } from "../src/types/diorama";

/**
 * Generated container yards (src/scenes/maritime-yards.ts, src/renderer/diorama/yard-gen.ts):
 * on land only, off buildings and railways, deterministic, counted per scene, and cheap enough
 * to bake. See docs/fidelity/maritime-yards.md.
 */

const PORTS: LiveSceneId[] = [
  "busan-north-port",
  "busan-new-port",
  "singapore-strait",
  "rotterdam-port",
  "panama-canal",
  "port-of-los-angeles",
  "hamburg-port",
  "hong-kong-port",
];

/** Generated bays per scene (exact: the generator is deterministic). */
const EXPECTED_BAYS: Record<string, number> = {
  "busan-north-port": 946,
  // 85 imagery-read quay cranes keep their apron bands clear; BCT yard added. 2379 after the DGT
  // quay edge was straightened onto the imagery line (scripts/straighten_dgt_quay.py): the coastline
  // moved east of the OSM jog, so the dgt clip holds 2 more bays (241 -> 243). 2394 after the DGT
  // south apron part (dgt-south) was added from the z16 imagery read: 15 bays from 35.0703-35.0716,
  // then 24 at fill 0.85 after the operating capture showed the rows only half filling at 0.55.
  // 2374 after the DGT north apron part (dgt-north, 16 bays at fill 0.35) took lat 35.0799-35.0816
  // out of the dgt clip (243 -> 198 bays), matching the sparse rows the z16 imagery shows there.
  // BNCT south-asc pitch and bearing fitted to the aerial: 225 -> 193 bays.
  "busan-new-port": 2342,
  "singapore-strait": 3747,
  "rotterdam-port": 139,
  "panama-canal": 416,
  "port-of-los-angeles": 4373,
  "hamburg-port": 1920,
  "hong-kong-port": 1085,
};

const mapOf = (id: string): OsmMapData =>
  JSON.parse(fs.readFileSync(`public/scenes/${id}/data/map-osm.json`, "utf8")) as OsmMapData;

const layers = new Map<string, { layer: HarborMapLayer; scene: SceneManifest; ms: number }>();
function layerOf(id: LiveSceneId): { layer: HarborMapLayer; scene: SceneManifest; ms: number } {
  let hit = layers.get(id);
  if (!hit) {
    const scene = getSceneManifest(id);
    const map = mapOf(id);
    const t0 = performance.now();
    const layer = new HarborMapLayer(map, new LocalProjection(scene.bbox), scene);
    hit = { layer, scene, ms: performance.now() - t0 };
    layers.set(id, hit);
  }
  return hit;
}

const isLand = (layer: HarborMapLayer, x: number, y: number): boolean =>
  (layer as unknown as { isLand(x: number, y: number): boolean }).isLand(x, y);

function segmentsCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const o = (p: Pt, q: Pt, r: Pt) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b);
}

function ringsTouch(ring: Pt[], other: Pt[], closed: boolean): boolean {
  if (closed && other.length >= 3) {
    if (ring.some((p) => pointInPolygon(p[0], p[1], other))) return true;
  }
  if (other.some((p) => pointInPolygon(p[0], p[1], ring))) return true;
  const m = closed ? other.length : other.length - 1;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    for (let j = 0; j < m; j++) {
      if (segmentsCross(a, b, other[j], other[(j + 1) % other.length])) return true;
    }
  }
  return false;
}

/** Canvas stub that counts drawing calls. */
function countingCtx(): { ctx: CanvasRenderingContext2D; calls: () => number } {
  let n = 0;
  const target: Record<string | symbol, unknown> = {
    createRadialGradient: () => ({ addColorStop: () => undefined }),
    createLinearGradient: () => ({ addColorStop: () => undefined }),
  };
  const ctx = new Proxy(target, {
    get: (t, key) => {
      if (key in t) return t[key];
      return (..._args: unknown[]) => {
        if (key === "fill" || key === "stroke" || key === "fillRect") n++;
        return undefined;
      };
    },
    set: (t, key, value) => {
      t[key] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, calls: () => n };
}

function cameraFor(layer: HarborMapLayer, scene: SceneManifest, zoom: number, at?: { lon: number; lat: number }): DioramaCamera {
  const c = at ?? scene.defaultCenter;
  const p = layer.projection.lonLatToWorld(c.lon, c.lat);
  const camera = new DioramaCamera(layer.projection.worldBounds, { initialX: p.x, initialY: p.y, initialZoom: zoom });
  camera.setView(scene.view ?? { headingDeg: 0, tiltDeg: 45 });
  // The static cache bakes the viewport plus a 224 px margin on each side.
  camera.setViewport(1440 + 448, 900 + 448);
  return camera;
}

describe("container yard data", () => {
  it("only port scenes with container terminals have yards; Sydney and Yangshan have none here", () => {
    expect(Object.keys(MARITIME_YARDS).sort()).toEqual([...PORTS].sort());
    expect(MARITIME_YARDS["sydney-harbour"]).toBeUndefined();
    expect(MARITIME_YARDS["shanghai-yangshan"]).toBeUndefined();
  });

  it("replaces the hand-placed blocks: no scene but Yangshan keeps containerYards seeds", () => {
    for (const s of SCENE_LIST) {
      if (s.id === "shanghai-yangshan") continue;
      expect(s.containerYards, s.id).toEqual([]);
    }
  });

  it("every part names an OSM ring that exists, or an imagery box", () => {
    for (const [id, def] of Object.entries(MARITIME_YARDS)) {
      for (const part of def!.parts) {
        if (part.osm) expect(YARD_RINGS[part.osm], `${id}/${part.key}`).toBeDefined();
        else expect(part.clip, `${id}/${part.key}`).toBeDefined();
        expect(part.source.length).toBeGreaterThan(20);
        expect(yardPartRings(part).length).toBeGreaterThan(0);
      }
    }
  });
});

describe.each(PORTS)("%s yards", (id) => {
  it("generates every part, and only on land: no bay corner on the water", () => {
    const { layer } = layerOf(id);
    for (const st of layer.yardStats) expect(st.bays, `${id}/${st.key}`).toBeGreaterThan(0);
    let wet = 0;
    for (const p of layer.yardBayPrisms) {
      for (const q of [...p.ring, [p.cx, p.cy] as Pt]) if (!isLand(layer, q[0], q[1])) wet++;
    }
    expect(wet).toBe(0);
    for (const p of layer.yardBlockPrisms) {
      for (const q of p.ring) expect(isLand(layer, q[0], q[1])).toBe(true);
    }
  });

  it("keeps bays off buildings, railways and mapped roads", () => {
    const { layer } = layerOf(id);
    const bbox = (pts: Pt[]) => {
      let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
      for (const p of pts) {
        a = Math.min(a, p[0]); b = Math.min(b, p[1]); c = Math.max(c, p[0]); d = Math.max(d, p[1]);
      }
      return [a, b, c, d];
    };
    const obstacles = [
      ...layer.buildings.map((b) => ({ pts: b.pts as Pt[], closed: true, kind: "building" })),
      ...layer.railways.map((r) => ({ pts: r.pts as Pt[], closed: false, kind: "railway" })),
      ...layer.roads.map((r) => ({ pts: r.pts as Pt[], closed: false, kind: "road" })),
    ].map((o) => ({ ...o, bb: bbox(o.pts) }));
    const hits: string[] = [];
    for (const p of layer.yardBayPrisms) {
      const [a, b, c, d] = bbox(p.ring);
      for (const o of obstacles) {
        if (o.bb[2] < a || o.bb[0] > c || o.bb[3] < b || o.bb[1] > d) continue;
        if (ringsTouch(p.ring, o.pts, o.closed)) hits.push(`${o.kind} at ${p.cx.toFixed(0)},${p.cy.toFixed(0)}`);
      }
    }
    expect(hits.slice(0, 5)).toEqual([]);
  });

  it("is deterministic and matches the recorded bay count", () => {
    const { layer, scene } = layerOf(id);
    const again = new HarborMapLayer(mapOf(id), new LocalProjection(scene.bbox), scene);
    expect(again.yardBayPrisms.length).toBe(layer.yardBayPrisms.length);
    const sig = (l: HarborMapLayer) =>
      l.yardBayPrisms.reduce((s, p, i) => (s + p.cx * 0.37 + p.cy * 0.11 + p.h * (i % 7) + (p.color?.charCodeAt(3) ?? 0)) % 1e9, 0);
    expect(sig(again)).toBe(sig(layer));
    console.log(`${id}: ${layer.yardBayPrisms.length} bays, ${layer.yardBlockPrisms.length} blocks, ${layer.yardMasts.length} masts, ${layers.get(id)!.ms.toFixed(0)} ms load;`, layer.yardStats.map((s) => `${s.key}=${s.bays}/${s.ms.toFixed(0)}ms`).join(" "));
    if (EXPECTED_BAYS[id] !== undefined) expect(layer.yardBayPrisms.length).toBe(EXPECTED_BAYS[id]);
  });

  it("never stacks two bays on the same ground (parts, tiles and lanes do not overlap)", () => {
    const { layer } = layerOf(id);
    const cell = 60;
    const grid = new Map<string, number[]>();
    const bays = layer.yardBayPrisms;
    bays.forEach((p, i) => {
      const key = `${Math.floor(p.cx / cell)},${Math.floor(p.cy / cell)}`;
      (grid.get(key) ?? grid.set(key, []).get(key)!).push(i);
    });
    // Separating-axis test on the two rectangles, shrunk by 0.3 m so touching edges pass.
    const axes = (r: Pt[]) => [0, 1].map((k) => {
      const dx = r[k + 1][0] - r[k][0];
      const dy = r[k + 1][1] - r[k][1];
      const l = Math.hypot(dx, dy) || 1;
      return [-dy / l, dx / l] as Pt;
    });
    const overlap = (a: Pt[], b: Pt[]) => {
      for (const ax of [...axes(a), ...axes(b)]) {
        const pa = a.map((p) => p[0] * ax[0] + p[1] * ax[1]);
        const pb = b.map((p) => p[0] * ax[0] + p[1] * ax[1]);
        if (Math.max(...pa) - 0.3 <= Math.min(...pb) || Math.max(...pb) - 0.3 <= Math.min(...pa)) return false;
      }
      return true;
    };
    let hits = 0;
    bays.forEach((p, i) => {
      const cx = Math.floor(p.cx / cell);
      const cy = Math.floor(p.cy / cell);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (const j of grid.get(`${cx + dx},${cy + dy}`) ?? []) {
            if (j > i && overlap(p.ring, bays[j].ring)) hits++;
          }
        }
      }
    });
    expect(hits).toBe(0);
  });

  it("keeps the ground under every quay crane free (legs, backreach and the lane behind)", () => {
    const { layer } = layerOf(id);
    // STS footprint: 5 m on the water side of the base to 55 m inland (30.5 m gauge, 22 m
    // backreach), 28 m along the quay. Harbour cranes get the same box.
    const hits: string[] = [];
    for (const c of layer.cranes) {
      if (c.kind === "heritage") continue;
      const ix = -c.dx;
      const iy = -c.dy;
      const ax = -iy;
      const ay = ix;
      for (const p of layer.yardBayPrisms) {
        if (Math.hypot(p.cx - c.x, p.cy - c.y) > 90) continue;
        const inside = p.ring.some((q) => {
          const rx = q[0] - c.x;
          const ry = q[1] - c.y;
          const along = rx * ix + ry * iy;
          const side = rx * ax + ry * ay;
          return along > -5 && along < 55 && Math.abs(side) < 14;
        });
        if (inside) hits.push(`${c.x.toFixed(0)},${c.y.toFixed(0)}`);
      }
    }
    console.log(`${id}: bays under cranes ${hits.length}`);
    expect(hits.slice(0, 5)).toEqual([]);
  });

  it("stacks 1 to 5 tiers and mixes line colours", () => {
    const { layer } = layerOf(id);
    const tiers = new Set(layer.yardBayPrisms.map((p) => Math.round(p.h / 2.9)));
    for (const t of tiers) {
      expect(t).toBeGreaterThanOrEqual(1);
      expect(t).toBeLessThanOrEqual(6);
    }
    expect(tiers.size).toBeGreaterThanOrEqual(2);
    const colours = new Set(layer.yardBayPrisms.flatMap((p) => p.stripes?.colors ?? []));
    expect(colours.size).toBeGreaterThanOrEqual(8);
  });

  it("puts yard machines (RTG, ASC, straddle carriers) over the stacks, on land, never under a quay crane", () => {
    const { layer } = layerOf(id);
    const machines = layer.yardGantryPrisms;
    const stackerOnly = MARITIME_YARDS[id]!.parts.every((p) => p.layout === "stacker");
    if (stackerOnly) expect(machines.length).toBe(0);
    else expect(machines.length).toBeGreaterThan(layer.yardBlockPrisms.length * 0.3);
    for (const g of machines) {
      expect(isLand(layer, g.cx, g.cy)).toBe(true);
      expect(g.h).toBeGreaterThanOrEqual(14);
      expect(g.h).toBeLessThanOrEqual(26);
    }
    console.log(`${id}: ${machines.length} yard machines`);
  });

  it("puts a high-mast light along the yards", () => {
    const { layer } = layerOf(id);
    expect(layer.yardMasts.length).toBeGreaterThan(0);
    expect(layer.yardMasts.length).toBeLessThan(layer.yardBlockPrisms.length * 2 + 10);
  });
});

describe("yard places from the review", () => {
  const inBox = (id: LiveSceneId, box: [number, number, number, number]) => {
    const { layer } = layerOf(id);
    return layer.yardBayPrisms.filter((p) => {
      const ll = layer.projection.worldToLonLat(p.cx, p.cy);
      return ll.lon >= box[0] && ll.lon <= box[2] && ll.lat >= box[1] && ll.lat <= box[3];
    }).length;
  };

  it("leaves closed Waalhaven, Keppel and Tanjong Pagar empty", () => {
    expect(inBox("rotterdam-port", [4.430, 51.884, 4.465, 51.898])).toBe(0);
    // Keppel and Tanjong Pagar (berths returned, yards empty on the imagery) lie on the mainland
    // north of 1.2645; Brani island, which keeps its yard, ends at 1.2638.
    expect(inBox("singapore-strait", [103.8239, 1.2645, 103.8530, 1.2735])).toBe(0);
  });

  it("fills the terminals the review found empty", () => {
    expect(inBox("busan-north-port", [129.075, 35.1036, 129.0903, 35.109])).toBeGreaterThan(80); // Gamman
    expect(inBox("busan-north-port", [129.0905, 35.093, 129.101, 35.1095])).toBeGreaterThan(80); // Sinseondae
    expect(inBox("busan-new-port", [128.7826, 35.0777, 128.8345, 35.0831])).toBeGreaterThan(300); // North Container Terminal
    expect(inBox("singapore-strait", [103.750, 1.255, 103.795, 1.293])).toBeGreaterThan(500); // Pasir Panjang
    expect(inBox("hamburg-port", [9.9305, 53.497, 9.9362, 53.511])).toBeGreaterThan(100); // Altenwerder
    expect(inBox("hong-kong-port", [114.110, 22.315, 114.140, 22.345])).toBeGreaterThan(300); // Kwai Tsing
  });
});

it("places deterministic BNCT parked cars inside a dry footprint", () => {
  const { layer } = layerOf("busan-new-port");
  const lot = bnctParking(layer.projection);
  expect(lot).toEqual(bnctParking(layer.projection));
  // First surveyed vertex is (2095, 483⅓) in the source export.
  const nw = layer.projection.worldToLonLat(...lot.ring[0]);
  expect(nw.lon).toBeCloseTo(128.8197125, 7);
  expect(nw.lat).toBeCloseTo(35.06465625, 7);
  expect(lot.cars.length).toBeGreaterThan(20);
  expect(lot.cars.length).toBeLessThan(140);
  for (const [x, y] of lot.ring) expect(layer.isWater(x, y)).toBe(false);
  for (const car of lot.cars) for (const [x, y] of car.ring) {
    expect(pointInPolygon(x, y, lot.ring)).toBe(true);
    expect(layer.isWater(x, y)).toBe(false);
    expect(layer.buildingPrisms.some((b) => pointInPolygon(x, y, b.ring))).toBe(false);
  }
});

it("keeps harbor canopies but omits their cast shadows when the sun contribution is zero", () => {
  const { layer, scene } = layerOf("busan-new-port");
  const camera = cameraFor(layer, scene, 1.3, { lon: 128.83, lat: 35.03 });
  const palette = resolvePalette({ night: 0, dusk: 0 });
  const draw = (strength: number) => {
    const { ctx } = countingCtx();
    let shadows = 0;
    let crowns = 0;
    ctx.arc = () => { if (ctx.fillStyle === "rgba(32, 44, 60, 0.16)") shadows++; };
    ctx.ellipse = () => { crowns++; };
    layer.drawStatic(ctx, camera, palette, { dx: -0.4, dy: 0.5, strength }, "ground");
    return { shadows, crowns };
  };
  const sun = draw(1);
  const noSun = draw(0);
  expect(sun.shadows).toBeGreaterThan(0);
  expect(noSun.shadows).toBe(0);
  expect(noSun.crowns).toBe(sun.crowns);
  expect(sun.crowns).toBeGreaterThan(0);
});

it("lights only stack faces facing a nearby mast, without summing duplicate sources", () => {
  const ring: Pt[] = [[0, 0], [20, 0], [20, 20], [0, 20]];
  const close = mastFaceLight(ring, [[10, -10]])!;
  expect(close[0]).toBeGreaterThan(0);
  expect(close.slice(1)).toEqual([0, 0, 0]);
  expect(mastFaceLight(ring, [[10, -30]])![0]).toBeLessThan(close[0]);
  expect(mastFaceLight(ring, [[10, -64]])).toBeUndefined();
  expect(mastFaceLight(ring, [[10, -10], [10, -10]])).toEqual(close);
  expect(layerOf("busan-new-port").layer.yardBayPrisms.some((p) => p.mastFaceLight)).toBe(true);
  expect(layerOf("busan-north-port").layer.yardBayPrisms.some((p) => p.mastFaceLight)).toBe(false);
});

describe("yard bake cost", () => {
  const bake = (id: LiveSceneId, zoom: number, part: "ground" | "blocks", at?: { lon: number; lat: number }) => {
    const { layer, scene } = layerOf(id);
    const camera = cameraFor(layer, scene, zoom, at);
    const palette = resolvePalette({ night: 0.9, dusk: 0 });
    const { ctx, calls } = countingCtx();
    const t0 = performance.now();
    layer.drawStatic(ctx, camera, palette, { dx: 0.3, dy: 0.4, strength: 0.35 }, part);
    return { ms: performance.now() - t0, calls: calls() };
  };

  it("lights Busan New Port mast bases only on the ground bake, without the orange block wash", () => {
    const { layer, scene } = layerOf("busan-new-port");
    const camera = cameraFor(layer, scene, 0.8, { lon: 128.812, lat: 35.066 });
    const cast = { dx: 0.3, dy: 0.4, strength: 0.35 };
    const bakeStops = (part: "ground" | "blocks", night: number) => {
      const { ctx } = countingCtx();
      const stops: string[] = [];
      const gradient = () => ({ addColorStop: (_offset: number, color: string) => stops.push(color) });
      Object.assign(ctx, { createLinearGradient: gradient, createRadialGradient: gradient });
      layer.drawStatic(ctx, camera, resolvePalette({ night, dusk: 0 }), cast, part);
      return stops;
    };
    const nightGround = bakeStops("ground", 1);
    const nightBlocks = bakeStops("blocks", 1);
    expect(nightGround).toContain("rgba(255, 228, 180, 0.4)");
    expect(nightBlocks).not.toContain("rgba(255, 228, 180, 0.4)");
    expect(nightBlocks).not.toContain("rgba(235, 140, 56, 0.58)");
    expect(bakeStops("ground", 0)).not.toContain("rgba(255, 228, 180, 0.4)");
  });

  it("generates the biggest yards within the load budget", () => {
    for (const id of ["singapore-strait", "hong-kong-port", "busan-new-port", "port-of-los-angeles"] as LiveSceneId[]) {
      const { layer } = layerOf(id);
      const gen = layer.yardStats.reduce((s, p) => s + p.ms, 0);
      expect(gen, id).toBeLessThan(2500);
    }
  });

  it.each([
    ["singapore-strait", 0.25, undefined],
    ["singapore-strait", 0.8, { lon: 103.776, lat: 1.2715 }],
    ["hong-kong-port", 0.8, { lon: 114.124, lat: 22.332 }],
    ["busan-new-port", 0.8, { lon: 128.801, lat: 35.0802 }],
  ] as const)("%s bakes the block layer at zoom %s under the call and time cap", (id, zoom, at) => {
    const { layer } = layerOf(id);
    const blocks = bake(id, zoom, "blocks", at);
    const ground = bake(id, zoom, "ground", at);
    console.log(`bake ${id} z${zoom}: blocks ${blocks.calls} calls ${blocks.ms.toFixed(0)} ms, ground ${ground.calls} calls ${ground.ms.toFixed(0)} ms`);
    expect(zoom >= YARD_BAY_ZOOM || layer.yardBlockPrisms.length < 3000).toBe(true);
    expect(blocks.calls).toBeLessThan(60_000);
    expect(blocks.ms).toBeLessThan(1500);
    expect(ground.ms).toBeLessThan(1500);
  });

  it("Yangshan keeps its own seeds and its bake stays under the cap", () => {
    const { layer } = layerOf("shanghai-yangshan");
    expect(layer.yardBayPrisms.length).toBe(0);
    const r = bake("shanghai-yangshan", 0.8, "blocks", { lon: 122.025, lat: 30.655 });
    console.log(`bake shanghai-yangshan z0.8: ${r.calls} calls ${r.ms.toFixed(0)} ms`);
    expect(r.calls).toBeLessThan(60_000);
    expect(r.ms).toBeLessThan(1500);
  });
});
