import fs from "node:fs";
import { expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { HarborMapLayer } from "../src/renderer/map-layer";
import { getSceneManifest } from "../src/scenes/registry";

// The Gadeok land tunnel on Geoga-daero (OSM ways 129308870 and 241191699, tunnel=yes, layer=-1).
// Without it the two southern approach roads ended in rounded caps in mid-air at the hillside
// (review 2026-12-13: "both raised ramps end in rounded caps in mid-air").
it("busan-new-port: the Gadeok tunnel bores join the trunk road ends and stay on land", () => {
  const scene = getSceneManifest("busan-new-port");
  const layer = new HarborMapLayer(JSON.parse(fs.readFileSync("public/scenes/busan-new-port/data/map-osm.json", "utf8")), new LocalProjection(scene.bbox), scene);
  expect(layer.tunnels.length).toBe(2);
  const ends = layer.roads.flatMap((r) => [r.pts[0], r.pts[r.pts.length - 1]]);
  for (const t of layer.tunnels) {
    for (const p of [t.pts[0], t.pts[t.pts.length - 1]]) {
      const d = Math.min(...ends.map((e) => Math.hypot(e[0] - p[0], e[1] - p[1])));
      expect(d).toBeLessThan(15);
    }
    for (const [x, y] of t.pts) expect(layer.isWater(x, y)).toBe(false);
  }
});
