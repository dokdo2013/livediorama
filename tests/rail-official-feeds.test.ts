import { describe, expect, it } from "vitest";
// Pages Functions are plain JS (no .d.ts); imports are typed `any` on purpose.
// @ts-ignore -- JS module without declarations
import * as mta from "../functions/api/_mta.js";
// @ts-ignore -- JS module without declarations
import * as korail from "../functions/api/_korail.js";
// @ts-ignore -- JS module without declarations
import * as uk from "../functions/api/_uk_rail.js";
// @ts-ignore -- JS module without declarations
import * as odptTokyo from "../functions/api/_odpt_tokyo.js";

/* --- tiny protobuf encoder for GTFS-RT TripUpdate fixtures --- */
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
const tag = (field: number, wire: number): number[] => varint(field * 8 + wire);
const lenField = (field: number, payload: number[]): number[] => [...tag(field, 2), ...varint(payload.length), ...payload];
const strField = (field: number, s: string): number[] => lenField(field, [...new TextEncoder().encode(s)]);
const varintField = (field: number, v: number): number[] => [...tag(field, 0), ...varint(v)];

/** StopTimeUpdate { arrival = 2 { time = 2 }, departure = 3 { time = 2 }, stop_id = 4 } */
function stu(stopId: string, arr: number | null, dep: number | null): number[] {
  return lenField(2, [
    ...(arr ? lenField(2, varintField(2, arr)) : []),
    ...(dep ? lenField(3, varintField(2, dep)) : []),
    ...strField(4, stopId),
  ]);
}
function tripUpdate(entityId: string, tripId: string, routeId: string, stops: number[][]): number[] {
  const trip = lenField(1, [...strField(1, tripId), ...strField(5, routeId)]);
  return lenField(2, [...strField(1, entityId), ...lenField(3, [...trip, ...stops.flat()])]);
}

const NOW_SEC = Math.floor(Date.parse("2026-12-07T14:40:00Z") / 1000);

describe("MTA GTFS-RT TripUpdates at Grand Central", () => {
  it("matches subway N/S platforms but never other Metro-North stops that share a prefix", () => {
    expect(mta.stopMatches("631N", ["631", "723"])).toBe(true);
    expect(mta.stopMatches("723S", ["631", "723"])).toBe(true);
    expect(mta.stopMatches("6310", ["631"])).toBe(false);
    expect(mta.stopMatches("1", ["1"])).toBe(true);
    expect(mta.stopMatches("14", ["1"])).toBe(false); // Metro-North stop 14 is not Grand Central
    expect(mta.stopMatches("", ["1"])).toBe(false);
  });

  it("keeps LIRR trains calling at Grand Central Madison (stop 349) within 30 min", () => {
    const bytes = new Uint8Array([
      // Port Washington arrival in 12 min
      ...tripUpdate("e1", "GO203_26_6463_2972_METS", "9", [stu("50", NOW_SEC - 600, NOW_SEC - 590), stu("349", NOW_SEC + 720, null)]),
      // Ronkonkoma departure in 3 min
      ...tripUpdate("e2", "GO203_26_2014", "4", [stu("349", null, NOW_SEC + 180), stu("241", NOW_SEC + 900, NOW_SEC + 960)]),
      // Babylon arrival 2 hours away: dropped
      ...tripUpdate("e3", "GO203_26_6265", "1", [stu("349", NOW_SEC + 7200, null)]),
      // Penn Station only: dropped
      ...tripUpdate("e4", "GO203_26_7763", "8", [stu("237", NOW_SEC + 300, null)]),
    ]);
    const calls = mta.parseTripUpdateCalls(bytes, { stopIds: ["349"], nowSec: NOW_SEC });
    expect(calls.map((c: { tripId: string }) => c.tripId)).toEqual(["GO203_26_2014", "GO203_26_6463_2972_METS"]);
    const recs = mta.lirrRecords(calls);
    expect(recs[0]).toEqual({
      id: "LIRR-GO203_26_2014",
      lineCode: "LIRR Madison",
      name: "LIRR Ronkonkoma #2014",
      destination: "Ronkonkoma",
      platform: "Grand Central Madison",
      etaSec: 180,
      delayMin: 0,
      source: "gtfs_rt",
    });
    expect(recs[1].name).toBe("LIRR Port Washington #6463");
    expect(recs[1].destination).toBe("Grand Central Madison");
    expect(recs[1].etaSec).toBe(720);
  });

  it("maps every Metro-North route to the MNR corridor and subway 7 to Line 7", () => {
    const mnr = mta.metroNorthRecords([{ entityId: "m", tripId: "t_1234", routeId: "4", stopId: "1", etaSec: 60, arrives: true, departs: false }]);
    expect(mnr[0].lineCode).toBe("MNR Upper");
    const sub = mta.subwayRecords([
      { entityId: "s7", tripId: "x_7", routeId: "7", stopId: "723N", etaSec: 30, arrives: true, departs: true },
      { entityId: "s4", tripId: "x_4", routeId: "4", stopId: "631S", etaSec: 40, arrives: true, departs: true },
    ]);
    expect(sub.map((r: { lineCode: string; destination: string }) => `${r.lineCode}/${r.destination}`)).toEqual([
      "Line 7/Northbound",
      "Lexington 456/Southbound",
    ]);
  });
});

