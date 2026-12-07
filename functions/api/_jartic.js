/**
 * Pure helpers for Japan's MLIT Traffic Volume API (国土交通省 交通量API, operated by JARTIC).
 * No Workers globals here, so everything is unit-testable.
 *
 * Upstream facts (measured 2026-12-07 against https://api.jartic-open-traffic.org/geoserver):
 * - Keyless, free WFS 2.0 (GeoServer). Terms: https://www.jartic-open-traffic.org/ (交通量API利用規約,
 *   MLIT Road Bureau, in force 2025-05-12). Attribution and the "not guaranteed by MLIT" notice are
 *   mandatory (art. 5), see JARTIC_SERVICE_NOTICE / JARTIC_ATTRIBUTION.
 * - Layers: t_travospublic_measure_5m (loop/ultrasonic counters, 5-min), *_1h (hourly),
 *   t_travospublic_measure_5m_img / *_1h_img (CCTV AI counters). Directly managed national roads only.
 * - 時間コード (YYYYMMDDhhmm, JST) labels the START of the slot: the hourly value at 1000 equals the sum
 *   of the 5-min slots 1000..1055 (verified on station 3310840, 2026-12-06: 1852 vs 1852).
 * - 5-min values appear about 15-25 minutes after the slot ends (at 10:15 JST the newest loop slot
 *   was 0955, the newest CCTV slot 0950). This is near-real-time, not live: the payload carries
 *   observedAt and the client states the delay.
 * - Counts only. There is no speed or occupancy field, so no speed is ever derived from this feed.
 */

export const JARTIC_WFS = "https://api.jartic-open-traffic.org/geoserver";
export const JARTIC_PROVIDER = "MLIT Traffic Volume API (JARTIC)";
/** Art. 5(1) wording for services built on the API (shown to end users wherever the data is used). */
export const JARTIC_SERVICE_NOTICE =
  "このサービスは、交通量API機能を使用していますが、サービスの内容は国土交通省によって保証されたものではありません。";
/** Art. 5(2) wording for processed data. */
export const JARTIC_ATTRIBUTION = "国土交通省API機能による交通量(参考値)を加工して作成";

export const JARTIC_LAYERS = {
  loop: { live: "t_travospublic_measure_5m", hourly: "t_travospublic_measure_1h" },
  cctv: { live: "t_travospublic_measure_5m_img", hourly: "t_travospublic_measure_1h_img" },
};

const JST_OFFSET_MS = 9 * 3600 * 1000;
const pad = (n, w = 2) => String(n).padStart(w, "0");

