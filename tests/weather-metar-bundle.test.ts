import { describe, expect, it } from "vitest";
// @ts-expect-error Pages Functions are intentionally plain JS.
import { SCENE_ALLOWLIST } from "../functions/api/_guard.js";
import {
  allMetarStations,
  buildWeatherPayload,
  bundleAgeSec,
  bundleIsFresh,
  dropStaleStations,
  indexMetarBundle,
  mergeMetarMaps,
  metarAgeMin,
  metarStatus,
  // @ts-expect-error Pages Functions are intentionally plain JS.
} from "../functions/api/_metar.js";

const NOW = Date.parse("2026-12-07T00:10:00Z");
const rec = (icaoId: string, iso: string, extra: Record<string, unknown> = {}) => ({
  icaoId,
  obsTime: Date.parse(iso) / 1000,
  reportTime: iso,
  rawOb: `METAR ${icaoId} 062350Z 04004KT 9999 OVC005 M01/M03 Q1041`,
  temp: -1,
  wspd: 4,
  wdir: 40,
  visib: "6+",
  ...extra,
});

describe("METAR batch bundle", () => {
  it("covers every allowlisted scene weather station in one batch id list", () => {
    const ids = allMetarStations();
    for (const cfg of Object.values(SCENE_ALLOWLIST) as Array<{ weather: string }>) {
      expect(ids).toContain(cfg.weather);
    }
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ["KSFO", "LSZH", "MPTO", "RJTT", "EDDF", "KJFK", "VHHH"]) expect(ids).toContain(id);
  });

  it("indexes by ICAO and keeps the newest observation (METAR vs later SPECI)", () => {
    const idx = indexMetarBundle([
      rec("MPTO", "2026-12-06T23:00:00Z"),
      rec("MPTO", "2026-12-06T23:25:00Z", { rawOb: "SPECI MPTO 062325Z 32003KT 9000 -RA" }),
      rec("rjtt", "2026-12-06T23:30:00Z"),
      { icaoId: "XXXX" },
      null,
    ]);
    expect(Object.keys(idx).sort()).toEqual(["MPTO", "RJTT"]);
    expect(idx.MPTO.rawOb.startsWith("SPECI MPTO")).toBe(true);
    expect(indexMetarBundle(null)).toEqual({});
  });

  it("fills stations missing from a live batch from the 2 h backup, newer wins", () => {
    const live = { KSFO: rec("KSFO", "2026-12-07T00:00:00Z") };
    const backup = { KSFO: rec("KSFO", "2026-12-06T23:00:00Z"), VHHH: rec("VHHH", "2026-12-06T23:30:00Z") };
    const merged = mergeMetarMaps(live, backup);
    expect(merged.KSFO.reportTime).toBe("2026-12-07T00:00:00Z");
    expect(merged.VHHH).toBeTruthy();
  });

  it("refetches a bundle whose stored write time is old, even when the Cache API still returns it", () => {
    expect(bundleAgeSec({ fetchedAt: "2026-12-06T23:50:00Z" }, NOW)).toBe(1200);
    expect(bundleIsFresh({ fetchedAt: "2026-12-06T23:50:00Z" }, 900, NOW)).toBe(false);
    expect(bundleIsFresh({ fetchedAt: "2026-12-07T00:05:00Z" }, 900, NOW)).toBe(true);
    // Unknown write time is never fresh: refetch instead of serving an unverifiable bundle.
    expect(bundleAgeSec({}, NOW)).toBe(null);
    expect(bundleIsFresh({}, 900, NOW)).toBe(false);
  });

  it("never carries an observation older than 3 h into a new bundle", () => {
    const kept = dropStaleStations(
      { RKPK: rec("RKPK", "2026-12-06T16:00:00Z"), KJFK: rec("KJFK", "2026-12-06T23:00:00Z") },
      NOW
    );
    expect(Object.keys(kept)).toEqual(["KJFK"]);
    expect(dropStaleStations(undefined, NOW)).toEqual({});
  });

  it("reports ok / stale (> 3 h) / not_issued / unavailable honestly", () => {
    expect(metarAgeMin(rec("EDDF", "2026-12-06T23:50:00Z"), NOW)).toBe(20);
    expect(metarStatus(rec("EDDF", "2026-12-06T23:50:00Z"), { nowMs: NOW })).toBe("ok");
    expect(metarStatus(rec("EDDF", "2026-12-06T20:00:00Z"), { nowMs: NOW })).toBe("stale");
    expect(metarStatus(null, { nowMs: NOW, upstreamAnswered: true })).toBe("not_issued");
    expect(metarStatus(null, { nowMs: NOW, upstreamAnswered: false })).toBe("unavailable");
  });
});

describe("weather payload merge", () => {
  const om = { time: "2026-12-07T00:00", temperature_2m: 0.4, wind_speed_10m: 10, wind_direction_10m: 30, weather_code: 61, rain: 0.2, precipitation: 0.2, snowfall: 0, cloud_cover: 97 };

  it("merges METAR with Open-Meteo 15-min data and lists both sources", () => {
    const m = rec("EDDF", "2026-12-06T23:50:00Z");
    const p = buildWeatherPayload({ station: "EDDF", metar: m, om, marine: null, status: "ok", nowMs: NOW });
    expect(p.sources).toEqual(["metar", "open-meteo"]);
    expect(p.raw.startsWith("METAR EDDF")).toBe(true);
    expect(p.tempC).toBe(-1);
    expect(p.cloudCover).toBe(97);
    expect(p.metarStatus).toBe("ok");
    expect(p.metarAgeMin).toBe(20);
    expect(p.metarObsTime).toBe("2026-12-06T23:50:00.000Z");
  });

  it("keeps a stale METAR visible but drives live values from Open-Meteo", () => {
    const m = rec("MPTO", "2026-12-06T19:00:00Z", { wxString: "TS" });
    const p = buildWeatherPayload({ station: "MPTO", metar: m, om, marine: null, status: "stale", nowMs: NOW });
    expect(p.metarStatus).toBe("stale");
    expect(p.raw.startsWith("METAR MPTO")).toBe(true);
    expect(p.tempC).toBe(0.4);
    expect(p.wx).toBe("-RA");
  });

  it("falls back to Open-Meteo with an explicit metarStatus when METAR is missing", () => {
    const p = buildWeatherPayload({ station: "VHHH", metar: null, om, marine: { wave_height: 0.83, wave_period: 5.04, sea_surface_temperature: 24.36 }, status: "unavailable", nowMs: NOW });
    expect(p.sources).toEqual(["open-meteo", "open-meteo-marine"]);
    expect(p.raw).toBe("OPEN-METEO WMO 61");
    expect(p.metarStatus).toBe("unavailable");
    expect(p.waveHeightM).toBe(0.83);
    expect(p.seaTempC).toBe(24.4);
  });
});
