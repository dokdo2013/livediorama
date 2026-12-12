import fs from "node:fs";
import { it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { UrbanMapLayer } from "../src/renderer/urban-map-layer";
import { getSceneManifest } from "../src/scenes/registry";

it("lamp count in layer", () => {
  const id = "busan-new-port";
  const m = getSceneManifest(id as never) as unknown as { bbox: never };
  const d = JSON.parse(fs.readFileSync(`public/scenes/${id}/data/map-osm.json`, "utf8")) as never as {
    layers: Record<string, unknown[]>;
  };
  const proj = new LocalProjection(m.bbox as never);
  const l = new UrbanMapLayer(d as never, proj) as never as {
    streetLamps: unknown[];
    roadChains: { kind: string }[];
  };
  const kinds: Record<string, number> = {};
  for (const c of l.roadChains) kinds[c.kind] = (kinds[c.kind] ?? 0) + 1;
  console.log(`DIAG chains=${l.roadChains.length} lamps=${l.streetLamps.length} kinds=${JSON.stringify(kinds)}`);
});
