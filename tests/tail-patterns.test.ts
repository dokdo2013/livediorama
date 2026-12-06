import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { AIRLINE_LIVERIES, drawTailPattern, type AirlineId } from "../src/renderer/diorama/airline-liveries";

/**
 * Airport scenes add tail patterns in numbered blocks (Changi 13-14, GRU 15-17, Istanbul 18-20).
 * Each id must reach its own GPU shader branch and its own Canvas branch: a trailing catch-all
 * `else` in one block would paint every later airline with the previous scene's mark.
 */
const KEYWORDS: Partial<Record<string, string>> = {
  SQ: "Singapore", TR: "Scoot", TK: "Turkish", PC: "Pegasus", VF: "AJet", LA: "LATAM", G3: "GOL", AD: "Azul",
};
const ids = (Object.keys(KEYWORDS) as string[]).filter((id) => id in AIRLINE_LIVERIES) as AirlineId[];

/** The fragment shader's pattern chain as [condition, branch comment] in source order. */
function shaderBranches(): Array<{ test: (p: number) => boolean; label: string }> {
  const src = fs.readFileSync("src/renderer/models/sprites.ts", "utf8");
  const body = src.slice(src.indexOf("vec3 ink = uTailBase;"), src.indexOf("float shade = uNight"));
  return body.split("\n")
    .map((l) => l.match(/^\s*(?:\}\s*)?(?:else\s+)?if \((.*uPattern.*)\) \{\s*(?:\/\/\s*(.*))?$/))
    .filter((m): m is RegExpMatchArray => Boolean(m))
    .map((m) => ({ test: new Function("uPattern", `return ${m[1]};`) as (p: number) => boolean, label: m[2] ?? "" }));
}

function canvasSignature(pattern: number): string {
  const calls: string[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (_t, key: string) => (...args: unknown[]) => { calls.push(`${key}(${args.length})`); },
    set: (_t, key: string, value: unknown) => { calls.push(`${key}=${String(value)}`); return true; },
  }) as unknown as CanvasRenderingContext2D;
  drawTailPattern(ctx, pattern, 0, 0, 10, 10, "#123456", "#abcdef");
  return calls.join(";");
}

describe("Scene tail patterns do not swallow each other", () => {
  it("gives every scene airline its own pattern number", () => {
    const patterns = ids.map((id) => AIRLINE_LIVERIES[id].pattern);
    expect(new Set(patterns).size).toBe(patterns.length);
    for (const p of patterns) expect(p).toBeGreaterThan(12); // older carriers keep 1-12
    expect(AIRLINE_LIVERIES.TK.pattern).toBe(18);
    expect(AIRLINE_LIVERIES.PC.pattern).toBe(19);
    expect(AIRLINE_LIVERIES.VF.pattern).toBe(20);
  });

  it("routes each pattern to its own shader branch, and unassigned ids to none", () => {
    const branches = shaderBranches();
    expect(branches.length).toBeGreaterThan(12);
    for (const id of ids) {
      const hit = branches.find((b) => b.test(AIRLINE_LIVERIES[id].pattern));
      expect(hit?.label, id).toContain(KEYWORDS[id]!);
    }
    // No catch-all: an id past the last block paints a plain fin.
    expect(branches.find((b) => b.test(99))).toBeUndefined();
  });

  it("draws a distinct Canvas fallback for every scene pattern", () => {
    const sigs = ids.map((id) => canvasSignature(AIRLINE_LIVERIES[id].pattern));
    expect(new Set(sigs).size).toBe(sigs.length);
    const plain = canvasSignature(99);
    for (const s of sigs) expect(s).not.toBe(plain);
  });
});
