/**
 * Cloudflare Pages Function: /api/buses?scene=<transit_scene_id>
 * Official bus data for the two transit dioramas (viewport-only guarded by _middleware.js):
 *
 * - seoul-express-bus (busFeed "tago-seoul", env DATA_GO_KR_KEY):
 *     live    MOLIT TAGO ExpBusArrInfo arrival predictions (origin -> Seoul Gyeongbu / Honam)
 *     live    Seoul TOPIS city bus arrivals at the Express Bus Terminal median-lane stop (data.go.kr 15000314)
 *     timetable MOLIT TAGO ExpBusInfo daily departure timetable (Seoul -> destination)
 * - shinjuku-busta (busFeed "odpt-shinjuku", keyless):
 *     live    ODPT public odpt:Bus Toei Bus positions on routes terminating at Shinjuku Sta. West Exit
 *     timetable GTFS-JP Kochi Ekimae Kanko highway bus (only open feed with a Busta Shinjuku stop)
 *
 * Every record carries atMs (absolute time of the terminal event), so cached payloads stay correct
 * between refreshes; the client derives eta = atMs - now.
 */
import { edgeCachedJson, getAllowedScene, jsonError } from "./_guard.js";
import {
  SEOUL_CITY_STOP,
  SEOUL_TERMINALS,
  SHINJUKU_POLE_TITLE,
  bustaTimetableRecords,
  buildToeiPatternIndex,
  kstDateKey,
  parseTagoArrivals,
  parseSeoulCityArrivals,
  parseTagoTimetable,
  parseToeiBuses,
  pickNearest,
  seoulBusItems,
  tagoItems,
  tagoResultOk,
} from "./_buses.js";
import { TOEI_SHINJUKU_SNAPSHOT } from "./_toei_shinjuku_snapshot.js";

const TAGO = "https://apis.data.go.kr/1613000";
// Seoul TOPIS serves the data.go.kr key on http only (https connections time out, measured 2026-12-07)
const SEOUL_BUS = "http://ws.bus.go.kr/api/rest";
const ODPT = "https://api-public.odpt.org/api/v4";
const UA = { "User-Agent": "LiveDiorama/1.0 (https://diorama24.live)", Accept: "application/json" };

/*
 * Cache budget (per Cloudflare edge colo; Korean visitors land almost entirely on ICN):
 * - TAGO ExpBusArrInfo dev account: 10,000 calls/day. 12 origin pairs per refresh.
 *   Outer payload TTL 240 s -> 360 refreshes/day x 12 = 4,320 calls/day per colo (two colos still < 10,000).
 * - TAGO ExpBusInfo dev account: 10,000 calls/day. Timetable is fixed per day: inner TTL 6 h, keyed by KST date
 *   -> at most 5 refreshes/day x 12 = 60 calls/day.
 * - Seoul TOPIS arrive/getLowArrInfoByStId dev account: 1,000 calls/day. One call per payload refresh (240 s)
 *   -> 360 calls/day per colo (two colos still < 1,000).
 * - ODPT public API: keyless, 60 calls/min, 3,600/h, 24,000/day per client IP (X-RateLimit-* headers). Workers share
 *   egress IPs with other tenants, so a call can be rate limited even though this site makes few.
 *   odpt:Bus TTL 30 s (upstream dct:valid is ~30 s) -> 2,880 calls/day of ~45 KB.
 *   Pole + route-pattern index TTL 24 h, served stale (last good copy, 7 days) while it refreshes in the
 *   background; on a cold colo the bundled snapshot (_toei_shinjuku_snapshot.js) is used, so the first visitor
 *   only waits for the odpt:Bus call.
 */
const SEOUL_TTL_SEC = 240;
const SEOUL_TIMETABLE_TTL_SEC = 6 * 3600;
const SHINJUKU_TTL_SEC = 30;
const ODPT_INDEX_TTL_SEC = 24 * 3600;
const ODPT_INDEX_BACKUP_TTL_SEC = 7 * 24 * 3600;
const ODPT_INDEX_RETRY_SEC = 120;
const ODPT_LIVE_BACKUP_TTL_SEC = 180;
const DEGRADED_TTL_SEC = 10;
const MAX_BUSES = 24;
const MAX_CITY_BUSES = 8;

