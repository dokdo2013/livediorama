import { describe, expect, it } from "vitest";
// Pages Functions are plain JS (no .d.ts); imports are typed `any` on purpose.
// @ts-ignore -- JS module without declarations
import * as fa from "../functions/api/_flightaware.js";
// @ts-ignore -- JS module without declarations
import * as road from "../functions/api/_roadflow.js";
// @ts-ignore -- JS module without declarations
import * as gtfs from "../functions/api/_gtfsrt.js";
// @ts-ignore -- JS module without declarations
import * as ferries from "../functions/api/_ferries.js";
// @ts-ignore -- JS module without declarations
import { seoulArrivalEtaSec } from "../functions/api/rail.js";
// @ts-ignore -- JS module without declarations
import { cleanCallsign as serverCallsign, cleanRegistration, describeRelayError, relayCoords, relaySignatureMessage } from "../functions/api/flights.js";
// @ts-ignore -- JS module without declarations
import { SCENE_ALLOWLIST } from "../functions/api/_guard.js";
import {
  describeFlightRoute,
  formatGateLine,
  formatLocalTime,
  formatRouteLine,
} from "../src/core/flight-route";
import type { FlightRouteInfo } from "../src/adapters/adsb-flights";

const NOW = Date.parse("2026-12-07T03:00:00Z");

function faFlight(over: Record<string, unknown>): Record<string, unknown> {
  return {
    ident: "KAL081",
    ident_icao: "KAL081",
    ident_iata: "KE81",
    operator: "KAL",
    operator_icao: "KAL",
    operator_iata: "KE",
    registration: "HL8208",
    aircraft_type: "B77W",
    status: "En Route / On Time",
    origin: { code: "RKSI", code_icao: "RKSI", code_iata: "ICN", city: "Seoul", name: "Incheon Int'l", timezone: "Asia/Seoul" },
    destination: { code: "KJFK", code_icao: "KJFK", code_iata: "JFK", city: "New York", name: "John F Kennedy Intl", timezone: "America/New_York" },
    terminal_origin: "2",
    gate_origin: "233",
    terminal_destination: "1",
    gate_destination: null,
    scheduled_out: "2026-12-07T01:00:00Z",
    estimated_out: "2026-12-07T01:05:00Z",
    actual_out: "2026-12-07T01:12:00Z",
    actual_off: "2026-12-07T01:30:00Z",
    actual_on: null,
    scheduled_in: "2026-12-07T15:10:00Z",
    estimated_in: "2026-12-07T14:52:00Z",
    actual_in: null,
    cancelled: false,
    diverted: false,
    ...over,
  };
}

