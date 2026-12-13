import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { VesselStore } from "../src/core/entities";
import type { TimeEngine } from "../src/core/time-engine";
import { HarborMapLayer } from "../src/renderer/map-layer";
import { DioramaCamera, HOUSE_VIEW } from "../src/core/camera";
import {
  MIN_SHIP_PX,
  SHIP_GAP,
  drawScaleLimits,
  isStopped,
  MAX_FAR_NUDGE,
  ShoreIndex,
  hullObb,
  obbsOverlap,
  segmentHitsObb,
  solveShipPoses,
  type Obb,
  type ShipInput,
} from "../src/renderer/berth-solver";
import { pointInPolygon } from "../src/renderer/diorama/geometry";
import { CRANE_SPECS } from "../src/renderer/crane-plan";
import { getEffectiveDimensions } from "../src/renderer/vessel-sprites";
import { getSceneManifest } from "../src/scenes/registry";
import { normalizeGeoJsonVessels } from "../src/adapters/openwaters-ais";
import type { OsmMapData, SceneId, VesselRecord } from "../src/types/diorama";
import { berthCallToVessel, normalizeVesselName } from "../src/adapters/berth-schedule";
// @ts-ignore -- Pages Function, plain JS
import * as north from "../functions/api/_berths_north.js";
// @ts-ignore -- Pages Function, plain JS
import { selectActiveSlots } from "../functions/api/berths.js";

/**
 * Ships against the drawn shoreline, on every port scene's bundled AIS sample. The land check
 * here is written independently of the solver: it walks the raw layers in drawStatic's paint
 * order (land, water cut-outs with island holes, closed piers/breakwaters on top, open ones as
 * 10 m / 18 m strokes) and samples points inside each hull.
 */

const ROOT = path.resolve(process.cwd());
const PORTS = [
  "busan-north-port",
  "busan-new-port",
  "rotterdam-port",
  "singapore-strait",
  "port-of-los-angeles",
  "panama-canal",
  "hamburg-port",
  "sydney-harbour",
  "hong-kong-port",
  "shanghai-yangshan",
] as const;

type Port = (typeof PORTS)[number];

interface Scene {
  layer: HarborMapLayer;
  vessels: VesselRecord[];
  projection: LocalProjection;
}

function load(id: Port): Scene {
  const scene = getSceneManifest(id as SceneId);
  const dir = path.join(ROOT, "public", "scenes", id, "data");
  const map = JSON.parse(fs.readFileSync(path.join(dir, "map-osm.json"), "utf8")) as OsmMapData;
  const projection = new LocalProjection(scene.bbox);
  const replay = JSON.parse(fs.readFileSync(path.join(dir, "sample-replay.json"), "utf8")) as { vessels: VesselRecord[] };
  return { layer: new HarborMapLayer(map, projection, scene), vessels: replay.vessels, projection };
}

const scenes = new Map<Port, Scene>();
const sceneOf = (id: Port): Scene => {
  let s = scenes.get(id);
  if (!s) scenes.set(id, (s = load(id)));
  return s;
};

function shipsAt(s: Scene, progress: number): ShipInput[] {
  const store = new VesselStore(s.projection);
  store.setReplayDataset(s.vessels);
  const engine = { mode: "replay", replayProgress: progress } as unknown as TimeEngine;
  return store.update(0, engine).map((v) => {
    const d = getEffectiveDimensions(v);
    return { id: v.id, x: v.x, y: v.y, heading: v.heading, length: d.length, beam: d.beam, sog: v.sog, navStatus: v.navStatus };
  });
}

/** Independent drawn-surface oracle (no spatial index). */
function drawnLand(layer: HarborMapLayer): (x: number, y: number) => boolean {
  const solid = [
    ...[...layer.piers, ...layer.breakwaters].filter((p) => p.closed && p.pts.length >= 3).map((p) => p.pts),
    ...layer.stackPrisms.map((p) => p.ring),
    ...layer.buildingPrisms.map((p) => p.ring),
  ];
  return (x, y) => {
    if (solid.some((p) => pointInPolygon(x, y, p))) return true;
    for (const w of layer.waterPolygons) {
      if (pointInPolygon(x, y, w.pts) && !(w.holes ?? []).some((h) => pointInPolygon(x, y, h))) return false;
    }
    return layer.landPolygons.some((p) => pointInPolygon(x, y, p.pts));
  };
}

