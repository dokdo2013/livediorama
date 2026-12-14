/**
 * Shared NOAA Aviation Weather METAR bundle helpers.
 *
 * All allowlisted stations are fetched in ONE request
 * (aviationweather.gov /api/data/metar?ids=A,B,C&format=json) and kept in two
 * internal edge cache entries:
 *   - fresh  : 5 min, the normal read path for every scene
 *   - backup : 2 h, last successful bundle, used when the upstream 5xx/times out
 * so a single slow or failing upstream call no longer leaves a hub without METAR.
 *
 * Pure helpers (no fetch / cache) are exported for unit tests.
 */
import { SCENE_ALLOWLIST } from "./_guard.js";

export const METAR_FRESH_TTL_SEC = 300;
export const METAR_BACKUP_TTL_SEC = 7200;
/** A "fresh" bundle older than this is refetched even if the Cache API still returns it (15 min). */
export const METAR_FRESH_BUNDLE_MAX_AGE_SEC = 900;
/** METAR observations older than this are flagged stale (3 h). */
export const METAR_STALE_AFTER_MIN = 180;

const AWC_BASE = "https://aviationweather.gov/api/data/metar";
const FRESH_KEY = "https://livediorama.internal/metar-bundle-v1/fresh";
const BACKUP_KEY = "https://livediorama.internal/metar-bundle-v1/backup";
const UA = { "User-Agent": "LiveDiorama/1.0 (https://diorama24.live)", Accept: "application/json" };

/** Unique, sorted ICAO ids of every allowlisted scene weather station. */
export function allMetarStations(allowlist = SCENE_ALLOWLIST) {
  const set = new Set();
  for (const cfg of Object.values(allowlist)) {
    if (cfg && typeof cfg.weather === "string" && /^[A-Z0-9]{4}$/.test(cfg.weather)) set.add(cfg.weather);
  }
  return [...set].sort();
}

/** Observation time of a METAR record in epoch ms (obsTime is epoch seconds; reportTime ISO). */
export function metarObsMs(rec) {
  if (!rec) return null;
  if (typeof rec.obsTime === "number" && Number.isFinite(rec.obsTime)) return rec.obsTime * 1000;
  const t = Date.parse(rec.reportTime || "");
  return Number.isFinite(t) ? t : null;
}

/**
 * Index an aviationweather JSON array by ICAO id, keeping the newest
 * observation when a station appears more than once.
 */
export function indexMetarBundle(records) {
  const out = {};
  if (!Array.isArray(records)) return out;
  for (const rec of records) {
    const id = rec && typeof rec.icaoId === "string" ? rec.icaoId.toUpperCase() : null;
    if (!id || typeof rec.rawOb !== "string" || !rec.rawOb) continue;
    const prev = out[id];
    if (!prev || (metarObsMs(rec) ?? 0) > (metarObsMs(prev) ?? 0)) out[id] = rec;
  }
  return out;
}

/** Newer-wins merge of two station maps (fills stations missing from `primary`). */
export function mergeMetarMaps(primary, fallback) {
  const out = { ...(fallback || {}) };
  for (const [id, rec] of Object.entries(primary || {})) {
    const prev = out[id];
    if (!prev || (metarObsMs(rec) ?? 0) >= (metarObsMs(prev) ?? 0)) out[id] = rec;
  }
  return out;
}

/** Station map without observations older than METAR_STALE_AFTER_MIN (never carried into a new bundle). */
export function dropStaleStations(stations, nowMs = Date.now()) {
  const out = {};
  for (const [id, rec] of Object.entries(stations || {})) {
    const age = metarAgeMin(rec, nowMs);
    if (age != null && age <= METAR_STALE_AFTER_MIN) out[id] = rec;
  }
  return out;
}

/** Age of a METAR observation in whole minutes (null when unknown). */
export function metarAgeMin(rec, nowMs = Date.now()) {
  const t = metarObsMs(rec);
  if (t == null) return null;
  return Math.max(0, Math.round((nowMs - t) / 60000));
}

/**
 * Status of the METAR part of a weather payload.
 *   ok          : fresh observation (< 3 h)
 *   stale       : observation exists but older than 3 h
 *   not_issued  : upstream answered, but has no METAR for this station
 *   unavailable : upstream failed and no cached observation exists
 */
