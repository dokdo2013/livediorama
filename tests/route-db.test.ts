import { describe, expect, it } from "vitest";
// @ts-ignore -- JS module without declarations
import * as rdb from "../functions/api/_routes.js";
// @ts-ignore -- JS module without declarations
import * as fa from "../functions/api/_flightaware.js";
import { describeFlightRoute, isCommunityRoute } from "../src/core/flight-route";
import type { FlightRouteInfo } from "../src/adapters/adsb-flights";

const AP = {
  EGPH: { name: "Edinburgh Airport", icao: "EGPH", iata: "EDI", location: "Edinburgh", lat: 55.950001, lon: -3.3725 },
  KJFK: { name: "John F Kennedy International Airport", icao: "KJFK", iata: "JFK", location: "New York", lat: 40.6398, lon: -73.7789 },
  KORD: { name: "Chicago O'Hare International Airport", icao: "KORD", iata: "ORD", location: "Chicago", lat: 41.9786, lon: -87.9048 },
  CYYZ: { name: "Lester B. Pearson International Airport", icao: "CYYZ", iata: "YYZ", location: "Toronto", lat: 43.6772, lon: -79.6306 },
  KSAT: { name: "San Antonio International Airport", icao: "KSAT", iata: "SAT", location: "San Antonio", lat: 29.5337, lon: -98.4698 },
  KCVG: { name: "Cincinnati Northern Kentucky International Airport", icao: "KCVG", iata: "CVG", location: "Cincinnati", lat: 39.0488, lon: -84.6678 },
  KPHL: { name: "Philadelphia International Airport", icao: "KPHL", iata: "PHL", location: "Philadelphia", lat: 39.8719, lon: -75.2411 },
};

/** Same shape as https://vrs-standing-data.adsb.lol/routes/DA/DAL209.json (2026-12-07). */
function routeFile(callsign: string, codes: Array<keyof typeof AP>) {
  return {
    callsign,
    number: callsign.slice(3),
    airline_code: callsign.slice(0, 3),
    airport_codes: codes.join("-"),
    _airport_codes_iata: codes.map((c) => AP[c].iata).join("-"),
    _airports: codes.map((c) => ({ ...AP[c], countryiso2: "US", alt_feet: 13, alt_meters: 3.96 })),
  };
}

const plane = (over: Record<string, unknown>) => ({
  id: "abc123",
  icao24: "abc123",
  callsign: "DAL209",
  lat: 40.7,
  lon: -73.6,
  altitudeM: 900,
  speedKt: 180,
  heading: 220,
  verticalRateFpm: -900,
  onGround: false,
  ...over,
});

