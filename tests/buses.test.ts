import { describe, expect, it } from "vitest";
// Pages Functions are plain JS (no .d.ts); imports are typed `any` on purpose.
// @ts-ignore -- JS module without declarations
import * as bus from "../functions/api/_buses.js";
// @ts-ignore -- JS module without declarations
import { TOEI_SHINJUKU_SNAPSHOT } from "../functions/api/_toei_shinjuku_snapshot.js";
import {
  anchoredProgress,
  busRecordsToSeeds,
  busStatusKey,
  dwellWindowMs,
  formatUtc9Clock,
  pickTemplates,
} from "../src/core/bus-seeds";
import type { CorridorVehicleSeed } from "../src/core/corridor-entities";
import type { LiveBusRecord } from "../src/adapters/live-buses";
import { provenanceOf } from "../src/types/diorama";

// 2026-12-07 09:10 KST (Monday)
const NOW = Date.parse("2026-12-07T00:10:00Z");
const GYEONGBU = bus.SEOUL_TERMINALS[0];
const DAEJEON = GYEONGBU.peers.find((p: { code: string }) => p.code === "300");

describe("TAGO time and envelope helpers", () => {
  it("parses KST stamps in both TAGO formats", () => {
    expect(bus.parseKstStamp("2026-12-07 09:25")).toBe(Date.parse("2026-12-07T00:25:00Z"));
    expect(bus.parseKstStamp(202612070640)).toBe(Date.parse("2026-12-06T21:40:00Z"));
    expect(bus.parseKstStamp("도착완료")).toBeNull();
    expect(bus.parseKstStamp("2026-12-07 09:52:24.0")).toBe(Date.parse("2026-12-07T00:52:24Z"));
    expect(bus.kstDateKey(Date.parse("2026-12-06T15:30:00Z"))).toBe("20261207");
  });

  it("normalizes data.go.kr items (array, single object, empty)", () => {
    const one = { response: { header: { resultCode: "00" }, body: { items: { item: { a: 1 } } } } };
    const many = { response: { header: { resultCode: "00" }, body: { items: { item: [{ a: 1 }, { a: 2 }] } } } };
    const none = { response: { header: { resultCode: "00" }, body: { items: "" } } };
    expect(bus.tagoItems(one)).toHaveLength(1);
    expect(bus.tagoItems(many)).toHaveLength(2);
    expect(bus.tagoItems(none)).toHaveLength(0);
    expect(bus.tagoResultOk(one)).toBe(true);
    expect(bus.tagoResultOk({ OpenAPI_ServiceResponse: {} })).toBe(false);
  });

  it("maps Korean coach grades", () => {
    expect(bus.gradeToClass("심야프리미엄")).toBe("premium");
    expect(bus.gradeToClass("우등")).toBe("honors");
    expect(bus.gradeToClass("고속")).toBe("general");
    expect(bus.operatorEn("금호고속")).toBe("Kumho Express");
    expect(bus.operatorEn("새고속")).toBe("새고속");
  });
});

