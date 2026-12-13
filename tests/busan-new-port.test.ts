import { resolvePalette } from "../src/renderer/palette";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DioramaCamera } from "../src/core/camera";
import { LocalProjection } from "../src/core/projection";
import { HarborMapLayer, YARD_BAY_ZOOM } from "../src/renderer/map-layer";
import { ShoreIndex, deckhouseUnderCrane, solveShipPoses, superstructureZones, type ShipInput } from "../src/renderer/berth-solver";
import { getSceneManifest } from "../src/scenes/registry";
import type { OsmMapData } from "../src/types/diorama";

const ROOT = path.resolve(process.cwd());
const scene = getSceneManifest("busan-new-port");
const map = JSON.parse(
  fs.readFileSync(path.join(ROOT, "public", "scenes", "busan-new-port", "data", "map-osm.json"), "utf8")
) as OsmMapData;

type LL = [number, number];

function inside([x, y]: LL, ring: readonly LL[]): boolean {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

function edgeDistanceM(p: LL, rings: readonly (readonly LL[])[]): number {
  const kx = 111320 * Math.cos((p[1] * Math.PI) / 180);
  const ky = 110574;
  let best = Infinity;
  for (const r of rings) {
    for (let i = 0; i < r.length; i++) {
      const a = r[i];
      const b = r[(i + 1) % r.length];
      const ax = (a[0] - p[0]) * kx;
      const ay = (a[1] - p[1]) * ky;
      const dx = (b[0] - a[0]) * kx;
      const dy = (b[1] - a[1]) * ky;
      const den = dx * dx + dy * dy;
      const t = den === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / den));
      best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
    }
  }
  return best;
}

const landRings = map.layers.landPolygons.map((p) => p.pts as LL[]);
const waterRings = (map.layers.waterPolygons ?? []).map((p) => p.pts as LL[]);
const isLand = (p: LL): boolean => landRings.some((r) => inside(p, r)) && !waterRings.some((r) => inside(p, r));

describe("Busan New Port overview", () => {
  it("opens close enough to draw the yard blocks and the quay cranes", () => {
    const projection = new LocalProjection(scene.bbox);
    const camera = new DioramaCamera(projection.worldBounds);
    camera.setViewport(1600, 1000);
    camera.setView(scene.view!);
    const c = projection.lonLatToWorld(scene.defaultCenter.lon, scene.defaultCenter.lat);
    camera.fitDefault(c.x, c.y, 0.88, scene.defaultZoomScale ?? 1.12);
    // map-layer draws merged yard blocks and quay cranes above 0.1, buildings above 0.11.
    expect(camera.zoom).toBeGreaterThan(0.11);
    expect(camera.zoom).toBeLessThan(YARD_BAY_ZOOM);
    // The whole port still fits: DGT quay in the west, HPNT in the east, Gadeokdo to the south.
    for (const [lon, lat] of [[128.7747, 35.072], [128.8345, 35.07], [128.83, 35.03]] as LL[]) {
      const w = projection.lonLatToWorld(lon, lat);
      const s = camera.worldToScreen(w.x, w.y);
      expect(s.sx).toBeGreaterThan(0);
      expect(s.sx).toBeLessThan(1600);
      expect(s.sy).toBeGreaterThan(0);
      expect(s.sy).toBeLessThan(1000);
    }
  });
});

