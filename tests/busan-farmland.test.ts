import fs from "node:fs";
import { expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { HarborMapLayer } from "../src/renderer/map-layer";
import { getSceneManifest } from "../src/scenes/registry";
import type { OsmMapData } from "../src/types/diorama";
import { pointInPolygon } from "../src/renderer/diorama/geometry";

// OSM cultivated land on Gadeokdo (scripts/add_farmland.py).
it("busan-new-port: OSM farmland and orchards load as land use on land", () => {
  const data = JSON.parse(fs.readFileSync("public/scenes/busan-new-port/data/map-osm.json", "utf8")) as OsmMapData;
  const scene = getSceneManifest("busan-new-port");
  const layer = new HarborMapLayer(data, new LocalProjection(scene.bbox), scene);
  const fields = layer.landuse.filter((l) => l.kind === "farmland" || l.kind === "orchard");
  expect(fields.length).toBeGreaterThanOrEqual(15);
  for (const f of fields) {
    const cx = f.pts.reduce((s, p) => s + p[0], 0) / f.pts.length;
    const cy = f.pts.reduce((s, p) => s + p[1], 0) / f.pts.length;
    expect(layer.shoreIndex.isLand(cx, cy)).toBe(true);
  }
  // No canopy cluster stands in a cultivated field.
  const farm = layer.landuse.filter((l) => l.kind === "farmland");
  const inField = layer.trees.filter((t) => t.cluster && farm.some((f) => pointInPolygon(t.x, t.y, f.pts)));
  expect(inField).toEqual([]);
  // Only this scene carries these kinds, so no other scene's land use changes colour.
  for (const id of fs.readdirSync("public/scenes")) {
    if (id === "busan-new-port") continue;
    const f = `public/scenes/${id}/data/map-osm.json`;
    if (!fs.existsSync(f)) continue;
    const kinds = new Set((JSON.parse(fs.readFileSync(f, "utf8")).layers?.landuse ?? []).map((l: { kind?: string }) => l.kind));
    expect(kinds.has("farmland") || kinds.has("orchard"), id).toBe(false);
  }
});
