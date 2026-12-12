import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { HarborMapLayer } from "../src/renderer/map-layer";
import { getSceneManifest } from "../src/scenes/registry";
import type { OsmMapData } from "../src/types/diorama";
const data = JSON.parse(fs.readFileSync("public/scenes/busan-new-port/data/map-osm.json", "utf8")) as OsmMapData;

describe("Gadeok Tunnel portal continuity", () => {
  it("retains two mapped tunnel bores but renders mouths only", () => {
    expect(data.layers.tunnels).toHaveLength(2);
    expect(data.layers.tunnels!.every((t) => t.portalOnly && t.source?.includes("openstreetmap.org/way/"))).toBe(true);
  });
  it("joins all four tunnel mouths to an existing ground road endpoint", () => {
    const ends = data.layers.roads.flatMap((r) => [r.pts[0], r.pts.at(-1)!]);
    for (const t of data.layers.tunnels!) {
      for (const mouth of [t.pts[0], t.pts.at(-1)!]) {
        expect(ends.some((p) => p[0] === mouth[0] && p[1] === mouth[1])).toBe(true);
      }
    }
  });
  it("preserves portalOnly through map projection (no dotted x-ray road)", () => {
    const scene = getSceneManifest("busan-new-port");
    const layer = new HarborMapLayer(data, new LocalProjection(scene.bbox), scene);
    expect(layer.tunnels).toHaveLength(2);
    expect(layer.tunnels.every((t) => t.portalOnly)).toBe(true);
  });
});
