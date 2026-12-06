/**
 * Cloudflare Pages Function: /api/ais
 * Edge-cached proxy for Open Waters AIS snapshot (20s TTL).
 * Keeps upstream request rate tiny even under heavy visitor traffic.
 */
const DEFAULT_BBOX = "35.055,129.015,35.135,129.135";
const BBOX_RE = /^-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?$/;
const MAX_AGE_ALLOWED = new Set(["15m", "30m", "60m", "2h", "6h", "24h"]);

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const rawBbox = url.searchParams.get("bbox") || DEFAULT_BBOX;
  const bbox = BBOX_RE.test(rawBbox) ? rawBbox : DEFAULT_BBOX;
  const rawAge = url.searchParams.get("max_age") || "2h";
  const maxAge = MAX_AGE_ALLOWED.has(rawAge) ? rawAge : "2h";

  const upstreamUrl = `https://ais.openwaters.io/v1/vessels?bbox=${encodeURIComponent(bbox)}&max_age=${encodeURIComponent(maxAge)}`;

  const cache = caches.default;
  const cacheKey = new Request(upstreamUrl, { method: "GET" });
  const cached = await cache.match(cacheKey);
  if (cached) {
    const res = new Response(cached.body, cached);
    res.headers.set("X-LiveDiorama-Cache", "HIT");
    return res;
  }

  try {
    const upstream = await fetch(upstreamUrl, {
      headers: {
        "User-Agent": "LiveDiorama/0.1 (https://diorama24.live; open-source)",
        Accept: "application/json",
      },
      cf: { cacheTtl: 20, cacheEverything: true },
    });

    if (!upstream.ok) {
      return new Response(
        JSON.stringify({ error: "upstream_error", status: upstream.status }),
        {
          status: 502,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store",
            "Access-Control-Allow-Origin": "*",
          },
        }
      );
    }

    const body = await upstream.text();
    const response = new Response(body, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "public, max-age=15, s-maxage=20",
        "Access-Control-Allow-Origin": "*",
        "X-LiveDiorama-Cache": "MISS",
        "X-LiveDiorama-Fetched-At": new Date().toISOString(),
      },
    });
    context.waitUntil(cache.put(cacheKey, response.clone()));
    return response;
  } catch (err) {
    return new Response(
      JSON.stringify({ error: "fetch_failed", message: String(err?.message || err) }),
      {
        status: 502,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
          "Access-Control-Allow-Origin": "*",
        },
      }
    );
  }
}