async function cacheGetJson(key) {
  const hit = await caches.default.match(new Request(key, { method: "GET" }));
  return hit ? hit.json() : null;
}

function cachePutJson(key, ttlSec, data) {
  return caches.default.put(
    new Request(key, { method: "GET" }),
    new Response(JSON.stringify(data), {
      headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${ttlSec}` },
    })
  );
}

/**
 * Stale-while-revalidate for slow-changing upstream data (route indexes).
 * fresh copy -> use it. Otherwise use the last good copy (or `fallback()` on a cold colo) right away and
 * reload in the background (at most once per retrySec). Only with neither does the request wait for the loader.
 */
async function swrUpstream(context, key, { ttlSec, backupTtlSec, retrySec, loader, fallback }) {
  const fresh = await cacheGetJson(key);
  if (fresh) return { data: fresh, from: "cache" };
  const backupKey = `${key}/last-good`;
  const attemptKey = `${key}/attempt`;
  const store = (data) => Promise.all([cachePutJson(key, ttlSec, data), cachePutJson(backupKey, backupTtlSec, data)]);
  const backup = await cacheGetJson(backupKey);
  const stale = backup ?? (fallback ? fallback() : null);
  if (stale) {
    if (!(await cacheGetJson(attemptKey))) {
      context.waitUntil(
        cachePutJson(attemptKey, retrySec, { at: Date.now() })
          .then(() => loader())
          .then(store)
          .catch(() => null)
      );
    }
    return { data: stale, from: backup ? "last-good" : "snapshot" };
  }
  const data = await loader();
  context.waitUntil(store(data));
  return { data, from: "upstream" };
}

async function cachedUpstream(context, key, ttlSec, loader) {
  const cache = caches.default;
  const req = new Request(key, { method: "GET" });
  const hit = await cache.match(req);
  if (hit) return hit.json();
  const data = await loader();
  context.waitUntil(
    cache.put(
      req,
      new Response(JSON.stringify(data), {
        headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${ttlSec}` },
      })
    )
  );
  return data;
}

async function tagoGet(path, params, apiKey) {
  const qs = new URLSearchParams({ _type: "json", pageNo: "1", numOfRows: "300", ...params });
  // serviceKey must be URL-encoded exactly once (data.go.kr "Encoding" form)
  const url = `${TAGO}/${path}?serviceKey=${encodeURIComponent(apiKey)}&${qs.toString()}`;
  const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`tago_${res.status}`);
  const json = await res.json();
  if (!tagoResultOk(json)) throw new Error("tago_result");
  return tagoItems(json);
}

async function seoulCityArrivals(context, apiKey, nowMs) {
  const items = await cachedUpstream(
    context,
    `https://livediorama.internal/seoul-city-arr-v1/${SEOUL_CITY_STOP.stId}`,
    SEOUL_TTL_SEC,
    async () => {
      const url = `${SEOUL_BUS}/arrive/getLowArrInfoByStId?serviceKey=${encodeURIComponent(apiKey)}&stId=${SEOUL_CITY_STOP.stId}&resultType=json`;
      const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(6000) });
      if (!res.ok) throw new Error(`topis_${res.status}`);
      const list = seoulBusItems(await res.json());
      if (!list) throw new Error("topis_result");
      // keep only what parseSeoulCityArrivals reads (the raw item has ~90 fields)
      return list.map((r) => ({
        rtNm: r.rtNm,
        busRouteId: r.busRouteId,
        mkTm: r.mkTm,
        traTime1: r.traTime1,
        traTime2: r.traTime2,
        arrmsg1: r.arrmsg1,
        arrmsg2: r.arrmsg2,
        vehId1: r.vehId1,
        vehId2: r.vehId2,
        stationNm1: r.stationNm1,
        stationNm2: r.stationNm2,
      }));
    }
  );
  return pickNearest(parseSeoulCityArrivals(items, nowMs), nowMs, MAX_CITY_BUSES);
}