describe("FlightAware AeroAPI enrichment", () => {
  it("normalizes a BaseFlight into the public route schema with nulls for missing values", () => {
    const leg = fa.normalizeFaFlight(faFlight({}));
    const route = fa.publicRoute(leg);
    expect(route.origin).toEqual({ icao: "RKSI", iata: "ICN", city: "Seoul", name: "Incheon Int'l", timezone: "Asia/Seoul" });
    expect(route.destination.iata).toBe("JFK");
    expect(route.terminalOrigin).toBe("2");
    expect(route.gateOrigin).toBe("233");
    expect(route.gateDestination).toBeNull();
    expect(route.flightNumber).toBe("KE81");
    expect(route.operator).toBe("KE");
    expect(route.aircraftType).toBe("B77W");
    expect(route.registration).toBe("HL8208");
    expect(route.actualIn).toBeNull();
    expect(Object.keys(route).some((k: string) => k.startsWith("_"))).toBe(false);
  });

  it("indexes an airport board and matches ADS-B aircraft by callsign, then by registration", () => {
    const board = {
      arrivals: [faFlight({ ident: "UAL892", ident_icao: "UAL892", registration: "N2747U", actual_on: "2026-12-07T02:40:00Z", actual_in: "2026-12-07T02:50:00Z" })],
      departures: [faFlight({})],
      scheduled_arrivals: [],
      scheduled_departures: [faFlight({ ident: "AAR201", ident_icao: "AAR201", registration: "HL7625", actual_out: null, actual_off: null, scheduled_out: "2026-12-07T03:20:00Z" })],
    };
    const legs = fa.normalizeAirportBoard(board);
    expect(legs.length).toBe(3);
    const index = fa.indexLegs(legs);

    const byCallsign = fa.matchAircraft({ callsign: " kal081 ", registration: null }, index, NOW);
    expect(byCallsign?.destination?.iata).toBe("JFK");

    const byReg = fa.matchAircraft({ callsign: "N2747U", registration: "N-2747U" }, index, NOW);
    expect(byReg?._ident).toBe("UAL892");

    expect(fa.matchAircraft({ callsign: "DAL1", registration: "N1" }, index, NOW)).toBeNull();
  });

  it("prefers the airborne leg over other legs of the same ident", () => {
    const yesterday = fa.normalizeFaFlight(
      faFlight({ actual_off: "2026-12-06T01:30:00Z", actual_on: "2026-12-06T14:40:00Z", actual_in: "2026-12-06T14:50:00Z", scheduled_out: "2026-12-06T01:00:00Z" })
    );
    const airborne = fa.normalizeFaFlight(faFlight({}));
    const tomorrow = fa.normalizeFaFlight(faFlight({ actual_out: null, actual_off: null, scheduled_out: "2026-12-08T01:00:00Z" }));
    expect(fa.pickBestLeg([yesterday, tomorrow, airborne], NOW)).toBe(airborne);
    expect(fa.pickBestLeg([], NOW)).toBeNull();
  });

  it("attaches route (or null) to every aircraft and picks lookup candidates nearest the field first", () => {
    const index = fa.indexLegs(fa.normalizeAirportBoard({ departures: [faFlight({})] }));
    const aircraft: Array<Record<string, unknown>> = [
      { callsign: "KAL081", registration: null, onGround: false, altitudeM: 3000 },
      { callsign: "AAR111", registration: null, onGround: false, altitudeM: 900 },
      { callsign: "JJA7C", registration: null, onGround: true, altitudeM: 0 },
      { callsign: "HL1234", registration: "HL1234", onGround: false, altitudeM: 500 },
      { callsign: "71BE2A", registration: null, onGround: false, altitudeM: 500 },
    ];
    expect(fa.lookupCandidates(aircraft, index, NOW)).toEqual(["JJA7C", "AAR111"]);
    const extra = new Map([["AAR111", fa.normalizeFaFlight(faFlight({ ident_icao: "AAR111", ident_iata: "OZ111" }))]]);
    const matched = fa.attachRoutes(aircraft, index, extra, NOW);
    expect(matched).toBe(2);
    expect((aircraft[0].route as { gateOrigin: string }).gateOrigin).toBe("233");
    expect((aircraft[1].route as { flightNumber: string }).flightNumber).toBe("OZ111");
    expect(aircraft[2].route).toBeNull();
    expect(aircraft[0].registration).toBe("HL8208");
    expect(fa.isAirlineCallsign("HL1234")).toBe(false);
    expect(fa.isAirlineCallsign("BAW12A")).toBe(true);
  });

  it("keeps the worst-case monthly AeroAPI spend under the $90 budget for every FA airport scene", () => {
    const faScenes = Object.values(SCENE_ALLOWLIST as Record<string, { faAirport?: string }>).filter(
      (c) => c.faAirport
    );
    expect(fa.FA_AIRPORTS).toBe(faScenes.length);
    expect(fa.BOARD_TTL_SEC).toBe(7200);
    expect(fa.DAILY_LOOKUP_CAP).toBe(180);
    expect(fa.LOOKUPS_PER_REQUEST).toBe(3);
    expect(fa.FA_BOARD_TIMEOUT_MS).toBeGreaterThanOrEqual(8000);
    expect(fa.BOARD_DAILY_CAP).toBe(fa.boardDailyCapFor(faScenes.length));
    expect(fa.BOARD_DAILY_CAP).toBeGreaterThanOrEqual(6);
    expect(fa.worstCaseMonthlyUsd()).toBeLessThanOrEqual(90);
    // 10 airports: 10 × 10 × 31 × $0.02 = $62.00 + 180 × 31 × $0.005 = $27.90
    expect(fa.boardDailyCapFor(10)).toBe(10);
    expect(fa.worstCaseMonthlyUsd(10, 10, 180)).toBe(89.9);
    // an 11th airport lowers the board cap instead of breaking the budget
    expect(fa.boardDailyCapFor(11)).toBe(9);
    expect(fa.worstCaseMonthlyUsd(11, 9, 180)).toBe(89.28);
    // the old 2 h board TTL + 190/day lookups no longer fits 10 airports
    expect(fa.worstCaseMonthlyUsd(10, 12, 190)).toBeGreaterThan(90);
    // 12 airports (Istanbul and one more): 8 boards/day each → $59.52 + $27.90 = $87.42
    expect(fa.boardDailyCapFor(12)).toBe(8);
    expect(fa.worstCaseMonthlyUsd(12, 8, 180)).toBe(87.42);
    // the derived cap never exceeds the budget and keeps >= 6 boards/day up to 16 airports
    for (let n = 1; n <= 16; n++) {
      const cap = fa.boardDailyCapFor(n);
      expect(fa.worstCaseMonthlyUsd(n, cap, 180)).toBeLessThanOrEqual(90);
      expect(fa.worstCaseMonthlyUsd(n, cap + 1, 180)).toBeGreaterThan(90);
      expect(cap).toBeGreaterThanOrEqual(6);
    }
  });

  it("releases daily caps gradually over the UTC day", () => {
    const midnight = Date.parse("2026-12-07T00:00:00Z");
    expect(fa.pacedAllowance(148, midnight, 12)).toBe(12);
    expect(fa.pacedAllowance(148, midnight + 6 * 3600e3, 12)).toBe(49);
    expect(fa.pacedAllowance(148, midnight + 86399e3, 12)).toBe(148);
    expect(fa.pacedAllowance(12, midnight, 2)).toBe(2);
    expect(fa.pacedAllowance(12, midnight + 12 * 3600e3, 2)).toBe(8);
  });

  it("refreshes the airport board when stale, or early when it no longer matches the sky", () => {
    const fetchedAt = NOW - 40 * 60e3;
    const low = { airline: 20, matched: 3 };
    const good = { airline: 20, matched: 12 };
    expect(fa.boardRefreshReason({ fetchedAt: 0 }, good, NOW)).toBe("missing");
    expect(fa.boardRefreshReason({ fetchedAt: NOW - 7200e3 }, good, NOW)).toBe("stale");
    expect(fa.boardRefreshReason({ fetchedAt }, low, NOW)).toBe("low_coverage");
    expect(fa.boardRefreshReason({ fetchedAt }, good, NOW)).toBe("");
    // not before BOARD_MIN_REFRESH_SEC, not for a near-empty sky, not while backing off a failure
    expect(fa.boardRefreshReason({ fetchedAt: NOW - 10 * 60e3 }, low, NOW)).toBe("");
    expect(fa.boardRefreshReason({ fetchedAt }, { airline: 2, matched: 0 }, NOW)).toBe("");
    expect(fa.boardRefreshReason({ fetchedAt: 0, failedAt: NOW - 60e3 }, low, NOW)).toBe("");
    expect(fa.boardRefreshReason({ fetchedAt: 0, failedAt: NOW - 1000e3 }, low, NOW)).toBe("missing");
  });

  it("measures board coverage over airline callsigns only", () => {
    const index = fa.indexLegs(fa.normalizeAirportBoard({ departures: [faFlight({})] }));
    const cov = fa.boardCoverage(
      [{ callsign: "KAL081" }, { callsign: "AAR111" }, { callsign: "HL1234" }, { callsign: "71BE2A" }],
      index,
      NOW
    );
    expect(cov).toEqual({ airline: 2, matched: 1 });
    expect(fa.faErrorTag({ status: 429 }, null)).toBe("http_429");
    expect(fa.faErrorTag(null, { name: "TimeoutError" })).toBe("TimeoutError");
  });
});

