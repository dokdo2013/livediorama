import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { SCENE_MAP } from "../src/scenes/registry";
import { parseLdm } from "../src/renderer/models/ldm";
import { AIRPORT_TOWERS, type AirportMapData } from "../src/renderer/airport-map-layer";
import { bridgeRingCenterline, planStands, standFootprints, type StandInput } from "../src/renderer/diorama/airfield";
import { openRing, pointInPolygon, type Pt } from "../src/renderer/diorama/geometry";

// docs/fidelity/airport-towers-dxb-lhr-hnd.md
const SCENES = {
  "dubai-airport": {
    prefix: "dxb", osm: [55.3576175, 25.2507036], old: [55.3568, 25.2529], height: 87, model: "landmark-dxb-tower",
    runways: { "dxb-rwy-n": "12L/30R", "dxb-rwy-s": "12R/30L" },
    terminals: { "dxb-t3": "Concourse B", "dxb-ca": "Concourse A", "dxb-t1": "Terminal 1", "dxb-t2": "Terminal 2" },
  },
  "london-heathrow": {
    prefix: "lhr", osm: [-0.4655094, 51.4717604], old: [-0.4614, 51.4718], height: 87, model: "landmark-lhr-tower",
    runways: { "lhr-rwy-n": "09L/27R", "lhr-rwy-s": "09R/27L" },
    terminals: { "lhr-t5": "Heathrow Terminal 5", "lhr-t2": "Terminal 2A", "lhr-t3": "Terminal 3", "lhr-t4": "Terminal 4" },
  },
  "tokyo-haneda": {
    prefix: "hnd", osm: [139.783969, 35.5517247], old: [139.7848, 35.5512], height: 115.7, model: "landmark-hnd-tower",
    runways: { "hnd-rwy-a": "16R/34L", "hnd-rwy-b": "04/22", "hnd-rwy-c": "16L/34R", "hnd-rwy-d": "05/23" },
    terminals: { "hnd-t1": "Terminal 1", "hnd-t2": "Terminal 2", "hnd-t3": "Terminal 3" },
  },
} as const;

type SceneId = keyof typeof SCENES;
const load = (scene: SceneId) => JSON.parse(fs.readFileSync(`public/scenes/${scene}/data/map-osm.json`, "utf8")) as AirportMapData;
const worldOf = (scene: SceneId) => {
  const projection = new LocalProjection(SCENE_MAP[scene].bbox);
  return (lon: number, lat: number): Pt => { const p = projection.lonLatToWorld(lon, lat); return [p.x, p.y]; };
};

function distToSegment(p: Pt, a: Pt, b: Pt): { d: number; t: number } {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy);
  const c = Math.max(0, Math.min(1, t));
  return { d: Math.hypot(p[0] - (a[0] + dx * c), p[1] - (a[1] + dy * c)), t };
}

function edgeDistance(p: Pt, ring: readonly Pt[]): number {
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) best = Math.min(best, distToSegment(p, ring[i], ring[(i + 1) % ring.length]).d);
  return best;
}

/** Renderer stand inputs (as tests/airport-stands-density.test.ts) with one main-tower disc of radius r at p. */
function standInput(scene: SceneId, tower: Pt | null, r: number): StandInput {
  const map = load(scene);
  const W = worldOf(scene);
  const world = (pts: readonly Pt[]) => pts.map(([lon, lat]) => W(lon, lat));
  const buildings = map.layers.buildings.filter((b) => b.pts.length >= 4).map((b) => {
    const kind = (b.kind ?? "yes").toLowerCase();
    const name = (b.name ?? "").toLowerCase();
    const isTower = kind === "tower" || name.includes("tower");
    const glass = !isTower && !["parking", "hangar", "train_station", "roof", "carport", "warehouse", "industrial"].includes(kind) &&
      (kind === "terminal" || name.includes("terminal") || name.includes("concourse") || name.includes("boarding area")) && !name.includes("cargo");
    return { pts: openRing(world(b.pts as Pt[])), glass };
  });
  const disc: Pt[] = [];
  if (tower) for (let i = 0; i < 12; i++) disc.push([tower[0] + Math.cos((i / 12) * Math.PI * 2) * r, tower[1] + Math.sin((i / 12) * Math.PI * 2) * r]);
  const bridges = (map.layers.jetBridges ?? []) as { pts: Pt[]; closed?: boolean }[];
  return {
    bridges: [
      ...bridges.filter((j) => j.pts.length >= 2 && !j.closed).map((j) => world(j.pts)),
      ...bridges.filter((j) => j.closed && j.pts.length >= 3).map((j) => bridgeRingCenterline(world(j.pts))).filter((l) => l.length >= 2),
    ],
    gates: ((map.layers.gates ?? []) as { pt: Pt; direction?: number }[]).map((g) => {
      const pt = W(g.pt[0], g.pt[1]);
      return g.direction === undefined ? pt : { pt, dir: (g.direction * Math.PI) / 180 };
    }),
    terminals: buildings.filter((b) => b.glass).map((b) => b.pts),
    obstacles: [...buildings.map((b) => b.pts), ...(tower ? [disc] : [])],
  };
}

