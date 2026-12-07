import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-ignore -- Pages Functions are plain JS
import { iataSubtypeToIcao, iataToIcaoFlight, incheonTerminalLabel, incheonTimeWindowKst, mergeGateboards, parseIncheonGateboard, parseIncheonScheduleMs } from "../functions/api/_incheon_flights.js";
// @ts-ignore -- Pages Functions are plain JS
import { legsForAirportFromLookup, mergeBoardLegs, normalizeFaFlight } from "../functions/api/_flightaware.js";
// @ts-ignore -- Pages Functions are plain JS
import { gateboardFromState } from "../functions/api/_gateboard.js";
import { LocalProjection } from "../src/core/projection";
import { AirportMapLayer, type AirportMapData } from "../src/renderer/airport-map-layer";
import { SCENE_MAP } from "../src/scenes/registry";

// 2026-12-07 14:15 KST == 2026-12-07 05:15 UTC
const NOW_UTC = Date.parse("2026-12-07T05:15:00Z");

describe("Incheon Official OpenAPI (IIAC data.go.kr) gateboard", () => {
  it("converts IATA flight IDs to ICAO callsigns for authentic livery and FlightAware matching", () => {
    expect(iataToIcaoFlight("KE750")).toEqual({ iata: "KE750", ident: "KAL750", operator: "KE" });
    expect(iataToIcaoFlight("7C1811")).toEqual({ iata: "7C1811", ident: "JJA1811", operator: "7C" });
    expect(iataToIcaoFlight("VN433Y")).toEqual({ iata: "VN433", ident: "HVN433Y", operator: "VN" });
    expect(iataToIcaoFlight("AF264")).toEqual({ iata: "AF264", ident: "AFR264", operator: "AF" });
  });

  it("maps IIAC terminal codes and gate numbers to T1, Concourse, and T2", () => {
    expect(incheonTerminalLabel("P01", "28")).toBe("1");
    expect(incheonTerminalLabel("P02", "124")).toBe("Concourse");
    expect(incheonTerminalLabel("P03", "241")).toBe("2");
    expect(incheonTerminalLabel("", "261")).toBe("2");
    expect(incheonTerminalLabel("", "118")).toBe("Concourse");
    expect(incheonTerminalLabel("", "12")).toBe("1");
  });

  it("handles KST time window and midnight crossing accurately", () => {
    expect(incheonTimeWindowKst(NOW_UTC)).toEqual({ searchDate: "20261207", fromTime: "1115", toTime: "1615" });
    // 00:15 KST reading a 23:55 KST arrival from 20 min earlier
    const pastMidnight = Date.parse("2026-12-07T15:15:00Z"); // 2026-12-08 00:15 KST
    const arrMs = parseIncheonScheduleMs("2355", pastMidnight);
    expect(pastMidnight - arrMs).toBe(20 * 60 * 1000);
  });

  it("maps IIAC statusOfAllFltDeOdp IATA 3-char subtypes to exact ICAO 4-char 3D aircraft models", () => {
    expect(iataSubtypeToIcao("74N")).toBe("B748");
    expect(iataSubtypeToIcao("74Y")).toBe("B744");
    expect(iataSubtypeToIcao("77F")).toBe("B77L");
    expect(iataSubtypeToIcao("77W")).toBe("B77W");
    expect(iataSubtypeToIcao("388")).toBe("A388");
    expect(iataSubtypeToIcao("359")).toBe("A359");
    expect(iataSubtypeToIcao("32Q")).toBe("A21N");
    expect(iataSubtypeToIcao("7M8")).toBe("B38M");
    expect(iataSubtypeToIcao("76F")).toBe("B763");
    expect(iataSubtypeToIcao("75F")).toBe("B752");
  });

  it("parses statusOfAllFltDeOdp passenger + cargo feeds with real aircraftType, registration, fstandPosition, and Korean remarks", () => {
    const depItems = [
      {
        flightId: "KE1406", airline: "대한항공", airportCode: "NRT", terminalId: "P03",
        fstandPosition: "241", gateNumber: "241", remark: "탑승중", passengerOrCargo: "Passenger",
        scheduleDatetime: "202612071445", estimatedDatetime: "202612071450", codeshare: "Master",
        aircraftSubtype: "32Q", aircraftRegNo: "HL8589",
      },
      {
        flightId: "C84096", airline: "카고룩스 이탈리아 항공", airportCode: "MXP", terminalId: "C01",
        fstandPosition: null, gateNumber: "626", remark: "", passengerOrCargo: "Cargo",
        scheduleDatetime: "202612071530", estimatedDatetime: "202612071540", codeshare: "Master",
        aircraftSubtype: "74Y", aircraftRegNo: "LXUCV",
      },
      {
        flightId: "YG9052", airline: "원통화물항공", airportCode: "HGH", terminalId: "C01",
        fstandPosition: null, gateNumber: "628", remark: "출발", passengerOrCargo: "Cargo",
        scheduleDatetime: "202612071410", estimatedDatetime: "202612071411", codeshare: "Master",
        aircraftSubtype: "75F", aircraftRegNo: "B222F",
      },
    ];
    const arrItems = [
      {
        flightId: "KE8256", airline: "대한항공", airportCode: "ATL", terminalId: "C01",
        fstandPosition: null, gateNumber: "603", remark: "도착", passengerOrCargo: "Cargo",
        scheduleDatetime: "202612071330", estimatedDatetime: "202612071325", codeshare: "Master",
        aircraftSubtype: "74N", aircraftRegNo: "HL7610",
      },
      {
        flightId: "FX029", airline: "페덱스", airportCode: "IND", terminalId: "C02",
        fstandPosition: null, gateNumber: "630", remark: "착륙", passengerOrCargo: "Cargo",
        scheduleDatetime: "202612071413", estimatedDatetime: "202612071414", codeshare: "Master",
        aircraftSubtype: "77F", aircraftRegNo: "N857FD",
      },
    ];
    const board = parseIncheonGateboard(depItems, arrItems, NOW_UTC);
    expect(board.parked.map((p: { ident: string; gate: string; aircraftType: string; registration: string }) =>
      `${p.ident}@${p.gate}:${p.aircraftType}:${p.registration}`)).toEqual([
      "KAL1406@241:A21N:HL8589",
      "ICV4096@626:B744:LXUCV",
      "KAL8256@603:B748:HL7610",
    ]);
    expect(board.parked[1].terminal).toBe("Cargo 1");
    expect(board.taxiing?.map((t: { ident: string; direction: string; gate: string; aircraftType: string }) =>
      `${t.ident}:${t.direction}@${t.gate}:${t.aircraftType}`)).toEqual([
      "HYT9052:outbound@628:B752",
      "FDX029:inbound@630:B77L",
    ]);
  });

  it("docks real cargo flights on Incheon OSM remoteStands (603, 626) with zero decorative fakes and taxiway anchors", () => {
    const mapData = JSON.parse(
      readFileSync(new URL("../public/scenes/incheon-airport/data/map-osm.json", import.meta.url), "utf8"),
    ) as AirportMapData;
    expect(mapData.layers.gates).toHaveLength(150);
    expect((mapData.layers.remoteStands ?? []).length).toBeGreaterThanOrEqual(80);
    const layer = new AirportMapLayer(mapData, new LocalProjection(SCENE_MAP["incheon-airport"].bbox));
    layer.setGateboard({
      airport: "RKSI",
      source: "flightaware+incheon",
      parked: [
        { ident: "KAL8256", iata: "KE8256", operator: "KE", registration: "HL7610", aircraftType: "B748", terminal: "Cargo 1", gate: "603", since: "2026-12-07T04:00:00Z", until: "2026-12-07T08:00:00Z", status: "Cargo Arrived ← ATL" },
        { ident: "ICV4096", iata: "C84096", operator: "C8", registration: "LXUCV", aircraftType: "B744", terminal: "Cargo 1", gate: "626", since: "2026-12-07T04:00:00Z", until: "2026-12-07T08:00:00Z", status: "Cargo Loading → MXP" },
      ],
      matches: 2,
    }, { live: true });
    const docked = layer.dockedAircraft();
    expect(docked.map((d) => `${d.ident}@${d.gate}`)).toEqual(["KAL8256@603", "ICV4096@626"]);
    expect(layer.parkingSummary().decorative).toBe(0);
    const anchors = layer.standAnchors();
    expect(anchors.has("603")).toBe(true);
    expect(anchors.has("626")).toBe(true);
    expect(anchors.has("367")).toBe(true);
  });

  it("parses real operating flights, filters codeshare slaves & departed planes, and lets active departures beat older arrivals", () => {
    const depItems = [
      // Active boarding master at Gate 241
      { flightId: "KE1406", airline: "KOREAN AIRLINES", airportCode: "NRT", terminalId: "P03", gatenumber: "241", remark: "Boarding", scheduleDateTime: "1445", estimatedDateTime: "1450", codeshare: "Master" },
      // Codeshare slave on same gate — must be ignored
      { flightId: "DL7840", airline: "DELTA", airportCode: "NRT", terminalId: "P03", gatenumber: "241", remark: "Boarding", scheduleDateTime: "1445", estimatedDateTime: "1450", codeshare: "Slave" },
      // Already departed — must be excluded
      { flightId: "TW613", airline: "TWAY", airportCode: "SHE", terminalId: "P02", gatenumber: "105", remark: "Departure", scheduleDateTime: "1300", estimatedDateTime: "1305", codeshare: "Master" },
      // Far future departure (>2h away) — must be excluded
      { flightId: "OZ202", airline: "ASIANA", airportCode: "LAX", terminalId: "P01", gatenumber: "42", remark: "Check-in", scheduleDateTime: "1900", estimatedDateTime: "1900", codeshare: "Master" },
    ];
    const arrItems = [
      // Older arrival on Gate 241 — active departure KE1406 must win Gate 241
      { flightId: "LJ264", airline: "JIN AIR", airportCode: "NRT", terminalId: "P03", gatenumber: "241", remark: "Arrived", scheduleDateTime: "1230", estimatedDateTime: "1235", codeshare: "Master" },
      // Valid recent arrival on Gate 261
      { flightId: "AF264", airline: "AIR FRANCE", airportCode: "CDG", terminalId: "P03", gatenumber: "261", remark: "Arrived", scheduleDateTime: "1315", estimatedDateTime: "1310", codeshare: "Master" },
      // Still landing (not yet Arrived) — must be excluded
      { flightId: "CZ313", airline: "CHINA SOUTHERN", airportCode: "PVG", terminalId: "P02", gatenumber: "124", remark: "Landing", scheduleDateTime: "1410", estimatedDateTime: "1412", codeshare: "Master" },
    ];
    const board = parseIncheonGateboard(depItems, arrItems, NOW_UTC);
    expect(board.source).toBe("incheon");
    expect(board.parked.map((p: { ident: string; gate: string }) => `${p.ident}@${p.gate}`)).toEqual([
      "KAL1406@241",
      "AFR264@261",
    ]);
    expect(board.parked[0].terminal).toBe("2");
    expect(board.parked[0].status).toBe("Boarding → NRT");
    expect(board.parked[1].status).toBe("Arrived ← CDG");
  });

  it("merges FlightAware metadata with Incheon Official gates without losing either side", () => {
    const faBoard = {
      airport: "RKSI",
      source: "flightaware",
      boardAgeSec: 120,
      parked: [
        { ident: "KAL1406", iata: "KE1406", operator: "KE", registration: "HL8589", aircraftType: "A21N", terminal: "2", gate: "241", since: "2026-12-07T03:00:00Z", until: "2026-12-07T06:00:00Z", status: "Arrived / Gate Arrival" },
      ],
      matches: 1,
    };
    const icnBoard = {
      airport: "RKSI",
      source: "incheon",
      parked: [
        { ident: "KAL1406", iata: "KE1406", operator: "KE", registration: null, aircraftType: null, terminal: "2", gate: "241", since: "2026-12-07T03:45:00Z", until: "2026-12-07T05:45:00Z", status: "Boarding → NRT", source: "incheon" },
        { ident: "AFR264", iata: "AF264", operator: "AF", registration: null, aircraftType: null, terminal: "2", gate: "261", since: "2026-12-07T04:10:00Z", until: "2026-12-07T07:10:00Z", status: "Arrived ← CDG", source: "incheon" },
      ],
      matches: 2,
    };
    const merged = mergeGateboards(faBoard, icnBoard);
    expect(merged.source).toBe("flightaware+incheon");
    expect(merged.parked).toHaveLength(2);
    expect(merged.parked[0]).toMatchObject({ ident: "KAL1406", registration: "HL8589", aircraftType: "A21N", gate: "241", source: "flightaware+incheon" });
    expect(merged.parked[1]).toMatchObject({ ident: "AFR264", gate: "261", source: "incheon" });
  });
});

