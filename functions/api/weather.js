/**
 * Cloudflare Pages Function: /api/weather?scene=<scene_id>
 * Viewport-only, allowlisted METAR proxy (5m internal edge cache).
 */
import { edgeCachedJson, getAllowedScene, getAllowedWeatherStation, jsonError } from "./_guard.js";

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const sceneId = url.searchParams.get("scene");
  const cfg = sceneId ? getAllowedScene(sceneId) : null;
  const station = cfg ? cfg.weather : getAllowedWeatherStation(url.searchParams.get("station"));
  if (!station) {
    return jsonError(400, "invalid_station");
  }

  const cacheKeyUrl = `https://livediorama.internal/metar-v2/${station}`;
  try {
    return await edgeCachedJson(context, cacheKeyUrl, 300, async () => {
      const upstream = await fetch(
        `https://aviationweather.gov/api/data/metar?ids=${station}&format=json`,
        {
          headers: {
            "User-Agent": "LiveDiorama/1.0 (https://diorama24.live)",
            Accept: "application/json",
          },
          signal: AbortSignal.timeout(5000),
        }
      );
      if (!upstream.ok) throw new Error(`metar_${upstream.status}`);
      const data = await upstream.json();
      const m = Array.isArray(data) && data[0] ? data[0] : null;
      return m
        ? {
            station: m.icaoId || station,
            tempC: m.temp ?? null,
            windDir: m.wdir ?? null,
            windKt: m.wspd ?? null,
            visib: m.visib ?? null,
            wx: m.wxString || "",
            raw: m.rawOb || "",
            obsTime: m.reportTime || null,
          }
        : { station, error: "no_data" };
    });
  } catch {
    return jsonError(502, "upstream_unavailable");
  }
}