describe("TAGO arrivals and timetable", () => {
  it("keeps live arrivals near the terminal using absolute arrPrdtTm", () => {
    const items = [
      { depTmnNm: "대전복합", arrTmnNm: "서울경부", depTm: "07:25", arrPrdtTm: "2026-12-07 09:25", rmnTm: "00시간 41분", busGrdNm: "고속", corpNm: "중앙고속", curLocNm: "기흥IC북측" },
      { depTmnNm: "대전복합", arrTmnNm: "서울경부", depTm: "06:25", arrPrdtTm: "2026-12-07 09:06", rmnTm: "도착완료", busGrdNm: "프리미엄", corpNm: "금호고속", curLocNm: "도착" },
      { depTmnNm: "대전복합", arrTmnNm: "서울경부", depTm: "08:50", arrPrdtTm: "2026-12-07 10:26", rmnTm: "01시간 42분", busGrdNm: "우등", corpNm: "동양고속", curLocNm: "대전복합터미널" },
      { depTmnNm: "대전복합", arrTmnNm: "서울경부", depTm: "06:00", arrPrdtTm: "2026-12-07 08:40", rmnTm: "도착완료", busGrdNm: "우등", corpNm: "동양고속", curLocNm: "도착" },
    ];
    const out = bus.parseTagoArrivals(items, NOW, GYEONGBU, DAEJEON);
    expect(out.map((r: LiveBusRecord) => r.atMs)).toEqual([
      Date.parse("2026-12-07T00:25:00Z"),
      Date.parse("2026-12-07T00:06:00Z"),
    ]);
    expect(out[0]).toMatchObject({
      kind: "arrival",
      terminal: "gyeongbu",
      source: "live",
      operator: "Jungang Express",
      operatorKo: "중앙고속",
      busClass: "general",
      locationKo: "기흥IC북측",
    });
    expect(out[0].id).toBe("tago-arr-010-300-0725-중앙고속");
  });

  it("keeps timetable departures in the boarding window", () => {
    const items = [
      { routeId: "NAEK010300", depPlandTime: 202612070900, arrPlaceNm: "대전복합", gradeNm: "우등" },
      { routeId: "NAEK010300", depPlandTime: 202612070920, arrPlaceNm: "대전복합", gradeNm: "프리미엄" },
      { routeId: "NAEK010300", depPlandTime: 202612071000, arrPlaceNm: "대전복합", gradeNm: "고속" },
      { routeId: "NAEK010300", depPlandTime: 202612070800, arrPlaceNm: "대전복합", gradeNm: "고속" },
    ];
    const out = bus.parseTagoTimetable(items, NOW, GYEONGBU, DAEJEON);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({
      id: "tago-dep-NAEK010300-0920",
      kind: "departure",
      source: "timetable",
      busClass: "premium",
      destination: "Daejeon",
      routeNameKo: "서울 09:20 -> 대전복합",
    });
  });

  it("caps to the events nearest to now and returns them in time order", () => {
    const recs = [-9, 1, 3, 20, -2].map((m, i) => ({ id: String(i), atMs: NOW + m * 60_000 }));
    expect(bus.pickNearest(recs, NOW, 3).map((r: { id: string }) => r.id)).toEqual(["4", "1", "2"]);
  });
});

describe("ODPT Toei Bus at Shinjuku West Exit", () => {
  const box = { minLat: 35.6835, minLon: 139.6925, maxLat: 35.6955, maxLon: 139.709 };
  const poleId = "odpt.BusstopPole:Toei.ShinjukuStationNishiguchi.702.6";
  const poles = [{ "owl:sameAs": poleId, "geo:lat": 35.6925, "geo:long": 139.698 }];
  const order = (ids: string[]) => ids.map((id, i) => ({ "odpt:index": i + 1, "odpt:busstopPole": id, "odpt:note": i === ids.length - 1 ? "新宿駅西口" : `S${i}` }));
  const inbound = {
    "owl:sameAs": "odpt.BusroutePattern:Toei.Shuku74.12001.2",
    "dc:title": "宿７４ 新宿駅西口行",
    "odpt:busroute": "odpt.Busroute:Toei.Shuku74",
    "odpt:busstopPoleOrder": order(["p0", "p1", "p2", "p3", "p4", poleId]),
    "ug:region": { type: "LineString", coordinates: [[139.72, 35.6925], [139.705, 35.6925], [139.7, 35.6925], [139.698, 35.6925]] },
  };
  const outbound = {
    "owl:sameAs": "odpt.BusroutePattern:Toei.Shuku74.12001.1",
    "dc:title": "宿７４ 東京女子医大前行",
    "odpt:busroute": "odpt.Busroute:Toei.Shuku74",
    "odpt:busstopPoleOrder": [
      { "odpt:index": 1, "odpt:busstopPole": poleId, "odpt:note": "新宿駅西口" },
      { "odpt:index": 2, "odpt:busstopPole": "q1", "odpt:note": "歌舞伎町" },
      { "odpt:index": 3, "odpt:busstopPole": "odpt.BusstopPole:Toei.TokyoJoshiIdaimae.900.1", "odpt:note": "東京女子医大前" },
    ],
    "ug:region": { type: "LineString", coordinates: [[139.698, 35.6925], [139.7, 35.6925], [139.705, 35.6925], [139.72, 35.6925]] },
  };

  it("clips official route geometry to the diorama and locates the stop", () => {
    const clip = bus.clipTrackAroundPole(inbound["ug:region"].coordinates, [139.698, 35.6925], box);
    expect(clip.track).toHaveLength(3);
    expect(clip.stopRatio).toBe(1);
    const out = bus.clipTrackAroundPole(outbound["ug:region"].coordinates, [139.698, 35.6925], box);
    expect(out.stopRatio).toBe(0);
    expect(bus.clipTrackAroundPole([[140, 36], [140.1, 36]], [139.698, 35.6925], box)).toBeNull();
  });

  it("indexes patterns and turns live positions into arrival/departure records", () => {
    const index = bus.buildToeiPatternIndex(poles, [inbound, outbound], box);
    expect(Object.keys(index)).toHaveLength(2);
    expect(index[inbound["owl:sameAs"]]).toMatchObject({ kind: "arrival", k: 5, routeJa: "宿７４", routeEn: "Shuku 74" });
    expect(index[outbound["owl:sameAs"]]).toMatchObject({ kind: "departure", k: 0, destEn: "Tokyo Joshi Idaimae", destJa: "東京女子医大前" });

    const at = (sec: number) => new Date(NOW - sec * 1000).toISOString();
    const buses = [
      { "odpt:busNumber": "A1", "odpt:busroutePattern": inbound["owl:sameAs"], "odpt:fromBusstopPole": "p4", "odpt:fromBusstopPoleTime": at(30) },
      { "odpt:busNumber": "A2", "odpt:busroutePattern": inbound["owl:sameAs"], "odpt:fromBusstopPole": "p0", "odpt:fromBusstopPoleTime": at(10) },
      { "odpt:busNumber": "D1", "odpt:busroutePattern": outbound["owl:sameAs"], "odpt:fromBusstopPole": poleId, "odpt:fromBusstopPoleTime": at(40) },
      { "odpt:busNumber": "X9", "odpt:busroutePattern": "odpt.BusroutePattern:Toei.Other.1.1", "odpt:fromBusstopPole": "p4" },
    ];
    const recs = bus.parseToeiBuses(buses, index, NOW);
    expect(recs.map((r: LiveBusRecord) => r.id)).toEqual(["toei-A1", "toei-D1"]);
    expect(recs[0]).toMatchObject({ kind: "arrival", source: "live", atMs: NOW + 45_000, bayKo: "신주쿠역 서쪽 출구 6번 정류장" });
    expect(recs[1]).toMatchObject({ kind: "departure", atMs: NOW - 40_000, destination: "Tokyo Joshi Idaimae" });
    expect(recs[1].track.length).toBeGreaterThanOrEqual(2);
  });
});

