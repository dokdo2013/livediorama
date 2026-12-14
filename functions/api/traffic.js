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
  describeItsPayload,
  flowFromKoreanSpeeds,
  itsFetchErrorTag,
  itsRelayRefused,
  itsRelaySignatureMessage,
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
  // When arterial trafficProbes are configured (e.g. water-centred ports like LA where the scene
  // centre returns 0/0), query the probes first so we never waste a paid TomTom call on water.
  const probes = Array.isArray(cfg.trafficProbes) ? cfg.trafficProbes.slice(0, 3) : [];
  if (probes.length > 0) {
    const samples = await Promise.all(probes.map(([la, lo]) => fetchTomTomSegment(la, lo, apiKey)));
    const agg = aggregateTomTom(samples);
    if (agg) return agg;
  }
  const centre = await fetchTomTomSegment(cfg.lat, cfg.lon, apiKey);
  return centre ? aggregateTomTom([centre]) : null;
}

/**
 * Seoul Open Data Plaza TrafficInfo (TOPIS link speeds).
 * Returns { flow, status }. status says why a scene is not live, e.g. "ok", "empty(4/4)", "http_500(4/4)":
 * on 2026-12-14 the gateway answered every call with HTTP 200 and a 0-byte body (the public "sample"
 * key too), which silently turned Seoul into time-of-day. An empty answer is now reported, and the
 * scene stays on the last live value instead of pretending to be a simulation.
 */
async function fetchSeoulTopis(cfg, apiKey) {
  const links = Array.isArray(cfg.seoulLinks) ? cfg.seoulLinks.slice(0, 4) : [];
  if (!apiKey || links.length === 0) return { flow: null, status: "off" };
  // Seoul Open Data Plaza TrafficInfo only serves XML for this dataset (json → ERROR-301).
  const results = await Promise.all(
    links.map(async (linkId) => {
      try {
        const res = await fetch(
          `http://openapi.seoul.go.kr:8088/${encodeURIComponent(apiKey)}/xml/TrafficInfo/1/5/${encodeURIComponent(linkId)}`,
          { headers: { Accept: "application/xml" }, signal: AbortSignal.timeout(4500) }
        );
        if (!res.ok) return { rows: [], why: `http_${res.status}` };
        const text = await res.text();
        if (!text.trim() || text.trim() === "{}") return { rows: [], why: "empty" };
        const rows = parseSeoulTrafficXml(text);
        return { rows, why: rows.length > 0 ? "ok" : "unparsed" };
      } catch (err) {
        return { rows: [], why: String((err && err.name) || "error").slice(0, 20) };
      }
    })
  );
  const flow = flowFromKoreanSpeeds(results.flatMap((r) => r.rows), cfg.krFreeFlowKmh, "Seoul TOPIS (Seoul Open Data Plaza)");
  if (flow) return { flow, status: "ok" };
  const counts = {};
  for (const r of results) counts[r.why] = (counts[r.why] || 0) + 1;
  const why = Object.entries(counts)
    .map(([k, v]) => `${k}(${v}/${results.length})`)
    .join(" ");
  return { flow: null, status: `unusable ${why}` };
}