describe("Zero-waste paid FlightAware rolling board merge & lookup recycling", () => {
  const iso = (deltaHours: number) => new Date(NOW_UTC + deltaHours * 3600000).toISOString();

  it("accumulates still-parked legs from previous board refreshes instead of wiping them", () => {
    const prevLeg = {
      ...normalizeFaFlight({
        ident_icao: "KAL081", ident_iata: "KE81", operator_iata: "KE", registration: "HL8208",
        aircraft_type: "B77W", terminal_destination: "2", gate_destination: "233",
        actual_in: iso(-1.5), scheduled_in: iso(-1.5), status: "Arrived",
        destination: { code_icao: "RKSI" },
      }),
      _boardDirection: "arrival",
    };
    const freshLeg = {
      ...normalizeFaFlight({
        ident_icao: "CES5041", ident_iata: "MU5041", operator_iata: "MU", registration: "B-1073",
        aircraft_type: "A333", terminal_destination: "1", gate_destination: "126",
        actual_in: iso(-0.2), scheduled_in: iso(-0.2), status: "Arrived",
        destination: { code_icao: "RKSI" },
      }),
      _boardDirection: "arrival",
    };
    const expiredLeg = {
      ...normalizeFaFlight({
        ident_icao: "OLD999", ident_iata: "KE999", operator_iata: "KE",
        actual_in: iso(-8), scheduled_in: iso(-8), status: "Arrived",
        destination: { code_icao: "RKSI" },
      }),
      _boardDirection: "arrival",
    };

    const merged = mergeBoardLegs([prevLeg, expiredLeg], [freshLeg], NOW_UTC);
    expect(merged.map((l: { _ident: string }) => l._ident).sort()).toEqual(["CES5041", "KAL081"]);
    const board = gateboardFromState("RKSI", { status: "ok", fetchedAt: NOW_UTC, legs: merged }, NOW_UTC);
    expect(board.parked).toHaveLength(2);
  });

  it("recycles paid /flights/{ident} lookup legs touching the airport into the gateboard at $0 extra cost", () => {
    const lookupLeg = normalizeFaFlight({
      ident_icao: "SIA600", ident_iata: "SQ600", operator_iata: "SQ", registration: "9V-SMI",
      aircraft_type: "A359", terminal_destination: "1", gate_destination: "42",
      actual_in: iso(-0.4), scheduled_in: iso(-0.4), status: "Arrived",
      origin: { code_icao: "WSSS" }, destination: { code_icao: "RKSI" },
    });
    const unrelatedLeg = normalizeFaFlight({
      ident_icao: "UAL1", ident_iata: "UA1",
      origin: { code_icao: "KSFO" }, destination: { code_icao: "WSSS" },
    });
    const recycled = legsForAirportFromLookup([lookupLeg, unrelatedLeg], "RKSI");
    expect(recycled).toHaveLength(1);
    expect(recycled[0]._boardDirection).toBe("arrival");
    const merged = mergeBoardLegs([], recycled, NOW_UTC);
    const board = gateboardFromState("RKSI", { status: "ok", fetchedAt: NOW_UTC, legs: merged }, NOW_UTC);
    expect(board.parked).toHaveLength(1);
    expect(board.parked[0]).toMatchObject({ ident: "SIA600", gate: "42", aircraftType: "A359", registration: "9V-SMI" });
  });
});