async function loadSeoul(context, nowMs) {
  const apiKey = context.env?.DATA_GO_KR_KEY;
  if (!apiKey) return { provider: "MOLIT TAGO (key missing)", sources: [], buses: [] };
  const dateKey = kstDateKey(nowMs);

  const jobs = [];
  for (const term of SEOUL_TERMINALS) {
    for (const peer of term.peers) {
      jobs.push(
        tagoGet("ExpBusArrInfo/GetExpBusArrPrdtInfo", { depTmnCd: peer.code, arrTmnCd: term.arrCode }, apiKey)
          .then((items) => parseTagoArrivals(items, nowMs, term, peer))
          .catch(() => null)
      );
      jobs.push(
        cachedUpstream(
          context,
          `https://livediorama.internal/tago-timetable-v1/${term.depId}/${peer.code}/${dateKey}`,
          SEOUL_TIMETABLE_TTL_SEC,
          () =>
            tagoGet(
              "ExpBusInfo/GetStrtpntAlocFndExpbusInfo",
              { depTerminalId: term.depId, arrTerminalId: `NAEK${peer.code}`, depPlandTime: dateKey },
              apiKey
            ).then((items) =>
              items.map((r) => ({
                routeId: r.routeId,
                depPlandTime: r.depPlandTime,
                arrPlaceNm: r.arrPlaceNm,
                gradeNm: r.gradeNm,
              }))
            )
        )
          .then((items) => parseTagoTimetable(items, nowMs, term, peer))
          .catch(() => null)
      );
    }
  }
  let cityOk = true;
  const cityJob = seoulCityArrivals(context, apiKey, nowMs).catch(() => {
    cityOk = false;
    return [];
  });
  const [results, city] = await Promise.all([Promise.all(jobs), cityJob]);
  const ok = results.filter(Boolean);
  if (ok.length === 0 && city.length === 0) throw new Error("tago_all_failed");
  // Coaches and city buses are capped separately so frequent city buses never crowd out the coaches.
  const coaches = pickNearest(ok.flat(), nowMs, MAX_BUSES);
  const buses = [...coaches, ...city].sort((a, b) => a.atMs - b.atMs);
  const live = coaches.filter((b) => b.source === "live").length;
  return {
    provider: city.length > 0 ? "MOLIT TAGO + Seoul TOPIS (data.go.kr)" : "MOLIT TAGO (data.go.kr)",
    sources: [
      { id: "tago-arrivals", kind: "live", label: "TAGO express bus arrival predictions", count: live },
      { id: "tago-timetable", kind: "timetable", label: "TAGO express bus timetable", count: coaches.length - live },
      {
        id: "topis-city-arrivals",
        kind: "live",
        label: `Seoul TOPIS city bus arrivals, stop ${SEOUL_CITY_STOP.arsId} (low-floor bus feed)`,
        count: city.length,
        ok: cityOk,
      },
    ],
    buses,
  };
}

async function odptGet(path) {
  let res = await fetch(`${ODPT}/${path}`, { headers: UA, signal: AbortSignal.timeout(8000) });
  if (res.status === 429 || res.status >= 500) {
    // per-IP rate limit or upstream hiccup: one retry (a new subrequest may leave from another egress IP)
    await new Promise((r) => setTimeout(r, 700));
    res = await fetch(`${ODPT}/${path}`, { headers: UA, signal: AbortSignal.timeout(8000) });
  }
  if (!res.ok) throw new Error(`odpt_${res.status}`);
  const list = await res.json();
  if (!Array.isArray(list)) throw new Error("odpt_shape");
  return list;
}

function errCode(e) {
  const m = String(e?.name === "TimeoutError" ? "odpt_timeout" : e?.message || "error");
  return m.slice(0, 40);
}

function snapshotIndex(box) {
  const snap = TOEI_SHINJUKU_SNAPSHOT;
  return { routes: snap.routes, patterns: buildToeiPatternIndex(snap.poles, snap.patterns, box) };
}

