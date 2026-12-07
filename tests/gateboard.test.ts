import { describe, expect, it } from "vitest";
// @ts-ignore -- Pages Functions are plain JS, without declarations
import { parkedAtGates, gateboardFromState } from "../functions/api/_gateboard.js";
// @ts-ignore -- Pages Functions are plain JS, without declarations
import { normalizeAirportBoard } from "../functions/api/_flightaware.js";

const NOW = Date.parse("2026-12-07T12:00:00Z");
const at = (hours: number) => new Date(NOW + hours * 3600000).toISOString();
const arrival = (extra: Record<string, unknown> = {}) => ({
  _boardDirection: "arrival", _ident: "KAL081", flightNumber: "KE81", operator: "KE",
  registration: "HL8208", aircraftType: "B77W", terminalDestination: "2", gateDestination: "233",
  actualIn: at(-0.5), status: "Arrived", ...extra,
});
const departure = (extra: Record<string, unknown> = {}) => ({
  _boardDirection: "departure", _ident: "KAL082", flightNumber: "KE82", operator: "KE",
  registration: "HL8209", aircraftType: "B77W", terminalOrigin: "2", gateOrigin: "234",
  scheduledOut: at(0.5), status: "Boarding", ...extra,
});

describe("FlightAware gateboard occupancy", () => {
  it("parks an arrival only after actual gate-in, not predicted arrival or touchdown", () => {
    expect(parkedAtGates([arrival()], NOW)).toEqual([{
      ident: "KAL081", iata: "KE81", operator: "KE", registration: "HL8208", aircraftType: "B77W",
      terminal: "2", gate: "233", since: at(-0.5), until: at(2.5), status: "Arrived",
    }]);
    expect(parkedAtGates([arrival({ actualIn: null, _actualOn: at(-0.1), estimatedIn: at(-0.1) })], NOW)).toEqual([]);
  });

  it("parks departures before gate-out, prioritizes estimates and never retains an actual departure", () => {
    expect(parkedAtGates([departure()], NOW)[0]).toMatchObject({ gate: "234", since: at(-1.5), until: at(0.5) });
    expect(parkedAtGates([departure({ scheduledOut: at(-1), estimatedOut: at(1) })], NOW)).toHaveLength(1);
    expect(parkedAtGates([departure({ actualOut: at(-0.1) }), departure({ _actualOff: at(-0.1) })], NOW)).toEqual([]);
    expect(parkedAtGates([departure({ scheduledOut: at(0) })], NOW)).toEqual([]);
  });

  it("chooses the newest occupancy at a duplicate terminal/gate, independently of board order", () => {
    const old = arrival({ _ident: "OLD001", registration: "OLD", actualIn: at(-2) });
    expect(parkedAtGates([old, arrival()], NOW).map((entry: { ident: string }) => entry.ident)).toEqual(["KAL081"]);
    expect(parkedAtGates([arrival(), old], NOW).map((entry: { ident: string }) => entry.ident)).toEqual(["KAL081"]);
    expect(parkedAtGates([arrival(), arrival({ terminalDestination: "1", _ident: "OTHER1", registration: "OTHER" })], NOW)).toHaveLength(2);
  });

  it("excludes past/future legs, missing gates, invalid dates, cancelled and diverted flights", () => {
    expect(parkedAtGates([
      arrival({ actualIn: at(-4) }), arrival({ actualIn: at(0.1) }), arrival({ actualIn: "invalid" }),
      departure({ scheduledOut: at(-0.1) }), departure({ scheduledOut: at(3) }),
      arrival({ gateDestination: null }), departure({ cancelled: true }), arrival({ diverted: true }), null,
    ], NOW)).toEqual([]);
    expect(parkedAtGates(null, NOW)).toEqual([]);
  });

  it("ends an arrival when its airframe leaves, without joining on a reused callsign", () => {
    expect(parkedAtGates([arrival(), departure({ registration: "HL-8208", actualOut: at(-0.1) })], NOW)).toEqual([]);
    expect(parkedAtGates([arrival(), departure({ _ident: "KAL081", actualOut: at(-0.1) })], NOW)).toHaveLength(1);
    const parked = parkedAtGates([arrival(), departure({ registration: "HL8208" })], NOW);
    expect(parked).toHaveLength(1);
    expect(parked[0].until).toBe(at(0.5));
  });

  it("limits unique occupied gates to 120", () => {
    const legs = Array.from({ length: 150 }, (_, i) => departure({ _ident: `TEST${i}`, registration: `REG${i}`, gateOrigin: String(i) }));
    expect(parkedAtGates(legs, NOW)).toHaveLength(120);
  });

  it("keeps normalized board direction private and emits a complete public schema", () => {
    const legs = normalizeAirportBoard({ arrivals: [{ ident: "KAL081", origin: { code_icao: "KJFK" }, destination: { code_icao: "RKSI" },
      ident_iata: "KE81", operator_iata: "KE", registration: "HL8208", aircraft_type: "B77W", terminal_destination: "2", gate_destination: "233", actual_in: at(-0.5), status: "Arrived" }] });
    expect(legs[0]._boardDirection).toBe("arrival");
    expect(gateboardFromState("RKSI", { status: "ok", fetchedAt: NOW - 60000, legs }, NOW)).toEqual({
      airport: "RKSI", source: "flightaware", boardAgeSec: 60, matches: 1, parked: parkedAtGates([arrival()], NOW),
    });
  });

  it("uses pre-migration cached boards and degrades to none on empty or failed boards", () => {
    expect(gateboardFromState("RKSI", { status: "ok", fetchedAt: NOW, legs: [arrival({ _boardDirection: undefined, destination: { icao: "RKSI" } })] }, NOW).matches).toBe(1);
    for (const state of [null, { status: "empty", legs: [] }, { status: "http_429", fetchedAt: NOW, legs: [arrival()] }]) {
      expect(gateboardFromState("RKSI", state, NOW)).toEqual({ airport: "RKSI", source: "none", parked: [] });
    }
  });
});
