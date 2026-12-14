/**
 * Shared Anti-Scraping & Viewport-Only API Guard for LiveDiorama Cloudflare Pages Functions.
 *
 * Defenses:
 * 1. Strict same-origin Fetch Metadata (Sec-Fetch-Site / Origin / Referer) — blocks curl, bots, third-party embeds.
 * 2. Rotating HMAC-SHA256 session token bound to HttpOnly SameSite=Strict cookie + X-LD-Token header.
 * 3. Server-side 24-scene allowlist — clients request by scene ID only, never arbitrary global lat/lon/bbox.
 * 4. Per-IP sliding-window burst rate limiter inside Worker isolate.
 * 5. Zero wildcard CORS; private/no-store + noindex client headers while upstream stays edge-cached internally.
 */

const TOKEN_BUCKET_SEC = 600; // 10-minute rolling HMAC bucket
const RATE_LIMIT_PER_MIN = 80;
const RATE_WINDOW_MS = 60_000;
const ipHits = new Map();

/*
 * Scene allowlist (server-side only). Optional per-scene upstream hints:
 * - faAirport: ICAO for FlightAware AeroAPI airport boards (aviation scenes)
 * - tomtom: false when TomTom Flow Segment has no coverage (measured 2026-12: Korea, Japan, Panama
 *   return 400 "Point too far from nearest existing segment")
 * - trafficProbes: extra [lat, lon] arterial points tried when the scene centre is not a road segment
 * - seoulLinks: Seoul TOPIS standard link IDs (Seoul Open Data Plaza TrafficInfo / LinkInfo)
 * - itsBbox: "minX,minY,maxX,maxY" (lon/lat) for Korea National ITS trafficInfo
 * - krFreeFlowKmh: nominal uncongested reference speed for Korean feeds that only report current speed
 * - ferryFeed: Transport for NSW GTFS-RT ferry vehicle positions merged into AIS
 * - busFeed: /api/buses source ("tago-seoul" = MOLIT TAGO via data.go.kr, "odpt-shinjuku" = ODPT Toei Bus + GTFS-JP)
 * - busBox: lon/lat box used to clip official route geometry to the diorama
 * - marinePoint: nearest Open-Meteo Marine sea cell for river ports whose own grid cell is land (wave/SST null);
 *   the payload names it (marineAt) so the value is never presented as measured inside the harbour
 */