async function loadShinjuku(context, cfg, nowMs) {
  const box = cfg.busBox;
  let toei = [];
  let toeiOk = false;
  let stale = false;
  let error;
  let indexFrom = "";
  const liveBackupKey = "https://livediorama.internal/odpt-shinjuku-live-v1/last-good";
  try {
    const index = await swrUpstream(context, "https://livediorama.internal/odpt-shinjuku-index-v2", {
      ttlSec: ODPT_INDEX_TTL_SEC,
      backupTtlSec: ODPT_INDEX_BACKUP_TTL_SEC,
      retrySec: ODPT_INDEX_RETRY_SEC,
      fallback: () => snapshotIndex(box),
      loader: async () => {
        const poles = await odptGet(`odpt:BusstopPole?dc:title=${encodeURIComponent(SHINJUKU_POLE_TITLE)}`);
        const routes = [
          ...new Set(
            poles.flatMap((p) =>
              (p["odpt:busroutePattern"] || []).map(
                (pid) => `odpt.Busroute:${String(pid).split(":")[1].split(".").slice(0, 2).join(".")}`
              )
            )
          ),
        ].sort();
        const patterns = routes.length ? await odptGet(`odpt:BusroutePattern?odpt:busroute=${routes.join(",")}`) : [];
        const built = { routes, patterns: buildToeiPatternIndex(poles, patterns, box) };
        if (Object.keys(built.patterns).length === 0) throw new Error("odpt_index_empty");
        return built;
      },
    });
    indexFrom = index.from;
    const { routes, patterns } = index.data;
    if (routes.length > 0) {
      const live = await odptGet(`odpt:Bus?odpt:busroute=${routes.join(",")}`);
      toei = parseToeiBuses(live, patterns, nowMs);
      toeiOk = true;
      context.waitUntil(cachePutJson(liveBackupKey, ODPT_LIVE_BACKUP_TTL_SEC, { atMs: nowMs, records: toei }));
    }
  } catch (e) {
    error = errCode(e);
    // Last good live positions from this colo (<= 3 min old). Records carry absolute atMs, so they age honestly.
    const backup = await cacheGetJson(liveBackupKey).catch(() => null);
    if (backup && Array.isArray(backup.records) && nowMs - Number(backup.atMs) <= ODPT_LIVE_BACKUP_TTL_SEC * 1000) {
      toei = backup.records;
      stale = true;
    }
  }
  const highway = bustaTimetableRecords(nowMs);
  const buses = pickNearest([...toei, ...highway], nowMs, MAX_BUSES);
  if (!toeiOk && !stale && buses.length === 0) throw new Error(error || "odpt_failed");
  const liveSource = {
    id: "odpt-toei",
    kind: "live",
    label: "ODPT Toei Bus live positions",
    count: buses.filter((b) => b.source === "live").length,
    ok: toeiOk,
  };
  if (stale) liveSource.stale = true;
  if (error) liveSource.error = error;
  if (indexFrom && indexFrom !== "cache") liveSource.index = indexFrom;
  return {
    provider: "ODPT Toei Bus (live) + GTFS-JP",
    degraded: !toeiOk,
    sources: [
      liveSource,
      { id: "gtfs-jp-kochi", kind: "timetable", label: "GTFS-JP Kochi Ekimae Kanko (CC BY 4.0)", count: buses.filter((b) => b.source === "timetable").length },
    ],
    buses,
  };
}

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const sceneId = url.searchParams.get("scene") || "";
  const cfg = getAllowedScene(sceneId);
  if (!cfg || !cfg.busFeed) return jsonError(400, "bus_feed_unavailable");

  const baseTtl = cfg.busFeed === "tago-seoul" ? SEOUL_TTL_SEC : SHINJUKU_TTL_SEC;
  // A degraded payload (live feed down, last good copy or timetable only) is cached briefly so recovery shows fast.
  const ttl = (data) => (data && data.degraded ? DEGRADED_TTL_SEC : baseTtl);
  const cacheKeyUrl = `https://livediorama.internal/buses-v1/${encodeURIComponent(sceneId)}`;
  try {
    return await edgeCachedJson(context, cacheKeyUrl, ttl, async () => {
      const nowMs = Date.now();
      const result =
        cfg.busFeed === "tago-seoul" ? await loadSeoul(context, nowMs) : await loadShinjuku(context, cfg, nowMs);
      return {
        scene: sceneId,
        recordedAt: new Date(nowMs).toISOString(),
        provider: result.provider,
        sources: result.sources,
        buses: result.buses,
        ...(result.degraded ? { degraded: true } : {}),
      };
    });
  } catch {
    return jsonError(502, "upstream_unavailable");
  }
}