/** Epoch ms → JST 時間コード (YYYYMMDDhhmm) as a number. Minutes are kept as given. */
export function jstTimeCode(ms) {
  const d = new Date(ms + JST_OFFSET_MS);
  return Number(
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}`
  );
}

/** JST 時間コード → epoch ms of the slot start. */
export function timeCodeToMs(code) {
  const s = String(code);
  if (!/^\d{12}$/.test(s)) return NaN;
  const ms = Date.UTC(
    Number(s.slice(0, 4)),
    Number(s.slice(4, 6)) - 1,
    Number(s.slice(6, 8)),
    Number(s.slice(8, 10)),
    Number(s.slice(10, 12))
  );
  return ms - JST_OFFSET_MS;
}

/** JST midnight (as 時間コード) of the day containing ms, shifted by dayOffset days. */
export function jstMidnightCode(ms, dayOffset = 0) {
  const d = new Date(ms + JST_OFFSET_MS);
  const mid = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + dayOffset) - JST_OFFSET_MS;
  return jstTimeCode(mid);
}

/** Weekend (Sat/Sun) for a 時間コード's JST calendar day. Japanese public holidays are not modelled. */
export function isWeekendCode(code) {
  const s = String(code);
  const dow = new Date(Date.UTC(Number(s.slice(0, 4)), Number(s.slice(4, 6)) - 1, Number(s.slice(6, 8)))).getUTCDay();
  return dow === 0 || dow === 6;
}

/** CQL filter for a station list and an inclusive 時間コード range (道路種別 3 = general national road). */
export function jarticCql(codes, fromCode, toCode, roadType = "3") {
  const list = codes.map((c) => String(Number(c))).filter((c) => c !== "NaN" && c !== "0");
  return (
    `道路種別='${roadType}' AND 常時観測点コード IN (${list.join(",")})` +
    ` AND 時間コード>=${fromCode} AND 時間コード<=${toCode}`
  );
}

/** Full GetFeature URL (GeoJSON). */
export function jarticUrl(layer, cql) {
  const p = new URLSearchParams({
    service: "WFS",
    version: "2.0.0",
    request: "GetFeature",
    typeNames: layer,
    srsName: "EPSG:4326",
    outputFormat: "application/json",
    exceptions: "application/json",
    cql_filter: cql,
  });
  return `${JARTIC_WFS}?${p.toString()}`;
}

const isFlag = (v) => v === "1" || v === 1;
const num = (v) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);

const LOOP_COUNT_KEYS = [
  "上り・小型交通量",
  "上り・大型交通量",
  "上り・車種判別不能交通量",
  "下り・小型交通量",
  "下り・大型交通量",
  "下り・車種判別不能交通量",
];
const LOOP_FAULT_KEYS = [
  "上り・停電",
  "上り・ループ異常",
  "上り・超音波異常",
  "上り・欠測",
  "下り・停電",
  "下り・ループ異常",
  "下り・超音波異常",
  "下り・欠測",
];
// CCTV quality flags that make the AI count unreliable. 突発事象 (incident) is a road event, not a
// counting fault, so it does not invalidate the count.
const CCTV_FAULT_KEYS = [
  "カメラプリセット位置",
  "気象影響による映像不良",
  "照度不足",
  "サーバの稼働",
  "カメラの映像受信",
  "映像のデコード処理",
  "デコード映像から映像解析機能への取込加工処理の失敗",
  "映像解析機能のフリーズ",
  "その他エラー",
];

/**
 * Two-direction vehicle count of one record, or null when the record is a fault/missing.
 * kind "loop": sum of the six class counts; any fault flag or missing class → null.
 * kind "cctv": 上り + 下り 自動車交通量 (the 5-min layer suffixes （集計値）); camera preset off or any
 * system/video fault → null; both directions missing → null. Single-direction cameras report the
 * other side as 0 or blank, which is kept as 0.
 */
export function recordVolume(props, kind) {
  if (!props || typeof props !== "object") return null;
  if (kind === "loop") {
    if (LOOP_FAULT_KEYS.some((k) => isFlag(props[k]))) return null;
    let sum = 0;
    for (const k of LOOP_COUNT_KEYS) {
      const v = num(props[k]);
      if (v == null) return null;
      sum += v;
    }
    return sum;
  }
  if (CCTV_FAULT_KEYS.some((k) => isFlag(props[k]))) return null;
  const pick = (dir) => {
    const key = Object.keys(props).find((k) => k.startsWith(`${dir}・自動車交通量`));
    return key ? num(props[key]) : null;
  };
  const up = pick("上り");
  const down = pick("下り");
  if (up == null && down == null) return null;
  return (up ?? 0) + (down ?? 0);
}

/** GeoJSON text/object → [{ code, timeCode, volume }] (volume may be null for faulty records). */
export function parseJarticRecords(raw, kind) {
  let data = raw;
  if (typeof raw === "string") {
    try {
      data = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  const feats = Array.isArray(data?.features) ? data.features : [];
  const out = [];
  for (const f of feats) {
    const p = f?.properties;
    const code = Number(p?.["常時観測点コード"]);
    const timeCode = Number(p?.["時間コード"]);
    if (!Number.isFinite(code) || !Number.isFinite(timeCode)) continue;
    out.push({ code, timeCode, volume: recordVolume(p, kind) });
  }
  return out;
}

/**
 * Latest observed flow per station from 5-min records: the newest valid slot plus up to two valid
 * slots right before it (15 minutes), as vehicles/hour. Slots that ended more than maxAgeMs before
 * nowMs are ignored, so an outage never shows up as "current".
 */
export function latestStationRates(records, nowMs, maxAgeMs = 50 * 60 * 1000) {
  const by = new Map();
  for (const r of records) {
    if (r.volume == null) continue;
    const end = timeCodeToMs(r.timeCode) + 5 * 60 * 1000;
    if (!Number.isFinite(end) || nowMs - end > maxAgeMs || end > nowMs + 10 * 60 * 1000) continue;
    if (!by.has(r.code)) by.set(r.code, []);
    by.get(r.code).push(r);
  }
  const out = [];
  for (const [code, list] of by) {
    list.sort((a, b) => b.timeCode - a.timeCode);
    const newest = list[0];
    const newestMs = timeCodeToMs(newest.timeCode);
    const window = list.filter((r) => newestMs - timeCodeToMs(r.timeCode) < 15 * 60 * 1000);
    const mean = window.reduce((s, r) => s + r.volume, 0) / window.length;
    out.push({
      code,
      slotCode: newest.timeCode,
      slots: window.length,
      ratePerHour: mean * 12,
      observedAtMs: newestMs + 5 * 60 * 1000,
    });
  }
  return out;
}

/**
 * Typical hourly volume of one station for the hour that contains slotCode, from hourly records of
 * previous days: median of the same day type (weekday / weekend) when at least two such days are
 * valid, otherwise the median of all valid days (at least two), otherwise null.
 */
export function typicalHourlyVolume(hourlyRecords, code, slotCode) {
  const hh = Math.floor((Number(slotCode) % 10000) / 100);
  const weekend = isWeekendCode(slotCode);
  const today = Math.floor(Number(slotCode) / 10000);
  const vals = hourlyRecords.filter(
    (r) =>
      r.code === code &&
      r.volume != null &&
      Math.floor((r.timeCode % 10000) / 100) === hh &&
      Math.floor(r.timeCode / 10000) !== today
  );
  const same = vals.filter((r) => isWeekendCode(r.timeCode) === weekend).map((r) => r.volume);
  const pool = same.length >= 2 ? same : vals.length >= 2 ? vals.map((r) => r.volume) : [];
  if (pool.length === 0) return null;
  const s = [...pool].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * Combines stations into the public /api/traffic payload. Only density is measured:
 * densityBoost = (sum of current vehicles/hour) / (sum of typical vehicles/hour for that hour),
 * clamped to [0.6, 1.5] because the client multiplies its own time-of-day demand curve by it.
 * Speed stays unknown (currentSpeedKmh null, speedFactor 1) and congestion stays null: a count
 * alone cannot tell a jam from an empty road.
 */
export function flowFromJarticVolumes(current, hourly, stationMeta = {}) {
  const used = [];
  for (const c of current) {
    const typical = typicalHourlyVolume(hourly, c.code, c.slotCode);
    if (typical == null || typical < 30) continue;
    used.push({ ...c, typical });
  }
  if (used.length === 0) return null;
  const cur = used.reduce((s, u) => s + u.ratePerHour, 0);
  const typ = used.reduce((s, u) => s + u.typical, 0);
  const ratio = cur / typ;
  const observedAtMs = Math.min(...used.map((u) => u.observedAtMs));
  return {
    live: true,
    provider: JARTIC_PROVIDER,
    metric: "volume",
    currentSpeedKmh: null,
    freeFlowSpeedKmh: null,
    speedFactor: 1,
    congestion: null,
    densityBoost: Number(Math.max(0.6, Math.min(1.5, ratio)).toFixed(2)),
    volumeRatio: Number(ratio.toFixed(2)),
    volumePerHour: Math.round(cur),
    typicalVolumePerHour: Math.round(typ),
    observedAt: new Date(observedAtMs).toISOString(),
    stations: used.map((u) => ({
      code: u.code,
      distanceKm: stationMeta[u.code]?.distanceKm ?? null,
      ratePerHour: Math.round(u.ratePerHour),
      typicalPerHour: Math.round(u.typical),
    })),
    roadClosure: false,
    confidence: null,
    attribution: JARTIC_ATTRIBUTION,
    notice: JARTIC_SERVICE_NOTICE,
  };
}