export const SCENE_ALLOWLIST = {
  "shanghai-yangshan": { domain: "maritime", lat: 30.635, lon: 122.050, aisBbox: "30.570,121.960,30.700,122.155", weather: "ZSPD", tomtom: false },
  "busan-north-port": { domain: "maritime", lat: 35.102, lon: 129.055, aisBbox: "35.055,129.015,35.135,129.135", weather: "RKPK", berths: true, tomtom: false, itsBbox: "129.025,35.090,129.075,35.125", krFreeFlowKmh: 55 },
  "busan-new-port": { domain: "maritime", lat: 35.068, lon: 128.815, aisBbox: "34.965,128.75,35.105,128.89", weather: "RKPK", berths: true, tomtom: false, itsBbox: "128.780,35.060,128.860,35.110", krFreeFlowKmh: 60 },
  "seoul-station": { domain: "rail", lat: 37.5547, lon: 126.9707, weather: "RKSS", railFeed: "seoul-metro", tomtom: false, seoulLinks: ["1010002900", "1010003000", "1020022900", "1020023000"], krFreeFlowKmh: 45 },
  "seoul-express-bus": { domain: "transit", lat: 37.5049, lon: 127.0049, weather: "RKSS", tomtom: false, busFeed: "tago-seoul", seoulLinks: ["1210026400", "1210026500", "1210026800", "1210026900"], krFreeFlowKmh: 50 },
  "incheon-airport": { domain: "aviation", lat: 37.460, lon: 126.442, dist: 12, weather: "RKSI", faAirport: "RKSI" },
  "rotterdam-port": { domain: "maritime", lat: 51.904, lon: 4.462, aisBbox: "51.880,4.405,51.922,4.510", weather: "EHRD", marinePoint: { lat: 51.98, lon: 4.05, name: "Hoek van Holland (North Sea)" } },
  "tokyo-station": {
    domain: "rail", lat: 35.6812, lon: 139.7671, weather: "RJTT", railFeed: "tokyo-odpt", tomtom: false,
    // MLIT Traffic Volume API stations with valid counts on 2026-11-30..12-06 (CCTV 3810360 / 3810050,
    // closer to the station, reported nothing all week). [code, km from scene centre]
    jartic: { cctv: [[3810210, 2.1], [3810060, 5.3]], loop: [[3310770, 6.0]] },
  },
  "san-francisco-airport": { domain: "aviation", lat: 37.618, lon: -122.376, dist: 8, weather: "KSFO", faAirport: "KSFO" },
  "london-heathrow": { domain: "aviation", lat: 51.471, lon: -0.461, dist: 12, weather: "EGLL", faAirport: "EGLL" },
  "singapore-changi": { domain: "aviation", lat: 1.3598, lon: 103.9915, dist: 16, weather: "WSSS", faAirport: "WSSS" },
  "dubai-airport": { domain: "aviation", lat: 25.253, lon: 55.366, dist: 8, weather: "OMDB", faAirport: "OMDB" },
  "sao-paulo-gru": { domain: "aviation", lat: -23.4300, lon: -46.4745, dist: 11, weather: "SBGR", faAirport: "SBGR" },
  "istanbul-airport": { domain: "aviation", lat: 41.2753, lon: 28.7519, dist: 16, weather: "LTFM", faAirport: "LTFM" },
  "singapore-strait": { domain: "maritime", lat: 1.262, lon: 103.815, aisBbox: "1.225,103.745,1.300,103.875", weather: "WSSS" },
  "port-of-los-angeles": { domain: "maritime", lat: 33.736, lon: -118.248, aisBbox: "33.700,-118.305,33.775,-118.175", weather: "KLGB", trafficProbes: [[33.7598, -118.2563], [33.7563, -118.2848], [33.7700, -118.2650]] },
  "panama-canal": { domain: "maritime", lat: 8.996, lon: -79.591, aisBbox: "8.940,-79.640,9.045,-79.545", weather: "MPTO", tomtom: false },
  "zurich-hb": { domain: "rail", lat: 47.3779, lon: 8.5402, weather: "LSZH", railFeed: "sbb-zurich" },
  "new-york-gct": { domain: "rail", lat: 40.7527, lon: -73.9772, weather: "KLGA", railFeed: "mta-gct" },
  "shinjuku-busta": {
    domain: "transit", lat: 35.6885, lon: 139.7007, weather: "RJTT", tomtom: false, busFeed: "odpt-shinjuku",
    busBox: { minLat: 35.6835, minLon: 139.6925, maxLat: 35.6955, maxLon: 139.7090 },
    // Nearest MLIT counters with valid data (CCTV 3810950 at 3.7 km reported nothing 2026-11-30..12-06).
    jartic: { loop: [[3310920, 6.7], [3310840, 7.6], [3310930, 7.9]] },
  },
  "tokyo-haneda": { domain: "aviation", lat: 35.548, lon: 139.784, dist: 14, weather: "RJTT", faAirport: "RJTT" },
  "paris-cdg": { domain: "aviation", lat: 49.009, lon: 2.560, dist: 12, weather: "LFPG", faAirport: "LFPG" },
  "frankfurt-airport": { domain: "aviation", lat: 50.038, lon: 8.560, dist: 16, weather: "EDDF", faAirport: "EDDF" },
  "new-york-jfk": { domain: "aviation", lat: 40.642, lon: -73.781, dist: 8, weather: "KJFK", faAirport: "KJFK" },
  "hamburg-port": { domain: "maritime", lat: 53.532, lon: 9.960, aisBbox: "53.495,9.895,53.560,10.020", weather: "EDDH", marinePoint: { lat: 53.87, lon: 8.70, name: "Cuxhaven (Elbe mouth)" } },
  "sydney-harbour": { domain: "maritime", lat: -33.854, lon: 151.215, aisBbox: "-33.880,151.175,-33.825,151.260", weather: "YSSY", ferryFeed: "tfnsw-sydneyferries" },
  "hong-kong-port": { domain: "maritime", lat: 22.295, lon: 114.165, aisBbox: "22.270,114.100,22.350,114.200", weather: "VHHH" },
  "london-st-pancras": { domain: "rail", lat: 51.5319, lon: -0.1263, weather: "EGLL", railFeed: "tfl-stpancras" },
};

