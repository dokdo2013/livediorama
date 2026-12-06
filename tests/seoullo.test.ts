import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { LocalProjection } from "../src/core/projection";
import { UrbanMapLayer, type UrbanMapData } from "../src/renderer/urban-map-layer";
import {
  SEOULLO,
  SEOULLO_LIT_SHARE,
  SEOULLO_POTS_PER_M,
  distanceToPolyline,
  isSeoulloName,
  offsetPolyline,
  planSeoulloPiers,
  planSeoulloPlanters,
} from "../src/renderer/diorama/seoullo";
import { SEOUL_STATION_SCENE } from "../src/scenes/registry";
import { parseLdm } from "../src/renderer/models/ldm";
import { SEOUL284_MODEL } from "../src/renderer/diorama/seoul284";
import type { Pt } from "../src/renderer/diorama/geometry";

const map = JSON.parse(
  fs.readFileSync("public/scenes/seoul-station/data/map-osm.json", "utf8")
) as UrbanMapData;

function seoulloLines(): Pt[][] {
  const projection = new LocalProjection(map.bbox);
  return map.layers
    .bridges!.filter((b) => isSeoulloName(b.name))
    .map((b) => b.pts.map(([lon, lat]) => {
      const p = projection.lonLatToWorld(lon, lat);
      return [p.x, p.y] as Pt;
    }));
}

const length = (pts: readonly Pt[]): number =>
  pts.slice(1).reduce((a, p, i) => a + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);

describe("Seoullo 7017 (서울로 7017)", () => {
  it("uses the sourced deck height and width, not the 17 in the name", () => {
    expect(SEOULLO.deckHeightM).toBe(16);
    expect(SEOULLO.widthM).toBeCloseTo(10.3, 5);
    const deck = SEOUL_STATION_SCENE.stationLevels!.levels.find((l) => l.id === "deck")!;
    expect(deck.z).toBe(SEOULLO.deckHeightM);
    expect(isSeoulloName("Seoullo 7017")).toBe(true);
    expect(isSeoulloName("Chilpae-ro")).toBe(false);
  });

  it("finds the mapped deck in the scene file", () => {
    const lines = seoulloLines();
    expect(lines.length).toBeGreaterThanOrEqual(3);
    const total = lines.reduce((a, l) => a + length(l), 0);
    // The mapped centre lines cover the elevated walkway; the official total is 1,024 m.
    expect(total).toBeGreaterThan(800);
    expect(total).toBeLessThan(1200);
  });

  it("lays out round pots at the official density, inside the deck and without overlaps", () => {
    const lines = seoulloLines();
    const pots = planSeoulloPlanters(lines);
    const total = lines.reduce((a, l) => a + length(l), 0);
    const expected = total * SEOULLO_POTS_PER_M;
    expect(pots.length).toBeGreaterThan(expected * 0.9);
    expect(pots.length).toBeLessThanOrEqual(Math.ceil(expected) + lines.length);

    const half = SEOULLO.widthM / 2;
    for (const p of pots) {
      expect(p.r * 2).toBeGreaterThanOrEqual(SEOULLO.potDiameterMinM - 1e-9);
      expect(p.r * 2).toBeLessThanOrEqual(SEOULLO.potDiameterMaxM + 1e-9);
      const d = Math.min(...lines.map((l) => distanceToPolyline(p.x, p.y, l)));
      expect(d + p.r).toBeLessThanOrEqual(half + 1e-6);
    }
    for (let i = 0; i < pots.length; i++) {
      for (let j = i + 1; j < pots.length; j++) {
        const a = pots[i];
        const b = pots[j];
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(a.r + b.r);
      }
    }

    // Size mix: mostly small and mid pots, some large tree pots up to the official 4.8 m.
    const small = pots.filter((p) => p.r * 2 <= 1.2).length / pots.length;
    const large = pots.filter((p) => p.r * 2 >= 3).length / pots.length;
    expect(small).toBeGreaterThan(0.25);
    expect(large).toBeGreaterThan(0.03);
    expect(large).toBeLessThan(0.2);
    expect(pots.some((p) => p.tree)).toBe(true);

    // 551 of 645 pots carry a ring light.
    const lit = pots.filter((p) => p.lit).length / pots.length;
    expect(Math.abs(lit - SEOULLO_LIT_SHARE)).toBeLessThan(0.07);
  });

  it("is deterministic and planned once in the layer constructor", () => {
    const lines = seoulloLines();
    expect(planSeoulloPlanters(lines)).toEqual(planSeoulloPlanters(lines));
    const layer = new UrbanMapLayer(map, new LocalProjection(map.bbox));
    const again = new UrbanMapLayer(map, new LocalProjection(map.bbox));
    expect(layer.seoullo.planters.length).toBeGreaterThan(400);
    expect(layer.seoullo.planters).toEqual(again.seoullo.planters);
    // Two railing edges per mapped deck line, each offset by half the deck width.
    expect(layer.seoullo.edges).toHaveLength(lines.length * 2);
    // The same array instance is kept between reads: nothing is re-planned per frame.
    expect(layer.seoullo.planters).toBe(layer.seoullo.planters);
  });

  it("offsets the railing edges by half the deck width", () => {
    const line: Pt[] = [[0, 0], [50, 0], [80, 30]];
    for (const side of [1, -1]) {
      const edge = offsetPolyline(line, (side * SEOULLO.widthM) / 2);
      expect(edge).toHaveLength(3);
      expect(distanceToPolyline(edge[0][0], edge[0][1], line)).toBeCloseTo(SEOULLO.widthM / 2, 5);
      expect(distanceToPolyline(edge[2][0], edge[2][1], line)).toBeCloseTo(SEOULLO.widthM / 2, 5);
    }
  });

  it("stands the deck on piers at the official mean span", () => {
    const piers = planSeoulloPiers([[[0, 0], [SEOULLO.pierSpacingM * 10, 0]]]);
    expect(piers).toHaveLength(11);
    expect(piers[1][0] - piers[0][0]).toBeCloseTo(686 / 29, 5);
  });
});

