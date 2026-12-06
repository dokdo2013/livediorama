/**
 * Cloudflare Pages Function: /api/track?mmsi=441163000&window=6h
 * Edge-cached proxy for Open Waters vessel track (60s TTL).
 */
const MMSI_RE = /^\d{7,10}$/;
const ALLOWED_WINDOWS = new Set(["1h", "3h", "6h", "12h", "24h"]);

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const mmsi = url.searchParams.get("mmsi") || "";
  if (!MMSI_RE.test(mmsi)) {
    return new Response(JSON.stringify({ error: "invalid_mmsi" }), {
      status: 400,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  }
  const rawWin = url.searchParams.get("window") || "6h";
  const win = ALLOWED_WINDOWS.has(rawWin) ? rawWin : "6h";

  const upstreamUrl = `https://ais.openwaters.io/v1/vessels/${mmsi}/track?window=${win}`;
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
      return new Response(JSON.stringify({ error: "upstream_error", status: upstream.status }), {
        status: 502,
        headers: { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*" },
      });
    }
    const body = await upstream.text();
    const response = new Response(body, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "public, max-age=45, s-maxage=60",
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
