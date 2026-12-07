import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Gateboard, GateboardAircraft } from "../src/adapters/adsb-flights";
import { gateboardSignature, matchGateAircraft, normalizeGateRef } from "../src/renderer/diorama/gateboard";
import { AirportMapLayer, type AirportMapData } from "../src/renderer/airport-map-layer";
import { LocalProjection } from "../src/core/projection";
import { AIRLINE_LIVERIES, identifyAirline } from "../src/renderer/diorama/airline-liveries";

const leg = (gate: string, since = "2026-12-07T10:00:00Z", ident = "KAL101"): GateboardAircraft =>
  ({ gate, since, ident, aircraftType: "B77W", registration: "HL7788", operator: "Korean Air" });
const board = (parked: GateboardAircraft[]): Gateboard => ({ airport: "RKSI", source: "flightaware", parked });

describe("gateboard gate reference matching", () => {
  it("normalizes A11 case, whitespace and numeric padding without losing the concourse", () => {
    expect(normalizeGateRef(" a 011 ")).toBe("A11");
    expect(matchGateAircraft(" A11 ", [leg("a11")])?.ident).toBe("KAL101");
    expect(matchGateAircraft("11", [leg("A11")])).toBeNull();
  });
  it("prefers exact 508L/508R before unsuffixed 508 and never crosses left/right", () => {
    const left = leg("508L"), right = leg("508R"), base = leg("508");
    expect(matchGateAircraft("508L", [right, base, left])).toBe(left);
    expect(matchGateAircraft("508R", [left, base, right])).toBe(right);
    expect(matchGateAircraft("508L", [right])).toBeNull();
    expect(matchGateAircraft("508", [left])).toBe(left);
    expect(matchGateAircraft("508L", [base])).toBe(base);
  });
  it("chooses the latest duplicate leg and respects terminal evidence", () => {
    const old = leg("A11"), fresh = leg("A11", "2026-12-07T11:00:00Z", "KAL102");
    expect(matchGateAircraft("A11", [fresh, old])).toBe(fresh);
    expect(matchGateAircraft("A11", [{ ...fresh, terminal: "2" }], "1")).toBeNull();
  });
  it("resolves board IATA flight numbers to the existing actual airline palette", () => {
    expect(identifyAirline("KE81")).toBe("KE");
    expect(identifyAirline("B6123")).toBe("B6");
    expect(identifyAirline("ZZ999")).toBeUndefined();
  });
  it("returns null for missing and unmatched gate references", () => {
    expect(matchGateAircraft(undefined, [leg("508")])).toBeNull();
    expect(matchGateAircraft("A12", [leg("A11")])).toBeNull();
  });
  it("invalidates identity changes but not feed age or board ordering", () => {
    const a = leg("1"), b = leg("2");
    expect(gateboardSignature(board([a, b]))).toBe(gateboardSignature({ ...board([b, a]), boardAgeSec: 90 }));
    for (const changed of [{ registration: "HL9999" }, { gate: "3" }, { aircraftType: "A388" }, { operator: "Asiana" }, { status: "departed" }]) {
      expect(gateboardSignature(board([a]))).not.toBe(gateboardSignature(board([{ ...a, ...changed }])));
    }
  });
});

describe("Incheon gateboard renderer integration", () => {
  const map = JSON.parse(readFileSync("public/scenes/incheon-airport/data/map-osm.json", "utf8")) as AirportMapData;
  const create = () => new AirportMapLayer(map, new LocalProjection(map.bbox));
  // Inspect planned geometry, not canvas pixels. No browser/model loading required.
  const snapshot = (layer: AirportMapLayer) => JSON.parse(JSON.stringify(layer)) as {
    stands: Array<{ gateRef?: string; occupied: boolean; x: number; y: number; heavy: boolean; aircraft?: GateboardAircraft; livery: unknown }>;
    parkedStands: Array<{ gateRef?: string; aircraft?: GateboardAircraft; heavy: boolean; livery: unknown }>;
    bridgeLines: unknown[]; groundOccupied: unknown[]; standPaint: unknown[];
  };
  it("docks a real identity at its mapped gate and restores decorative geometry when the board disappears", () => {
    const layer = create();
    const before = snapshot(layer);
    const stand = before.stands.find((s) => s.gateRef);
    expect(stand).toBeDefined();
    const aircraft = { ...leg(stand!.gateRef!), aircraftType: stand!.heavy ? "B77W" : "A321" };
    layer.setGateboard(board([aircraft]));
    const docked = snapshot(layer).parkedStands.filter((s) => s.aircraft);
    expect(docked).toHaveLength(1);
    expect(docked[0].gateRef).toBe(stand!.gateRef);
    expect(docked[0].aircraft?.registration).toBe("HL7788");
    expect(docked[0].livery).toEqual(AIRLINE_LIVERIES.KE);
    expect(layer.gateboardKey).toBe(gateboardSignature(board([aircraft])));
    layer.setGateboard(undefined);
    expect(snapshot(layer)).toEqual(before);
  });
  it("keeps decorative stands unchanged for unmatched gates and repeated missing boards", () => {
    const layer = create();
    const before = snapshot(layer);
    layer.setGateboard(board([leg("NOT-A-REAL-GATE")]));
    const after = snapshot(layer);
    expect(after.stands).toEqual(before.stands);
    expect(after.parkedStands).toEqual(before.parkedStands);
    expect(after.bridgeLines).toEqual(before.bridgeLines);
    layer.setGateboard(null);
    layer.setGateboard(null);
    expect(snapshot(layer)).toEqual(before);
  });
});
