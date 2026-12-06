import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { LocalProjection, distanceMeters } from "../src/core/projection";
import { pointInPolygon } from "../src/renderer/diorama/geometry";
import {
  BUSAN_HARBOR_BRIDGE,
  BUSAN_HARBOR_BRIDGE_PYLON_MODEL,
  BUSAN_PYLON_SHAPE,
  cableStayedPiers,
  layoutCableStayed,
  liftCableStayedDeck,
  pylonModelPart,
  pylonStations,
  semiFanCables,
} from "../src/renderer/diorama/cable-stayed";
import type { Chain } from "../src/renderer/diorama/polyline";
import { HarborMapLayer } from "../src/renderer/map-layer";
import { parseLdm } from "../src/renderer/models/ldm";
import { BUSAN_NORTH_PORT_SCENE } from "../src/scenes/registry";
import type { OsmMapData } from "../src/types/diorama";

const span = BUSAN_NORTH_PORT_SCENE.bridgeSpan!;
const projection = new LocalProjection(BUSAN_NORTH_PORT_SCENE.bbox);
const world = ([lon, lat]: readonly [number, number]) => projection.lonLatToWorld(lon, lat);

/** OSM way 496277561 (man_made=bridge, bridge:structure=cable-stayed, name 부산항대교), fetched 2026-12-07. */
const OSM_OUTLINE: [number, number][] = [
  [129.0605861, 35.1021139],
  [129.0608566, 35.1018979],
  [129.0677959, 35.1080203],
  [129.0683457, 35.1084942],
  [129.0692647, 35.1093202],
  [129.0690812, 35.1094729],
  [129.0689979, 35.1095422],
  [129.0679941, 35.1087221],
  [129.0674365, 35.1081952],
];

describe("Busan Harbor Bridge (부산항대교) placement", () => {
  it("keeps the published 540 m main span between the pylons", () => {
    const d = distanceMeters(span.p1[0], span.p1[1], span.p2[0], span.p2[1]);
    expect(d).toBeGreaterThan(537);
    expect(d).toBeLessThan(543);
  });

  it("spans the published 1,114 m cable-stayed section", () => {
    const d = distanceMeters(span.approachSW[0], span.approachSW[1], span.approachNE[0], span.approachNE[1]);
    expect(d).toBeGreaterThan(1108);
    expect(d).toBeLessThan(1120);
  });

  it("puts both pylons and both section ends inside the mapped bridge outline", () => {
    const ring = OSM_OUTLINE.map(world).map((p) => [p.x, p.y] as [number, number]);
    for (const pt of [span.p1, span.p2, span.approachSW, span.approachNE]) {
      const w = world(pt);
      expect(pointInPolygon(w.x, w.y, ring)).toBe(true);
    }
  });

  it("matches the pylon candidates from the OSM outline (SW pylon no longer 80 m out over the water)", () => {
    expect(distanceMeters(span.p1[0], span.p1[1], 129.06289, 35.10392)).toBeLessThan(5);
    expect(distanceMeters(span.p2[0], span.p2[1], 129.06696, 35.10752)).toBeLessThan(5);
    // The previous SW pylon sat about 80 m north-east of its mapped position.
    expect(distanceMeters(span.p1[0], span.p1[1], 129.06348, 35.10446)).toBeGreaterThan(70);
  });

  it("agrees with the pylons fitted from the span arrangement", () => {
    const layout = layoutCableStayed(world(span.approachSW), world(span.approachNE), BUSAN_HARBOR_BRIDGE);
    const [a, b] = [world(span.p1), world(span.p2)];
    expect(Math.hypot(layout.pylons[0].x - a.x, layout.pylons[0].y - a.y)).toBeLessThan(3);
    expect(Math.hypot(layout.pylons[1].x - b.x, layout.pylons[1].y - b.y)).toBeLessThan(3);
  });
});

