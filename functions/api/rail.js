/**
 * Cloudflare Pages Function: /api/rail?scene=<rail_scene_id>
 * Live keyless official public rail telemetry (edge-coalesced 25s TTL, viewport-only guarded):
 * - zurich-hb: Swiss Transport Open Data (SBB live stationboard, platforms, delays)
 * - london-st-pancras: Realtime Trains (National Rail main line at St Pancras International, STP, and
 *   LNER at King's Cross, KGX)
 *   + Transport for London (TfL Unified API, keyed, King's Cross St Pancras Underground arrivals).
 *   Partial results with sourcesErr instead of 502 when one source fails.
 * - new-york-gct: Official MTA GTFS-RT binary protobuf (Subway 4/5/6/7, Metro-North Grand Central Terminal,
 *   LIRR Grand Central Madison), see _mta.js
 * - seoul-station: Seoul real-time subway arrivals (live) + KORAIL main line from the official
 *   TAGO timetable (source "official_timetable", no live position), see _korail.js
 */
import { fetchToeiNearTokyo, fetchToeiSubwayNearTokyo, fetchTokyoOdpt, toeiFallback } from "./_odpt_tokyo.js";
import { edgeCachedJson, getAllowedScene, jsonError } from "./_guard.js";
import { TAGO_PAIRS, kstDate, parseTagoTrainInfo, seoulTimetableRecords } from "./_korail.js";
import { lirrRecords, metroNorthRecords, parseTripUpdateCalls, subwayRecords } from "./_mta.js";
import {
  ageRailRecords,
  mergeStPancras,
  parseRttLocationLineUp,
  parseTflArrivals,
  sourceErrorReason,
} from "./_uk_rail.js";

/**
 * Operator display name from the Swiss stationboard. It sometimes repeats the category in a
 * lower-case suffix ("SOB-sob", "SBB-sbb"), which produced labels like "SOB-sob IR 35".
 */
function swissOperatorName(raw, category) {
  const text = String(raw || "").trim();
  if (!text) return "SBB";
  const head = text.split(/[-–—]/)[0].trim();
  const name = head || text;
  const cat = String(category || "").trim();
  if (cat && name.toLowerCase() === cat.toLowerCase()) return "SBB";
  return name;
}

async function fetchZurichSbb() {
  const res = await fetch(
    "https://transport.opendata.ch/v1/stationboard?station=Zurich+HB&limit=14",
    {
      headers: { "User-Agent": "LiveDiorama/1.0 (https://diorama24.live)", Accept: "application/json" },
      signal: AbortSignal.timeout(5500),
    }
  );
  if (!res.ok) throw new Error(`sbb_${res.status}`);
  const data = await res.json();
  const nowSec = Math.floor(Date.now() / 1000);
  const board = Array.isArray(data?.stationboard) ? data.stationboard : [];
  const trains = [];
  for (const row of board) {
    const cat = String(row.category || "").trim();
    const num = String(row.number || "").trim();
    const to = String(row.to || "").trim();
    const stop = row.stop || {};
    const plat = String(stop.platform || "").trim();
    const depTs = Number(stop.departureTimestamp || nowSec);
    const delayMin = Number(stop.delay || 0);
    const platNum = parseInt(plat, 10);
    let lineCode = cat || "IC";
    if (platNum >= 31 && platNum <= 34) lineCode = "Lowenstrasse";
    else if (platNum >= 41 && platNum <= 44) lineCode = "Museumstrasse";
    else if (platNum >= 21 && platNum <= 22) lineCode = "SZU";
    trains.push({
      id: `sbb-${cat}-${num}-${depTs}`.toLowerCase(),
      lineCode,
      name: `${swissOperatorName(row.operator, cat)} ${cat}${num ? ` ${num}` : ""} (${to})`.trim(),
      destination: to,
      platform: plat ? `Gleis ${plat}` : "Zurich HB",
      etaSec: Math.max(0, Math.round(depTs - nowSec)),
      delayMin,
      source: "gtfs_rt",
    });
  }
  return {
    provider: "Swiss Open Transport Data (SBB)",
    trains: trains.slice(0, 12),
  };
}