describe("Busan New Port land", () => {
  it("draws the reclamation west of DGT as land (OSM landuse=construction, imagery 80-88% filled)", () => {
    const ids = map.layers.landPolygons.map((p) => (p as { osm?: string }).osm);
    expect(ids).toContain("w1184916604");
    expect(ids).toContain("w1184916605");
    expect(isLand([128.749, 35.077])).toBe(true);
    expect(isLand([128.759, 35.069])).toBe(true);
  });

  it("preserves mapped navaids without inventing rotating beam sectors", () => {
    const layer = new HarborMapLayer(map, new LocalProjection(scene.bbox), scene);
    expect(layer.seamarks).toHaveLength(map.layers.seamarks.length);
    expect(layer.seamarks.some((mark) => mark.kind === "light_minor" && mark.color === "red")).toBe(true);
    expect(layer.beamLights).toEqual([]);
    const fixed = layer.seamarks.filter((mark) => mark.fixedLight);
    expect(fixed).toHaveLength(5);
    expect(fixed.every((mark) => /^light_(major|minor)$/.test(mark.kind))).toBe(true);
    expect(fixed.some((mark) => !layer.isWater(mark.x, mark.y))).toBe(true);
  });

  it("keeps no sea mark deep inside the land", () => {
    const rings = [...landRings, ...waterRings];
    for (const sm of map.layers.seamarks ?? []) {
      const p = sm.pt as LL;
      if (isLand(p)) expect(edgeDistanceM(p, rings)).toBeLessThan(150);
    }
  });

  it("carries the back-land apartments and industrial estate, none inside a container terminal", () => {
    const b = map.layers.buildings;
    expect(b.length).toBeGreaterThanOrEqual(400);
    expect(b.filter((x) => x.kind === "apartments").length).toBeGreaterThanOrEqual(150);
    const terminals = map.layers.landuse.filter((l) => l.kind === "harbour").map((l) => l.pts as LL[]);
    const added = b.filter((x) => String((x as { osm?: string }).osm ?? "").startsWith("w"));
    expect(added.length).toBeGreaterThan(300);
    for (const x of added) {
      const ring = x.pts as LL[];
      const n = ring.length - 1;
      const c: LL = [ring.slice(0, n).reduce((s, p) => s + p[0], 0) / n, ring.slice(0, n).reduce((s, p) => s + p[1], 0) / n];
      expect(terminals.some((t) => inside(c, t))).toBe(false);
    }
  });
});

describe("Berthed ships and quay cranes", () => {
  // A straight quay along y = 1000 (land to the north), open water south of it.
  const shore = new ShoreIndex({ land: [[[0, 0], [2000, 0], [2000, 1000], [0, 1000]]], water: [], solid: [], lines: [] });
  const ship: ShipInput = { id: "a", x: 1000, y: 1030, heading: 90, length: 300, beam: 48, sog: 0, navStatus: 5 };

  it("slides a laden ship so no crane stands over its deckhouse", () => {
    const plain = solveShipPoses(shore, [ship]).get("a")!;
    expect(plain.how).toBe("berthed");
    const r = (plain.heading * Math.PI) / 180;
    const ux = Math.sin(r);
    const uy = -Math.cos(r);
    // One crane right over the bridge of the pose the solver picks without cranes, one over the funnel.
    const at = (f: number): [number, number] => [plain.x + ux * f * 150, 995];
    const cranes = [at(0.42), at(-0.62)];
    expect(deckhouseUnderCrane(plain.x, plain.y, ux, uy, 150, [cranes[0]])).toBe(true);
    expect(deckhouseUnderCrane(plain.x, plain.y, ux, uy, 150, [cranes[1]])).toBe(true);
    const withCranes = solveShipPoses(shore, [ship], { cranes }).get("a")!;
    expect(withCranes.how).toBe("berthed");
    expect(deckhouseUnderCrane(withCranes.x, withCranes.y, ux, uy, 150, cranes)).toBe(false);
    expect(Math.hypot(withCranes.x - plain.x, withCranes.y - plain.y)).toBeLessThanOrEqual(90);
  });

  it("uses the superstructure of the baked models: forward bridge and aft funnel on large container ships", () => {
    expect(superstructureZones(300)).toEqual([
      [0.37, 0.47],
      [-0.68, -0.57],
    ]);
    expect(superstructureZones(150)).toEqual([[-0.86, -0.52]]);
  });

  it("leaves small craft where they are", () => {
    const tug: ShipInput = { ...ship, id: "t", length: 30, beam: 10 };
    const a = solveShipPoses(shore, [tug]).get("t")!;
    const b = solveShipPoses(shore, [tug], { cranes: [[1000, 995]] }).get("t")!;
    expect(b).toEqual(a);
  });
});

describe("Busan New Port zones", () => {
  it("names the west automated terminal at DGT, not at PNIT", async () => {
    const { classifyHarborZone } = await import("../src/scenes/registry");
    expect(classifyHarborZone(128.7745, 35.0765, scene)).toBe("zoneNewWestTerminal");
    expect(classifyHarborZone(128.790, 35.0775, scene)).toBe("zoneNewNorthTerminal");
  });
});