describe("Road flow helpers", () => {
  it("rejects TomTom segments with zero free-flow or bogus current speed", () => {
    expect(road.validTomTomSegment({ currentSpeed: 0, freeFlowSpeed: 0, confidence: 0.5 })).toBeNull();
    expect(road.validTomTomSegment({ currentSpeed: 300, freeFlowSpeed: 50, confidence: 1 })).toBeNull();
    expect(road.validTomTomSegment({ currentSpeed: 0, freeFlowSpeed: 60, confidence: 0.3 })).toBeNull();
    expect(road.validTomTomSegment({ currentSpeed: Number.NaN, freeFlowSpeed: 60 })).toBeNull();
    const ok = road.validTomTomSegment({ currentSpeed: 24, freeFlowSpeed: 35, confidence: 0.66 });
    expect(ok).toEqual({ currentSpeedKmh: 24, freeFlowSpeedKmh: 35, confidence: 0.66, roadClosure: false });
  });

  it("averages valid TomTom probe samples and ignores invalid ones", () => {
    const flow = road.aggregateTomTom([
      road.validTomTomSegment({ currentSpeed: 0, freeFlowSpeed: 0 }),
      road.validTomTomSegment({ currentSpeed: 24, freeFlowSpeed: 35, confidence: 0.6 }),
      road.validTomTomSegment({ currentSpeed: 70, freeFlowSpeed: 70, confidence: 1 }),
    ]);
    expect(flow.live).toBe(true);
    expect(flow.provider).toBe("TomTom Live Traffic");
    expect(flow.samples).toBe(2);
    expect(flow.currentSpeedKmh).toBe(47);
    expect(flow.freeFlowSpeedKmh).toBe(53);
    expect(road.aggregateTomTom([null, null])).toBeNull();
  });

  it("parses Seoul TOPIS TrafficInfo XML rows", () => {
    const xml =
      '<?xml version="1.0" encoding="UTF-8"?><TrafficInfo><list_total_count>1</list_total_count>' +
      "<RESULT><CODE>INFO-000</CODE></RESULT><row><link_id>1010002900</link_id><prcs_spd>21</prcs_spd>" +
      "<prcs_trv_time>92</prcs_trv_time></row></TrafficInfo>";
    expect(road.parseSeoulTrafficXml(xml)).toEqual([{ linkId: "1010002900", speedKmh: 21, travelTimeSec: 92 }]);
    const flow = road.flowFromKoreanSpeeds(road.parseSeoulTrafficXml(xml), 45, "Seoul TOPIS (Seoul Open Data Plaza)");
    expect(flow.currentSpeedKmh).toBe(21);
    expect(flow.freeFlowSpeedKmh).toBe(45);
    expect(flow.speedFactor).toBeCloseTo(0.47, 2);
    expect(road.flowFromKoreanSpeeds([], 45, "x")).toBeNull();
  });

  it("parses Korea ITS trafficInfo and drops stale (e.g. sample-key 2020) items", () => {
    const now = Date.parse("2026-12-07T03:00:00Z"); // 12:00 KST
    const json = JSON.stringify({
      header: { resultCode: 0, resultMsg: "SUCCESS" },
      body: {
        totalCount: 2,
        items: [
          { roadName: "충장대로", linkId: "1", speed: "38", createdDate: "20261207115500" },
          { roadName: "중앙대로", linkId: "2", speed: "52", createdDate: "20201130144001" },
        ],
      },
    });
    expect(road.parseItsTraffic(json, now)).toEqual([{ linkId: "1", speedKmh: 38, roadName: "충장대로" }]);
    const xml =
      "<response><body><items><item><roadName>남문로</roadName><linkId>9</linkId><speed>73</speed>" +
      "<createdDate>20201130144001</createdDate></item></items></body></response>";
    expect(road.parseItsTraffic(xml, now)).toEqual([]);
  });

  it("tags ITS payloads for the itsStatus diagnostic without leaking anything", () => {
    const now = Date.parse("2026-12-07T03:00:00Z"); // 12:00 KST
    const good = JSON.stringify({
      header: { resultCode: 0, resultMsg: "SUCCESS" },
      body: { items: [{ linkId: "1", speed: "38", createdDate: "20261207115500" }] },
    });
    const ok = road.describeItsPayload(good, now, 150 * 60 * 1000);
    expect(ok.status).toBe("ok");
    expect(ok.samples).toHaveLength(1);
    expect(road.describeItsPayload("{}", now).status).toBe("empty");
    expect(road.describeItsPayload("", now).status).toBe("empty");
    expect(road.describeItsPayload(null, now).status).toBe("empty");
    expect(road.describeItsPayload(JSON.stringify({ header: { resultCode: "-4", resultMsg: "LIMITED" } }), now).status).toBe("rc_-4");
    const old = JSON.stringify({ header: { resultCode: 0 }, body: { items: [{ speed: "40", createdDate: "20201130144001" }] } });
    expect(road.describeItsPayload(old, now).status).toBe("parse_empty");
    expect(road.describeItsPayload("{broken", now).status).toBe("not_json");
    expect(road.describeItsPayload("<response><header><resultCode>22</resultCode></header></response>", now).status).toBe("rc_22");
    expect(road.describeItsPayload("Service Unavailable", now).status).toBe("not_json");
  });

  it("maps fetch errors to short ITS tags and signs the relay ITS route separately from ADS-B", () => {
    expect(road.itsFetchErrorTag({ name: "TimeoutError" })).toBe("timeout");
    expect(road.itsFetchErrorTag({ name: "AbortError" })).toBe("timeout");
    expect(road.itsFetchErrorTag(new TypeError("x"))).toBe("net_TypeError");
    expect(road.itsFetchErrorTag(null)).toBe("net_Error");
    expect(road.itsRelaySignatureMessage("1796600000", "busan-new-port")).toBe("1796600000\nits\nbusan-new-port");
    expect(road.itsRelaySignatureMessage("1", "busan-new-port")).not.toBe(relaySignatureMessage("1", "busan-new-port", "", "", ""));
  });

  it("goes direct to ITS only when the relay is unreachable, never when it refused for quota", () => {
    expect(road.itsRelayRefused("http_502:its_unavailable:budget")).toBe(true);
    expect(road.itsRelayRefused("http_502:its_unavailable:rc_-4")).toBe(true);
    expect(road.itsRelayRefused("rc_22")).toBe(true);
    expect(road.itsRelayRefused("timeout")).toBe(false);
    expect(road.itsRelayRefused("net_TypeError")).toBe(false);
    expect(road.itsRelayRefused("http_530")).toBe(false);
    expect(road.itsRelayRefused("http_502:its_unavailable:timeout")).toBe(false);
    expect(road.itsRelayRefused("parse_empty")).toBe(false);
    expect(road.itsRelayRefused("")).toBe(false);
  });
});

