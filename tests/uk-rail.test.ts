import { describe, expect, it } from "vitest";
// Pages Functions are plain JS (no .d.ts); imports are typed `any` on purpose.
// @ts-ignore -- JS module without declarations
import * as uk from "../functions/api/_uk_rail.js";

// 2026-12-07 00:10 UTC = 00:10 GMT in London (winter, no BST)
const NOW = Date.parse("2026-12-07T00:10:00Z");

function rttService(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    temporalData: {
      arrival: {
        scheduleInternal: "2026-12-06T23:51:00",
        scheduleAdvertised: "2026-12-06T23:51:00",
        realtimeForecast: "2026-12-07T00:14:00",
        isCancelled: false,
      },
      departure: {
        scheduleInternal: "2026-12-06T23:52:00",
        scheduleAdvertised: "2026-12-06T23:52:00",
        realtimeForecast: "2026-12-07T00:15:00",
        isCancelled: false,
      },
      scheduledCallType: "ADVERTISED_OPEN",
      realtimeCallType: "ADVERTISED_OPEN",
      displayAs: "CALL",
      isInterpolated: false,
    },
    locationMetadata: { platform: { planned: "A", forecast: "A" }, numberOfVehicles: 12 },
    scheduleMetadata: {
      uniqueIdentity: "gb-nr:C02560:2026-12-06",
      namespace: "gb-nr",
      identity: "C02560",
      departureDate: "2026-12-06",
      operator: { code: "TL", name: "Thameslink" },
      modeType: "TRAIN",
      inPassengerService: true,
      trainReportingIdentity: "9W17",
    },
    origin: [{ location: { description: "Mill Hill Broadway" } }],
    destination: [{ location: { description: "Brighton" } }],
    ...over,
  };
}

describe("London local time (RTT timestamps without offset)", () => {
  it("treats winter wall-clock as GMT", () => {
    expect(uk.londonLocalToEpochMs("2026-12-07T00:14:00")).toBe(Date.parse("2026-12-07T00:14:00Z"));
  });

  it("treats summer wall-clock as BST (UTC+1)", () => {
    expect(uk.londonLocalToEpochMs("2026-07-01T12:00:00")).toBe(Date.parse("2026-07-01T11:00:00Z"));
  });

  it("keeps explicit offsets and rejects junk", () => {
    expect(uk.londonLocalToEpochMs("2026-07-01T12:00:00+01:00")).toBe(Date.parse("2026-07-01T11:00:00Z"));
    expect(uk.londonLocalToEpochMs("2026-12-07T00:09:42Z")).toBe(Date.parse("2026-12-07T00:09:42Z"));
    expect(uk.londonLocalToEpochMs("")).toBeNull();
    expect(uk.londonLocalToEpochMs("soon")).toBeNull();
  });

  it("knows the 2026 BST boundaries (29 Mar, 25 Oct 01:00 UTC)", () => {
    expect(uk.isBritishSummerTime(Date.parse("2026-03-29T00:59:00Z"))).toBe(false);
    expect(uk.isBritishSummerTime(Date.parse("2026-03-29T01:00:00Z"))).toBe(true);
    expect(uk.isBritishSummerTime(Date.parse("2026-10-25T00:59:00Z"))).toBe(true);
    expect(uk.isBritishSummerTime(Date.parse("2026-10-25T01:00:00Z"))).toBe(false);
  });
});

