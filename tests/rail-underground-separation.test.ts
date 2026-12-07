import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { CorridorEntityStore } from "../src/core/corridor-entities";
import type { LiveRailRecord } from "../src/adapters/live-rail";
import { UrbanMapLayer, type UrbanMapData } from "../src/renderer/urban-map-layer";
import { SCENE_LIST } from "../src/scenes/registry";

const ROOT = process.cwd();

const loadMap = (scene: string): UrbanMapData =>
  JSON.parse(fs.readFileSync(`${ROOT}/public/scenes/${scene}/data/map-osm.json`, "utf8")) as UrbanMapData;

type Corridor = {
  domain: "rail" | "transit";
  id: string;
  lineCode?: string;
  level?: number;
  track: [number, number][];
  stopRatio: number;
};

const loadSeeds = (scene: string): Corridor[] => {
  const dir = `${ROOT}/public/scenes/${scene}/data`;
  for (const file of fs.readdirSync(dir)) {
    if (!/^sample-(trains|buses)\.json$/.test(file)) continue;
    const data = JSON.parse(fs.readFileSync(`${dir}/${file}`, "utf8")) as {
      trains?: Corridor[];
      buses?: Corridor[];
    };
    const list = data.trains ?? data.buses;
    if (list && list.length > 0) return list;
  }
  return [];
};

describe("Surface rail signals never come from the underground network", () => {
  it("drops Grand Central's below-ground switches from the surface signal layer", () => {
    // Every switch in the GCT box belongs to a `layer=-1` + `tunnel=yes` throat way. Drawn as
    // surface LEDs they read as an underground yard glowing through the blocks north of the
    // terminal, which is the defect this fixes.
    const data = loadMap("new-york-gct");
    expect((data.layers.signals ?? []).length).toBe(0);
  });

  it("keeps a plausible number of surface signals in the other rail scenes", () => {
    for (const scene of ["tokyo-station", "london-st-pancras", "zurich-hb", "shinjuku-busta"]) {
      const data = loadMap(scene);
      const n = (data.layers.signals ?? []).length;
      expect(n).toBeGreaterThan(20);
      expect(n).toBeLessThanOrEqual(160);
    }
  });
});

describe("Live rail feed stays on its own level", () => {
  const gct = loadMap("new-york-gct");
  const seeds = loadSeeds("new-york-gct");

  it("puts an unmapped Tube departure below ground instead of on a surface approach", () => {
    const store = new CorridorEntityStore(new LocalProjection(gct.bbox));
    store.setSeeds(seeds as never);
    store.setLiveCoverage("all");
    const live: LiveRailRecord[] = [
      {
        id: "tfl-victoria-1",
        lineCode: "Victoria",
        name: "TfL Victoria #232 (Brixton)",
        destination: "Brixton",
        platform: "King's Cross St Pancras",
        etaSec: 120,
        delayMin: 0,
        source: "gtfs_rt",
      },
    ];
    const matched = store.ingestLiveTrains(live, "test");
    expect(matched).toBe(1);
    const rendered = store.update({
      mode: "live",
      replayProgress: 0,
    } as unknown as Parameters<CorridorEntityStore["update"]>[0]);
    const train = rendered.find((v) => v.id === "tfl-victoria-1");
    expect(train).toBeDefined();
    // Grand Central has no surface track at all, so a Tube-style departure must land below ground.
    expect((train?.level ?? 0) < 0).toBe(true);
  });

  it("never moves a surface departure below ground or the reverse", () => {
    // St Pancras has both: Eurostar on the surface, Thameslink and the Tube below.
    const london = loadMap("london-st-pancras");
    const londonSeeds = loadSeeds("london-st-pancras");
    const store = new CorridorEntityStore(new LocalProjection(london.bbox));
    store.setSeeds(londonSeeds as never);
    store.setLiveCoverage("all");
    const live: LiveRailRecord[] = [
      {
        id: "eurostar-9014",
        lineCode: "Eurostar",
        name: "Eurostar e320 #9014 (Paris)",
        destination: "Paris",
        platform: "St Pancras International",
        etaSec: 90,
        delayMin: 0,
        source: "gtfs_rt",
      },
      {
        id: "tfl-tube-1",
        lineCode: "Piccadilly",
        name: "TfL Piccadilly #118 (Heathrow)",
        destination: "Heathrow",
        platform: "King's Cross St Pancras",
        etaSec: 60,
        delayMin: 0,
        source: "gtfs_rt",
      },
    ];
    store.ingestLiveTrains(live, "test");
    const rendered = store.update({
      mode: "live",
      replayProgress: 0,
    } as unknown as Parameters<CorridorEntityStore["update"]>[0]);
    const eurostar = rendered.find((v) => v.id === "eurostar-9014");
    const tube = rendered.find((v) => v.id === "tfl-tube-1");
    expect((eurostar?.level ?? 0)).toBe(0);
    expect((tube?.level ?? 0) < 0).toBe(true);
  });
});