/**
 * CPU mirror of the day branch of the sprite vertex shader (src/renderer/models/sprites.ts) for the
 * 'solid' and 'dark' slot kinds. Keep in step with the shader if its lighting changes.
 */
function shadeDay(kind: string, nv: [number, number, number]): number {
  const l = [-0.46, -0.36, 0.81];
  const ll = Math.hypot(l[0], l[1], l[2]);
  const diff = Math.max(0, (nv[0] * l[0] + nv[1] * l[1] + nv[2] * l[2]) / ll);
  return kind === "dark" ? 0.62 + 0.4 * diff : 0.5 + 0.62 * diff + 0.08 * nv[2];
}

describe("Culture Station Seoul 284 roof tone", () => {
  it("renders the mansard as a warm mid slate grey, not blue-black", () => {
    const bytes = fs.readFileSync(`public/models/${SEOUL284_MODEL}.ldm`);
    const model = parseLdm(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    const slotIndex = model.slots.findIndex((s) => s.name === "roof");
    const roof = model.slots[slotIndex];
    expect(roof.kind).toBe("solid");
    const n = parseInt(roof.color.slice(1), 16);
    const base = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    // Not bluish: the official front photograph shows a warm grey (about #716d6c in sun).
    expect(base[2]).toBeLessThanOrEqual(base[0]);

    // Mean lit tone of the upward-facing roof faces, averaged over eight headings.
    const view = new DataView(model.vertices.buffer, model.vertices.byteOffset, model.vertices.byteLength);
    let sum = 0;
    let count = 0;
    for (let v = 0; v < model.vertexCount; v++) {
      const o = v * 10;
      if (view.getUint8(o + 9) !== slotIndex) continue;
      const nx = view.getInt8(o + 6);
      const ny = view.getInt8(o + 7);
      const nz = view.getInt8(o + 8);
      const nl = Math.hypot(nx, ny, nz) || 1;
      if (nz / nl < 0.2) continue; // faces seen from the house camera above
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4;
        const c = Math.cos(a);
        const s = Math.sin(a);
        const nv: [number, number, number] = [(nx * c + ny * s) / nl, (nx * s - ny * c) / nl, nz / nl];
        sum += shadeDay(roof.kind, nv);
        count++;
      }
    }
    expect(count).toBeGreaterThan(100);
    const luminance = (0.2126 * base[0] + 0.7152 * base[1] + 0.0722 * base[2]) * (sum / count);
    // Photo range: sunlit slope about 110, steep upper band about 88 (8-bit luma).
    expect(luminance).toBeGreaterThan(85);
    expect(luminance).toBeLessThan(140);
    // PR15's #76716e averaged about 111 here and still read as charcoal beside the brick in the
    // scene, so the follow-up base sits one step brighter (about 134 with #8e8985).
    expect(luminance).toBeGreaterThan(125);
  });
});