/* --- tiny protobuf encoder for GTFS-RT fixtures --- */
function varint(n: number): number[] {
  const out: number[] = [];
  let v = n;
  while (v >= 0x80) {
    out.push((v % 0x80) | 0x80);
    v = Math.floor(v / 0x80);
  }
  out.push(v);
  return out;
}
function tag(field: number, wire: number): number[] {
  return varint(field * 8 + wire);
}
function lenField(field: number, payload: number[]): number[] {
  return [...tag(field, 2), ...varint(payload.length), ...payload];
}
function strField(field: number, s: string): number[] {
  return lenField(field, [...new TextEncoder().encode(s)]);
}
function floatField(field: number, v: number): number[] {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setFloat32(0, v, true);
  return [...tag(field, 5), ...b];
}
function varintField(field: number, v: number): number[] {
  return [...tag(field, 0), ...varint(v)];
}
function vehicleEntity(id: string, label: string, lat: number, lon: number, ts: number): number[] {
  const trip = [...strField(1, "trip-1"), ...strField(5, "F1")];
  const pos = [...floatField(1, lat), ...floatField(2, lon), ...floatField(3, 270), ...floatField(5, 5.5)];
  const veh = [...strField(1, id), ...strField(2, label)];
  const vp = [...lenField(1, trip), ...lenField(2, pos), ...varintField(5, ts), ...lenField(8, veh)];
  return lenField(2, [...strField(1, `e-${id}`), ...lenField(4, vp)]);
}