describe("KORAIL official timetable (TAGO train info) at Seoul Station", () => {
  const NOW = Date.parse("2026-12-07T00:50:00Z"); // 09:50 KST

  it("parses KST stamps, strips train number padding and handles single-object items", () => {
    expect(korail.kstStampToMs("20261207095500")).toBe(Date.parse("2026-12-07T00:55:00Z"));
    expect(korail.kstStampToMs("bad")).toBeNull();
    expect(korail.kstDate(Date.parse("2026-12-07T15:30:00Z"))).toBe("20261208");
    const one = korail.parseTagoTrainInfo({
      response: {
        body: {
          items: {
            item: {
              trainno: "00101",
              traingradename: "KTX",
              depplacename: "서울",
              arrplacename: "부산",
              depplandtime: 20261207095500,
              arrplandtime: 20261207123000,
            },
          },
        },
      },
    });
    expect(one).toEqual([
      {
        trainNo: "101",
        grade: "KTX",
        depPlace: "서울",
        arrPlace: "부산",
        depMs: Date.parse("2026-12-07T00:55:00Z"),
        arrMs: Date.parse("2026-12-07T03:30:00Z"),
      },
    ]);
    expect(korail.parseTagoTrainInfo({ response: { body: { items: "" } } })).toEqual([]);
    expect(korail.parseTagoTrainInfo(null)).toEqual([]);
  });

  it("maps TAGO grades onto the seeded Seoul Station lineCodes", () => {
    expect(korail.tagoLineCode("KTX")).toBe("KTX");
    expect(korail.tagoLineCode("KTX-산천(A-type)")).toBe("KTX-Sancheon");
    expect(korail.tagoLineCode("KTX-청룡")).toBe("KTX-Cheongryong");
    expect(korail.tagoLineCode("KTX-이음")).toBe("KTX-Eum");
    expect(korail.tagoLineCode("ITX-새마을")).toBe("ITX-Saemaeul");
    expect(korail.tagoLineCode("ITX-마음")).toBe("ITX-Maeum");
    expect(korail.tagoLineCode("무궁화호")).toBe("Mugunghwa");
  });

  it("builds timetable records in the next 30 min, departures by Seoul departure time, deduped", () => {
    const row = (trainNo: string, grade: string, dep: string, arr: string, depT: string, arrT: string) => ({
      trainNo,
      grade,
      depPlace: dep,
      arrPlace: arr,
      depMs: korail.kstStampToMs(depT),
      arrMs: korail.kstStampToMs(arrT),
    });
    const pairs = korail.TAGO_PAIRS;
    const rows = pairs.map(() => [] as unknown[]);
    rows[0] = [row("101", "KTX", "서울", "부산", "20261207095500", "20261207123000")]; // Seoul -> Busan
    rows[2] = [row("807", "KTX-이음", "서울", "강릉", "20261207101000", "20261207120000")]; // Seoul -> Gangneung
    rows[3] = [
      row("101", "KTX", "서울", "대전", "20261207095500", "20261207105500"), // same train via Daejeon: deduped
      row("251", "KTX-산천", "서울", "대전", "20261207100500", "20261207110500"),
      row("999", "KTX", "서울", "대전", "20261207120000", "20261207130000"), // 2 h away: dropped
    ];
    rows[4] = [row("130", "KTX", "부산", "서울", "20261207072000", "20261207095200")]; // Busan -> Seoul arrival
    const recs = korail.seoulTimetableRecords(pairs, rows, NOW);
    expect(recs.map((r: { id: string; etaSec: number }) => `${r.id}@${r.etaSec}`)).toEqual([
      "korail-arr-130@120",
      "korail-dep-101@300",
      "korail-dep-251@900",
      "korail-dep-807@1200",
    ]);
    const dep = recs.find((r: { id: string }) => r.id === "korail-dep-101");
    expect(dep).toMatchObject({
      lineCode: "KTX",
      name: "KTX 101 (Busan)",
      destination: "Busan",
      source: "official_timetable",
      provider: korail.KORAIL_TIMETABLE_PROVIDER,
      strictLine: true,
    });
    expect(recs.find((r: { id: string }) => r.id === "korail-dep-251").destination).toBe("via Daejeon");
    expect(recs.find((r: { id: string }) => r.id === "korail-arr-130").destination).toBe("Busan → Seoul");
    expect(recs.find((r: { id: string }) => r.id === "korail-dep-807").lineCode).toBe("KTX-Eum");
  });
});

