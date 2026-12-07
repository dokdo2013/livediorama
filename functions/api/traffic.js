/**
 * Cloudflare Pages Function: /api/traffic?scene=<scene_id>
 * Viewport-only, edge-coalesced (180s TTL) live city road traffic congestion feed:
 * 1. TomTom Traffic Flow Segment API (env.TOMTOM_API_KEY). Scene centre first; when the centre is
 *    not a valid road segment (free-flow ≤ 0, bogus current speed) the scene's trafficProbes
 *    (nearby arterial points) are tried and valid samples are averaged. Scenes without TomTom
 *    coverage (Korea, Japan, Panama: 400 "Point too far from nearest existing segment") skip it.
 * 2. Korea: Seoul Open Data Plaza TrafficInfo (env.SEOUL_OPENAPI_KEY, TOPIS link speeds) for
 *    seoul-station / seoul-express-bus, and Korea National ITS trafficInfo (env.ITS_API_KEY,
 *    bbox mean speed) for the Busan scenes (also a Seoul fallback).
 * 3. Transport for London (TfL Road API, keyless official live road status for london-st-pancras)
 * 4. Japan: MLIT Traffic Volume API (国土交通省 交通量API, JARTIC; keyless) for tokyo-station and
 *    shinjuku-busta. Vehicle COUNTS only (no speed), about 20 minutes behind real time: the payload
 *    keeps currentSpeedKmh null / speedFactor 1 and only densityBoost follows the measured volume
 *    relative to the same stations' typical volume for that hour (see _jartic.js).
 * 5. Honest non-fabricated fallback (live: false, provider "time-of-day", neutral speedFactor: 1).
 */
import { edgeCachedJson, getAllowedScene, jsonError } from "./_guard.js";
import {
  aggregateTomTom,
  flowFromKoreanSpeeds,
  parseItsTraffic,
  parseSeoulTrafficXml,
  validTomTomSegment,
} from "./_roadflow.js";
import {
  JARTIC_LAYERS,
  flowFromJarticVolumes,
  jarticCql,
  jarticUrl,
  jstMidnightCode,
  jstTimeCode,
  latestStationRates,
  parseJarticRecords,
  timeCodeToMs,
} from "./_jartic.js";

/*
 * MLIT Traffic Volume API (JARTIC) call budget, per Cloudflare colo:
 * - current 5-min counts: one WFS query per (scene, counter kind) every JARTIC_CUR_TTL_SEC (240 s);
 *   tokyo-station uses 2 kinds (CCTV + loop), shinjuku-busta 1 → 3 x 86,400 / 240 = 1,080 calls/day.
 *   Upstream publishes a new 5-min slot every 5 minutes with ~20 min lag, so 240 s never misses one.
 * - typical-volume baseline: previous 7 JST days of hourly counts, one query per (scene, kind) per
 *   JARTIC_BASE_TTL_SEC (6 h), keyed by JST date → 3 x 4 = 12 calls/day (~0.3-0.5 MB each).
 * Failures park an empty marker for JARTIC_RETRY_SEC so an outage costs at most 1 call/2 min/kind.
 * The terms (art. 6) forbid bulk access that burdens the service; ~1.1k small calls/day is far below.
 */
const JARTIC_CUR_TTL_SEC = 240;
const JARTIC_BASE_TTL_SEC = 21600;
const JARTIC_RETRY_SEC = 120;