// ---------------------------------------------------------------------------
// London St Pancras: TfL Underground (keyed) + Realtime Trains (National Rail main line).
//
// Quota math (per Cloudflare edge colo; the edge cache is colo-local):
// - TfL Unified API "500 Requests per min" product (env TFL_APP_KEY). The whole /api/rail
//   response is edge-cached 25 s => <= 2.4 req/min per colo, far under 500/min. Without a key
//   TfL caps anonymous callers at 50 req/min per shared Cloudflare egress IP, which is what
//   produced the 502s.
// - Realtime Trains NG free tier (env RTT_API_TOKEN, a refresh token): 10/min, 100/hour,
//   1000/day, 10000/week. Two line-ups are polled: St Pancras (STP) and King's Cross (KGX, LNER
//   only: LNER is the one KGX operator with a corridor in this scene). Each is cached
//   RTT_TTL_SEC = 240 s => 2 x 15 = 30 calls/hour, plus one access-token exchange per ~20 min
//   token life (~3/hour) => ~33/hour, ~792/day, ~5.5k/week (limits 100 / 1000 / 10000).
//   Failures are negatively cached RTT_ERR_TTL_SEC = 60 s so a 429 never turns into a retry storm;
//   the worst case (both failing every minute) is 2 x 60 = 120/hour for at most a few minutes
//   before the 10/min limit answers 429, which is cached the same way.
// ---------------------------------------------------------------------------
const RTT_TTL_SEC = 240;
const RTT_ERR_TTL_SEC = 60;
const RTT_BASE = "https://data.rtt.io";
let rttAccessMemo = null; // { token, expMs } per isolate

async function cacheGetJson(key) {
  try {
    const hit = await caches.default.match(new Request(key, { method: "GET" }));
    return hit ? await hit.json() : null;
  } catch {
    return null;
  }
}