describe("DXB / LHR / HND control towers on their OSM sites", () => {
  for (const [scene, s] of Object.entries(SCENES) as [SceneId, (typeof SCENES)[SceneId]][]) {
    it(`${scene}: tower at the OSM aircraft_control position with the sourced height`, () => {
      const map = load(scene);
      expect(map.tower).toEqual({ lon: s.osm[0], lat: s.osm[1], height: s.height });
      const lm = map.landmarks!.find((l) => l.id === `${s.prefix}-tower`)!;
      expect(lm.kind).toBe("station");
      expect([lm.lon, lm.lat]).toEqual([...s.osm]);
      const W = worldOf(scene);
      const [ox, oy] = W(s.old[0], s.old[1]);
      const [nx, ny] = W(s.osm[0], s.osm[1]);
      // The former hand-typed points were 95-285 m away.
      expect(Math.hypot(ox - nx, oy - ny)).toBeGreaterThan(90);
      const t = AIRPORT_TOWERS[scene].main;
      expect(t.model).toBe(s.model);
      expect(t.height).toBe(s.height);
      expect(t.cabZ).toBeLessThan(t.height);
    });

    it(`${scene}: baked tower is a single compact model under 65 KB`, () => {
      const bytes = fs.readFileSync(`public/models/${s.model}.ldm`);
      expect(bytes.length).toBeLessThan(65000);
      const ldm = parseLdm(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
      expect(ldm.min[2]).toBe(0);
      expect(ldm.height ?? ldm.max[2]).toBeCloseTo(s.height, 1);
      expect(ldm.vertexCount % 3).toBe(0);
      // Base and anchors stay within the stand clearance kept round the tower.
      const reach = Math.max(-ldm.min[0], ldm.max[0], -ldm.min[1], ldm.max[1]);
      expect(reach).toBeLessThanOrEqual((AIRPORT_TOWERS[scene].main.clearance ?? 9) + 10);
    });

    it(`${scene}: runway labels sit on the centre line, inside from the first designator's threshold`, () => {
      const map = load(scene);
      const W = worldOf(scene);
      for (const [id, ref] of Object.entries(s.runways)) {
        const l = map.landmarks!.find((x) => x.id === id)!;
        expect(l, id).toBeDefined();
        expect(l.kind).toBe("runway");
        const r = map.layers.runways.find((x) => x.ref === ref)!;
        const a = W(r.pts[0][0], r.pts[0][1]), b = W(r.pts[r.pts.length - 1][0], r.pts[r.pts.length - 1][1]);
        const p = W(l.lon, l.lat);
        const { d, t } = distToSegment(p, a, b);
        expect(d, id).toBeLessThan(5);
        expect(t, id).toBeGreaterThan(0.05);
        expect(t, id).toBeLessThan(0.95);
        // Nearest end is the first designator's threshold (e.g. 12L is the north-west end of 12L/30R).
        const heading = (parseInt(ref, 10) * 10 * Math.PI) / 180;
        const thr = (b[0] - a[0]) * Math.sin(heading) - (b[1] - a[1]) * Math.cos(heading) > 0 ? a : b;
        expect(Math.hypot(p[0] - thr[0], p[1] - thr[1]), id).toBeLessThan(1150);
      }
    });

    it(`${scene}: terminal labels sit well inside their OSM outlines`, () => {
      const map = load(scene);
      const W = worldOf(scene);
      for (const [id, name] of Object.entries(s.terminals)) {
        const l = map.landmarks!.find((x) => x.id === id)!;
        const p = W(l.lon, l.lat);
        const rings = map.layers.buildings.filter((b) => b.name === name && b.kind === "terminal").map((b) => openRing(b.pts.map(([lo, la]) => W(lo, la))));
        const inside = rings.find((r) => pointInPolygon(p[0], p[1], r));
        expect(inside, id).toBeDefined();
        expect(edgeDistance(p, inside!), id).toBeGreaterThan(40);
      }
    });

    it(`${scene}: stands keep clear of the tower base and its count is reported`, () => {
      const W = worldOf(scene);
      const tower = W(s.osm[0], s.osm[1]);
      const clearance = AIRPORT_TOWERS[scene].main.clearance!;
      const before = planStands(standInput(scene, W(s.old[0], s.old[1]), 12.6));
      const after = planStands(standInput(scene, tower, clearance));
      const none = planStands(standInput(scene, null, 0));
      console.log(`${scene}: stands ${before.length} (old point, generic 12.6 m) -> ${after.length} (OSM site, ${clearance} m clearance); ${none.length} without a tower`);
      for (const st of after) for (const hull of standFootprints(st)) for (const [x, y] of hull) {
        expect(Math.hypot(x - tower[0], y - tower[1])).toBeGreaterThan(clearance * 0.96);
      }
    }, 60_000);
  }
});