async function cachedUpstreamText(context, keyUrl, ttlSec, url, validate) {
  const key = new Request(keyUrl, { method: "GET" });
  try {
    const hit = await caches.default.match(key);
    if (hit) return await hit.text();
  } catch {
    // cache miss path below
  }
  let text = null;
  try {
    const res = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(8000) });
    if (res.ok) text = await res.text();
  } catch {
    text = null;
  }
  const ok = text != null && validate(text);
  const body = ok ? text : "{}";
  context.waitUntil(
    caches.default
      .put(
        key,
        new Response(body, {
          headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${ok ? ttlSec : JARTIC_RETRY_SEC}` },
        })
      )
      .catch(() => {})
  );
  return body;
}

async function fetchJarticFlow(context, sceneId, cfg) {
  const groups = cfg.jartic && typeof cfg.jartic === "object" ? cfg.jartic : null;
  if (!groups) return null;
  const nowMs = Date.now();
  const todayCode = jstMidnightCode(nowMs, 0);
  const baseFrom = jstMidnightCode(nowMs, -7);
  const baseTo = jstTimeCode(timeCodeToMs(todayCode) - 3600 * 1000);
  const curFrom = jstTimeCode(nowMs - 60 * 60 * 1000);
  const curTo = jstTimeCode(nowMs);
  const isGeoJson = (t) => t.includes('"FeatureCollection"');
  const meta = {};
  const current = [];
  const hourly = [];
  await Promise.all(
    Object.entries(groups).map(async ([kind, list]) => {
      const layers = JARTIC_LAYERS[kind];
      if (!layers || !Array.isArray(list) || list.length === 0) return;
      const codes = list.slice(0, 4).map(([code, km]) => {
        meta[code] = { distanceKm: km };
        return code;
      });
      const id = `${encodeURIComponent(sceneId)}/${kind}`;
      const [curText, baseText] = await Promise.all([
        cachedUpstreamText(
          context,
          `https://livediorama.internal/jartic-cur-v1/${id}`,
          JARTIC_CUR_TTL_SEC,
          jarticUrl(layers.live, jarticCql(codes, curFrom, curTo)),
          isGeoJson
        ),
        cachedUpstreamText(
          context,
          `https://livediorama.internal/jartic-base-v1/${id}/${todayCode}`,
          JARTIC_BASE_TTL_SEC,
          jarticUrl(layers.hourly, jarticCql(codes, baseFrom, baseTo)),
          isGeoJson
        ),
      ]);
      current.push(...parseJarticRecords(curText, kind));
      hourly.push(...parseJarticRecords(baseText, kind));
    })
  );
  return flowFromJarticVolumes(latestStationRates(current, nowMs), hourly, meta);
}

async function fetchTomTomSegment(lat, lon, apiKey) {
  const url =
    `https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json` +
    `?point=${lat.toFixed(5)},${lon.toFixed(5)}&unit=KMPH&key=${encodeURIComponent(apiKey)}`;
  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return validTomTomSegment(data?.flowSegmentData);
  } catch {
    return null;
  }
}

async function fetchTomTomFlow(cfg, apiKey) {
  const centre = await fetchTomTomSegment(cfg.lat, cfg.lon, apiKey);
  if (centre) return aggregateTomTom([centre]);
  const probes = Array.isArray(cfg.trafficProbes) ? cfg.trafficProbes.slice(0, 3) : [];
  if (probes.length === 0) return null;
  const samples = await Promise.all(probes.map(([la, lo]) => fetchTomTomSegment(la, lo, apiKey)));
  return aggregateTomTom(samples);
}

async function fetchSeoulTopis(cfg, apiKey) {
  const links = Array.isArray(cfg.seoulLinks) ? cfg.seoulLinks.slice(0, 4) : [];
  if (!apiKey || links.length === 0) return null;
  // Seoul Open Data Plaza TrafficInfo only serves XML for this dataset (json → ERROR-301).
  const results = await Promise.all(
    links.map(async (linkId) => {
      try {
        const res = await fetch(
          `http://openapi.seoul.go.kr:8088/${encodeURIComponent(apiKey)}/xml/TrafficInfo/1/5/${encodeURIComponent(linkId)}`,
          { headers: { Accept: "application/xml" }, signal: AbortSignal.timeout(4500) }
        );
        if (!res.ok) return [];
        return parseSeoulTrafficXml(await res.text());
      } catch {
        return [];
      }
    })
  );
  return flowFromKoreanSpeeds(results.flat(), cfg.krFreeFlowKmh, "Seoul TOPIS (Seoul Open Data Plaza)");
}

