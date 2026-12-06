import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { parseLdm } from "../src/renderer/models/ldm";
import { BUS_LIVERIES, RAIL_LIVERIES } from "../src/renderer/diorama/rail-liveries";

function slotsOf(name: string): Set<string> {
  const file = path.resolve(__dirname, `../public/models/${name}.ldm`);
  const buf = fs.readFileSync(file);
  const model = parseLdm(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  return new Set(model.slots.map((s) => s.name));
}

/** Keys the renderer passes in `colors` for each vehicle family. */
const RAIL_COLOR_KEYS = ["body", "belt", "stripe", "nose", "roof"] as const;
const BUS_COLOR_KEYS = ["body", "accent", "roof"] as const;

describe("livery colours land on real model slots", () => {
  it("rail models expose every slot the rail livery writes", () => {
    // A misspelled slot name would be silently ignored by the baker and the livery would
    // simply not appear, so the contract is asserted against the shipped .ldm headers.
    for (const model of ["train-shinkansen-car", "train-shinkansen-end", "train-emu-car", "train-emu-end", "train-metro-car", "train-metro-end", "train-ktx-car", "train-ktx-power", "train-coach", "train-loco"]) {
      const slots = slotsOf(model);
      for (const key of RAIL_COLOR_KEYS) expect(slots.has(key), `${model} needs slot ${key}`).toBe(true);
    }
  });

  it("coach models expose every slot the coach livery writes", () => {
    for (const model of ["bus-coach", "bus-city"]) {
      const slots = slotsOf(model);
      for (const key of BUS_COLOR_KEYS) expect(slots.has(key), `${model} needs slot ${key}`).toBe(true);
    }
  });

  it("keeps the belt band between the waist stripe and the roof on every rail car", () => {
    // The two-tone look depends on this ordering. It is a property of the baked geometry,
    // so it is checked here rather than assumed from the Blender script.
    for (const model of ["train-shinkansen-car", "train-shinkansen-end", "train-emu-car", "train-metro-car", "train-coach"]) {
      const file = path.resolve(__dirname, `../public/models/${model}.ldm`);
      const buf = fs.readFileSync(file);
      const m = parseLdm(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
      const STRIDE = 10;
      const sizeZ = m.max[2] - m.min[2];
      const zRange = new Map<number, { lo: number; hi: number }>();
      for (let i = 0; i < m.vertexCount; i++) {
        const o = i * STRIDE;
        // Vertex positions are signed i16 quantised to the header bounds (see ldm.ts).
        const raw = m.vertices[o + 4] | (m.vertices[o + 5] << 8);
        const qz = raw >= 0x8000 ? raw - 0x10000 : raw;
        const z = m.min[2] + ((qz + 32767) / 65534) * sizeZ;
        const slot = m.vertices[o + 9];
        const cur = zRange.get(slot);
        zRange.set(slot, cur ? { lo: Math.min(cur.lo, z), hi: Math.max(cur.hi, z) } : { lo: z, hi: z });
      }
      const index = (name: string) => m.slots.findIndex((s) => s.name === name);
      const belt = zRange.get(index("belt"));
      const stripe = zRange.get(index("stripe"));
      const roof = zRange.get(index("roof"));
      expect(belt, `${model} belt`).toBeDefined();
      expect(stripe, `${model} stripe`).toBeDefined();
      expect(roof, `${model} roof`).toBeDefined();
      // The upper-body band starts at the stripe and reaches further up the body than it does.
      expect(belt!.lo, `${model} belt starts at the stripe`).toBeGreaterThanOrEqual(stripe!.lo - 0.05);
      expect(belt!.hi, `${model} belt reaches above the stripe`).toBeGreaterThan(stripe!.hi);
      // ...and it does not swallow the roof.
      expect(belt!.hi, `${model} belt stays under the roof`).toBeLessThanOrEqual(roof!.hi + 0.05);
    }
  });

  it("has a livery entry for every rail family the model picker can name", () => {
    // railModel() maps a line code to one of these families; a family with no body paint
    // would draw as the model's raw material colour.
    const families = ["shinkansen", "emu", "metro", "ktx", "loco"];
    for (const family of families) {
      const exists =
        fs.existsSync(path.resolve(__dirname, `../public/models/train-${family}-car.ldm`)) ||
        fs.existsSync(path.resolve(__dirname, `../public/models/train-${family}-end.ldm`)) ||
        fs.existsSync(path.resolve(__dirname, `../public/models/train-${family}.ldm`));
      expect(exists, family).toBe(true);
    }
    // The two-tone entries are exactly the ones that paint an upper body.
    const twoTone = Object.entries(RAIL_LIVERIES as Record<string, { belt?: string; body: string }>).filter(([, l]) => l.belt && l.belt !== l.body);
    expect(twoTone.map(([id]) => id).sort()).toEqual(["e5", "e6", "e7", "eurostar", "lner", "mugunghwa"]);
    // Coaches never use `belt`; their two-tone split uses the `roof` slot instead.
    for (const livery of Object.values(BUS_LIVERIES as Record<string, { belt?: string }>)) expect(livery.belt).toBeUndefined();
  });
});