describe("Realtime Trains St Pancras line-up parser", () => {
  it("maps a Thameslink call to the corridor record shape", () => {
    const [t] = uk.parseRttLocationLineUp({ services: [rttService()] }, NOW);
    expect(t).toEqual({
      id: "rtt-C02560-2026-12-06",
      lineCode: "Thameslink",
      name: "Thameslink 9W17 (Brighton)",
      destination: "Brighton",
      platform: "Platform A",
      etaSec: 240,
      delayMin: 23,
      source: "rtt",
    });
  });

  it("maps operators onto the seeded St Pancras lineCodes", () => {
    expect(uk.rttLineCode("TL", "Thameslink")).toBe("Thameslink");
    expect(uk.rttLineCode("EM", "East Midlands Railway")).toBe("EMR");
    expect(uk.rttLineCode("SE", "Southeastern")).toBe("HS1");
    expect(uk.rttLineCode("ES", "Eurostar")).toBe("Eurostar");
    expect(uk.rttLineCode("", "Southeastern")).toBe("HS1");
    expect(uk.rttLineCode("XX", "")).toBe("XX");
  });

  it("drops passes, cancellations, departed and far-future services", () => {
    const pass = rttService({ temporalData: { displayAs: "PASS", pass: { scheduleInternal: "2026-12-07T00:20:00" } } });
    const nullDisplay = rttService({ temporalData: { displayAs: null } });
    const cancelled = rttService({
      temporalData: { ...(rttService().temporalData as object), displayAs: "CANCELLED" },
    });
    const departed = rttService({
      temporalData: {
        ...(rttService().temporalData as object),
        departure: { scheduleAdvertised: "2026-12-07T00:05:00", realtimeActual: "2026-12-07T00:06:00" },
      },
    });
    const later = rttService({
      temporalData: {
        displayAs: "CALL",
        arrival: { scheduleAdvertised: "2026-12-07T02:00:00" },
        departure: { scheduleAdvertised: "2026-12-07T02:01:00" },
      },
    });
    expect(uk.parseRttLocationLineUp({ services: [pass, nullDisplay, cancelled, departed, later] }, NOW)).toEqual([]);
  });

  it("labels terminating EMR arrivals by origin and starts-here trains by departure", () => {
    const emr = rttService({
      temporalData: {
        displayAs: "CALL",
        arrival: { scheduleAdvertised: "2026-12-07T00:30:00", realtimeForecast: "2026-12-07T00:30:00" },
      },
      scheduleMetadata: {
        uniqueIdentity: "gb-nr:L12345:2026-12-06",
        operator: { code: "EM", name: "East Midlands Railway" },
        trainReportingIdentity: "1B99",
      },
      origin: [{ location: { description: "Sheffield" } }],
      destination: [{ location: { description: "London St Pancras International" } }],
      locationMetadata: { platform: { planned: "3" } },
    });
    const hs1 = rttService({
      temporalData: {
        displayAs: "STARTS",
        departure: { scheduleAdvertised: "2026-12-07T00:12:00", realtimeForecast: "2026-12-07T00:13:00" },
      },
      scheduleMetadata: {
        uniqueIdentity: "gb-nr:W1:2026-12-07",
        operator: { code: "SE", name: "Southeastern" },
        trainReportingIdentity: "1F55",
      },
      destination: [{ location: { description: "Ashford International" } }],
      locationMetadata: {},
    });
    const out = uk.parseRttLocationLineUp({ services: [emr, hs1] }, NOW);
    expect(out.map((t: { lineCode: string }) => t.lineCode)).toEqual(["HS1", "EMR"]);
    expect(out[0]).toMatchObject({ etaSec: 180, delayMin: 1, platform: "St Pancras International" });
    expect(out[1]).toMatchObject({ destination: "Sheffield → St Pancras", platform: "Platform 3", etaSec: 1200 });
  });

  it("tolerates empty or malformed payloads", () => {
    expect(uk.parseRttLocationLineUp(null, NOW)).toEqual([]);
    expect(uk.parseRttLocationLineUp({ services: "x" }, NOW)).toEqual([]);
    expect(uk.parseRttLocationLineUp({ services: [{}] }, NOW)).toEqual([]);
  });
});

describe("TfL King's Cross St Pancras arrivals parser", () => {
  const arrivals = [
    { id: "2", vehicleId: "215", lineName: "Circle", destinationName: "Edgware Road (Circle Line) Underground Station", platformName: "Eastbound - Platform 2", timeToStation: 1353 },
    { id: "1", vehicleId: "301", lineName: "Victoria", destinationName: "Brixton Underground Station", platformName: "Southbound - Platform 5", timeToStation: 95 },
    { id: "1b", vehicleId: "301", lineName: "Victoria", destinationName: "Brixton Underground Station", timeToStation: 96 },
    { id: "3", vehicleId: "077", lineName: "Piccadilly", towards: "Heathrow", timeToStation: 300.6 },
  ];

  it("dedupes vehicles, sorts by ETA and maps lineCodes", () => {
    const out = uk.parseTflArrivals(arrivals);
    expect(out.map((t: { lineCode: string }) => t.lineCode)).toEqual(["Victoria", "Piccadilly", "Circle"]);
    expect(out[0]).toEqual({
      id: "tfl-1",
      lineCode: "Victoria",
      name: "TfL Victoria #301 (Brixton)",
      destination: "Brixton",
      platform: "Southbound - Platform 5",
      etaSec: 95,
      delayMin: 0,
      source: "tfl",
    });
    expect(out[1]).toMatchObject({ destination: "Heathrow", etaSec: 301, platform: "King's Cross St Pancras" });
    expect(out[2].destination).toBe("Edgware Road (Circle Line)");
  });

  it("returns [] for non-array payloads and respects the limit", () => {
    expect(uk.parseTflArrivals({ message: "rate limited" })).toEqual([]);
    expect(uk.parseTflArrivals(arrivals, 1)).toHaveLength(1);
  });
});

describe("St Pancras merge and error reasons", () => {
  it("puts National Rail before Underground so surface tracks get surface trains", () => {
    const merged = uk.mergeStPancras([{ id: "rtt-a" }], [{ id: "tfl-b" }, { id: "tfl-c" }]);
    expect(merged.map((t: { id: string }) => t.id)).toEqual(["rtt-a", "tfl-b", "tfl-c"]);
    expect(uk.mergeStPancras(undefined, [{ id: "tfl-b" }])).toHaveLength(1);
  });

  it("reports short secret-free failure reasons", () => {
    expect(uk.sourceErrorReason("tfl", new Error("tfl_429"))).toBe("tfl_429");
    expect(uk.sourceErrorReason("rtt", new Error("rtt_token_401"))).toBe("rtt_token_401");
    const timeout = new Error("The operation was aborted due to timeout https://x?app_key=secret");
    timeout.name = "TimeoutError";
    expect(uk.sourceErrorReason("tfl", timeout)).toBe("tfl_timeouterror");
  });
});