describe("GTFS-RT VehiclePosition parser and TfNSW ferries", () => {
  const ts = Math.floor(NOW / 1000) - 30;
  const header = lenField(1, [...strField(1, "2.0"), ...varintField(3, ts)]);
  const bytes = new Uint8Array([
    ...header,
    ...vehicleEntity("1001", "Freshwater", -33.8568, 151.2153, ts),
    ...vehicleEntity("1002", "May Gibbs", -33.861, 151.21, ts),
  ]);

  it("decodes lat, lon, bearing, speed, label and route_id", () => {
    const list = gtfs.parseVehiclePositions(bytes);
    expect(list.length).toBe(2);
    const first = list[0];
    expect(first.vehicleId).toBe("1001");
    expect(first.label).toBe("Freshwater");
    expect(first.routeId).toBe("F1");
    expect(first.tripId).toBe("trip-1");
    expect(first.lat).toBeCloseTo(-33.8568, 4);
    expect(first.lon).toBeCloseTo(151.2153, 4);
    expect(first.bearing).toBeCloseTo(270, 3);
    expect(first.speedMps).toBeCloseTo(5.5, 3);
    expect(first.timestamp).toBe(ts);
    expect(first.entityId).toBe("e-1001");
  });

  it("maps ferries to AIS-shaped features without fake MMSI and dedupes against AIS", () => {
    const features = ferries.ferryFeaturesFromPositions(gtfs.parseVehiclePositions(bytes), "-33.880,151.175,-33.825,151.260", NOW);
    expect(features.length).toBe(2);
    expect(features[0].id).toBe("tfnsw-1001");
    expect(features[0].properties.mmsi).toBeNull();
    expect(features[0].properties.source).toBe("tfnsw_gtfs_rt");
    expect(features[0].properties.sog).toBeCloseTo(10.7, 1);
    const ais = [
      { id: 503000001, geometry: { coordinates: [151.3, -33.9] }, properties: { name: "FRESHWATER", type: 60 } },
      { id: 503000002, geometry: { coordinates: [151.2101, -33.8611] }, properties: { name: "OTHER", type: 69 } },
    ];
    expect(ferries.dedupeFerriesAgainstAis(features, ais)).toEqual([]);
    expect(ferries.dedupeFerriesAgainstAis(features, []).length).toBe(2);
  });

  it("uses the vessel name from vehicle.id when vehicle.label is a trip headsign", () => {
    const real = gtfs.parseVehiclePositions(
      new Uint8Array([...header, ...vehicleEntity("Clontarf", "05:50am Circular Quay - Manly", -33.8568, 151.2153, ts)])
    );
    const [f] = ferries.ferryFeaturesFromPositions(real, "-33.880,151.175,-33.825,151.260", NOW);
    expect(f.id).toBe("tfnsw-Clontarf");
    expect(f.properties.name).toBe("Clontarf");
    expect(f.properties.destination).toBe("Circular Quay - Manly");
  });
});

