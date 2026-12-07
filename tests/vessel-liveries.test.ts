import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { shipCategoryKey } from "../src/i18n";
import { parseLdm } from "../src/renderer/models/ldm";
import { HULL_MODEL, OPERATOR_LIVERIES, classifyHull, operatorLivery } from "../src/renderer/vessel-liveries";
import { getEffectiveDimensions, placeVesselLabels, shipModel } from "../src/renderer/vessel-sprites";

const ROOT = path.resolve(process.cwd());

/** Model and livery for a ship as the renderer picks them. */
function pick(name: string, shipType: number, length: number, beam: number, seed = 1) {
  const d = getEffectiveDimensions({ shipType, length, beam });
  return shipModel(d.cat, d.length, seed, name, d.beam);
}

describe("hull classes", () => {
  it("tells ship types apart from AIS type, name and size", () => {
    expect(pick("BELGIA SEAWAYS", 70, 195, 26).cls).toBe("roro");
    expect(pick("EVER GIVEN", 70, 400, 59).cls).toBe("container-large");
    expect(pick("MAERSK EDINBURGH", 70, 366, 48).cls).toBe("container-large");
    expect(pick("SITC SHENGDE", 71, 172, 28).cls).toBe("container-feeder");
    expect(pick("ELBE BARGE 14", 70, 110, 11).cls).toBe("barge");
    expect(pick("PACIFIC CRUISE PRINCESS", 60, 290, 36).cls).toBe("cruise");
    expect(pick("AIDANOVA", 60, 337, 42).cls).toBe("cruise");
    expect(pick("HADAG FERRY 62", 60, 30, 8).cls).toBe("small");
    expect(pick("NEW CAMELLIA", 60, 170, 24).cls).toBe("ferry");
    expect(pick("BUGSIER 6 TUG", 52, 31, 11).cls).toBe("tug");
    expect(pick("CHEVRON CALIFORNIA", 80, 248, 44).cls).toBe("tanker");
    expect(pick("GLOVIS SUPREME", 70, 200, 32).cls).toBe("pctc");
    expect(pick("STOLT MERWEDE", 89, 110, 11.4).cls).toBe("barge");
  });

  it("keeps a ship's class stable and independent of its MMSI when the name decides", () => {
    for (let seed = 0; seed < 9; seed++) expect(classifyHull("cargo", "MSC TESSA", 400, 61, seed)).toBe("container-large");
  });

  it("has a baked model with funnel mark slots for every hull class", () => {
    for (const name of Object.values(HULL_MODEL)) {
      const buf = fs.readFileSync(path.join(ROOT, "public/models", `${name}.ldm`));
      const model = parseLdm(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
      const slots = model.slots.map((s) => s.name);
      for (const s of ["hull", "boot", "house", "funnel", "star", "disc", "band"]) expect(slots, `${name} ${s}`).toContain(s);
    }
  });
});

describe("operator liveries", () => {
  it("paints container lines by name prefix", () => {
    const cases: Array<[string, string]> = [
      ["MAERSK EDINBURGH", "maersk"],
      ["LAURA MAERSK", "maersk"],
      ["MSC DIANA", "msc"],
      ["EVER LAMBENT", "evergreen"],
      ["COSCO SHIPPING UNIVERSE", "cosco"],
      ["CMA CGM MARCO POLO", "cma-cgm"],
      ["ONE COLUMBA", "one"],
      ["HMM OSLO", "hmm"],
      ["HAPAG-LLOYD BERLIN EXPRESS", "hapag-lloyd"],
      ["YM WELLNESS", "yang-ming"],
      ["ZIM ATLANTIC", "zim"],
      ["SITC SHENGDE", "sitc"],
      ["KMTC INCHEON", "kmtc"],
      ["OOCL HONG KONG", "oocl"],
    ];
    for (const [name, id] of cases) expect(operatorLivery(name, "container-large")?.id, name).toBe(id);
    expect(operatorLivery("BELGIA SEAWAYS", "roro")?.id).toBe("dfds");
    expect(operatorLivery("AIDANOVA", "cruise")?.id).toBe("aida");
    // A line's paint is not put on the wrong hull: an MSC cruise ship is not a black box ship.
    expect(operatorLivery("MSC GRANDIOSA", "cruise")).toBeNull();
    expect(operatorLivery("EVERTON", "container-large")).toBeNull();
    expect(operatorLivery("STAR EXPRESS", "container-feeder")).toBeNull();
  });

  it("uses the photographed colours and shows the Maersk star", () => {
    const m = pick("MAERSK EDINBURGH", 70, 366, 48).colors;
    expect(m.hull).toBe("#4db0dd");
    expect(m.star).toBe("#ffffff");
    const msc = pick("MSC TESSA", 70, 400, 61).colors;
    expect(msc.hull).toBe("#1b2236");
    expect(msc.funnel).toBe("#e6cc6a");
    expect(pick("EVER GIVEN", 70, 400, 59).colors.hull).toBe("#1f5045");
    expect(pick("HAPAG-LLOYD BERLIN EXPRESS", 70, 400, 61).colors.c0).toBe("#e8762b");
  });

  it("hides funnel marks on generic funnels", () => {
    const g = pick("LAUTOKA CHIEF", 71, 186, 35).colors;
    expect(g.star).toBe(g.funnel);
    expect(g.disc).toBe(g.funnel);
    expect(g.band).toBe(g.funnel);
  });

  it("documents every livery with its Commons sources", () => {
    const doc = fs.readFileSync(path.join(ROOT, "docs/fidelity/vessel-liveries.md"), "utf8");
    const ids = new Set(OPERATOR_LIVERIES.map((l) => l.livery.id));
    for (const id of ids) expect(doc.toLowerCase(), id).toContain(id.replace("-", " ").split(" ")[0]);
    expect((doc.match(/commons\.wikimedia\.org\/wiki\/File:/g) ?? []).length).toBeGreaterThanOrEqual(30);
  });
});

describe("berth-schedule ships", () => {
  it("are container ships, KMTC by line code, and one line's ships share their paint", () => {
    const d = getEffectiveDimensions({ shipType: 70, length: 150, beam: 24 });
    for (let seed = 0; seed < 9; seed++) {
      expect(shipModel(d.cat, d.length, seed, "STAR SKIPPER", d.beam, { carrier: "NSL", container: true }).cls).toBe("container-feeder");
    }
    expect(shipModel(d.cat, d.length, 3, "SUNNY ROSE", d.beam, { carrier: "KMD", container: true }).colors.hull).toBe("#1a1a1d");
    const a = shipModel(d.cat, d.length, 4, "HAKATA VOYAGER", d.beam, { carrier: "SKR", container: true });
    const b = shipModel(d.cat, d.length, 11, "JAKARTA VOYAGER", d.beam, { carrier: "SKR", container: true });
    const c = shipModel(d.cat, d.length, 4, "EASLINE DALIAN", d.beam, { carrier: "EAS", container: true });
    expect(a.colors.hull).toBe(b.colors.hull);
    expect(a.livery).toBe(b.livery);
    expect([a.colors.hull, a.colors.funnel]).not.toEqual([c.colors.hull, c.colors.funnel]);
  });
});

describe("vessel labels", () => {
  const cand = (id: string, px: number, py: number, priority: number) => ({
    id,
    text: id,
    px,
    py,
    width: 80,
    height: 18,
    priority,
    isSelected: false,
    ax: px,
    ay: py + 20,
    spots: [
      { px, py },
      { px: px + 60, py: py + 7 },
      { px: px - 60, py: py + 7 },
      { px, py: py + 50 },
    ],
  });

  it("moves a colliding label to its next spot instead of dropping it", () => {
    const placed = placeVesselLabels([cand("a", 100, 100, 10), cand("b", 110, 102, 5)]);
    expect(placed.map((p) => p.id)).toEqual(["a", "b"]);
    const [a, b] = placed;
    expect(a.x2 <= b.x1 || b.x2 <= a.x1 || a.y2 <= b.y1 || b.y2 <= a.y1).toBe(true);
  });

  it("keeps labels clear of avoided rectangles and is order independent", () => {
    const avoid = [{ x1: 50, y1: 80, x2: 150, y2: 120 }];
    const one = placeVesselLabels([cand("a", 100, 100, 10), cand("b", 300, 100, 10)], 3, avoid);
    const two = placeVesselLabels([cand("b", 300, 100, 10), cand("a", 100, 100, 10)], 3, avoid);
    expect(one).toEqual(two);
    for (const p of one) expect(p.x2 <= 50 || p.x1 >= 150 || p.y2 <= 80 || p.y1 >= 120).toBe(true);
  });

  it("keeps a label off other ships' hulls but not off its own", () => {
    const hulls = [
      { id: "a", x1: 60, y1: 95, x2: 140, y2: 130 },
      { id: "b", x1: 60, y1: 70, x2: 140, y2: 92 },
    ];
    const [a] = placeVesselLabels([cand("a", 100, 100, 10)], 3, hulls);
    expect(a.x2 <= 60 || a.x1 >= 140 || a.y2 <= 70 || a.y1 >= 92).toBe(true);
  });

  it("keeps a label off crane booms when a spot allows, and still labels a ship boxed in by them", () => {
    const boom = [{ x1: 40, y1: 70, x2: 160, y2: 115 }];
    const [a] = placeVesselLabels([cand("a", 100, 100, 10)], 3, [], boom);
    expect(a.x2 <= 40 || a.x1 >= 160 || a.y2 <= 70 || a.y1 >= 115).toBe(true);
    const everywhere = [{ x1: -1000, y1: -1000, x2: 1000, y2: 1000 }];
    expect(placeVesselLabels([cand("a", 100, 100, 10)], 3, [], everywhere).map((p) => p.id)).toEqual(["a"]);
  });

  it("prefers the better free spot (over water, nearer its own hull)", () => {
    // Spot 0 is free but scores low; spot 3 (below) scores high and wins.
    const [a] = placeVesselLabels([cand("a", 100, 100, 10)], 3, [], [], (_c, _px, py) => (py > 120 ? 5 : 0));
    expect(a.py).toBe(150);
  });

  it("drops impossible AIS sizes (511 m / 63 m defaults) to the category's typical hull", () => {
    const d = getEffectiveDimensions({ shipType: 37, length: 511, beam: 63 });
    expect(d.length).toBeLessThan(60);
    expect(shipCategoryKey(37)).toBe("pleasure");
  });
});