describe("Route database (VRS standing data via adsb.lol)", () => {
  it("builds the per-callsign URL and only accepts airline callsigns", () => {
    expect(rdb.routeDbUrl("DAL209")).toBe("https://vrs-standing-data.adsb.lol/routes/DA/DAL209.json");
    expect(rdb.isRouteDbCallsign("KAL081")).toBe(true);
    expect(rdb.isRouteDbCallsign("N563SM")).toBe(false);
    expect(rdb.isRouteDbCallsign("HL8208")).toBe(false);
  });

  it("parses a route file in flight order and refuses files whose airport list does not match the codes", () => {
    const entry = rdb.parseRouteDb(routeFile("DAL209", ["EGPH", "KJFK"]));
    expect(entry.airports.map((a: { icao: string }) => a.icao)).toEqual(["EGPH", "KJFK"]);
    expect(entry.airports[1]).toMatchObject({ iata: "JFK", city: "New York" });
    const broken = { ...routeFile("DAL209", ["EGPH", "KJFK"]), airport_codes: "EGPH-XXXX-KJFK" };
    expect(rdb.parseRouteDb(broken)).toBeNull();
    expect(rdb.parseRouteDb({ airport_codes: "KJFK", _airports: [AP.KJFK] })).toBeNull();
    expect(rdb.parseRouteDb(null)).toBeNull();
  });

  it("measures the distance from a point to a great-circle leg", () => {
    // JFK itself lies on the EDI -> JFK leg
    expect(rdb.segmentDistanceKm(AP.KJFK.lat, AP.KJFK.lon, AP.EGPH, AP.KJFK)).toBeLessThan(1);
    // Allentown PA is about 120 km west of JFK, past the JFK end of the leg
    const d = rdb.segmentDistanceKm(40.44, -75.44, AP.EGPH, AP.KJFK);
    expect(d).toBeGreaterThan(100);
    expect(d).toBeLessThan(160);
  });

  it("keeps a leg that fits the live aircraft and drops one far from it", () => {
    const dal = rdb.parseRouteDb(routeFile("DAL209", ["EGPH", "KJFK"]));
    const ok = rdb.pickPlausibleLeg(dal, plane({}));
    expect(ok.reason).toBe("ok");
    expect(ok.leg.origin.icao).toBe("EGPH");
    expect(ok.leg.destination.iata).toBe("JFK");

    // UAL1708 is in the table as ORD -> YYZ, but was seen near Allentown on 2026-12-07 (flight number reused)
    const ual = rdb.parseRouteDb(routeFile("UAL1708", ["KORD", "CYYZ"]));
    expect(rdb.pickPlausibleLeg(ual, plane({ callsign: "UAL1708", lat: 40.442917, lon: -75.43927 })).reason).toBe("far");
  });

  it("drops a leg the aircraft is flying the wrong way (climbing out of the destination)", () => {
    const dal = rdb.parseRouteDb(routeFile("DAL209", ["EGPH", "KJFK"]));
    const climbing = plane({ verticalRateFpm: 1800, heading: 40 });
    expect(rdb.pickPlausibleLeg(dal, climbing)).toEqual({ leg: null, reason: "direction" });
  });

  it("picks the out-bound leg of an out-and-back route by the track", () => {
    const aal = rdb.parseRouteDb(routeFile("AAL3059", ["KORD", "KSAT", "KORD"]));
    const southbound = plane({ callsign: "AAL3059", lat: 35.9, lon: -93.5, altitudeM: 10600, speedKt: 450, heading: 215, verticalRateFpm: 0 });
    const pick = rdb.pickPlausibleLeg(aal, southbound);
    expect(pick.reason).toBe("ok");
    expect([pick.leg.origin.icao, pick.leg.destination.icao]).toEqual(["KORD", "KSAT"]);
  });

  it("refuses to guess between two legs at a middle stop when the aircraft gives no direction", () => {
    const edv = rdb.parseRouteDb(routeFile("EDV5034", ["KCVG", "KPHL", "KCVG"]));
    const parked = plane({ callsign: "EDV5034", lat: AP.KPHL.lat, lon: AP.KPHL.lon, onGround: true, altitudeM: 0, speedKt: 5 });
    expect(rdb.pickPlausibleLeg(edv, parked)).toEqual({ leg: null, reason: "ambiguous" });
  });

  it("merges with FlightAware: FlightAware wins, the table fills the rest, and both counts are reported", () => {
    const dal = rdb.parseRouteDb(routeFile("DAL209", ["EGPH", "KJFK"]));
    const leg = rdb.pickPlausibleLeg(dal, plane({})).leg;
    const faRoute = { origin: { icao: "EGPH" }, destination: { icao: "KJFK" }, gateDestination: "B30" };
    const faNoAirports = { origin: null, destination: null, status: "Scheduled" };
    const aircraft: Array<Record<string, any>> = [
      { icao24: "a1", callsign: "DAL209", route: { ...faRoute } },
      { icao24: "a2", callsign: "DAL210", route: null },
      { icao24: "a3", callsign: "JBU1", route: { ...faNoAirports } },
      { icao24: "a4", callsign: "N1", route: null },
    ];
    const legs = new Map([
      ["a1", leg],
      ["a2", leg],
      ["a3", leg],
    ]);
    const counts = rdb.mergeRoutes(aircraft, legs);
    expect(counts).toEqual({ routeMatched: 3, faMatched: 2, dbMatched: 1 });
    expect(aircraft[0].route.routeSource).toBe("flightaware");
    expect(aircraft[0].route.gateDestination).toBe("B30");
    expect(aircraft[1].route.routeSource).toBe("vrs-standing-data");
    expect(aircraft[1].route.origin).toEqual({ icao: "EGPH", iata: "EDI", city: "Edinburgh", name: "Edinburgh Airport", timezone: null });
    expect(aircraft[1].route.gateDestination).toBeNull();
    expect(aircraft[1].route.status).toBeNull();
    expect(aircraft[2].route.routeSource).toBe("flightaware+vrs-standing-data");
    expect(aircraft[2].route.destination.iata).toBe("JFK");
    expect(aircraft[3].route).toBeNull();
  });

  it("prunes expired cache entries and caps the stored map", () => {
    const now = 1_000_000;
    const kept = rdb.pruneEntries({ A: { e: null, x: now + 1 }, B: { e: null, x: now - 1 } }, now);
    expect(Object.keys(kept)).toEqual(["A"]);
    const many: Record<string, { e: null; x: number }> = {};
    for (let i = 0; i < rdb.ROUTE_MAX_ENTRIES + 50; i++) many[`C${i}`] = { e: null, x: now + 1000 + i };
    expect(Object.keys(rdb.pruneEntries(many, now)).length).toBe(rdb.ROUTE_MAX_ENTRIES);
  });

  it("asks FlightAware about callsigns the table could not resolve first, without changing the caps", () => {
    const index = fa.indexLegs([]);
    const aircraft = [
      { callsign: "JJA7C", registration: null, onGround: true, altitudeM: 0 },
      { callsign: "AAR111", registration: null, onGround: false, altitudeM: 900 },
      { callsign: "KAL081", registration: null, onGround: false, altitudeM: 3000 },
    ];
    expect(fa.lookupCandidates(aircraft, index, Date.now())).toEqual(["JJA7C", "AAR111", "KAL081"]);
    expect(fa.lookupCandidates(aircraft, index, Date.now(), new Set(["JJA7C"]))).toEqual(["AAR111", "KAL081", "JJA7C"]);
    expect(fa.LOOKUPS_PER_REQUEST).toBe(3);
    expect(fa.DAILY_LOOKUP_CAP).toBe(180);
    expect(fa.worstCaseMonthlyUsd()).toBeLessThanOrEqual(90);
  });
});