describe("GTFS-JP Busta Shinjuku timetable", () => {
  it("emits the Monday Tokyo departure at 21:45 JST", () => {
    const now = Date.parse("2026-12-07T12:40:00Z"); // 21:40 JST Monday
    const recs = bus.bustaTimetableRecords(now);
    expect(recs).toHaveLength(1);
    expect(recs[0]).toMatchObject({ kind: "departure", terminal: "busta", source: "timetable", atMs: Date.parse("2026-12-07T12:45:00Z") });
  });

  it("resolves >24h GTFS times against the previous service day", () => {
    const now = Date.parse("2026-12-06T21:35:00Z"); // 06:35 JST Monday; trip ran from Kochi on Sunday
    const recs = bus.bustaTimetableRecords(now);
    expect(recs.map((r: LiveBusRecord) => r.kind)).toEqual(["arrival"]);
    expect(recs[0].atMs).toBe(Date.parse("2026-12-06T21:40:00Z"));
  });

  it("emits nothing outside the feed validity or service days", () => {
    expect(bus.bustaTimetableRecords(Date.parse("2027-04-05T12:40:00Z"))).toHaveLength(0);
    expect(bus.bustaTimetableRecords(Date.parse("2026-12-08T12:40:00Z"))).toHaveLength(0); // Tuesday
  });
});

describe("anchored bus motion", () => {
  const base = { atMs: NOW, stopRatio: 0.4, totalLenM: 400, speedMps: 10, boardMs: 15 * 60_000, unloadMs: 5 * 60_000 };

  it("boards before departure, runs after, then leaves the diorama", () => {
    expect(anchoredProgress({ ...base, kind: "departure", nowMs: NOW - 5 * 60_000 })).toMatchObject({ visible: true, status: "boarding", frac: 0.4 });
    const after = anchoredProgress({ ...base, kind: "departure", nowMs: NOW + 12_000 });
    expect(after.visible).toBe(true);
    expect(after.frac).toBeGreaterThan(0.4);
    expect(anchoredProgress({ ...base, kind: "departure", nowMs: NOW + 60_000 }).visible).toBe(false);
    expect(anchoredProgress({ ...base, kind: "departure", nowMs: NOW - 20 * 60_000 }).visible).toBe(false);
  });

  it("approaches, unloads after arrival, and is hidden while still far away", () => {
    expect(anchoredProgress({ ...base, kind: "arrival", nowMs: NOW - 8_000 })).toMatchObject({ visible: true });
    expect(anchoredProgress({ ...base, kind: "arrival", nowMs: NOW + 60_000 }).status).toBe("boarding");
    expect(anchoredProgress({ ...base, kind: "arrival", nowMs: NOW - 10 * 60_000 }).visible).toBe(false);
  });
});

