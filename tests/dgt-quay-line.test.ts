import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { OsmMapData } from "../src/types/diorama";

const ROOT = path.resolve(process.cwd());
const map = JSON.parse(
  fs.readFileSync(path.join(ROOT, "public", "scenes", "busan-new-port", "data", "map-osm.json"), "utf8")
) as OsmMapData;

type LL = [number, number];

/** Esri World Imagery z18 quay face, measured row by row on 523 rows (2026-12-12). */
const FACE_LON = 128.77495;
const KX = 111320 * Math.cos((35.0704 * Math.PI) / 180);

/** The water-side nodes of the OSM jog this replaces. */
const JOG_NODES: LL[] = [
  [128.77327, 35.06927],
  [128.77355, 35.07037],
  [128.7739, 35.07037],
  [128.77463, 35.0713],
  [128.77457, 35.07129],
  [128.77458, 35.0715],
];

const offsetM = (lon: number): number => (lon - FACE_LON) * KX;

describe("DGT quay edge", () => {
  it("no longer has the OSM jog that drew a notch of water into the quay", () => {
    for (const layer of ["landPolygons", "coastlines"] as const) {
      for (const item of map.layers[layer] ?? []) {
        for (const p of item.pts as LL[]) {
          for (const j of JOG_NODES) {
            expect(Math.hypot(p[0] - j[0], p[1] - j[1])).toBeGreaterThan(1e-6);
          }
        }
      }
    }
  });

  it("follows the measured quay face, on the paved side, from lat 35.0693 to 35.0715", () => {
    const ring = (map.layers.coastlines ?? []).find((item) =>
      (item.pts as LL[]).some((p) => Math.abs(p[0] - 128.775) < 1e-4 && Math.abs(p[1] - 35.0704) < 1e-4)
    );
    expect(ring).toBeTruthy();
    const run = (ring!.pts as LL[]).filter(
      (p) => p[1] >= 35.0692 && p[1] <= 35.0716 && p[0] > 128.7745 && p[0] < 128.7752
    );
    expect(run.length).toBeGreaterThanOrEqual(6);
    for (const p of run) {
      // east of the face (west of it is water), and within 20 m of it
      expect(offsetM(p[0])).toBeGreaterThanOrEqual(0);
      expect(offsetM(p[0])).toBeLessThan(20);
    }
    // vertical: the replacement nodes all sit on one longitude, so no step is left. The OSM node
    // 128.77503,35.07150 that closes the run is kept as is and is 1e-5 west of them (under a metre).
    const lons = new Set(run.map((p) => p[0].toFixed(4)));
    expect(lons.size).toBe(1);
    expect([...lons][0]).toBe("128.7750");
  });

  it("keeps the OSM ring's end points around the run so the coastline still joins", () => {
    const ring = (map.layers.coastlines ?? []).find((item) =>
      (item.pts as LL[]).some((p) => Math.abs(p[0] - 128.775) < 1e-4 && Math.abs(p[1] - 35.0704) < 1e-4)
    );
    const pts = ring!.pts as LL[];
    // the node before the run and after it are untouched OSM nodes
    expect(pts.some((p) => Math.abs(p[0] - 128.77325) < 1e-5 && Math.abs(p[1] - 35.06577) < 1e-5)).toBe(true);
    expect(pts.some((p) => Math.abs(p[0] - 128.77503) < 1e-5 && Math.abs(p[1] - 35.0715) < 1e-5)).toBe(true);
  });
});
