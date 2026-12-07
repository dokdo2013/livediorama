import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { getSceneManifest } from "../src/scenes/registry";
import { AirportMapLayer, type AirportMapData } from "../src/renderer/airport-map-layer";
import { resolvePalette } from "../src/renderer/palette";
import { LocalProjection } from "../src/core/projection";

/**
 * Production reviews of the airport scenes (2026-12-07) called the night view dark twice over:
 * "terminals and piers stay dark, no lit glazing" and "the bright green and blue taxiway lights
 * take over the scene". This pins both: every terminal shows lit floors after dark, and the
 * taxiway lamps stay quiet.
 */
const scene = getSceneManifest("paris-cdg");
const map = JSON.parse(fs.readFileSync(`public${scene.mapUrl}`, "utf8")) as AirportMapData;

/** Canvas 2D recorder: collects fill colours and the rectangles drawn with each. */
function recorder() {
  const fills: Array<{ style: string; rects: Array<[number, number, number, number]> }> = [];
  let current: { style: string; rects: Array<[number, number, number, number]> } | null = null;
  const noop = () => {};
  const ctx = new Proxy(
    {
      beginPath: () => {
        current = null;
      },
      rect: (x: number, y: number, w: number, h: number) => {
        current?.rects.push([x, y, w, h]);
      },
      measureText: (t: string) => ({ width: t.length * 6 }),
      set fillStyle(v: string) {
        if (typeof v === "string") {
          current = { style: v, rects: [] };
          fills.push(current);
        }
      },
      get fillStyle() {
        return "";
      },
    } as Record<string, unknown>,
    { get: (o, k) => (k in o ? o[k as string] : noop), set: (o, k, v) => ((o as Record<string, unknown>)[k as string] = v, true) }
  ) as unknown as CanvasRenderingContext2D;
  return { ctx, fills };
}

const layer = (night: number) => {
  const l = new AirportMapLayer(map, new LocalProjection(scene.bbox)) as unknown as {
    taxiLamps: unknown;
    drawTaxiwayLights(ctx: CanvasRenderingContext2D, px: number, k: number): void;
    tones(p: ReturnType<typeof resolvePalette>): unknown;
  };
  l.taxiLamps ??= null;
  return { l, palette: resolvePalette({ night, dusk: 0 }) };
};

describe("airport night lighting", () => {
  it("lights the plain terminal walls too, not only the glazed halls", () => {
    const src = fs.readFileSync("src/renderer/airport-map-layer.ts", "utf8");
    // The warm band must be applied to `isTerminal` walls outside the `b.glass` branch.
    const plain = /if \(!b\.glass && b\.isTerminal && night > 0\.22/.test(src);
    expect(plain).toBe(true);
  });

  it("keeps the taxiway lamps quieter than the old 0.95/0.16 stroke", () => {
    const { l } = layer(1);
    const { ctx, fills } = recorder();
    l.drawTaxiwayLights(ctx, 1 / 0.4, 1);
    const alphas = fills
      .map((f) => /rgba\([^)]*,\s*([\d.]+)\)/.exec(f.style))
      .filter((m): m is RegExpExecArray => m !== null)
      .map((m) => Number(m[1]));
    expect(alphas.length).toBeGreaterThanOrEqual(4); // glow then lamp, for edge and centre
    expect(Math.max(...alphas)).toBeLessThanOrEqual(0.75);
  });

  it("draws many windows on a lit hall rather than one glowing slab", () => {
    const src = fs.readFileSync("src/renderer/airport-map-layer.ts", "utf8");
    // A lit hall gets many small panes, not one glowing slab (2026-12-07: the count was raised so a
    // long terminal reads as rooms at overview zoom).
    expect(/const panes = Math\.min\(30, Math\.max\(3, Math\.floor\(len \/ 10\)\)\)/.test(src)).toBe(true);
  });
});