describe("cable-stayed geometry", () => {
  it("records the published spans and heights", () => {
    expect(BUSAN_HARBOR_BRIDGE.spansM.reduce((s, v) => s + v, 0)).toBe(1114);
    expect(pylonStations(BUSAN_HARBOR_BRIDGE.spansM)).toEqual([287, 827]);
    expect(BUSAN_HARBOR_BRIDGE.pylonHeightM).toBe(190);
    expect(BUSAN_HARBOR_BRIDGE.deckHeightM).toBeGreaterThanOrEqual(60);
    expect(BUSAN_HARBOR_BRIDGE.deckHeightM).toBeLessThanOrEqual(64);
    // The under-deck strut of the pylon sits just below the deck.
    expect(BUSAN_PYLON_SHAPE.crossbeamM[1]).toBeLessThanOrEqual(BUSAN_HARBOR_BRIDGE.deckHeightM);
  });

  const layout = layoutCableStayed({ x: 0, y: 0 }, { x: 1114, y: 0 }, BUSAN_HARBOR_BRIDGE);

  it("places piers at the section ends and auxiliary piers, not under the main span", () => {
    const xs = cableStayedPiers(layout, BUSAN_HARBOR_BRIDGE).map((p) => Math.round(p.x));
    expect(xs).toEqual([0, 60, 1054, 1114]);
  });

  it("builds two planes of semi-fan stays per pylon", () => {
    const n = BUSAN_HARBOR_BRIDGE.cablesPerSide;
    for (const i of [0, 1] as const) {
      const cables = semiFanCables(layout, i, BUSAN_HARBOR_BRIDGE);
      expect(cables).toHaveLength(n * 2 * 2);
      expect(cables.filter((c) => c.plane === 1)).toHaveLength(n * 2);
      const pylon = layout.pylons[i];
      for (const c of cables) {
        expect(c.deck.z).toBe(BUSAN_HARBOR_BRIDGE.deckHeightM);
        expect(Math.abs(c.deck.y)).toBeCloseTo(BUSAN_HARBOR_BRIDGE.deckHalfWidthM, 6);
        // Semi-fan: anchors spread over a band on the shaft, never a single point.
        expect(c.top.z).toBeGreaterThanOrEqual(BUSAN_HARBOR_BRIDGE.anchorBandM[0]);
        expect(c.top.z).toBeLessThanOrEqual(BUSAN_HARBOR_BRIDGE.anchorBandM[1]);
        // Stays stay inside the section and do not cross midspan.
        expect(c.deck.x).toBeGreaterThan(0);
        expect(c.deck.x).toBeLessThan(1114);
        if (i === 0) expect(c.deck.x).toBeLessThan(557);
        else expect(c.deck.x).toBeGreaterThan(557);
      }
      const tops = new Set(cables.map((c) => c.top.z.toFixed(2)));
      expect(tops.size).toBe(n);
      // The outermost stay is anchored highest.
      const far = cables.reduce((a, c) => (Math.abs(c.deck.x - pylon.x) > Math.abs(a.deck.x - pylon.x) ? c : a));
      expect(far.top.z).toBeCloseTo(BUSAN_HARBOR_BRIDGE.anchorBandM[1], 6);
    }
  });

  it("raises the deck to the stayed-span height and drops generic piers there", () => {
    const pts: [number, number][] = [];
    for (let x = -400; x <= 1500; x += 20) pts.push([x, 3]);
    const n = pts.length;
    const cum = pts.map((p) => p[0] + 400);
    const chain: Chain = {
      pts,
      cum,
      length: cum[n - 1],
      kind: "trunk",
      z: new Array<number>(n).fill(0).map((_, i) => (i === 0 || i === n - 1 ? 0 : 20)),
      edgeBridge: new Array<boolean>(n - 1).fill(true),
      hasDeck: true,
      cx: 550,
      cy: 3,
      radius: 950,
    };
    expect(liftCableStayedDeck([chain], layout, 64)).toBe(1);
    const zAt = (x: number) => chain.z[pts.findIndex((p) => p[0] === x)];
    expect(zAt(0)).toBe(64);
    expect(zAt(560)).toBe(64);
    expect(zAt(1100)).toBe(64);
    expect(zAt(-200)).toBeGreaterThan(20);
    expect(zAt(-200)).toBeLessThan(64);
    expect(chain.z[0]).toBe(0);
    expect(chain.freeSpan?.[pts.findIndex((p) => p[0] === 560)]).toBe(true);
    expect(chain.freeSpan?.[pts.findIndex((p) => p[0] === -200)]).toBe(false);
  });
});