export function metarStatus(rec, { nowMs = Date.now(), upstreamAnswered = false } = {}) {
  if (rec) {
    const age = metarAgeMin(rec, nowMs);
    return age != null && age > METAR_STALE_AFTER_MIN ? "stale" : "ok";
  }
  return upstreamAnswered ? "not_issued" : "unavailable";
}

async function fetchAwc(ids, timeoutMs) {
  const res = await fetch(`${AWC_BASE}?ids=${ids.join(",")}&format=json`, {
    headers: UA,
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`awc_${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data)) throw new Error("awc_shape");
  return data;
}

/** Batch fetch with one retry (aviationweather's front door returns sporadic 502s). */
async function fetchAwcWithRetry(ids, timeoutMs = 9000) {
  try {
    return await fetchAwc(ids, timeoutMs);
  } catch {
    await new Promise((r) => setTimeout(r, 400));
    return await fetchAwc(ids, timeoutMs);
  }
}

async function readCache(cache, key) {
  try {
    const hit = await cache.match(new Request(key, { method: "GET" }));
    if (!hit) return null;
    const json = await hit.json();
    return json && typeof json === "object" && json.stations ? json : null;
  } catch {
    return null;
  }
}

function putCache(context, cache, key, value, ttlSec) {
  const resp = new Response(JSON.stringify(value), {
    status: 200,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": `public, max-age=${ttlSec}` },
  });
  const p = cache.put(new Request(key, { method: "GET" }), resp).catch(() => {});
  if (context && typeof context.waitUntil === "function") context.waitUntil(p);
}

/**
 * METAR bundle for all allowlisted stations.
 * Returns { stations: {ICAO: record}, fetchedAt, upstreamAnswered, source: "fresh"|"live"|"backup"|"none" }.
 */
/** A bundle is only usable while its own write time is inside `maxAgeSec` (Cache API may keep more). */
export function bundleAgeSec(bundle, nowMs = Date.now()) {
  const t = bundle && typeof bundle.fetchedAt === "string" ? Date.parse(bundle.fetchedAt) : NaN;
  return Number.isFinite(t) ? Math.max(0, (nowMs - t) / 1000) : null;
}

/** True when the bundle was fetched less than `maxAgeSec` ago (unknown age is not fresh). */
export function bundleIsFresh(bundle, maxAgeSec, nowMs = Date.now()) {
  const age = bundleAgeSec(bundle, nowMs);
  return age != null && age < maxAgeSec;
}

export async function getMetarBundle(context) {
  const cache = caches.default;
  const fresh = await readCache(cache, FRESH_KEY);
  // Trust the stored write time, not the Cache API alone: a colo kept serving a 23 h old bundle
  // (JFK/HKG weather stuck at the previous day's METAR) although its max-age was 300 s.
  if (fresh && bundleIsFresh(fresh, METAR_FRESH_BUNDLE_MAX_AGE_SEC)) return { ...fresh, source: "fresh" };

  const ids = allMetarStations();
  const stored = await readCache(cache, BACKUP_KEY);
  const backup = stored && bundleIsFresh(stored, METAR_BACKUP_TTL_SEC) ? stored : null;
  try {
    const records = await fetchAwcWithRetry(ids);
    const live = indexMetarBundle(records);
    // An empty answer is a failure, not a refresh: re-saving the backup under a new fetchedAt kept
    // 07:00Z observations alive for 9 h on 2026-12-14 (every hub "stale" while AWC itself was fresh).
    if (Object.keys(live).length === 0) throw new Error("awc_empty");
    const stations = mergeMetarMaps(live, dropStaleStations(backup?.stations));
    const bundle = { stations, fetchedAt: new Date().toISOString(), upstreamAnswered: true, answered: Object.keys(live) };
    putCache(context, cache, FRESH_KEY, bundle, METAR_FRESH_TTL_SEC);
    putCache(context, cache, BACKUP_KEY, bundle, METAR_BACKUP_TTL_SEC);
    return { ...bundle, source: "live" };
  } catch (err) {
    const why = String((err && err.message) || "error").slice(0, 24);
    if (backup) return { ...backup, upstreamAnswered: false, source: "backup", error: why };
    return { stations: {}, fetchedAt: null, upstreamAnswered: false, answered: [], source: "none", error: why };
  }
}

/** Last-resort single-station lookup when a station is missing from the bundle. */
export async function fetchSingleMetar(station) {
  try {
    const data = await fetchAwcWithRetry([station], 8000);
    return { rec: indexMetarBundle(data)[station] || null, answered: true };
  } catch {
    return { rec: null, answered: false };
  }
}

const KMH_TO_KT = 0.539957;

export function wmoToMetarWx(code, snowfallCm, rainMm) {
  if (snowfallCm > 0.3) return "+SN";
  if (snowfallCm > 0) return "-SN";
  if (code === 75 || code === 86) return "+SN";
  if (code === 73 || code === 77 || code === 85) return "SN";
  if (code === 71) return "-SN";
  if (code === 65 || code === 82 || code === 95 || code === 96 || code === 99) return "+RA";
  if (code === 63 || code === 81 || code === 67) return "RA";
  if (code === 51 || code === 53 || code === 55 || code === 56 || code === 57 || code === 61 || code === 66 || code === 80) {
    return rainMm > 2.5 ? "RA" : "-RA";
  }
  if (code === 45 || code === 48) return "FG";
  if (rainMm > 2.5) return "RA";
  if (rainMm > 0.1) return "-RA";
  return "";
}

const num = (v) => typeof v === "number" && Number.isFinite(v);

/**
 * Merge METAR (airport observation) with Open-Meteo 15-min hyperlocal data
 * and optional marine data into the /api/weather payload.
 * A stale METAR (> 3 h) is still reported (raw/metarStatus) but live values
 * (temp, wind, wx) prefer Open-Meteo.
 */
export function buildWeatherPayload({ station, metar, om, marine, status, nowMs = Date.now() }) {
  const m = metar || null;
  const ageMin = m ? metarAgeMin(m, nowMs) : null;
  const mLive = m && status !== "stale" ? m : null;

  const sources = [];
  if (m) sources.push("metar");
  if (om) sources.push("open-meteo");
  if (marine) sources.push("open-meteo-marine");

  const omWx = om ? wmoToMetarWx(Number(om.weather_code ?? 0), Number(om.snowfall ?? 0), Number(om.rain ?? om.precipitation ?? 0)) : "";
  const metarWx = String(mLive?.wxString || "").trim();
  const combinedWx = metarWx || omWx;

  const pick = (a, b) => (a != null ? a : b);
  const tempC = pick(num(mLive?.temp) ? mLive.temp : null, num(om?.temperature_2m) ? Number(om.temperature_2m.toFixed(1)) : null);
  const windKt = pick(num(mLive?.wspd) ? mLive.wspd : null, num(om?.wind_speed_10m) ? Math.round(om.wind_speed_10m * KMH_TO_KT) : null);
  const windDir = pick(num(mLive?.wdir) ? mLive.wdir : null, num(om?.wind_direction_10m) ? Math.round(om.wind_direction_10m) : null);

  if (tempC == null && windKt == null && !combinedWx && !m) {
    return { station, error: "no_data", metarStatus: status };
  }

  return {
    station: m?.icaoId || station,
    tempC,
    windDir,
    windKt,
    visib: mLive?.visib ?? null,
    wx: combinedWx,
    raw: m?.rawOb || (om ? `OPEN-METEO WMO ${om.weather_code ?? 0}` : ""),
    obsTime: m?.reportTime || om?.time || null,
    metarStatus: status,
    metarAgeMin: ageMin,
    metarObsTime: m && metarObsMs(m) != null ? new Date(metarObsMs(m)).toISOString() : null,
    omTime: om?.time || null,
    cloudCover: num(om?.cloud_cover) ? Math.round(om.cloud_cover) : null,
    precipMm: num(om?.precipitation) ? Number(om.precipitation.toFixed(2)) : null,
    snowCm: num(om?.snowfall) ? Number(om.snowfall.toFixed(2)) : null,
    waveHeightM: num(marine?.wave_height) ? Number(marine.wave_height.toFixed(2)) : null,
    wavePeriodS: num(marine?.wave_period) ? Number(marine.wave_period.toFixed(1)) : null,
    seaTempC: num(marine?.sea_surface_temperature) ? Number(marine.sea_surface_temperature.toFixed(1)) : null,
    sources,
  };
}
