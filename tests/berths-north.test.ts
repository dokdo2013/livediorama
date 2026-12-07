import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// Pages Functions are plain JS (no .d.ts); imports are typed `any` on purpose.
// @ts-ignore -- JS module without declarations
import * as north from "../functions/api/_berths_north.js";
// @ts-ignore -- JS module without declarations
import { selectActiveSlots } from "../functions/api/berths.js";

// Excerpts of the official pages read on 2026-12-07 (EUC-KR, re-saved as UTF-8).
const fixture = (name: string): string => readFileSync(`tests/fixtures/berths-north/${name}`, "utf8");

/** Live AIS positions of the same ships at their berths, 2026-12-07 (ais.openwaters.io). */
const AIS: Record<string, [number, number]> = {
  "SUNNY ROSE": [129.09377, 35.10608],
  "KAI HANG 5": [129.095015, 35.09427],
  "JAKARTA VOYAGER": [129.089433, 35.103434],
  "EASLINE DALIAN": [129.085002, 35.103538],
  "EASLINE KWANGYANG": [129.0768, 35.103223],
  "STAR CLIPPER": [129.069447, 35.106703],
};

function metres(a: [number, number], b: [number, number]): number {
  const dx = (a[0] - b[0]) * 111_320 * Math.cos((a[1] * Math.PI) / 180);
  const dy = (a[1] - b[1]) * 110_900;
  return Math.hypot(dx, dy);
}

describe("Busan North Port berth schedules", () => {
  it("reads BPT bitt windows from the berth plan", () => {
    const bitts = north.parseBptBitts(fixture("bpt-plan.html"));
    expect(bitts.get("KSRO-25")).toMatchObject({ side: "S", f: 1, e: 139 });
    expect(bitts.get("NSSK-22")).toMatchObject({ side: "P", f: 333, e: 476 });
    expect(bitts.size).toBe(5);
  });

  it("parses the BPT list and places ships on their real quay positions", () => {
    const bitts = north.parseBptBitts(fixture("bpt-plan.html"));
    const calls = north.parseBptSchedule(fixture("bpt-list.html"), bitts);
    expect(calls.map((c: { name: string }) => c.name)).toEqual([
      "HAKATA VOYAGER",
      "STAR SKIPPER",
      "KAI HANG 5",
      "JAKARTA VOYAGER",
      "EASLINE DALIAN",
      "SUNNY ROSE",
    ]);
    const byName = Object.fromEntries(calls.map((c: { name: string }) => [c.name, c]));
    const rose = byName["SUNNY ROSE"];
    expect(rose).toMatchObject({ terminal: "BPT", berth: "1", side: "S", carrier: "KMD", route: "PMX" });
    expect(rose.atb).toBe("2026-12-07T09:00:00+09:00");
    expect(rose.atd).toBe("2026-12-08T06:00:00+09:00");
    expect(rose.length).toBe(138);
    expect(rose.id).toBe("berth-BPT-1-SUNNYROSE");
    // Starboard-to on Sinseondae's west face: bow north, like the AIS heading (355).
    expect(Math.abs(rose.heading - 355.6)).toBeLessThan(1);
    expect(byName["STAR SKIPPER"].heading).toBeCloseTo(175.6, 0);
    // Gamman south face, starboard-to: bow west (AIS 269).
    expect(Math.abs(byName["EASLINE DALIAN"].heading - 270)).toBeLessThan(1);
    // Without a bitt window the berth centre and a size fallback are used.
    expect(byName["HAKATA VOYAGER"].length).toBe(165);
    for (const name of ["SUNNY ROSE", "KAI HANG 5", "JAKARTA VOYAGER", "EASLINE DALIAN"]) {
      const c = byName[name];
      // AIS antennas sit aft of the hull centre, so allow ~one half-length.
      expect(metres([c.lon, c.lat], AIS[name])).toBeLessThan(120);
    }
    for (const c of calls) expect(c).not.toHaveProperty("mmsi");
  });

  it("parses Hutchison Ports Busan berths, including Gamman 1 A/B", () => {
    expect(north.hbctBerthKey("3")).toBe("3");
    expect(north.hbctBerthKey("감만1")).toBe("G1");
    expect(north.hbctBerthKey("감만1 A")).toBe("G1A");
    expect(north.hbctBerthKey("°¨¸¸1 B")).toBe("G1B"); // byte-wise EUC-KR fallback
    const calls = north.parseHbctSchedule(fixture("hbct.html"));
    const byName = Object.fromEntries(calls.map((c: { name: string }) => [c.name, c]));
    expect(Object.keys(byName).sort()).toEqual(
      ["EASLINE KWANGYANG", "HONOR BRIGHT", "KMTC NAGOYA", "PROSRICH", "STAR CLIPPER", "VICTORY STAR"].sort()
    );
    expect(byName["EASLINE KWANGYANG"]).toMatchObject({ terminal: "HBCT", berth: "G1", carrier: "EAS", route: "SPX1" });
    expect(byName["HONOR BRIGHT"].berth).toBe("G1A");
    expect(byName["VICTORY STAR"].berth).toBe("G1B");
    expect(byName["STAR CLIPPER"].atb).toBe("2026-12-07T05:00:00+09:00");
    expect(byName["STAR CLIPPER"].atd).toBe("2026-12-08T05:00:00+09:00");
    // Sin-Gamman, starboard-to: bow north-west (AIS 304).
    expect(Math.abs(byName["STAR CLIPPER"].heading - 305.7)).toBeLessThan(1);
    for (const name of ["EASLINE KWANGYANG", "STAR CLIPPER"]) {
      const c = byName[name];
      expect(metres([c.lon, c.lat], AIS[name])).toBeLessThan(120);
    }
  });

  it("keeps placements on the quay's water side and clamps the bitt range", () => {
    const end = north.quayPlacement("sinseondae", 99_999, 0, "S");
    expect(end.lon).toBeCloseTo(129.09517, 4);
    expect(end.lat).toBeCloseTo(35.09389, 4);
    const off = north.quayPlacement("gamman", 500, 20, "P");
    expect(off.lat).toBeLessThan(35.1036); // water is south of the Gamman quay
    expect(off.heading).toBeCloseTo(90, 0);
    expect(north.quayPlacement("nowhere", 0, 0, "S")).toBeNull();
  });

  it("decodes EUC-KR or falls back to bytes without losing ASCII fields", () => {
    const bytes = new Uint8Array([0xb0, 0xa8, 0xb8, 0xb8, 0x31, 0x20, 0x41]); // "감만1 A"
    expect(north.hbctBerthKey(north.decodeKr(bytes))).toBe("G1A");
  });

  it("shows one call per Gamman 1 stretch (1, 1 A, 1 B share the quay)", () => {
    const calls = north.parseHbctSchedule(fixture("hbct.html"));
    const now = Date.parse("2026-12-07T09:30:00+09:00");
    const active = selectActiveSlots(calls, now);
    const gamman = active.filter((c: { berth: string }) => c.berth.startsWith("G"));
    expect(gamman.map((c: { name: string }) => c.name)).toEqual(["EASLINE KWANGYANG"]);
    expect(gamman[0].berthStatus).toBe("berthed");
    for (const c of active) expect(c).not.toHaveProperty("slot");
    expect(active.map((c: { berth: string }) => c.berth).sort()).toEqual(["1", "2", "3", "G1"]);
  });
});
