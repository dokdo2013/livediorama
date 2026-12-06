/**
 * Cloudflare Pages Function: /api/weather?scene=<scene_id>
 * Viewport-only, allowlisted real-time weather + marine sea-state fusion (5m internal edge cache):
 * 1. NOAA Aviation Weather METAR (airport standard observations)
 * 2. Open-Meteo 15-min Hyperlocal Weather (exact hub lat/lon temp, precip, snowfall, cloud cover, WMO wx)
 * 3. Open-Meteo Live Marine API (maritime hubs only: live wave height, wave period, sea surface temp)
 */
import { edgeCachedJson, getAllowedScene, getAllowedWeatherStation, jsonError } from "./_guard.js";

const KMH_TO_KT = 0.539957;

function wmoToMetarWx(code, snowfallCm, rainMm) {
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

async function fetchMetar(station) {
  const res = await fetch(`https://aviationweather.gov/api/data/metar?ids=${station}&format=json`, {
    headers: { "User-Agent": "LiveDiorama/1.0 (https://diorama24.live)", Accept: "application/json" },
    signal: AbortSignal.timeout(4500),
  });
  if (!res.ok) return null;
  const data = await res.json();
  return Array.isArray(data) && data[0] ? data[0] : null;
}

async function fetchOpenMeteo(lat, lon) {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}` +
    `&current=temperature_2m,precipitation,rain,snowfall,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m`;
  const res = await fetch(url, {
    headers: { "User-Agent": "LiveDiorama/1.0 (https://diorama24.live)", Accept: "application/json" },
    signal: AbortSignal.timeout(4000),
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
    signal: AbortSignal.timeout(4000),
  });
  if (!res.ok) return null;
  const json = await res.json();
  return json?.current || null;
}

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const sceneId = url.searchParams.get("scene");
  const cfg = sceneId ? getAllowedScene(sceneId) : null;
  const station = cfg ? cfg.weather : getAllowedWeatherStation(url.searchParams.get("station"));
  if (!station) {
    return jsonError(400, "invalid_station");
  }

  const cacheKeyUrl = `https://livediorama.internal/weather-v3/${encodeURIComponent(sceneId || station)}`;
  try {
    return await edgeCachedJson(context, cacheKeyUrl, 300, async () => {
      const tasks = [
        fetchMetar(station),
        cfg ? fetchOpenMeteo(cfg.lat, cfg.lon) : Promise.resolve(null),
        cfg && cfg.domain === "maritime"
          ? fetchOpenMeteoMarine(cfg.lat, cfg.lon)
          : Promise.resolve(null),
      ];
      const [metarRes, omRes, marineRes] = await Promise.allSettled(tasks);
      const m = metarRes.status === "fulfilled" ? metarRes.value : null;
      const om = omRes.status === "fulfilled" ? omRes.value : null;
      const mar = marineRes.status === "fulfilled" ? marineRes.value : null;

      const sources = [];
      if (m) sources.push("metar");
      if (om) sources.push("open-meteo");
      if (mar) sources.push("open-meteo-marine");

      const omWx = om
        ? wmoToMetarWx(
            Number(om.weather_code ?? 0),
            Number(om.snowfall ?? 0),
            Number(om.rain ?? om.precipitation ?? 0)
          )
        : "";
      const metarWx = String(m?.wxString || "").trim();
      const combinedWx = metarWx || omWx;

      const tempC =
        typeof m?.temp === "number"
          ? m.temp
          : typeof om?.temperature_2m === "number"
            ? Number(om.temperature_2m.toFixed(1))
            : null;
      const windKt =
        typeof m?.wspd === "number"
          ? m.wspd
          : typeof om?.wind_speed_10m === "number"
            ? Math.round(om.wind_speed_10m * KMH_TO_KT)
            : null;
      const windDir =
        typeof m?.wdir === "number"
          ? m.wdir
          : typeof om?.wind_direction_10m === "number"
            ? Math.round(om.wind_direction_10m)
            : null;

      if (tempC == null && windKt == null && !combinedWx) {
        return { station, error: "no_data" };
      }

      return {
        station: m?.icaoId || station,
        tempC,
        windDir,
        windKt,
        visib: m?.visib ?? null,
        wx: combinedWx,
        raw: m?.rawOb || (om ? `OPEN-METEO WMO ${om.weather_code ?? 0}` : ""),
        obsTime: m?.reportTime || om?.time || null,
        cloudCover: typeof om?.cloud_cover === "number" ? Math.round(om.cloud_cover) : null,
        precipMm: typeof om?.precipitation === "number" ? Number(om.precipitation.toFixed(2)) : null,
        snowCm: typeof om?.snowfall === "number" ? Number(om.snowfall.toFixed(2)) : null,
        waveHeightM: typeof mar?.wave_height === "number" ? Number(mar.wave_height.toFixed(2)) : null,
        wavePeriodS: typeof mar?.wave_period === "number" ? Number(mar.wave_period.toFixed(1)) : null,
        seaTempC:
          typeof mar?.sea_surface_temperature === "number"
            ? Number(mar.sea_surface_temperature.toFixed(1))
            : null,
        sources,
      };
    });
  } catch {
    return jsonError(502, "upstream_unavailable");
  }
}
