import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Gateboard, GateboardAircraft } from "../src/adapters/adsb-flights";
import { computeAviationHudCounts, gateboardSignature, isHeavyAircraft, matchGateAircraft, normalizeGateRef, parkingCacheKey } from "../src/renderer/diorama/gateboard";
import { AirportMapLayer, type AirportMapData } from "../src/renderer/airport-map-layer";
import { LocalProjection } from "../src/core/projection";
import { AIRLINE_LIVERIES, identifyAirline } from "../src/renderer/diorama/airline-liveries";

// The live boarding bridge a real board leg docks at. Every nullable column of
// the server schema (functions/api/_gateboard.js) is filled in, so a widened or
// narrowed field shows up as a typecheck error rather than a silent gap.
const leg = (gate: string, extra: Partial<GateboardAircraft> = {}): GateboardAircraft => ({
  ident: "KAL101", iata: "KE101", operator: "KE", registration: "HL7788", aircraftType: "B77W",
  terminal: "2", gate, since: "2026-12-07T10:00:00Z", until: "2026-12-07T13:00:00Z", status: "Arrived",
  ...extra,
});
const board = (parked: GateboardAircraft[]): Gateboard =>
  ({ airport: "RKSI", source: "flightaware", boardAgeSec: 30, parked, matches: parked.length });

describe("gateboard gate reference matching", () => {
  it("normalizes A11 case, whitespace and numeric padding without losing the concourse", () => {
    expect(normalizeGateRef(" a 011 ")).toBe("A11");
    expect(normalizeGateRef(null)).toBe("");
    expect(matchGateAircraft(" A11 ", [leg("a11")])?.ident).toBe("KAL101");
    expect(matchGateAircraft("11", [leg("A11")])).toBeNull();
  });

  it("prefers exact 508L/508R before unsuffixed 508 and never crosses left/right", () => {
    const left = leg("508L", { ident: "LEFT" }), right = leg("508R", { ident: "RIGHT" }), base = leg("508", { ident: "BASE" });
    expect(matchGateAircraft("508L", [right, base, left])).toBe(left);
    expect(matchGateAircraft("508R", [left, base, right])).toBe(right);
    expect(matchGateAircraft("508L", [right])).toBeNull();
    expect(matchGateAircraft("508", [left])?.ident).toBe("LEFT");
    expect(matchGateAircraft("508L", [base])?.ident).toBe("BASE");
  });

  it("chooses the newest duplicate leg, then by ident, and respects terminal evidence", () => {
    const older = leg("233", { since: "2026-12-07T09:00:00Z", ident: "KAL001" });
    const newer = leg("233", { since: "2026-12-07T11:00:00Z", ident: "KAL002" });
    expect(matchGateAircraft("233", [older, newer])).toBe(newer);
    expect(matchGateAircraft("233", [newer, older])).toBe(newer);
    const sameTime = leg("233", { since: "2026-12-07T11:00:00Z", ident: "AAL010" });
    expect(matchGateAircraft("233", [newer, sameTime])?.ident).toBe("AAL010");
    expect(matchGateAircraft("233", [{ ...newer, terminal: null }], "1")?.ident).toBe(newer.ident);
    expect(matchGateAircraft("233", [newer], "1")).toBeNull();
  });

  it("parks nothing for a gate the board does not list, or a missing ref", () => {
    expect(matchGateAircraft(undefined, [leg("508")])).toBeNull();
    expect(matchGateAircraft("", [leg("508")])).toBeNull();
    expect(matchGateAircraft("234", [leg("233")])).toBeNull();
    expect(matchGateAircraft("233", [])).toBeNull();
  });

  it("sizes the airframe from the board type, not from the seat count", () => {
    // The types the board actually reports today (A333, A35K) and the classic widebodies.
    for (const type of ["B77W", "A388", "A359", "B789", "B748", "A333", "A35K", "b77w"]) expect(isHeavyAircraft(type)).toBe(true);
    for (const type of ["A320", "A321", "B738", "B737", "A220", "E190", ""]) expect(isHeavyAircraft(type)).toBe(false);
  });

  it("invalidates the static bake on identity changes but not on feed age or order", () => {
    const a = leg("233"), b = leg("234", { ident: "AAR202" });
    expect(gateboardSignature(board([a, b]))).toBe(gateboardSignature({ ...board([b, a]), boardAgeSec: 900 }));
    for (const changed of [{ registration: "HL9999" }, { gate: "235" }, { aircraftType: "A388" },
      { operator: "AAR" }, { status: "Boarding" }, { terminal: "1" }, { ident: "KAL999" }]) {
      expect(gateboardSignature(board([a]))).not.toBe(gateboardSignature(board([{ ...a, ...changed }])));
    }
    expect(gateboardSignature(null)).not.toBe(gateboardSignature(board([a])));
    // The authority is part of the bake key: the same board draws a different apron live.
    expect(parkingCacheKey("board", board([a]))).not.toBe(parkingCacheKey("merged", board([a])));
  });
});