function hullOnLand(layer: HarborMapLayer, land: (x: number, y: number) => boolean, o: Obb): string | null {
  const vx = -o.uy;
  const vy = o.ux;
  const nl = Math.max(3, Math.ceil((2 * o.hl) / 3));
  const nb = Math.max(3, Math.ceil((2 * o.hb) / 3));
  for (let i = 0; i <= nl; i++) {
    for (let j = 0; j <= nb; j++) {
      const a = -o.hl + (2 * o.hl * i) / nl;
      const b = -o.hb + (2 * o.hb * j) / nb;
      const x = o.cx + o.ux * a + vx * b;
      const y = o.cy + o.uy * a + vy * b;
      if (land(x, y)) return `land at ${x.toFixed(0)},${y.toFixed(0)}`;
    }
  }
  const lines = [
    ...layer.piers.filter((p) => !p.closed).map((p) => ({ pts: p.pts, half: 5 })),
    ...layer.breakwaters.filter((p) => !p.closed).map((p) => ({ pts: p.pts, half: 9 })),
  ];
  for (const l of lines) {
    for (let i = 0; i + 1 < l.pts.length; i++) {
      const [a, b] = [l.pts[i], l.pts[i + 1]];
      if (segmentHitsObb(a[0], a[1], b[0], b[1], o, l.half)) return "pier/breakwater stroke";
    }
  }
  return null;
}