export function getAllowedScene(sceneId) {
  if (!sceneId || typeof sceneId !== "string") return null;
  return Object.prototype.hasOwnProperty.call(SCENE_ALLOWLIST, sceneId)
    ? SCENE_ALLOWLIST[sceneId]
    : null;
}

export function getAllowedWeatherStation(station) {
  if (!station) return null;
  const upper = String(station).toUpperCase();
  for (const cfg of Object.values(SCENE_ALLOWLIST)) {
    if (cfg.weather === upper) return upper;
  }
  return null;
}

function getSecret(env) {
  return (env && env.API_GUARD_SECRET) || "ld-diorama24-viewport-guard-2026-v1";
}

function getClientIp(request) {
  return (
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() ||
    "0.0.0.0"
  );
}

function ipSubnet(ip) {
  if (ip.includes(":")) return ip.split(":").slice(0, 4).join(":");
  return ip.split(".").slice(0, 3).join(".");
}

function parseCookies(header) {
  const map = {};
  if (!header) return map;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    map[part.slice(0, idx).trim()] = part.slice(idx + 1).trim();
  }
  return map;
}

async function hmacHex(secret, message) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return [...new Uint8Array(sig)]
    .slice(0, 16)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function timingSafeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function cookieNameForUrl(url) {
  return url.protocol === "https:" ? "__Host-ld_sess" : "ld_sess";
}

