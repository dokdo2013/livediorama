/**
 * Cloudflare Pages Function: /api/weather?scene=<scene_id>
 * Viewport-only, allowlisted real-time weather + marine sea-state fusion (5m internal edge cache):
 * 1. NOAA Aviation Weather METAR (airport standard observations), fetched for ALL
 *    allowlisted stations in one batch request with a 5 min fresh + 2 h backup
 *    edge cache (see _metar.js) so a sporadic upstream 502/timeout no longer
 *    drops METAR for individual hubs.
 * 2. Open-Meteo 15-min Hyperlocal Weather (exact hub lat/lon temp, precip, snowfall, cloud cover, WMO wx)
 * 3. Open-Meteo Live Marine API (maritime hubs only: live wave height, wave period, sea surface temp)
 *
 * Payload carries metarStatus: ok | stale (> 3 h) | not_issued | unavailable.
 */
import { edgeCachedJson, getAllowedScene, getAllowedWeatherStation, jsonError } from "./_guard.js";
import { buildWeatherPayload, fetchSingleMetar, getMetarBundle, metarStatus } from "./_metar.js";

async function fetchOpenMeteo(lat, lon) {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}` +
    `&current=temperature_2m,precipitation,rain,snowfall,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m`;
  const res = await fetch(url, {
    headers: { "User-Agent": "LiveDiorama/1.0 (https://diorama24.live)", Accept: "application/json" },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) return null;
  const json = await res.json();
  return json?.current || null;
}

async function fetchOpenMeteoMarine(lat, lon) {
  const url =
    `https://marine-api.open-meteo.com/v1/marine?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}` +
    `&current=wave_height,wave_direction,wave_period,sea_surface_temperature`;
  const res = await fetch(url, {
    headers: { "User-Agent": "LiveDiorama/1.0 (https://diorama24.live)", Accept: "application/json" },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) return null;
  const json = await res.json();
  return json?.current || null;
}

async function loadMetar(context, station) {
  const bundle = await getMetarBundle(context);
  let rec = bundle.stations?.[station] || null;
  let answered = bundle.upstreamAnswered && Array.isArray(bundle.answered);
  const feed = { source: bundle.source, answered: Array.isArray(bundle.answered) ? bundle.answered.length : 0, ...(bundle.error ? { error: bundle.error } : {}) };
  if (!rec || metarStatus(rec) === "stale") {
    // Station missing from the batch (or batch failed with no backup): one direct try.
    const single = await fetchSingleMetar(station);
    feed.single = single.rec ? "ok" : single.answered ? "not_issued" : "failed";
    if (single.rec || !rec) {
      rec = single.rec || rec;
      answered = single.answered;
    }
  }
  return { rec, answered, feed };
}

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const sceneId = url.searchParams.get("scene");
  const cfg = sceneId ? getAllowedScene(sceneId) : null;
  const station = cfg ? cfg.weather : getAllowedWeatherStation(url.searchParams.get("station"));
  if (!station) {
    return jsonError(400, "invalid_station");
  }

  const cacheKeyUrl = `https://livediorama.internal/weather-v5/${encodeURIComponent(sceneId || station)}`;
  // Healthy payloads cache 5 min; payloads missing METAR retry after 1 min.
  const ttl = (data) => (data && (data.metarStatus === "unavailable" || data.error) ? 60 : 300);
  try {
    return await edgeCachedJson(context, cacheKeyUrl, ttl, async () => {
      const [metarRes, omRes, marineRes] = await Promise.allSettled([
        loadMetar(context, station),
        cfg ? fetchOpenMeteo(cfg.lat, cfg.lon) : Promise.resolve(null),
        cfg && cfg.domain === "maritime"
          ? fetchOpenMeteoMarine(cfg.marinePoint ? cfg.marinePoint.lat : cfg.lat, cfg.marinePoint ? cfg.marinePoint.lon : cfg.lon)
          : Promise.resolve(null),
      ]);
      const metar = metarRes.status === "fulfilled" ? metarRes.value : { rec: null, answered: false };
      const om = omRes.status === "fulfilled" ? omRes.value : null;
      const marine = marineRes.status === "fulfilled" ? marineRes.value : null;
      const nowMs = Date.now();
      const status = metarStatus(metar.rec, { nowMs, upstreamAnswered: metar.answered });
      const payload = buildWeatherPayload({ station, metar: metar.rec, om, marine, status, nowMs });
      // Why METAR is (not) fresh, without key or URL: bundle source, stations answered, single-station retry.
      const withMarine = marine && cfg && cfg.marinePoint ? { ...payload, marineAt: cfg.marinePoint.name } : payload;
      return metar.feed ? { ...withMarine, metarFeed: metar.feed } : withMarine;
    });
  } catch {
    return jsonError(502, "upstream_unavailable");
  }
}