/*
 * ITS quota: the approved key allows 1,000 calls per MONTH. The raw ITS bbox payload is therefore
 * cached on the edge for ITS_RAW_TTL_SEC per scene, independent of the 180 s traffic cache:
 *   2 Busan scenes x (86,400 / 5,400) refreshes/day x 31 days = 992 calls/month (per edge colo).
 * ITS link speeds refresh every 5 minutes upstream; a 90-minute cache keeps the feed live-sourced
 * (createdDate is checked against ITS_MAX_AGE_MS) while staying inside the monthly allowance.
 * The ITS endpoint regularly takes 3-13 s, so the upstream timeout is 20 s.
 */
const ITS_RAW_TTL_SEC = 5400;
const ITS_MAX_AGE_MS = 150 * 60 * 1000;
const ITS_STALE_TTL_SEC = 9000; // last good payload, used only when a refresh fails
const ITS_RETRY_SEC = 900;

async function fetchKoreaIts(context, sceneId, cfg, apiKey) {
  if (!apiKey || !cfg.itsBbox) return null;
  const [minX, minY, maxX, maxY] = String(cfg.itsBbox).split(",");
  const rawKey = new Request(`https://livediorama.internal/its-raw-v1/${encodeURIComponent(sceneId)}`, { method: "GET" });
  const staleKey = new Request(`https://livediorama.internal/its-stale-v1/${encodeURIComponent(sceneId)}`, { method: "GET" });
  let raw = null;
  try {
    const hit = await caches.default.match(rawKey);
    if (hit) raw = await hit.text();
  } catch {
    raw = null;
  }
  if (!raw) {
    const url =
      `https://openapi.its.go.kr:9443/trafficInfo?apiKey=${encodeURIComponent(apiKey)}` +
      `&type=all&minX=${minX}&maxX=${maxX}&minY=${minY}&maxY=${maxY}&getType=json`;
    let fresh = null;
    try {
      const res = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(20000) });
      if (res.ok) fresh = await res.text();
    } catch {
      fresh = null;
    }
    if (fresh && parseItsTraffic(fresh, Date.now(), ITS_MAX_AGE_MS).length > 0) {
      raw = fresh;
      const put = (key, ttl) =>
        caches.default.put(
          key,
          new Response(raw, { headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${ttl}` } })
        );
      context.waitUntil(Promise.all([put(rawKey, ITS_RAW_TTL_SEC), put(staleKey, ITS_STALE_TTL_SEC)]).catch(() => {}));
    } else {
      // ITS timed out or returned nothing usable: reuse the last good payload. parseItsTraffic still
      // drops link speeds older than ITS_MAX_AGE_MS, so a stale copy never masquerades as live.
      try {
        const st = await caches.default.match(staleKey);
        raw = st ? await st.text() : null;
      } catch {
        raw = null;
      }
      // Throttle retries after a failure (quota): park the stale copy (or an empty marker) in the
      // fresh slot for ITS_RETRY_SEC, so a failing upstream costs at most 4 calls/hour per scene.
      const parked = raw || "{}";
      context.waitUntil(
        caches.default
          .put(rawKey, new Response(parked, { headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${ITS_RETRY_SEC}` } }))
          .catch(() => {})
      );
      if (!raw) return null;
    }
  }
  const samples = parseItsTraffic(raw, Date.now(), ITS_MAX_AGE_MS);
  return flowFromKoreanSpeeds(samples, cfg.krFreeFlowKmh, "Korea National ITS (its.go.kr)");
}