describe("Seoul subway ETA correction", () => {
  const now = Date.parse("2026-12-07T03:00:30Z"); // 12:00:30 KST
  it("uses barvlDt minus elapsed time since recptnDt", () => {
    expect(seoulArrivalEtaSec({ barvlDt: "120", recptnDt: "2026-12-07 12:00:00" }, now)).toBe(90);
  });
  it("falls back to arvlMsg2 when barvlDt is 0", () => {
    expect(seoulArrivalEtaSec({ barvlDt: "0", arvlMsg2: "3분 20초 후 (남영)", recptnDt: "2026-12-07 12:00:00" }, now)).toBe(170);
    expect(seoulArrivalEtaSec({ barvlDt: "0", arvlMsg2: "[4]번째 전역 (용산)" }, now)).toBe(480);
    expect(seoulArrivalEtaSec({ barvlDt: "0", arvlMsg2: "서울 진입" }, now)).toBe(0);
    expect(seoulArrivalEtaSec({ barvlDt: "0", arvlMsg2: "", arvlCd: "5" }, now)).toBe(120);
  });
});

describe("Aircraft card route formatting", () => {
  const route: FlightRouteInfo = {
    origin: { icao: "RKSI", iata: "ICN", city: "Seoul", name: "Incheon", timezone: "Asia/Seoul" },
    destination: { icao: "KJFK", iata: "JFK", city: "New York", name: "JFK", timezone: "America/New_York" },
    terminalOrigin: "2",
    gateOrigin: "233",
    terminalDestination: null,
    gateDestination: null,
    status: "En Route / On Time",
    registration: null,
    aircraftType: "B77W",
    scheduledOut: "2026-12-07T01:00:00Z",
    estimatedOut: null,
    actualOut: "2026-12-07T01:12:00Z",
    scheduledIn: "2026-12-07T15:10:00Z",
    estimatedIn: "2026-12-07T14:52:00Z",
    actualIn: null,
    flightNumber: "KE81",
    operator: "KE",
  };
  const labels = { terminal: "Terminal", gate: "Gate", scheduled: "Sched", estimated: "Est", actual: "Actual" };

  it("formats route, gates and local times", () => {
    expect(formatRouteLine(route)).toBe("ICN → JFK (Seoul → New York)");
    expect(formatGateLine("2", "233", labels)).toBe("Terminal 2 · Gate 233");
    expect(formatGateLine(null, null, labels)).toBeNull();
    expect(formatLocalTime("2026-12-07T01:00:00Z", "Asia/Seoul", "en-GB")).toBe("10:00");
    expect(formatLocalTime("2026-12-07T15:10:00Z", "America/New_York", "en-GB")).toBe("10:10");
    expect(formatLocalTime("2026-12-07T01:00:00Z", null, "en-GB")).toBe("01:00 UTC");
    expect(formatLocalTime(null, "Asia/Seoul", "en-GB")).toBeNull();
  });

  it("builds rows in order and hides rows without data", () => {
    const rows = describeFlightRoute(route, labels, "en-GB", "HL8208");
    expect(rows.map((r) => r.id)).toEqual(["route", "departure", "originGate", "arrival", "status", "aircraft"]);
    expect(rows.find((r) => r.id === "departure")?.value).toBe("Sched 10:00 · Actual 10:12");
    expect(rows.find((r) => r.id === "arrival")?.value).toBe("Sched 10:10 · Est 09:52");
    expect(rows.find((r) => r.id === "aircraft")?.value).toBe("B77W · HL8208");
    expect(describeFlightRoute(null, labels, "en-GB")).toEqual([]);
  });
});