describe("official records to corridor seeds", () => {
  const tpl = (id: string, bay: string, stopRatio: number): CorridorVehicleSeed => ({
    domain: "transit",
    id,
    name: id,
    bay,
    speedMps: 11,
    source: "schedule",
    stopRatio,
    phaseOffset: 0,
    track: [[127.0078, 37.5069], [127.0148, 37.50885]],
  });
  const templates = [
    tpl("gb-dep", "Gyeongbu Bay 1", 0.2),
    tpl("gb-arr", "Gyeongbu Arrival", 0.7),
    tpl("cc-dep", "Central Bay 1", 0.15),
  ];
  const rec = (over: Partial<LiveBusRecord>): LiveBusRecord => ({
    id: "r",
    kind: "departure",
    terminal: "gyeongbu",
    source: "timetable",
    atMs: NOW,
    operator: "",
    operatorKo: "",
    routeName: "Seoul 09:20 -> Daejeon",
    routeNameKo: "서울 09:20 -> 대전복합",
    destination: "Daejeon",
    destinationKo: "대전복합",
    busClass: "honors",
    bay: "Gyeongbu/Yeongdong Line terminal",
    bayKo: "경부·영동선 터미널",
    ...over,
  });

  it("picks templates by terminal and direction", () => {
    expect(pickTemplates(templates, { terminal: "central", kind: "departure" }).map((s) => s.id)).toEqual(["cc-dep"]);
    expect(pickTemplates(templates, { terminal: "central", kind: "arrival" }).map((s) => s.id)).toEqual(["gb-arr"]);
  });

  it("anchors seeds to official times and keeps the source label", () => {
    const seeds = busRecordsToSeeds(
      [
        rec({ id: "a" }),
        rec({ id: "b", kind: "arrival", source: "live", locationKo: "기흥IC" }),
        rec({ id: "c", terminal: "nishiguchi", track: [[139.70, 35.69], [139.698, 35.6925]], stopRatio: 1, speedMps: 6 }),
      ],
      templates
    );
    expect(seeds.map((s) => [s.id, s.anchorMs, s.anchorKind, s.source])).toEqual([
      ["a", NOW, "departure", "bus_timetable"],
      ["b", NOW, "arrival", "bus_live"],
      ["c", NOW, "departure", "bus_timetable"],
    ]);
    expect(seeds[0].stopRatio).toBe(0.2);
    expect(seeds[1].locationKo).toBe("기흥IC");
    expect(seeds[2]).toMatchObject({ stopRatio: 1, speedMps: 6, boardMs: 120_000 });
    expect(seeds[0].boardMs).toBe(15 * 60_000);
  });

  it("maps bus sources to the live and timetable provenance classes", () => {
    expect(provenanceOf("bus_live")).toBe("live");
    expect(provenanceOf("bus_timetable")).toBe("timetable");
  });

  it("formats UTC+9 clock times", () => {
    expect(formatUtc9Clock(Date.parse("2026-12-07T12:45:00Z"))).toBe("21:45");
  });
});