/*
 * Korea National ITS trafficInfo (Busan scenes).
 *
 * Quota: the approved key allows 1,000 calls per MONTH, shared by every caller of the key. The edge
 * cache is per Cloudflare colo, so direct Worker calls cannot be counted in one place: measured
 * 2026-12-07, the same production deployment answered busan-north-port from a LAX colo with a parked
 * empty marker (time-of-day) while busan-new-port there was live, and Korean visitors land on other
 * colos. Each colo refreshing 2 scenes every 90 min is 992 calls/month, so two busy colos alone would
 * spend the key twice over, after which every path (relay included) gets quota errors.
 * The single counted path therefore goes first:
 *   1. Relay (ops/adsb-relay/relay.py /v1/its, home egress, key kept on the relay host): caches each
 *      scene for 100 min, demand-driven: 2 scenes x 86,400 / 6,000 = 28.8 calls/day x 31 = 893/month,
 *      under a hard cap ITS_MONTHLY_CAP = 900/month paced per KST day (ceil((900 - calls before
 *      today) / days left)). Worst case data age: 5 min upstream + 100 min relay + 30 min edge
 *      = 135 min < ITS_MAX_AGE_MS (150 min). The Worker keeps a relay answer for ITS_RELAY_CACHE_SEC (30 min) per colo; those
 *      re-asks are served from the relay cache and cost no ITS call.
 *   2. Direct ITS only when the relay is missing or unreachable (not when it reports its budget or an
 *      ITS quota code): success cached ITS_RAW_TTL_SEC (90 min), failure parked ITS_RETRY_SEC (15 min).
 *      This is the remaining ~100 calls/month of headroom, spent only during a relay outage.
 *   3. Last good payload (its-stale-v1, 2.5 h), then null. A parked empty marker never hides the
 *      relay or the stale copy any more (before, a parked "{}" in the fresh slot was read as the
 *      payload and turned the scene into time-of-day for 15 min although a good copy existed).
 * parseItsTraffic still drops link speeds older than ITS_MAX_AGE_MS, so a stale copy never
 * masquerades as live.
 *
 * Every response carries `itsStatus`, e.g. "cache:relay", "relay=ok", "relay=timeout direct=ok",
 * "parked relay=http_502:its_unavailable:budget stale=ok": why a scene is (not) live, without key or URL.
 * The ITS endpoint regularly takes 3-13 s, so the direct timeout is 15 s.
 */
const ITS_RAW_TTL_SEC = 5400;
const ITS_MAX_AGE_MS = 150 * 60 * 1000;
const ITS_STALE_TTL_SEC = 9000; // last good payload, used only when a refresh fails
const ITS_RETRY_SEC = 900;
const ITS_RELAY_CACHE_SEC = 1800;
const ITS_DIRECT_TIMEOUT_MS = 15000;
const ITS_RELAY_TIMEOUT_MS = 20000; // the relay itself waits at most 15 s on ITS
const ITS_SRC_HEADER = "X-LD-ITS-Src";

async function hmacHex(secret, message) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(String(secret)),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return [...new Uint8Array(mac)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

/** Direct ITS call. Returns { text, status } (text only when it holds usable fresh speeds). */
async function fetchItsDirect(cfg, apiKey) {
  const [minX, minY, maxX, maxY] = String(cfg.itsBbox).split(",");
  const url =
    `https://openapi.its.go.kr:9443/trafficInfo?apiKey=${encodeURIComponent(apiKey)}` +
    `&type=all&minX=${minX}&maxX=${maxX}&minY=${minY}&maxY=${maxY}&getType=json`;
  try {
    const res = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(ITS_DIRECT_TIMEOUT_MS) });
    if (!res.ok) return { text: null, status: `http_${res.status}` };
    const text = await res.text();
    const d = describeItsPayload(text, Date.now(), ITS_MAX_AGE_MS);
    return { text: d.samples.length > 0 ? text : null, status: d.status };
  } catch (err) {
    return { text: null, status: itsFetchErrorTag(err) };
  }
}

/** ITS payload through the home-egress relay (relay caches and paces the monthly quota). */
async function fetchItsViaRelay(env, sceneId) {
  const base = String(env.RELAY_URL || "").replace(/\/+$/, "");
  try {
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = await hmacHex(env.RELAY_SECRET, itsRelaySignatureMessage(ts, sceneId));
    const res = await fetch(`${base}/v1/its?scene=${encodeURIComponent(sceneId)}`, {
      headers: { "X-Relay-Ts": ts, "X-Relay-Sig": sig, Accept: "application/json" },
      signal: AbortSignal.timeout(ITS_RELAY_TIMEOUT_MS),
    });
    const text = await res.text();
    if (!res.ok) {
      let why = "";
      try {
        const body = JSON.parse(text);
        why = [body.error, body.errors && body.errors.its].filter(Boolean).join(":");
      } catch {
        why = "";
      }
      return { text: null, status: `http_${res.status}${why ? `:${String(why).replace(/[^0-9A-Za-z_:-]/g, "").slice(0, 32)}` : ""}` };
    }
    const d = describeItsPayload(text, Date.now(), ITS_MAX_AGE_MS);
    return { text: d.samples.length > 0 ? text : null, status: d.status };
  } catch (err) {
    return { text: null, status: itsFetchErrorTag(err) };
  }
}