async function fetchTflRoadStatus() {
  const res = await fetch("https://api.tfl.gov.uk/Road", {
    headers: { "User-Agent": "LiveDiorama/1.0 (https://diorama24.live)", Accept: "application/json" },
    signal: AbortSignal.timeout(4500),
  });
  if (!res.ok) return null;
  const list = await res.json();
  if (!Array.isArray(list) || list.length === 0) return null;
  // Focus on central London corridors near Euston/King's Cross (A1, A40, A41, Inner Ring)
  const watched = list.filter((r) => /^(a1|a40|a41|a406|central)$/i.test(String(r.id || "")) || /ring|euston/i.test(String(r.displayName || "")));
  const sample = watched.length > 0 ? watched : list.slice(0, 8);
  let penalty = 0;
  for (const r of sample) {
    const sev = String(r.statusSeverity || "Good").toLowerCase();
    if (sev.includes("severe") || sev.includes("closed")) penalty += 0.65;
    else if (sev.includes("serious")) penalty += 0.42;
    else if (sev.includes("moderate") || sev.includes("minor")) penalty += 0.22;
  }
  const congestion = Math.max(0, Math.min(0.75, penalty / sample.length));
  const speedFactor = Math.max(0.32, 1 - congestion);
  return {
    live: true,
    provider: "Transport for London (TfL Road)",
    currentSpeedKmh: Math.round(42 * speedFactor),
    freeFlowSpeedKmh: 42,
    speedFactor: Number(speedFactor.toFixed(2)),
    congestion: Number(congestion.toFixed(2)),
    densityBoost: Number((1 + congestion * 0.42).toFixed(2)),
    roadClosure: false,
    confidence: 0.9,
  };
}

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const sceneId = url.searchParams.get("scene") || "";
  const cfg = getAllowedScene(sceneId);
  if (!cfg) {
    return jsonError(400, "invalid_scene");
  }
  if (cfg.domain === "aviation") {
    return jsonError(400, "traffic_not_applicable");
  }

  const env = context.env || {};
  const useTomTom = Boolean(env.TOMTOM_API_KEY) && cfg.tomtom !== false;
  const hasSeoul = Boolean(env.SEOUL_OPENAPI_KEY) && Array.isArray(cfg.seoulLinks);
  const hasIts = Boolean(env.ITS_API_KEY) && Boolean(cfg.itsBbox);
  const hasJartic = Boolean(cfg.jartic);
  const variant =
    [useTomTom ? "tt" : "", hasSeoul ? "seoul" : "", hasIts ? "its" : "", hasJartic ? "jartic" : ""]
      .filter(Boolean)
      .join("-") || "free";
  const cacheKeyUrl = `https://livediorama.internal/traffic-v2/${encodeURIComponent(sceneId)}/${variant}`;

  try {
    return await edgeCachedJson(context, cacheKeyUrl, 180, async () => {
      const stamp = () => ({ scene: sceneId, recordedAt: new Date().toISOString() });

      if (useTomTom) {
        const tt = await fetchTomTomFlow(cfg, env.TOMTOM_API_KEY);
        if (tt) return { ...stamp(), ...tt };
      }

      if (hasSeoul) {
        const seoul = await fetchSeoulTopis(cfg, env.SEOUL_OPENAPI_KEY);
        if (seoul) return { ...stamp(), ...seoul };
      }

      if (hasIts) {
        const its = await fetchKoreaIts(context, sceneId, cfg, env.ITS_API_KEY);
        if (its) return { ...stamp(), ...its };
      }

      if (hasJartic) {
        try {
          const jp = await fetchJarticFlow(context, sceneId, cfg);
          if (jp) return { ...stamp(), ...jp };
        } catch {
          // fall through to neutral fallback
        }
      }

      if (sceneId === "london-st-pancras") {
        try {
          const tfl = await fetchTflRoadStatus();
          if (tfl) return { ...stamp(), ...tfl };
        } catch {
          // fall through to neutral fallback
        }
      }

      return {
        ...stamp(),
        live: false,
        provider: "time-of-day",
        currentSpeedKmh: null,
        freeFlowSpeedKmh: null,
        speedFactor: 1,
        congestion: 0,
        densityBoost: 1,
        roadClosure: false,
        confidence: null,
      };
    });
  } catch {
    return jsonError(502, "upstream_unavailable");
  }
}