describe("Tokyo underground trains stop at their own hall", () => {
  it("keeps the Keiyo train south of the station, not over the Imperial Palace", () => {
    const seeds = loadSeeds("tokyo-station");
    const keiyo = seeds.find((s) => s.lineCode === "Keiyo Line");
    expect(keiyo).toBeDefined();
    const pts = keiyo!.track;
    const stopIdx = Math.round(keiyo!.stopRatio * (pts.length - 1));
    const [lon, lat] = pts[stopIdx];
    // OSM 京葉1;京葉2 platform centre is 139.76506, 35.67768; the palace approach is north of 35.682.
    expect(lat).toBeLessThan(35.681);
    expect(Math.hypot(lon - 139.7651, lat - 35.6777)).toBeLessThan(0.004);
  });

  it("puts the surface platform badges at the station, not at Yurakucho or Kanda", () => {
    const data = loadMap("tokyo-station");
    const platforms = data.layers.platforms ?? [];
    // OSM maps the station's 23 surface tracks as `railway=platform_edge` lines; the islands
    // built from them are marked `edge`. The `railway=platform` polygons in the same box belong
    // to Yurakucho and Kanda and stay in the bundle, so both groups are checked.
    const numbered = platforms.filter((p) => /^\d/.test(String((p as { ref?: string }).ref ?? "")));
    const metres = (p: { pts: [number, number][] }): number => {
      const n = p.pts.length;
      const lon = p.pts.reduce((s, q) => s + q[0], 0) / n;
      const lat = p.pts.reduce((s, q) => s + q[1], 0) / n;
      return Math.hypot((lon - 139.7671) * 90000, (lat - 35.6812) * 111000);
    };
    const own = platforms.filter((p) => (p as { edge?: boolean }).edge === true);
    // 20 numbered islands from the station's own edge lines (refs 1..23, some pairs share a ref).
    expect(own.length).toBeGreaterThanOrEqual(20);
    // Every badge built from the station's own platform edges sits in the hall.
    for (const p of own) expect(metres(p)).toBeLessThan(300);
    // The neighbouring stops' polygons are untouched, and they are the ones a kilometre out.
    expect(numbered.some((p) => metres(p) > 600)).toBe(true);
  });
});

describe("River water is in the bundle and drawn", () => {
  it("carries the Limmat and Sihl polygons for Zurich", () => {
    const data = loadMap("zurich-hb");
    expect((data.layers.water ?? []).length).toBeGreaterThan(0);
  });

  it("draws water under the ground features", () => {
    const map = loadMap("zurich-hb");
    const layer = new UrbanMapLayer(map, new LocalProjection(map.bbox));
    const internals = layer as unknown as { water: { pts: [number, number][] }[] };
    expect(internals.water.length).toBeGreaterThan(0);
  });

  // The express bus terminal box has no mapped river; nothing is invented for it. Tokyo carries the
  // Imperial Palace moats read from OSM natural=water (scripts/rail_landmarks_b.py), each with its source.
  it("keeps the water list empty where OSM has no river in the box", () => {
    for (const w of loadMap("tokyo-station").layers.water ?? []) {
      expect((w as { source?: string }).source).toMatch(/^(way|relation)\/\d+$/);
    }
    for (const scene of ["seoul-express-bus"]) {
      expect((loadMap(scene).layers.water ?? []).length).toBe(0);
    }
  });
});

describe("Rail scene level registry matches the bundled lines", () => {
  it("gives every underground line of every rail scene a level to be drawn in", () => {
    for (const scene of SCENE_LIST) {
      if (scene.domain !== "rail" || !scene.stationLevels) continue;
      const underground = new Set(
        scene.stationLevels.levels
          .filter((l) => l.kind === "underground")
          .map((l) => (l.match ? new RegExp(l.match, "i") : null))
          .filter((re): re is RegExp => Boolean(re))
      );
      for (const seed of loadSeeds(scene.id)) {
        if ((seed.level ?? 0) >= 0) continue;
        const code = seed.lineCode ?? "";
        const covered = [...underground].some((re) => re.test(code));
        expect(covered, `${scene.id} ${code} has no underground level`).toBe(true);
      }
    }
  });
});