describe("Seoul TOPIS city bus arrivals at the Express Bus Terminal stop", () => {
  const item = (over: Record<string, unknown>) => ({
    rtNm: "143",
    busRouteId: "100100022",
    mkTm: "2026-12-07 09:09:30.0",
    traTime1: "267",
    traTime2: "0",
    arrmsg1: "4분27초후[0번째 전]",
    arrmsg2: "출발대기",
    vehId1: "111033115",
    vehId2: "",
    stationNm1: "고속터미널",
    stationNm2: "",
    ...over,
  });

  it("reads the ws.bus.go.kr envelope", () => {
    expect(bus.seoulBusItems({ msgHeader: { headerCd: "0" }, msgBody: { itemList: [{ a: 1 }] } })).toHaveLength(1);
    expect(bus.seoulBusItems({ msgHeader: { headerCd: "0" }, msgBody: { itemList: null } })).toEqual([]);
    expect(bus.seoulBusItems({ msgHeader: { headerCd: "7" } })).toBeNull();
  });

  it("turns arrival predictions into live records anchored to the stop and skips idle buses", () => {
    const recs = bus.parseSeoulCityArrivals(
      [
        item({}),
        item({ rtNm: "M6458인천", busRouteId: "164000007", traTime1: "0", arrmsg1: "출발대기" }),
        item({ rtNm: "4318", busRouteId: "100100237", traTime1: "1104", traTime2: "2500", vehId2: "x2", stationNm1: "이수역" }),
        item({ rtNm: "8541", busRouteId: "100100383", traTime1: "0", arrmsg1: "운행종료" }),
      ],
      NOW
    );
    // mkTm 09:09:30 + 267 s = 09:13:57 KST; 4318 second bus is 41+ min out (outside the window)
    expect(recs.map((r: LiveBusRecord) => r.id)).toEqual(["seoul-city-100100022-111033115", "seoul-city-100100237-111033115"]);
    expect(recs[0]).toMatchObject({
      kind: "arrival",
      terminal: "seoul-city",
      source: "live",
      atMs: Date.parse("2026-12-07T00:13:57Z"),
      routeNameKo: "143번",
      bayKo: "고속터미널(중앙차로) 정류소 22020",
      locationKo: "고속터미널",
      busClass: "city",
    });
    expect(recs[1].locationKo).toBe("이수역");
  });

  it("gives city buses a short stop at the median lane", () => {
    expect(dwellWindowMs({ terminal: "seoul-city", kind: "arrival" })).toEqual({ boardMs: 40_000, unloadMs: 40_000 });
  });
});

describe("Shinjuku route index snapshot (cold-colo fallback)", () => {
  const box = { minLat: 35.6835, minLon: 139.6925, maxLat: 35.6955, maxLon: 139.709 };

  it("builds a usable West Exit index from the bundled ODPT snapshot", () => {
    const snap = TOEI_SHINJUKU_SNAPSHOT;
    expect(snap.routes.length).toBeGreaterThan(0);
    const index = bus.buildToeiPatternIndex(snap.poles, snap.patterns, box);
    const pats = Object.values(index) as { kind: string; track: [number, number][]; stopRatio: number }[];
    expect(pats.length).toBeGreaterThanOrEqual(20);
    expect(pats.some((p) => p.kind === "arrival")).toBe(true);
    expect(pats.some((p) => p.kind === "departure")).toBe(true);
    for (const p of pats) {
      expect(p.track.length).toBeGreaterThanOrEqual(2);
      expect(p.stopRatio).toBeGreaterThanOrEqual(0);
      expect(p.stopRatio).toBeLessThanOrEqual(1);
    }
    // every pattern belongs to a route the live odpt:Bus query asks for
    for (const pid of Object.keys(index)) {
      const route = `odpt.Busroute:${pid.split(":")[1].split(".").slice(0, 2).join(".")}`;
      expect(snap.routes).toContain(route);
    }
  });
});

describe("bus card status from the official time", () => {
  const at = NOW;
  const arr = (nowMs: number) => busStatusKey({ nowMs, atMs: at, kind: "arrival", boardMs: 15 * 60_000, unloadMs: 5 * 60_000 });
  const dep = (nowMs: number) => busStatusKey({ nowMs, atMs: at, kind: "departure", boardMs: 15 * 60_000, unloadMs: 5 * 60_000 });

  it("keeps an arrival 'due' until its predicted time, then at the stop, then leaving", () => {
    expect(arr(at - 60_000)).toBe("busStatusInbound");
    expect(arr(at + 60_000)).toBe("busStatusArrived");
    expect(arr(at + 6 * 60_000)).toBe("busStatusLeaving");
  });

  it("shows a departure pulling in, boarding until the scheduled time, then departed", () => {
    expect(dep(at - 20 * 60_000)).toBe("busStatusToBay");
    expect(dep(at - 5 * 60_000)).toBe("busStatusBoarding");
    expect(dep(at + 1000)).toBe("busStatusDeparted");
  });
});