describe("vessel berths on the drawn shoreline", () => {
  for (const id of PORTS) {
    it(`${id}: stopped hulls clear of land and of each other`, () => {
      const s = sceneOf(id);
      const land = drawnLand(s.layer);
      for (const progress of [0, 0.5]) {
        const ships = shipsAt(s, progress);
        const poses = solveShipPoses(s.layer.shoreIndex, ships);
        const placed: Array<{ id: string; o: Obb }> = [];
        const bad: string[] = [];
        for (const ship of ships) {
          const p = poses.get(ship.id)!;
          const o = hullObb(p.x, p.y, p.heading, ship.length, p.beam ?? ship.beam);
          if (!isStopped(ship)) continue;
          // A stopped ship whose AIS position is far inland may have nowhere to go within the
          // nudge limit; the solver must then say so rather than leave it half on land.
          const hit = hullOnLand(s.layer, land, o);
          if (hit) bad.push(`${ship.id} (${p.how}): ${hit}`);
          for (const q of placed) if (obbsOverlap(o, q.o)) bad.push(`${ship.id} overlaps ${q.id}`);
          placed.push({ id: ship.id, o });
        }
        expect(bad, `${id} @${progress}`).toEqual([]);
      }
    }, 60_000);
  }

  const LIVE = [
    ["busan-north-port", ""],
    ["busan-new-port", ""],
    ["port-of-los-angeles", ""],
    ["port-of-los-angeles", "-2"],
    ["panama-canal", ""],
    ["panama-canal", "-2"],
    ["rotterdam-port", ""],
    ["rotterdam-port", "-2"],
    ["hamburg-port", ""],
    ["busan-north-port", "-3"],
    ["port-of-los-angeles", "-3"],
    ["panama-canal", "-3"],
    ["rotterdam-port", "-3"],
    ["hamburg-port", "-3"],
    ["hamburg-port", "-4"],
  ] as const;
  for (const [id, snap] of LIVE) {
    it(`${id}${snap}: recorded live AIS, every hull clear of land and of each other`, () => {
      const s = sceneOf(id);
      const land = drawnLand(s.layer);
      const raw = JSON.parse(fs.readFileSync(path.join(ROOT, "tests/fixtures/live-ais", `${id}${snap}.json`), "utf8"));
      const ships: ShipInput[] = normalizeGeoJsonVessels(raw).map((v) => {
        const p = s.projection.lonLatToWorld(v.lon, v.lat);
        const d = getEffectiveDimensions(v);
        return { id: v.id, x: p.x, y: p.y, heading: v.heading ?? v.cog ?? 0, length: d.length, beam: d.beam, sog: v.sog ?? 0, navStatus: v.navStatus };
      });
      const poses = solveShipPoses(s.layer.shoreIndex, ships);
      const placed: Array<{ id: string; o: Obb }> = [];
      const bad: string[] = [];
      for (const ship of ships) {
        // Moving ships too: real AIS positions must all end clear of land and of each other.
        const p = poses.get(ship.id)!;
        const o = hullObb(p.x, p.y, p.heading, ship.length, p.beam ?? ship.beam);
        const hit = hullOnLand(s.layer, land, o);
        if (hit) bad.push(`${ship.id} (${p.how}): ${hit}`);
        for (const q of placed) if (obbsOverlap(o, q.o)) bad.push(`${ship.id} overlaps ${q.id}`);
        placed.push({ id: ship.id, o });
      }
      expect(bad).toEqual([]);
    }, 60_000);
  }

  /** Zoom of the house view on a 1600 x 1000 canvas (as the app frames the scene). */
  const houseZoom = (id: Port, proj: LocalProjection): number => {
    const scene = getSceneManifest(id as SceneId);
    const cam = new DioramaCamera(proj.worldBounds);
    cam.setView(scene.view ?? HOUSE_VIEW);
    cam.setViewport(1600, 1000);
    const c = proj.lonLatToWorld(scene.defaultCenter.lon, scene.defaultCenter.lat);
    cam.fitDefault(c.x, c.y, 0.88, scene.defaultZoomScale ?? 1.12);
    return cam.zoom;
  };

  /** Hulls as drawn at `zoom`: small craft enlarged to the readable minimum, capped by `limit`. */
  const drawnHulls = (
    ships: readonly ShipInput[],
    poses: Map<string, { x: number; y: number; heading: number; beam?: number }>,
    zoom: number,
    limit: Map<string, number> | null
  ): Array<{ id: string; o: Obb }> =>
    ships.map((sh) => {
      const p = poses.get(sh.id)!;
      const want = Math.max(1, MIN_SHIP_PX / (sh.length * zoom));
      const k = limit ? Math.min(want, Math.max(1, limit.get(sh.id) ?? 1)) : want;
      return { id: sh.id, o: hullObb(p.x, p.y, p.heading, sh.length * k, (p.beam ?? sh.beam) * k) };
    });

  for (const [id, snap] of LIVE) {
    it(`${id}${snap}: small craft drawn at the house view stay off the quay and off each other`, () => {
      const s = sceneOf(id);
      const land = drawnLand(s.layer);
      const raw = JSON.parse(fs.readFileSync(path.join(ROOT, "tests/fixtures/live-ais", `${id}${snap}.json`), "utf8"));
      const ships: ShipInput[] = normalizeGeoJsonVessels(raw).map((v) => {
        const p = s.projection.lonLatToWorld(v.lon, v.lat);
        const d = getEffectiveDimensions(v);
        return { id: v.id, x: p.x, y: p.y, heading: v.heading ?? v.cog ?? 0, length: d.length, beam: d.beam, sog: v.sog ?? 0, navStatus: v.navStatus };
      });
      const poses = solveShipPoses(s.layer.shoreIndex, ships);
      const bad: string[] = [];
      for (const zoom of [houseZoom(id, s.projection)]) {
        const placed = ships.map((sh) => {
          const p = poses.get(sh.id)!;
          return { id: sh.id, x: p.x, y: p.y, heading: p.heading, length: sh.length, beam: p.beam ?? sh.beam };
        });
        const t0 = performance.now();
        const limit = drawScaleLimits(s.layer.shoreIndex, placed, MIN_SHIP_PX / zoom);
        // Recomputed in the frame loop when the poses or the zoom step change: keep it cheap.
        expect(performance.now() - t0, `${id} drawScaleLimits ms`).toBeLessThan(250);
        for (const [, k] of limit) expect(k).toBeGreaterThanOrEqual(1);
        const hulls = drawnHulls(ships, poses, zoom, limit);
        // True-size hulls are covered by the live-AIS test above; here only the enlarged ones,
        // against the drawn land and every other drawn hull.
        hulls.forEach((h, i) => {
          const grownHull = h.o.hl > ships[i].length / 2 + 1e-6;
          if (grownHull) {
            const hit = hullOnLand(s.layer, land, h.o);
            if (hit) bad.push(`z${zoom.toFixed(3)} ${h.id}: ${hit}`);
          }
          for (let j = 0; j < i; j++) {
            if (!grownHull && hulls[j].o.hl <= ships[j].length / 2 + 1e-6) continue;
            // Enlarged hulls keep the same clear water as true hulls (SHIP_GAP).
            if (obbsOverlap(h.o, hulls[j].o, SHIP_GAP / 2 - 0.5)) bad.push(`z${zoom.toFixed(3)} ${h.id} within ${SHIP_GAP} m of ${hulls[j].id}`);
          }
        });
      }
      expect(bad).toEqual([]);
    }, 60_000);
  }

  it("hamburg-port-4: without the limit the readable minimum piles small craft onto each other and the quay", () => {
    // The 2026-12-07 review saw this at Landungsbrücken and the HafenCity pontoons.
    const s = sceneOf("hamburg-port");
    const land = drawnLand(s.layer);
    const raw = JSON.parse(fs.readFileSync(path.join(ROOT, "tests/fixtures/live-ais/hamburg-port-4.json"), "utf8"));
    const ships: ShipInput[] = normalizeGeoJsonVessels(raw).map((v) => {
      const p = s.projection.lonLatToWorld(v.lon, v.lat);
      const d = getEffectiveDimensions(v);
      return { id: v.id, x: p.x, y: p.y, heading: v.heading ?? v.cog ?? 0, length: d.length, beam: d.beam, sog: v.sog ?? 0, navStatus: v.navStatus };
    });
    const poses = solveShipPoses(s.layer.shoreIndex, ships);
    const hulls = drawnHulls(ships, poses, houseZoom("hamburg-port", s.projection), null);
    let overlaps = 0;
    let onLand = 0;
    hulls.forEach((h, i) => {
      if (hullOnLand(s.layer, land, h.o)) onLand++;
      for (let j = 0; j < i; j++) if (obbsOverlap(h.o, hulls[j].o)) overlaps++;
    });
    expect(overlaps + onLand).toBeGreaterThan(10);
  }, 30_000);

  it("moving hulls end clear of land wherever clear water is within reach", () => {
    for (const id of PORTS) {
      const s = sceneOf(id);
      const land = drawnLand(s.layer);
      const ships = shipsAt(s, 0.37).filter((v) => !isStopped(v));
      const poses = solveShipPoses(s.layer.shoreIndex, ships);
      for (const ship of ships) {
        const p = poses.get(ship.id)!;
        // AIS is respected: a moving ship never moves further than needed to clear land.
        expect(Math.hypot(p.x - ship.x, p.y - ship.y)).toBeLessThanOrEqual(MAX_FAR_NUDGE + ship.length);
        if (p.how !== "kept" || !hullOnLand(s.layer, land, hullObb(ship.x, ship.y, ship.heading, ship.length, ship.beam))) {
          expect(hullOnLand(s.layer, land, hullObb(p.x, p.y, p.heading, ship.length, p.beam ?? ship.beam)), `${id} ${ship.id}`).toBeNull();
        }
      }
    }
  });

  it("moving hulls stay off land and apart along the whole replay", () => {
    for (const id of PORTS) {
      const s = sceneOf(id);
      const land = drawnLand(s.layer);
      const bad: string[] = [];
      for (let k = 0; k <= 20; k++) {
        const ships = shipsAt(s, k / 20);
        const poses = solveShipPoses(s.layer.shoreIndex, ships);
        const hulls = ships.map((sh) => {
          const p = poses.get(sh.id)!;
          return { id: sh.id, moving: !isStopped(sh), o: hullObb(p.x, p.y, p.heading, sh.length, p.beam ?? sh.beam) };
        });
        for (const h of hulls) {
          if (!h.moving) continue;
          const hit = hullOnLand(s.layer, land, h.o);
          if (hit) bad.push(`${id}@${k / 20} ${h.id}: ${hit}`);
          for (const q of hulls) if (q.id !== h.id && obbsOverlap(h.o, q.o)) bad.push(`${id}@${k / 20} ${h.id} overlaps ${q.id}`);
        }
      }
      expect(bad).toEqual([]);
    }
  }, 60_000);

  it("stopped ships berth parallel to the nearest quay", () => {
    const s = sceneOf("busan-north-port");
    const ships = shipsAt(s, 0);
    const poses = solveShipPoses(s.layer.shoreIndex, ships);
    const lautoka = ships.find((v) => s.vessels.find((r) => r.id === v.id)?.name === "LAUTOKA CHIEF");
    expect(lautoka).toBeDefined();
    expect(poses.get(lautoka!.id)!.how).toBe("berthed");
  });

  it("is deterministic and independent of input order", () => {
    for (const id of ["busan-north-port", "rotterdam-port", "hamburg-port"] as const) {
      const s = sceneOf(id);
      const ships = shipsAt(s, 0);
      const a = solveShipPoses(s.layer.shoreIndex, ships);
      const b = solveShipPoses(s.layer.shoreIndex, [...ships].reverse());
      const fresh = new ShoreIndex({
        land: s.layer.landPolygons.map((p) => p.pts),
        water: s.layer.waterPolygons.map((p) => ({ pts: p.pts, holes: p.holes })),
        solid: [
          ...[...s.layer.piers, ...s.layer.breakwaters].filter((p) => p.closed && p.pts.length >= 3).map((p) => p.pts),
          ...s.layer.stackPrisms.map((p) => p.ring),
          ...s.layer.buildingPrisms.map((p) => p.ring),
        ],
        lines: [
          ...s.layer.piers.filter((p) => !(p.closed && p.pts.length >= 3)).map((p) => ({ pts: p.pts, halfWidth: 5 })),
          ...s.layer.breakwaters.filter((p) => !(p.closed && p.pts.length >= 3)).map((p) => ({ pts: p.pts, halfWidth: 9 })),
        ],
      });
      const c = solveShipPoses(fresh, ships);
      for (const ship of ships) {
        expect(b.get(ship.id)).toEqual(a.get(ship.id));
        expect(c.get(ship.id)).toEqual(a.get(ship.id));
      }
    }
  });

  it("the shore index agrees with the drawn surface", () => {
    for (const id of ["busan-north-port", "rotterdam-port", "port-of-los-angeles", "panama-canal"] as const) {
      const s = sceneOf(id);
      const land = drawnLand(s.layer);
      const b = s.projection;
      void b;
      let seed = 12345;
      const rnd = (): number => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32);
      const xs = s.layer.landPolygons.flatMap((p) => p.pts.map((q) => q[0])).concat(s.layer.waterPolygons.flatMap((p) => p.pts.map((q) => q[0])));
      const ys = s.layer.landPolygons.flatMap((p) => p.pts.map((q) => q[1])).concat(s.layer.waterPolygons.flatMap((p) => p.pts.map((q) => q[1])));
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      for (let i = 0; i < 4000; i++) {
        const x = x0 + (x1 - x0) * rnd();
        const y = y0 + (y1 - y0) * rnd();
        expect(s.layer.shoreIndex.isLand(x, y), `${id} ${x},${y}`).toBe(land(x, y));
      }
    }
  });
  it("busan-north-port: official BPT / Hutchison berth calls with live AIS, clear of land, apart and along the quay", () => {
    const s = sceneOf("busan-north-port");
    const land = drawnLand(s.layer);
    const f = (n: string) => fs.readFileSync(path.join(ROOT, "tests/fixtures/berths-north", n), "utf8");
    const calls = selectActiveSlots(
      [...north.parseBptSchedule(f("bpt-list.html"), north.parseBptBitts(f("bpt-plan.html"))), ...north.parseHbctSchedule(f("hbct.html"))],
      Date.parse("2026-12-07T09:30:00+09:00")
    );
    expect(calls.length).toBeGreaterThanOrEqual(8);
    // As in VesselStore.update: a scheduled ship that AIS already shows is not drawn twice.
    const ais = normalizeGeoJsonVessels(JSON.parse(fs.readFileSync(path.join(ROOT, "tests/fixtures/live-ais/busan-north-port-3.json"), "utf8")));
    const aisNames = new Set(ais.map((v) => normalizeVesselName(v.name)));
    const vessels = [...ais, ...calls.map(berthCallToVessel).filter((v: VesselRecord) => !aisNames.has(normalizeVesselName(v.name)))];
    const ships: ShipInput[] = vessels.map((v) => {
      const p = s.projection.lonLatToWorld(v.lon, v.lat);
      const d = getEffectiveDimensions(v);
      return { id: v.id, x: p.x, y: p.y, heading: v.heading ?? v.cog ?? 0, length: d.length, beam: d.beam, sog: v.sog ?? 0, navStatus: v.navStatus };
    });
    const poses = solveShipPoses(s.layer.shoreIndex, ships);
    const hulls = ships.map((sh) => {
      const p = poses.get(sh.id)!;
      return { sh, p, o: hullObb(p.x, p.y, p.heading, sh.length, p.beam ?? sh.beam) };
    });
    const bad: string[] = [];
    for (const h of hulls) {
      const hit = hullOnLand(s.layer, land, h.o);
      if (hit) bad.push(`${h.sh.id}: ${hit}`);
    }
    for (let i = 0; i < hulls.length; i++) for (let j = i + 1; j < hulls.length; j++) if (obbsOverlap(hulls[i].o, hulls[j].o)) bad.push(`${hulls[i].sh.id} overlaps ${hulls[j].sh.id}`);
    expect(bad).toEqual([]);
    // Scheduled ships are berthed alongside a quay wall (not left where the fallback put them).
    const scheduled = hulls.filter((h) => h.sh.id.startsWith("berth-"));
    expect(scheduled.length).toBeGreaterThan(0);
    for (const h of scheduled) expect(h.p.how, h.sh.id).toBe("berthed");
  });

  it("busan-north-port: no quay-crane leg stands inside a berthed hull, and every crane stands on land", () => {
    // Regression guard for the review items "ship on the pier" and "hull passes through crane legs".
    const s = sceneOf("busan-north-port");
    const land = drawnLand(s.layer);
    const f = (n: string) => fs.readFileSync(path.join(ROOT, "tests/fixtures/berths-north", n), "utf8");
    const calls = selectActiveSlots(
      [...north.parseBptSchedule(f("bpt-list.html"), north.parseBptBitts(f("bpt-plan.html"))), ...north.parseHbctSchedule(f("hbct.html"))],
      Date.parse("2026-12-07T09:30:00+09:00")
    );
    const ais = normalizeGeoJsonVessels(JSON.parse(fs.readFileSync(path.join(ROOT, "tests/fixtures/live-ais/busan-north-port-3.json"), "utf8")));
    const aisNames = new Set(ais.map((v) => normalizeVesselName(v.name)));
    const vessels = [...ais, ...calls.map(berthCallToVessel).filter((v: VesselRecord) => !aisNames.has(normalizeVesselName(v.name)))];
    const ships: ShipInput[] = vessels.map((v) => {
      const p = s.projection.lonLatToWorld(v.lon, v.lat);
      const d = getEffectiveDimensions(v);
      return { id: v.id, x: p.x, y: p.y, heading: v.heading ?? v.cog ?? 0, length: d.length, beam: d.beam, sog: v.sog ?? 0, navStatus: v.navStatus };
    });
    const poses = solveShipPoses(s.layer.shoreIndex, ships);
    const hulls = ships.map((sh) => {
      const p = poses.get(sh.id)!;
      return { id: sh.id, o: hullObb(p.x, p.y, p.heading, sh.length, p.beam ?? sh.beam) };
    });
    const inside = (o: Obb, x: number, y: number): boolean => {
      const rx = x - o.cx;
      const ry = y - o.cy;
      return Math.abs(rx * o.ux + ry * o.uy) < o.hl && Math.abs(-rx * o.uy + ry * o.ux) < o.hb;
    };
    const sts = s.layer.cranes.filter((c) => c.kind === "sts");
    expect(sts.length).toBeGreaterThanOrEqual(30);
    const bad: string[] = [];
    for (const c of sts) {
      const spec = CRANE_SPECS[c.size];
      const px = -c.dy;
      const py = c.dx;
      if (!land(c.x, c.y)) bad.push(`crane ${c.x.toFixed(0)},${c.y.toFixed(0)} centre off land`);
      for (const along of [-spec.halfW, spec.halfW]) {
        for (const across of [-spec.gauge / 2, spec.gauge / 2]) {
          const x = c.x + c.dx * across + px * along;
          const y = c.y + c.dy * across + py * along;
          for (const h of hulls) if (inside(h.o, x, y)) bad.push(`leg ${x.toFixed(0)},${y.toFixed(0)} inside ${h.id}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });
});
