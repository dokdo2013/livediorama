import fs from "node:fs";
import { describe, it } from "vitest";

describe("busan ring after data-only closer", () => {
  it("self-intersections", () => {
    const map = JSON.parse(fs.readFileSync("public/scenes/busan-new-port/data/map-osm.json", "utf8"));
    const r = (map.layers.landPolygons as Array<{ pts: [number, number][]; kind: string }>)
      .find((l) => l.kind === "mainland")!.pts;
    const cross = (a: [number, number], b: [number, number], c: [number, number], d: [number, number]): boolean => {
      const d1 = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      const d2 = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]);
      const d3 = (d[0] - c[0]) * (a[1] - c[1]) - (d[1] - c[1]) * (a[0] - c[0]);
      const d4 = (d[0] - c[0]) * (b[1] - c[1]) - (d[1] - c[1]) * (b[0] - c[0]);
      return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
    };
    const n = r.length;
    let hits = 0;
    const ex: string[] = [];
    for (let i = 0; i < n; i++) {
      const a = r[i], b = r[(i + 1) % n];
      for (let j = i + 8; j < n; j++) {
        if (i === 0 && j >= n - 2) continue;
        const c = r[j], d = r[(j + 1) % n];
        if (cross(a, b, c, d)) {
          hits++;
          if (ex.length < 4) ex.push(`seg ${i} x seg ${j}`);
        }
      }
    }
    console.log(`mainland ${r.length} pts, self-intersections: ${hits}`);
    for (const e of ex) console.log("  " + e);
    const lats = r.map((p) => p[1]);
    console.log(`lat ${Math.min(...lats).toFixed(5)}..${Math.max(...lats).toFixed(5)}`);
  });
});