describe("Busan North Port scene wiring", () => {
  const map = JSON.parse(
    fs.readFileSync("public/scenes/busan-north-port/data/map-osm.json", "utf8")
  ) as OsmMapData;
  const layer = new HarborMapLayer(map, projection, BUSAN_NORTH_PORT_SCENE);

  it("lifts the mapped bridge carriageways to deck height at both pylons", () => {
    expect(layer.hasCableStayedBridge).toBe(true);
    for (const pt of [span.p1, span.p2]) {
      const w = world(pt);
      let best = Infinity;
      let z = 0;
      for (const chain of layer.roadChains) {
        chain.pts.forEach((p, i) => {
          const d = Math.hypot(p[0] - w.x, p[1] - w.y);
          if (d < best) {
            best = d;
            z = chain.z[i];
          }
        });
      }
      expect(best).toBeLessThan(25);
      expect(z).toBe(BUSAN_HARBOR_BRIDGE.deckHeightM);
    }
  });
});

describe("pylon model", () => {
  const load = (part: "lower" | "upper") => {
    const bytes = fs.readFileSync(`public/models/${pylonModelPart(BUSAN_HARBOR_BRIDGE_PYLON_MODEL, part)}.ldm`);
    return { bytes, model: parseLdm(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)) };
  };

  it("ships a compact inverted-Y concrete pylon cut at the deck surface", () => {
    const lower = load("lower");
    const upper = load("upper");
    const deck = BUSAN_HARBOR_BRIDGE.deckHeightM;
    expect(lower.model.name).toBe(`${BUSAN_HARBOR_BRIDGE_PYLON_MODEL}-lower`);
    expect(upper.model.name).toBe(`${BUSAN_HARBOR_BRIDGE_PYLON_MODEL}-upper`);
    // Lower piece: sea to deck; upper piece: deck to the published 190 m top.
    expect(lower.model.min[2]).toBe(0);
    expect(lower.model.max[2]).toBeCloseTo(deck, 1);
    expect(upper.model.min[2]).toBeCloseTo(deck, 1);
    expect(upper.model.max[2]).toBeCloseTo(BUSAN_HARBOR_BRIDGE.pylonHeightM, 1);
    expect(upper.model.height).toBe(BUSAN_HARBOR_BRIDGE.pylonHeightM);
    // Splayed legs: the footing is far wider across the deck than along it, and the legs
    // still straddle the deck (wider than the deck) where they pass it.
    const across = lower.model.max[1] - lower.model.min[1];
    expect(across).toBeGreaterThan(2 * BUSAN_PYLON_SHAPE.legBaseHalfSpreadM);
    expect(across).toBeLessThan(90);
    expect(lower.model.max[0] - lower.model.min[0]).toBeLessThan(35);
    expect(upper.model.max[1] - upper.model.min[1]).toBeGreaterThan(2 * BUSAN_HARBOR_BRIDGE.deckHalfWidthM);
    for (const { model, bytes } of [lower, upper]) {
      expect(model.slots.map((s) => s.name)).toEqual(expect.arrayContaining(["concrete", "footing", "beacon"]));
      expect(model.slots.find((s) => s.name === "concrete")!.color).not.toBe("#ffffff");
      expect(model.vertexCount % 3).toBe(0);
      expect(bytes.length).toBeLessThan(20000);
    }
  });
});