async function fetchKoreaIts(context, sceneId, cfg, env) {
  const apiKey = env.ITS_API_KEY;
  const hasRelay = Boolean(env.RELAY_URL && env.RELAY_SECRET);
  if (!cfg.itsBbox || (!apiKey && !hasRelay)) return { flow: null, status: "off" };
  const rawKey = new Request(`https://livediorama.internal/its-raw-v1/${encodeURIComponent(sceneId)}`, { method: "GET" });
  const staleKey = new Request(`https://livediorama.internal/its-stale-v1/${encodeURIComponent(sceneId)}`, { method: "GET" });
  const put = (key, text, ttl, src) =>
    context.waitUntil(
      caches.default
        .put(
          key,
          new Response(text, {
            headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${ttl}`, [ITS_SRC_HEADER]: src },
          })
        )
        .catch(() => {})
    );
  const done = (text, status) => {
    const samples = describeItsPayload(text, Date.now(), ITS_MAX_AGE_MS).samples;
    return { flow: flowFromKoreanSpeeds(samples, cfg.krFreeFlowKmh, "Korea National ITS (its.go.kr)"), status };
  };
  const steps = [];

  // 1. Edge copy (relay or direct payload). An unusable copy is a parked failure marker.
  let parked = false;
  try {
    const hit = await caches.default.match(rawKey);
    if (hit) {
      const text = await hit.text();
      const d = describeItsPayload(text, Date.now(), ITS_MAX_AGE_MS);
      if (d.samples.length > 0) return done(text, `cache:${hit.headers.get(ITS_SRC_HEADER) || "direct"}`);
      parked = true;
      steps.push("parked");
    }
  } catch {
    parked = false;
  }

  // 2. Relay: the one path whose ITS calls are counted against the monthly allowance
  // (asked even while a failure is parked: relay re-asks cost no ITS call, the relay backs off itself)
  let relayRefused = false;
  if (hasRelay) {
    const relay = await fetchItsViaRelay(env, sceneId);
    steps.push(`relay=${relay.status}`);
    if (relay.text) {
      put(rawKey, relay.text, ITS_RELAY_CACHE_SEC, "relay");
      put(staleKey, relay.text, ITS_STALE_TTL_SEC, "relay");
      return done(relay.text, steps.join(" "));
    }
    relayRefused = itsRelayRefused(relay.status);
  }

  // 3. Direct ITS: only without a relay, or while the relay is unreachable (not over budget)
  if (!parked && !relayRefused) {
    if (apiKey) {
      const direct = await fetchItsDirect(cfg, apiKey);
      steps.push(`direct=${direct.status}`);
      if (direct.text) {
        put(rawKey, direct.text, ITS_RAW_TTL_SEC, "direct");
        put(staleKey, direct.text, ITS_STALE_TTL_SEC, "direct");
        return done(direct.text, steps.join(" "));
      }
    } else {
      steps.push("direct=nokey");
    }
  }

  // 4. Last good payload
  let staleText = null;
  try {
    const st = await caches.default.match(staleKey);
    staleText = st ? await st.text() : null;
  } catch {
    staleText = null;
  }
  const staleOk = staleText ? describeItsPayload(staleText, Date.now(), ITS_MAX_AGE_MS).samples.length > 0 : false;
  steps.push(`stale=${staleOk ? "ok" : staleText ? "expired" : "none"}`);
  if (!parked) {
    // Throttle retries for ITS_RETRY_SEC: park an empty marker in the fresh slot. It is only a marker
    // (step 1 treats it as "parked" and still serves the stale copy below).
    put(rawKey, "{}", ITS_RETRY_SEC, "parked");
  }
  if (staleOk) return done(staleText, steps.join(" "));
  return { flow: null, status: steps.join(" ") };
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

const SEOUL_LAST_LIVE_SEC = 5400; // 90 min: a Seoul feed outage keeps its last live reading this long

/** Last live Seoul payload for a scene (written on every live Seoul answer). */
async function readLastLiveSeoul(context, sceneId, cfg) {
  try {
    const hit = await caches.default.match(
      new Request(`https://livediorama.internal/traffic-seoul-live-v1/${encodeURIComponent(sceneId)}`, { method: "GET" })
    );
    if (!hit) return null;
    const data = await hit.json();
    if (!data || !Number.isFinite(data.currentSpeedKmh)) return null;
    const ageSec = Math.max(0, Math.round((Date.now() - Date.parse(data.recordedAt || 0)) / 1000));
    if (!Number.isFinite(ageSec) || ageSec > SEOUL_LAST_LIVE_SEC) return null;
    return {
      ...data,
      live: false,
      lastLiveAgeSec: ageSec,
      freeFlowSpeedKmh: cfg.krFreeFlowKmh || data.freeFlowSpeedKmh,
      provider: `${data.provider} (last live ${Math.round(ageSec / 60)}m ago)`,
    };
  } catch {
    return null;
  }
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
  const hasIts = Boolean(cfg.itsBbox) && Boolean(env.ITS_API_KEY || (env.RELAY_URL && env.RELAY_SECRET));
  const hasJartic = Boolean(cfg.jartic);
  const variant =
    [useTomTom ? "tt" : "", hasSeoul ? "seoul" : "", hasIts ? "its" : "", hasJartic ? "jartic" : ""]
      .filter(Boolean)
      .join("-") || "free";
  const cacheKeyUrl = `https://livediorama.internal/traffic-v3/${encodeURIComponent(sceneId)}/${variant}`;

  try {
    return await edgeCachedJson(context, cacheKeyUrl, 180, async () => {
      let itsStatus = null;
      let seoulStatus = null;
      const stamp = () => ({
        scene: sceneId,
        recordedAt: new Date().toISOString(),
        ...(itsStatus ? { itsStatus } : {}),
        ...(seoulStatus ? { seoulStatus } : {}),
      });

      if (useTomTom) {
        const tt = await fetchTomTomFlow(cfg, env.TOMTOM_API_KEY);
        if (tt) return { ...stamp(), ...tt };
      }

      if (hasSeoul) {
        const seoul = await fetchSeoulTopis(cfg, env.SEOUL_OPENAPI_KEY);
        seoulStatus = seoul.status;
        if (seoul.flow) {
          const payload = { ...stamp(), seoulStatus, ...seoul.flow };
          context.waitUntil(
            caches.default
              .put(
                new Request(`https://livediorama.internal/traffic-seoul-live-v1/${encodeURIComponent(sceneId)}`, { method: "GET" }),
                new Response(JSON.stringify({ ...seoul.flow, recordedAt: payload.recordedAt }), {
                  headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${SEOUL_LAST_LIVE_SEC}` },
                })
              )
              .catch(() => {})
          );
          return payload;
        }
      }

      if (hasIts) {
        const its = await fetchKoreaIts(context, sceneId, cfg, env);
        itsStatus = its.status;
        if (its.flow) return { ...stamp(), ...its.flow };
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

      // A Seoul scene whose official feed answered but was unusable keeps its last live reading for
      // ITS/SEOUL_LAST_LIVE_SEC instead of dropping to a silent time-of-day simulation.
      if (hasSeoul && seoulStatus && seoulStatus !== "ok") {
        const last = await readLastLiveSeoul(context, sceneId, cfg);
        if (last) return { ...stamp(), ...last };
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

/** Test-only hooks for the pure-ish helpers (no fetch at import time). */
export const __test = { fetchSeoulTopis, readLastLiveSeoul };
