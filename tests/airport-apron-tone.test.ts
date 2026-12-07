import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { getSceneManifest } from "../src/scenes/registry";
import { AirportMapLayer, type AirportMapData } from "../src/renderer/airport-map-layer";
import { resolvePalette } from "../src/renderer/palette";
import { LocalProjection } from "../src/core/projection";

/**
 * Apron concrete is neutral grey in real imagery. Esri World Imagery samples of the aprons at
 * SFO, ICN, DXB and LHR average #9B9D95, #A4A799, #9EA499 and #939E90: red, green and blue within
 * a few counts of each other. The renderer used #E3BE9F, a warm salmon that every fidelity review
 * read as the wrong surface, so this pins the day tone to a near-neutral grey.
 */
const scene = getSceneManifest("singapore-changi");
const map = JSON.parse(fs.readFileSync(`public${scene.mapUrl}`, "utf8")) as AirportMapData;

function tones(night: number) {
  const layer = new AirportMapLayer(map, new LocalProjection(scene.bbox)) as unknown as {
    tones(palette: ReturnType<typeof resolvePalette>): { apron: string; apronEdge: string; land: string };
  };
  return layer.tones(resolvePalette({ night, dusk: 0 }));
}

/** mixHex returns "rgb(r,g,b)"; accept either that or plain hex. */
function rgb(colour: string): [number, number, number] {
  const c = colour.trim();
  const rgbMatch = /^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/i.exec(c);
  if (rgbMatch) return [Number(rgbMatch[1]), Number(rgbMatch[2]), Number(rgbMatch[3])];
  const hexMatch = /^#?([0-9a-f]{6})$/i.exec(c);
  if (!hexMatch) throw new Error(`not a colour: ${colour}`);
  const n = parseInt(hexMatch[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Largest minus smallest channel: 0 is a true neutral grey. */
function chroma([r, g, b]: [number, number, number]): number {
  return Math.max(r, g, b) - Math.min(r, g, b);
}

describe("airport apron concrete colour", () => {
  it("draws the day apron as neutral grey concrete, not warm salmon", () => {
    const t = tones(0);
    const apron = rgb(t.apron);
    const edge = rgb(t.apronEdge);
    expect(apron[0]).toBeGreaterThan(190); // light concrete, not asphalt
    expect(chroma(apron)).toBeLessThanOrEqual(12);
    expect(chroma(edge)).toBeLessThanOrEqual(12);
    // The old salmon tone had 68 counts between red and blue; nothing near that may come back.
    expect(apron[0] - apron[2]).toBeLessThan(20);
    expect(edge[0] - edge[2]).toBeLessThan(20);
  });

  it("stays grey after dusk and is replaced by the night tone at night", () => {
    const dusk = rgb(tones(0.4).apron);
    expect(chroma(dusk)).toBeLessThanOrEqual(24);
    const night = rgb(tones(1).apron);
    expect(night[0] + night[1] + night[2]).toBeLessThan(apronSum());
    function apronSum() {
      const a = rgb(tones(0).apron);
      return a[0] + a[1] + a[2];
    }
  });
});