describe("Realtime Trains King's Cross (LNER) and cached line-up ageing", () => {
  const NOW = Date.parse("2026-12-07T00:10:00Z");
  const svc = (code: string, name: string, dest: string) => ({
    temporalData: {
      departure: { scheduleAdvertised: "2026-12-07T00:30:00", isCancelled: false },
      displayAs: "ORIGIN",
    },
    locationMetadata: { platform: { planned: "5" } },
    scheduleMetadata: {
      uniqueIdentity: `gb-nr:X${code}:2026-12-07`,
      identity: `X${code}`,
      operator: { code, name },
      inPassengerService: true,
      trainReportingIdentity: "1S25",
    },
    origin: [{ location: { description: "London Kings Cross" } }],
    destination: [{ location: { description: dest } }],
  });

  it("keeps only LNER at King's Cross and labels terminating trains by origin", () => {
    const arriving = {
      ...svc("GR", "London North Eastern Railway", "London Kings Cross"),
      temporalData: { arrival: { scheduleAdvertised: "2026-12-07T00:20:00" }, displayAs: "DESTINATION" },
      origin: [{ location: { description: "Edinburgh" } }],
    };
    const recs = uk.parseRttLocationLineUp(
      { services: [svc("GN", "Great Northern", "Cambridge"), svc("GR", "London North Eastern Railway", "Leeds"), arriving] },
      NOW,
      8,
      { stationRe: /king'?s\s*cross/i, stationLabel: "King's Cross", defaultPlatform: "King's Cross", operators: ["LNER"] }
    );
    expect(recs.map((r: { lineCode: string; destination: string; etaSec: number }) => `${r.lineCode}|${r.destination}|${r.etaSec}`)).toEqual([
      "LNER|Edinburgh → King's Cross|600",
      "LNER|Leeds|1200",
    ]);
    expect(uk.rttLineCode("", "London North Eastern Railway")).toBe("LNER");
  });

  it("counts cached ETAs down and drops trains that left, keeping ones dwelling at the platform", () => {
    const at = NOW - 120_000;
    const aged = uk.ageRailRecords(
      [
        { id: "a", etaSec: 300 },
        { id: "b", etaSec: 30 }, // left 90 s ago
        { id: "c", etaSec: 0 }, // dwelling when measured
      ],
      at,
      NOW
    );
    expect(aged).toEqual([
      { id: "a", etaSec: 180 },
      { id: "c", etaSec: 0 },
    ]);
    expect(uk.ageRailRecords(null, at, NOW)).toEqual([]);
  });
});


describe("ODPT Marunouchi trains around Tokyo Station", () => {
  const ST = "odpt.Station:TokyoMetro.Marunouchi.";
  const train = (n: string, from: string, to: string | null, dir: string) => ({
    "odpt:railway": "odpt.Railway:TokyoMetro.Marunouchi",
    "odpt:trainNumber": n,
    "odpt:fromStation": ST + from,
    "odpt:toStation": to ? ST + to : null,
    "odpt:railDirection": "odpt.RailDirection:TokyoMetro." + dir,
    "odpt:destinationStation": [ST + dir],
    "odpt:delay": 120,
  });
  it("keeps only trains at, running into, or one stop before Tokyo, with position-derived ETAs", () => {
    const out = odptTokyo.marunouchiNearTokyo([
      train("A1", "Tokyo", null, "Ikebukuro"),
      train("A2", "Ginza", "Tokyo", "Ikebukuro"),
      train("A3", "Otemachi", null, "Ogikubo"),
      train("X1", "Tokyo", "Otemachi", "Ikebukuro"), // already left Tokyo
      train("X2", "Otemachi", null, "Ikebukuro"), // past Tokyo
      train("X3", "Shinjuku", null, "Ogikubo"), // far away
      { ...train("X4", "Tokyo", null, "Ikebukuro"), "odpt:railway": "odpt.Railway:TokyoMetro.Tozai" },
    ]);
    expect(out.map((t: { id: string }) => t.id)).toEqual(["odpt-A1", "odpt-A2", "odpt-A3"]);
    expect(out.map((t: { etaSec: number }) => t.etaSec)).toEqual([0, 60, 150]);
    expect(out[0].delayMin).toBe(2);
    expect(out[0].lineCode).toBe("Marunouchi");
  });
  it("returns an empty list without a key instead of sample trains", async () => {
    const r = await odptTokyo.fetchTokyoOdpt("");
    expect(r.trains).toEqual([]);
  });
});

describe("Toei buses at Tokyo Station (keyless while the ODPT key is pending)", () => {
  it("counts only fresh buses on Tokyo Station routes", () => {
    const now = Date.parse("2026-12-15T09:00:00+09:00");
    const bus = (route: string, date: string) => ({ "odpt:busroute": `odpt.Busroute:Toei.${route}`, "dc:date": date });
    const r = odptTokyo.toeiBusesAtTokyo(
      [
        bus("Higashi16", "2026-12-15T08:59:30+09:00"),
        bus("T03", "2026-12-15T08:58:00+09:00"),
        bus("Ichi01", "2026-12-15T08:59:30+09:00"), // not a Tokyo Station route
        bus("Higashi15", "2026-12-15T08:40:00+09:00"), // stale
      ],
      now
    );
    expect(r.live).toBe(2);
    expect(r.routes).toEqual(["東16", "都03"]);
    expect(odptTokyo.toeiRouteLabel("Higashi42-1")).toBe("東42-1");
    expect(odptTokyo.toeiRouteLabel("T05-2Shutsunyuu")).toBe("都05-2(出入)");
    expect(odptTokyo.toeiRouteLabel("Ichi01")).toBe("Ichi01");
    expect(odptTokyo.toeiBusesAtTokyo(null, now)).toEqual({ live: 0, routes: [] });
  });
});

describe("Toei last-good fallback at Tokyo Station", () => {
  it("keeps a <=5 min reading marked stale and drops older ones", () => {
    const now = Date.parse("2026-12-15T13:00:00+09:00");
    const good = { provider: "ODPT Toei Bus (keyless public API)", observedAt: "2026-12-15T03:57:00.000Z", live: 12, routes: ["東16"] };
    const kept = odptTokyo.toeiFallback(good, "odpt_bus_timeout", now);
    expect(kept).toMatchObject({ live: 12, stale: true, error: "odpt_bus_timeout" });
    expect(odptTokyo.toeiFallback({ ...good, observedAt: "2026-12-15T03:50:00.000Z" }, "x", now)).toBeNull();
    expect(odptTokyo.toeiFallback(null, "x", now)).toBeNull();
  });
});

describe("ODPT Toei subway at stations joined to Tokyo Station", () => {
  const now = Date.parse("2026-12-16T22:09:00.000Z");
  const date = "2026-12-17T07:08:58+09:00";
  const train = (rw: string, n: string, from: string, to: string | null, d = date) => ({
    "odpt:railway": `odpt.Railway:Toei.${rw}`,
    "odpt:trainNumber": n,
    "odpt:fromStation": `odpt.Station:Toei.${rw}.${from}`,
    "odpt:toStation": to ? `odpt.Station:Toei.${rw}.${to}` : null,
    "dc:date": d,
  });

  it("counts Mita trains at or into Otemachi and Asakusa trains at or into Nihombashi only", () => {
    const r = odptTokyo.toeiSubwayNearTokyo(
      [
        train("Mita", "632T", "Jimbocho", "Otemachi"),
        train("Mita", "633T", "Otemachi", null),
        train("Asakusa", "627N", "Takaracho", "Nihombashi"),
        train("Mita", "631T", "Jimbocho", null),
        train("Mita", "634T", "Otemachi", "Hibiya"),
        train("Asakusa", "680K", "Ningyocho", null),
        train("Mita", "600T", "Otemachi", null, "2026-12-17T06:50:00+09:00"),
      ],
      now
    );
    expect(r).toEqual({ live: 3, routes: ["三田線 大手町", "浅草線 日本橋"] });
    expect(odptTokyo.toeiSubwayNearTokyo(null, now)).toEqual({ live: 0, routes: [] });
  });

  it("returns no row without a key", async () => {
    expect(await odptTokyo.fetchToeiSubwayNearTokyo("")).toBeNull();
  });

  it("names an empty Tokyo Metro answer as no public positions", () => {
    expect(odptTokyo.TOKYO_METRO_NO_POSITIONS).toMatch(/no public train positions/);
  });
});