describe("Aircraft card: community route source", () => {
  const base: FlightRouteInfo = {
    origin: { icao: "EGPH", iata: "EDI", city: "Edinburgh", name: "Edinburgh Airport", timezone: null },
    destination: { icao: "KJFK", iata: "JFK", city: "New York", name: "JFK", timezone: null },
    terminalOrigin: null,
    gateOrigin: null,
    terminalDestination: null,
    gateDestination: null,
    status: null,
    registration: null,
    aircraftType: null,
    scheduledOut: null,
    estimatedOut: null,
    actualOut: null,
    scheduledIn: null,
    estimatedIn: null,
    actualIn: null,
    flightNumber: null,
    operator: null,
  };
  const labels = {
    terminal: "Terminal",
    gate: "Gate",
    scheduled: "Sched",
    estimated: "Est",
    actual: "Actual",
    communityRouteSource: "Community route database (VRS standing data), not live schedule data",
  };

  it("labels a route from the community table right under the route line", () => {
    const route = { ...base, routeSource: "vrs-standing-data" };
    expect(isCommunityRoute(route)).toBe(true);
    const rows = describeFlightRoute(route, labels, "en-GB");
    expect(rows.map((r) => r.id)).toEqual(["route", "routeSource"]);
    expect(rows[0].value).toBe("EDI → JFK (Edinburgh → New York)");
    expect(rows[1].value).toContain("VRS standing data");
  });

  it("adds no source row for FlightAware routes", () => {
    const route = { ...base, routeSource: "flightaware", status: "En Route" };
    expect(isCommunityRoute(route)).toBe(false);
    expect(describeFlightRoute(route, labels, "en-GB").map((r) => r.id)).toEqual(["route", "status"]);
    expect(isCommunityRoute({ ...base, routeSource: "flightaware+vrs-standing-data" })).toBe(true);
  });
});
