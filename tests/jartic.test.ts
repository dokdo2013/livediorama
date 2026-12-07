import { describe, expect, it } from "vitest";
// Pages Functions are plain JS (no .d.ts); imports are typed `any` on purpose.
// @ts-ignore
import * as jp from "../functions/api/_jartic.js";
// @ts-ignore
import { SCENE_ALLOWLIST } from "../functions/api/_guard.js";
import { isVolumeOnlyTraffic, trafficObservedAgoMin } from "../src/adapters/live-traffic";

// Shapes copied from real api.jartic-open-traffic.org responses (2026-12-07).
const loop5m = (code: number, timeCode: number, counts: number[], faults: Record<string, string> = {}) => ({
  type: "Feature",
  geometry: { type: "MultiPoint", coordinates: [[139.6194506, 35.67115788]] },
  properties: {
    地方整備局等番号: 83,
    常時観測点コード: code,
    "収集時間フラグ（5分間／1時間）": "1",
    "上り・小型交通量": counts[0],
    "上り・大型交通量": counts[1],
    "上り・車種判別不能交通量": counts[2],
    "上り・停電": "0",
    "上り・ループ異常": "0",
    "上り・超音波異常": "0",
    "上り・欠測": "0",
    "下り・小型交通量": counts[3],
    "下り・大型交通量": counts[4],
    "下り・車種判別不能交通量": counts[5],
    "下り・停電": "0",
    "下り・ループ異常": "0",
    "下り・超音波異常": "0",
    "下り・欠測": "0",
    ...faults,
    道路種別: "3",
    時間コード: timeCode,
  },
});

const cctv5m = (code: number, timeCode: number, up: number | null, down: number | null, preset = "0") => ({
  type: "Feature",
  geometry: { type: "MultiPoint", coordinates: [[139.78420024, 35.69455852]] },
  properties: {
    常時観測点コード: code,
    "上り・自動車交通量（集計値）": up,
    "上り・小型交通量（集計値）": up,
    "下り・自動車交通量（集計値）": down,
    "下り・小型交通量（集計値）": down,
    カメラプリセット位置: preset,
    気象影響による映像不良: "0",
    照度不足: "0",
    "突発事象（交通事故等）": "1",
    サーバの稼働: "0",
    道路種別: "3",
    時間コード: timeCode,
  },
});

const cctv1h = (code: number, timeCode: number, up: number | null, down: number | null) => ({
  type: "Feature",
  properties: {
    常時観測点コード: code,
    "上り・自動車交通量": up,
    "上り・5分欠測処理フラグ": "2",
    "下り・自動車交通量": down,
    時間コード: timeCode,
  },
});

const fc = (features: unknown[]) => JSON.stringify({ type: "FeatureCollection", features });