describe("Incheon gateboard docking", () => {
  const map = JSON.parse(readFileSync("public/scenes/incheon-airport/data/map-osm.json", "utf8")) as AirportMapData;
  const create = () => new AirportMapLayer(map, new LocalProjection(map.bbox));

  it("docks the board's real airframe at its mapped gate and restores the decorative plan when it goes", () => {
    const layer = create();
    const before = layer.standSnapshot();
    expect(before.length).toBeGreaterThan(20);
    // A stand the renderer labelled from a mapped gate node, so the board leg has somewhere true to go.
    const labelled = before.filter((s) => s.gateRef);
    expect(labelled.length).toBeGreaterThan(0);
    const target = labelled[0];
    const aircraft = leg(target.gateRef!, { registration: "HL7788", aircraftType: target.heavy ? "B77W" : "A321" });
    layer.setGateboard(board([aircraft]));

    const docked = layer.dockedAircraft();
    expect(docked).toEqual([aircraft]);
    const stand = layer.standSnapshot().find((s) => s.aircraft);
    expect(stand?.gateRef).toBe(target.gateRef);
    expect(stand?.occupied).toBe(true);
    // The airframe stays on the same gate: within one stand's reach of the planned centre,
    // allowing the setback search to pick a neighbouring slot for the board's airframe class.
    expect(Math.hypot((stand?.x ?? 0) - target.x, (stand?.y ?? 0) - target.y)).toBeLessThan(60);
    expect(stand?.livery).toEqual(AIRLINE_LIVERIES.KE);
    expect(layer.gateboardKey).toBe(parkingCacheKey("merged", board([aircraft])));

    layer.setGateboard(undefined);
    expect(layer.standSnapshot()).toEqual(before);
    expect(layer.dockedAircraft()).toEqual([]);
  });

  it("leaves the decorative plan untouched for unmatched gates and repeated empty boards", () => {
    const layer = create();
    const before = layer.standSnapshot();
    layer.setGateboard(board([leg("NOT-A-GATE"), leg("99999")]));
    expect(layer.standSnapshot()).toEqual(before);
    expect(layer.dockedAircraft()).toEqual([]);
    layer.setGateboard(null);
    layer.setGateboard(undefined);
    expect(layer.standSnapshot()).toEqual(before);
    expect(layer.gateboardKey).toBe(parkingCacheKey("merged", null));
  });

  it("parks each board airframe once even when two stands claim the same gate label", () => {
    const layer = create();
    const gate = layer.standSnapshot().find((s) => s.gateRef)!.gateRef!;
    // The same leg twice (a board can repeat a gate across terminals); only one stand may dock it.
    layer.setGateboard(board([leg(gate), leg(gate)]));
    expect(layer.dockedAircraft()).toHaveLength(1);
    // Two different airframes on the same gate still dock at most one stand, and never invent a second.
    layer.setGateboard(board([leg(gate, { ident: "KAL101" }), leg(gate, { ident: "AAR202", registration: "HL8001" })]));
    expect(layer.dockedAircraft()).toHaveLength(1);
  });
});

