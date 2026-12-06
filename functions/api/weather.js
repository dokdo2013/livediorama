/**
 * Cloudflare Pages Function: /api/weather?station=RKPK
 * Edge-cached proxy for Aviation Weather Center METAR (5m TTL).
 */
const STATION_RE = /^[A-Z]{4}$/;

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const raw = (url.searchParams.get("station") || "RKPK").toUpperCase();
  const station = STATION_RE.test(raw) ? raw : "RKPK";
  const upstreamUrl = `https://aviationweather.gov/api/data/metar?ids=${station}&format=json`;

  const cache = caches.default;
  const cacheKey = new Request(upstreamUrl, { method: "GET" });
  const cached = await cache.match(cacheKey);
  if (cached) {
    return cached;
  }

  try {
    const upstream = await fetch(upstreamUrl, {
      headers: {
        "User-Agent": "LiveDiorama/0.1 (https://diorama24.live; open-source)",
        Accept: "application/json",
      },
    });
    if (!upstream.ok) {
      return new Response(JSON.stringify({ error: "upstream_error" }), {
        status: 502,
        headers: { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*" },
      });
    }
    const data = await upstream.json();
    const m = Array.isArray(data) && data[0] ? data[0] : null;
    const normalized = m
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

    const response = new Response(JSON.stringify(normalized), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "public, max-age=180, s-maxage=300",
        "Access-Control-Allow-Origin": "*",
      },
    });
    context.waitUntil(cache.put(cacheKey, response.clone()));
    return response;
  } catch (err) {
    return new Response(JSON.stringify({ error: "fetch_failed" }), {
      status: 502,
      headers: { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*" },
    });
  }
}