describe("MLIT Traffic Volume API (JARTIC) helpers", () => {
  it("formats JST time codes and round-trips slot starts", () => {
    // 2026-12-07 01:15 UTC = 10:15 JST
    const ms = Date.UTC(2026, 11, 7, 1, 15);
    expect(jp.jstTimeCode(ms)).toBe(202612071015);
    expect(jp.timeCodeToMs(202612071015)).toBe(ms);
    expect(jp.jstMidnightCode(ms, 0)).toBe(202612070000);
    expect(jp.jstMidnightCode(ms, -7)).toBe(202611300000);
    // 23:30 UTC on Dec 6 is already Dec 7 in Tokyo
    expect(jp.jstMidnightCode(Date.UTC(2026, 11, 6, 23, 30), 0)).toBe(202612070000);
    expect(jp.isWeekendCode(202612060900)).toBe(true); // Sunday
    expect(jp.isWeekendCode(202612070900)).toBe(false); // Monday
  });

  it("builds a station-filtered CQL query and WFS URL", () => {
    const cql = jp.jarticCql([3310840, "3310920"], 202612070915, 202612071015);
    expect(cql).toBe(
      "道路種別='3' AND 常時観測点コード IN (3310840,3310920) AND 時間コード>=202612070915 AND 時間コード<=202612071015"
    );
    const url = new URL(jp.jarticUrl(jp.JARTIC_LAYERS.loop.live, cql));
    expect(url.origin + url.pathname).toBe("https://api.jartic-open-traffic.org/geoserver");
    expect(url.searchParams.get("typeNames")).toBe("t_travospublic_measure_5m");
    expect(url.searchParams.get("outputFormat")).toBe("application/json");
    expect(url.searchParams.get("cql_filter")).toBe(cql);
  });

  it("sums loop counts and drops faulty or incomplete records", () => {
    const ok = loop5m(3310840, 202612070955, [86, 11, 2, 48, 14, 2]).properties;
    expect(jp.recordVolume(ok, "loop")).toBe(163);
    const missing = loop5m(3310840, 202612070955, [86, 11, 2, 48, 14, 2], { "下り・欠測": "1" }).properties;
    expect(jp.recordVolume(missing, "loop")).toBeNull();
    const blank = { ...ok, "上り・大型交通量": null };
    expect(jp.recordVolume(blank, "loop")).toBeNull();
  });

  it("reads CCTV counts in both layer spellings and respects camera faults", () => {
    expect(jp.recordVolume(cctv5m(3810210, 202612070950, 154, 0).properties, "cctv")).toBe(154);
    // incident flag is a road event, not a counting fault
    expect(jp.recordVolume(cctv5m(3810210, 202612070950, 10, null).properties, "cctv")).toBe(10);
    expect(jp.recordVolume(cctv5m(3810050, 202612070950, null, null, "1").properties, "cctv")).toBeNull();
    expect(jp.recordVolume(cctv5m(3810050, 202612070950, 50, 50, "1").properties, "cctv")).toBeNull();
    expect(jp.recordVolume(cctv1h(3810210, 202612061000, 1198, 0).properties, "cctv")).toBe(1198);
    expect(jp.recordVolume(cctv1h(3810950, 202612061000, null, null).properties, "cctv")).toBeNull();
  });

  it("parses GeoJSON text and tolerates garbage", () => {
    const recs = jp.parseJarticRecords(fc([cctv5m(3810210, 202612070950, 154, 0)]), "cctv");
    expect(recs).toEqual([{ code: 3810210, timeCode: 202612070950, volume: 154 }]);
    expect(jp.parseJarticRecords("<html>503</html>", "loop")).toEqual([]);
    expect(jp.parseJarticRecords("{}", "loop")).toEqual([]);
  });

  it("takes the newest 15 minutes per station as vehicles/hour and ignores stale slots", () => {
    const now = Date.UTC(2026, 11, 7, 1, 15); // 10:15 JST
    const recs = jp.parseJarticRecords(
      fc([
        loop5m(3310840, 202612070945, [90, 13, 8, 46, 7, 3]), // 167
        loop5m(3310840, 202612070950, [82, 13, 8, 69, 9, 4]), // 185
        loop5m(3310840, 202612070955, [86, 11, 2, 48, 14, 2]), // 163
        loop5m(3310840, 202612070940, [500, 0, 0, 0, 0, 0]), // outside the 15-min window
        loop5m(3310920, 202612070830, [80, 10, 5, 60, 10, 5]), // ended 40 min before the cut-off
      ]),
      "loop"
    );
    const rates = jp.latestStationRates(recs, now, 30 * 60 * 1000);
    expect(rates).toHaveLength(1);
    expect(rates[0].code).toBe(3310840);
    expect(rates[0].slots).toBe(3);
    expect(rates[0].ratePerHour).toBeCloseTo(((167 + 185 + 163) / 3) * 12, 6);
    expect(new Date(rates[0].observedAtMs).toISOString()).toBe("2026-12-07T01:00:00.000Z");
  });

  it("uses the same-day-type median for the typical hourly volume", () => {
    const hourly = [
      { code: 1, timeCode: 202611301000, volume: 2100 }, // Mon
      { code: 1, timeCode: 202612011000, volume: 2200 }, // Tue
      { code: 1, timeCode: 202612021000, volume: 2000 }, // Wed
      { code: 1, timeCode: 202612051000, volume: 1500 }, // Sat
      { code: 1, timeCode: 202612061000, volume: 1400 }, // Sun
      { code: 1, timeCode: 202612060900, volume: 9999 }, // other hour
      { code: 1, timeCode: 202612011000, volume: null },
      { code: 2, timeCode: 202612011000, volume: 7777 }, // other station
    ];
    expect(jp.typicalHourlyVolume(hourly, 1, 202612071005)).toBe(2100); // Monday → weekday median
    expect(jp.typicalHourlyVolume(hourly, 1, 202612131020)).toBe(1450); // Sunday → weekend median
    expect(jp.typicalHourlyVolume(hourly, 2, 202612071005)).toBeNull(); // one valid day only
  });

  it("measures density only and never invents a speed", () => {
    const now = Date.UTC(2026, 11, 7, 1, 15);
    const current = jp.latestStationRates(
      jp.parseJarticRecords(
        fc([
          loop5m(3310840, 202612070955, [100, 10, 10, 50, 5, 5]), // 180 → 2160/h
          loop5m(3310920, 202612070955, [50, 5, 5, 25, 2, 3]), // 90 → 1080/h
        ]),
        "loop"
      ),
      now
    );
    // the newest slot (0955) lies in the 09:00 hour
    const hourly = [
      { code: 3310840, timeCode: 202612010900, volume: 1800 },
      { code: 3310840, timeCode: 202612020900, volume: 1800 },
      { code: 3310920, timeCode: 202612010900, volume: 900 },
      { code: 3310920, timeCode: 202612020900, volume: 900 },
      { code: 3310920, timeCode: 202612021000, volume: 5000 }, // other hour, ignored
    ];
    const flow = jp.flowFromJarticVolumes(current, hourly, { 3310840: { distanceKm: 7.6 } });
    expect(flow.live).toBe(true);
    expect(flow.metric).toBe("volume");
    expect(flow.currentSpeedKmh).toBeNull();
    expect(flow.freeFlowSpeedKmh).toBeNull();
    expect(flow.congestion).toBeNull();
    expect(flow.speedFactor).toBe(1);
    expect(flow.volumeRatio).toBe(1.2); // 3240 / 2700
    expect(flow.densityBoost).toBe(1.2);
    expect(flow.volumePerHour).toBe(3240);
    expect(flow.typicalVolumePerHour).toBe(2700);
    expect(flow.observedAt).toBe("2026-12-07T01:00:00.000Z");
    expect(flow.stations[0]).toEqual({ code: 3310840, distanceKm: 7.6, ratePerHour: 2160, typicalPerHour: 1800 });
    expect(flow.notice).toBe(jp.JARTIC_SERVICE_NOTICE);
    expect(flow.attribution).toContain("国土交通省");
    // no baseline → no live claim
    expect(jp.flowFromJarticVolumes(current, [], {})).toBeNull();
  });

  it("clamps the density boost", () => {
    const current = [{ code: 1, slotCode: 202612070955, slots: 3, ratePerHour: 6000, observedAtMs: 0 }];
    const hourly = [
      { code: 1, timeCode: 202612011000, volume: 1000 },
      { code: 1, timeCode: 202612021000, volume: 1000 },
    ];
    // slotCode hour 09 has no baseline, hour 10 does
    expect(jp.flowFromJarticVolumes(current, hourly)).toBeNull();
    const at10 = [{ ...current[0], slotCode: 202612071000 }];
    expect(jp.flowFromJarticVolumes(at10, hourly).densityBoost).toBe(1.5);
    const quiet = [{ ...at10[0], ratePerHour: 100 }];
    expect(jp.flowFromJarticVolumes(quiet, hourly).densityBoost).toBe(0.6);
  });

  it("configures only the two Tokyo scenes with at most four stations per kind", () => {
    const withJartic = Object.entries(SCENE_ALLOWLIST as Record<string, { jartic?: Record<string, unknown[]> }>)
      .filter(([, c]) => c.jartic)
      .map(([id]) => id)
      .sort();
    expect(withJartic).toEqual(["shinjuku-busta", "tokyo-station"]);
    for (const id of withJartic) {
      const groups = (SCENE_ALLOWLIST as Record<string, { jartic: Record<string, unknown[]> }>)[id].jartic;
      for (const [kind, list] of Object.entries(groups)) {
        expect(Object.keys(jp.JARTIC_LAYERS)).toContain(kind);
        expect(list.length).toBeLessThanOrEqual(4);
      }
    }
  });

  it("client helpers recognise volume-only flows and their observation lag", () => {
    const flow = {
      scene: "tokyo-station",
      recordedAt: "2026-12-07T01:15:00.000Z",
      live: true,
      provider: "MLIT Traffic Volume API (JARTIC)",
      metric: "volume" as const,
      currentSpeedKmh: null,
      freeFlowSpeedKmh: null,
      speedFactor: 1,
      congestion: null,
      densityBoost: 1.1,
      roadClosure: false,
      confidence: null,
      observedAt: "2026-12-07T01:00:00.000Z",
    };
    expect(isVolumeOnlyTraffic(flow)).toBe(true);
    expect(isVolumeOnlyTraffic({ ...flow, currentSpeedKmh: 30, metric: undefined })).toBe(false);
    expect(isVolumeOnlyTraffic({ ...flow, live: false })).toBe(false);
    expect(trafficObservedAgoMin(flow, Date.UTC(2026, 11, 7, 1, 21))).toBe(21);
    expect(trafficObservedAgoMin({ ...flow, observedAt: undefined }, 0)).toBeNull();
  });
});
