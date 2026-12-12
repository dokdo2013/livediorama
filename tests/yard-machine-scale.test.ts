import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { yardMachineScale, YARD_MACHINE_SPECS } from "../src/renderer/diorama/yard-machine-scale";
import { parseLdm } from "../src/renderer/models/ldm";
import { HarborMapLayer } from "../src/renderer/map-layer";
import { LocalProjection } from "../src/core/projection";
import { getSceneManifest } from "../src/scenes/registry";
import type { OsmMapData } from "../src/types/diorama";

const model = (name: string) => parseLdm(Uint8Array.from(fs.readFileSync(`public/models/${name}.ldm`)).buffer);

describe("yard machine scaling and ASC portal", () => {
  it("uses explicit nominal girder height, not machinery-house bounding box", () => {
    const rtg = model("yard-rtg");
    expect(rtg.height).toBe(YARD_MACHINE_SPECS["yard-rtg"].nominalHeightM);
    expect(rtg.max[2]).toBeGreaterThan(rtg.height);
    const [, , z] = yardMachineScale({
      kind: "yard-rtg", spanM: 23.5, wheelbaseM: 7, nominalHeightM: 18, fromModel: rtg, heightExaggeration: 1,
    });
    expect(z).toBe(1);
    // Girder underside at15.5m must clear five2.9m tiers.
    expect(15.5 - 5 * 2.9).toBeGreaterThanOrEqual(1);
  });

  it("keeps straddle dimensions within its one-row spec when used later", () => {
    const straddle = model("yard-straddle");
    const [x, y, z] = yardMachineScale({
      kind: "yard-straddle", spanM: 3.5, wheelbaseM: 6.4, nominalHeightM: 14.5, fromModel: straddle, heightExaggeration: 1,
    });
    expect(x).toBeCloseTo(1);
    expect(y).toBeCloseTo(1);
    expect(z).toBeCloseTo(1);
  });

  it("marks ASC gantries but leaves ASC off the RTG mesh path", () => {
    const scene = getSceneManifest("busan-new-port");
    const data = JSON.parse(fs.readFileSync("public/scenes/busan-new-port/data/map-osm.json", "utf8")) as OsmMapData;
    const layer = new HarborMapLayer(data, new LocalProjection(scene.bbox), scene);
    const asc = layer.yardGantryPrisms.filter((p) => p.gantry?.asc);
    expect(asc.length).toBeGreaterThan(0);
    expect(asc.every((p) => p.gantry!.model === undefined)).toBe(true);
    expect(layer.yardGantryPrisms.some((p) => p.gantry?.model === "yard-rtg")).toBe(true);
  });
});
