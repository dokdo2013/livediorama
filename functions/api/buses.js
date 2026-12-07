/**
 * Cloudflare Pages Function: /api/buses?scene=<transit_scene_id>
 * Official bus data for the two transit dioramas (viewport-only guarded by _middleware.js):
 *
 * - seoul-express-bus (busFeed "tago-seoul", env DATA_GO_KR_KEY):
 *     live    MOLIT TAGO ExpBusArrInfo arrival predictions (origin -> Seoul Gyeongbu / Honam)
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
  SEOUL_TERMINALS,
  SHINJUKU_POLE_TITLE,
  bustaTimetableRecords,
  buildToeiPatternIndex,
  kstDateKey,
  parseTagoArrivals,
  parseTagoTimetable,
  parseToeiBuses,
  pickNearest,
  tagoItems,
  tagoResultOk,
} from "./_buses.js";

const TAGO = "https://apis.data.go.kr/1613000";
const ODPT = "https://api-public.odpt.org/api/v4";
const UA = { "User-Agent": "LiveDiorama/1.0 (https://diorama24.live)", Accept: "application/json" };

/*
 * Cache budget (per Cloudflare edge colo; Korean visitors land almost entirely on ICN):
 * - TAGO ExpBusArrInfo dev account: 10,000 calls/day. 12 origin pairs per refresh.
 *   Outer payload TTL 240 s -> 360 refreshes/day x 12 = 4,320 calls/day per colo (two colos still < 10,000).
 * - TAGO ExpBusInfo dev account: 10,000 calls/day. Timetable is fixed per day: inner TTL 6 h, keyed by KST date
 *   -> at most 5 refreshes/day x 12 = 60 calls/day.
 * - ODPT public API: keyless, no published quota. odpt:Bus TTL 30 s (upstream dct:valid is ~30 s)
 *   -> 2,880 calls/day of ~45 KB. Pole + route-pattern index TTL 24 h -> 2 calls/day.
 */
const SEOUL_TTL_SEC = 240;
const SEOUL_TIMETABLE_TTL_SEC = 6 * 3600;
const SHINJUKU_TTL_SEC = 30;
const ODPT_INDEX_TTL_SEC = 24 * 3600;
const MAX_BUSES = 24;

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
  const results = await Promise.all(jobs);
  const ok = results.filter(Boolean);
  if (ok.length === 0) throw new Error("tago_all_failed");
  const all = ok.flat();
  const buses = pickNearest(all, nowMs, MAX_BUSES);
  const live = buses.filter((b) => b.source === "live").length;
  return {
    provider: "MOLIT TAGO (data.go.kr)",
    sources: [
      { id: "tago-arrivals", kind: "live", label: "TAGO express bus arrival predictions", count: live },
      { id: "tago-timetable", kind: "timetable", label: "TAGO express bus timetable", count: buses.length - live },
    ],
    buses,
  };
}

async function odptGet(path) {
  const res = await fetch(`${ODPT}/${path}`, { headers: UA, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`odpt_${res.status}`);
  const list = await res.json();
  if (!Array.isArray(list)) throw new Error("odpt_shape");
  return list;
}

async function loadShinjuku(context, cfg, nowMs) {
  const box = cfg.busBox;
  let toei = [];
  let toeiOk = false;
  try {
    const index = await cachedUpstream(
      context,
      "https://livediorama.internal/odpt-shinjuku-index-v1",
      ODPT_INDEX_TTL_SEC,
      async () => {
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
        return { routes, patterns: buildToeiPatternIndex(poles, patterns, box) };
      }
    );
    if (index.routes.length > 0) {
      const live = await odptGet(`odpt:Bus?odpt:busroute=${index.routes.join(",")}`);
      toei = parseToeiBuses(live, index.patterns, nowMs);
      toeiOk = true;
    }
  } catch {
    toeiOk = false;
  }
  const highway = bustaTimetableRecords(nowMs);
  const buses = pickNearest([...toei, ...highway], nowMs, MAX_BUSES);
  if (!toeiOk && buses.length === 0) throw new Error("odpt_failed");
  return {
    provider: "ODPT Toei Bus (live) + GTFS-JP",
    sources: [
      { id: "odpt-toei", kind: "live", label: "ODPT Toei Bus live positions", count: buses.filter((b) => b.source === "live").length, ok: toeiOk },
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

  const ttl = cfg.busFeed === "tago-seoul" ? SEOUL_TTL_SEC : SHINJUKU_TTL_SEC;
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
      };
    });
  } catch {
    return jsonError(502, "upstream_unavailable");
  }
}