describe("ADS-B callsign cleaning (/api/flights)", () => {
  it("drops the six-bit '@' padding of an unset flight ID", () => {
    expect(serverCallsign("@@@@@@@@")).toBe("");
    expect(serverCallsign("KAL081  ")).toBe("KAL081");
    expect(serverCallsign("aar7@@@@")).toBe("AAR7");
    expect(cleanRegistration(" d-aima ")).toBe("D-AIMA");
    expect(cleanRegistration("@@@@@@")).toBe("");
  });
});

describe("ADS-B relay client helpers", () => {
  it("signs the scene together with its exact coordinate strings", () => {
    const c = relayCoords({ lat: 37.46, lon: 126.442, dist: 24 });
    expect(c).toEqual({ lat: "37.4600", lon: "126.4420", dist: "24" });
    expect(relaySignatureMessage("1796600000", "incheon-airport", c.lat, c.lon, c.dist)).toBe(
      "1796600000\nincheon-airport\n37.4600\n126.4420\n24"
    );
  });

  it("describes relay failures with the per-feed causes", () => {
    expect(describeRelayError(502, { error: "stale", errors: { "adsb.fi": "http_429", "adsb.lol": "daily_cap" } })).toBe(
      "http_502 stale adsb.fi=http_429 adsb.lol=daily_cap"
    );
    expect(describeRelayError(0, null, "TimeoutError")).toBe("TimeoutError");
    expect(describeRelayError(403, { error: "forbidden" })).toBe("http_403 forbidden");
  });
});

describe("Seoul TOPIS outage reporting", () => {
  it("names an empty gateway answer instead of silently simulating", async () => {
    // The Seoul gateway answered HTTP 200 with a 0-byte body on 2026-12-14.
    const realFetch = globalThis.fetch;
    const calls: string[] = [];
    globalThis.fetch = (async (url: string) => {
      calls.push(String(url));
      return new Response("", { status: 200 });
    }) as typeof fetch;
    try {
      // @ts-ignore -- JS module without declarations
      const mod = await import("../functions/api/traffic.js");
      const t = mod.__test as { fetchSeoulTopis: (cfg: unknown, key: string) => Promise<{ flow: unknown; status: string }> };
      const r = await t.fetchSeoulTopis({ seoulLinks: ["1", "2"], krFreeFlowKmh: 45 }, "k");
      expect(r.flow).toBe(null);
      expect(r.status).toBe("unusable empty(2/2)");
      expect(calls.length).toBe(2);
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});