it("keeps the mapped BNCT gate roof as a dry, open canopy", () => {
  const projection = new LocalProjection(scene.bbox);
  const layer = new HarborMapLayer(map, projection, scene);
  const roofs = layer.buildingPrisms.filter((p) => p.openCanopy);
  expect(roofs).toHaveLength(1);
  const roof = roofs[0];
  expect(roof.ring).toHaveLength(4);
  expect(roof.ring.every(([x, y]) => !layer.isWater(x, y))).toBe(true);
  expect(projection.worldToLonLat(roof.cx, roof.cy).lon).toBeCloseTo(128.81677, 4);
});

it("connects the BNCT gate apron to the yard without crossing the railway", () => {
  const projection = new LocalProjection(scene.bbox);
  const layer = new HarborMapLayer(map, projection, scene);
  const ll = ([x, y]: LL): LL => {
    const { lon, lat } = projection.worldToLonLat(x, y);
    return [lon, lat];
  };
  const apron = layer.bnctGateApron.map(ll);
  const railSegments = map.layers.railways.flatMap((r) =>
    r.pts.slice(1).map((q, k) => [r.pts[k], q]));
  const roof = layer.buildingPrisms.find((p) => p.openCanopy)!;
  expect(inside(ll([roof.cx, roof.cy]), apron)).toBe(true);
  const yards = map.layers.landuse.filter((p) => p.kind === "harbour");
  // The eastern half of the north edge must join the mapped yard along its length,
  // not merely cross it at one vertex and leave a wedge in the rendered pavement.
  const [aJoin, bJoin] = apron.slice(1, 3);
  for (const t of [0, 0.25, 0.5, 0.75, 1]) {
    const pt: LL = [aJoin[0] + (bJoin[0] - aJoin[0]) * t, aJoin[1] + (bJoin[1] - aJoin[1]) * t];
    expect(yards.some((y) => inside(pt, y.pts))).toBe(true);
  }
  for (let i = 0; i < apron.length; i++) {
    const a = apron[i], b = apron[(i + 1) % apron.length];
    for (let j = 0; j <= 20; j++) {
      const t = j / 20;
      const p: LL = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const { x, y } = projection.lonLatToWorld(...p);
      expect(layer.isWater(x, y)).toBe(false);
      // Preserve clearance from the southern rail corridor; check open segments.
      expect(edgeDistanceM(p, railSegments)).toBeGreaterThan(8);
    }
  }
});


it("draws the dry Gadeokhaean-ro bank segment continuously beside the canal", () => {
  const projection = new LocalProjection(scene.bbox);
  const layer = new HarborMapLayer(map, projection, scene);
  const camera = new DioramaCamera(projection.worldBounds, { initialZoom: 1.5 });
  camera.setViewport(1680, 2056);
  camera.setView(scene.view!);
  const palette = resolvePalette({ night: 0, dusk: 0 });
  const paths: LL[][] = [];
  let line: LL[] = [];
  const stub = {
    strokeStyle: "",
    beginPath: () => { line = []; },
    moveTo: (x: number, y: number) => { line = [[x, y]]; },
    lineTo: (x: number, y: number) => { line.push([x, y]); },
    stroke: () => { if (stub.strokeStyle === palette.roadCasing) paths.push(line.slice()); },
    createLinearGradient: () => ({ addColorStop: () => {} }),
    createRadialGradient: () => ({ addColorStop: () => {} }),
  };
  const ctx = new Proxy(stub, { get: (t, k) => Reflect.get(t, k) ?? (() => {}) }) as unknown as CanvasRenderingContext2D;
  layer.drawStatic(ctx, camera, palette, { dx: 0, dy: 0, strength: 0 }, "ground");
  const west = projection.lonLatToWorld(128.81155, 35.06030);
  const east = projection.lonLatToWorld(128.81410, 35.06025);
  const hits = (run: LL[], x: number, y: number) => run.some(([a, b]) => Math.hypot(a-x, b-y) < 10);
  expect(paths.some((run) => hits(run, west.x, west.y) && hits(run, east.x, east.y))).toBe(true);
});
