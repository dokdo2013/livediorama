import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-ignore -- Pages Functions are plain JS
import { parseDubaiGateboard, parseFrankfurtGateboard, parseHanedaGateboard, parseHeathrowGateboard } from "../functions/api/_global_gateboards.js";
// @ts-ignore -- Pages Functions are plain JS
import { mergeGateboards } from "../functions/api/_incheon_flights.js";
// @ts-ignore -- Pages Functions are plain JS
import { boardDailyCapForAirport, boardRefreshReason, worstCaseReallocatedMonthlyUsd } from "../functions/api/_flightaware.js";
import { LocalProjection } from "../src/core/projection";
import { AirportMapLayer, type AirportMapData } from "../src/renderer/airport-map-layer";
import { SCENE_MAP } from "../src/scenes/registry";

// 2026-12-07 07:15 UTC == 16:15 JST == 08:15 CET == 11:15 GST
const NOW_UTC = Date.parse("2026-12-07T07:15:00Z");

describe("Global Official Airport AODB / FIDS Gateboards (HND, LHR, FRA, DXB)", () => {
  it("parses Tokyo Haneda (RJTT) international + domestic feeds into parked gates & live taxiing", () => {
    const intDep = [
      {
        "航空会社": [{ "ＡＬコード": "UAE", "便名": "0313" }],
        "行先地空港コード": "DXB",
        "定刻": "2026/12/07 16:45:00",
        "変更時刻": "2026/12/07 16:50:00",
        "ターミナル区分": "3",
        "スポット番号": "140",
        "ゲート番号コード": "140",
        "備考英名称": "Now Boarding",
        "機種コード": "77W",
      },
      {
        "航空会社": [{ "ＡＬコード": "JAL", "便名": "0035" }],
        "行先地空港コード": "SIN",
        "定刻": "2026/12/07 16:05:00",
        "変更時刻": "2026/12/07 16:08:00",
        "ターミナル区分": "3",
        "スポット番号": "107",
        "備考英名称": "Departed",
        "機種コード": "789",
        "AT": "1608",
      },
    ];
    const intArr = [
      {
        "航空会社": [{ "ＡＬコード": "DAL", "便名": "0121" }],
        "出発地空港コード": "MSP",
        "定刻": "2026/12/07 15:20:00",
        "変更時刻": "2026/12/07 15:25:00",
        "ターミナル区分": "3",
        "スポット番号": "142",
        "備考英名称": "Arrived",
        "機種コード": "359",
        "AT": "1525",
      },
    ];
    const domDep = [
      {
        "航空会社": [{ "ＡＬコード": "ANA", "便名": "0239" }],
        "行先地空港コード": "FUK",
        "定刻": "2026/12/07 16:55:00",
        "ターミナル区分": "2",
        "ゲート番号コード": "053",
        "備考英名称": "NowBoarding",
      },
    ];
    const domArr = [
      {
        "航空会社": [{ "ＡＬコード": "SKY", "便名": "0019" }],
        "出発地空港コード": "FUK",
        "定刻": "2026/12/07 16:12:00",
        "ターミナル区分": "1",
        "スポット番号": "020",
        "備考英名称": "Arriving",
        "ETA": "202612071612",
      },
    ];

    const board = parseHanedaGateboard(intDep, intArr, domDep, domArr, NOW_UTC);
    expect(board.airport).toBe("RJTT");
    expect(board.source).toBe("haneda");
    expect(board.parked.map((p: { ident: string; gate: string; aircraftType: string | null }) =>
      `${p.ident}@${p.gate}:${p.aircraftType}`)).toEqual([
      "UAE313@140:B77W",
      "ANA239@53:null",
      "DAL121@142:A359",
    ]);
    expect(board.taxiing?.map((t: { ident: string; direction: string; gate: string }) =>
      `${t.ident}:${t.direction}@${t.gate}`)).toEqual([
      "JAL35:outbound@107",
      "SKY19:inbound@20",
    ]);
  });

  it("parses London Heathrow (EGLL) departures, stand-backed arrivals, and explicit TX taxiing", () => {
    const dep = [
      {
        flightService: {
          iataFlightIdentifier: "BA592",
          icaoFlightIdentifier: "BAW592",
          codeShareStatus: "CODESHARE_OPERATING_FLIGHT",
          airlineParty: { iataIdentifier: "BA" },
          aircraftTransport: { icaoTypeCode: "A20N", iataTypeCode: "32N" },
          aircraftMovement: {
            aircraftMovementStatus: [{ statusCode: "BD", message: "Boarding at gate B34" }],
            route: {
              portsOfCall: [
                {
                  portOfCallType: "ORIGIN",
                  airportFacility: {
                    terminalFacility: { code: "5", gateFacility: { gateNumber: "B34" } },
                    standFacility: { standNumber: "547R" },
                  },
                  operatingTimes: { scheduled: { utc: "2026-12-07T07:45:00" } },
                },
                { portOfCallType: "DESTINATION", airportFacility: { iataIdentifier: "VCE" } },
              ],
            },
          },
        },
      },
      {
        flightService: {
          iataFlightIdentifier: "BA117",
          icaoFlightIdentifier: "BAW117",
          codeShareStatus: "CODESHARE_OPERATING_FLIGHT",
          airlineParty: { iataIdentifier: "BA" },
          aircraftTransport: { icaoTypeCode: "B77W" },
          aircraftMovement: {
            aircraftMovementStatus: [{ statusCode: "TX", message: "Taxied 07:12" }],
            route: {
              portsOfCall: [
                {
                  portOfCallType: "ORIGIN",
                  airportFacility: {
                    terminalFacility: { code: "5", gateFacility: { gateNumber: "C55" } },
                    standFacility: { standNumber: "555" },
                  },
                  operatingTimes: { scheduled: { utc: "2026-12-07T07:10:00" } },
                },
                { portOfCallType: "DESTINATION", airportFacility: { iataIdentifier: "JFK" } },
              ],
            },
          },
        },
      },
      // Marketing codeshare must be skipped
      {
        flightService: {
          iataFlightIdentifier: "AA6727",
          icaoFlightIdentifier: "AAL6727",
          codeShareStatus: "CODESHARE_MARKETING_FLIGHT",
        },
      },
    ];
    const arr = [
      {
        flightService: {
          iataFlightIdentifier: "BA693",
          icaoFlightIdentifier: "BAW693",
          codeShareStatus: "CODESHARE_OPERATING_FLIGHT",
          airlineParty: { iataIdentifier: "BA" },
          aircraftTransport: { icaoTypeCode: "A320" },
          aircraftMovement: {
            aircraftMovementStatus: [{ statusCode: "FB", message: "Landed 06:30, bags arriving" }],
            route: {
              portsOfCall: [
                { portOfCallType: "ORIGIN", airportFacility: { iataIdentifier: "VIE" } },
                {
                  portOfCallType: "DESTINATION",
                  airportFacility: {
                    terminalFacility: { code: "5", gateFacility: {} },
                    standFacility: { standNumber: "556" },
                  },
                  operatingTimes: { scheduled: { utc: "2026-12-07T06:30:00" } },
                },
              ],
            },
          },
        },
      },
    ];

    const board = parseHeathrowGateboard(dep, arr, NOW_UTC);
    expect(board.airport).toBe("EGLL");
    expect(board.source).toBe("heathrow");
    expect(board.parked.map((p: { ident: string; gate: string; aircraftType: string }) =>
      `${p.ident}@${p.gate}:${p.aircraftType}`)).toEqual([
      "BAW592@B34:A20N",
      "BAW693@556:A320",
    ]);
    expect(board.taxiing?.map((t: { ident: string; direction: string; gate: string }) =>
      `${t.ident}:${t.direction}@${t.gate}`)).toEqual(["BAW117:outbound@C55"]);
  });

  it("parses Frankfurt (EDDF) with real ICAO aircraftType, tail registration, and gate", () => {
    const dep = [
      { fnr: "LH 1250", al: "LH", ac: "E190", reg: "IJEND", terminal: "1", gate: "A50", iata: "GRZ", sched: "2026-12-07T08:40:00+0100", status: "Boarding" },
      { fnr: "OS 200", al: "OS", ac: "A320", reg: "OELBZ", terminal: "1", gate: "A11", iata: "VIE", sched: "2026-12-07T08:10:00+0100", status: "Departed" },
    ];
    const arr = [
      { fnr: "LH 401", al: "LH", ac: "B748", reg: "DABYA", terminal: "1", gate: "Z52", iata: "JFK", sched: "2026-12-07T07:30:00+0100", status: "Auf Position" },
      { fnr: "LH 717", al: "LH", ac: "B744", reg: "DABTK", terminal: "1", gate: "B22", iata: "HND", sched: "2026-12-07T07:45:00+0100", status: "On position" },
    ];
    const board = parseFrankfurtGateboard(dep, arr, NOW_UTC);
    expect(board.airport).toBe("EDDF");
    expect(board.source).toBe("frankfurt");
    expect(board.parked.map((p: { ident: string; gate: string; aircraftType: string; registration: string }) =>
      `${p.ident}@${p.gate}:${p.aircraftType}:${p.registration}`)).toEqual([
      "DLH1250@A50:E190:IJEND",
      "DLH717@B22:B744:DABTK",
      "DLH401@Z52:B748:DABYA",
    ]);
    expect(board.taxiing?.map((t: { ident: string; gate: string }) => `${t.ident}@${t.gate}`)).toEqual(["AUA200@A11"]);
  });

  it("parses Dubai (OMDB) A-CDM GST parking positions, gates, off-block/on-block/landing times, and merges with FlightAware", () => {
    // NOW_UTC = 07:15 UTC == 11:15 GST (Dubai JSON puts GST local time with trailing "Z")
    const flights = [
      {
        flightNumber: "EK 001", airlineCode_iata: "EK", airlineCode_icao: "UAE",
        arrivalDepartureFlag: "D", aircraftTerminal: "3", gateNumber: "A15", aircraftParkingPosition: "A15",
        destination_iata: "LHR", flightRemarksCode: "BOA", flightStatus: "Boarding",
        scheduledoffblockTime: "2026-12-07T11:45:00Z", estimatedOffBlockTime: "2026-12-07T11:50:00Z",
      },
      {
        flightNumber: "FZ 997", airlineCode_iata: "FZ", airlineCode_icao: "FDB",
        arrivalDepartureFlag: "D", aircraftTerminal: "2", gateNumber: "", aircraftParkingPosition: "C34  ",
        destination_iata: "SVX", flightRemarksCode: "EST", flightStatus: "Estimated",
        scheduledoffblockTime: "2026-12-07T12:10:00Z", estimatedOffBlockTime: "2026-12-07T12:10:00Z",
      },
      {
        flightNumber: "EK 322", airlineCode_iata: "EK", airlineCode_icao: "UAE",
        arrivalDepartureFlag: "D", aircraftTerminal: "3", gateNumber: "B12", aircraftParkingPosition: "B12",
        destination_iata: "ICN", flightRemarksCode: "DEP", flightStatus: "Departed",
        scheduledoffblockTime: "2026-12-07T11:08:00Z", actualOffBlockTime: "2026-12-07T11:10:00Z",
      },
      {
        flightNumber: "BS 343", airlineCode_iata: "BS", airlineCode_icao: "UBG",
        arrivalDepartureFlag: "A", aircraftTerminal: "1", gateNumber: "", aircraftParkingPosition: "C55L ",
        origin_iata: "DAC", flightRemarksCode: "ARR", flightStatus: "Arrived",
        actualLandingTime: "2026-12-07T10:55:00Z", actualOnBlockTime: "2026-12-07T11:03:00Z",
      },
      {
        flightNumber: "EK 501", airlineCode_iata: "EK", airlineCode_icao: "UAE",
        arrivalDepartureFlag: "A", aircraftTerminal: "3", gateNumber: "", aircraftParkingPosition: "B14 ",
        origin_iata: "BOM", flightRemarksCode: "EST", flightStatus: "Landed",
        actualLandingTime: "2026-12-07T11:12:00Z", actualOnBlockTime: null,
      },
    ];
    const board = parseDubaiGateboard(flights, NOW_UTC);
    expect(board.airport).toBe("OMDB");
    expect(board.source).toBe("dubai");
    expect(board.parked.map((p: { ident: string; gate: string }) => `${p.ident}@${p.gate}`)).toEqual([
      "UAE1@A15",
      "FDB997@C34",
      "UBG343@C55L",
    ]);
    expect(board.taxiing?.map((t: { ident: string; direction: string; gate: string }) => `${t.ident}:${t.direction}@${t.gate}`)).toEqual([
      "UAE322:outbound@B12",
      "UAE501:inbound@B14",
    ]);

    const merged = mergeGateboards(
      { airport: "OMDB", source: "flightaware", boardAgeSec: 60, parked: [{ ident: "UAE1", iata: "EK1", operator: "EK", registration: "A6-EUX", aircraftType: "A388", terminal: "3", gate: "A15", since: "2026-12-07T06:00:00Z", until: "2026-12-07T08:00:00Z", status: "Boarding" }], matches: 1 },
      board,
    );
    expect(merged.source).toBe("flightaware+dubai");
    expect(merged.parked).toHaveLength(3);
    expect(merged.parked[0]).toMatchObject({ ident: "UAE1", aircraftType: "A388", registration: "A6-EUX", source: "flightaware+dubai" });
  });

  it("loads enriched OSM remoteStands across HND, LHR, FRA, DXB without decorative fakes", () => {
    for (const sceneId of ["tokyo-haneda", "london-heathrow", "frankfurt-airport", "dubai-airport"] as const) {
      const mapData = JSON.parse(
        readFileSync(new URL(`../public/scenes/${sceneId}/data/map-osm.json`, import.meta.url), "utf8"),
      ) as AirportMapData;
      expect((mapData.layers.remoteStands ?? []).length).toBeGreaterThanOrEqual(40);
      const layer = new AirportMapLayer(mapData, new LocalProjection(SCENE_MAP[sceneId].bbox));
      const anchors = layer.standAnchors();
      const accepted = mapData.layers.remoteStands!.filter((rs) => anchors.has(rs.ref));
      expect(accepted.length).toBeGreaterThanOrEqual(20);
      const sampleRemote = accepted[0];
      layer.setGateboard({
        airport: sceneId,
        source: "official",
        parked: [{
          ident: "TEST101", iata: "TS101", operator: "TS", registration: "N101TEST", aircraftType: "A320",
          terminal: "1", gate: sampleRemote.ref, since: "2026-12-07T06:00:00Z", until: "2026-12-07T08:00:00Z", status: "At Stand",
        }],
        matches: 1,
      }, { live: true });
      expect(layer.parkingSummary().decorative).toBe(0);
      expect(layer.dockedAircraft().map((d) => d.gate)).toContain(sampleRemote.ref);
    }
  }, 30_000);

  it("reallocates FlightAware daily board caps to the 6 FA-primary hubs strictly within the $90/month ceiling", () => {
    expect(worstCaseReallocatedMonthlyUsd()).toBeLessThanOrEqual(90);
    // 5 official-AODB hubs get lean 3/day cap; 6 FA-primary hubs get boosted 14/day cap
    for (const off of ["RKSI", "RJTT", "EGLL", "EDDF", "OMDB"]) {
      expect(boardDailyCapForAirport(off)).toBe(3);
    }
    for (const primary of ["KSFO", "KJFK", "WSSS", "LFPG", "LTFM", "SBGR"]) {
      expect(boardDailyCapForAirport(primary)).toBeGreaterThanOrEqual(14);
    }
    // 100 min old board: stale for FA-primary (90m TTL), still fresh for official-AODB (6h TTL)
    const state100m = { fetchedAt: NOW_UTC - 100 * 60 * 1000, failedAt: 0 };
    expect(boardRefreshReason(state100m, { airline: 10, matched: 0 }, NOW_UTC, "KSFO")).toBe("stale");
    expect(boardRefreshReason(state100m, { airline: 10, matched: 0 }, NOW_UTC, "RKSI")).toBe("");
  });

  it("loads enriched OSM remoteStands across all 6 FA-primary hubs (SFO, SIN, JFK, CDG, IST, GRU) without decorative fakes", () => {
    const expectedMin: Record<string, number> = {
      "san-francisco-airport": 1,
      "singapore-changi": 100,
      "new-york-jfk": 80,
      "paris-cdg": 250,
      "istanbul-airport": 300,
      "sao-paulo-gru": 10,
    };
    for (const [sceneId, minCount] of Object.entries(expectedMin)) {
      const mapData = JSON.parse(
        readFileSync(new URL(`../public/scenes/${sceneId}/data/map-osm.json`, import.meta.url), "utf8"),
      ) as AirportMapData;
      expect((mapData.layers.remoteStands ?? []).length).toBeGreaterThanOrEqual(minCount);
      const layer = new AirportMapLayer(mapData, new LocalProjection(SCENE_MAP[sceneId as keyof typeof SCENE_MAP].bbox));
      const anchors = layer.standAnchors();
      const accepted = mapData.layers.remoteStands!.filter((rs) => anchors.has(rs.ref));
      expect(accepted.length).toBeGreaterThanOrEqual(1);
    }
  }, 45_000);
});