describe("live parking authority (no invented airframes)", () => {
  const map = JSON.parse(readFileSync("public/scenes/incheon-airport/data/map-osm.json", "utf8")) as AirportMapData;
  const create = () => new AirportMapLayer(map, new LocalProjection(map.bbox));

  it("parks only the board's airframes in live mode and leaves every other stand empty", () => {
    const layer = create();
    const decorativeBefore = layer.parkingSummary().decorative;
    expect(decorativeBefore).toBeGreaterThan(0);
    const gate = layer.standSnapshot().find((s) => s.gateRef)!.gateRef!;
    const aircraft = leg(gate);
    layer.setGateboard(board([aircraft]), { live: true });

    const summary = layer.parkingSummary();
    expect(summary.authority).toBe("board");
    expect(summary.docked).toEqual([aircraft]);
    expect(summary.decorative).toBe(0);
    // Nothing decorative survives, and no stand borrows a livery: only the board airframe is occupied.
    expect(layer.standSnapshot().filter((s) => s.decorative)).toHaveLength(0);
    expect(layer.standSnapshot().filter((s) => s.occupied)).toHaveLength(1);
  });

  it("leaves the apron empty, not filled with decorative aircraft, when the board is missing or source:none", () => {
    const layer = create();
    for (const missing of [null, undefined, { airport: "RKSI", source: "none", parked: [] } as Gateboard]) {
      layer.setGateboard(missing, { live: true });
      expect(layer.parkingSummary()).toEqual({ authority: "board", docked: [], decorative: 0 });
      expect(layer.standSnapshot().filter((s) => s.occupied)).toHaveLength(0);
    }
  });

  it("falls back to decorations when a live board matches no OSM gate, never to a neighbouring airframe", () => {
    const layer = create();
    const gate = layer.standSnapshot().find((s) => s.gateRef)!.gateRef!;
    layer.setGateboard(board([leg(gate)]), { live: true });
    // The matched stand keeps its board identity; the unmatched leg parks nothing.
    expect(layer.parkingSummary().docked).toHaveLength(1);
    layer.setGateboard(board([leg("NOT-A-GATE", { ident: "ETD822", registration: "A6-XWJ", aircraftType: "A35K" })]), { live: true });
    expect(layer.parkingSummary()).toEqual({ authority: "board", docked: [], decorative: 0 });
  });

  it("keeps replay (merged) parking as before and reports the live flip in the cache key", () => {
    const layer = create();
    const decorative = layer.standSnapshot();
    const mergedKey = layer.gateboardKey;
    layer.setLiveParking(true);
    expect(layer.parkingSummary().decorative).toBe(0);
    expect(layer.gateboardKey).not.toBe(mergedKey);
    layer.setLiveParking(false);
    expect(layer.standSnapshot()).toEqual(decorative);
    expect(layer.gateboardKey).toBe(mergedKey);
  });

  it("keeps the board's ident, type and registration untouched for HUD and labels", () => {
    const layer = create();
    const gate = layer.standSnapshot().find((s) => s.gateRef)!.gateRef!;
    const aircraft = leg(gate, { ident: "CES5041", iata: "MU5041", operator: "CES", registration: "B-1073", aircraftType: "A333", terminal: "1" });
    layer.setGateboard(board([aircraft]), { live: true });
    expect(layer.parkingSummary().docked[0]).toEqual(aircraft);
    expect(layer.standSnapshot().find((s) => s.aircraft)?.aircraft?.registration).toBe("B-1073");
  });
});

describe("board identity to airline livery", () => {
  it("resolves a board IATA flight number to the existing actual airline palette", () => {
    expect(identifyAirline("KE81")).toBe("KE");
    expect(identifyAirline("B6123")).toBe("B6");
    expect(identifyAirline("ZZ999")).toBeUndefined();
  });
});

describe("aviation HUD KPI count reconciliation", () => {
  it("includes live gateboard-docked aircraft in total and on-ground counts without double-counting ADS-B matches", () => {
    const docked = [
      leg("241", { ident: "KAL1406", iata: "KE1406", registration: "HL8589" }),
      leg("248", { ident: "KAL643", iata: "KE643", registration: "HL8208" }),
      leg("126", { ident: "CES268", iata: "MU268", registration: "B-1073" }),
    ];
    const flights = [
      { onGround: false, callsign: "KAL081", registration: "HL7614" },
      { onGround: true, callsign: "KAL1406", registration: "HL8589" },
      { onGround: true, callsign: "HL8208", registration: "HL-8208" },
      { onGround: true, callsign: "JNA186", registration: "HL8012" },
    ];
    const counts = computeAviationHudCounts(flights, docked);
    expect(counts).toEqual({
      total: 5,
      airborne: 1,
      onGround: 4,
      dockedCount: 3,
      adsbGroundOnlyCount: 1,
    });
    expect(counts.total).toBe(counts.airborne + counts.onGround);
  });
});
