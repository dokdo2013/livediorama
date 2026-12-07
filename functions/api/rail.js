/**
 * Cloudflare Pages Function: /api/rail?scene=<rail_scene_id>
 * Live keyless official public rail telemetry (edge-coalesced 25s TTL, viewport-only guarded):
 * - zurich-hb: Swiss Transport Open Data (SBB live stationboard, platforms, delays)
 * - london-st-pancras: Realtime Trains (National Rail main line at St Pancras International, STP)
 *   + Transport for London (TfL Unified API, keyed, King's Cross St Pancras Underground arrivals).
 *   Partial results with sourcesErr instead of 502 when one source fails.
 * - new-york-gct: Official MTA GTFS-RT binary protobuf (Subway 4/5/6/7 + Metro-North Grand Central)
 */
import { edgeCachedJson, getAllowedScene, jsonError } from "./_guard.js";
import { iterateFields, readStr } from "./_gtfsrt.js";
import {
  mergeStPancras,
  parseRttLocationLineUp,
  parseTflArrivals,
  sourceErrorReason,
} from "./_uk_rail.js";

function parseMtaGtfsRt(bytes, stopPrefixes, routeMap, providerTag) {
  const nowSec = Math.floor(Date.now() / 1000);
  const trains = [];
  iterateFields(bytes, 0, bytes.length, (field, wire, _v, s, e) => {
    if (field !== 2 || wire !== 2) return; // FeedMessage.entity
    let entityId = "";
    iterateFields(bytes, s, e, (ef, ew, _ev, es, ee) => {
      if (ef === 1 && ew === 2) entityId = readStr(bytes, es, ee);
      if (ef !== 3 || ew !== 2) return; // FeedEntity.trip_update
      let routeId = "";
      let tripId = "";
      let bestEtaSec = null;
      let matchedStop = "";
      iterateFields(bytes, es, ee, (tf, tw, _tv, ts, te) => {
        if (tf === 1 && tw === 2) {
          // TripDescriptor
          iterateFields(bytes, ts, te, (df, dw, _dv, ds, de) => {
            if (df === 1 && dw === 2) tripId = readStr(bytes, ds, de);
            if (df === 5 && dw === 2) routeId = readStr(bytes, ds, de);
          });
        } else if (tf === 2 && tw === 2) {
          // StopTimeUpdate
          let stopId = "";
          let arrTime = 0;
          let depTime = 0;
          iterateFields(bytes, ts, te, (sf, sw, _sv, ss, se) => {
            if (sf === 4 && sw === 2) stopId = readStr(bytes, ss, se);
            if (sf === 2 && sw === 2) {
              iterateFields(bytes, ss, se, (ef2, ew2, ev2) => {
                if (ef2 === 2 && ew2 === 0) arrTime = ev2;
              });
            }
            if (sf === 3 && sw === 2) {
              iterateFields(bytes, ss, se, (ef2, ew2, ev2) => {
                if (ef2 === 2 && ew2 === 0) depTime = ev2;
              });
            }
          });
          if (stopId && stopPrefixes.some((px) => stopId === px || stopId.startsWith(px))) {
            const tsSec = arrTime || depTime;
            const eta = tsSec ? tsSec - nowSec : null;
            if (eta != null && eta >= -60 && eta <= 1800) {
              if (bestEtaSec == null || eta < bestEtaSec) {
                bestEtaSec = eta;
                matchedStop = stopId;
              }
            }
          }
        }
      });
      if (bestEtaSec != null && (routeId || tripId)) {
        const lineLabel = routeMap[routeId] || routeId || providerTag;
        const dir = matchedStop.endsWith("N")
          ? "Northbound"
          : matchedStop.endsWith("S")
            ? "Southbound"
            : "Grand Central";
        trains.push({
          id: `${providerTag}-${entityId || tripId}`.slice(0, 40),
          lineCode: routeId === "7" || routeId === "7X" ? "Line 7" : routeMap[routeId] ? "MNR Upper" : "Lexington 456",
          name: `${lineLabel} #${(tripId.split("_").pop() || entityId).slice(0, 8)}`,
          destination: dir,
          platform: matchedStop === "1" ? "Grand Central" : `Track ${matchedStop}`,
          etaSec: Math.max(0, Math.round(bestEtaSec)),
          delayMin: 0,
          source: "gtfs_rt",
        });
      }
    });
  });
  trains.sort((a, b) => a.etaSec - b.etaSec);
  return trains.slice(0, 10);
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
      name: `${row.operator || "SBB"} ${cat}${num ? ` ${num}` : ""} (${to})`.trim(),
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
//   1000/day, 10000/week. Line-up is cached RTT_TTL_SEC = 150 s => 24 calls/hour, plus one
//   access-token exchange per ~20 min token life (~3/hour) => ~27/hour, ~648/day, ~4.5k/week.
//   Failures are negatively cached RTT_ERR_TTL_SEC = 60 s so a 429 never turns into a retry storm.
// ---------------------------------------------------------------------------
const RTT_TTL_SEC = 150;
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

async function fetchStPancrasRtt(context) {
  const refreshToken = context.env?.RTT_API_TOKEN;
  if (!refreshToken) throw new Error("rtt_key_missing");
  const key = "https://livediorama.internal/rtt-stp-lineup-v1";
  const cached = await cacheGetJson(key);
  if (cached && Array.isArray(cached.trains)) return cached.trains;
  if (cached && cached.err) throw new Error(cached.err);
  try {
    const token = await rttAccessToken(context, refreshToken);
    const from = new Date(Date.now() - 10 * 60_000).toISOString().replace(/\.\d{3}Z$/, "Z");
    const res = await fetch(
      `${RTT_BASE}/gb-nr/location?code=STP&timeFrom=${encodeURIComponent(from)}&timeWindow=70`,
      {
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json", "User-Agent": "LiveDiorama/1.0 (https://diorama24.live)" },
        signal: AbortSignal.timeout(5500),
      }
    );
    if (res.status === 401) rttAccessMemo = null;
    let trains = [];
    if (res.status === 204) trains = [];
    else if (!res.ok) throw new Error(`rtt_${res.status}`);
    else trains = parseRttLocationLineUp(await res.json(), Date.now());
    cachePutJson(context, key, { trains }, RTT_TTL_SEC);
    return trains;
  } catch (err) {
    const reason = sourceErrorReason("rtt", err);
    cachePutJson(context, key, { err: reason }, RTT_ERR_TTL_SEC);
    throw new Error(reason);
  }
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
  const [rtt, tfl] = await Promise.allSettled([fetchStPancrasRtt(context), fetchStPancrasTfl(context)]);
  const rail = rtt.status === "fulfilled" ? rtt.value : [];
  const tube = tfl.status === "fulfilled" ? tfl.value : [];
  const sourcesErr = [];
  if (rtt.status === "rejected") sourcesErr.push({ source: "rtt", error: sourceErrorReason("rtt", rtt.reason) });
  if (tfl.status === "rejected") sourcesErr.push({ source: "tfl", error: sourceErrorReason("tfl", tfl.reason) });
  const names = [];
  if (rtt.status === "fulfilled") names.push("Realtime Trains (realtimetrains.co.uk, Network Rail)");
  if (tfl.status === "fulfilled") names.push("TfL Unified API");
  return {
    provider: names.length ? `${names.join(" + ")} Live` : "St Pancras live sources unavailable",
    trains: mergeStPancras(rail, tube),
    sources: { rtt: rail.length, tfl: tube.length },
    sourcesErr,
  };
}

async function fetchNycMta() {
  const [subRes, mnrRes] = await Promise.allSettled([
    fetch("https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs", {
      headers: { "User-Agent": "LiveDiorama/1.0 (https://diorama24.live)" },
      signal: AbortSignal.timeout(5000),
    }),
    fetch("https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/mnr%2Fgtfs-mnr", {
      headers: { "User-Agent": "LiveDiorama/1.0 (https://diorama24.live)" },
      signal: AbortSignal.timeout(5000),
    }),
  ]);

  const trains = [];
  if (subRes.status === "fulfilled" && subRes.value.ok) {
    const buf = new Uint8Array(await subRes.value.arrayBuffer());
    trains.push(
      ...parseMtaGtfsRt(
        buf,
        ["631", "723"], // Grand Central 4/5/6 (631) and 7 (723)
        {},
        "MTA"
      )
    );
  }
  if (mnrRes.status === "fulfilled" && mnrRes.value.ok) {
    const buf = new Uint8Array(await mnrRes.value.arrayBuffer());
    trains.push(
      ...parseMtaGtfsRt(
        buf,
        ["1"], // Grand Central Terminal Metro-North stop_id = "1"
        { "1": "MNR Hudson", "2": "MNR Harlem", "3": "MNR New Haven" },
        "MNR"
      )
    );
  }
  trains.sort((a, b) => a.etaSec - b.etaSec);
  return {
    provider: "MTA Official GTFS-RT (Subway & Metro-North)",
    trains: trains.slice(0, 10),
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

async function fetchTokyoOdpt(apiKey) {
  if (!apiKey) return { provider: "ODPT Tokyo (key pending)", trains: [] };
  const url = `https://api.odpt.org/api/v4/odpt:Train?odpt:operator=odpt.Operator:TokyoMetro&acl:consumerKey=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`odpt_${res.status}`);
  const list = await res.json();
  if (!Array.isArray(list)) return { provider: "ODPT Tokyo Metro", trains: [] };
  const marunouchi = list.filter((t) => /Marunouchi/i.test(String(t["odpt:railway"] || "")));
  const picked = (marunouchi.length > 0 ? marunouchi : list).slice(0, 10);
  const trains = picked.map((t, i) => {
    const num = String(t["odpt:trainNumber"] || i + 1);
    const destRaw = Array.isArray(t["odpt:destinationStation"])
      ? String(t["odpt:destinationStation"][0] || "")
      : "";
    const dest = destRaw.split(".").pop() || "Tokyo";
    const lineRaw = String(t["odpt:railway"] || "Marunouchi").split(".").pop() || "Marunouchi";
    return {
      id: `odpt-${num}`,
      lineCode: lineRaw,
      name: `Tokyo Metro ${lineRaw} #${num} (${dest})`,
      destination: dest,
      platform: String(t["odpt:fromStation"] || "Tokyo").split(".").pop() || "Tokyo",
      etaSec: 45 + (i % 5) * 35,
      delayMin: Math.round(Number(t["odpt:delay"] || 0) / 60),
      source: "gtfs_rt",
    };
  });
  return { provider: "ODPT Tokyo Open Data (Live)", trains };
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
    const railTtl = cfg.railFeed === "seoul-metro" ? 120 : 25;
    return await edgeCachedJson(context, cacheKeyUrl, railTtl, async () => {
      let result;
      if (cfg.railFeed === "sbb-zurich") result = await fetchZurichSbb();
      else if (cfg.railFeed === "tfl-stpancras") result = await fetchLondonStPancras(context);
      else if (cfg.railFeed === "mta-gct") result = await fetchNycMta();
      else if (cfg.railFeed === "seoul-metro") result = await fetchSeoulMetro(context.env?.SEOUL_API_KEY);
      else if (cfg.railFeed === "tokyo-odpt") result = await fetchTokyoOdpt(context.env?.ODPT_API_KEY);
      else result = { provider: "none", trains: [] };

      return {
        scene: sceneId,
        recordedAt: new Date().toISOString(),
        provider: result.provider,
        trains: result.trains,
        ...(result.sources ? { sources: result.sources } : {}),
        ...(result.sourcesErr ? { sourcesErr: result.sourcesErr } : {}),
      };
    });
  } catch {
    return jsonError(502, "upstream_unavailable");
  }
}