export async function issueViewportSession(request, env) {
  const url = new URL(request.url);
  const bucket = Math.floor(Date.now() / 1000 / TOKEN_BUCKET_SEC);
  const sub = ipSubnet(getClientIp(request));
  const ua = (request.headers.get("User-Agent") || "").slice(0, 80);
  const secret = getSecret(env);
  const sig = await hmacHex(secret, `${url.origin}|${sub}|${ua}|${bucket}`);
  const token = `${bucket}.${sig}`;
  const isHttps = url.protocol === "https:";
  const cName = cookieNameForUrl(url);
  const cookieAttrs = [
    `${cName}=${token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    "Max-Age=3600",
  ];
  if (isHttps) cookieAttrs.push("Secure");
  return { token, setCookie: cookieAttrs.join("; ") };
}

function checkRateLimit(ip) {
  const now = Date.now();
  const rec = ipHits.get(ip);
  if (!rec || now - rec.start > RATE_WINDOW_MS) {
    if (ipHits.size > 2000) ipHits.clear();
    ipHits.set(ip, { start: now, count: 1 });
    return true;
  }
  rec.count += 1;
  return rec.count <= RATE_LIMIT_PER_MIN;
}

export function isTrustedOrigin(originStr) {
  if (!originStr) return false;
  try {
    const u = new URL(originStr);
    const h = u.hostname.toLowerCase();
    return (
      h === "diorama24.live" ||
      h === "www.diorama24.live" ||
      h === "livediorama.pages.dev" ||
      h.endsWith(".livediorama.pages.dev") ||
      h === "localhost" ||
      h === "127.0.0.1"
    );
  } catch {
    return false;
  }
}

export async function verifyViewportApiRequest(request, env, opts = {}) {
  const url = new URL(request.url);
  if (request.method !== "GET") {
    return jsonError(405, "method_not_allowed");
  }

  // 1. Strict trusted host & same-origin Fetch Metadata enforcement
  if (!isTrustedOrigin(url.origin)) {
    return jsonError(403, "untrusted_host");
  }
  const fetchSite = (request.headers.get("Sec-Fetch-Site") || "").toLowerCase();
  const fetchMode = (request.headers.get("Sec-Fetch-Mode") || "").toLowerCase();
  const origin = request.headers.get("Origin");
  const referer = request.headers.get("Referer") || "";

  if (fetchSite !== "same-origin") {
    return jsonError(403, "same_origin_required");
  }
  if (fetchMode && fetchMode !== "cors" && fetchMode !== "same-origin") {
    return jsonError(403, "invalid_fetch_mode");
  }
  if (origin && origin !== url.origin) {
    return jsonError(403, "origin_mismatch");
  }
  if (!referer.startsWith(`${url.origin}/`) && referer !== url.origin) {
    return jsonError(403, "referer_mismatch");
  }

  // 2. Per-IP sliding-window burst rate limit
  const ip = getClientIp(request);
  if (!checkRateLimit(ip)) {
    return jsonError(429, "rate_limited", { "Retry-After": "30" });
  }

  // 3. Verify rotating HMAC-SHA256 HttpOnly cookie (+ X-LD-Token header unless session refresh)
  const cookies = parseCookies(request.headers.get("Cookie") || "");
  const cToken = cookies[cookieNameForUrl(url)] || cookies.ld_sess || "";
  const hToken = request.headers.get("X-LD-Token") || "";

  const activeToken = opts.allowCookieOnly ? cToken : hToken;
  if (!cToken || !activeToken) {
    return jsonError(403, "missing_viewport_session");
  }
  if (!opts.allowCookieOnly && !timingSafeEqual(cToken, hToken)) {
    return jsonError(403, "session_token_mismatch");
  }

  const dot = activeToken.indexOf(".");
  if (dot <= 0) return jsonError(403, "malformed_token");
  const bucket = Number(activeToken.slice(0, dot));
  const sig = activeToken.slice(dot + 1);
  const nowBucket = Math.floor(Date.now() / 1000 / TOKEN_BUCKET_SEC);
  const maxDrift = opts.allowCookieOnly ? 6 : 3; // 30m API window, 60m silent refresh grace
  if (!Number.isFinite(bucket) || bucket > nowBucket + 1 || nowBucket - bucket > maxDrift) {
    return jsonError(401, "session_expired");
  }

  const sub = ipSubnet(ip);
  const ua = (request.headers.get("User-Agent") || "").slice(0, 80);
  const expected = await hmacHex(getSecret(env), `${url.origin}|${sub}|${ua}|${bucket}`);
  if (!timingSafeEqual(sig, expected)) {
    return jsonError(403, "invalid_signature");
  }

  return null; // Verified viewport request
}

export function jsonApiResponse(payload, status = 200, extraHeaders = {}) {
  const body = typeof payload === "string" ? payload : JSON.stringify(payload);
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "private, no-store, max-age=0",
      "X-Robots-Tag": "noindex, nofollow, noarchive",
      "X-Content-Type-Options": "nosniff",
      Vary: "Origin, Cookie, Sec-Fetch-Site",
      ...extraHeaders,
    },
  });
}

export function jsonError(status, code, extraHeaders = {}) {
  return jsonApiResponse({ error: code }, status, extraHeaders);
}

/**
 * Coalesces upstream API traffic inside Cloudflare's internal edge cache (ttlSec)
 * while always returning hardened private/no-store viewport-only responses to browsers.
 */
export async function edgeCachedJson(context, cacheKeyUrl, ttlSec, loader) {
  const cache = caches.default;
  const cacheKey = new Request(cacheKeyUrl, { method: "GET" });
  const hit = await cache.match(cacheKey);
  if (hit) {
    const body = await hit.text();
    return jsonApiResponse(body, 200, { "X-LD-Cache": "HIT" });
  }
  const data = await loader();
  const body = typeof data === "string" ? data : JSON.stringify(data);
  // ttlSec may be a function of the loaded data (e.g. shorter TTL for degraded payloads).
  const ttl = typeof ttlSec === "function" ? Number(ttlSec(data)) || 0 : ttlSec;
  if (ttl > 0) {
    const internalEntry = new Response(body, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": `public, max-age=${ttl}`,
      },
    });
    context.waitUntil(cache.put(cacheKey, internalEntry));
  }
  return jsonApiResponse(body, 200, { "X-LD-Cache": "MISS" });
}