function cachePutJson(context, key, value, ttlSec) {
  try {
    const p = caches.default.put(
      new Request(key, { method: "GET" }),
      new Response(JSON.stringify(value), {
        headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${Math.max(1, Math.floor(ttlSec))}` },
      })
    );
    if (context?.waitUntil) context.waitUntil(p);
  } catch {
    /* cache is best effort */
  }
}

async function rttAccessToken(context, refreshToken) {
  const now = Date.now();
  if (rttAccessMemo && rttAccessMemo.expMs - 60_000 > now) return rttAccessMemo.token;
  const key = "https://livediorama.internal/rtt-access-token-v1";
  const cached = await cacheGetJson(key);
  if (cached?.token && cached.expMs - 60_000 > now) {
    rttAccessMemo = cached;
    return cached.token;
  }
  const res = await fetch(`${RTT_BASE}/api/get_access_token`, {
    headers: { Authorization: `Bearer ${refreshToken}`, Accept: "application/json", "User-Agent": "LiveDiorama/1.0 (https://diorama24.live)" },
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`rtt_token_${res.status}`);
  const data = await res.json();
  const token = String(data?.token || "");
  if (!token) throw new Error("rtt_token_empty");
  const expMs = Date.parse(String(data?.validUntil || "")) || now + 10 * 60_000;
  rttAccessMemo = { token, expMs };
  cachePutJson(context, key, rttAccessMemo, (expMs - now) / 1000 - 60);
  return token;
}

/** One RTT location line-up (cached per station). */
async function fetchRttLineUp(context, code, cacheKey, parseOpts) {
  const refreshToken = context.env?.RTT_API_TOKEN;
  if (!refreshToken) throw new Error("rtt_key_missing");
  const cached = await cacheGetJson(cacheKey);
  if (cached && Array.isArray(cached.trains)) return ageRailRecords(cached.trains, cached.at, Date.now());
  if (cached && cached.err) throw new Error(cached.err);
  try {
    const token = await rttAccessToken(context, refreshToken);
    const from = new Date(Date.now() - 10 * 60_000).toISOString().replace(/\.\d{3}Z$/, "Z");
    const res = await fetch(
      `${RTT_BASE}/gb-nr/location?code=${code}&timeFrom=${encodeURIComponent(from)}&timeWindow=70`,
      {
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json", "User-Agent": "LiveDiorama/1.0 (https://diorama24.live)" },
        signal: AbortSignal.timeout(5500),
      }
    );
    if (res.status === 401) rttAccessMemo = null;
    let trains = [];
    if (res.status === 204) trains = [];
    else if (!res.ok) throw new Error(`rtt_${res.status}`);
    else trains = parseRttLocationLineUp(await res.json(), Date.now(), 8, parseOpts);
    cachePutJson(context, cacheKey, { trains, at: Date.now() }, RTT_TTL_SEC);
    return trains;
  } catch (err) {
    const reason = sourceErrorReason("rtt", err);
    cachePutJson(context, cacheKey, { err: reason }, RTT_ERR_TTL_SEC);
    throw new Error(reason);
  }
}

function fetchStPancrasRtt(context) {
  return fetchRttLineUp(context, "STP", "https://livediorama.internal/rtt-stp-lineup-v2", {});
}

/** King's Cross: LNER only (Great Northern, Thameslink, Hull Trains, Grand Central and Lumo have no corridor here). */
function fetchKingsCrossRtt(context) {
  return fetchRttLineUp(context, "KGX", "https://livediorama.internal/rtt-kgx-lineup-v1", {
    stationRe: /king'?s\s*cross/i,
    stationLabel: "King's Cross",
    defaultPlatform: "King's Cross",
    operators: ["LNER"],
  });
}

async function fetchStPancrasTfl(context) {
  const appKey = context.env?.TFL_APP_KEY;
  const url = `https://api.tfl.gov.uk/StopPoint/940GZZLUKSX/Arrivals${appKey ? `?app_key=${encodeURIComponent(appKey)}` : ""}`;
  const res = await fetch(url, {
    headers: { "User-Agent": "LiveDiorama/1.0 (https://diorama24.live)", Accept: "application/json" },
    signal: AbortSignal.timeout(5500),
  });
  if (!res.ok) throw new Error(`tfl_${res.status}`);
  return parseTflArrivals(await res.json());
}

/** Never throws: each source failure is reported in sourcesErr and the rest is still returned. */
async function fetchLondonStPancras(context) {
  const [rtt, kgx, tfl] = await Promise.allSettled([
    fetchStPancrasRtt(context),
    fetchKingsCrossRtt(context),
    fetchStPancrasTfl(context),
  ]);
  const rail = rtt.status === "fulfilled" ? rtt.value : [];
  const lner = kgx.status === "fulfilled" ? kgx.value : [];
  const tube = tfl.status === "fulfilled" ? tfl.value : [];
  const sourcesErr = [];
  if (rtt.status === "rejected") sourcesErr.push({ source: "rtt", error: sourceErrorReason("rtt", rtt.reason) });
  if (kgx.status === "rejected") sourcesErr.push({ source: "rtt_kgx", error: sourceErrorReason("rtt", kgx.reason) });
  if (tfl.status === "rejected") sourcesErr.push({ source: "tfl", error: sourceErrorReason("tfl", tfl.reason) });
  const names = [];
  if (rtt.status === "fulfilled" || kgx.status === "fulfilled") names.push("Realtime Trains (realtimetrains.co.uk, Network Rail)");
  if (tfl.status === "fulfilled") names.push("TfL Unified API");
  return {
    provider: names.length ? `${names.join(" + ")} Live` : "St Pancras live sources unavailable",
    trains: mergeStPancras([...rail, ...lner], tube),
    sources: { rtt: rail.length, rtt_kgx: lner.length, tfl: tube.length },
    sourcesErr,
  };
}

const MTA_FEED = "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/";

async function fetchMtaFeed(path) {
  const res = await fetch(`${MTA_FEED}${path}`, {
    headers: { "User-Agent": "LiveDiorama/1.0 (https://diorama24.live)" },
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`mta_${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

/** Subway 4/5/6/7, Metro-North and LIRR (Grand Central Madison); each feed fails on its own. */
async function fetchNycMta() {
  const nowSec = Math.floor(Date.now() / 1000);
  const [subRes, mnrRes, lirrRes] = await Promise.allSettled([
    fetchMtaFeed("nyct%2Fgtfs"),
    fetchMtaFeed("mnr%2Fgtfs-mnr"),
    fetchMtaFeed("lirr%2Fgtfs-lirr"),
  ]);
  const sub = subRes.status === "fulfilled" ? subwayRecords(parseTripUpdateCalls(subRes.value, { stopIds: ["631", "723"], nowSec })) : [];
  const mnr = mnrRes.status === "fulfilled" ? metroNorthRecords(parseTripUpdateCalls(mnrRes.value, { stopIds: ["1"], nowSec })) : [];
  const lirr = lirrRes.status === "fulfilled" ? lirrRecords(parseTripUpdateCalls(lirrRes.value, { stopIds: ["349"], nowSec })) : [];
  const sourcesErr = [];
  if (subRes.status === "rejected") sourcesErr.push({ source: "subway", error: sourceErrorReason("mta", subRes.reason) });
  if (mnrRes.status === "rejected") sourcesErr.push({ source: "mnr", error: sourceErrorReason("mta", mnrRes.reason) });
  if (lirrRes.status === "rejected") sourcesErr.push({ source: "lirr", error: sourceErrorReason("mta", lirrRes.reason) });
  const trains = [...sub, ...mnr, ...lirr].sort((a, b) => a.etaSec - b.etaSec);
  return {
    provider: "MTA Official GTFS-RT (Subway, Metro-North & LIRR)",
    trains,
    sources: { subway: sub.length, mnr: mnr.length, lirr: lirr.length },
    sourcesErr,
  };
}

/**
 * Seoul realtimeStationArrival ETA (seconds) at request time.
 * barvlDt is the predicted seconds-to-arrival measured at recptnDt (KST); it is frequently 0 for
 * trains still several stations away, so fall back to the human message (arvlMsg2: "3분 20초 후",
 * "[4]번째 전역 (...)", "전역 도착", "당역 진입") and finally the arrival code (arvlCd).
 */
export function seoulArrivalEtaSec(row, nowMs = Date.now()) {
  const barvl = Number(row?.barvlDt);
  const msg = String(row?.arvlMsg2 || "").trim();
  let base = null;
  let relativeToReception = false;
  if (Number.isFinite(barvl) && barvl > 0) {
    base = barvl;
    relativeToReception = true;
  } else if (msg) {
    const mm = msg.match(/(\d+)\s*분(?:\s*(\d+)\s*초)?/);
    const ss = msg.match(/^(\d+)\s*초/);
    const nth = msg.match(/\[(\d+)\]\s*번째\s*전역/);
    if (mm) {
      base = Number(mm[1]) * 60 + Number(mm[2] || 0);
      relativeToReception = true;
    } else if (ss) {
      base = Number(ss[1]);
      relativeToReception = true;
    } else if (nth) {
      base = Number(nth[1]) * 120;
    } else if (/전역\s*(도착|출발|진입)/.test(msg)) {
      base = /도착/.test(msg) ? 120 : /진입/.test(msg) ? 150 : 90;
    } else if (/(당역|도착|진입)/.test(msg)) {
      base = 0;
    }
  }
  if (base == null) {
    const code = Number(row?.arvlCd);
    const byCode = { 0: 30, 1: 0, 2: 0, 3: 90, 4: 150, 5: 120 };
    base = Object.prototype.hasOwnProperty.call(byCode, code) ? byCode[code] : 0;
  }
  if (relativeToReception) {
    const rec = String(row?.recptnDt || "").trim();
    const m = rec.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
    if (m) {
      // recptnDt is Korea Standard Time (UTC+9, no DST)
      const recMs = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] - 9, +m[5], +m[6]);
      const elapsed = (nowMs - recMs) / 1000;
      if (elapsed > 0 && elapsed < 900) base -= elapsed;
    }
  }
  return Math.max(0, Math.round(base));
}

// ---------------------------------------------------------------------------
// Seoul Station KORAIL main line: official timetable (no open real-time feed exists).
// TAGO TrainInfo development account: 10,000 calls/day. The 8 station-pair timetables are cached
// per KST day for KORAIL_TT_TTL_SEC = 3 h => 8 x 8 = 64 calls/day per edge colo (+1 day rollover).
// Failures are cached KORAIL_TT_ERR_TTL_SEC = 300 s.
// ---------------------------------------------------------------------------
const KORAIL_TT_TTL_SEC = 3 * 3600;
const KORAIL_TT_ERR_TTL_SEC = 300;

async function fetchTagoPair(apiKey, pair, date) {
  const url =
    "https://apis.data.go.kr/1613000/TrainInfo/GetStrtpntAlocFndTrainInfo" +
    `?serviceKey=${encodeURIComponent(apiKey)}&_type=json&numOfRows=300&pageNo=1` +
    `&depPlaceId=${pair.dep}&arrPlaceId=${pair.arr}&depPlandTime=${date}`;
  const res = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`tago_${res.status}`);
  const json = await res.json().catch(() => null);
  const code = String(json?.response?.header?.resultCode ?? "");
  if (!json || (code && code !== "00")) {
    const reason = String(json?.OpenAPI_ServiceResponse?.cmmMsgHeader?.returnReasonCode || code || "parse");
    throw new Error(`tago_${reason.replace(/[^A-Za-z0-9]/g, "")}`);
  }
  return parseTagoTrainInfo(json);
}

/** Today's (KST) timetable rows per TAGO pair, cached per day. Throws when the key or API fails. */
async function fetchKorailTimetable(context) {
  const apiKey = context.env?.DATA_GO_KR_KEY;
  if (!apiKey) throw new Error("tago_key_missing");
  const date = kstDate(Date.now());
  const key = `https://livediorama.internal/korail-seoul-timetable-v1/${date}`;
  const cached = await cacheGetJson(key);
  if (cached && Array.isArray(cached.rows)) return cached.rows;
  if (cached && cached.err) throw new Error(cached.err);
  const settled = await Promise.allSettled(TAGO_PAIRS.map((p) => fetchTagoPair(apiKey, p, date)));
  const rows = settled.map((r) => (r.status === "fulfilled" ? r.value : []));
  if (settled.every((r) => r.status === "rejected")) {
    const reason = sourceErrorReason("tago", settled[0].reason);
    cachePutJson(context, key, { err: reason }, KORAIL_TT_ERR_TTL_SEC);
    throw new Error(reason);
  }
  // A partly failed day is cached briefly so the missing pairs are retried soon.
  const partial = settled.some((r) => r.status === "rejected");
  cachePutJson(context, key, { rows }, partial ? KORAIL_TT_ERR_TTL_SEC : KORAIL_TT_TTL_SEC);
  return rows;
}

/** Seoul real-time subway (live) + KORAIL official timetable; each source fails on its own. */
async function fetchSeoulStation(context) {
  const [metro, korail] = await Promise.allSettled([
    fetchSeoulMetro(context.env?.SEOUL_API_KEY),
    fetchKorailTimetable(context),
  ]);
  const subway = metro.status === "fulfilled" ? metro.value.trains : [];
  const mainLine = korail.status === "fulfilled" ? seoulTimetableRecords(TAGO_PAIRS, korail.value, Date.now()) : [];
  const sourcesErr = [];
  if (metro.status === "rejected") sourcesErr.push({ source: "seoul_metro", error: sourceErrorReason("seoul", metro.reason) });
  if (korail.status === "rejected") sourcesErr.push({ source: "korail_timetable", error: sourceErrorReason("tago", korail.reason) });
  return {
    // The payload provider names the live source; timetable records carry their own provider.
    provider: metro.status === "fulfilled" ? metro.value.provider : "Seoul Open Data (unavailable)",
    trains: [...subway, ...mainLine],
    sources: { seoul_metro: subway.length, korail_timetable: mainLine.length },
    sourcesErr,
  };
}

async function fetchSeoulMetro(apiKey) {
  if (!apiKey) return { provider: "Seoul Open Data (key pending)", trains: [] };
  const url = `http://swopenapi.seoul.go.kr/api/subway/${encodeURIComponent(apiKey)}/json/realtimeStationArrival/0/16/%EC%84%9C%EC%9A%B8`;
  const res = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`seoul_${res.status}`);
  const data = await res.json();
  const list = Array.isArray(data?.realtimeArrivalList) ? data.realtimeArrivalList : [];
  const lineMap = {
    "1001": "Line 1",
    "1004": "Line 4",
    "1063": "Gyeongui",
    "1065": "AREX",
    "1032": "GTX-A",
  };
  const trains = list.slice(0, 12).map((r, i) => {
    const lineCode = lineMap[String(r.subwayId || "")] || "Line 1";
    const dest = String(r.bstatnNm || r.trainLineNm || "Seoul").trim();
    const num = String(r.btrainNo || i + 1).trim();
    return {
      id: `seoul-${r.subwayId || "sub"}-${num}`,
      lineCode,
      name: `${lineCode} #${num} (${dest})`,
      destination: dest,
      platform: String(r.updnLine || "Seoul Station").trim(),
      etaSec: seoulArrivalEtaSec(r),
      delayMin: 0,
      source: "gtfs_rt",
    };
  });
  trains.sort((a, b) => a.etaSec - b.etaSec);
  return { provider: "Seoul Open Data Plaza (Live Subway)", trains };
}

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const sceneId = url.searchParams.get("scene") || "";
  const cfg = getAllowedScene(sceneId);
  if (!cfg || !cfg.railFeed) {
    return jsonError(400, "rail_feed_unavailable");
  }

  const cacheKeyUrl = `https://livediorama.internal/rail-v2/${encodeURIComponent(sceneId)}`;
  try {
    // Seoul realtime subway key: 1,000 calls/day -> 120 s TTL = 720 calls/day per edge colo.
    // A degraded Tokyo answer (bus row stale or missing) is cached briefly so the next poll retries.
    const railTtl =
      cfg.railFeed === "seoul-metro"
        ? 120
        : cfg.railFeed === "tokyo-odpt"
          ? (d) => (d?.nearbyLive && !d.nearbyLive.stale ? 25 : 5)
          : 25;
    return await edgeCachedJson(context, cacheKeyUrl, railTtl, async () => {
      let result;
      if (cfg.railFeed === "sbb-zurich") result = await fetchZurichSbb();
      else if (cfg.railFeed === "tfl-stpancras") result = await fetchLondonStPancras(context);
      else if (cfg.railFeed === "mta-gct") result = await fetchNycMta();
      else if (cfg.railFeed === "seoul-metro") result = await fetchSeoulStation(context);
      else if (cfg.railFeed === "tokyo-odpt") {
        const [rail, bus, subway] = await Promise.allSettled([
          fetchTokyoOdpt(context.env?.ODPT_API_KEY),
          fetchToeiNearTokyo(),
          fetchToeiSubwayNearTokyo(context.env?.ODPT_API_KEY),
        ]);
        if (rail.status === "rejected") throw rail.reason;
        // One failed public call used to drop the bus row for a whole cache window with no reason given.
        // Keep the last good count (<= 5 min, marked stale) and report the failure instead.
        const lastGoodKey = "https://livediorama.internal/toei-tokyo-v1/last-good";
        let nearby = null;
        if (bus.status === "fulfilled") {
          nearby = bus.value;
          cachePutJson(context, lastGoodKey, nearby, 600);
        } else {
          nearby = toeiFallback(await cacheGetJson(lastGoodKey), sourceErrorReason("odpt_bus", bus.reason));
        }
        // Toei subway at Otemachi / Nihombashi: a failed call only drops this row, never the answer.
        const nearbyRail = subway.status === "fulfilled" ? subway.value : null;
        result = { ...rail.value, ...(nearby ? { nearbyLive: nearby } : {}), ...(nearbyRail ? { nearbyRail } : {}) };
      }
      else result = { provider: "none", trains: [] };

      return {
        scene: sceneId,
        recordedAt: new Date().toISOString(),
        provider: result.provider,
        trains: result.trains,
        ...(result.sources ? { sources: result.sources } : {}),
        ...(result.sourcesErr ? { sourcesErr: result.sourcesErr } : {}),
        ...(result.nearbyLive ? { nearbyLive: result.nearbyLive } : {}),
        ...(result.nearbyRail ? { nearbyRail: result.nearbyRail } : {}),
      };
    });
  } catch {
    return jsonError(502, "upstream_unavailable");
  }
}
